package com.esign.platform.controller;

import com.esign.platform.model.User;
import com.esign.platform.repository.UserRepository;
import com.esign.platform.service.WalletService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/wallet")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
public class ApiWalletController {

    private final WalletService walletService;
    private final UserRepository userRepository;

    private User getCurrentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getName() == null || "anonymousUser".equals(auth.getName())) {
            throw new IllegalStateException("Authentication required");
        }
        return userRepository.findByEmail(auth.getName())
                .orElseThrow(() -> new IllegalStateException("Authenticated user not found"));
    }

    private UUID parseOrgId(String raw) {
        return (raw != null && !raw.isBlank()) ? UUID.fromString(raw.trim()) : null;
    }

    private ResponseEntity<?> handleErr(Exception e) {
        if (e instanceof SecurityException) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
        }
        return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
    }

    @GetMapping("/overview")
    public ResponseEntity<?> getOverview(@RequestParam(value = "orgId", required = false) String orgId) {
        try {
            return ResponseEntity.ok(walletService.getOverview(getCurrentUser(), parseOrgId(orgId)));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/recharge")
    public ResponseEntity<?> razorpayRecharge(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            long amountPaise = ((Number) body.get("amountPaise")).longValue();
            String outcome = String.valueOf(body.getOrDefault("outcome", "Captured"));
            String orderRef = (String) body.get("orderRef");
            return ResponseEntity.ok(walletService.processRazorpayRecharge(getCurrentUser(), orgId, amountPaise, outcome, orderRef));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/manual-requests")
    public ResponseEntity<?> submitManualRequest(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            String paymentRef = (String) body.get("paymentRef");
            long amountPaise = ((Number) body.get("amountPaise")).longValue();
            String proofNote = (String) body.get("proofNote");
            return ResponseEntity.ok(walletService.submitManualRequest(getCurrentUser(), orgId, paymentRef, amountPaise, proofNote));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/manual-requests/{id}/decide")
    public ResponseEntity<?> decideManualRequest(@PathVariable("id") UUID id, @RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            boolean approve = Boolean.TRUE.equals(body.get("approve"));
            String reason = (String) body.get("reason");
            return ResponseEntity.ok(walletService.decideManualRequest(getCurrentUser(), orgId, id, approve, reason));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/simulate-sign")
    public ResponseEntity<?> simulateSign(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            String methodChoice = String.valueOf(body.getOrDefault("method", "AADHAAR"));
            String apiResult = String.valueOf(body.getOrDefault("result", "200"));
            String documentRef = (String) body.getOrDefault("documentRef", "SIM-DOC");
            String signerRef = (String) body.getOrDefault("signerRef", "Simulator");
            String attemptKey = (String) body.get("attemptKey");
            return ResponseEntity.ok(walletService.executeSignatureCall(getCurrentUser(), orgId, methodChoice, apiResult, documentRef, signerRef, attemptKey));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/holds/{id}/resolve")
    public ResponseEntity<?> resolveHold(@PathVariable("id") UUID id, @RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            boolean lateResponse = Boolean.TRUE.equals(body.get("lateResponse"));
            return ResponseEntity.ok(walletService.resolveHold(getCurrentUser(), orgId, id, lateResponse));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/pricing")
    public ResponseEntity<?> savePricing(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            long aadhaarBasePaise = ((Number) body.get("aadhaarRatePaise")).longValue();
            long simpleBasePaise = ((Number) body.get("simpleRatePaise")).longValue();
            Integer taxPercent = body.get("taxPercent") != null ? ((Number) body.get("taxPercent")).intValue() : null;
            long packAmountPaise = ((Number) body.get("packageAmountPaise")).longValue();
            long packBonusPaise = ((Number) body.get("packageBonusPaise")).longValue();
            int validityDays = ((Number) body.get("creditValidityDays")).intValue();
            String reason = (String) body.get("reason");
            return ResponseEntity.ok(walletService.savePricing(
                    getCurrentUser(), orgId, aadhaarBasePaise, simpleBasePaise, taxPercent,
                    packAmountPaise, packBonusPaise, validityDays, reason));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/corrections")
    public ResponseEntity<?> postCorrection(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            String originalRef = (String) body.get("originalRef");
            int actionCode = ((Number) body.get("actionCode")).intValue();
            long extraPaise = body.get("extraPaise") != null ? ((Number) body.get("extraPaise")).longValue() : 0L;
            String reason = (String) body.get("reason");
            return ResponseEntity.ok(walletService.postCorrection(getCurrentUser(), orgId, originalRef, actionCode, extraPaise, reason));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/threshold")
    public ResponseEntity<?> updateThreshold(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            long thresholdPaise = ((Number) body.get("thresholdPaise")).longValue();
            return ResponseEntity.ok(walletService.updateThreshold(getCurrentUser(), orgId, thresholdPaise));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/expiry-sweep")
    public ResponseEntity<?> runExpirySweep(@RequestBody(required = false) Map<String, Object> body) {
        try {
            UUID orgId = body != null ? parseOrgId((String) body.get("orgId")) : null;
            return ResponseEntity.ok(walletService.runExpirySweep(getCurrentUser(), orgId));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/reset-demo")
    public ResponseEntity<?> resetDemo(@RequestBody(required = false) Map<String, Object> body) {
        try {
            UUID orgId = body != null ? parseOrgId((String) body.get("orgId")) : null;
            return ResponseEntity.ok(walletService.resetDemoSampleData(getCurrentUser(), orgId));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/razorpay/create-order")
    public ResponseEntity<?> createRazorpayOrder(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            long amountPaise = ((Number) body.get("amountPaise")).longValue();
            return ResponseEntity.ok(walletService.createRazorpayOrder(getCurrentUser(), orgId, amountPaise));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/razorpay/verify")
    public ResponseEntity<?> verifyRazorpayPayment(@RequestBody Map<String, Object> body) {
        try {
            UUID orgId = parseOrgId((String) body.get("orgId"));
            long amountPaise = ((Number) body.get("amountPaise")).longValue();
            String orderId = (String) body.get("razorpay_order_id");
            String paymentId = (String) body.get("razorpay_payment_id");
            String signature = (String) body.get("razorpay_signature");
            return ResponseEntity.ok(walletService.verifyRazorpayPayment(getCurrentUser(), orgId, amountPaise, orderId, paymentId, signature));
        } catch (Exception e) {
            return handleErr(e);
        }
    }

    @PostMapping("/razorpay/webhook")
    public ResponseEntity<?> razorpayWebhook(@RequestBody String rawBody,
                                             @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature) {
        try {
            return ResponseEntity.ok(walletService.handleRazorpayWebhook(rawBody, signature));
        } catch (Exception e) {
            return handleErr(e);
        }
    }
}
