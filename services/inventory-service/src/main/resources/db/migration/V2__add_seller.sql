/* Empty until product-service announces the product; until then only admins can change the row. */
ALTER TABLE inventory_items ADD COLUMN seller_id UUID;
CREATE INDEX idx_inventory_seller ON inventory_items (seller_id);
