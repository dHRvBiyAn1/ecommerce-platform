package com.project.payment.repository;

import com.project.payment.model.WebhookReceipt;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WebhookReceiptRepository extends JpaRepository<WebhookReceipt, String> {
  Optional<WebhookReceipt> findByProviderAndEventId(String provider, String eventId);
}
