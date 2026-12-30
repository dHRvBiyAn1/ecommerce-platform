package com.project.authservice.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** The authenticator app of a user, and the login that waits for its code. */
@Entity
@Table(name = "user_mfa")
@Getter
@Setter
@NoArgsConstructor
public class TwoStepLogin {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  private UUID userId;

  /** Encrypted. */
  @Column(name = "totp_secret")
  private String secret;

  /** False until the user has typed a first code. */
  private boolean enabled;

  /** Hashes of the unused codes, with a space between them. */
  @Column(name = "backup_codes_hash")
  private String backupCodes;

  private long lastUsedStep;
  private int failedAttempts;
  private LocalDateTime lockedUntil;
  private String ticketHash;
  private LocalDateTime ticketExpiresAt;
  @CreationTimestamp private LocalDateTime createdAt;
  @UpdateTimestamp private LocalDateTime updatedAt;

  public TwoStepLogin(UUID userId) {
    this.userId = userId;
  }
}
