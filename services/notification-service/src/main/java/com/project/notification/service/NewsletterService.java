package com.project.notification.service;

import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.notification.model.NewsletterSubscriber;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

/**
 * Collects newsletter sign-ups.
 *
 * <p>shortcut: the address is not confirmed by email, add that before the first newsletter is sent.
 */
@Service
@RequiredArgsConstructor
public class NewsletterService {

  private final MongoTemplate mongo;

  /** Signing up again keeps the first date. */
  public void subscribe(String email) {
    mongo.upsert(
        byAddress(email),
        new Update().setOnInsert("subscribedAt", Instant.now()),
        NewsletterSubscriber.class);
  }

  // shortcut: reads all of them, add pages when there are more than a few thousand
  public List<NewsletterSubscriber> list() {
    return mongo.findAll(NewsletterSubscriber.class);
  }

  public void unsubscribe(String email) {
    mongo.remove(byAddress(email), NewsletterSubscriber.class);
  }

  private static Query byAddress(String email) {
    return query(where("_id").is(email.strip().toLowerCase(Locale.ROOT)));
  }
}
