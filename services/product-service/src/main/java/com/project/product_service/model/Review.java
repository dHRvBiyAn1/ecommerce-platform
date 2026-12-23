package com.project.product_service.model;

import com.project.product_service.generated.model.ReviewTopic;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

/** What a customer thinks of a product they received. One per customer and product. */
@Document("reviews")
@CompoundIndex(def = "{'productId': 1, 'userId': 1}", unique = true)
public record Review(
    @Id String id,
    String productId,
    UUID userId,
    String authorName,
    int rating,
    String title,
    String text,
    boolean recommend,
    Set<ReviewTopic> topics,
    int helpful,
    Set<UUID> helpfulVotes,
    int notHelpful,
    Set<UUID> notHelpfulVotes,
    Set<UUID> reportedBy,
    Instant createdAt) {}
