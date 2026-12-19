package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_balances", uniqueConstraints = {
    @UniqueConstraint(columnNames = {"wallet_id", "channel", "message_type"})
})
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletBalance {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private WalletAccount wallet;

    @Column(nullable = false, length = 32)
    private String channel; // WHATSAPP, SMS

    @Column(name = "message_type", nullable = false, length = 32)
    private String messageType; // SSIGN, ASIGN, NOTIFICATION

    @Column(nullable = false)
    @Builder.Default
    private long units = 0L;

    @Column(name = "expiry_date")
    private LocalDate expiryDate;

    @Column(name = "low_balance_threshold", nullable = false)
    @Builder.Default
    private long lowBalanceThreshold = 1000L;

    @Column(name = "daily_limit", nullable = false)
    @Builder.Default
    private long dailyLimit = 15000L;

    @Column(name = "monthly_limit", nullable = false)
    @Builder.Default
    private long monthlyLimit = 300000L;

    @Column(name = "used_today", nullable = false)
    @Builder.Default
    private long usedToday = 0L;

    @Column(name = "used_this_month", nullable = false)
    @Builder.Default
    private long usedThisMonth = 0L;

    @Column(name = "last_usage_reset_date")
    private LocalDate lastUsageResetDate;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
