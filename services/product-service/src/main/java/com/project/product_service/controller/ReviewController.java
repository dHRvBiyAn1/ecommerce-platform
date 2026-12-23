package com.project.product_service.controller;

import com.project.common.security.CurrentUser;
import com.project.product_service.generated.api.ReviewsApi;
import com.project.product_service.generated.model.AdminReviews;
import com.project.product_service.generated.model.ProductReviews;
import com.project.product_service.generated.model.Review;
import com.project.product_service.generated.model.ReviewRequest;
import com.project.product_service.generated.model.ReviewTopic;
import com.project.product_service.service.ReviewService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ReviewController implements ReviewsApi {

  private final ReviewService reviews;

  @Override
  public ResponseEntity<ProductReviews> getReviews(
      String productId, Integer rating, ReviewTopic topic, String sort, Integer size) {
    return ResponseEntity.ok(
        reviews.list(productId, rating, topic, sort, size, CurrentUser.id().orElse(null)));
  }

  @Override
  public ResponseEntity<Review> saveReview(String productId, ReviewRequest request) {
    return ResponseEntity.ok(reviews.save(productId, CurrentUser.requireId(), request));
  }

  @Override
  public ResponseEntity<Void> deleteReview(String productId) {
    reviews.delete(productId, CurrentUser.requireId());
    return ResponseEntity.noContent().build();
  }

  @Override
  public ResponseEntity<Void> voteReview(String reviewId, Boolean helpful) {
    reviews.vote(reviewId, CurrentUser.requireId(), helpful);
    return ResponseEntity.noContent().build();
  }

  @Override
  public ResponseEntity<Void> reportReview(String reviewId) {
    reviews.report(reviewId, CurrentUser.requireId());
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<AdminReviews> listAllReviews(
      Boolean reported, UUID userId, Integer page, Integer size) {
    return ResponseEntity.ok(reviews.listAll(reported, userId, page, size));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> removeReview(String reviewId) {
    reviews.remove(reviewId);
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> clearReviewReports(String reviewId) {
    reviews.clearReports(reviewId);
    return ResponseEntity.noContent().build();
  }
}
