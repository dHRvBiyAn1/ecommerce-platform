package com.project.notification.config;

import com.project.notification.model.Notification;
import com.project.notification.model.NotificationDelivery;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.index.Index;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class NotificationIndexInitializer {

  private final MongoTemplate mongoTemplate;

  @PostConstruct
  public void initialize() {
    mongoTemplate
        .indexOps(Notification.class)
        .createIndex(new Index().on("sourceEventId", Sort.Direction.ASC).unique().sparse());
    mongoTemplate
        .indexOps(Notification.class)
        .createIndex(
            new Index().on("userId", Sort.Direction.ASC).on("createdAt", Sort.Direction.DESC));
    mongoTemplate
        .indexOps(NotificationDelivery.class)
        .createIndex(new Index().on("notificationId", Sort.Direction.ASC).unique());
    mongoTemplate
        .indexOps(NotificationDelivery.class)
        .createIndex(
            new Index()
                .on("deliveredAt", Sort.Direction.ASC)
                .on("attempts", Sort.Direction.ASC)
                .on("nextAttemptAt", Sort.Direction.ASC)
                .on("leaseUntil", Sort.Direction.ASC)
                .on("createdAt", Sort.Direction.ASC));
    mongoTemplate
        .indexOps(NotificationDelivery.class)
        .createIndex(
            new Index()
                .on("deliveredAt", Sort.Direction.ASC)
                .on("reconciledAt", Sort.Direction.ASC));
  }
}
