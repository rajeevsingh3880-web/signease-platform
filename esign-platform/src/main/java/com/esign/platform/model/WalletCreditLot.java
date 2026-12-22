package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_credit_lots", indexes = {
    @Index(name = "idx_credit_lot_wallet_exp", columnList = "wallet_id, expires_at")
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletCreditLot {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private OrgWallet wallet;

    @Column(name = "source_tx_ref", nullable = false, length = 64)
    private String sourceTxRef;

    @Column(name = "lot_type", nullable = false, length = 32)
    private String lotType; // RECHARGE, BONUS, PROMOTION, CASHBACK, ONBOARDING

    @Column(name = "original_paise", nullable = false)
    private long originalPaise;

    @Column(name = "remaining_paise", nullable = false)
    private long remainingPaise;

    @Column(name = "reserved_paise", nullable = false)
    @Builder.Default
    private long reservedPaise = 0L;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(nullable = false)
    @Builder.Default
    private boolean expired = false;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    public long getSpendablePaise() {
        return Math.max(0L, remainingPaise - reservedPaise);
    }
}
