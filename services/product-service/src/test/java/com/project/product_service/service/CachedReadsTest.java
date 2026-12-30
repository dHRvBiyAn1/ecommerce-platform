package com.project.product_service.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.common.exception.ResourceNotFoundException;
import com.project.product_service.application.mapper.CategoryMapper;
import com.project.product_service.application.mapper.ProductMapper;
import com.project.product_service.application.validator.CategoryIntegrityValidator;
import com.project.product_service.application.validator.ProductAccessValidator;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import com.project.product_service.repository.CategoryRepository;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.impl.CategoryServiceImpl;
import com.project.product_service.service.impl.ProductServiceImpl;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.mockito.stubbing.Answer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.concurrent.ConcurrentMapCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.test.context.junit.jupiter.SpringJUnitConfig;

/** Many visitors ask for the same uncached page at once: the database answers only one of them. */
@SpringJUnitConfig
class CachedReadsTest {
  private static final int VISITORS = 20;

  @Autowired private ProductService productService;
  @Autowired private CategoryService categoryService;
  @Autowired private ProductRepository products;
  @Autowired private CategoryRepository categories;

  @Test
  void aPopularProductIsReadOnce() throws Exception {
    Product lamp = new Product();
    lamp.setId("lamp");
    lamp.setActive(true);
    lamp.setApprovalStatus(ProductApprovalStatus.APPROVED);
    when(products.findById("lamp")).thenAnswer(slowly(Optional.of(lamp)));

    assertThat(together(() -> productService.getProduct("lamp").getId())).containsOnly("lamp");

    verify(products, times(1)).findById("lamp");
  }

  @Test
  void theCategoriesAreReadOnce() throws Exception {
    when(categories.findAll()).thenAnswer(slowly(List.of()));

    assertThat(together(categoryService::getAllCategories)).hasSize(VISITORS);

    verify(categories, times(1)).findAll();
  }

  @Test
  void aMissingProductIsStillNotFound() {
    when(products.findById("gone")).thenReturn(Optional.empty());

    assertThatThrownBy(() -> productService.getProduct("gone"))
        .isInstanceOf(ResourceNotFoundException.class);
  }

  private static <T> Answer<T> slowly(T answer) {
    return call -> {
      Thread.sleep(200);
      return answer;
    };
  }

  private static <T> List<T> together(Callable<T> visit) throws Exception {
    List<T> answers = new ArrayList<>();
    try (var visitors = Executors.newVirtualThreadPerTaskExecutor()) {
      var visits = java.util.Collections.nCopies(VISITORS, visit);
      for (var answer : visitors.invokeAll(visits)) answers.add(answer.get());
    }
    return answers;
  }

  @Configuration
  @EnableCaching
  static class Setup {
    @Bean
    CacheManager cacheManager() {
      return new ConcurrentMapCacheManager();
    }

    @Bean
    ProductRepository products() {
      return mock(ProductRepository.class);
    }

    @Bean
    CategoryRepository categories() {
      return mock(CategoryRepository.class);
    }

    @Bean
    ProductService productService(ProductRepository products) {
      return new ProductServiceImpl(
          products,
          mock(ProductEventPublisher.class),
          Mappers.getMapper(ProductMapper.class),
          mock(ProductAccessValidator.class),
          mock(CategoryIntegrityValidator.class));
    }

    @Bean
    CategoryService categoryService(CategoryRepository categories) {
      return new CategoryServiceImpl(
          categories,
          Mappers.getMapper(CategoryMapper.class),
          mock(CategoryIntegrityValidator.class));
    }
  }
}
