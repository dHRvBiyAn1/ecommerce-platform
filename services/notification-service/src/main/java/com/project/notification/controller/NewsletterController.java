package com.project.notification.controller;

import com.project.notification.generated.api.NewsletterApi;
import com.project.notification.generated.model.NewsletterRequest;
import com.project.notification.generated.model.NewsletterSubscriber;
import com.project.notification.service.NewsletterService;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class NewsletterController implements NewsletterApi {

  private final NewsletterService newsletter;

  @Override
  public ResponseEntity<Void> subscribeToNewsletter(NewsletterRequest request) {
    newsletter.subscribe(request.getEmail());
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<List<NewsletterSubscriber>> listNewsletterSubscribers() {
    return ResponseEntity.ok(
        newsletter.list().stream()
            .map(
                s ->
                    new NewsletterSubscriber()
                        .email(s.email())
                        .subscribedAt(s.subscribedAt().atOffset(ZoneOffset.UTC)))
            .toList());
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> unsubscribeFromNewsletter(NewsletterRequest request) {
    newsletter.unsubscribe(request.getEmail());
    return ResponseEntity.noContent().build();
  }
}
