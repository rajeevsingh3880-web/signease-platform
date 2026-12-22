package com.esign.platform.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "wallet_manual_requests")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class WalletManualRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "wallet_id", nullable = false)
    private OrgWallet wallet;

    @Column(name = "payment_ref", nullable = false, length = 128)
    private String paymentRef;

    @Column(name = "amount_paise", nullable = false)
    private long amountPaise;

    @Column(name = "proof_note", columnDefinition = "TEXT")
    private String proofNote;

    @Column(name = "submitted_by_email", nullable = false, length = 160)
    private String submittedByEmail;

    @Column(name = "submitted_by_admin", nullable = false)
    @Builder.Default
    private boolean submittedByAdmin = false;

    @Column(nullable = false, length = 32)
    @Builder.Default
    private String status = "PENDING"; // PENDING, APPROVED, REJECTED

    @Column(name = "decision_reason", columnDefinition = "TEXT")
    private String decisionReason;

    @Column(name = "decided_by_email", length = 160)
    private String decidedByEmail;

    @Column(name = "decided_at")
    private LocalDateTime decidedAt;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;
}
