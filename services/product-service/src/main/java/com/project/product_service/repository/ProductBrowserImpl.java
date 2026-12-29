package com.project.product_service.repository;

import static org.springframework.data.mongodb.core.aggregation.Aggregation.group;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.limit;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.match;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.newAggregation;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.replaceRoot;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.sort;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.unwind;
import static org.springframework.data.mongodb.core.query.Criteria.where;

import com.project.common.activity.Activity;
import com.project.product_service.generated.model.FacetCount;
import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.bson.Document;
import org.bson.types.Decimal128;
import org.bson.types.ObjectId;
import org.springframework.beans.PropertyAccessorFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.AggregationOperation;
import org.springframework.data.mongodb.core.aggregation.ComparisonOperators;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.TextCriteria;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.data.support.PageableExecutionUtils;

@RequiredArgsConstructor
class ProductBrowserImpl implements ProductBrowser {

  private static final String ACTIVITY = "activity";
  private static final String PRICE = "price";
  private static final String EARLIER_PRICE = "attributes.compareAtPrice";

  private final MongoTemplate mongo;

  @Override
  public Page<Product> browse(ProductFilter filter, Pageable pageable) {
    Query query = Query.query(matching(filter, null));
    if (hasKeyword(filter)) query.addCriteria(text(filter));
    // The id keeps the order of equal products the same on every page.
    Query page = Query.of(query).with(pageable).with(Sort.by("_id"));
    return PageableExecutionUtils.getPage(
        mongo.find(page, Product.class), pageable, () -> mongo.count(query, Product.class));
  }

  @Override
  public Product saveOnly(Product product, String... fields) {
    return saveOnly(product, null, fields);
  }

  /**
   * The entry is stored inside the product, because one write to one document is all that MongoDB
   * saves as a whole here. {@link Product} does not know the field, so no answer ever shows it, and
   * a complete {@code save} of a stored product would remove it.
   */
  // shortcut: a product holds 16 MB, so some ten thousand entries. An own collection needs
  // transactions, and those need MongoDB as a replica set.
  @Override
  public Product saveOnly(Product product, Activity entry, String... fields) {
    var values = PropertyAccessorFactory.forBeanPropertyAccess(product);
    Query stillAsRead = Query.query(where("_id").is(product.getId()));
    LocalDateTime read = product.getUpdatedAt();
    LocalDateTime now = LocalDateTime.now().truncatedTo(ChronoUnit.MILLIS);
    if (entry != null) {
      stillAsRead.addCriteria(where("updatedAt").is(read));
      // Two changes in one millisecond must not look like none.
      if (read != null && !now.isAfter(read)) now = read.plus(1, ChronoUnit.MILLIS);
    }
    Update update = new Update().set("updatedAt", now);
    for (String field : fields) update.set(field, values.getPropertyValue(field));
    if (entry != null) {
      Document stored = new Document("_id", new ObjectId());
      mongo.getConverter().write(entry, stored);
      update.push(ACTIVITY, stored);
    }
    return mongo.findAndModify(
        stillAsRead, update, FindAndModifyOptions.options().returnNew(true), Product.class);
  }

  @Override
  public List<Activity> activityBefore(String id) {
    Criteria older = id == null ? new Criteria() : where("_id").lt(new ObjectId(id));
    return mongo
        .aggregate(
            newAggregation(
                match(where(ACTIVITY).exists(true)),
                unwind(ACTIVITY),
                replaceRoot(ACTIVITY),
                match(older),
                sort(Sort.Direction.DESC, "_id"),
                limit(50)),
            mongo.getCollectionName(Product.class),
            Activity.class)
        .getMappedResults();
  }

  @Override
  public ProductFacets countFacets(ProductFilter filter) {
    ProductFacets facets =
        new ProductFacets()
            .categories(count(filter, ProductFilter.CATEGORY))
            .brands(count(filter, ProductFilter.BRAND))
            .features(count(filter, ProductFilter.FEATURES))
            .colours(count(filter, ProductFilter.COLOURS))
            .materials(count(filter, ProductFilter.MATERIAL));
    List<Document> prices =
        aggregate(filter, PRICE, List.of(group().min(PRICE).as("lowest").max(PRICE).as("highest")));
    if (!prices.isEmpty()) {
      facets.lowestPrice(decimal(prices.getFirst(), "lowest"));
      facets.highestPrice(decimal(prices.getFirst(), "highest"));
    }
    return facets;
  }

  private List<FacetCount> count(ProductFilter filter, String field) {
    return aggregate(
            filter,
            field,
            List.of(
                unwind(field),
                group(field).count().as("count"),
                sort(Sort.by(Sort.Order.desc("count"), Sort.Order.asc("_id")))))
        .stream()
        .map(
            row ->
                new FacetCount()
                    .value(String.valueOf(row.get("_id")))
                    .count(row.getInteger("count")))
        .toList();
  }

  private List<Document> aggregate(
      ProductFilter filter, String ignored, List<AggregationOperation> steps) {
    List<AggregationOperation> all = new ArrayList<>();
    // MongoDB allows a text search only in the first step.
    if (hasKeyword(filter)) all.add(match(text(filter)));
    all.add(match(matching(filter, ignored)));
    all.addAll(steps);
    return mongo.aggregate(newAggregation(Product.class, all), Document.class).getMappedResults();
  }

  private static Criteria matching(ProductFilter filter, String ignored) {
    List<Criteria> all = new ArrayList<>();
    all.add(where("active").is(true));
    all.add(where("approvalStatus").is(ProductApprovalStatus.APPROVED));
    filter
        .choices()
        .forEach(
            (field, values) -> {
              if (!field.equals(ignored)) all.add(where(field).in(values));
            });
    if (!PRICE.equals(ignored)) {
      if (filter.minPrice() != null) all.add(where(PRICE).gte(filter.minPrice()));
      if (filter.maxPrice() != null) all.add(where(PRICE).lte(filter.maxPrice()));
    }
    if (filter.minRating() != null) {
      all.add(where("ratingAverage").gte(filter.minRating().doubleValue()));
    }
    if (filter.inStock()) all.add(where("stockQuantity").gt(0));
    if (filter.shipsFast()) all.add(where("attributes.shipsFast").is(true));
    if (filter.onSale()) {
      // MongoDB counts text as more than any number, so the earlier price must be a number.
      all.add(where(EARLIER_PRICE).gt(0));
      all.add(Criteria.expr(ComparisonOperators.valueOf(EARLIER_PRICE).greaterThan(PRICE)));
    }
    return new Criteria().andOperator(all);
  }

  private static boolean hasKeyword(ProductFilter filter) {
    return filter.keyword() != null && !filter.keyword().isBlank();
  }

  private static TextCriteria text(ProductFilter filter) {
    return TextCriteria.forDefaultLanguage().matching(filter.keyword());
  }

  private static BigDecimal decimal(Document row, String key) {
    return row.get(key) instanceof Decimal128 value ? value.bigDecimalValue() : null;
  }
}
