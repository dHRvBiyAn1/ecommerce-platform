package com.project.product_service.config;

import com.project.common.sampledata.SampleIds;
import com.project.product_service.model.Category;
import com.project.product_service.model.Product;
import com.project.product_service.repository.CategoryRepository;
import com.project.product_service.repository.ProductRepository;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Idempotent sample-data seeder for product-service.
 *
 * <p>Seeds 8 categories and 32 products using stable IDs from {@link SampleIds}. Skipped when
 * {@code seed.enabled=false}. Products that exist are never replaced.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SampleDataInitializer implements CommandLineRunner {

  private final CategoryRepository categoryRepository;
  private final ProductRepository productRepository;

  @Value("${seed.enabled:false}")
  private boolean seedEnabled;

  @Override
  public void run(String... args) {
    if (!seedEnabled) return;

    seedCategories();
    seedProducts();
    fillInDetails();
  }

  private void seedCategories() {
    if (categoryRepository.count() > 0) {
      log.info("Categories already populated ({}); skipping", categoryRepository.count());
      return;
    }
    for (var c : SampleIds.CATEGORIES) {
      Category cat = new Category();
      cat.setId(c.id());
      cat.setName(c.name());
      cat.setDescription(c.description());
      cat.setImageUrl(null);
      categoryRepository.save(cat);
    }
    log.info("Seeded {} categories", SampleIds.CATEGORIES.size());
  }

  private void seedProducts() {
    int defaultStock = 25;
    for (var p : SampleIds.PRODUCTS) {
      if (productRepository.existsById(p.id())) continue;
      Product product = new Product();
      product.setId(p.id());
      product.setSku(p.sku());
      product.setName(p.name());
      product.setDescription(p.description());
      product.setCategoryId(p.categoryId());
      product.setPrice(BigDecimal.valueOf(p.priceRupees()));
      product.setStockQuantity(defaultStock);
      product.setImageUrls(null);
      product.setSellerId(p.sellerId());
      product.setActive(true);
      // Seeded products start APPROVED so the storefront has visible items
      // immediately. Real seller-listed products go through PENDING moderation.
      product.setApprovalStatus(com.project.product_service.model.ProductApprovalStatus.APPROVED);
      product.setReviewedAt(java.time.LocalDateTime.now());
      productRepository.save(product);
    }
  }

  /**
   * Gives sample products their brand, colours and other details, unless they already have some.
   */
  private void fillInDetails() {
    Map<String, Map<String, Object>> details;
    try (InputStream file = getClass().getResourceAsStream("/sample-product-details.json")) {
      details = JsonMapper.shared().readValue(file, new TypeReference<>() {});
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    Map<UUID, String> brands =
        SampleIds.SELLERS.stream()
            .collect(Collectors.toMap(SampleIds.SampleUser::id, SampleIds.SampleUser::displayName));
    for (Product product : productRepository.findAllById(details.keySet())) {
      Map<String, Object> sample = details.get(product.getId());
      Map<String, Object> attributes = new HashMap<>(product.getAttributes());
      if (attributes.isEmpty()) {
        attributes.putAll(sample);
        attributes.put("brand", brands.get(product.getSellerId()));
      } else if (sample.containsKey("family") && !attributes.containsKey("family")) {
        // Databases filled before products had options.
        for (String key : List.of("family", "edition")) {
          if (sample.containsKey(key)) attributes.putIfAbsent(key, sample.get(key));
        }
      } else {
        continue;
      }
      product.setAttributes(attributes);
      productRepository.saveOnly(product, "attributes");
    }
  }
}
