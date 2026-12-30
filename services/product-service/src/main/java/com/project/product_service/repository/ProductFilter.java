package com.project.product_service.repository;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What a shopper asked for. A null value does not filter.
 *
 * @param choices wanted values by product field; a product needs one value of every field
 */
public record ProductFilter(
    String keyword,
    Map<String, List<String>> choices,
    BigDecimal minPrice,
    BigDecimal maxPrice,
    BigDecimal minRating,
    boolean inStock,
    boolean onSale,
    boolean shipsFast) {

  static final String CATEGORY = "categoryId";
  static final String BRAND = "attributes.brand";
  static final String FEATURES = "attributes.features";
  static final String COLOURS = "attributes.colours";
  static final String MATERIAL = "attributes.material";

  ProductFilter withKeyword(String other) {
    return new ProductFilter(
        other, choices, minPrice, maxPrice, minRating, inStock, onSale, shipsFast);
  }

  @SuppressWarnings("java:S107") // one value per query parameter of the endpoint
  public static ProductFilter of(
      String keyword,
      List<String> categories,
      List<String> brands,
      List<String> features,
      List<String> colours,
      List<String> materials,
      BigDecimal minPrice,
      BigDecimal maxPrice,
      BigDecimal minRating,
      Boolean inStock,
      Boolean onSale,
      Boolean shipsFast) {
    Map<String, List<String>> choices = new LinkedHashMap<>();
    choices.put(CATEGORY, categories);
    choices.put(BRAND, brands);
    choices.put(FEATURES, features);
    choices.put(COLOURS, colours);
    choices.put(MATERIAL, materials);
    choices.values().removeIf(values -> values == null || values.isEmpty());
    return new ProductFilter(
        keyword,
        choices,
        minPrice,
        maxPrice,
        minRating,
        Boolean.TRUE.equals(inStock),
        Boolean.TRUE.equals(onSale),
        Boolean.TRUE.equals(shipsFast));
  }
}
