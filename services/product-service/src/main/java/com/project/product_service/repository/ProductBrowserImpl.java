package com.project.product_service.repository;

import static org.springframework.data.mongodb.core.aggregation.Aggregation.group;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.limit;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.match;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.newAggregation;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.replaceRoot;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.sort;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.unwind;
import static org.springframework.data.mongodb.core.query.Criteria.where;

import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.LoadingCache;
import com.project.common.activity.Activity;
import com.project.product_service.generated.model.FacetCount;
import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.bson.Document;
import org.bson.types.Decimal128;
import org.bson.types.ObjectId;
import org.springframework.beans.PropertyAccessorFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.AggregationOperation;
import org.springframework.data.mongodb.core.aggregation.ComparisonOperators;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.TextCriteria;
import org.springframework.data.mongodb.core.query.TextQuery;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.data.support.PageableExecutionUtils;

@RequiredArgsConstructor
class ProductBrowserImpl implements ProductBrowser {

  /** The website sends this sort for "Best match". */
  private static final String RELEVANCE = "relevance";

  private static final int LONGEST_CORRECTED_SEARCH = 100;
  private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{M}\\p{N}]+");

  private static final String ACTIVITY = "activity";
  private static final String PRICE = "price";
  private static final String EARLIER_PRICE = "attributes.compareAtPrice";
  private static final ProductFilter EVERYTHING =
      new ProductFilter(null, Map.of(), null, null, null, false, false, false);

  private final MongoTemplate mongo;

  // shortcut: all words on sale are in memory, use a search engine for a very large catalog
  private final LoadingCache<String, SearchWords> words =
      Caffeine.newBuilder()
          .refreshAfterWrite(Duration.ofMinutes(1))
          .expireAfterWrite(Duration.ofMinutes(10))
          .build(all -> loadWords());

  @Override
  public Page<Product> browse(ProductFilter wanted, Pageable pageable) {
    ProductFilter filter = wanted.withKeyword(corrected(wanted.keyword()));
    boolean byRelevance = pageable.getSort().getOrderFor(RELEVANCE) != null;
    Query query = Query.query(matching(filter, null));
    Query page = Query.query(matching(filter, null));
    if (hasKeyword(filter)) {
      query.addCriteria(text(filter));
      page = byRelevance ? new TextQuery(text(filter)).sortByScore() : new Query(text(filter));
      page.addCriteria(matching(filter, null));
    }
    Sort sort = byRelevance ? Sort.by(Sort.Direction.DESC, "createdAt") : pageable.getSort();
    // The id keeps the order of equal products the same on every page.
    page.with(PageRequest.of(pageable.getPageNumber(), pageable.getPageSize()))
        .with(sort.and(Sort.by("_id")));
    return PageableExecutionUtils.getPage(
        mongo.find(page, Product.class), pageable, () -> mongo.count(query, Product.class));
  }

  @Override
  public List<Product> suggest(String typed, int most) {
    List<String> ids = words.get("").suggest(typed, most);
    if (ids.isEmpty()) return List.of();
    // Read again: a product can be hidden or cheaper since the words were loaded.
    Criteria onSale = new Criteria().andOperator(where("_id").in(ids), matching(EVERYTHING, null));
    return mongo.find(Query.query(onSale), Product.class).stream()
        .sorted(Comparator.comparing(product -> ids.indexOf(product.getId())))
        .toList();
  }

  private SearchWords loadWords() {
    Query names = Query.query(matching(EVERYTHING, null));
    names.fields().include("name", "description", "ratingCount");
    return new SearchWords(mongo.find(names, Product.class));
  }

  /**
   * The keyword with its typing mistakes repaired. A word that finds something is never touched.
   */
  private String corrected(String keyword) {
    if (keyword == null || keyword.length() > LONGEST_CORRECTED_SEARCH) return keyword;
    SearchWords known = words.get("");
    return WORD.matcher(keyword)
        .replaceAll(
            match -> {
              String word = match.group();
              if (known.has(word)) return word;
              return known.closest(word).filter(better -> !findsSomething(word)).orElse(word);
            });
  }

  /** The word may be new in the shop, or another form of a known one, like "lamps". */
  private boolean findsSomething(String word) {
    Query query = new Query(TextCriteria.forDefaultLanguage().matching(word));
    return mongo.exists(query.addCriteria(matching(EVERYTHING, null)), Product.class);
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
  public ProductFacets countFacets(ProductFilter wanted) {
    ProductFilter filter = wanted.withKeyword(corrected(wanted.keyword()));
    ProductFacets facets =
        new ProductFacets()
            .searchedFor(
                Objects.equals(filter.keyword(), wanted.keyword()) ? null : filter.keyword())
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
