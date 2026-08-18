-- =============================================================================
-- Sports Travel Competitive Intelligence Platform
-- Migration 0001 — core schema
--
-- Design notes
--   * Raw scrape payloads are never discarded; normalized rows always point back
--     at the raw record they were derived from (products.raw_record_id).
--   * Price is never part of product identity. A price change updates the
--     product row and appends a snapshot; it never creates a new product.
--   * Historical prices are append-only in product_snapshots.
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------

create type product_type as enum (
  'FULL_PACKAGE',
  'TICKET_ONLY',
  'HOTEL_PLUS_TICKET',
  'FLIGHT_PLUS_TICKET',
  'HOSPITALITY',
  'OTHER'
);

create type availability_status as enum (
  'AVAILABLE',
  'SOLD_OUT',
  'LIMITED',
  'ON_REQUEST',
  'WAITLIST',
  'UNKNOWN'
);

create type product_status as enum (
  'ACTIVE',
  'POSSIBLY_REMOVED',
  'REMOVED'
);

create type meal_plan as enum (
  'ROOM_ONLY',
  'BREAKFAST',
  'HALF_BOARD',
  'FULL_BOARD',
  'ALL_INCLUSIVE',
  'OTHER',
  'UNKNOWN'
);

create type ticket_area as enum (
  'BEHIND_GOAL',
  'LONG_SIDE',
  'SHORT_SIDE',
  'CORNER',
  'CENTRAL',
  'VIP',
  'HOSPITALITY',
  'NEUTRAL',
  'UNKNOWN'
);

create type ticket_tier as enum (
  'LOWER',
  'MIDDLE',
  'UPPER',
  'PREMIUM',
  'UNKNOWN'
);

create type price_basis as enum (
  'PER_PERSON',
  'PER_COUPLE',
  'PER_ROOM',
  'PER_TICKET',
  'TOTAL',
  'UNKNOWN'
);

create type field_confidence as enum ('HIGH', 'MEDIUM', 'LOW');

create type change_type as enum (
  'NEW_PRODUCT',
  'PRICE_UP',
  'PRICE_DOWN',
  'PRICE_UNCHANGED',
  'TICKET_CATEGORY_CHANGED',
  'HOTEL_CHANGED',
  'FLIGHT_CHANGED',
  'DATES_CHANGED',
  'AVAILABILITY_CHANGED',
  'SOLD_OUT',
  'RETURNED_TO_STOCK',
  'REMOVED'
);

create type run_status as enum ('RUNNING', 'SUCCESS', 'PARTIAL', 'FAILED');

create type provider_health as enum ('OK', 'DEGRADED', 'FAILED', 'NOT_IMPLEMENTED', 'UNSUPPORTED');

create type discovery_source as enum (
  'SEED',
  'FIRECRAWL_MAP',
  'FIRECRAWL_CRAWL',
  'CATEGORY_PAGE',
  'PAGINATION',
  'SITEMAP',
  'PLAYWRIGHT',
  'KNOWN_PRODUCT'
);

create type url_type as enum ('PACKAGE', 'PRODUCT', 'CATEGORY', 'LEAGUE', 'TEAM', 'LISTING', 'UNKNOWN');

create type extraction_method as enum (
  'FIRECRAWL_JSON',
  'FIRECRAWL_MARKDOWN',
  'FIRECRAWL_HTML',
  'CUSTOM_PARSER',
  'PLAYWRIGHT'
);

-- -----------------------------------------------------------------------------
-- Providers
-- -----------------------------------------------------------------------------

