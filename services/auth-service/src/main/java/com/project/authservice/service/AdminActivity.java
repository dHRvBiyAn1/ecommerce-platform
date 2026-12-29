package com.project.authservice.service;

import com.project.authservice.entity.User;
import com.project.authservice.repository.UserRepository;
import com.project.authservice.security.AuthenticatedUserValidator;
import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.exception.ResourceNotFoundException;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Adds entries of the signed-in admin. In this service the login itself holds no email address. */
@Service
@RequiredArgsConstructor
public class AdminActivity {

  private final ActivityLog log;
  private final UserRepository users;
  private final AuthenticatedUserValidator authenticatedUser;

  @Transactional(propagation = Propagation.MANDATORY) // the one of the change
  public void add(String action, String subject, String details) {
    UUID id =
        authenticatedUser.requireUserId(SecurityContextHolder.getContext().getAuthentication());
    User admin = users.findById(id).orElseThrow(() -> new ResourceNotFoundException("User", id));
    log.add(new Activity(null, Instant.now(), id, admin.getEmail(), action, subject, details));
  }
}
