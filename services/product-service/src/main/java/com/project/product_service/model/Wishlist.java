package com.project.product_service.model;

import java.util.List;
import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

/** The products a user saved, oldest first. */
@Document("wishlists")
public record Wishlist(@Id UUID userId, List<String> productIds) {}