create table providers (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,          -- 'issta', 'goalzo', ...
  display_name  text not null,                 -- 'ISSTA Sport'
  display_name_he text,                        -- 'איסתא'
  base_url      text not null,
  is_benchmark  boolean not null default false,-- ISSTA is the benchmark provider
  is_enabled    boolean not null default true,
  implemented   boolean not null default false,-- false => shown as "לא מיושם" in UI
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

comment on column providers.implemented is
  'False means the adapter exists but has not been validated against the live site. The dashboard must show these as "לא מיושם" rather than as zero products.';

-- -----------------------------------------------------------------------------
-- Scrape runs
-- -----------------------------------------------------------------------------

create table scrape_runs (
  id                    uuid primary key default gen_random_uuid(),
  started_at            timestamptz not null default now(),
  completed_at          timestamptz,
  status                run_status not null default 'RUNNING',
  trigger               text not null default 'CRON',  -- CRON | MANUAL | ADMIN
  total_sources         int not null default 0,
  successful_sources    int not null default 0,
  failed_sources        int not null default 0,
  products_discovered   int not null default 0,
  products_normalized   int not null default 0,
  errors_json           jsonb not null default '[]'::jsonb,
  created_at            timestamptz not null default now()
);

create index scrape_runs_started_idx on scrape_runs (started_at desc);

create table scrape_run_provider_results (
  id                    uuid primary key default gen_random_uuid(),
  run_id                uuid not null references scrape_runs(id) on delete cascade,
  provider_id           uuid not null references providers(id) on delete cascade,
  status                provider_health not null default 'OK',
  started_at            timestamptz not null default now(),
  completed_at          timestamptz,
  duration_ms           int,
  urls_discovered       int not null default 0,
  urls_scraped          int not null default 0,
  products_parsed       int not null default 0,
  parse_errors          int not null default 0,
  firecrawl_errors      int not null default 0,
  playwright_fallbacks  int not null default 0,
  credits_used          int not null default 0,
  requests_made         int not null default 0,
  pages_processed       int not null default 0,
  anomaly_detected      boolean not null default false,
  anomaly_reason        text,
  errors_json           jsonb not null default '[]'::jsonb,
  unique (run_id, provider_id)
);

create index srpr_provider_idx on scrape_run_provider_results (provider_id, started_at desc);

-- -----------------------------------------------------------------------------
-- URL discovery
-- -----------------------------------------------------------------------------

create table discovered_urls (
  id                 uuid primary key default gen_random_uuid(),
  provider_id        uuid not null references providers(id) on delete cascade,
  url                text not null,
  canonical_url      text not null,
  url_type           url_type not null default 'UNKNOWN',
  discovery_source   discovery_source not null,
  possible_product_id text,
  first_discovered_at timestamptz not null default now(),
  last_discovered_at  timestamptz not null default now(),
  last_scraped_at     timestamptz,
  scrape_failures     int not null default 0,
  is_active           boolean not null default true,
  unique (provider_id, canonical_url)
);

create index discovered_urls_provider_idx on discovered_urls (provider_id, is_active);
create index discovered_urls_type_idx on discovered_urls (provider_id, url_type);

-- -----------------------------------------------------------------------------
-- Raw scrape preservation
-- -----------------------------------------------------------------------------

create table raw_scrapes (
  id                  uuid primary key default gen_random_uuid(),
  run_id              uuid references scrape_runs(id) on delete set null,
  provider_id         uuid not null references providers(id) on delete cascade,
  source_url          text not null,
  fetched_at          timestamptz not null default now(),
  http_status         int,
  extraction_method   extraction_method not null,
  extraction_version  text not null,
  markdown            text,
  html                text,
  structured_json     jsonb,
  firecrawl_metadata  jsonb,
  content_hash        text,               -- lets us skip re-processing identical pages
  error               text,
  created_at          timestamptz not null default now()
);

create index raw_scrapes_provider_fetched_idx on raw_scrapes (provider_id, fetched_at desc);
create index raw_scrapes_url_idx on raw_scrapes (source_url, fetched_at desc);
create index raw_scrapes_run_idx on raw_scrapes (run_id);

comment on table raw_scrapes is
  'Append-only archive of everything fetched. Enables re-parsing historical pages without re-scraping. Safe to move to cold storage after N days.';

-- -----------------------------------------------------------------------------
-- Canonical entities
-- -----------------------------------------------------------------------------

create table sports (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique,   -- 'football'
  name_en   text not null,
  name_he   text not null
);

create table competitions (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique,   -- 'la_liga'
  sport_id  uuid references sports(id) on delete set null,
  name_en   text not null,
  name_he   text,
  country   text
);

create table cities (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique,
  name_en   text not null,
  name_he   text,
  country   text
);

create table venues (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique,
  name_en   text not null,
  name_he   text,
  city_id   uuid references cities(id) on delete set null,
  country   text
);

create table teams (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,   -- 'barcelona'
  canonical_key text not null unique, -- 'BARCELONA'
  name_en     text not null,
  name_he     text,
  sport_id    uuid references sports(id) on delete set null,
  country     text,
  home_venue_id uuid references venues(id) on delete set null
);

create table team_aliases (
  id        uuid primary key default gen_random_uuid(),
  team_id   uuid not null references teams(id) on delete cascade,
  alias     text not null,
  alias_normalized text not null,
  language  text,                       -- 'he' | 'en' | null
  unique (alias_normalized)
);

create index team_aliases_trgm_idx on team_aliases using gin (alias_normalized gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- Events
-- -----------------------------------------------------------------------------

create table events (
  id                 uuid primary key default gen_random_uuid(),
  event_key          text not null unique,  -- football_la_liga_barcelona_real_madrid_2026_10_25
  sport_id           uuid references sports(id) on delete set null,
  competition_id     uuid references competitions(id) on delete set null,
  home_team_id       uuid references teams(id) on delete set null,
  away_team_id       uuid references teams(id) on delete set null,
  performer          text,                  -- non-team events
  display_name       text not null,         -- 'ברצלונה – ריאל מדריד'
  display_name_en    text,
  event_date         date,
  event_time         time,
  date_confirmed     boolean not null default false,
  time_confirmed     boolean not null default false,
  venue_id           uuid references venues(id) on delete set null,
  city_id            uuid references cities(id) on delete set null,
  country            text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index events_date_idx on events (event_date);
create index events_teams_idx on events (home_team_id, away_team_id);

-- -----------------------------------------------------------------------------
-- Products
-- -----------------------------------------------------------------------------

create table products (
  id                    uuid primary key default gen_random_uuid(),
  provider_id           uuid not null references providers(id) on delete cascade,
  source_product_id     text,
  source_url            text not null,
  canonical_url         text not null,
  fingerprint           text not null,   -- deterministic identity, never includes price
  product_type          product_type not null default 'OTHER',

  event_id              uuid references events(id) on delete set null,
  event_match_confidence numeric(5,2),
  event_match_method    text,

  title                 text not null,
  title_he              text,

  -- travel
  departure_date        date,
  return_date           date,
  nights                int,
  nights_source         text,             -- 'SOURCE' | 'CALCULATED'
  days                  int,
  destination           text,
  departure_city        text,

  -- pricing (current values; history lives in product_snapshots)
  current_price         numeric(12,2),
  currency              text,
  price_basis           price_basis not null default 'UNKNOWN',
  occupancy             text,
  is_from_price         boolean not null default false,
  original_price        numeric(12,2),
  sale_price            numeric(12,2),
  source_previous_price numeric(12,2),
  price_min             numeric(12,2),
  price_max             numeric(12,2),
  taxes_included        boolean,
  fees_json             jsonb,

  -- ticket summary (details in ticket_options)
  ticket_included       boolean,
  ticket_official       boolean,
  ticket_guaranteed     boolean,
  ticket_price          numeric(12,2),
  ticket_category       text,             -- source wording, preserved verbatim
  ticket_category_number text,
  ticket_area           ticket_area,
  ticket_tier           ticket_tier,
  ticket_stand          text,
  ticket_block          text,
  ticket_section        text,
  ticket_row            text,
  seats_together        boolean,
  seats_together_count  int,
  ticket_delivery_method text,
  ticket_delivery_timing text,

  -- flight summary (details in flight_options)
  flight_included       boolean,
  airline               text,
  direct_flight         boolean,

  -- hotel summary (details in hotel_options)
  hotel_included        boolean,
  hotel_name            text,
  hotel_stars           numeric(2,1),
  hotel_rating          numeric(3,1),
  hotel_room_type       text,
  meal_plan             meal_plan not null default 'UNKNOWN',
  meal_plan_source_text text,

  -- availability
  availability_status   availability_status not null default 'UNKNOWN',
  availability_quantity int,
  availability_message  text,

  cancellation_json     jsonb,
  transfers_json        jsonb,
  extras_json           jsonb not null default '{}'::jsonb,
  field_confidence_json jsonb not null default '{}'::jsonb,
  data_conflicts        jsonb not null default '[]'::jsonb,

  raw_record_id         uuid references raw_scrapes(id) on delete set null,
  extraction_version    text,

  first_seen_at         timestamptz not null default now(),
  last_seen_at          timestamptz not null default now(),
  last_scraped_at       timestamptz not null default now(),
  removed_at            timestamptz,
  missing_runs          int not null default 0,
  status                product_status not null default 'ACTIVE',

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),

  unique (provider_id, fingerprint)
);

create index products_provider_status_idx on products (provider_id, status);
create index products_event_idx on products (event_id) where status = 'ACTIVE';
create index products_type_idx on products (product_type, status);
create index products_price_idx on products (current_price);
create index products_last_seen_idx on products (last_seen_at desc);
create index products_title_trgm_idx on products using gin (title gin_trgm_ops);

comment on column products.fingerprint is
  'Identity across daily runs. Derived from provider product id, else canonical URL, else a deterministic hash of event + dates + ticket category + hotel + product type. Price is deliberately excluded.';

-- -----------------------------------------------------------------------------
-- Child option tables — never collapse multiple options into one row
-- -----------------------------------------------------------------------------

create table ticket_options (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  name                text,
  category            text,
  area                ticket_area,
  tier                ticket_tier,
  supplement          numeric(12,2),
  currency            text,
  included_by_default boolean not null default false,
  source_text         text,
  position            int not null default 0,
  created_at          timestamptz not null default now()
);

create index ticket_options_product_idx on ticket_options (product_id, position);

create table hotel_options (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  name                text,
  stars               numeric(2,1),
  rating              numeric(3,1),
  address             text,
  area                text,
  room_type           text,
  occupancy           text,
  meal_plan           meal_plan not null default 'UNKNOWN',
  meal_plan_source_text text,
  check_in            date,
  check_out           date,
  nights              int,
  supplement          numeric(12,2),
  currency            text,
  included_by_default boolean not null default false,
  source_text         text,
  position            int not null default 0,
  created_at          timestamptz not null default now()
);

create index hotel_options_product_idx on hotel_options (product_id, position);

create table flight_options (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  direction           text not null,           -- 'OUTBOUND' | 'INBOUND'
  airline             text,
  flight_number       text,
  departure_airport   text,
  arrival_airport     text,
  departure_date      date,
  departure_time      time,
  arrival_date        date,
  arrival_time        time,
  is_direct           boolean,
  connection_details  text,
  baggage_json        jsonb,
  source_text         text,
  position            int not null default 0,
  created_at          timestamptz not null default now()
);

create index flight_options_product_idx on flight_options (product_id, position);

create table package_extras (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  kind                text not null,          -- TRANSFER | VIP | BENEFIT | BAGGAGE | OTHER
  name                text not null,
  included            boolean,
  optional            boolean,
  price               numeric(12,2),
  currency            text,
  description         text,
  source_text         text,
  position            int not null default 0
);

create index package_extras_product_idx on package_extras (product_id, kind);

-- -----------------------------------------------------------------------------
-- History
-- -----------------------------------------------------------------------------

create table product_snapshots (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  run_id              uuid references scrape_runs(id) on delete set null,
  scraped_at          timestamptz not null default now(),
  snapshot_date       date not null default (now() at time zone 'Asia/Jerusalem')::date,
  price               numeric(12,2),
  currency            text,
  availability_status availability_status not null default 'UNKNOWN',
  ticket_category     text,
  ticket_area         ticket_area,
  hotel_name          text,
  flight_airline      text,
  departure_date      date,
  return_date         date,
  nights              int,
  normalized_json     jsonb,
  raw_record_id       uuid references raw_scrapes(id) on delete set null,
  unique (product_id, snapshot_date)
);

create index product_snapshots_product_time_idx on product_snapshots (product_id, scraped_at desc);
create index product_snapshots_date_idx on product_snapshots (snapshot_date desc);

comment on table product_snapshots is
  'Append-only daily history. One row per product per Jerusalem calendar day; a same-day re-run updates that day''s row rather than destroying earlier days.';

create table product_changes (
  id                  uuid primary key default gen_random_uuid(),
  product_id          uuid not null references products(id) on delete cascade,
  run_id              uuid references scrape_runs(id) on delete set null,
  detected_at         timestamptz not null default now(),
  change_date         date not null default (now() at time zone 'Asia/Jerusalem')::date,
  change_type         change_type not null,
  field               text,
  old_value           text,
  new_value           text,
  price_delta         numeric(12,2),
  price_delta_pct     numeric(7,2),
  currency            text,
  notes               text
);

create index product_changes_date_idx on product_changes (change_date desc, change_type);
create index product_changes_product_idx on product_changes (product_id, detected_at desc);

-- -----------------------------------------------------------------------------
-- Comparisons (ISSTA benchmarking, recomputed each run)
-- -----------------------------------------------------------------------------

create table product_comparisons (
  id                    uuid primary key default gen_random_uuid(),
  run_id                uuid references scrape_runs(id) on delete set null,
  event_id              uuid not null references events(id) on delete cascade,
  benchmark_product_id  uuid not null references products(id) on delete cascade,
  competitor_product_id uuid not null references products(id) on delete cascade,
  confidence            numeric(5,2) not null,
  confidence_breakdown  jsonb not null default '{}'::jsonb,
  price_delta           numeric(12,2),
  price_delta_pct       numeric(7,2),
  currency              text,
  computed_at           timestamptz not null default now(),
  unique (benchmark_product_id, competitor_product_id)
);

create index product_comparisons_event_idx on product_comparisons (event_id);

-- -----------------------------------------------------------------------------
-- Settings (key/value, used by the הגדרות screen)
-- -----------------------------------------------------------------------------

create table app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Convenience views
-- -----------------------------------------------------------------------------

-- Latest two snapshots per product, used for "change since yesterday".
create or replace view product_price_deltas as
with ranked as (
  select
    s.product_id,
    s.price,
    s.currency,
    s.snapshot_date,
    s.availability_status,
    row_number() over (partition by s.product_id order by s.snapshot_date desc) as rn
  from product_snapshots s
  where s.price is not null
)
select
  cur.product_id,
  cur.price               as current_price,
  prev.price              as previous_price,
  cur.currency,
  cur.snapshot_date       as current_date,
  prev.snapshot_date      as previous_date,
  case when prev.price is null then null else cur.price - prev.price end as price_delta,
  case
    when prev.price is null or prev.price = 0 then null
    else round(((cur.price - prev.price) / prev.price) * 100, 2)
  end as price_delta_pct,
  prev.price is null      as is_first_observation
from ranked cur
left join ranked prev
  on prev.product_id = cur.product_id and prev.rn = 2
where cur.rn = 1;

-- Aggregate price history metrics per product.
create or replace view product_price_metrics as
select
  s.product_id,
  min(s.price)                                    as historical_min,
  max(s.price)                                    as historical_max,
  count(*)                                        as observation_count,
  min(s.snapshot_date)                            as first_observed_date,
  (array_agg(s.price order by s.snapshot_date asc))[1]  as first_observed_price,
  max(s.price) filter (where s.snapshot_date >= (now() at time zone 'Asia/Jerusalem')::date - 7)  as max_7d,
  min(s.price) filter (where s.snapshot_date >= (now() at time zone 'Asia/Jerusalem')::date - 7)  as min_7d,
  max(s.price) filter (where s.snapshot_date >= (now() at time zone 'Asia/Jerusalem')::date - 30) as max_30d,
  min(s.price) filter (where s.snapshot_date >= (now() at time zone 'Asia/Jerusalem')::date - 30) as min_30d
from product_snapshots s
where s.price is not null
group by s.product_id;

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------

create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger providers_updated_at before update on providers
  for each row execute function set_updated_at();
create trigger products_updated_at before update on products
  for each row execute function set_updated_at();
create trigger events_updated_at before update on events
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- Row level security
--
-- All writes happen server-side with the service role key, which bypasses RLS.
-- RLS is enabled with no permissive policies so that an accidentally leaked
-- anon key cannot read or write competitive intelligence data.
-- -----------------------------------------------------------------------------

alter table providers                    enable row level security;
alter table scrape_runs                  enable row level security;
alter table scrape_run_provider_results  enable row level security;
alter table discovered_urls              enable row level security;
alter table raw_scrapes                  enable row level security;
alter table sports                       enable row level security;
alter table competitions                 enable row level security;
alter table cities                       enable row level security;
alter table venues                       enable row level security;
alter table teams                        enable row level security;
alter table team_aliases                 enable row level security;
alter table events                       enable row level security;
alter table products                     enable row level security;
alter table ticket_options               enable row level security;
alter table hotel_options                enable row level security;
alter table flight_options               enable row level security;
alter table package_extras               enable row level security;
alter table product_snapshots            enable row level security;
alter table product_changes              enable row level security;
alter table product_comparisons          enable row level security;
alter table app_settings                 enable row level security;
