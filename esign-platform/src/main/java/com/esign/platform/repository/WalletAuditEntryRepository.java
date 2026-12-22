package com.esign.platform.repository;

import com.esign.platform.model.WalletAuditEntry;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WalletAuditEntryRepository extends JpaRepository<WalletAuditEntry, UUID> {
    List<WalletAuditEntry> findByWalletIdOrderByCreatedAtDesc(UUID walletId);
    void deleteByWalletId(UUID walletId);
}
