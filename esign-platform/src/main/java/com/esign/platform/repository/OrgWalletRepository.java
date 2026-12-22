package com.esign.platform.repository;

import com.esign.platform.model.OrgWallet;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface OrgWalletRepository extends JpaRepository<OrgWallet, UUID> {

    Optional<OrgWallet> findByOrganizationId(UUID organizationId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT w FROM OrgWallet w WHERE w.id = :id")
    Optional<OrgWallet> findByIdForUpdate(@Param("id") UUID id);
}
