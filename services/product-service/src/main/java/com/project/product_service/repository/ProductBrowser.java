package com.project.product_service.repository;

import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.model.Product;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

/** Catalog queries built from what the shopper filled in, and saving a part of a product. */
public interface ProductBrowser {

  Page<Product> browse(ProductFilter filter, Pageable pageable);

  /** Products on sale whose name fits what was typed so far, best first. */
  List<Product> suggest(String typed, int most);

  /** The counts of a group ignore the choices made in that group. */
  ProductFacets countFacets(ProductFilter filter);

  /**
   * Writes only these fields of a stored product, so that a review or a sale in the same moment is
   * not undone. Returns the product as it is stored now.
   */
  Product saveOnly(Product product, String... fields);
}
