package com.project.product_service.service;

import static org.springframework.data.mongodb.core.aggregation.Aggregation.group;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.match;
import static org.springframework.data.mongodb.core.aggregation.Aggregation.newAggregation;
import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.common.event.OrderEvent;
import com.project.product_service.model.Purchase;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.bson.Document;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

/** Knows who bought which product, so that only buyers can write a review. */
@Service
@RequiredArgsConstructor
public class PurchaseService {

  private final MongoTemplate mongo;

  /** Safe to repeat: every order line has one record. */
  public void record(OrderEvent event) {
    if (event.getItems() == null) return;
    for (OrderEvent.Item item : event.getItems()) {
      var line = query(where("_id").is(event.getOrderId() + ":" + item.getProductId()));
      switch (event.getType()) {
        case PAYMENT_COMPLETED, CONFIRMED, PROCESSING, SHIPPED, DELIVERED -> {
          Update update =
              new Update()
                  .set("productId", item.getProductId())
                  .set("userId", event.getUserId())
                  .set("quantity", item.getQuantity())
                  .setOnInsert("paidAt", event.getTimestamp());
          if (event.getType() == OrderEvent.Type.DELIVERED) update.set("delivered", true);
          mongo.upsert(line, update, Purchase.class);
        }
        case CANCELLED, REFUNDED -> mongo.remove(line, Purchase.class);
        default -> {
          // Not paid yet, or a return: a returned product can still be reviewed.
        }
      }
    }
  }

  public boolean hasReceived(UUID userId, String productId) {
    return mongo.exists(
        query(where("productId").is(productId).and("userId").is(userId).and("delivered").is(true)),
        Purchase.class);
  }

  public long soldLast30Days(String productId) {
    Document sum =
        mongo
            .aggregate(
                newAggregation(
                    Purchase.class,
                    match(
                        where("productId")
                            .is(productId)
                            .and("paidAt")
                            .gte(Instant.now().minus(Duration.ofDays(30)))),
                    group().sum("quantity").as("units")),
                Document.class)
            .getUniqueMappedResult();
    return sum == null ? 0 : sum.get("units", Number.class).longValue();
  }
}
