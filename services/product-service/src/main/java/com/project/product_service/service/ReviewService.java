package com.project.product_service.service;

import static org.springframework.data.mongodb.core.aggregation.Aggregation.group;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.match;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.newAggregation;
import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.product_service.generated.model.AdminReview;
import com.project.product_service.generated.model.AdminReviews;
import com.project.product_service.generated.model.ProductReviews;
import com.project.product_service.generated.model.ReviewRequest;
import com.project.product_service.generated.model.ReviewTopic;
import com.project.product_service.model.Product;
import com.project.product_service.model.Review;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.bson.Document;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ReviewService {

  private static final String PRODUCT_ID = "productId";
  private static final String USER_ID = "userId";
  private static final String RATING = "rating";

  private final MongoTemplate mongo;
  private final ProductService products;
  private final PurchaseService purchases;

  /**
   * @param reader the signed-in user, or null for a guest
   */
  public ProductReviews list(
      String productId, Integer rating, ReviewTopic topic, String sort, int size, UUID reader) {
    var matching = where(PRODUCT_ID).is(productId);
    if (rating != null) matching.and(RATING).is(rating);
    if (topic != null) matching.and("topics").is(topic);
    Query query = query(matching);
    long total = mongo.count(query, Review.class);

    ProductReviews result = totals(productId).matching(total);
    mongo
        .find(query.with(order(sort)).limit(size), Review.class)
        .forEach(review -> result.addContentItem(toApi(review, reader)));
    result.setCanReview(reader != null && purchases.hasReceived(reader, productId));
    if (reader != null) {
      Review mine = mongo.findOne(byUser(productId, reader), Review.class);
      if (mine != null) result.setMine(toApi(mine, reader));
    }
    return result;
  }

  @CacheEvict(value = "products", key = "#productId")
  public com.project.product_service.generated.model.Review save(
      String productId, UUID userId, ReviewRequest request) {
    products.getProduct(productId); // unknown and hidden products cannot be reviewed
    if (!purchases.hasReceived(userId, productId)) {
      throw new ForbiddenOperationException(
          "Only customers who received this product can review it");
    }
    Review review =
        mongo.findAndModify(
            byUser(productId, userId),
            new Update()
                .set("authorName", request.getAuthorName().strip())
                .set(RATING, request.getRating())
                .set("title", request.getTitle().strip())
                .set("text", request.getText().strip())
                .set("recommend", request.getRecommend())
                .set("topics", request.getTopics())
                .setOnInsert("helpful", 0)
                .setOnInsert("notHelpful", 0)
                .setOnInsert("createdAt", Instant.now()),
            FindAndModifyOptions.options().upsert(true).returnNew(true),
            Review.class);
    storeRating(productId);
    return toApi(review, userId);
  }

  @CacheEvict(value = "products", key = "#productId")
  public void delete(String productId, UUID userId) {
    mongo.remove(byUser(productId, userId), Review.class);
    storeRating(productId);
  }

  public void vote(String reviewId, UUID userId, boolean helpful) {
    requireReview(reviewId);
    count(reviewId, userId, "helpful", helpful);
    count(reviewId, userId, "notHelpful", !helpful);
  }

  public void report(String reviewId, UUID userId) {
    requireReview(reviewId);
    mongo.updateFirst(
        query(where("_id").is(reviewId)),
        new Update().addToSet("reportedBy", userId),
        Review.class);
  }

  /** Reviews of all products for administrators, latest first. */
  public AdminReviews listAll(boolean reported, UUID userId, int page, int size) {
    Query query = new Query();
    // An array with a first entry is not empty.
    if (reported) query.addCriteria(where("reportedBy.0").exists(true));
    if (userId != null) query.addCriteria(where(USER_ID).is(userId));
    long total = mongo.count(query, Review.class);
    List<Review> found =
        mongo.find(query.with(order("NEWEST")).skip((long) page * size).limit(size), Review.class);
    var names =
        mongo
            .find(
                query(where("_id").in(found.stream().map(Review::productId).toList())),
                Product.class)
            .stream()
            .collect(Collectors.toMap(Product::getId, Product::getName));
    return new AdminReviews()
        .total(total)
        .content(
            found.stream()
                .map(
                    review ->
                        new AdminReview()
                            .review(toApi(review, null))
                            .productId(review.productId())
                            .productName(names.get(review.productId()))
                            .userId(review.userId())
                            .reports(review.reportedBy() == null ? 0 : review.reportedBy().size()))
                .toList());
  }

  @CacheEvict(value = "products", allEntries = true)
  public void remove(String reviewId) {
    Review review = mongo.findAndRemove(query(where("_id").is(reviewId)), Review.class);
    if (review == null) throw new ResourceNotFoundException("Review", reviewId);
    storeRating(review.productId());
  }

  public void clearReports(String reviewId) {
    requireReview(reviewId);
    mongo.updateFirst(
        query(where("_id").is(reviewId)), new Update().unset("reportedBy"), Review.class);
  }

  /**
   * Adds or removes a vote; nobody votes for their own review. Changes the number only when the
   * vote itself changes.
   */
  private void count(String reviewId, UUID userId, String field, boolean voted) {
    String votes = field + "Votes";
    var review = where("_id").is(reviewId).and(USER_ID).ne(userId).and(votes);
    mongo.updateFirst(
        query(voted ? review.ne(userId) : review.is(userId)),
        (voted ? new Update().addToSet(votes, userId) : new Update().pull(votes, userId))
            .inc(field, voted ? 1 : -1),
        Review.class);
  }

  private void requireReview(String reviewId) {
    if (!mongo.exists(query(where("_id").is(reviewId)), Review.class)) {
      throw new ResourceNotFoundException("Review", reviewId);
    }
  }

  /**
   * The shop list sorts and filters by the rating on the product.
   *
   * <p>shortcut: two reviews saved in the same moment can leave the older total until the next
   * review, count again on a schedule when that matters.
   */
  private void storeRating(String productId) {
    ProductReviews totals = totals(productId);
    mongo.updateFirst(
        query(where("_id").is(productId)),
        new Update()
            .set("ratingAverage", totals.getAverage())
            .set("ratingCount", totals.getCount()),
        Product.class);
  }

  private ProductReviews totals(String productId) {
    Integer[] stars = {0, 0, 0, 0, 0};
    int count = 0;
    int sum = 0;
    int recommended = 0;
    for (Document row :
        mongo.aggregate(
            newAggregation(
                Review.class,
                match(where(PRODUCT_ID).is(productId)),
                group(RATING, "recommend").count().as("count")),
            Document.class)) {
      Document key = row.get("_id", Document.class);
      int rating = key.getInteger(RATING);
      int reviews = row.getInteger("count");
      stars[rating - 1] += reviews;
      count += reviews;
      sum += rating * reviews;
      if (Boolean.TRUE.equals(key.getBoolean("recommend"))) recommended += reviews;
    }
    return new ProductReviews()
        .average(count == 0 ? null : (double) sum / count)
        .count(count)
        .recommendPercent(count == 0 ? null : Math.round(100f * recommended / count))
        .stars(Arrays.asList(stars))
        .content(new ArrayList<>());
  }

  private static Query byUser(String productId, UUID userId) {
    return query(where(PRODUCT_ID).is(productId).and(USER_ID).is(userId));
  }

  private static Sort order(String sort) {
    Sort newest = Sort.by(Sort.Direction.DESC, "createdAt", "_id");
    return switch (sort) {
      case "NEWEST" -> newest;
      case "HIGHEST" -> Sort.by(Sort.Direction.DESC, RATING).and(newest);
      case "LOWEST" -> Sort.by(Sort.Direction.ASC, RATING).and(newest);
      default -> Sort.by(Sort.Direction.DESC, "helpful").and(newest);
    };
  }

  private static com.project.product_service.generated.model.Review toApi(
      Review review, UUID reader) {
    return new com.project.product_service.generated.model.Review()
        .id(review.id())
        .authorName(review.authorName())
        .rating(review.rating())
        .title(review.title())
        .text(review.text())
        .recommend(review.recommend())
        .topics(review.topics() == null ? List.of() : List.copyOf(review.topics()))
        .helpful(review.helpful())
        .notHelpful(review.notHelpful())
        .myVote(
            has(review.helpfulVotes(), reader)
                ? Boolean.TRUE
                : has(review.notHelpfulVotes(), reader) ? Boolean.FALSE : null)
        .createdAt(review.createdAt().atOffset(ZoneOffset.UTC));
  }

  private static boolean has(Set<UUID> votes, UUID reader) {
    return reader != null && votes != null && votes.contains(reader);
  }
}
