CREATE TYPE part_category   AS ENUM ('cpu','cpu_cooler','motherboard','memory','storage','gpu','case','psu','ups','monitor');
CREATE TYPE spec_confidence AS ENUM ('verified','sourced','community','unverified');
CREATE TYPE part_status     AS ENUM ('active','eol','hidden');
CREATE TYPE stock_status    AS ENUM ('in_stock','out_of_stock','preorder','unknown');
CREATE TYPE match_method    AS ENUM ('mpn','override','fingerprint','none');
CREATE TYPE match_status    AS ENUM ('auto','confirmed','pending','rejected','unmatched','excluded');
CREATE TYPE data_source     AS ENUM ('scrape','seed');
CREATE TYPE run_status      AS ENUM ('running','ok','degraded','failed','blocked','skipped');
CREATE TYPE store_platform  AS ENUM ('woocommerce','opencart','shopify','custom');

CREATE TABLE brands (
  id   text PRIMARY KEY,
  name text NOT NULL
);

CREATE TABLE parts (
  id              text PRIMARY KEY,
  short_id        integer NOT NULL UNIQUE,
  category        part_category NOT NULL,
  brand_id        text NOT NULL REFERENCES brands(id),
  name            text NOT NULL,
  series          text,
  mpns            text[] NOT NULL DEFAULT '{}',
  release_year    smallint,
  specs           jsonb NOT NULL,
  spec_version    smallint NOT NULL DEFAULT 1,
  spec_confidence spec_confidence NOT NULL DEFAULT 'unverified',
  spec_sources    jsonb NOT NULL DEFAULT '[]',
  perf            jsonb,
  status          part_status NOT NULL DEFAULT 'active',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parts_category_status_idx ON parts (category, status);
CREATE INDEX parts_mpns_gin            ON parts USING gin (mpns);

CREATE TABLE retailers (
  id           text PRIMARY KEY,
  name         text NOT NULL,
  base_url     text NOT NULL,
  platform     store_platform NOT NULL,
  enabled      boolean NOT NULL DEFAULT false,
  min_delay_ms integer NOT NULL DEFAULT 3000,
  notes        text
);

CREATE TABLE listings (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  retailer_id    text NOT NULL REFERENCES retailers(id),
  retailer_sku   text NOT NULL,
  url            text NOT NULL,
  title_raw      text NOT NULL,
  variant_label  text,
  mpn_raw        text,
  category_hint  part_category,
  part_id        text REFERENCES parts(id),
  match_method   match_method NOT NULL DEFAULT 'none',
  match_status   match_status NOT NULL DEFAULT 'unmatched',
  match_score    real,
  price_inr      integer,
  mrp_inr        integer,
  stock          stock_status NOT NULL DEFAULT 'unknown',
  price_flag     text,
  source         data_source NOT NULL DEFAULT 'scrape',
  first_seen_at  timestamptz NOT NULL,
  last_seen_at   timestamptz NOT NULL,
  miss_count     smallint NOT NULL DEFAULT 0,
  is_active      boolean NOT NULL DEFAULT true,
  UNIQUE (retailer_id, retailer_sku)
);
CREATE INDEX listings_part_idx  ON listings (part_id) WHERE part_id IS NOT NULL AND is_active;
CREATE INDEX listings_match_idx ON listings (retailer_id, match_status);

CREATE TABLE price_observations (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id bigint NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price_inr  integer NOT NULL,
  stock      stock_status NOT NULL,
  valid_from timestamptz NOT NULL,
  valid_to   timestamptz,
  source     data_source NOT NULL
);
CREATE INDEX        price_obs_listing_idx ON price_observations (listing_id, valid_from DESC);
CREATE UNIQUE INDEX price_obs_one_open    ON price_observations (listing_id) WHERE valid_to IS NULL;

CREATE TABLE part_price_daily (
  part_id            text NOT NULL REFERENCES parts(id),
  day                date NOT NULL,
  min_price_inr      integer,
  min_any_price_inr  integer,
  in_stock_retailers smallint NOT NULL,
  source             data_source NOT NULL,
  PRIMARY KEY (part_id, day)
);

CREATE TABLE scrape_runs (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  retailer_id      text NOT NULL REFERENCES retailers(id),
  started_at       timestamptz NOT NULL,
  finished_at      timestamptz,
  status           run_status NOT NULL DEFAULT 'running',
  pages_fetched    integer NOT NULL DEFAULT 0,
  listings_parsed  integer NOT NULL DEFAULT 0,
  listings_matched integer NOT NULL DEFAULT 0,
  listings_new     integer NOT NULL DEFAULT 0,
  price_changes    integer NOT NULL DEFAULT 0,
  suspect_count    integer NOT NULL DEFAULT 0,
  parser_version   text NOT NULL,
  git_sha          text,
  error            text
);
CREATE INDEX scrape_runs_retailer_idx ON scrape_runs (retailer_id, started_at DESC);

CREATE TABLE shared_builds (
  slug             text PRIMARY KEY,
  build            jsonb NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_accessed_at timestamptz NOT NULL DEFAULT now(),
  hits             integer NOT NULL DEFAULT 0
);

CREATE VIEW part_offers_current AS
SELECT l.part_id, l.retailer_id, l.price_inr, l.mrp_inr, l.stock, l.url, l.variant_label, l.last_seen_at, l.source
FROM listings l
WHERE l.part_id IS NOT NULL AND l.is_active AND l.price_flag IS NULL
  AND l.match_status IN ('auto','confirmed') AND l.price_inr IS NOT NULL;
