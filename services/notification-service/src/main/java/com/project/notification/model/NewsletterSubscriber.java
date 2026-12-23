package com.project.notification.model;

import java.time.Instant;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Document("newsletter_subscribers")
public record NewsletterSubscriber(@Id String email, Instant subscribedAt) {}
