package com.project.product_service.config;

import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.product_service.model.Product;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.aggregation.AggregationUpdate;
import org.springframework.data.mongodb.core.aggregation.ConvertOperators;
import org.springframework.data.mongodb.core.schema.JsonSchemaObject.Type;
import org.springframework.stereotype.Component;

/**
 * Turns prices that earlier versions stored as text into numbers. As text, "899" sorts after "8999"
 * and no price range finds it.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PriceRepair implements CommandLineRunner {

  private final MongoTemplate mongo;

  @Override
  public void run(String... args) {
    long repaired =
        mongo
            .updateMulti(
                query(where("price").type(Type.stringType())),
                AggregationUpdate.update()
                    .set("price")
                    .toValue(ConvertOperators.valueOf("price").convertToDecimal()),
                Product.class)
            .getModifiedCount();
    if (repaired > 0) log.info("Stored {} prices as numbers instead of text", repaired);
  }
}
