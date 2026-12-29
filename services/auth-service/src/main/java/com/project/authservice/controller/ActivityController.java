package com.project.authservice.controller;

import com.project.authservice.generated.api.ActivityApi;
import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.constant.Permissions;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ActivityController implements ActivityApi {

  private final ActivityLog log;

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.AUDIT_READ + "')")
  public ResponseEntity<List<Activity>> listAccountActivity(String before) {
    return ResponseEntity.ok(log.before(before));
  }
}
