package com.project.product_service.service;

import com.project.common.exception.ResourceNotFoundException;
import com.project.common.exception.ValidationException;
import com.project.product_service.model.ProductImage;
import java.util.HexFormat;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.stereotype.Service;

/**
 * Keeps the photos that sellers upload.
 *
 * <p>shortcut: photos live in the database and stay when no product uses them, move them to file
 * storage with a clean-up when there are thousands.
 */
@Service
@RequiredArgsConstructor
public class ProductImageService {

  private final MongoTemplate mongo;

  /** Returns the address of the stored photo. */
  public String save(byte[] data, UUID userId) {
    ProductImage image = mongo.insert(new ProductImage(null, typeOf(data), data, userId));
    return "/api/v1/products/images/" + image.id();
  }

  public ProductImage get(String id) {
    ProductImage image = mongo.findById(id, ProductImage.class);
    if (image == null) throw new ResourceNotFoundException("Photo", id);
    return image;
  }

  /** Looks at the first bytes, so that nobody can store a web page or a script as a photo. */
  private static String typeOf(byte[] data) {
    String start = HexFormat.of().formatHex(data, 0, Math.min(12, data.length));
    if (start.startsWith("ffd8ff")) return "image/jpeg";
    if (start.startsWith("89504e470d0a1a0a")) return "image/png";
    if (start.matches("52494646.{8}57454250")) return "image/webp";
    throw new ValidationException("Only JPEG, PNG and WebP photos can be stored");
  }
}
