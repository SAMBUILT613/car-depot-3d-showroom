-- ENES shared listing search indexes.
-- These support the public web/mobile search contract and stable cursor pagination.
CREATE INDEX "Listing_status_publishedAt_id_idx" ON "Listing"("status", "publishedAt", "id");
CREATE INDEX "Listing_status_category_publishedAt_id_idx" ON "Listing"("status", "category", "publishedAt", "id");
CREATE INDEX "Listing_status_price_id_idx" ON "Listing"("status", "price", "id");
CREATE INDEX "Listing_status_state_publishedAt_id_idx" ON "Listing"("status", "state", "publishedAt", "id");
