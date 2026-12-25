/* Who sold the item. Items from before this version stay empty, so no seller sees them. */
ALTER TABLE order_items ADD COLUMN seller_id UUID;

CREATE INDEX idx_order_items_seller ON order_items (seller_id);
