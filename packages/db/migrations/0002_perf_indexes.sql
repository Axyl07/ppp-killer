-- Partial composite index for fast Home `/` price-drop queries and category offer joins
CREATE INDEX IF NOT EXISTS listings_offers_drops_idx
  ON listings (source, stock, last_seen_at DESC)
  WHERE part_id IS NOT NULL
    AND is_active
    AND price_flag IS NULL
    AND match_status IN ('auto', 'confirmed')
    AND price_inr IS NOT NULL
    AND mrp_inr IS NOT NULL;
