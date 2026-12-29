package com.esign.platform.repository;

import com.esign.platform.model.WalletManualRequest;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletManualRequestRepository extends JpaRepository<WalletManualRequest, UUID> {
    List<WalletManualRequest> findByWalletIdOrderByCreatedAtDesc(UUID walletId);
    Optional<WalletManualRequest> findByWalletIdAndPaymentRefIgnoreCase(UUID walletId, String paymentRef);
    Optional<WalletManualRequest> findFirstByPaymentRefIgnoreCase(String paymentRef);
    void deleteByWalletId(UUID walletId);
}
