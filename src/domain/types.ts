/**
 * Core domain types.
 *
 * These mirror the Postgres enums in supabase/migrations/0001_init.sql. Keep the
 * two in sync — the union members are written to the database verbatim.
 */

export const PRODUCT_TYPES = [
  "FULL_PACKAGE",
  "TICKET_ONLY",
  "HOTEL_PLUS_TICKET",
  "FLIGHT_PLUS_TICKET",
  "HOSPITALITY",
  "OTHER",
] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

/** Product types that bundle travel. Never price-compared against TICKET_ONLY. */
export const TRAVEL_PRODUCT_TYPES: readonly ProductType[] = [
  "FULL_PACKAGE",
  "HOTEL_PLUS_TICKET",
  "FLIGHT_PLUS_TICKET",
  "HOSPITALITY",
];

export const AVAILABILITY_STATUSES = [
  "AVAILABLE",
  "SOLD_OUT",
  "LIMITED",
  "ON_REQUEST",
  "WAITLIST",
  "UNKNOWN",
] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

export const PRODUCT_STATUSES = ["ACTIVE", "POSSIBLY_REMOVED", "REMOVED"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MEAL_PLANS = [
  "ROOM_ONLY",
  "BREAKFAST",
  "HALF_BOARD",
  "FULL_BOARD",
  "ALL_INCLUSIVE",
  "OTHER",
  "UNKNOWN",
] as const;
export type MealPlan = (typeof MEAL_PLANS)[number];

export const TICKET_AREAS = [
  "BEHIND_GOAL",
  "LONG_SIDE",
  "SHORT_SIDE",
  "CORNER",
  "CENTRAL",
  "VIP",
  "HOSPITALITY",
  "NEUTRAL",
  "UNKNOWN",
] as const;
export type TicketArea = (typeof TICKET_AREAS)[number];

export const TICKET_TIERS = ["LOWER", "MIDDLE", "UPPER", "PREMIUM", "UNKNOWN"] as const;
export type TicketTier = (typeof TICKET_TIERS)[number];

export const PRICE_BASES = [
  "PER_PERSON",
  "PER_COUPLE",
  "PER_ROOM",
  "PER_TICKET",
  "TOTAL",
  "UNKNOWN",
] as const;
export type PriceBasis = (typeof PRICE_BASES)[number];

export const FIELD_CONFIDENCES = ["HIGH", "MEDIUM", "LOW"] as const;
export type FieldConfidence = (typeof FIELD_CONFIDENCES)[number];

export const CHANGE_TYPES = [
  "NEW_PRODUCT",
  "PRICE_UP",
  "PRICE_DOWN",
  "PRICE_UNCHANGED",
  "TICKET_CATEGORY_CHANGED",
  "HOTEL_CHANGED",
  "FLIGHT_CHANGED",
  "DATES_CHANGED",
  "AVAILABILITY_CHANGED",
  "SOLD_OUT",
  "RETURNED_TO_STOCK",
  "REMOVED",
] as const;
export type ChangeType = (typeof CHANGE_TYPES)[number];

export const RUN_STATUSES = ["RUNNING", "SUCCESS", "PARTIAL", "FAILED"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const PROVIDER_HEALTHS = [
  "OK",
  "DEGRADED",
  "FAILED",
  "NOT_IMPLEMENTED",
  "UNSUPPORTED",
] as const;
export type ProviderHealth = (typeof PROVIDER_HEALTHS)[number];

export const DISCOVERY_SOURCES = [
  "SEED",
  "FIRECRAWL_MAP",
  "FIRECRAWL_CRAWL",
  "CATEGORY_PAGE",
  "PAGINATION",
  "SITEMAP",
  "PLAYWRIGHT",
  "KNOWN_PRODUCT",
] as const;
export type DiscoverySource = (typeof DISCOVERY_SOURCES)[number];

export const URL_TYPES = [
  "PACKAGE",
  "PRODUCT",
  "CATEGORY",
  "LEAGUE",
  "TEAM",
  "LISTING",
  "UNKNOWN",
] as const;
export type UrlType = (typeof URL_TYPES)[number];

export const EXTRACTION_METHODS = [
  "FIRECRAWL_JSON",
  "FIRECRAWL_MARKDOWN",
  "FIRECRAWL_HTML",
  "CUSTOM_PARSER",
  "PLAYWRIGHT",
] as const;
export type ExtractionMethod = (typeof EXTRACTION_METHODS)[number];

export const PROVIDER_SLUGS = [
  "issta",
  "goalzo",
  "tiktik",
  "arena",
  "tikitaka",
  "livetickets",
  "ticketingo",
  "imtickets",
  "globalsport",
  "wallatours",
] as const;
export type ProviderName = (typeof PROVIDER_SLUGS)[number];

// -----------------------------------------------------------------------------
// Sub-structures
// -----------------------------------------------------------------------------

export interface FlightSegment {
  airline?: string;
  flightNumber?: string;
  departureAirport?: string;
  arrivalAirport?: string;
  departureDate?: string; // ISO yyyy-mm-dd
  departureTime?: string; // HH:mm
  arrivalDate?: string;
  arrivalTime?: string;
  isDirect?: boolean;
  connectionDetails?: string;
  sourceText?: string;
}

/**
 * Baggage allowances are kept as separate slots rather than one blob of text so
 * that "trolley included, checked bag +€60" survives normalization.
 */
export interface BaggageAllowance {
  included?: boolean;
  optional?: boolean;
  quantity?: number;
  weightKg?: number;
  price?: number;
  currency?: string;
  sourceText?: string;
}

export interface BaggageInfo {
  personalItem?: BaggageAllowance;
  backpack?: BaggageAllowance;
  carryOn?: BaggageAllowance;
  trolley?: BaggageAllowance;
  checked?: BaggageAllowance;
  sourceText?: string;
}

export interface TicketOption {
  name?: string;
  category?: string;
  area?: TicketArea;
  tier?: TicketTier;
  supplement?: number;
  currency?: string;
  includedByDefault: boolean;
  sourceText?: string;
}

export interface HotelOption {
  name?: string;
  stars?: number;
  rating?: number;
  address?: string;
  area?: string;
  roomType?: string;
  occupancy?: string;
  mealPlan?: MealPlan;
  mealPlanSourceText?: string;
  checkIn?: string;
  checkOut?: string;
  nights?: number;
  supplement?: number;
  currency?: string;
  includedByDefault: boolean;
  sourceText?: string;
}

export interface TransferInfo {
  kind:
    | "AIRPORT_TO_HOTEL"
    | "HOTEL_TO_AIRPORT"
    | "HOTEL_TO_STADIUM"
    | "STADIUM_TO_HOTEL"
    | "PRIVATE"
    | "SHARED"
    | "SHUTTLE"
    | "OTHER";
  included?: boolean;
  optional?: boolean;
  price?: number;
  currency?: string;
  description?: string;
  sourceText?: string;
}

export interface ExtraBenefit {
  kind: "VIP" | "BENEFIT" | "BAGGAGE" | "OTHER";
  name: string;
  included?: boolean;
  optional?: boolean;
  price?: number;
  currency?: string;
  description?: string;
  sourceText?: string;
}

export interface CancellationTerms {
  cancellationAllowed?: boolean;
  cancellationDeadline?: string;
  cancellationFee?: number;
  nonRefundable?: boolean;
  changeFee?: number;
  postponementTerms?: string;
  eventCancellationTerms?: string;
  ticketDeliveryConditions?: string;
  rawText?: string;
}

export interface EventInfo {
  sport?: string;
  competition?: string;
  league?: string;
  tournament?: string;
  eventName: string;
  homeTeam?: string;
  awayTeam?: string;
  performer?: string;
  eventDate?: string; // ISO yyyy-mm-dd
  eventTime?: string; // HH:mm
  dateConfirmed?: boolean;
  timeConfirmed?: boolean;
  venue?: string;
  city?: string;
  country?: string;
}

export interface TravelInfo {
  departureDate?: string;
  returnDate?: string;
  nights?: number;
  /** SOURCE when the site stated it, CALCULATED when we derived it from dates. */
  nightsSource?: "SOURCE" | "CALCULATED";
  days?: number;
  destination?: string;
  departureCity?: string;
}

export interface PricingInfo {
  price?: number;
  currency?: string;
  priceBasis?: PriceBasis;
  occupancy?: string;
  isFromPrice?: boolean;
  originalPrice?: number;
  salePrice?: number;
  /** A "was X" figure printed by the source itself — not our own history. */
  sourcePreviousPrice?: number;
  priceMin?: number;
  priceMax?: number;
  taxesIncluded?: boolean;
  fees?: Array<{ name: string; amount?: number; currency?: string; mandatory?: boolean }>;
}

export interface TicketInfo {
  included?: boolean;
  price?: number;
  official?: boolean;
  guaranteed?: boolean;
  /** Verbatim source wording, e.g. "Behind the Goal - Upper Tier". */
  category?: string;
  categoryNumber?: string;
  normalizedArea?: TicketArea;
  normalizedTier?: TicketTier;
  seatingArea?: string;
  stand?: string;
  block?: string;
  section?: string;
  row?: string;
  seatsTogether?: boolean;
  seatsTogetherCount?: number;
  /** Verbatim delivery wording from the page. */
  deliveryMethod?: string;
  /** MOBILE_TICKET | E_TICKET | APP_TICKET | HOTEL_DELIVERY | BOX_OFFICE | COURIER */
  normalizedDeliveryMethod?: string;
  deliveryTiming?: string;
  options?: TicketOption[];
}

export interface FlightInfo {
  included?: boolean;
  airline?: string;
  isDirect?: boolean;
  outbound?: FlightSegment;
  inbound?: FlightSegment;
  baggage?: BaggageInfo;
  sourceText?: string;
}

export interface HotelInfo {
  included?: boolean;
  name?: string;
  stars?: number;
  rating?: number;
  address?: string;
  area?: string;
  roomType?: string;
  occupancy?: string;
  mealPlan?: MealPlan;
  mealPlanSourceText?: string;
  checkIn?: string;
  checkOut?: string;
  nights?: number;
  options?: HotelOption[];
}

export interface AvailabilityInfo {
  status?: AvailabilityStatus;
  quantity?: number;
  sourceMessage?: string;
}

/**
 * A field where the source page contradicted itself (e.g. "Category 3" in the
 * title and "Category 4" in the details). We store every observed value rather
 * than picking one at random, and surface a warning in the dashboard.
 */
export interface DataConflict {
  field: string;
  values: string[];
  note?: string;
}

// -----------------------------------------------------------------------------
// The normalized product
// -----------------------------------------------------------------------------

export interface NormalizedProduct {
  provider: ProviderName;
  sourceProductId?: string;
  sourceUrl: string;
  canonicalUrl: string;
  productType: ProductType;

  title: string;
  titleHe?: string;

  event: EventInfo;
  travel: TravelInfo;
  pricing: PricingInfo;

  ticket?: TicketInfo;
  flight?: FlightInfo;
  hotel?: HotelInfo;

  transfers?: TransferInfo[];
  benefits?: ExtraBenefit[];
  availability?: AvailabilityInfo;
  cancellation?: CancellationTerms;

  /** Provider-specific fields with no home in the standard schema. Never dropped. */
  extras: Record<string, unknown>;

  fieldConfidence: Partial<Record<string, FieldConfidence>>;
  dataConflicts: DataConflict[];

  scrapedAt: string;
  rawRecordId: string;
  extractionVersion: string;
  extractionMethod: ExtractionMethod;
}

// -----------------------------------------------------------------------------
// Raw preservation
// -----------------------------------------------------------------------------

export interface RawScrapeRecord {
  id?: string;
  provider: ProviderName;
  sourceUrl: string;
  fetchedAt: string;
  httpStatus?: number;
  markdown?: string;
  html?: string;
  structuredJson?: unknown;
  firecrawlMetadata?: unknown;
  extractionMethod: ExtractionMethod;
  extractionVersion: string;
  contentHash?: string;
  error?: string;
}
