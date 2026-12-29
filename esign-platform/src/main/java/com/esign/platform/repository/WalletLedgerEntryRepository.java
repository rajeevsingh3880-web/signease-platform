package com.esign.platform.repository;

import com.esign.platform.model.WalletLedgerEntry;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletLedgerEntryRepository extends JpaRepository<WalletLedgerEntry, UUID> {
    List<WalletLedgerEntry> findByWalletIdOrderByCreatedAtDescReferenceIdDesc(UUID walletId);
    Optional<WalletLedgerEntry> findByWalletIdAndReferenceId(UUID walletId, String referenceId);
    Optional<WalletLedgerEntry> findByWalletIdAndIdempotencyKey(UUID walletId, String idempotencyKey);
    Optional<WalletLedgerEntry> findFirstByIdempotencyKey(String idempotencyKey);
    void deleteByWalletId(UUID walletId);
}
