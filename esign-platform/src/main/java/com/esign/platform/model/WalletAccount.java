package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_accounts")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletAccount {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(nullable = false)
    @Builder.Default
    private boolean active = true;

    @Column(name = "credit_limit", nullable = false)
    @Builder.Default
    private long creditLimit = 5000L;

    @Column(name = "email_sent_today", nullable = false)
    @Builder.Default
    private long emailSentToday = 0L;

    @Column(name = "email_sent_month", nullable = false)
    @Builder.Default
    private long emailSentMonth = 0L;

    @Column(name = "last_email_reset_date")
    private LocalDate lastEmailResetDate;

    @Column(name = "banner_dismissed", nullable = false)
    @Builder.Default
    private boolean bannerDismissed = false;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
