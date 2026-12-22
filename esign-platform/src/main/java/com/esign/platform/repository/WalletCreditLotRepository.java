package com.esign.platform.repository;

import com.esign.platform.model.WalletCreditLot;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface WalletCreditLotRepository extends JpaRepository<WalletCreditLot, UUID> {
    List<WalletCreditLot> findByWalletIdAndExpiredFalseOrderByExpiresAtAscCreatedAtAsc(UUID walletId);
    List<WalletCreditLot> findByWalletIdOrderByExpiresAtAscCreatedAtAsc(UUID walletId);
    void deleteByWalletId(UUID walletId);
}
