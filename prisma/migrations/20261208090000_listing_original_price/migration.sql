-- ENES price drop: optional "was" price shown struck through next to the current price.
ALTER TABLE "Listing" ADD COLUMN IF NOT EXISTS "originalPrice" INTEGER;
