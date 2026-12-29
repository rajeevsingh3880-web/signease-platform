package com.esign.platform.service;

import com.esign.platform.model.*;
import com.esign.platform.repository.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class WalletService {

    public static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    public static final DateTimeFormatter IST_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy, HH:mm");
    public static final DateTimeFormatter IST_DATE_FMT = DateTimeFormatter.ofPattern("dd MMM yyyy");

    private final OrgWalletRepository orgWalletRepository;
    private final WalletCreditLotRepository creditLotRepository;
    private final WalletHoldRepository holdRepository;
    private final WalletManualRequestRepository manualRequestRepository;
    private final WalletLedgerEntryRepository ledgerRepository;
    private final WalletAuditEntryRepository auditRepository;
    private final OrganizationRepository organizationRepository;
    private final UserRepository userRepository;
    private final ObjectMapper objectMapper;

    @Value("${app.razorpay.key-id:}")
    private String razorpayKeyId;

    @Value("${app.razorpay.key-secret:}")
    private String razorpayKeySecret;

    @Value("${app.razorpay.webhook-secret:}")
    private String razorpayWebhookSecret;

    @Value("${app.razorpay.payment-link:https://razorpay.me/@aadviktechieviewsprivatelimit}")
    private String razorpayPaymentLink;

    public boolean isRazorpayConfigured() {
        return razorpayKeyId != null && !razorpayKeyId.isBlank()
                && razorpayKeySecret != null && !razorpayKeySecret.isBlank();
    }

    public LocalDateTime nowIst() {
        return LocalDateTime.now(IST_ZONE);
    }

    public boolean isMasterAdminRole(User user) {
        if (user == null || user.getRole() == null) return false;
        return user.getRole() == User.Role.MASTER_ADMIN || user.getRole() == User.Role.COMPANY_ADMIN;
    }

    public boolean canOperateWalletAdmin(User user, OrgWallet wallet) {
        if (isMasterAdminRole(user)) return true;
        return user != null && user.getOrganization() != null
                && wallet != null && wallet.getOrganization() != null
                && user.getOrganization().getId().equals(wallet.getOrganization().getId());
    }

    public boolean hasTaxAuthority(User user) {
        // FRD T17: Only Master Admin (Super Admin / MASTER_ADMIN) holds Manage Tax authority;
        // standard ADMIN / org users act with read-only tax.
        return user != null && user.getRole() == User.Role.MASTER_ADMIN;
    }

    @Transactional
    public OrgWallet resolveOrgWallet(User actor, UUID requestedOrgId) {
        if (actor == null) {
            throw new IllegalArgumentException("Authenticated user required");
        }
        Organization targetOrg;
        boolean canCrossOrg = isMasterAdminRole(actor);

        if (requestedOrgId != null) {
            if (!canCrossOrg && (actor.getOrganization() == null || !actor.getOrganization().getId().equals(requestedOrgId))) {
                throw new SecurityException("Access denied: you cannot view or export another organisation's wallet.");
            }
            targetOrg = organizationRepository.findById(requestedOrgId)
                    .orElseThrow(() -> new IllegalArgumentException("Organisation not found"));
        } else {
            targetOrg = actor.getOrganization();
            if (targetOrg == null) {
                targetOrg = organizationRepository.findAll().stream().findFirst()
                        .orElseThrow(() -> new IllegalStateException("No organisation found for account"));
            }
        }
        return getOrCreateWalletForOrg(targetOrg, actor.getEmail());
    }

    @Transactional
    public OrgWallet getOrCreateWalletForOrg(Organization org, String actorEmail) {
        Optional<OrgWallet> existing = orgWalletRepository.findByOrganizationId(org.getId());
        if (existing.isPresent()) {
            return existing.get();
        }
        String code = "ORG-" + String.format("%03d", Math.abs(org.getId().hashCode() % 900) + 100);
        OrgWallet wallet = orgWalletRepository.save(OrgWallet.builder()
                .organization(org)
                .orgCode(code)
                .postedBalancePaise(50000L) // ₹500.00 onboarding starter credit so live signing works cleanly
                .pendingPaise(0L)
                .lowBalanceThresholdPaise(50000L) // ₹500.00 default
                .aadhaarRatePaise(2000L) // ₹20.00 base
                .simpleRatePaise(500L)   // ₹5.00 base
                .taxPercent(18)
                .packageAmountPaise(500000L) // ₹5,000.00
                .packageBonusPaise(10000L)   // ₹100.00
                .creditValidityDays(90)
                .ledgerSeq(100L)
                .build());

        LocalDateTime now = nowIst();
        String ref = nextLedgerRef(wallet);
        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet)
                .referenceId(ref)
                .entryType("Bonus")
                .activityName("Onboarding welcome credit")
                .details("Expires in 90 days · Shared across all branches")
                .actorEmail(actorEmail != null ? actorEmail : "system")
                .branchOrSource("Onboarding")
                .amountPaise(50000L)
                .runningBalancePaise(50000L)
                .idempotencyKey("ONBOARD-" + wallet.getId())
                .createdAt(now)
                .build());
        creditLotRepository.save(WalletCreditLot.builder()
                .wallet(wallet)
                .sourceTxRef(ref)
                .lotType("ONBOARDING")
                .originalPaise(50000L)
                .remainingPaise(50000L)
                .reservedPaise(0L)
                .expiresAt(now.plusDays(90))
                .expired(false)
                .createdAt(now)
                .build());
        return wallet;
    }

    public long calculateTaxPaise(long basePaise, int taxPercent) {
        return Math.round(basePaise * (taxPercent / 100.0));
    }

    @Transactional
    public Map<String, Object> getOverview(User actor, UUID requestedOrgId) {
        OrgWallet wallet = resolveOrgWallet(actor, requestedOrgId);
        // Sweep any lapsed unreserved credits automatically before presenting balance
        runExpirySweepInternal(wallet);

        List<WalletLedgerEntry> ledger = ledgerRepository.findByWalletIdOrderByCreatedAtDescReferenceIdDesc(wallet.getId());
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        List<WalletHold> pendingHolds = holdRepository.findByWalletIdAndStatusOrderByCreatedAtDesc(wallet.getId(), "PENDING");
        List<WalletManualRequest> manualRequests = manualRequestRepository.findByWalletIdOrderByCreatedAtDesc(wallet.getId());
        List<WalletAuditEntry> auditLogs = canOperateWalletAdmin(actor, wallet)
                ? auditRepository.findByWalletIdOrderByCreatedAtDesc(wallet.getId())
                : List.of();

        long aadhaarTax = calculateTaxPaise(wallet.getAadhaarRatePaise(), wallet.getTaxPercent());
        long simpleTax = calculateTaxPaise(wallet.getSimpleRatePaise(), wallet.getTaxPercent());
        long available = wallet.getAvailableBalancePaise();

        // Check crossing low threshold (FRD T18: fire alert notification flag once until recovery)
        boolean isLow = available <= wallet.getLowBalanceThresholdPaise();
        if (isLow && !wallet.isLowAlertTriggered()) {
            wallet.setLowAlertTriggered(true);
            orgWalletRepository.save(wallet);
        } else if (!isLow && wallet.isLowAlertTriggered()) {
            wallet.setLowAlertTriggered(false);
            orgWalletRepository.save(wallet);
        }

        // Next expiring lot info
        Optional<WalletCreditLot> nextLot = lots.stream()
                .filter(l -> !l.isExpired() && l.getRemainingPaise() > 0)
                .findFirst();

        // Ledger integrity check (Section 08/10 reconciliation)
        long ledgerSum = ledger.stream().mapToLong(WalletLedgerEntry::getAmountPaise).sum();
        boolean reconciled = ledgerSum == wallet.getPostedBalancePaise();

        // Sample + live monthly spend bars
        long currentMonthDebitsPaise = ledger.stream()
                .filter(e -> "Usage".equalsIgnoreCase(e.getEntryType()) && e.getCreatedAt() != null
                        && e.getCreatedAt().getMonthValue() == nowIst().getMonthValue()
                        && e.getCreatedAt().getYear() == nowIst().getYear())
                .mapToLong(e -> Math.abs(e.getAmountPaise()))
                .sum();

        List<Map<String, Object>> orgOptions = List.of();
        if (isMasterAdminRole(actor)) {
            orgOptions = organizationRepository.findAll().stream().map(o -> {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", o.getId().toString());
                m.put("name", o.getName());
                return m;
            }).toList();
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("walletId", wallet.getId().toString());
        resp.put("organizationId", wallet.getOrganization().getId().toString());
        resp.put("organizationName", wallet.getOrganization().getName());
        resp.put("orgCode", wallet.getOrgCode());
        resp.put("actorEmail", actor.getEmail());
        resp.put("actorRole", actor.getRole().name());
        resp.put("isMasterAdmin", isMasterAdminRole(actor));
        resp.put("canSwitchRole", canOperateWalletAdmin(actor, wallet));
        resp.put("hasTaxAuthority", hasTaxAuthority(actor));
        resp.put("organizations", orgOptions);

        resp.put("postedBalancePaise", wallet.getPostedBalancePaise());
        resp.put("pendingPaise", wallet.getPendingPaise());
        resp.put("availableBalancePaise", available);
        resp.put("lowBalanceThresholdPaise", wallet.getLowBalanceThresholdPaise());
        resp.put("isLowBalance", isLow);

        resp.put("aadhaarRatePaise", wallet.getAadhaarRatePaise());
        resp.put("aadhaarTaxPaise", aadhaarTax);
        resp.put("aadhaarTotalPaise", wallet.getAadhaarRatePaise() + aadhaarTax);
        resp.put("simpleRatePaise", wallet.getSimpleRatePaise());
        resp.put("simpleTaxPaise", simpleTax);
        resp.put("simpleTotalPaise", wallet.getSimpleRatePaise() + simpleTax);
        resp.put("taxPercent", wallet.getTaxPercent());
        resp.put("packageAmountPaise", wallet.getPackageAmountPaise());
        resp.put("packageBonusPaise", wallet.getPackageBonusPaise());
        resp.put("creditValidityDays", wallet.getCreditValidityDays());

        resp.put("nextExpiryDate", nextLot.map(l -> l.getExpiresAt().format(IST_DATE_FMT)).orElse("—"));
        resp.put("nextExpiryAmountPaise", nextLot.map(WalletCreditLot::getRemainingPaise).orElse(0L));
        resp.put("currentMonthSpendPaise", currentMonthDebitsPaise);
        resp.put("reconciled", reconciled);
        resp.put("ledgerSumPaise", ledgerSum);
        resp.put("razorpayConfigured", isRazorpayConfigured());
        resp.put("razorpayKeyId", isRazorpayConfigured() ? razorpayKeyId.trim() : "");
        resp.put("razorpayPaymentLink", (razorpayPaymentLink != null && !razorpayPaymentLink.isBlank())
                ? razorpayPaymentLink.trim() : "https://razorpay.me/@aadviktechieviewsprivatelimit");

        resp.put("creditLots", lots.stream().map(this::toLotDto).toList());
        resp.put("pendingHolds", pendingHolds.stream().map(this::toHoldDto).toList());
        resp.put("manualRequests", manualRequests.stream().map(this::toManualDto).toList());
        resp.put("ledger", ledger.stream().map(this::toLedgerDto).toList());
        resp.put("auditLogs", auditLogs.stream().map(this::toAuditDto).toList());
        return resp;
    }

    @Transactional
    public Map<String, Object> processRazorpayRecharge(User actor, UUID requestedOrgId, long amountPaise,
                                                       String outcome, String orderRef) {
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        if (amountPaise <= 0) {
            throw new IllegalArgumentException("Enter a positive INR amount.");
        }
        String status = outcome != null ? outcome.trim() : "Captured";
        if (!"Captured".equalsIgnoreCase(status)) {
            return Map.of(
                    "success", false,
                    "credited", false,
                    "message", status + " · No credit posted to wallet.",
                    "overview", getOverview(actor, wallet.getOrganization().getId())
            );
        }

        String idemp = (orderRef != null && !orderRef.isBlank())
                ? "RZP-" + orderRef.trim()
                : "RZP-" + UUID.randomUUID().toString().substring(0, 10);

        if (orderRef != null && !orderRef.isBlank()) {
            Optional<WalletLedgerEntry> globalDup = ledgerRepository.findFirstByIdempotencyKey(idemp);
            if (globalDup.isPresent()) {
                return Map.of(
                        "success", true,
                        "credited", false,
                        "message", "Payment already verified under receipt " + globalDup.get().getReferenceId() + " (idempotent).",
                        "receiptRef", globalDup.get().getReferenceId(),
                        "overview", getOverview(actor, wallet.getOrganization().getId())
                );
            }
        }

        LocalDateTime now = nowIst();
        String ref = nextLedgerRef(wallet);
        wallet.setPostedBalancePaise(wallet.getPostedBalancePaise() + amountPaise);
        orgWalletRepository.save(wallet);

        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet)
                .referenceId(ref)
                .entryType("Recharge")
                .activityName("Razorpay recharge")
                .details("Captured · " + wallet.getCreditValidityDays() + " days · " + idemp)
                .actorEmail(actor.getEmail())
                .branchOrSource("Razorpay")
                .amountPaise(amountPaise)
                .runningBalancePaise(wallet.getPostedBalancePaise())
                .idempotencyKey(idemp)
                .createdAt(now)
                .build());

        creditLotRepository.save(WalletCreditLot.builder()
                .wallet(wallet)
                .sourceTxRef(ref)
                .lotType("RECHARGE")
                .originalPaise(amountPaise)
                .remainingPaise(amountPaise)
                .reservedPaise(0L)
                .expiresAt(now.plusDays(wallet.getCreditValidityDays()))
                .expired(false)
                .createdAt(now)
                .build());

        if (amountPaise == wallet.getPackageAmountPaise() && wallet.getPackageBonusPaise() > 0) {
            long bonus = wallet.getPackageBonusPaise();
            String bonusRef = nextLedgerRef(wallet);
            wallet.setPostedBalancePaise(wallet.getPostedBalancePaise() + bonus);
            orgWalletRepository.save(wallet);

            ledgerRepository.save(WalletLedgerEntry.builder()
                    .wallet(wallet)
                    .referenceId(bonusRef)
                    .entryType("Bonus")
                    .activityName("Package bonus")
                    .details("Expires in " + wallet.getCreditValidityDays() + " days")
                    .actorEmail(actor.getEmail())
                    .branchOrSource("Package Bonus")
                    .amountPaise(bonus)
                    .runningBalancePaise(wallet.getPostedBalancePaise())
                    .idempotencyKey(idemp + "-BONUS")
                    .createdAt(now)
                    .build());

            creditLotRepository.save(WalletCreditLot.builder()
                    .wallet(wallet)
                    .sourceTxRef(bonusRef)
                    .lotType("BONUS")
                    .originalPaise(bonus)
                    .remainingPaise(bonus)
                    .reservedPaise(0L)
                    .expiresAt(now.plusDays(wallet.getCreditValidityDays()))
                    .expired(false)
                    .createdAt(now)
                    .build());
        }

        return Map.of(
                "success", true,
                "credited", true,
                "receiptRef", ref,
                "message", "Payment captured · Wallet credited (" + ref + ")",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    public Map<String, Object> createRazorpayOrder(User actor, UUID requestedOrgId, long amountPaise) throws Exception {
        if (!isRazorpayConfigured()) {
            throw new IllegalStateException("Razorpay API keys are not configured on the server yet.");
        }
        if (amountPaise <= 0) {
            throw new IllegalArgumentException("Enter a positive INR amount.");
        }
        OrgWallet wallet = resolveOrgWallet(actor, requestedOrgId);

        String auth = Base64.getEncoder().encodeToString((razorpayKeyId.trim() + ":" + razorpayKeySecret.trim()).getBytes(StandardCharsets.UTF_8));
        Map<String, Object> payload = Map.of(
                "amount", amountPaise,
                "currency", "INR",
                "receipt", "WLT-" + wallet.getOrgCode() + "-" + System.currentTimeMillis(),
                "notes", Map.of(
                        "orgId", wallet.getOrganization().getId().toString(),
                        "userEmail", actor.getEmail()
                )
        );

        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://api.razorpay.com/v1/orders"))
                .timeout(Duration.ofSeconds(25))
                .header("Authorization", "Basic " + auth)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload), StandardCharsets.UTF_8))
                .build();

        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            log.warn("Razorpay order creation failed: HTTP {} - {}", resp.statusCode(), resp.body());
            throw new IllegalStateException("Unable to create Razorpay order. Check Razorpay API keys.");
        }

        JsonNode json = objectMapper.readTree(resp.body());
        return Map.of(
                "success", true,
                "orderId", json.path("id").asText(),
                "keyId", razorpayKeyId.trim(),
                "amountPaise", amountPaise,
                "currency", "INR",
                "orgId", wallet.getOrganization().getId().toString()
        );
    }

    private JsonNode fetchRazorpayPayment(String paymentId) throws Exception {
        String auth = Base64.getEncoder().encodeToString((razorpayKeyId.trim() + ":" + razorpayKeySecret.trim()).getBytes(StandardCharsets.UTF_8));
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(15)).build();
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("https://api.razorpay.com/v1/payments/" + paymentId.trim()))
                .timeout(Duration.ofSeconds(20))
                .header("Authorization", "Basic " + auth)
                .GET()
                .build();
        HttpResponse<String> resp = client.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
            throw new IllegalArgumentException("Razorpay could not verify payment ID " + paymentId + " (HTTP " + resp.statusCode() + ").");
        }
        return objectMapper.readTree(resp.body());
    }

    @Transactional
    public Map<String, Object> verifyRazorpayPayment(User actor, UUID requestedOrgId, long amountPaise,
                                                     String orderId, String paymentId, String signature) throws Exception {
        if (!isRazorpayConfigured()) {
            throw new IllegalStateException("Razorpay API keys are not configured.");
        }
        if (orderId == null || orderId.isBlank() || paymentId == null || paymentId.isBlank() || signature == null || signature.isBlank()) {
            throw new IllegalArgumentException("Missing Razorpay order ID, payment ID, or signature.");
        }

        String expectedSig = hmacSha256Hex(orderId.trim() + "|" + paymentId.trim(), razorpayKeySecret.trim());
        if (!MessageDigest.isEqual(expectedSig.getBytes(StandardCharsets.UTF_8), signature.trim().getBytes(StandardCharsets.UTF_8))) {
            throw new SecurityException("Razorpay signature verification failed.");
        }

        JsonNode pJson = fetchRazorpayPayment(paymentId.trim());
        String rzpStatus = pJson.path("status").asText("");
        long paidPaise = pJson.path("amount").asLong(0);
        String currency = pJson.path("currency").asText("INR");
        if (!"captured".equalsIgnoreCase(rzpStatus) && !"authorized".equalsIgnoreCase(rzpStatus)) {
            return Map.of("success", false, "credited", false, "message", "Payment not captured (status: " + rzpStatus + "). No credit posted.");
        }
        if (!"INR".equalsIgnoreCase(currency) || paidPaise != amountPaise) {
            throw new IllegalStateException("Payment currency or amount mismatch. Queued for review.");
        }

        return processRazorpayRecharge(actor, requestedOrgId, amountPaise, "Captured", paymentId.trim());
    }

    @Transactional
    public Map<String, Object> handleRazorpayWebhook(String rawBody, String sigHeader) throws Exception {
        if (razorpayWebhookSecret == null || razorpayWebhookSecret.isBlank()) {
            return Map.of("ignored", true, "reason", "Webhook secret not configured");
        }
        String expected = hmacSha256Hex(rawBody, razorpayWebhookSecret.trim());
        if (sigHeader == null || !MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8), sigHeader.trim().getBytes(StandardCharsets.UTF_8))) {
            throw new SecurityException("Invalid Razorpay webhook signature");
        }

        JsonNode root = objectMapper.readTree(rawBody);
        String event = root.path("event").asText("");
        if (!"payment.captured".equalsIgnoreCase(event) && !"order.paid".equalsIgnoreCase(event)) {
            return Map.of("received", true, "event", event);
        }

        JsonNode paymentEntity = root.path("payload").path("payment").path("entity");
        String paymentId = paymentEntity.path("id").asText("");
        long amountPaise = paymentEntity.path("amount").asLong(0);
        String orgIdStr = paymentEntity.path("notes").path("orgId").asText("");
        String userEmail = paymentEntity.path("notes").path("userEmail").asText("");
        String payerEmail = paymentEntity.path("email").asText("");

        if (paymentId.isBlank() || amountPaise <= 0) {
            return Map.of("received", true, "note", "Payment missing paymentId or positive amount");
        }

        // 1. Direct order match via notes.orgId
        if (!orgIdStr.isBlank()) {
            UUID orgId = UUID.fromString(orgIdStr);
            Organization org = organizationRepository.findById(orgId).orElse(null);
            if (org != null) {
                User syntheticActor = User.builder()
                        .email(!userEmail.isBlank() ? userEmail : "razorpay-webhook")
                        .organization(org)
                        .role(User.Role.COMPANY_ADMIN)
                        .build();
                return processRazorpayRecharge(syntheticActor, orgId, amountPaise, "Captured", paymentId);
            }
        }

        // 2. Razorpay.me / fallback match via submitted Payment ID
        Optional<WalletManualRequest> pendingReq = manualRequestRepository.findFirstByPaymentRefIgnoreCase(paymentId);
        if (pendingReq.isPresent() && "PENDING".equalsIgnoreCase(pendingReq.get().getStatus())) {
            WalletManualRequest req = pendingReq.get();
            Organization org = req.getWallet().getOrganization();
            req.setStatus("APPROVED");
            req.setAmountPaise(amountPaise);
            req.setDecisionReason("Verified automatically via Razorpay webhook");
            req.setDecidedByEmail("razorpay-webhook");
            req.setDecidedAt(nowIst());
            manualRequestRepository.save(req);

            User syntheticActor = User.builder()
                    .email(req.getSubmittedByEmail())
                    .organization(org)
                    .role(User.Role.COMPANY_ADMIN)
                    .build();
            return processRazorpayRecharge(syntheticActor, org.getId(), amountPaise, "Captured", paymentId);
        }

        // 3. Razorpay.me match via payer email to registered SignEase user account
        if (!payerEmail.isBlank()) {
            Optional<User> matchedUser = userRepository.findByEmail(payerEmail.trim().toLowerCase());
            if (matchedUser.isPresent() && matchedUser.get().getOrganization() != null) {
                Organization org = matchedUser.get().getOrganization();
                return processRazorpayRecharge(matchedUser.get(), org.getId(), amountPaise, "Captured", paymentId);
            }
        }

        return Map.of("received", true, "note", "Payment captured on Razorpay.me; awaiting manual claim or matching user email");
    }

    private String hmacSha256Hex(String data, String secret) throws Exception {
        Mac sha256Hmac = Mac.getInstance("HmacSHA256");
        SecretKeySpec secretKey = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        sha256Hmac.init(secretKey);
        byte[] hash = sha256Hmac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : hash) {
            String h = Integer.toHexString(0xff & b);
            if (h.length() == 1) hex.append('0');
            hex.append(h);
        }
        return hex.toString();
    }

    @Transactional
    public Map<String, Object> submitManualRequest(User actor, UUID requestedOrgId, String paymentRef,
                                                   long amountPaise, String proofNote) {
        OrgWallet wallet = resolveOrgWallet(actor, requestedOrgId);
        if (amountPaise <= 0) {
            throw new IllegalArgumentException("Enter a positive INR amount.");
        }
        String cleanRef = paymentRef != null ? paymentRef.trim() : "";
        if (cleanRef.isEmpty()) {
            throw new IllegalArgumentException("Payment reference is required.");
        }
        if (manualRequestRepository.findFirstByPaymentRefIgnoreCase(cleanRef).isPresent()
                || ledgerRepository.findFirstByIdempotencyKey("RZP-" + cleanRef).isPresent()) {
            throw new IllegalArgumentException("Duplicate payment reference (" + cleanRef + "). Already submitted or credited.");
        }

        // If Razorpay API keys are configured and payer entered a Razorpay Payment ID (pay_...),
        // verify it live against Razorpay and credit exact captured INR immediately.
        if (isRazorpayConfigured() && cleanRef.startsWith("pay_")) {
            try {
                JsonNode pJson = fetchRazorpayPayment(cleanRef);
                String rzpStatus = pJson.path("status").asText("");
                long paidPaise = pJson.path("amount").asLong(0);
                String currency = pJson.path("currency").asText("INR");
                if (!"INR".equalsIgnoreCase(currency) || paidPaise <= 0) {
                    throw new IllegalArgumentException("Razorpay payment currency/amount invalid.");
                }
                if (!"captured".equalsIgnoreCase(rzpStatus) && !"authorized".equalsIgnoreCase(rzpStatus)) {
                    throw new IllegalArgumentException("Razorpay payment status is '" + rzpStatus + "' (not captured yet).");
                }
                manualRequestRepository.save(WalletManualRequest.builder()
                        .wallet(wallet)
                        .paymentRef(cleanRef)
                        .amountPaise(paidPaise)
                        .proofNote(proofNote != null && !proofNote.isBlank() ? proofNote.trim() : "Verified via Razorpay API")
                        .submittedByEmail(actor.getEmail())
                        .submittedByAdmin(isMasterAdminRole(actor))
                        .status("APPROVED")
                        .decisionReason("Auto-verified via Razorpay Payment ID")
                        .decidedByEmail("razorpay-api")
                        .decidedAt(nowIst())
                        .createdAt(nowIst())
                        .build());

                return processRazorpayRecharge(actor, wallet.getOrganization().getId(), paidPaise, "Captured", cleanRef);
            } catch (IllegalArgumentException ex) {
                throw ex;
            } catch (Exception ex) {
                log.warn("Auto-verification for {} failed, falling back to manual queue: {}", cleanRef, ex.getMessage());
            }
        }

        boolean adminRec = isMasterAdminRole(actor);
        if (adminRec && (proofNote == null || proofNote.isBlank())) {
            throw new IllegalArgumentException("Master Admin must enter a reason/proof note when recording on behalf of client.");
        }

        manualRequestRepository.save(WalletManualRequest.builder()
                .wallet(wallet)
                .paymentRef(cleanRef)
                .amountPaise(amountPaise)
                .proofNote(proofNote != null ? proofNote.trim() : "")
                .submittedByEmail(actor.getEmail())
                .submittedByAdmin(adminRec)
                .status("PENDING")
                .createdAt(nowIst())
                .build());

        if (adminRec) {
            logAudit(wallet, actor.getEmail(), "Submitted fallback request " + cleanRef,
                    "Pending manual review", "Amount ₹" + String.format("%.2f", amountPaise / 100.0), proofNote);
        }

        return Map.of(
                "success", true,
                "message", "Payment " + fmtPaise(amountPaise) + " (" + cleanRef + ") recorded in Payment History · Awaiting Master Admin approval.",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    @Transactional
    public Map<String, Object> decideManualRequest(User actor, UUID requestedOrgId, UUID requestId,
                                                   boolean approve, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Decision requires a mandatory reason.");
        }
        WalletManualRequest req = manualRequestRepository.findById(requestId)
                .orElseThrow(() -> new IllegalArgumentException("Manual request not found"));
        OrgWallet wallet = lockWallet(req.getWallet().getId());
        if (!canOperateWalletAdmin(actor, wallet)) {
            throw new SecurityException("Only Master Admin can approve or reject manual requests.");
        }

        if (!"PENDING".equalsIgnoreCase(req.getStatus())) {
            throw new IllegalStateException("Already decided (" + req.getStatus() + "). Processed requests cannot be changed.");
        }

        LocalDateTime now = nowIst();
        String cleanReason = reason.trim();
        req.setStatus(approve ? "APPROVED" : "REJECTED");
        req.setDecisionReason(cleanReason);
        req.setDecidedByEmail(actor.getEmail());
        req.setDecidedAt(now);
        manualRequestRepository.save(req);

        if (approve) {
            long amt = req.getAmountPaise();
            long before = wallet.getPostedBalancePaise();
            String ref = nextLedgerRef(wallet);
            wallet.setPostedBalancePaise(before + amt);
            orgWalletRepository.save(wallet);

            ledgerRepository.save(WalletLedgerEntry.builder()
                    .wallet(wallet)
                    .referenceId(ref)
                    .entryType("Recharge")
                    .activityName("Manual recharge")
                    .details(req.getPaymentRef() + " · " + cleanReason)
                    .actorEmail(actor.getEmail())
                    .branchOrSource("Manual Fallback")
                    .amountPaise(amt)
                    .runningBalancePaise(wallet.getPostedBalancePaise())
                    .reason(cleanReason)
                    .idempotencyKey("MAN-" + req.getId())
                    .createdAt(now)
                    .build());

            creditLotRepository.save(WalletCreditLot.builder()
                    .wallet(wallet)
                    .sourceTxRef(ref)
                    .lotType("RECHARGE")
                    .originalPaise(amt)
                    .remainingPaise(amt)
                    .reservedPaise(0L)
                    .expiresAt(now.plusDays(wallet.getCreditValidityDays()))
                    .expired(false)
                    .createdAt(now)
                    .build());

            logAudit(wallet, actor.getEmail(), "Approved manual request " + req.getPaymentRef(),
                    fmtPaise(before), fmtPaise(wallet.getPostedBalancePaise()), cleanReason);
        } else {
            logAudit(wallet, actor.getEmail(), "Rejected manual request " + req.getPaymentRef(),
                    "Pending", "Rejected", cleanReason);
        }

        return Map.of(
                "success", true,
                "message", approve ? "Approved · Wallet credited." : "Rejected · Client notified with reason.",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    /**
     * FRD Section 05 & 06: Quote -> Reserve -> Execute/Simulate -> Settle or Keep Pending.
     */
    @Transactional
    public Map<String, Object> executeSignatureCall(User actor, UUID requestedOrgId, String methodChoice,
                                                    String apiResult, String documentRef, String signerRef,
                                                    String customAttemptKey) {
        if ("LOCAL_FAIL".equalsIgnoreCase(apiResult)) {
            return Map.of(
                    "success", true,
                    "charged", false,
                    "message", "Blocked locally · No charge incurred (₹0.00)."
            );
        }

        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        runExpirySweepInternal(wallet);

        List<String> methods = "BOTH".equalsIgnoreCase(methodChoice)
                ? List.of("AADHAAR", "SIMPLE")
                : List.of("AADHAAR".equalsIgnoreCase(methodChoice) ? "AADHAAR" : "SIMPLE");

        // 1. Calculate combined quote incl. tax
        long totalNeeded = 0L;
        List<long[]> quotes = new ArrayList<>();
        for (String m : methods) {
            long base = "AADHAAR".equals(m) ? wallet.getAadhaarRatePaise() : wallet.getSimpleRatePaise();
            long tax = calculateTaxPaise(base, wallet.getTaxPercent());
            long total = base + tax;
            quotes.add(new long[]{base, tax, total});
            totalNeeded += total;
        }

        long available = wallet.getAvailableBalancePaise();
        if (available < totalNeeded) {
            long shortfall = totalNeeded - available;
            throw new IllegalStateException("Insufficient balance · Shortfall: " + fmtPaise(shortfall)
                    + ". Available: " + fmtPaise(available) + ", Required: " + fmtPaise(totalNeeded) + ". No request sent.");
        }

        LocalDateTime now = nowIst();
        boolean isTimeout = "TIMEOUT".equalsIgnoreCase(apiResult);
        List<String> postedRefs = new ArrayList<>();

        for (int i = 0; i < methods.size(); i++) {
            String m = methods.get(i);
            long base = quotes.get(i)[0];
            long tax = quotes.get(i)[1];
            long total = quotes.get(i)[2];
            String attemptKey = (customAttemptKey != null && !customAttemptKey.isBlank())
                    ? customAttemptKey + "-" + m
                    : "ATT-" + UUID.randomUUID().toString().substring(0, 10) + "-" + m;

            Optional<WalletHold> existingHold = holdRepository.findByWalletIdAndAttemptKey(wallet.getId(), attemptKey);
            if (existingHold.isPresent()) {
                continue; // Idempotent retry guard (FRD T03/T10)
            }

            // Step 4: Reserve funds & protect FEFO lots
            reserveLotsFefo(wallet, total);
            wallet.setPendingPaise(wallet.getPendingPaise() + total);
            WalletHold hold = holdRepository.save(WalletHold.builder()
                    .wallet(wallet)
                    .attemptKey(attemptKey)
                    .documentRef(documentRef)
                    .signerRef(signerRef)
                    .signatureMethod(m)
                    .basePaise(base)
                    .taxPaise(tax)
                    .taxPercent(wallet.getTaxPercent())
                    .totalPaise(total)
                    .status("PENDING")
                    .responseCode(apiResult)
                    .createdAt(now)
                    .build());

            if (!isTimeout) {
                String ref = settleHoldInternal(wallet, hold, apiResult, actor.getEmail());
                postedRefs.add(ref);
            }
        }
        orgWalletRepository.save(wallet);

        String msg = isTimeout
                ? "Timeout · Funds reserved as Pending awaiting reconciliation."
                : "Charged " + fmtPaise(totalNeeded) + " (" + String.join(", ", postedRefs) + ") · Response: " + apiResult;

        return Map.of(
                "success", true,
                "charged", !isTimeout,
                "totalChargedPaise", totalNeeded,
                "references", postedRefs,
                "message", msg,
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    /**
     * Charge organisation prepaid wallet when sending a document for signature.
     * Enforces sufficient available balance before email/WhatsApp dispatch and settles usage once per signer.
     */
    @Transactional
    public Map<String, Object> chargeDocumentSend(Organization org, User senderActor, String documentId,
                                                String documentTitle, List<SignerInvite> invites) {
        if (invites == null || invites.isEmpty()) {
            return Map.of("charged", false, "totalChargedPaise", 0L);
        }
        User actor = senderActor != null
                ? senderActor
                : User.builder().email("sender@signease").organization(org).role(User.Role.SIGNER).build();
        UUID orgId = org != null ? org.getId() : null;
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, orgId).getId());
        runExpirySweepInternal(wallet);

        List<SignerInvite> toCharge = new ArrayList<>();
        List<String> methods = new ArrayList<>();
        List<String> attemptKeys = new ArrayList<>();
        List<long[]> quotes = new ArrayList<>();
        long totalNeeded = 0L;

        for (SignerInvite inv : invites) {
            String signerEmail = inv.getSignerEmail() != null ? inv.getSignerEmail().trim().toLowerCase() : "signer";
            boolean isAadhaar = "AADHAAR_ESIGN".equalsIgnoreCase(inv.getAllowedSignatureType())
                    || "AADHAAR_ESIGN".equalsIgnoreCase(inv.getVerificationMethod());
            String method = isAadhaar ? "AADHAAR" : "SIMPLE";
            String attemptKey = "SEND-" + documentId + "-" + signerEmail + "-" + method;
            if (holdRepository.findByWalletIdAndAttemptKey(wallet.getId(), attemptKey).isPresent()) {
                continue;
            }
            long base = isAadhaar ? wallet.getAadhaarRatePaise() : wallet.getSimpleRatePaise();
            long tax = calculateTaxPaise(base, wallet.getTaxPercent());
            long total = base + tax;
            toCharge.add(inv);
            methods.add(method);
            attemptKeys.add(attemptKey);
            quotes.add(new long[]{base, tax, total});
            totalNeeded += total;
        }

        if (toCharge.isEmpty() || totalNeeded <= 0) {
            return Map.of("charged", false, "totalChargedPaise", 0L);
        }

        long available = wallet.getAvailableBalancePaise();
        if (available < totalNeeded) {
            long shortfall = totalNeeded - available;
            throw new IllegalStateException("Insufficient wallet balance · Shortfall: " + fmtPaise(shortfall)
                    + " (Available: " + fmtPaise(available) + ", Required: " + fmtPaise(totalNeeded)
                    + "). Please recharge your wallet before sending.");
        }

        LocalDateTime now = nowIst();
        List<String> postedRefs = new ArrayList<>();
        String docLabel = (documentTitle != null && !documentTitle.isBlank()) ? documentTitle : documentId;

        for (int i = 0; i < toCharge.size(); i++) {
            SignerInvite inv = toCharge.get(i);
            String m = methods.get(i);
            long base = quotes.get(i)[0];
            long tax = quotes.get(i)[1];
            long total = quotes.get(i)[2];

            reserveLotsFefo(wallet, total);
            wallet.setPendingPaise(wallet.getPendingPaise() + total);
            WalletHold hold = holdRepository.save(WalletHold.builder()
                    .wallet(wallet)
                    .attemptKey(attemptKeys.get(i))
                    .documentRef(docLabel)
                    .signerRef(inv.getSignerEmail())
                    .signatureMethod(m)
                    .basePaise(base)
                    .taxPaise(tax)
                    .taxPercent(wallet.getTaxPercent())
                    .totalPaise(total)
                    .status("PENDING")
                    .responseCode("SENT")
                    .createdAt(now)
                    .build());

            String ref = settleHoldInternal(wallet, hold, "Document Sent", actor.getEmail());
            postedRefs.add(ref);
        }

        boolean isLow = wallet.getAvailableBalancePaise() <= wallet.getLowBalanceThresholdPaise();
        if (isLow && !wallet.isLowAlertTriggered()) {
            wallet.setLowAlertTriggered(true);
        }
        orgWalletRepository.save(wallet);

        return Map.of(
                "charged", true,
                "totalChargedPaise", totalNeeded,
                "references", postedRefs
        );
    }

    /**
     * Live integration helper for SignEase SigningService.
     * Avoids double-charging if the signer was already billed when the document was sent;
     * charges only the difference if a signer sent under Simple mode completes with Aadhaar eSign.
     */
    @Transactional
    public void chargeLiveSignature(Organization org, User signerActor, String documentId, String signerEmail, boolean isAadhaar) {
        User actor = signerActor != null
                ? signerActor
                : User.builder().email(signerEmail).organization(org).role(User.Role.SIGNER).build();
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, org != null ? org.getId() : null).getId());
        String cleanEmail = signerEmail != null ? signerEmail.trim().toLowerCase() : "signer";

        Optional<WalletHold> sentAadhaar = holdRepository.findByWalletIdAndAttemptKey(wallet.getId(), "SEND-" + documentId + "-" + cleanEmail + "-AADHAAR");
        if (sentAadhaar.isPresent()) {
            return; // Full Aadhaar fee already deducted on send
        }

        Optional<WalletHold> sentSimple = holdRepository.findByWalletIdAndAttemptKey(wallet.getId(), "SEND-" + documentId + "-" + cleanEmail + "-SIMPLE");
        if (sentSimple.isPresent()) {
            if (!isAadhaar) {
                return; // Simple fee already deducted on send
            }
            // Signer upgraded from Simple/ANY to Aadhaar eSign -> charge only upgrade differential
            String upgradeKey = "UPGRADE-" + documentId + "-" + cleanEmail;
            if (holdRepository.findByWalletIdAndAttemptKey(wallet.getId(), upgradeKey).isPresent()) {
                return;
            }
            runExpirySweepInternal(wallet);
            long alreadyPaid = sentSimple.get().getTotalPaise();
            long aaBase = wallet.getAadhaarRatePaise();
            long aaTax = calculateTaxPaise(aaBase, wallet.getTaxPercent());
            long aaTotal = aaBase + aaTax;
            long diff = aaTotal - alreadyPaid;
            if (diff <= 0) return;

            long available = wallet.getAvailableBalancePaise();
            if (available < diff) {
                throw new IllegalStateException("Insufficient wallet balance for Aadhaar eSign upgrade · Shortfall: "
                        + fmtPaise(diff - available) + ".");
            }
            long diffBase = Math.max(0L, aaBase - sentSimple.get().getBasePaise());
            long diffTax = Math.max(0L, diff - diffBase);

            reserveLotsFefo(wallet, diff);
            wallet.setPendingPaise(wallet.getPendingPaise() + diff);
            WalletHold hold = holdRepository.save(WalletHold.builder()
                    .wallet(wallet)
                    .attemptKey(upgradeKey)
                    .documentRef(sentSimple.get().getDocumentRef())
                    .signerRef(cleanEmail)
                    .signatureMethod("AADHAAR")
                    .basePaise(diffBase)
                    .taxPaise(diffTax)
                    .taxPercent(wallet.getTaxPercent())
                    .totalPaise(diff)
                    .status("PENDING")
                    .responseCode("AADHAAR_UPGRADE")
                    .createdAt(nowIst())
                    .build());
            settleHoldInternal(wallet, hold, "Aadhaar Upgrade", actor.getEmail());
            orgWalletRepository.save(wallet);
            return;
        }

        // Legacy documents sent prior to send-time billing
        String attemptKey = "LIVE-" + documentId + "-" + cleanEmail;
        executeSignatureCall(
                actor,
                wallet.getOrganization().getId(),
                isAadhaar ? "AADHAAR" : "SIMPLE",
                "200",
                documentId,
                signerEmail,
                attemptKey
        );
    }

    @Transactional
    public Map<String, Object> resolveHold(User actor, UUID requestedOrgId, UUID holdId, boolean lateResponse) {
        WalletHold hold = holdRepository.findById(holdId)
                .orElseThrow(() -> new IllegalArgumentException("Pending reservation not found"));
        OrgWallet wallet = lockWallet(hold.getWallet().getId());

        if (!isMasterAdminRole(actor) && (actor.getOrganization() == null || !actor.getOrganization().getId().equals(wallet.getOrganization().getId()))) {
            throw new SecurityException("Access denied.");
        }
        if (!"PENDING".equalsIgnoreCase(hold.getStatus())) {
            throw new IllegalStateException("Reservation already resolved (" + hold.getStatus() + ").");
        }

        if (lateResponse) {
            // FRD T10 & T12: Late response settles ONCE at original quoted price
            String ref = settleHoldInternal(wallet, hold, "Late response", actor.getEmail());
            orgWalletRepository.save(wallet);
            return Map.of(
                    "success", true,
                    "message", "Charged once at original quoted price (" + ref + ").",
                    "overview", getOverview(actor, wallet.getOrganization().getId())
            );
        } else {
            // Confirmed no response: release pending hold & free protected shares
            wallet.setPendingPaise(Math.max(0L, wallet.getPendingPaise() - hold.getTotalPaise()));
            releaseLotsFefo(wallet, hold.getTotalPaise());
            hold.setStatus("RELEASED");
            hold.setSettledAt(nowIst());
            holdRepository.save(hold);
            orgWalletRepository.save(wallet);
            // Sweep any lot whose protected share just released past expiry
            runExpirySweepInternal(wallet);
            return Map.of(
                    "success", true,
                    "message", "Confirmed no response · Pending funds released back to available balance.",
                    "overview", getOverview(actor, wallet.getOrganization().getId())
            );
        }
    }

    private String settleHoldInternal(OrgWallet wallet, WalletHold hold, String responseCode, String actorEmail) {
        LocalDateTime now = nowIst();
        long total = hold.getTotalPaise();

        wallet.setPendingPaise(Math.max(0L, wallet.getPendingPaise() - total));
        wallet.setPostedBalancePaise(Math.max(0L, wallet.getPostedBalancePaise() - total));
        consumeReservedLotsFefo(wallet, total);

        hold.setStatus("SETTLED");
        hold.setResponseCode(responseCode);
        hold.setSettledAt(now);
        holdRepository.save(hold);

        String ref = nextLedgerRef(wallet);
        String label = "AADHAAR".equals(hold.getSignatureMethod()) ? "Aadhaar eSign" : "Simple signature";
        String detail = fmtPaise(hold.getBasePaise()) + " + " + fmtPaise(hold.getTaxPaise()) + " tax (" + hold.getTaxPercent() + "%) · "
                + (responseCode != null ? responseCode : "200")
                + (hold.getSignerRef() != null && !hold.getSignerRef().isBlank() ? " · " + hold.getSignerRef() : "");

        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet)
                .referenceId(ref)
                .entryType("Usage")
                .activityName(label)
                .details(detail)
                .actorEmail(actorEmail)
                .branchOrSource(hold.getDocumentRef() != null ? hold.getDocumentRef() : "Signing API")
                .documentRef(hold.getDocumentRef())
                .basePaise(hold.getBasePaise())
                .taxPaise(hold.getTaxPaise())
                .taxPercent(hold.getTaxPercent())
                .amountPaise(-total)
                .runningBalancePaise(wallet.getPostedBalancePaise())
                .idempotencyKey("HOLD-" + hold.getId())
                .createdAt(now)
                .build());

        return ref;
    }

    @Transactional
    public Map<String, Object> savePricing(User actor, UUID requestedOrgId, long aadhaarBasePaise, long simpleBasePaise,
                                           Integer taxPercent, long packAmountPaise, long packBonusPaise,
                                           int validityDays, String reason) {
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        if (!canOperateWalletAdmin(actor, wallet)) {
            throw new SecurityException("Only Master Admin can update pricing & packages.");
        }
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Reason is mandatory for pricing changes.");
        }
        if (aadhaarBasePaise <= 0 || simpleBasePaise <= 0 || packAmountPaise <= 0 || packBonusPaise < 0 || validityDays <= 0) {
            throw new IllegalArgumentException("Check amounts and validity days (must be positive).");
        }
        if (taxPercent != null && taxPercent != wallet.getTaxPercent()) {
            if (!hasTaxAuthority(actor)) {
                throw new SecurityException("Access denied (T17): Only Super/Master Admin with Tax Authority can modify tax rates.");
            }
            if (taxPercent < 0 || taxPercent > 100) {
                throw new IllegalArgumentException("Tax percent must be between 0 and 100.");
            }
        }

        String before = String.format("Aadhaar ₹%.2f, Simple ₹%.2f, Tax %d%%, Pack ₹%.2f + ₹%.2f (%dd)",
                wallet.getAadhaarRatePaise() / 100.0, wallet.getSimpleRatePaise() / 100.0, wallet.getTaxPercent(),
                wallet.getPackageAmountPaise() / 100.0, wallet.getPackageBonusPaise() / 100.0, wallet.getCreditValidityDays());

        wallet.setAadhaarRatePaise(aadhaarBasePaise);
        wallet.setSimpleRatePaise(simpleBasePaise);
        if (taxPercent != null) wallet.setTaxPercent(taxPercent);
        wallet.setPackageAmountPaise(packAmountPaise);
        wallet.setPackageBonusPaise(packBonusPaise);
        wallet.setCreditValidityDays(validityDays);
        orgWalletRepository.save(wallet);

        String after = String.format("Aadhaar ₹%.2f, Simple ₹%.2f, Tax %d%%, Pack ₹%.2f + ₹%.2f (%dd)",
                wallet.getAadhaarRatePaise() / 100.0, wallet.getSimpleRatePaise() / 100.0, wallet.getTaxPercent(),
                wallet.getPackageAmountPaise() / 100.0, wallet.getPackageBonusPaise() / 100.0, wallet.getCreditValidityDays());

        logAudit(wallet, actor.getEmail(), "Updated pricing & packages", before, after, reason.trim());

        return Map.of(
                "success", true,
                "message", "Saved rates & package for future activity (in-flight pending calls retain original quote).",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    @Transactional
    public Map<String, Object> postCorrection(User actor, UUID requestedOrgId, String originalRef,
                                              int actionCode, long extraPaise, String reason) {
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        if (!canOperateWalletAdmin(actor, wallet)) {
            throw new SecurityException("Only Master Admin can post ledger corrections.");
        }
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Mandatory reason is required before posting an adjustment.");
        }
        String cleanReason = reason.trim();
        LocalDateTime now = nowIst();
        long deltaPaise;
        String activity;
        String linkRef = null;
        WalletLedgerEntry origEntry = null;

        if (actionCode == 0 || actionCode == 1) {
            if (originalRef == null || originalRef.isBlank()) {
                throw new IllegalArgumentException("Select an original transaction to reverse or refund.");
            }
            origEntry = ledgerRepository.findByWalletIdAndReferenceId(wallet.getId(), originalRef.trim())
                    .orElseThrow(() -> new IllegalArgumentException("Original ledger entry not found: " + originalRef));
            if (origEntry.isCorrected() || "Correction".equalsIgnoreCase(origEntry.getEntryType())) {
                throw new IllegalStateException("Each original entry can only be corrected once.");
            }
            if (actionCode == 1 && !"Usage".equalsIgnoreCase(origEntry.getEntryType())) {
                throw new IllegalArgumentException("Service charge refund is only valid for Usage debits.");
            }
            deltaPaise = -origEntry.getAmountPaise();
            activity = actionCode == 0 ? "Reversal" : "Refund";
            linkRef = origEntry.getReferenceId();
        } else if (actionCode == 2 || actionCode == 3) {
            if (extraPaise <= 0) {
                throw new IllegalArgumentException("Enter a positive INR amount for Promotional credit or Cashback.");
            }
            deltaPaise = extraPaise;
            activity = actionCode == 2 ? "Promotion" : "Cashback";
        } else {
            throw new IllegalArgumentException("Invalid correction action.");
        }

        if (wallet.getAvailableBalancePaise() + deltaPaise < 0 || wallet.getPostedBalancePaise() + deltaPaise < 0) {
            throw new IllegalStateException("Blocked: adjustment would push wallet balance negative.");
        }

        long before = wallet.getPostedBalancePaise();
        wallet.setPostedBalancePaise(before + deltaPaise);
        String newRef = nextLedgerRef(wallet);
        orgWalletRepository.save(wallet);

        if (origEntry != null) {
            origEntry.setCorrected(true);
            ledgerRepository.save(origEntry);
        }

        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet)
                .referenceId(newRef)
                .entryType("Correction")
                .activityName(activity)
                .details((linkRef != null ? linkRef + " · " : "") + cleanReason)
                .actorEmail(actor.getEmail())
                .branchOrSource("Master Admin Adjustment")
                .basePaise(origEntry != null ? origEntry.getBasePaise() : 0L)
                .taxPaise(origEntry != null ? origEntry.getTaxPaise() : 0L)
                .taxPercent(origEntry != null ? origEntry.getTaxPercent() : 0)
                .amountPaise(deltaPaise)
                .runningBalancePaise(wallet.getPostedBalancePaise())
                .originalRef(linkRef)
                .reason(cleanReason)
                .idempotencyKey("CORR-" + newRef)
                .createdAt(now)
                .build());

        if (deltaPaise > 0) {
            creditLotRepository.save(WalletCreditLot.builder()
                    .wallet(wallet)
                    .sourceTxRef(newRef)
                    .lotType(actionCode == 2 ? "PROMOTION" : actionCode == 3 ? "CASHBACK" : "REFUND")
                    .originalPaise(deltaPaise)
                    .remainingPaise(deltaPaise)
                    .reservedPaise(0L)
                    .expiresAt(now.plusDays(wallet.getCreditValidityDays()))
                    .expired(false)
                    .createdAt(now)
                    .build());
        } else {
            deductDirectLotsFefo(wallet, Math.abs(deltaPaise));
        }

        logAudit(wallet, actor.getEmail(), activity + (linkRef != null ? " on " + linkRef : ""),
                fmtPaise(before), fmtPaise(wallet.getPostedBalancePaise()), cleanReason);

        return Map.of(
                "success", true,
                "message", "Adjustment posted (" + newRef + ").",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    @Transactional
    public Map<String, Object> updateThreshold(User actor, UUID requestedOrgId, long thresholdPaise) {
        if (thresholdPaise <= 0) {
            throw new IllegalArgumentException("Enter a positive threshold amount.");
        }
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        long before = wallet.getLowBalanceThresholdPaise();
        wallet.setLowBalanceThresholdPaise(thresholdPaise);
        wallet.setLowAlertTriggered(wallet.getAvailableBalancePaise() <= thresholdPaise);
        orgWalletRepository.save(wallet);

        if (isMasterAdminRole(actor)) {
            logAudit(wallet, actor.getEmail(), "Updated low-balance threshold",
                    fmtPaise(before), fmtPaise(thresholdPaise), "Alert configuration");
        }

        return Map.of(
                "success", true,
                "message", "Low balance threshold updated to " + fmtPaise(thresholdPaise),
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    @Transactional
    public Map<String, Object> runExpirySweep(User actor, UUID requestedOrgId) {
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        long expiredTotal = runExpirySweepInternal(wallet);
        return Map.of(
                "success", true,
                "expiredPaise", expiredTotal,
                "message", expiredTotal > 0
                        ? "Expired " + fmtPaise(expiredTotal) + " in unused overdue credit lots."
                        : "No unused overdue credits to expire.",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    private long runExpirySweepInternal(OrgWallet wallet) {
        LocalDateTime now = nowIst();
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        long totalExpired = 0L;

        for (WalletCreditLot lot : lots) {
            if (lot.getExpiresAt().isAfter(now)) continue;
            // FRD Section 07 & T15: Protect reserved share while pending; expire unreserved unused remainder once
            long unused = Math.max(0L, lot.getRemainingPaise() - lot.getReservedPaise());
            if (unused > 0) {
                lot.setRemainingPaise(lot.getRemainingPaise() - unused);
                wallet.setPostedBalancePaise(Math.max(0L, wallet.getPostedBalancePaise() - unused));
                String ref = nextLedgerRef(wallet);
                ledgerRepository.save(WalletLedgerEntry.builder()
                        .wallet(wallet)
                        .referenceId(ref)
                        .entryType("Expiry")
                        .activityName("Credit expiry")
                        .details("Expired unused share from " + lot.getSourceTxRef() + " (" + lot.getLotType() + ")")
                        .actorEmail("system")
                        .branchOrSource("Expiry Job")
                        .amountPaise(-unused)
                        .runningBalancePaise(wallet.getPostedBalancePaise())
                        .originalRef(lot.getSourceTxRef())
                        .idempotencyKey("EXP-" + lot.getId() + "-" + ref)
                        .createdAt(now)
                        .build());
                totalExpired += unused;
            }
            if (lot.getReservedPaise() == 0) {
                lot.setExpired(true);
            }
            creditLotRepository.save(lot);
        }
        if (totalExpired > 0) {
            orgWalletRepository.save(wallet);
        }
        return totalExpired;
    }

    @Transactional
    public Map<String, Object> resetDemoSampleData(User actor, UUID requestedOrgId) {
        OrgWallet wallet = lockWallet(resolveOrgWallet(actor, requestedOrgId).getId());
        creditLotRepository.deleteByWalletId(wallet.getId());
        holdRepository.deleteByWalletId(wallet.getId());
        manualRequestRepository.deleteByWalletId(wallet.getId());
        ledgerRepository.deleteByWalletId(wallet.getId());
        auditRepository.deleteByWalletId(wallet.getId());

        LocalDateTime now = nowIst();
        wallet.setPostedBalancePaise(507050L); // ₹5,070.50
        wallet.setPendingPaise(0L);
        wallet.setLowBalanceThresholdPaise(50000L);
        wallet.setLowAlertTriggered(false);
        wallet.setAadhaarRatePaise(2000L);
        wallet.setSimpleRatePaise(500L);
        wallet.setTaxPercent(18);
        wallet.setPackageAmountPaise(500000L);
        wallet.setPackageBonusPaise(10000L);
        wallet.setCreditValidityDays(90);
        wallet.setLedgerSeq(104L);
        orgWalletRepository.save(wallet);

        // Exact 4 prototype entries matching HTML file
        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet).referenceId("W101").entryType("Recharge").activityName("Razorpay recharge")
                .details("Order R-240 · Captured · 90 days").actorEmail(actor.getEmail()).branchOrSource("Razorpay")
                .amountPaise(500000L).runningBalancePaise(500000L).idempotencyKey("DEMO-W101")
                .createdAt(now.minusHours(4)).build());
        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet).referenceId("W102").entryType("Bonus").activityName("Package bonus")
                .details("Expires in 90 days").actorEmail("system").branchOrSource("Package Bonus")
                .amountPaise(10000L).runningBalancePaise(510000L).idempotencyKey("DEMO-W102")
                .createdAt(now.minusHours(4).plusMinutes(1)).build());
        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet).referenceId("W103").entryType("Usage").activityName("Aadhaar eSign")
                .details("₹20 + ₹3.60 tax · 200 · North · Mira").actorEmail("mira@lotus.in").branchOrSource("North Branch")
                .basePaise(2000L).taxPaise(360L).taxPercent(18).amountPaise(-2360L).runningBalancePaise(507640L)
                .idempotencyKey("DEMO-W103").createdAt(now.minusHours(2)).build());
        ledgerRepository.save(WalletLedgerEntry.builder()
                .wallet(wallet).referenceId("W104").entryType("Usage").activityName("Simple signature")
                .details("₹5 + ₹0.90 tax · 422 · East · Jay").actorEmail("jay@lotus.in").branchOrSource("East Branch")
                .basePaise(500L).taxPaise(90L).taxPercent(18).amountPaise(-590L).runningBalancePaise(507050L)
                .idempotencyKey("DEMO-W104").createdAt(now.minusHours(1)).build());

        // Lots reflecting remaining balances (507,050 total)
        creditLotRepository.save(WalletCreditLot.builder()
                .wallet(wallet).sourceTxRef("W102").lotType("BONUS").originalPaise(10000L).remainingPaise(7050L)
                .reservedPaise(0L).expiresAt(now.plusDays(90)).expired(false).createdAt(now.minusHours(4)).build());
        creditLotRepository.save(WalletCreditLot.builder()
                .wallet(wallet).sourceTxRef("W101").lotType("RECHARGE").originalPaise(500000L).remainingPaise(500000L)
                .reservedPaise(0L).expiresAt(now.plusDays(90)).expired(false).createdAt(now.minusHours(4)).build());

        // Pending manual request DEMO-701
        manualRequestRepository.save(WalletManualRequest.builder()
                .wallet(wallet).paymentRef("DEMO-701").amountPaise(125000L).proofNote("NEFT UTR DEMO701")
                .submittedByEmail(actor.getEmail()).submittedByAdmin(false).status("PENDING").createdAt(now.minusMinutes(30)).build());

        return Map.of(
                "success", true,
                "message", "Sample FRD wallet data loaded (₹5,070.50).",
                "overview", getOverview(actor, wallet.getOrganization().getId())
        );
    }

    // ---- FEFO Lot Helpers ----

    private void reserveLotsFefo(OrgWallet wallet, long amountPaise) {
        long rem = amountPaise;
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        for (WalletCreditLot lot : lots) {
            if (rem <= 0) break;
            long spendable = lot.getSpendablePaise();
            if (spendable <= 0) continue;
            long take = Math.min(spendable, rem);
            lot.setReservedPaise(lot.getReservedPaise() + take);
            creditLotRepository.save(lot);
            rem -= take;
        }
    }

    private void consumeReservedLotsFefo(OrgWallet wallet, long amountPaise) {
        long rem = amountPaise;
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        for (WalletCreditLot lot : lots) {
            if (rem <= 0) break;
            long res = lot.getReservedPaise();
            if (res <= 0) continue;
            long take = Math.min(res, rem);
            lot.setReservedPaise(res - take);
            lot.setRemainingPaise(Math.max(0L, lot.getRemainingPaise() - take));
            creditLotRepository.save(lot);
            rem -= take;
        }
    }

    private void releaseLotsFefo(OrgWallet wallet, long amountPaise) {
        long rem = amountPaise;
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        for (WalletCreditLot lot : lots) {
            if (rem <= 0) break;
            long res = lot.getReservedPaise();
            if (res <= 0) continue;
            long rel = Math.min(res, rem);
            lot.setReservedPaise(res - rel);
            creditLotRepository.save(lot);
            rem -= rel;
        }
    }

    private void deductDirectLotsFefo(OrgWallet wallet, long amountPaise) {
        long rem = amountPaise;
        List<WalletCreditLot> lots = creditLotRepository.findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(wallet.getId());
        for (WalletCreditLot lot : lots) {
            if (rem <= 0) break;
            long spendable = lot.getSpendablePaise();
            if (spendable <= 0) continue;
            long take = Math.min(spendable, rem);
            lot.setRemainingPaise(lot.getRemainingPaise() - take);
            creditLotRepository.save(lot);
            rem -= take;
        }
    }

    private OrgWallet lockWallet(UUID walletId) {
        return orgWalletRepository.findByIdForUpdate(walletId)
                .orElseThrow(() -> new IllegalStateException("Wallet not found"));
    }

    private String nextLedgerRef(OrgWallet wallet) {
        long next = wallet.getLedgerSeq() + 1;
        wallet.setLedgerSeq(next);
        orgWalletRepository.save(wallet);
        return "W" + next;
    }

    private void logAudit(OrgWallet wallet, String actorEmail, String action, String before, String after, String reason) {
        auditRepository.save(WalletAuditEntry.builder()
                .wallet(wallet)
                .actorEmail(actorEmail)
                .action(action)
                .beforeState(before)
                .afterState(after)
                .reason(reason)
                .createdAt(nowIst())
                .build());
    }

    private String fmtPaise(long p) {
        return String.format("₹%,.2f", p / 100.0);
    }

    private Map<String, Object> toLotDto(WalletCreditLot l) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", l.getId().toString());
        m.put("sourceTxRef", l.getSourceTxRef());
        m.put("lotType", l.getLotType());
        m.put("originalPaise", l.getOriginalPaise());
        m.put("remainingPaise", l.getRemainingPaise());
        m.put("reservedPaise", l.getReservedPaise());
        m.put("spendablePaise", l.getSpendablePaise());
        m.put("expiresAtFormatted", l.getExpiresAt().format(IST_DATE_FMT));
        m.put("expired", l.isExpired());
        return m;
    }

    private Map<String, Object> toHoldDto(WalletHold h) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", h.getId().toString());
        m.put("signatureMethod", h.getSignatureMethod());
        m.put("label", "AADHAAR".equals(h.getSignatureMethod()) ? "Aadhaar eSign" : "Simple signature");
        m.put("totalPaise", h.getTotalPaise());
        m.put("basePaise", h.getBasePaise());
        m.put("taxPaise", h.getTaxPaise());
        m.put("documentRef", h.getDocumentRef());
        m.put("createdAtFormatted", h.getCreatedAt().format(IST_FMT) + " IST");
        return m;
    }

    private Map<String, Object> toManualDto(WalletManualRequest r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId().toString());
        m.put("paymentRef", r.getPaymentRef());
        m.put("amountPaise", r.getAmountPaise());
        m.put("proofNote", r.getProofNote() != null ? r.getProofNote() : "");
        m.put("submittedByEmail", r.getSubmittedByEmail());
        m.put("submittedByAdmin", r.isSubmittedByAdmin());
        m.put("status", r.getStatus());
        m.put("decisionReason", r.getDecisionReason() != null ? r.getDecisionReason() : "");
        m.put("createdAtFormatted", r.getCreatedAt().format(IST_FMT) + " IST");
        return m;
    }

    private Map<String, Object> toLedgerDto(WalletLedgerEntry e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", e.getId().toString());
        m.put("referenceId", e.getReferenceId());
        m.put("entryType", e.getEntryType());
        m.put("activityName", e.getActivityName());
        m.put("details", e.getDetails() != null ? e.getDetails() : "");
        m.put("actorEmail", e.getActorEmail() != null ? e.getActorEmail() : "");
        m.put("branchOrSource", e.getBranchOrSource() != null ? e.getBranchOrSource() : "");
        m.put("basePaise", e.getBasePaise());
        m.put("taxPaise", e.getTaxPaise());
        m.put("taxPercent", e.getTaxPercent());
        m.put("amountPaise", e.getAmountPaise());
        m.put("runningBalancePaise", e.getRunningBalancePaise());
        m.put("originalRef", e.getOriginalRef());
        m.put("corrected", e.isCorrected());
        m.put("reason", e.getReason());
        m.put("createdAt", e.getCreatedAt() != null ? e.getCreatedAt().toString() : "");
        m.put("createdAtFormatted", e.getCreatedAt() != null ? e.getCreatedAt().format(IST_FMT) + " IST" : "");
        return m;
    }

    private Map<String, Object> toAuditDto(WalletAuditEntry a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", a.getId().toString());
        m.put("actorEmail", a.getActorEmail());
        m.put("action", a.getAction());
        m.put("beforeState", a.getBeforeState() != null ? a.getBeforeState() : "");
        m.put("afterState", a.getAfterState() != null ? a.getAfterState() : "");
        m.put("reason", a.getReason() != null ? a.getReason() : "");
        m.put("createdAtFormatted", a.getCreatedAt() != null ? a.getCreatedAt().format(IST_FMT) + " IST" : "");
        return m;
    }
}
