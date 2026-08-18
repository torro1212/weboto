import type {
  AvailabilityStatus,
  ChangeType,
  MealPlan,
  PriceBasis,
  ProductStatus,
  ProductType,
  ProviderHealth,
  RunStatus,
  TicketArea,
  TicketTier,
} from "@/domain/types";

/**
 * Row shapes for the tables the application reads.
 *
 * These are hand-maintained rather than generated so the repository layer has
 * real types without a codegen step in CI. They must stay in sync with
 * supabase/migrations.
 */

export interface ProviderRow {
  id: string;
  slug: string;
  display_name: string;
  display_name_he: string | null;
  base_url: string;
  is_benchmark: boolean;
  is_enabled: boolean;
  implemented: boolean;
  notes: string | null;
}

export interface EventRow {
  id: string;
  event_key: string;
  display_name: string;
  display_name_en: string | null;
  event_date: string | null;
  event_time: string | null;
  date_confirmed: boolean;
  time_confirmed: boolean;
  country: string | null;
  sport_id: string | null;
  competition_id: string | null;
  home_team_id: string | null;
  away_team_id: string | null;
  venue_id: string | null;
  city_id: string | null;
}

export interface ProductRow {
  id: string;
  provider_id: string;
  source_product_id: string | null;
  source_url: string;
  canonical_url: string;
  fingerprint: string;
  product_type: ProductType;
  event_id: string | null;
  event_match_confidence: number | null;
  event_match_method: string | null;
  title: string;
  departure_date: string | null;
  return_date: string | null;
  nights: number | null;
  nights_source: string | null;
  days: number | null;
  destination: string | null;
  departure_city: string | null;
  current_price: number | null;
  currency: string | null;
  price_basis: PriceBasis;
  occupancy: string | null;
  is_from_price: boolean;
  original_price: number | null;
  sale_price: number | null;
  ticket_included: boolean | null;
  ticket_official: boolean | null;
  ticket_guaranteed: boolean | null;
  ticket_price: number | null;
  ticket_category: string | null;
  ticket_category_number: string | null;
  ticket_area: TicketArea | null;
  ticket_tier: TicketTier | null;
  ticket_stand: string | null;
  ticket_block: string | null;
  seats_together: boolean | null;
  seats_together_count: number | null;
  ticket_delivery_method: string | null;
  flight_included: boolean | null;
  airline: string | null;
  direct_flight: boolean | null;
  hotel_included: boolean | null;
  hotel_name: string | null;
  hotel_stars: number | null;
  hotel_room_type: string | null;
  meal_plan: MealPlan;
  availability_status: AvailabilityStatus;
  availability_quantity: number | null;
  availability_message: string | null;
  extras_json: Record<string, unknown>;
  field_confidence_json: Record<string, string>;
  data_conflicts: Array<{ field: string; values: string[]; note?: string }>;
  transfers_json: unknown;
  cancellation_json: unknown;
  first_seen_at: string;
  last_seen_at: string;
  last_scraped_at: string;
  removed_at: string | null;
  missing_runs: number;
  status: ProductStatus;
}

/** products joined with providers and events, as the dashboard reads it. */
export interface ProductWithContext extends ProductRow {
  provider: Pick<ProviderRow, "slug" | "display_name" | "display_name_he" | "is_benchmark"> | null;
  event: Pick<
    EventRow,
    "id" | "event_key" | "display_name" | "event_date" | "event_time" | "date_confirmed" | "country"
  > | null;
}

export interface SnapshotRow {
  id: string;
  product_id: string;
  scraped_at: string;
  snapshot_date: string;
  price: number | null;
  currency: string | null;
  availability_status: AvailabilityStatus;
  ticket_category: string | null;
  hotel_name: string | null;
  flight_airline: string | null;
  departure_date: string | null;
  return_date: string | null;
  nights: number | null;
}

export interface ChangeRow {
  id: string;
  product_id: string;
  detected_at: string;
  change_date: string;
  change_type: ChangeType;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  price_delta: number | null;
  price_delta_pct: number | null;
  currency: string | null;
  notes: string | null;
}

export interface ChangeWithProduct extends ChangeRow {
  product: (Pick<ProductRow, "id" | "title" | "source_url" | "product_type" | "current_price" | "currency"> & {
    provider: Pick<ProviderRow, "slug" | "display_name" | "display_name_he"> | null;
    event: Pick<EventRow, "id" | "display_name" | "event_date"> | null;
  }) | null;
}

export interface ScrapeRunRow {
  id: string;
  started_at: string;
  completed_at: string | null;
  status: RunStatus;
  trigger: string;
  total_sources: number;
  successful_sources: number;
  failed_sources: number;
  products_discovered: number;
  products_normalized: number;
  errors_json: unknown[];
}

export interface ProviderResultRow {
  id: string;
  run_id: string;
  provider_id: string;
  status: ProviderHealth;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  urls_discovered: number;
  urls_scraped: number;
  products_parsed: number;
  parse_errors: number;
  firecrawl_errors: number;
  playwright_fallbacks: number;
  credits_used: number;
  requests_made: number;
  pages_processed: number;
  anomaly_detected: boolean;
  anomaly_reason: string | null;
}

export interface ProviderResultWithProvider extends ProviderResultRow {
  provider: Pick<ProviderRow, "slug" | "display_name" | "display_name_he" | "implemented"> | null;
}

export interface PriceDeltaRow {
  product_id: string;
  current_price: number | null;
  previous_price: number | null;
  currency: string | null;
  price_delta: number | null;
  price_delta_pct: number | null;
  is_first_observation: boolean;
}

export interface PriceMetricsRow {
  product_id: string;
  historical_min: number | null;
  historical_max: number | null;
  observation_count: number;
  first_observed_date: string | null;
  first_observed_price: number | null;
  min_7d: number | null;
  max_7d: number | null;
  min_30d: number | null;
  max_30d: number | null;
}

export interface TicketOptionRow {
  id: string;
  product_id: string;
  name: string | null;
  category: string | null;
  area: TicketArea | null;
  tier: TicketTier | null;
  supplement: number | null;
  currency: string | null;
  included_by_default: boolean;
  source_text: string | null;
  position: number;
}

export interface HotelOptionRow {
  id: string;
  product_id: string;
  name: string | null;
  stars: number | null;
  room_type: string | null;
  meal_plan: MealPlan;
  supplement: number | null;
  currency: string | null;
  included_by_default: boolean;
  source_text: string | null;
  position: number;
}

export interface FlightOptionRow {
  id: string;
  product_id: string;
  direction: string;
  airline: string | null;
  flight_number: string | null;
  departure_airport: string | null;
  arrival_airport: string | null;
  departure_date: string | null;
  departure_time: string | null;
  arrival_date: string | null;
  arrival_time: string | null;
  is_direct: boolean | null;
  connection_details: string | null;
  baggage_json: unknown;
  position: number;
}

export interface PackageExtraRow {
  id: string;
  product_id: string;
  kind: string;
  name: string;
  included: boolean | null;
  optional: boolean | null;
  price: number | null;
  currency: string | null;
  description: string | null;
  source_text: string | null;
}

export interface ComparisonRow {
  id: string;
  event_id: string;
  benchmark_product_id: string;
  competitor_product_id: string;
  confidence: number;
  confidence_breakdown: Record<string, number>;
  price_delta: number | null;
  price_delta_pct: number | null;
  currency: string | null;
  computed_at: string;
}
