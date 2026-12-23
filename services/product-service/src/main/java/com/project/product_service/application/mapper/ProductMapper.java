package com.project.product_service.application.mapper;

import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.model.Product;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface ProductMapper {
  /** For everybody, so without the cost price. */
  @Mapping(target = "categoryName", ignore = true)
  @Mapping(target = "costPrice", ignore = true)
  ProductResponse toResponse(Product product);
}
