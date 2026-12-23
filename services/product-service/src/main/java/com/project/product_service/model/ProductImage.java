package com.project.product_service.model;

import java.util.UUID;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

/** An uploaded photo. */
@Document("product_images")
public record ProductImage(@Id String id, String type, byte[] data, UUID uploadedBy) {}
