package com.project.authservice.repository;

import com.project.authservice.entity.RefreshToken;
import jakarta.persistence.LockModeType;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

  Optional<RefreshToken> findByTokenHash(String tokenHash);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  Optional<RefreshToken> findForUpdateByTokenHash(String tokenHash);

  @Modifying
  @Query(
      "UPDATE RefreshToken r SET r.revoked = true WHERE r.familyId = :familyId AND r.revoked = false")
  void revokeFamily(@Param("familyId") UUID familyId);

  @Query(
      "SELECT r FROM RefreshToken r WHERE r.user.id = :userId AND r.revoked = false"
          + " AND r.expiryDate > :now ORDER BY r.createdAt DESC")
  List<RefreshToken> findActive(@Param("userId") UUID userId, @Param("now") LocalDateTime now);

  /**
   * Twice, because a renewal can run at the same moment. The first update waits for it, and only
   * the second one sees the new token that it added.
   */
  default void endLogin(UUID userId, UUID familyId) {
    revokeLogin(userId, familyId);
    revokeLogin(userId, familyId);
  }

  /** Twice for the same reason. Without a login to keep, all of them end. */
  default void endLoginsExcept(UUID userId, UUID keep) {
    UUID family = keep == null ? new UUID(0, 0) : keep;
    revokeLoginsExcept(userId, family);
    revokeLoginsExcept(userId, family);
  }

  @Modifying
  @Query(
      "UPDATE RefreshToken r SET r.revoked = true"
          + " WHERE r.user.id = :userId AND r.familyId = :familyId AND r.revoked = false")
  void revokeLogin(@Param("userId") UUID userId, @Param("familyId") UUID familyId);

  @Modifying
  @Query(
      "UPDATE RefreshToken r SET r.revoked = true"
          + " WHERE r.user.id = :userId AND r.familyId <> :keep AND r.revoked = false")
  void revokeLoginsExcept(@Param("userId") UUID userId, @Param("keep") UUID keep);

  @Modifying
  @Query("DELETE FROM RefreshToken r WHERE r.expiryDate < :now")
  int deleteExpired(@Param("now") LocalDateTime now);
}
