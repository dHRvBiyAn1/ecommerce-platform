package com.project.inventory.service.impl;

import com.project.common.constant.Topics;
import com.project.common.event.InventoryEvent;
import com.project.common.exception.DuplicateResourceException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.common.exception.ValidationException;
import com.project.inventory.application.mapper.InventoryMapper;
import com.project.inventory.application.validator.InventoryValidator;
import com.project.inventory.domain.exception.InsufficientStockException;
import com.project.inventory.domain.model.InventoryItem;
import com.project.inventory.domain.model.ReservationStatus;
import com.project.inventory.domain.model.StockReservation;
import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.generated.model.InventoryResponse;
import com.project.inventory.repository.InventoryRepository;
import com.project.inventory.repository.StockReservationRepository;
import com.project.inventory.service.InventoryService;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class InventoryServiceImpl implements InventoryService {

  private final InventoryRepository inventoryRepository;
  private final StockReservationRepository reservationRepository;
  private final KafkaTemplate<String, Object> kafkaTemplate;
  private final InventoryMapper inventoryMapper;
  private final InventoryValidator inventoryValidator;

  @Override
  public Page<InventoryResponse> getAllInventory(UUID sellerId, Pageable pageable) {
    Page<InventoryItem> items =
        sellerId == null
            ? inventoryRepository.findAll(pageable)
            : inventoryRepository.findBySellerId(sellerId, pageable);
    return items.map(inventoryMapper::toResponse);
  }

  @Override
  public InventoryResponse getByProductId(String productId, UUID sellerId) {
    InventoryItem item =
        inventoryRepository
            .findByProductId(productId)
            .orElseThrow(() -> new ResourceNotFoundException("Inventory for product", productId));
    inventoryValidator.requireOwner(item, sellerId);
    return inventoryMapper.toResponse(item);
  }

  @Override
  public InventoryResponse getBySku(String sku) {
    return inventoryRepository
        .findBySku(sku)
        .map(inventoryMapper::toResponse)
        .orElseThrow(() -> new ResourceNotFoundException("Inventory for sku", sku));
  }

  @Override
  @Transactional
  public InventoryResponse createInventory(InventoryRequest request) {
    return create(request, null);
  }

  private InventoryResponse create(InventoryRequest request, UUID sellerId) {
    if (inventoryRepository.findByProductId(request.getProductId()).isPresent()) {
      throw new DuplicateResourceException(
          "Inventory exists for product " + request.getProductId());
    }
    if (inventoryRepository.findBySku(request.getSku()).isPresent()) {
      throw new DuplicateResourceException("Inventory exists for sku " + request.getSku());
    }
    InventoryItem item = new InventoryItem();
    item.setProductId(request.getProductId());
    item.setSellerId(sellerId);
    applyRequest(item, request);
    item = saveUnique(item);
    publish(InventoryEvent.Type.INVENTORY_CREATED, item, item.getQuantity(), null);
    return inventoryMapper.toResponse(item);
  }

  @Override
  @Transactional
  public void createForNewProduct(String productId, String sku, UUID sellerId, Integer quantity) {
    if (inventoryRepository.findByProductId(productId).isPresent()) return;
    create(
        new InventoryRequest().productId(productId).sku(sku).quantity(valueOrZero(quantity)),
        sellerId);
  }

  @Override
  @Transactional
  public void linkSeller(String productId, UUID sellerId) {
    inventoryRepository
        .findByProductIdForUpdate(productId)
        .ifPresent(
            item -> {
              item.setSellerId(sellerId);
              publish(InventoryEvent.Type.INVENTORY_UPDATED, item, 0, null);
            });
  }

  @Override
  @Transactional
  public void setAvailableStock(String productId, int available) {
    InventoryItem item = lockByProductId(productId);
    int delta = item.getReservedQuantity() + available - item.getQuantity();
    item.setQuantity(item.getQuantity() + delta);
    if (delta > 0) item.setLastRestockedAt(LocalDateTime.now());
    saved(item, InventoryEvent.Type.INVENTORY_UPDATED, delta, null);
  }

  @Override
  @Transactional
  public InventoryResponse updateInventory(String id, InventoryRequest request, UUID sellerId) {
    InventoryItem item = lockById(id);
    inventoryValidator.requireOwner(item, sellerId);
    inventoryValidator.validateUpdate(item, request);
    int delta = valueOrZero(request.getQuantity()) - item.getQuantity();
    applyRequest(item, request);
    item = saveUnique(item);
    publish(InventoryEvent.Type.INVENTORY_UPDATED, item, delta, null);
    return inventoryMapper.toResponse(item);
  }

  @Override
  @Transactional
  public void deleteInventory(String id) {
    InventoryItem item = lockById(id);
    inventoryRepository.delete(item);
    publish(InventoryEvent.Type.INVENTORY_DELETED, item, -item.getQuantity(), null);
  }

  @Override
  @Transactional
  public InventoryResponse reserveStock(String productId, int quantity, String orderId) {
    inventoryValidator.validateReservation(quantity, orderId);
    InventoryItem item = lockByProductId(productId);
    StockReservation existing = reservation(item, orderId);
    if (existing != null) {
      if (existing.getQuantity() == quantity && existing.getStatus() == ReservationStatus.RESERVED)
        return inventoryMapper.toResponse(item);
      throw new ValidationException(
          "Order " + orderId + " already has a different or completed reservation");
    }
    int available = item.getQuantity() - item.getReservedQuantity();
    if (available < quantity) {
      throw new InsufficientStockException(
          "Insufficient stock for "
              + productId
              + ": available="
              + available
              + ", requested="
              + quantity);
    }
    item.setReservedQuantity(item.getReservedQuantity() + quantity);
    reservationRepository.save(new StockReservation(item.getId(), orderId, quantity));
    return saved(item, InventoryEvent.Type.STOCK_RESERVED, -quantity, orderId);
  }

  @Override
  @Transactional
  public InventoryResponse commitStock(String productId, int quantity, String orderId) {
    inventoryValidator.validateReservation(quantity, orderId);
    InventoryItem item = lockByProductId(productId);
    if (!finishReservation(item, orderId, quantity, ReservationStatus.COMMITTED))
      return inventoryMapper.toResponse(item);
    item.setQuantity(item.getQuantity() - quantity);
    return saved(item, InventoryEvent.Type.STOCK_COMMITTED, -quantity, orderId);
  }

  @Override
  @Transactional
  public InventoryResponse releaseStock(String productId, int quantity, String orderId) {
    inventoryValidator.validateReservation(quantity, orderId);
    InventoryItem item = lockByProductId(productId);
    StockReservation existing = reservation(item, orderId);
    if (existing == null) {
      // Nothing to give back. The closed record rejects a delayed reserve call for this order.
      StockReservation closed = new StockReservation(item.getId(), orderId, quantity);
      closed.setStatus(ReservationStatus.RELEASED);
      reservationRepository.save(closed);
      return inventoryMapper.toResponse(item);
    }
    if (existing.getStatus() == ReservationStatus.COMMITTED && existing.getQuantity() == quantity) {
      // A paid order was cancelled before it was sent, so its units can be sold again.
      existing.setStatus(ReservationStatus.RELEASED);
      item.setQuantity(item.getQuantity() + quantity);
      return saved(item, InventoryEvent.Type.STOCK_RELEASED, quantity, orderId);
    }
    if (!finishReservation(item, orderId, quantity, ReservationStatus.RELEASED))
      return inventoryMapper.toResponse(item);
    return saved(item, InventoryEvent.Type.STOCK_RELEASED, quantity, orderId);
  }

  @Override
  @Transactional
  public InventoryResponse addStock(String productId, int quantity, UUID sellerId) {
    inventoryValidator.validatePositiveQuantity(quantity);
    InventoryItem item = lockByProductId(productId);
    inventoryValidator.requireOwner(item, sellerId);
    item.setQuantity(item.getQuantity() + quantity);
    item.setLastRestockedAt(LocalDateTime.now());
    InventoryResponse response = saved(item, InventoryEvent.Type.STOCK_ADDED, quantity, null);
    if (item.getQuantity() > item.getLowStockThreshold()) {
      publish(InventoryEvent.Type.RESTOCKED, item, quantity, null);
    }
    return response;
  }

  @Override
  public List<InventoryResponse> getLowStockItems(UUID sellerId) {
    return inventoryRepository.findLowStock().stream()
        .filter(item -> sellerId == null || sellerId.equals(item.getSellerId()))
        .map(inventoryMapper::toResponse)
        .toList();
  }

  @Override
  public boolean isInStock(String productId, int quantity) {
    return quantity > 0
        && inventoryRepository
            .findByProductId(productId)
            .filter(item -> item.getQuantity() - item.getReservedQuantity() >= quantity)
            .isPresent();
  }

  // ----- helpers -----

  private InventoryItem lockById(String id) {
    return inventoryRepository
        .findByIdForUpdate(id)
        .orElseThrow(() -> new ResourceNotFoundException("Inventory", id));
  }

  private InventoryItem lockByProductId(String productId) {
    return inventoryRepository
        .findByProductIdForUpdate(productId)
        .orElseThrow(() -> new ResourceNotFoundException("Inventory for product", productId));
  }

  private StockReservation reservation(InventoryItem item, String orderId) {
    return reservationRepository.findByItemIdAndOrderId(item.getId(), orderId).orElse(null);
  }

  /** Returns false when an earlier request already moved the reservation to this status. */
  private boolean finishReservation(
      InventoryItem item, String orderId, int quantity, ReservationStatus target) {
    StockReservation existing = reservation(item, orderId);
    if (existing == null) {
      throw new ValidationException("No active reservation exists for order " + orderId);
    }
    if (existing.getQuantity() != quantity) {
      throw new ValidationException("Reservation quantity does not match order " + orderId);
    }
    if (existing.getStatus() == target) return false;
    if (existing.getStatus() != ReservationStatus.RESERVED) {
      throw new ValidationException("Reservation for order " + orderId + " is not active");
    }
    existing.setStatus(target);
    item.setReservedQuantity(item.getReservedQuantity() - quantity);
    return true;
  }

  private void applyRequest(InventoryItem item, InventoryRequest request) {
    int quantity = valueOrZero(request.getQuantity());
    if (quantity > item.getQuantity()) item.setLastRestockedAt(LocalDateTime.now());
    item.setSku(request.getSku());
    item.setQuantity(quantity);
    item.setLowStockThreshold(
        valueOrZero(request.getLowStockThreshold()) > 0 ? request.getLowStockThreshold() : 10);
    item.setLocation(request.getLocation());
  }

  private int valueOrZero(Integer value) {
    return value == null ? 0 : value;
  }

  private InventoryItem saveUnique(InventoryItem item) {
    try {
      return inventoryRepository.saveAndFlush(item);
    } catch (DataIntegrityViolationException e) {
      throw new DuplicateResourceException(
          "Inventory exists for product " + item.getProductId() + " or sku " + item.getSku());
    }
  }

  private InventoryResponse saved(
      InventoryItem item, InventoryEvent.Type type, int delta, String orderId) {
    inventoryRepository.saveAndFlush(item);
    publish(type, item, delta, orderId);
    return inventoryMapper.toResponse(item);
  }

  /** Sends after commit, so nobody hears about a change that was rolled back. */
  private void publish(InventoryEvent.Type type, InventoryItem item, int delta, String orderId) {
    InventoryEvent event =
        InventoryEvent.inventoryEventBuilder()
            .type(type)
            .productId(item.getProductId())
            .sku(item.getSku())
            .warehouseId(item.getLocation())
            .quantityChange(delta)
            .newQuantity(item.getQuantity())
            .reservedQuantity(item.getReservedQuantity())
            .availableQuantity(item.getQuantity() - item.getReservedQuantity())
            .orderId(orderId)
            .build();
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            try {
              kafkaTemplate.send(Topics.INVENTORY_EVENTS, event.getProductId(), event);
            } catch (RuntimeException e) {
              log.error(
                  "Failed to publish inventory event {} for {}", type, event.getProductId(), e);
            }
          }
        });
  }
}
