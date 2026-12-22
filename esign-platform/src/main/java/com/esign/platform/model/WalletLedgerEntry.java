package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_ledger_entries", indexes = {
    @Index(name = "idx_ledger_wallet_created", columnList = "wallet_id, created_at"),
    @Index(name = "idx_ledger_ref", columnList = "reference_id")
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletLedgerEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private OrgWallet wallet;

    @Column(name = "reference_id", nullable = false, length = 64)
    private String referenceId; // e.g., W101

    @Column(name = "entry_type", nullable = false, length = 32)
    private String entryType; // Recharge, Usage, Bonus, Correction, Expiry

    @Column(name = "activity_name", nullable = false, length = 160)
    private String activityName;

    @Column(columnDefinition = "TEXT")
    private String details;

    @Column(name = "actor_email", length = 160)
    private String actorEmail;

    @Column(name = "branch_or_source", length = 128)
    private String branchOrSource;

    @Column(name = "document_ref", length = 128)
    private String documentRef;

    @Column(name = "base_paise", nullable = false)
    @Builder.Default
    private long basePaise = 0L;

    @Column(name = "tax_paise", nullable = false)
    @Builder.Default
    private long taxPaise = 0L;

    @Column(name = "tax_percent", nullable = false)
    @Builder.Default
    private int taxPercent = 0;

    @Column(name = "amount_paise", nullable = false)
    private long amountPaise; // + credit, - debit

    @Column(name = "running_balance_paise", nullable = false)
    private long runningBalancePaise;

    @Column(name = "original_ref", length = 64)
    private String originalRef;

    @Column(nullable = false)
    @Builder.Default
    private boolean corrected = false;

    @Column(columnDefinition = "TEXT")
    private String reason;

    @Column(name = "idempotency_key", length = 128)
    private String idempotencyKey;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
