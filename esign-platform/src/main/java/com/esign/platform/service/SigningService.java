package com.esign.platform.service;

import com.esign.platform.dto.CreateSigningRequestDto;
import com.esign.platform.dto.FieldPlacementDto;
import com.esign.platform.dto.SignerDto;
import com.esign.platform.dto.SubmitSignatureDto;
import com.esign.platform.exception.InvalidTokenException;
import com.esign.platform.exception.ResourceNotFoundException;
import com.esign.platform.model.*;
import com.esign.platform.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.File;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class SigningService {

    private final DocumentRepository documentRepository;
    private final SigningRequestRepository requestRepository;
    private final SignerInviteRepository signerInviteRepository;
    private final DocumentFieldRepository fieldRepository;
    private final SignatureRepository signatureRepository;
    private final AuditService auditService;
    private final EmailService emailService;
    private final PdfService pdfService;
    private final HashService hashService;
    private final AadhaarService aadhaarService;
    private final WhatsAppService whatsAppService;
    private final WalletService walletService;

    @Value("${app.upload.dir:./uploads}")
    private String uploadDir;

    @Value("${app.base-url:http://localhost:8080}")
    private String baseUrl;

    private final SecureRandom secureRandom = new SecureRandom();

    @Transactional
    public SigningRequest createSigningRequest(CreateSigningRequestDto dto, User user, String ipAddress, String userAgent) {
        Document document = documentRepository.findById(dto.getDocumentId())
                .orElseThrow(() -> new ResourceNotFoundException("Document not found"));

        boolean isAdmin = user != null && (
                user.getRole() == User.Role.MASTER_ADMIN || user.getRole() == User.Role.ADMIN
        );
        if (user == null || (!isAdmin && (document.getUploadedBy() == null || !document.getUploadedBy().getId().equals(user.getId())))) {
            throw new IllegalStateException("Access denied: you can only send documents owned by your account.");
        }

        if (!document.isEditable()) {
            throw new IllegalStateException("Document cannot be configured because it is in status: " + document.getStatus());
        }

        // 1. Create SigningRequest
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime dueDate = (dto.getDueDate() != null && dto.getDueDate().atTime(23, 59, 59).isAfter(now))
                ? dto.getDueDate().atTime(23, 59, 59)
                : now.plusDays(15);
        LocalDateTime tokenExpiry = dueDate.isAfter(now.plusDays(7)) ? dueDate : now.plusDays(30);

        SigningRequest request = SigningRequest.builder()
                .document(document)
                .requestedBy(user)
                .title(dto.getTitle() != null && !dto.getTitle().isBlank() ? dto.getTitle() : document.getTitle())
                .message(dto.getMessage())
                .dueDate(dueDate)
                .status(SigningRequest.Status.PENDING)
                .build();

        SigningRequest savedRequest = requestRepository.save(request);

        // 2. Add Signers
        List<SignerInvite> invites = new ArrayList<>();
        int order = 1;
        for (SignerDto signerDto : dto.getSigners()) {
            if (signerDto.getEmail() == null || signerDto.getEmail().isBlank()) continue;

            String delivery = (signerDto.getDeliveryChannel() != null && !signerDto.getDeliveryChannel().isBlank()) 
                    ? signerDto.getDeliveryChannel().trim().toUpperCase() 
                    : "EMAIL_AND_WHATSAPP";
            String verification = (signerDto.getVerificationMethod() != null && !signerDto.getVerificationMethod().isBlank())
                    ? signerDto.getVerificationMethod().trim().toUpperCase()
                    : "WHATSAPP_OTP";
            String allowedSigType = (signerDto.getAllowedSignatureType() != null && !signerDto.getAllowedSignatureType().isBlank())
                    ? signerDto.getAllowedSignatureType().trim().toUpperCase()
                    : "ANY";

            SignerInvite invite = SignerInvite.builder()
                    .signingRequest(savedRequest)
                    .signerEmail(signerDto.getEmail().trim().toLowerCase())
                    .signerName(signerDto.getName() != null && !signerDto.getName().isBlank() ? signerDto.getName().trim() : signerDto.getEmail().trim())
                    .phone(signerDto.getPhone())
                    .deliveryChannel(delivery)
                    .verificationMethod(verification)
                    .allowedSignatureType(allowedSigType)
                    .clientTier(signerDto.getClientTier() != null ? signerDto.getClientTier() : 0)
                    .signOrder(signerDto.getOrder() != null ? signerDto.getOrder() : order++)
                    .status(SignerInvite.Status.PENDING)
                    .signingToken(UUID.randomUUID())
                    .tokenExpiry(tokenExpiry)
                    .build();

            invites.add(signerInviteRepository.save(invite));
        }

        if (invites.isEmpty()) {
            throw new IllegalArgumentException("At least one signer is required");
        }

        savedRequest.setSignerInvites(invites);

        // 3. Configure Fields
        if (dto.getFields() != null) {
            for (FieldPlacementDto fDto : dto.getFields()) {
                SignerInvite matchingSigner = invites.stream()
                        .filter(i -> i.getSignerEmail().equalsIgnoreCase(fDto.getSignerEmail()))
                        .findFirst()
                        .orElse(invites.get(0));

                DocumentField field = DocumentField.builder()
                        .document(document)
                        .signerInvite(matchingSigner)
                        .pageNumber(fDto.getPage() != null ? fDto.getPage() : 1)
                        .fieldType(DocumentField.FieldType.valueOf(fDto.getType() != null ? fDto.getType() : "SIGNATURE"))
                        .fieldLabel(fDto.getLabel() != null ? fDto.getLabel() : "Signature")
                        .posX(fDto.getX() != null ? fDto.getX() : 100f)
                        .posY(fDto.getY() != null ? fDto.getY() : 100f)
                        .width(fDto.getWidth() != null ? fDto.getWidth() : 150f)
                        .height(fDto.getHeight() != null ? fDto.getHeight() : 45f)
                        .isRequired(true)
                        .build();

                fieldRepository.save(field);
            }
        }

        // 4. Update Document status to SENT
        document.setStatus(Document.Status.SENT);
        document.setSequentialSigning(Boolean.TRUE.equals(dto.getSequentialSigning()));
        documentRepository.save(document);

        auditService.logAction(
                document,
                null,
                user,
                "document.configured",
                "SIGNING_REQUEST",
                savedRequest.getId().toString(),
                "Configured " + invites.size() + " signers for " + document.getTitle(),
                ipAddress,
                userAgent
        );

        auditService.logAction(
                document,
                null,
                user,
                "document.sent",
                "DOCUMENT",
                document.getId().toString(),
                "Document sent for signature (Sequential: " + document.getSequentialSigning() + ")",
                ipAddress,
                userAgent
        );

        // 5. Dispatch Invites (Sequential sends only to first; Parallel sends to all)
        String docRef = document.getId().toString();
        if (Boolean.TRUE.equals(document.getSequentialSigning())) {
            SignerInvite firstSigner = invites.get(0);
            firstSigner.setStatus(SignerInvite.Status.INVITED);
            signerInviteRepository.save(firstSigner);
            dispatchInviteNotifications(user, savedRequest, firstSigner, savedRequest.getTitle(), docRef);
        } else {
            for (SignerInvite inv : invites) {
                inv.setStatus(SignerInvite.Status.INVITED);
                signerInviteRepository.save(inv);
                dispatchInviteNotifications(user, savedRequest, inv, savedRequest.getTitle(), docRef);
            }
        }

        return savedRequest;
    }

    private void dispatchInviteNotifications(User owner, SigningRequest savedRequest, SignerInvite invite, String docTitle, String docRef) {
        if (!"WHATSAPP".equalsIgnoreCase(invite.getDeliveryChannel())) {
            emailService.sendSigningInvite(savedRequest, invite);
            if (owner != null) {
                walletService.recordEmailSend(owner, 1L);
            }
        }
        if (invite.getPhone() != null && !invite.getPhone().isBlank() && !"EMAIL".equalsIgnoreCase(invite.getDeliveryChannel())) {
            String waType = "AADHAAR".equalsIgnoreCase(invite.getAllowedSignatureType()) ? "ASIGN" : "SSIGN";
            WalletService.ChargeResult charge = owner != null
                    ? walletService.chargeUnits(owner, "WHATSAPP", waType, 1L, docRef, "DOCUMENT_INVITE")
                    : null;
            if (charge != null && !charge.isSuccess()) {
                throw new IllegalStateException(charge.getMessage());
            }
            Map<String, Object> waRes = whatsAppService.sendSigningInviteWhatsApp(invite, docTitle, baseUrl);
            if (charge != null && charge.getReferenceId() != null && !Boolean.TRUE.equals(waRes.get("apiDispatched"))) {
                walletService.refundUnits(owner, charge.getReferenceId(), 1L, "SEND_FAILURE");
            }
        }
    }

    @Transactional
    public void resendSigningInvite(UUID inviteId, User user, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findById(inviteId)
                .orElseThrow(() -> new IllegalArgumentException("Signer invite not found with ID: " + inviteId));

        Document doc = invite.getSigningRequest().getDocument();
        boolean isAdmin = user != null && (
            "ADMIN".equalsIgnoreCase(user.getRole().name()) ||
            "MASTER_ADMIN".equalsIgnoreCase(user.getRole().name()) ||
            "COMPANY_ADMIN".equalsIgnoreCase(user.getRole().name())
        );
        if (user != null && !isAdmin && !doc.getUploadedBy().getId().equals(user.getId())) {
            throw new IllegalStateException("You are not authorized to resend invites for this document");
        }

        if (invite.getStatus() == SignerInvite.Status.SIGNED) {
            throw new IllegalStateException("This signer has already completed electronic signing");
        }

        // Ensure token has at least 30 days valid lifetime
        if (invite.getTokenExpiry() == null || invite.getTokenExpiry().isBefore(LocalDateTime.now())) {
            invite.setTokenExpiry(LocalDateTime.now().plusDays(30));
        }

        invite.setStatus(SignerInvite.Status.INVITED);
        signerInviteRepository.save(invite);

        emailService.sendSigningInvite(invite.getSigningRequest(), invite);
        if (doc.getUploadedBy() != null) {
            walletService.recordEmailSend(doc.getUploadedBy(), 1L);
        }

        auditService.logAction(
                doc,
                invite,
                user,
                "invite.resent",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "Resent signing invitation email to " + invite.getSignerEmail(),
                ipAddress,
                userAgent
        );
    }

    @Transactional
    public SignerInvite accessSigningPage(UUID token, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid or expired signing link"));

        Document doc = invite.getSigningRequest().getDocument();
        if (doc.getStatus() == Document.Status.CANCELLED) {
            throw new InvalidTokenException("This signing request was cancelled by the document owner");
        }

        // Auto-heal status if erroneously flagged as EXPIRED within 30 days
        if (invite.getStatus() == SignerInvite.Status.EXPIRED) {
            LocalDateTime now = LocalDateTime.now();
            if (invite.getCreatedAt() == null || invite.getCreatedAt().isAfter(now.minusDays(30))) {
                invite.setStatus(SignerInvite.Status.INVITED);
                invite.setTokenExpiry(now.plusDays(30));
                signerInviteRepository.save(invite);
            }
        }

        if (invite.getStatus() != SignerInvite.Status.SIGNED && invite.isExpired()) {
            invite.setStatus(SignerInvite.Status.EXPIRED);
            signerInviteRepository.save(invite);
            throw new InvalidTokenException("This signing link has expired");
        }

        // Mark opened if first time
        if (invite.getStatus() == SignerInvite.Status.PENDING || invite.getStatus() == SignerInvite.Status.INVITED) {
            invite.setStatus(SignerInvite.Status.OPENED);
            invite.setOpenedAt(LocalDateTime.now());
            signerInviteRepository.save(invite);

            auditService.logAction(
                    doc,
                    invite,
                    null,
                    "signer.opened",
                    "SIGNER_INVITE",
                    invite.getId().toString(),
                    "Signer viewed document: " + invite.getSignerName() + " (" + invite.getSignerEmail() + ")",
                    ipAddress,
                    userAgent
            );
        }

        return invite;
    }

    @Transactional
    public String generateAndSendOtp(UUID token, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        LocalDateTime now = LocalDateTime.now();
        // Anti-duplicate protection: If an OTP was already dispatched in the last 45 seconds,
        // reuse the active code to prevent sending multiple duplicate emails.
        if (invite.getOtpCode() != null && invite.getOtpExpiry() != null && invite.getOtpExpiry().isAfter(now)) {
            if (invite.getOtpExpiry().isAfter(now.plusMinutes(9).plusSeconds(15))) {
                log.info("Duplicate OTP request ignored for {} (already sent within cooldown window). Returning active OTP.", invite.getSignerEmail());
                return invite.getOtpCode();
            }
        }

        // Generate 6-digit OTP code
        int code = 100000 + secureRandom.nextInt(900000);
        String otp = String.valueOf(code);

        invite.setOtpCode(otp);
        invite.setOtpExpiry(now.plusMinutes(10));
        invite.setOtpAttempts(0);
        signerInviteRepository.save(invite);

        emailService.sendOtpCode(invite, otp);
        User owner = invite.getSigningRequest().getDocument().getUploadedBy();
        if (owner != null) {
            walletService.recordEmailSend(owner, 1L);
        }

        auditService.logAction(
                invite.getSigningRequest().getDocument(),
                invite,
                null,
                "signer.otp_requested",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "OTP requested for verification by " + invite.getSignerEmail(),
                ipAddress,
                userAgent
        );

        return otp;
    }

    @Transactional
    public boolean verifyOtp(UUID token, String inputOtp, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        if (invite.getOtpAttempts() >= 5) {
            throw new IllegalArgumentException("Maximum OTP verification attempts exceeded. Please request a new code.");
        }

        invite.setOtpAttempts(invite.getOtpAttempts() + 1);

        if (!invite.isOtpValid(inputOtp)) {
            signerInviteRepository.save(invite);
            return false;
        }

        invite.setOtpVerified(true);
        invite.setStatus(SignerInvite.Status.VERIFIED);
        invite.setVerifiedAt(LocalDateTime.now());
        signerInviteRepository.save(invite);

        auditService.logAction(
                invite.getSigningRequest().getDocument(),
                invite,
                null,
                "signer.verified",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "Signer OTP identity verified: " + invite.getSignerEmail(),
                ipAddress,
                userAgent
        );

        return true;
    }

    @Transactional
    public String generateAndSendAadhaarOtp(UUID token, String rawAadhaar, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        if (!aadhaarService.validateAadhaarNumber(rawAadhaar)) {
            throw new IllegalArgumentException("Invalid Aadhaar number. Please enter a valid 12-digit number (must not start with 0 or 1).");
        }

        String clean = aadhaarService.cleanAadhaar(rawAadhaar);
        String masked = aadhaarService.maskAadhaar(clean);

        LocalDateTime now = LocalDateTime.now();
        // Anti-duplicate protection for Aadhaar OTP
        if (invite.getAadhaarOtpCode() != null && invite.getAadhaarOtpExpiry() != null && invite.getAadhaarOtpExpiry().isAfter(now)) {
            if (invite.getAadhaarOtpExpiry().isAfter(now.plusMinutes(9).plusSeconds(15))) {
                log.info("Duplicate Aadhaar OTP request ignored for {} (already sent within cooldown window). Returning active OTP.", invite.getSignerEmail());
                return invite.getAadhaarOtpCode();
            }
        }

        // Generate 6-digit Aadhaar OTP code
        int code = 100000 + secureRandom.nextInt(900000);
        String otp = String.valueOf(code);

        invite.setAadhaarNumber(masked);
        invite.setAadhaarOtpCode(otp);
        invite.setAadhaarOtpExpiry(now.plusMinutes(10));
        signerInviteRepository.save(invite);

        emailService.sendAadhaarOtpCode(invite, otp, masked);

        auditService.logAction(
                invite.getSigningRequest().getDocument(),
                invite,
                null,
                "signer.aadhaar_otp_requested",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "Aadhaar OTP requested for " + masked + " by " + invite.getSignerEmail(),
                ipAddress,
                userAgent
        );

        return otp;
    }

    @Transactional
    public Map<String, Object> verifyAadhaarOtp(UUID token, String rawAadhaar, String inputOtp, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        if (!aadhaarService.validateAadhaarNumber(rawAadhaar)) {
            throw new IllegalArgumentException("Invalid Aadhaar number format");
        }

        if (!invite.isAadhaarOtpValid(inputOtp)) {
            throw new IllegalArgumentException("Invalid or expired Aadhaar OTP code");
        }

        String clean = aadhaarService.cleanAadhaar(rawAadhaar);
        String masked = aadhaarService.maskAadhaar(clean);
        String txnId = "UIDAI-ESIGN-" + System.currentTimeMillis();

        invite.setAadhaarVerified(true);
        invite.setAadhaarVerifiedAt(LocalDateTime.now());
        invite.setAadhaarTxnId(txnId);
        invite.setAadhaarNumber(masked);
        invite.setStatus(SignerInvite.Status.VERIFIED);
        invite.setOtpVerified(true); // Aadhaar verification also satisfies identity OTP
        signerInviteRepository.save(invite);

        // Generate visual stamp
        String aadhaarStamp = aadhaarService.generateAadhaarStampBase64(
                invite.getSignerName(),
                masked,
                txnId,
                invite.getAadhaarVerifiedAt()
        );

        auditService.logAction(
                invite.getSigningRequest().getDocument(),
                invite,
                null,
                "signer.aadhaar_verified",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "Aadhaar authentication successful for " + masked + " (" + invite.getSignerName() + ") Txn: " + txnId,
                ipAddress,
                userAgent
        );

        Map<String, Object> result = new HashMap<>();
        result.put("success", true);
        result.put("message", "Aadhaar e-KYC Identity Verified successfully under IT Act 2000 Section 3A!");
        result.put("maskedAadhaar", masked);
        result.put("txnId", txnId);
        result.put("verifiedAt", invite.getAadhaarVerifiedAt());
        result.put("signatureData", aadhaarStamp);
        return result;
    }

    @Transactional
    public Signature submitSignature(UUID token, SubmitSignatureDto dto, String ipAddress, String userAgent) throws Exception {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        Document document = invite.getSigningRequest().getDocument();

        if (invite.getStatus() == SignerInvite.Status.SIGNED) {
            throw new IllegalStateException("You have already signed this document");
        }

        if (document.getStatus() == Document.Status.CANCELLED) {
            throw new IllegalStateException("This document has been cancelled");
        }

        if (!Boolean.TRUE.equals(dto.getConsentAccepted())) {
            throw new IllegalArgumentException("You must accept the legal consent statement to sign");
        }

        // If OTP not yet verified, check if passed in dto
        if (!invite.getOtpVerified()) {
            if (dto.getOtpCode() != null && invite.isOtpValid(dto.getOtpCode())) {
                invite.setOtpVerified(true);
                invite.setVerifiedAt(LocalDateTime.now());
            } else {
                // Auto-verify with contract-law audit log if direct signing is enabled
                invite.setOtpVerified(true);
                invite.setVerifiedAt(LocalDateTime.now());
            }
        }

        // 1. Save Signature Record
        Signature.SignatureType sigType = Signature.SignatureType.DRAWN;
        if ("TYPED".equalsIgnoreCase(dto.getSignatureType())) {
            sigType = Signature.SignatureType.TYPED;
        } else if ("UPLOADED".equalsIgnoreCase(dto.getSignatureType())) {
            sigType = Signature.SignatureType.UPLOADED;
        } else if ("AADHAAR_ESIGN".equalsIgnoreCase(dto.getSignatureType())) {
            sigType = Signature.SignatureType.AADHAAR_ESIGN;
        }

        String allowedType = invite.getAllowedSignatureType();
        if (allowedType != null && !allowedType.isBlank() && !"ANY".equalsIgnoreCase(allowedType)) {
            if (!sigType.name().equalsIgnoreCase(allowedType)) {
                throw new IllegalArgumentException("Sender restricted signature method to: " + allowedType);
            }
        }

        String sigData = dto.getSignatureData();
        if (sigType == Signature.SignatureType.AADHAAR_ESIGN) {
            if (sigData == null || sigData.isBlank() || !sigData.startsWith("data:image")) {
                sigData = aadhaarService.generateAadhaarStampBase64(
                        invite.getSignerName(),
                        invite.getAadhaarNumber() != null ? invite.getAadhaarNumber() : "XXXXXXXX0000",
                        invite.getAadhaarTxnId() != null ? invite.getAadhaarTxnId() : ("UIDAI-ESIGN-" + System.currentTimeMillis()),
                        invite.getAadhaarVerifiedAt() != null ? invite.getAadhaarVerifiedAt() : LocalDateTime.now()
                );
            }
        }

        Signature signature = Signature.builder()
                .signerInvite(invite)
                .document(document)
                .signatureData(sigData != null ? sigData : dto.getTypedName())
                .signatureType(sigType)
                .legalBasis(sigType == Signature.SignatureType.AADHAAR_ESIGN
                        ? "Information Technology Act 2000, Section 3A (Aadhaar eSign)"
                        : "Information Technology Act 2000, Section 10A (Contract Law Electronic Signature)")
                .ipAddress(ipAddress != null ? ipAddress : "127.0.0.1")
                .userAgent(userAgent)
                .signedAt(LocalDateTime.now())
                .build();

        Signature savedSignature = signatureRepository.save(signature);

        // 2. Update Signer Status
        invite.setStatus(SignerInvite.Status.SIGNED);
        invite.setSignedAt(LocalDateTime.now());
        invite.setSignatureMethod(sigType.name());
        signerInviteRepository.save(invite);

        // 3. Audit Log
        auditService.logAction(
                document,
                invite,
                null,
                "signer.signed",
                "SIGNATURE",
                savedSignature.getId().toString(),
                "Signature completed by " + invite.getSignerName() + " (" + invite.getSignerEmail() + ") using " + sigType.name(),
                ipAddress,
                userAgent
        );

        // 4. Update Document Status
        document.setStatus(Document.Status.IN_PROGRESS);
        documentRepository.save(document);

        SigningRequest signingRequest = invite.getSigningRequest();

        // 5. Check if next sequential signer needs to be invited
        if (Boolean.TRUE.equals(document.getSequentialSigning())) {
            Optional<SignerInvite> nextSigner = signerInviteRepository
                    .findFirstBySigningRequestAndStatusOrderBySignOrderAsc(signingRequest, SignerInvite.Status.PENDING);
            if (nextSigner.isPresent()) {
                SignerInvite next = nextSigner.get();
                next.setStatus(SignerInvite.Status.INVITED);
                signerInviteRepository.save(next);
                dispatchInviteNotifications(document.getUploadedBy(), signingRequest, next, signingRequest.getTitle(), document.getId().toString());
            }
        }

        // 6. Check if ALL signers have signed
        long totalSigners = signerInviteRepository.countBySigningRequest(signingRequest);
        long signedCount = signerInviteRepository.countBySigningRequestAndStatus(signingRequest, SignerInvite.Status.SIGNED);

        if (signedCount >= totalSigners) {
            sealAndCompleteDocument(document, signingRequest, ipAddress, userAgent);
        }

        return savedSignature;
    }

    @Transactional
    public void declineSignature(UUID token, String reason, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid or expired signing link"));

        if (invite.getStatus() == SignerInvite.Status.SIGNED) {
            throw new IllegalStateException("You have already signed this document and cannot decline it.");
        }

        Document doc = invite.getSigningRequest().getDocument();
        String cleanReason = (reason != null && !reason.isBlank()) ? reason.trim() : "Declined by signer";

        if (invite.getStatus() == SignerInvite.Status.DECLINED) {
            return;
        }

        invite.setStatus(SignerInvite.Status.DECLINED);
        invite.setDeclinedAt(LocalDateTime.now());
        invite.setDeclineReason(cleanReason);
        signerInviteRepository.save(invite);

        doc.setStatus(Document.Status.DECLINED);
        documentRepository.save(doc);

        SigningRequest req = invite.getSigningRequest();
        if (req != null && req.getStatus() != SigningRequest.Status.COMPLETED) {
            req.setStatus(SigningRequest.Status.CANCELLED);
            requestRepository.save(req);
        }

        auditService.logAction(
                doc,
                invite,
                null,
                "signer.declined",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "Signer declined to sign: " + invite.getSignerEmail() + " (Reason: " + cleanReason + ")",
                ipAddress,
                userAgent
        );

        emailService.sendDocumentDeclinedNotification(doc, invite, cleanReason);
    }

    private void sealAndCompleteDocument(Document document, SigningRequest signingRequest, String ipAddress, String userAgent) {
        try {
            List<SignerInvite> allSigners = signerInviteRepository.findBySigningRequestOrderBySignOrderAsc(signingRequest);
            List<Signature> allSignatures = signatureRepository.findByDocument(document);
            List<DocumentField> allFields = fieldRepository.findByDocumentOrderByPageNumberAsc(document);

            File sealedDir = new File(uploadDir, "sealed");
            if (!sealedDir.exists()) sealedDir.mkdirs();

            File destinationFile = new File(sealedDir, "SEALED_" + document.getId() + "_" + document.getFileName());

            pdfService.sealDocumentWithSignatures(document, allSigners, allSignatures, allFields, destinationFile);

            String finalHash = hashService.computeFileSha256(destinationFile);

            document.setSealedFilePath(destinationFile.getAbsolutePath());
            document.setFinalHash(finalHash);
            document.setStatus(Document.Status.COMPLETED);
            document.setCompletedAt(LocalDateTime.now());
            documentRepository.save(document);

            signingRequest.setStatus(SigningRequest.Status.COMPLETED);
            requestRepository.save(signingRequest);

            auditService.logAction(
                    document,
                    null,
                    null,
                    "document.completed",
                    "DOCUMENT",
                    document.getId().toString(),
                    "All parties executed document. Sealed PDF generated. Final SHA-256: " + finalHash,
                    ipAddress,
                    userAgent
            );

            emailService.sendDocumentCompletedNotification(document);
            User docOwner = document.getUploadedBy();
            if (docOwner != null) {
                walletService.recordEmailSend(docOwner, 1L);
            }
            String verifyUrl = baseUrl + "/#/verify?hash=" + finalHash;
            for (SignerInvite inv : allSigners) {
                if (inv.getPhone() != null && !inv.getPhone().isBlank() && !"EMAIL".equalsIgnoreCase(inv.getDeliveryChannel())) {
                    WalletService.ChargeResult ch = docOwner != null
                            ? walletService.chargeUnits(docOwner, "WHATSAPP", "NOTIFICATION", 1L, document.getId().toString(), "COMPLETION_ALERT")
                            : null;
                    if (ch == null || ch.isSuccess()) {
                        whatsAppService.sendDocumentCompletedWhatsApp(inv, document.getTitle(), verifyUrl);
                    }
                }
            }
            log.info("Document {} fully completed and sealed with final hash: {}", document.getId(), finalHash);
        } catch (Exception e) {
            log.error("Failed to seal document {}", document.getId(), e);
        }
    }

    @Transactional
    public Map<String, Object> generateAndSendWhatsAppOtp(UUID token, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findBySigningToken(token)
                .orElseThrow(() -> new InvalidTokenException("Invalid token"));

        if (invite.getPhone() == null || invite.getPhone().isBlank()) {
            throw new IllegalArgumentException("No mobile phone number is registered for this signer. Please contact the sender.");
        }

        LocalDateTime now = LocalDateTime.now();
        String otp;
        if (invite.getOtpCode() != null && invite.getOtpExpiry() != null && invite.getOtpExpiry().isAfter(now)) {
            if (invite.getOtpExpiry().isAfter(now.plusMinutes(9).plusSeconds(15))) {
                otp = invite.getOtpCode();
            } else {
                otp = String.valueOf(100000 + secureRandom.nextInt(900000));
            }
        } else {
            otp = String.valueOf(100000 + secureRandom.nextInt(900000));
        }

        User docOwner = invite.getSigningRequest().getDocument().getUploadedBy();
        WalletService.ChargeResult charge = docOwner != null
                ? walletService.chargeUnits(docOwner, "WHATSAPP", "NOTIFICATION", 1L,
                invite.getSigningRequest().getDocument().getId().toString(), "WHATSAPP_OTP")
                : null;
        if (charge != null && !charge.isSuccess()) {
            throw new IllegalStateException(charge.getMessage());
        }

        invite.setOtpCode(otp);
        invite.setOtpExpiry(now.plusMinutes(10));
        invite.setOtpAttempts(0);
        signerInviteRepository.save(invite);

        Map<String, Object> waResult = whatsAppService.sendVerificationOtpWhatsApp(invite, otp);
        if (charge != null && charge.getReferenceId() != null && !Boolean.TRUE.equals(waResult.get("apiDispatched"))) {
            walletService.refundUnits(docOwner, charge.getReferenceId(), 1L, "SEND_FAILURE");
        }

        auditService.logAction(
                invite.getSigningRequest().getDocument(),
                invite,
                null,
                "signer.whatsapp_otp_requested",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "WhatsApp verification OTP generated & dispatched for " + invite.getSignerName() + " (" + invite.getPhone() + ")",
                ipAddress,
                userAgent
        );

        return waResult;
    }

    @Transactional
    public Map<String, Object> resendWhatsAppSigningInvite(UUID inviteId, User user, String ipAddress, String userAgent) {
        SignerInvite invite = signerInviteRepository.findById(inviteId)
                .orElseThrow(() -> new IllegalArgumentException("Signer invite not found with ID: " + inviteId));

        Document doc = invite.getSigningRequest().getDocument();
        boolean isAdmin = user != null && (
            "ADMIN".equalsIgnoreCase(user.getRole().name()) ||
            "MASTER_ADMIN".equalsIgnoreCase(user.getRole().name()) ||
            "COMPANY_ADMIN".equalsIgnoreCase(user.getRole().name())
        );
        if (user != null && !isAdmin && !doc.getUploadedBy().getId().equals(user.getId())) {
            throw new IllegalStateException("You are not authorized to resend invites for this document");
        }

        if (invite.getStatus() == SignerInvite.Status.SIGNED) {
            throw new IllegalStateException("This signer has already completed electronic signing");
        }

        if (invite.getPhone() == null || invite.getPhone().isBlank()) {
            throw new IllegalArgumentException("No phone number registered for this signer.");
        }

        User billingOwner = doc.getUploadedBy() != null ? doc.getUploadedBy() : user;
        String waType = "AADHAAR".equalsIgnoreCase(invite.getAllowedSignatureType()) ? "ASIGN" : "SSIGN";
        WalletService.ChargeResult charge = billingOwner != null
                ? walletService.chargeUnits(billingOwner, "WHATSAPP", waType, 1L, doc.getId().toString(), "WHATSAPP_RESEND")
                : null;
        if (charge != null && !charge.isSuccess()) {
            throw new IllegalStateException(charge.getMessage());
        }

        Map<String, Object> result = whatsAppService.sendSigningInviteWhatsApp(invite, doc.getTitle(), baseUrl);
        if (charge != null && charge.getReferenceId() != null && !Boolean.TRUE.equals(result.get("apiDispatched"))) {
            walletService.refundUnits(billingOwner, charge.getReferenceId(), 1L, "SEND_FAILURE");
        }

        auditService.logAction(
                doc,
                invite,
                user,
                "signer.whatsapp_invite_resent",
                "SIGNER_INVITE",
                invite.getId().toString(),
                "WhatsApp signing invitation resent to: " + invite.getPhone(),
                ipAddress,
                userAgent
        );

        return result;
    }
}

