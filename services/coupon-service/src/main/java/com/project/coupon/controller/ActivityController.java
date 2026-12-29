package com.project.coupon.controller;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.constant.Permissions;
import com.project.coupon.generated.api.ActivityApi;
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
  public ResponseEntity<List<Activity>> listCouponActivity(String before) {
    return ResponseEntity.ok(log.before(before));
  }
}
