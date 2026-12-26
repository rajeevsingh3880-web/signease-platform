package com.esign.platform.service;

import com.esign.platform.dto.DocumentUploadDto;
import com.esign.platform.exception.ResourceNotFoundException;
import com.esign.platform.model.*;
import com.esign.platform.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class DocumentService {

    private final DocumentRepository documentRepository;
    private final DocumentFieldRepository fieldRepository;
    private final SigningRequestRepository requestRepository;
    private final SignerInviteRepository signerInviteRepository;
    private final SignatureRepository signatureRepository;
    private final DocumentVersionRepository versionRepository;
    private final AuditLogRepository auditLogRepository;
    private final HashService hashService;
    private final PdfService pdfService;
    private final AuditService auditService;

    @Value("${app.upload.dir:./uploads}")
    private String uploadDir;

    @Transactional
    public Document uploadDocument(DocumentUploadDto dto, User uploadedBy, String ipAddress, String userAgent) throws Exception {
        File uploadFolder = new File(uploadDir, "documents");
        if (!uploadFolder.exists()) {
            uploadFolder.mkdirs();
        }

        String originalFilename;
        File savedFile;
        long fileSize;

        if (dto.getFile() != null && !dto.getFile().isEmpty()) {
            originalFilename = dto.getFile().getOriginalFilename();
            if (originalFilename == null) originalFilename = "document.pdf";
            String uniqueName = UUID.randomUUID() + "_" + originalFilename;
            savedFile = new File(uploadFolder, uniqueName);

            try (InputStream is = dto.getFile().getInputStream();
                 OutputStream os = new FileOutputStream(savedFile)) {
                is.transferTo(os);
            }
            fileSize = dto.getFile().getSize();
        } else {
            // Generate a sample demo agreement PDF if no file was uploaded
            originalFilename = "Sample_Service_Agreement.pdf";
            String uniqueName = UUID.randomUUID() + "_" + originalFilename;
            savedFile = new File(uploadFolder, uniqueName);
            generateSamplePdf(savedFile, dto.getTitle() != null ? dto.getTitle() : "Master Services Agreement");
            fileSize = savedFile.length();
        }

        // Calculate cryptographic SHA-256 original hash and persist PDF bytes in PostgreSQL
        String originalHash = hashService.computeFileSha256(savedFile);
        int pageCount = pdfService.getPageCount(savedFile);
        byte[] pdfBytes = Files.readAllBytes(savedFile.toPath());

        Document doc = Document.builder()
                .organization(uploadedBy.getOrganization())
                .title(dto.getTitle() != null && !dto.getTitle().isBlank() ? dto.getTitle() : originalFilename)
                .description(dto.getDescription())
                .fileName(originalFilename)
                .filePath(savedFile.getAbsolutePath())
                .fileContent(pdfBytes)
                .fileSize(fileSize)
                .mimeType("application/pdf")
                .pageCount(pageCount)
                .status(Document.Status.DRAFT)
                .originalHash(originalHash)
                .sequentialSigning(Boolean.TRUE.equals(dto.getSequentialSigning()))
                .uploadedBy(uploadedBy)
                .expiryDate(dto.getExpiryDate() != null ? dto.getExpiryDate().atTime(23, 59, 59) : LocalDateTime.now().plusDays(30))
                .build();

        Document savedDoc = documentRepository.save(doc);

        auditService.logAction(
                savedDoc,
                null,
                uploadedBy,
                "document.created",
                "DOCUMENT",
                savedDoc.getId().toString(),
                "Document uploaded: " + savedDoc.getTitle() + " (SHA-256: " + originalHash + ", pages: " + pageCount + ")",
                ipAddress,
                userAgent
        );

        return savedDoc;
    }

    public Document getDocumentById(UUID id) {
        return documentRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Document not found with ID: " + id));
    }

    public List<Document> getUserDocuments(User user) {
        return documentRepository.findByUploadedByOrderByCreatedAtDesc(user);
    }

    public Page<Document> getUserDocuments(User user, Pageable pageable) {
        return documentRepository.findByUploadedByOrderByCreatedAtDesc(user, pageable);
    }

    public Page<Document> getUserDocumentsByStatus(User user, Document.Status status, Pageable pageable) {
        return documentRepository.findByUploadedByAndStatusOrderByCreatedAtDesc(user, status, pageable);
    }

    public List<Document> searchDocuments(User user, String query) {
        if (query == null || query.isBlank()) {
            return getUserDocuments(user);
        }
        return documentRepository.searchDocuments(user, query);
    }

    public Resource getDocumentResource(Document document, boolean preferSealed) {
        // 1. Sealed PDF requested & document is sealed
        if (preferSealed && document.isSealed()) {
            if (document.getSealedFilePath() != null && !document.getSealedFilePath().isBlank()) {
                File sealedFile = new File(document.getSealedFilePath());
                if (sealedFile.exists()) {
                    return new FileSystemResource(sealedFile);
                }
            }
            if (document.getSealedContent() != null && document.getSealedContent().length > 0) {
                return new ByteArrayResource(document.getSealedContent());
            }
        }

        // 2. Original PDF on disk or persisted in PostgreSQL BYTEA
        if (document.getFilePath() != null && !document.getFilePath().isBlank()) {
            File origFile = new File(document.getFilePath());
            if (origFile.exists()) {
                if (preferSealed && document.isSealed()) {
                    byte[] reSealed = tryReSealFromDisk(document, origFile);
                    if (reSealed != null) return new ByteArrayResource(reSealed);
                }
                return new FileSystemResource(origFile);
            }
        }
        if (document.getFileContent() != null && document.getFileContent().length > 0) {
            if (preferSealed && document.isSealed()) {
                byte[] reSealed = tryReSealFromBytes(document, document.getFileContent());
                if (reSealed != null) return new ByteArrayResource(reSealed);
            }
            return new ByteArrayResource(document.getFileContent());
        }

        // 3. Reconstruct from Editor text version or Neon DB metadata + signatures + audit certificate
        try {
            Optional<DocumentVersion> latestVer = versionRepository.findTopByDocumentOrderByVersionNumberDesc(document);
            if (latestVer.isPresent() && latestVer.get().getEditorContent() != null && !latestVer.get().getEditorContent().isBlank()) {
                File tmp = File.createTempFile("rebuilt_", ".pdf");
                pdfService.generateFormattedPdfFromText(tmp, document.getTitle(),
                        latestVer.get().getEditorContent(), latestVer.get().getHeaderText(), latestVer.get().getFooterText());
                if (preferSealed && document.isSealed()) {
                    byte[] sealedBytes = tryReSealFromDisk(document, tmp);
                    tmp.delete();
                    if (sealedBytes != null) return new ByteArrayResource(sealedBytes);
                }
                byte[] raw = Files.readAllBytes(tmp.toPath());
                tmp.delete();
                return new ByteArrayResource(raw);
            }
            return new ByteArrayResource(buildFallbackCertificatePdf(document));
        } catch (Exception e) {
            log.error("Failed to reconstruct fallback PDF for {}", document.getId(), e);
            throw new ResourceNotFoundException("Physical file not found for document: " + document.getTitle());
        }
    }

    private byte[] tryReSealFromBytes(Document doc, byte[] origBytes) {
        try {
            if (doc.getFilePath() != null && !doc.getFilePath().isBlank()) {
                File target = new File(doc.getFilePath());
                if (target.getParentFile() != null) target.getParentFile().mkdirs();
                Files.write(target.toPath(), origBytes);
                return tryReSealFromDisk(doc, target);
            }
        } catch (Exception e) {
            log.warn("Could not re-seal from DB bytes for {}: {}", doc.getId(), e.getMessage());
        }
        return null;
    }

    private byte[] tryReSealFromDisk(Document doc, File sourceFile) {
        try {
            Optional<SigningRequest> reqOpt = requestRepository.findByDocument(doc);
            if (reqOpt.isEmpty()) return null;
            List<SignerInvite> signers = signerInviteRepository.findBySigningRequestOrderBySignOrderAsc(reqOpt.get());
            List<Signature> sigs = signatureRepository.findByDocument(doc);
            List<DocumentField> fields = fieldRepository.findByDocumentOrderByPageNumberAsc(doc);
            File tmpOut = File.createTempFile("reseal_", ".pdf");
            pdfService.sealDocumentWithSignatures(doc, signers, sigs, fields, tmpOut);
            byte[] bytes = Files.readAllBytes(tmpOut.toPath());
            tmpOut.delete();
            return bytes;
        } catch (Exception e) {
            log.warn("Re-seal fallback failed for {}: {}", doc.getId(), e.getMessage());
            return null;
        }
    }

    private byte[] buildFallbackCertificatePdf(Document doc) throws Exception {
        try (PDDocument pdf = new PDDocument(); ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
            PDPage page = new PDPage();
            pdf.addPage(page);

            PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
            PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            List<SignerInvite> signers = requestRepository.findByDocument(doc)
                    .map(signerInviteRepository::findBySigningRequestOrderBySignOrderAsc)
                    .orElse(List.of());
            List<Signature> signatures = signatureRepository.findByDocument(doc);
            List<AuditLog> audits = auditLogRepository.findByDocumentIdOrderByTimestampAsc(doc.getId());

            try (PDPageContentStream cs = new PDPageContentStream(pdf, page)) {
                float y = 740;
                y = drawLine(cs, bold, 16, 50, y, "SignEase Document & Sealed Audit Record");
                y = drawLine(cs, regular, 10, 50, y - 4, "Recovered from PostgreSQL persistence (upload predated DB binary storage)");
                y -= 14;

                y = drawLine(cs, bold, 11, 50, y, "Document Metadata");
                y = drawLine(cs, regular, 10, 50, y, "Title: " + safeAscii(doc.getTitle()));
                y = drawLine(cs, regular, 10, 50, y, "File Name: " + safeAscii(doc.getFileName()));
                y = drawLine(cs, regular, 10, 50, y, "Document ID: " + doc.getId());
                y = drawLine(cs, regular, 10, 50, y, "Status: " + (doc.getStatus() != null ? doc.getStatus().name() : "UNKNOWN"));
                y = drawLine(cs, regular, 10, 50, y, "Owner: " + safeAscii(doc.getUploadedBy() != null ? doc.getUploadedBy().getFullName() + " <" + doc.getUploadedBy().getEmail() + ">" : "N/A"));
                y = drawLine(cs, regular, 10, 50, y, "Original SHA-256: " + safeAscii(doc.getOriginalHash()));
                y = drawLine(cs, regular, 10, 50, y, "Final Sealed SHA-256: " + safeAscii(doc.getFinalHash() != null ? doc.getFinalHash() : "Pending"));
                y -= 10;

                if (!signers.isEmpty() && y > 160) {
                    y = drawLine(cs, bold, 11, 50, y, "Signers & Signatures");
                    for (SignerInvite s : signers) {
                        if (y < 110) break;
                        y = drawLine(cs, regular, 10, 50, y, "- " + safeAscii(s.getSignerName()) + " <" + safeAscii(s.getSignerEmail()) + "> [" + s.getStatus() + "]"
                                + (s.getSignedAt() != null ? " at " + s.getSignedAt() : ""));
                        for (Signature sig : signatures) {
                            if (sig.getSignerInvite() != null && sig.getSignerInvite().getId().equals(s.getId())
                                    && sig.getSignatureData() != null && sig.getSignatureData().startsWith("data:image")) {
                                try {
                                    String b64 = sig.getSignatureData().substring(sig.getSignatureData().indexOf(",") + 1);
                                    byte[] imgBytes = Base64.getDecoder().decode(b64);
                                    PDImageXObject pdImg = PDImageXObject.createFromByteArray(pdf, imgBytes, "sig");
                                    cs.drawImage(pdImg, 65, y - 34, 110, 32);
                                    y -= 38;
                                } catch (Exception ignored) { }
                            }
                        }
                    }
                    y -= 8;
                }

                if (!audits.isEmpty() && y > 100) {
                    y = drawLine(cs, bold, 11, 50, y, "Immutable Audit Trail");
                    for (AuditLog a : audits) {
                        if (y < 55) break;
                        y = drawLine(cs, regular, 9, 50, y, "[" + a.getTimestamp() + "] " + safeAscii(a.getAction()) + " - " + safeAscii(a.getDetails()));
                    }
                }
            }
            pdf.save(baos);
            return baos.toByteArray();
        }
    }

    private float drawLine(PDPageContentStream cs, PDType1Font font, float size, float x, float y, String text) throws Exception {
        cs.beginText();
        cs.setFont(font, size);
        cs.newLineAtOffset(x, y);
        String clean = safeAscii(text);
        if (clean.length() > 95) clean = clean.substring(0, 92) + "...";
        cs.showText(clean);
        cs.endText();
        return y - (size + 5);
    }

    private String safeAscii(String s) {
        if (s == null) return "";
        return s.replaceAll("[^\\x20-\\x7E]", " ");
    }

    @Transactional
    public void cancelDocument(UUID id, User user, String ipAddress, String userAgent) {
        Document doc = getDocumentById(id);
        boolean isAdmin = user != null && (
            user.getRole() == User.Role.MASTER_ADMIN ||
            user.getRole() == User.Role.COMPANY_ADMIN
        );
        if (!doc.getUploadedBy().getId().equals(user.getId()) && !isAdmin) {
            throw new IllegalArgumentException("You are not authorized to cancel this document");
        }

        doc.setStatus(Document.Status.CANCELLED);
        documentRepository.save(doc);

        auditService.logAction(
                doc,
                null,
                user,
                "document.cancelled",
                "DOCUMENT",
                doc.getId().toString(),
                "Document cancelled by owner: " + user.getEmail(),
                ipAddress,
                userAgent
        );
    }

    private void generateSamplePdf(File targetFile, String title) {
        try (PDDocument doc = new PDDocument()) {
            PDPage page = new PDPage();
            doc.addPage(page);

            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD), 18);
                cs.newLineAtOffset(50, 720);
                cs.showText(title);
                cs.endText();

                cs.beginText();
                cs.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 11);
                cs.newLineAtOffset(50, 680);
                cs.showText("This is an electronically executed legal instrument generated by SignEase Platform.");
                cs.newLineAtOffset(0, -20);
                cs.showText("Parties agree to be legally bound by terms herein under the Indian IT Act 2000 (Section 10A).");
                cs.newLineAtOffset(0, -30);
                cs.showText("1. OBLIGATIONS AND COVENANTS");
                cs.newLineAtOffset(0, -18);
                cs.showText("   The Parties agree to perform services with due care, professionalism, and integrity.");
                cs.newLineAtOffset(0, -25);
                cs.showText("2. CONFIDENTIALITY AND NON-DISCLOSURE");
                cs.newLineAtOffset(0, -18);
                cs.showText("   All proprietary data shared between the parties shall remain confidential.");
                cs.newLineAtOffset(0, -25);
                cs.showText("3. EXECUTION AND COUNTERPARTS");
                cs.newLineAtOffset(0, -18);
                cs.showText("   This document may be executed in counterparts by verifiable electronic signatures.");
                cs.newLineAtOffset(0, -80);
                cs.showText("IN WITNESS WHEREOF, the parties hereto have digitally executed this instrument:");
                cs.endText();
            }

            targetFile.getParentFile().mkdirs();
            doc.save(targetFile);
        } catch (Exception e) {
            log.error("Failed to generate sample PDF", e);
        }
    }
}

