package com.project.authservice.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

/** What the team wrote down about a customer. */
@Entity
@Table(name = "user_notes")
@Getter
@NoArgsConstructor
public class UserNote {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  private UUID userId;
  private String authorName;
  private String text;
  @CreationTimestamp private LocalDateTime createdAt;

  public UserNote(UUID userId, String authorName, String text) {
    this.userId = userId;
    this.authorName = authorName;
    this.text = text;
  }
}
