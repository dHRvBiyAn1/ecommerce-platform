package com.project.product_service.controller;

import com.project.common.activity.Activity;
import com.project.common.constant.Permissions;
import com.project.product_service.generated.api.ActivityApi;
import com.project.product_service.repository.ProductRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ActivityController implements ActivityApi {

  private final ProductRepository products;

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.AUDIT_READ + "')")
  public ResponseEntity<List<Activity>> listProductActivity(String before) {
    return ResponseEntity.ok(products.activityBefore(before));
  }
}
