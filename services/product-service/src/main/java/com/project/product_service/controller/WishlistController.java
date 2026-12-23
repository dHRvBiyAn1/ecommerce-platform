package com.project.product_service.controller;

import com.project.common.security.CurrentUser;
import com.project.product_service.generated.api.WishlistApi;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.service.WishlistService;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class WishlistController implements WishlistApi {

  private final WishlistService wishlistService;

  @Override
  public ResponseEntity<List<ProductResponse>> getWishlist() {
    return ResponseEntity.ok(wishlistService.list(CurrentUser.requireId()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<List<ProductResponse>> getWishlistOfUser(UUID userId) {
    return ResponseEntity.ok(wishlistService.list(userId));
  }

  @Override
  public ResponseEntity<Void> addToWishlist(String productId) {
    wishlistService.add(CurrentUser.requireId(), productId);
    return ResponseEntity.noContent().build();
  }

  @Override
  public ResponseEntity<Void> removeFromWishlist(String productId) {
    wishlistService.remove(CurrentUser.requireId(), productId);
    return ResponseEntity.noContent().build();
  }
}
