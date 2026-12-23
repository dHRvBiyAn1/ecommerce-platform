package com.project.product_service.service;

import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.product_service.application.mapper.ProductMapper;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import com.project.product_service.model.Wishlist;
import com.project.product_service.repository.ProductRepository;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class WishlistService {

  private static final String PRODUCT_IDS = "productIds";

  private final MongoTemplate mongo;
  private final ProductRepository products;
  private final ProductService productService;
  private final ProductMapper mapper;

  /** Saved products that are still in the shop, latest first. */
  public List<ProductResponse> list(UUID userId) {
    Wishlist wishlist = mongo.findById(userId, Wishlist.class);
    if (wishlist == null || wishlist.productIds() == null) return List.of();
    Map<String, Product> byId =
        products.findAllById(wishlist.productIds()).stream()
            .filter(p -> p.isActive() && p.getApprovalStatus() == ProductApprovalStatus.APPROVED)
            .collect(Collectors.toMap(Product::getId, Function.identity()));
    return wishlist.productIds().reversed().stream()
        .map(byId::get)
        .filter(Objects::nonNull)
        .map(mapper::toResponse)
        .toList();
  }

  public void add(UUID userId, String productId) {
    productService.getProduct(productId); // unknown and hidden products cannot be saved
    mongo.upsert(
        query(where("_id").is(userId)),
        new Update().addToSet(PRODUCT_IDS, productId),
        Wishlist.class);
  }

  public void remove(UUID userId, String productId) {
    mongo.updateFirst(
        query(where("_id").is(userId)), new Update().pull(PRODUCT_IDS, productId), Wishlist.class);
  }
}
