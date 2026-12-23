package com.project.product_service.model;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.mapping.Document;

/** A paid product of an order, copied from the order events. */
@Document("purchases")
@CompoundIndex(def = "{'productId': 1, 'userId': 1}")
public record Purchase(
    @Id String id,
    String productId,
    UUID userId,
    int quantity,
    Instant paidAt,
    boolean delivered) {}
