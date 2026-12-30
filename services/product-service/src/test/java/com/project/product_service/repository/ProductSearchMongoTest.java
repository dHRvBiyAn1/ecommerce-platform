package com.project.product_service.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mongodb.MongoDBContainer;

@Testcontainers
@DataMongoTest(properties = "spring.data.mongodb.auto-index-creation=true")
class ProductSearchMongoTest {
  @Container static final MongoDBContainer MONGO = new MongoDBContainer("mongo:7.0");

  private static final Sort NEWEST = Sort.by(Sort.Direction.DESC, "createdAt");

  @Autowired private MongoTemplate mongo;
  private ProductBrowserImpl browser;

  @DynamicPropertySource
  static void mongoProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.mongodb.uri", MONGO::getReplicaSetUrl);
  }

  @BeforeEach
  void stock() {
    mongo.remove(new org.springframework.data.mongodb.core.query.Query(), Product.class);
    save("Rug", "Goes with a lamp", true);
    save("Desk Lamp", "A lamp for reading", true);
    save("Lantern", "Hidden", false);
    // A new one for every test: it remembers the words for a while.
    browser = new ProductBrowserImpl(mongo);
  }

  @Test
  void correctsATypingMistakeInTheListAndInTheCounts() {
    assertThat(names("desk lmap", NEWEST)).containsExactlyInAnyOrder("Desk Lamp", "Rug");

    var facets = browser.countFacets(filter("desk lmap"));
    assertThat(facets.getSearchedFor()).isEqualTo("desk lamp");
    assertThat(facets.getHighestPrice()).isEqualByComparingTo("100");
  }

  @Test
  void keepsWordsThatFindSomething() {
    // "lamps" is no word of the shop, but MongoDB finds "lamp" with it.
    assertThat(browser.countFacets(filter("lamps")).getSearchedFor()).isNull();
    assertThat(browser.countFacets(filter(null)).getSearchedFor()).isNull();
    assertThat(browser.countFacets(filter("zebra")).getSearchedFor()).isNull();
    assertThat(names("zebra", NEWEST)).isEmpty();
    assertThat(browser.suggest("zebra", 5)).isEmpty();
    // Too long to be a search somebody typed.
    assertThat(browser.countFacets(filter("lmap " + "x".repeat(100))).getSearchedFor()).isNull();
  }

  @Test
  void findsAProductThatIsNewerThanTheRememberedWords() {
    browser.countFacets(filter("lmap"));
    save("Lams", "New in the shop", true);
    assertThat(names("lams", NEWEST)).contains("Lams");
  }

  @Test
  void sortsByTheBestMatchAndPutsTheNewestFirstWithoutWords() {
    Sort relevance = Sort.by("relevance");
    assertThat(names("desk lamp", relevance)).containsExactly("Desk Lamp", "Rug");
    assertThat(names("desk lamp", relevance.and(Sort.by("price"))))
        .containsExactly("Desk Lamp", "Rug");
    assertThat(names(null, relevance)).containsExactly("Desk Lamp", "Rug");
  }

  @Test
  void suggestsOnlyProductsThatCustomersCanSee() {
    assertThat(browser.suggest("la", 5)).extracting(Product::getName).containsExactly("Desk Lamp");
    assertThat(browser.suggest("lmap", 5))
        .extracting(Product::getName)
        .containsExactly("Desk Lamp");

    // Hidden a moment ago: the remembered names still have it.
    Product lamp = mongo.findAll(Product.class).get(1);
    lamp.setActive(false);
    mongo.save(lamp);
    assertThat(browser.suggest("la", 5)).isEmpty();
  }

  private List<String> names(String keyword, Sort sort) {
    return browser
        .browse(filter(keyword), PageRequest.of(0, 20, sort))
        .map(Product::getName)
        .getContent();
  }

  private void save(String name, String description, boolean active) {
    Product product = new Product();
    product.setSku(name);
    product.setName(name);
    product.setDescription(description);
    product.setPrice(BigDecimal.valueOf(100));
    product.setActive(active);
    product.setApprovalStatus(ProductApprovalStatus.APPROVED);
    product.setCreatedAt(java.time.LocalDateTime.now());
    mongo.save(product);
  }

  private static ProductFilter filter(String keyword) {
    return ProductFilter.of(
        keyword, null, null, null, null, null, null, null, null, null, null, null);
  }
}
