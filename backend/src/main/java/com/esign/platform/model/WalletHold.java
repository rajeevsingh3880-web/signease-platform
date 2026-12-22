package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_holds", indexes = {
    @Index(name = "idx_wallet_hold_attempt", columnList = "wallet_id, attempt_key")
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletHold {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private OrgWallet wallet;

    @Column(name = "attempt_key", nullable = false, length = 128)
    private String attemptKey;

    @Column(name = "document_ref", length = 128)
    private String documentRef;

    @Column(name = "signer_ref", length = 128)
    private String signerRef;

    @Column(name = "signature_method", nullable = false, length = 32)
    private String signatureMethod; // AADHAAR, SIMPLE

    @Column(name = "base_paise", nullable = false)
    private long basePaise;

    @Column(name = "tax_paise", nullable = false)
    private long taxPaise;

    @Column(name = "tax_percent", nullable = false)
    private int taxPercent;

    @Column(name = "total_paise", nullable = false)
    private long totalPaise;

    @Column(nullable = false, length = 32)
    @Builder.Default
    private String status = "PENDING"; // PENDING, SETTLED, RELEASED

    @Column(name = "response_code", length = 32)
    private String responseCode;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "settled_at")
    private LocalDateTime settledAt;
}
