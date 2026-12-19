package com.esign.platform.repository;

import com.esign.platform.model.WalletBalance;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WalletBalanceRepository extends JpaRepository<WalletBalance, UUID> {

    List<WalletBalance> findByWalletIdOrderByChannelAscMessageTypeAsc(UUID walletId);

    Optional<WalletBalance> findByWalletIdAndChannelAndMessageType(UUID walletId, String channel, String messageType);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM WalletBalance b WHERE b.wallet.id = :walletId AND b.channel = :channel AND b.messageType = :messageType")
    Optional<WalletBalance> findForUpdate(@Param("walletId") UUID walletId,
                                          @Param("channel") String channel,
                                          @Param("messageType") String messageType);
}
