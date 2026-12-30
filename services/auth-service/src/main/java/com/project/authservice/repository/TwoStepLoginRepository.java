package com.project.authservice.repository;

import com.project.authservice.entity.TwoStepLogin;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;

public interface TwoStepLoginRepository extends JpaRepository<TwoStepLogin, UUID> {

  Optional<TwoStepLogin> findByUserId(UUID userId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<TwoStepLogin> findForUpdateByUserId(UUID userId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<TwoStepLogin> findForUpdateByTicketHash(String ticketHash);
}
