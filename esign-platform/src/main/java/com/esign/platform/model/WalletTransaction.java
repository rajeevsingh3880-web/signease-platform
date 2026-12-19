package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_transactions", indexes = {
    @Index(name = "idx_wallet_tx_wallet_kind", columnList = "wallet_id, record_kind"),
    @Index(name = "idx_wallet_tx_ref", columnList = "reference_id")
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletTransaction {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private WalletAccount wallet;

    @Column(name = "record_kind", nullable = false, length = 32)
    private String recordKind; // RECHARGE, CONSUMPTION, REFUND

    @Column(name = "reference_id", nullable = false, length = 64)
    private String referenceId;

    @Column(nullable = false, length = 32)
    private String channel; // WHATSAPP, SMS, EMAIL

    @Column(name = "message_type", nullable = false, length = 32)
    private String messageType; // SSIGN, ASIGN, NOTIFICATION, FREE

    @Column(name = "legacy_type", length = 64)
    private String legacyType; // "Promotional", "OTP", or null

    @Column(name = "package_name", length = 128)
    private String packageName;

    @Column(nullable = false)
    @Builder.Default
    private long units = 0L;

    @Column(name = "amount_inr", nullable = false)
    @Builder.Default
    private long amountInr = 0L;

    @Column(name = "applied_to_outstanding", nullable = false)
    @Builder.Default
    private long appliedToOutstanding = 0L;

    @Column(name = "payment_ref", length = 128)
    private String paymentRef;

    @Column(name = "source_id", length = 128)
    private String sourceId;

    @Column(name = "source_kind", length = 64)
    private String sourceKind;

    @Column(name = "refunded_units", nullable = false)
    @Builder.Default
    private long refundedUnits = 0L;

    @Column(name = "refund_trigger", length = 64)
    private String refundTrigger; // UNDELIVERABLE, SEND_FAILURE, CANCELLED_CAMPAIGN

    @Column(name = "original_charge_ref", length = 64)
    private String originalChargeRef;

    @Column(nullable = false, length = 32)
    @Builder.Default
    private String status = "SUCCESSFUL"; // SUCCESSFUL, PENDING, FAILED

    @Column(name = "failure_reason", columnDefinition = "TEXT")
    private String failureReason;

    @Column(name = "balance_after")
    private Long balanceAfter;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
