package com.project.inventory.repository;

import com.project.inventory.domain.model.StockReservation;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StockReservationRepository extends JpaRepository<StockReservation, Long> {
  Optional<StockReservation> findByItemIdAndOrderId(String itemId, String orderId);
}
