package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "org_wallets")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class OrgWallet {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "organization_id", nullable = false, unique = true)
    private Organization organization;

    @Column(name = "org_code", nullable = false, length = 32)
    private String orgCode;

    @Column(name = "posted_balance_paise", nullable = false)
    @Builder.Default
    private long postedBalancePaise = 0L;

    @Column(name = "pending_paise", nullable = false)
    @Builder.Default
    private long pendingPaise = 0L;

    @Column(name = "low_balance_threshold_paise", nullable = false)
    @Builder.Default
    private long lowBalanceThresholdPaise = 50000L; // ₹500.00

    @Column(name = "low_alert_triggered", nullable = false)
    @Builder.Default
    private boolean lowAlertTriggered = false;

    @Column(name = "aadhaar_rate_paise", nullable = false)
    @Builder.Default
    private long aadhaarRatePaise = 2000L; // ₹20.00

    @Column(name = "simple_rate_paise", nullable = false)
    @Builder.Default
    private long simpleRatePaise = 500L; // ₹5.00

    @Column(name = "tax_percent", nullable = false)
    @Builder.Default
    private int taxPercent = 18;

    @Column(name = "package_amount_paise", nullable = false)
    @Builder.Default
    private long packageAmountPaise = 500000L; // ₹5,000.00

    @Column(name = "package_bonus_paise", nullable = false)
    @Builder.Default
    private long packageBonusPaise = 10000L; // ₹100.00

    @Column(name = "credit_validity_days", nullable = false)
    @Builder.Default
    private int creditValidityDays = 90;

    @Column(name = "ledger_seq", nullable = false)
    @Builder.Default
    private long ledgerSeq = 100L;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    public long getAvailableBalancePaise() {
        return Math.max(0L, postedBalancePaise - pendingPaise);
    }
}
