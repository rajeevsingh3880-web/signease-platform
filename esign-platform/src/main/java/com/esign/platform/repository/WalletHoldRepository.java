package com.esign.platform.repository;

import com.esign.platform.model.WalletHold;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletHoldRepository extends JpaRepository<WalletHold, UUID> {
    List<WalletHold> findByWalletIdAndStatusOrderByCreatedAtDesc(UUID walletId, String status);
    Optional<WalletHold> findByWalletIdAndAttemptKey(UUID walletId, String attemptKey);
    void deleteByWalletId(UUID walletId);
}
