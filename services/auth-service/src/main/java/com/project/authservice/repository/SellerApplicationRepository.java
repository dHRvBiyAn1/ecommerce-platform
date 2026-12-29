package com.project.authservice.repository;

import com.project.authservice.entity.SellerApplication;
import com.project.authservice.entity.SellerApplicationStatus;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

public interface SellerApplicationRepository extends JpaRepository<SellerApplication, UUID> {

  Optional<SellerApplication> findByUserId(UUID userId);

  /** Of two admins who answer at once, the second waits here and then finds the answer. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<SellerApplication> findForUpdateById(UUID id);

  Page<SellerApplication> findByStatus(SellerApplicationStatus status, Pageable pageable);
}
