package com.esign.platform.controller;

import com.esign.platform.model.User;
import com.esign.platform.repository.UserRepository;
import com.esign.platform.service.WalletService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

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

    @GetMapping("/overview")
    public ResponseEntity<?> getOverview() {
        try {
            return ResponseEntity.ok(walletService.getOverview(getCurrentUser()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @GetMapping("/history")
    public ResponseEntity<?> getHistory(
            @RequestParam(value = "kind", defaultValue = "RECHARGE") String kind,
            @RequestParam(value = "search", required = false) String search,
            @RequestParam(value = "channel", required = false) String channel,
            @RequestParam(value = "messageType", required = false) String messageType,
            @RequestParam(value = "status", required = false) String status,
            @RequestParam(value = "refundState", required = false) String refundState,
            @RequestParam(value = "dateFrom", required = false) String dateFrom,
            @RequestParam(value = "dateTo", required = false) String dateTo,
            @RequestParam(value = "sortDir", defaultValue = "DESC") String sortDir) {
        try {
            return ResponseEntity.ok(walletService.getHistory(
                    getCurrentUser(), kind, search, channel, messageType, status, refundState, dateFrom, dateTo, sortDir));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/recharge")
    public ResponseEntity<?> recharge(@RequestBody Map<String, String> body) {
        try {
            String packageId = body.get("packageId");
            String paymentRef = body.get("paymentRef");
            if (packageId == null || packageId.isBlank()) {
                return ResponseEntity.badRequest().body(Map.of("error", "packageId is required"));
            }
            return ResponseEntity.ok(walletService.rechargePackage(getCurrentUser(), packageId, paymentRef));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/toggle-status")
    public ResponseEntity<?> toggleStatus() {
        try {
            return ResponseEntity.ok(walletService.toggleWalletActive(getCurrentUser()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/dismiss-banner")
    public ResponseEntity<?> dismissBanner() {
        try {
            return ResponseEntity.ok(walletService.dismissBanner(getCurrentUser()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/demo/load-acme")
    public ResponseEntity<?> loadAcmeDemo() {
        try {
            return ResponseEntity.ok(walletService.loadAcmeDemoData(getCurrentUser()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }

    @PostMapping("/demo/toggle-negative")
    public ResponseEntity<?> toggleNegativeDemo() {
        try {
            return ResponseEntity.ok(walletService.toggleNegativeDemo(getCurrentUser()));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage()));
        }
    }
}
