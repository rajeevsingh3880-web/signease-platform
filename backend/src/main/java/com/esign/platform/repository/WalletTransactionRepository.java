package com.esign.platform.repository;

import com.esign.platform.model.WalletTransaction;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletTransactionRepository extends JpaRepository<WalletTransaction, UUID> {

    List<WalletTransaction> findByWalletIdOrderByCreatedAtDesc(UUID walletId);

    List<WalletTransaction> findByWalletIdAndRecordKindOrderByCreatedAtDesc(UUID walletId, String recordKind);

    Optional<WalletTransaction> findByWalletIdAndReferenceId(UUID walletId, String referenceId);

    void deleteByWalletId(UUID walletId);
}
