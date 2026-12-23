package com.project.authservice.repository;

import com.project.authservice.entity.UserNote;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserNoteRepository extends JpaRepository<UserNote, UUID> {

  List<UserNote> findByUserIdOrderByCreatedAtDesc(UUID userId);

  void deleteByIdAndUserId(UUID id, UUID userId);
}
