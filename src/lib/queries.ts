import "server-only";

import { cache } from "react";

import { isDatabaseConfigured } from "@/lib/env";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { createLogger } from "@/lib/logger";
import { jerusalemToday } from "@/domain/normalize/dates";
import { TRAVEL_PRODUCT_TYPES } from "@/domain/types";
import type {
  AvailabilityStatus,
  MealPlan,
  PriceBasis,
  ProductType,
  ProviderHealth,
  TicketArea,
  TicketTier,
} from "@/domain/types";

const log = createLogger("queries");

/**
 * All dashboard reads live here.
 *
 * Every function degrades to an explicit "not configured" state rather than
 * throwing, so the dashboard renders honest Hebrew empty states on a fresh
 * deployment instead of a stack trace — and never shows invented numbers.
 */

export interface Unconfigured {
  configured: false;
}

export type Result<T> = (T & { configured: true }) | Unconfigured;

function unconfigured(): Unconfigured {
  return { configured: false };
}

export const isConfigured = isDatabaseConfigured;

/* -------------------------------------------------------------------------- */
/* Shared shapes                                                               */
/* -------------------------------------------------------------------------- */

export interface DashboardProduct {
  id: string;
  title: string;
  sourceUrl: string;
  productType: ProductType;
  providerSlug: string;
  providerName: string;
  providerNameHe: string | null;
  isBenchmark: boolean;

  eventId: string | null;
  eventName: string | null;
  eventDate: string | null;
  eventTime: string | null;
  eventDateConfirmed: boolean;
  eventCountry: string | null;

  departureDate: string | null;
  returnDate: string | null;
  nights: number | null;
  nightsSource: string | null;
  destination: string | null;

  price: number | null;
  currency: string | null;
  priceBasis: PriceBasis;
  occupancy: string | null;
  isFromPrice: boolean;
  originalPrice: number | null;

  ticketIncluded: boolean | null;
  ticketOfficial: boolean | null;
  ticketCategory: string | null;
  ticketArea: TicketArea | null;
  ticketTier: TicketTier | null;
  seatsTogether: boolean | null;
  ticketDeliveryMethod: string | null;

  flightIncluded: boolean | null;
  airline: string | null;
  directFlight: boolean | null;

  hotelIncluded: boolean | null;
  hotelName: string | null;
  hotelStars: number | null;
  hotelRoomType: string | null;
  mealPlan: MealPlan;

  availabilityStatus: AvailabilityStatus;
  availabilityMessage: string | null;

  dataConflicts: Array<{ field: string; values: string[] }>;
  lastScrapedAt: string;
  status: string;

  // Derived from the price-delta view.
  previousPrice: number | null;
  priceDelta: number | null;
  priceDeltaPct: number | null;
  isNew: boolean;
}

const PRODUCT_SELECT = `
  id, title, source_url, product_type, event_id, departure_date, return_date, nights,
  nights_source, destination, current_price, currency, price_basis, occupancy,
  is_from_price, original_price, ticket_included, ticket_official, ticket_category,
  ticket_area, ticket_tier, seats_together, ticket_delivery_method, flight_included,
  airline, direct_flight, hotel_included, hotel_name, hotel_stars, hotel_room_type,
  meal_plan, availability_status, availability_message, data_conflicts, last_scraped_at,
  status,
  providers!inner(slug, display_name, display_name_he, is_benchmark),
  events(id, display_name, event_date, event_time, date_confirmed, country)
`;

type RawJoinedProduct = Record<string, unknown> & {
  providers: unknown;
  events: unknown;
};

function first<T>(value: unknown): T | null {
  if (Array.isArray(value)) return (value[0] as T) ?? null;
  return (value as T) ?? null;
}

function mapProduct(row: RawJoinedProduct): DashboardProduct {
  const provider = first<{
    slug: string;
    display_name: string;
    display_name_he: string | null;
    is_benchmark: boolean;
  }>(row.providers);
  const event = first<{
    id: string;
    display_name: string;
    event_date: string | null;
    event_time: string | null;
    date_confirmed: boolean;
    country: string | null;
  }>(row.events);

  return {
    id: row.id as string,
    title: row.title as string,
    sourceUrl: row.source_url as string,
    productType: row.product_type as ProductType,
    providerSlug: provider?.slug ?? "",
    providerName: provider?.display_name ?? "",
    providerNameHe: provider?.display_name_he ?? null,
    isBenchmark: provider?.is_benchmark ?? false,

    eventId: (row.event_id as string | null) ?? null,
    eventName: event?.display_name ?? null,
    eventDate: event?.event_date ?? null,
    eventTime: event?.event_time ?? null,
    eventDateConfirmed: event?.date_confirmed ?? false,
    eventCountry: event?.country ?? null,

    departureDate: (row.departure_date as string | null) ?? null,
    returnDate: (row.return_date as string | null) ?? null,
    nights: (row.nights as number | null) ?? null,
    nightsSource: (row.nights_source as string | null) ?? null,
    destination: (row.destination as string | null) ?? null,

    price: (row.current_price as number | null) ?? null,
    currency: (row.currency as string | null) ?? null,
    priceBasis: (row.price_basis as PriceBasis) ?? "UNKNOWN",
    occupancy: (row.occupancy as string | null) ?? null,
    isFromPrice: Boolean(row.is_from_price),
    originalPrice: (row.original_price as number | null) ?? null,

    ticketIncluded: (row.ticket_included as boolean | null) ?? null,
    ticketOfficial: (row.ticket_official as boolean | null) ?? null,
    ticketCategory: (row.ticket_category as string | null) ?? null,
    ticketArea: (row.ticket_area as TicketArea | null) ?? null,
    ticketTier: (row.ticket_tier as TicketTier | null) ?? null,
    seatsTogether: (row.seats_together as boolean | null) ?? null,
    ticketDeliveryMethod: (row.ticket_delivery_method as string | null) ?? null,

    flightIncluded: (row.flight_included as boolean | null) ?? null,
    airline: (row.airline as string | null) ?? null,
    directFlight: (row.direct_flight as boolean | null) ?? null,

    hotelIncluded: (row.hotel_included as boolean | null) ?? null,
    hotelName: (row.hotel_name as string | null) ?? null,
    hotelStars: (row.hotel_stars as number | null) ?? null,
    hotelRoomType: (row.hotel_room_type as string | null) ?? null,
    mealPlan: (row.meal_plan as MealPlan) ?? "UNKNOWN",

    availabilityStatus: (row.availability_status as AvailabilityStatus) ?? "UNKNOWN",
    availabilityMessage: (row.availability_message as string | null) ?? null,

    dataConflicts: (row.data_conflicts as DashboardProduct["dataConflicts"]) ?? [],
    lastScrapedAt: row.last_scraped_at as string,
    status: row.status as string,

    previousPrice: null,
    priceDelta: null,
    priceDeltaPct: null,
    isNew: false,
  };
}

/** Joins the price-delta view onto a set of products. */
async function attachDeltas(products: DashboardProduct[]): Promise<DashboardProduct[]> {
  if (products.length === 0) return products;
  const db = getSupabaseAdmin();
  const ids = products.map((product) => product.id);

  const { data, error } = await db
    .from("product_price_deltas")
    .select("product_id, previous_price, price_delta, price_delta_pct, is_first_observation")
    .in("product_id", ids);

  if (error) {
    log.warn("failed to load price deltas", { message: error.message });
    return products;
  }

  const byId = new Map(
    (data ?? []).map((row) => [
      row.product_id as string,
      {
        previousPrice: (row.previous_price as number | null) ?? null,
        priceDelta: (row.price_delta as number | null) ?? null,
        priceDeltaPct: (row.price_delta_pct as number | null) ?? null,
        isNew: Boolean(row.is_first_observation),
      },
    ]),
  );

  return products.map((product) => ({ ...product, ...(byId.get(product.id) ?? {}) }));
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                    */
/* -------------------------------------------------------------------------- */

export interface AttentionItem {
  tone: "down" | "up" | "new" | "warn";
  headline: string;
  detail: string;
  href?: string;
}

export interface OverviewData {
  kpis: {
    activeProducts: number;
    newToday: number;
    priceDown: number;
    priceUp: number;
    removed: number;
    isstaMoreExpensive: number;
    isstaCheapest: number;
  };
  attention: AttentionItem[];
  lastRun: {
    id: string;
    startedAt: string;
    completedAt: string | null;
    status: string;
    successfulSources: number;
    failedSources: number;
  } | null;
  /** True when today's scheduled run has not produced a successful result. */
  todayRunFailed: boolean;
  lastSuccessfulRunAt: string | null;
}

export const getOverview = cache(async (): Promise<Result<OverviewData>> => {
  if (!isConfigured()) return unconfigured();
  const db = getSupabaseAdmin();
  const today = jerusalemToday();

  const [
    activeCount,
    changeCounts,
    removedCount,
    lastRunRes,
    lastSuccessRes,
    comparisons,
  ] = await Promise.all([
    db.from("products").select("id", { count: "exact", head: true }).eq("status", "ACTIVE"),
    db.from("product_changes").select("change_type").eq("change_date", today),
    db
      .from("product_changes")
      .select("id", { count: "exact", head: true })
      .eq("change_date", today)
      .eq("change_type", "REMOVED"),
    db.from("scrape_runs").select("*").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    db
      .from("scrape_runs")
      .select("completed_at")
      .in("status", ["SUCCESS", "PARTIAL"])
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db.from("product_comparisons").select("price_delta, confidence"),
  ]);

  const changes = (changeCounts.data ?? []) as Array<{ change_type: string }>;
  const countOf = (type: string) => changes.filter((row) => row.change_type === type).length;

  const comparisonRows = (comparisons.data ?? []) as Array<{
    price_delta: number | null;
    confidence: number;
  }>;
  // Only count a price disadvantage when the underlying match is credible.
  const credible = comparisonRows.filter((row) => row.confidence >= 70);
  const isstaMoreExpensive = credible.filter((row) => (row.price_delta ?? 0) > 0).length;
  const isstaCheapest = credible.filter((row) => (row.price_delta ?? 0) < 0).length;

  const lastRun = lastRunRes.data as Record<string, unknown> | null;
  const lastSuccessfulRunAt = (lastSuccessRes.data?.completed_at as string | null) ?? null;

  const todayRunFailed = Boolean(
    lastRun &&
      String(lastRun.status) === "FAILED" &&
      String(lastRun.started_at).slice(0, 10) === today,
  );

  const attention = await buildAttentionFeed(today);

  return {
    configured: true,
    kpis: {
      activeProducts: activeCount.count ?? 0,
      newToday: countOf("NEW_PRODUCT"),
      priceDown: countOf("PRICE_DOWN"),
      priceUp: countOf("PRICE_UP"),
      removed: removedCount.count ?? 0,
      isstaMoreExpensive,
      isstaCheapest,
    },
    attention,
    lastRun: lastRun
      ? {
          id: lastRun.id as string,
          startedAt: lastRun.started_at as string,
          completedAt: (lastRun.completed_at as string | null) ?? null,
          status: lastRun.status as string,
          successfulSources: (lastRun.successful_sources as number) ?? 0,
          failedSources: (lastRun.failed_sources as number) ?? 0,
        }
      : null,
    todayRunFailed,
    lastSuccessfulRunAt,
  };
});

/**
 * The "דורש תשומת לב" feed: the handful of things an ISSTA employee needs to
 * see before anything else — big competitor moves, big ISSTA gaps, new
 * competitor packages, and scraper trouble.
 */
async function buildAttentionFeed(today: string): Promise<AttentionItem[]> {
  const db = getSupabaseAdmin();
  const items: AttentionItem[] = [];

  const { data: bigMoves } = await db
    .from("product_changes")
    .select(
      "change_type, price_delta, currency, products!inner(title, providers!inner(display_name, display_name_he), events(display_name))",
    )
    .eq("change_date", today)
    .in("change_type", ["PRICE_DOWN", "PRICE_UP"])
    .order("price_delta", { ascending: true })
    .limit(60);

  const moves = (bigMoves ?? []) as Array<Record<string, unknown>>;
  const scored = moves
    .map((row) => {
      const product = first<Record<string, unknown>>(row.products);
      const provider = first<{ display_name: string; display_name_he: string | null }>(
        product?.providers,
      );
      const event = first<{ display_name: string }>(product?.events);
      return {
        delta: (row.price_delta as number | null) ?? 0,
        currency: (row.currency as string | null) ?? null,
        providerName: provider?.display_name_he ?? provider?.display_name ?? "",
        eventName: event?.display_name ?? (product?.title as string) ?? "",
      };
    })
    .filter((entry) => Math.abs(entry.delta) >= 50)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 4);

  for (const move of scored) {
    const down = move.delta < 0;
    items.push({
      tone: down ? "down" : "up",
      headline: `${move.providerName} ${down ? "הורידה" : "העלתה"} ${formatMoney(Math.abs(move.delta), move.currency)}`,
      detail: move.eventName,
    });
  }

  // Largest credible ISSTA price gap.
  const { data: gaps } = await db
    .from("product_comparisons")
    .select("price_delta, currency, confidence, events!inner(display_name)")
    .gte("confidence", 70)
    .order("price_delta", { ascending: false })
    .limit(1);

  const gap = (gaps ?? [])[0] as Record<string, unknown> | undefined;
  if (gap && (gap.price_delta as number) > 0) {
    const event = first<{ display_name: string }>(gap.events);
    items.push({
      tone: "up",
      headline: `איסתא יקרה ב-${formatMoney(gap.price_delta as number, gap.currency as string | null)}`,
      detail: event?.display_name ?? "",
    });
  }

  // New competitor packages today.
  const { data: newProducts } = await db
    .from("product_changes")
    .select("products!inner(title, providers!inner(display_name, display_name_he), events(display_name))")
    .eq("change_date", today)
    .eq("change_type", "NEW_PRODUCT")
    .limit(3);

  for (const row of (newProducts ?? []) as Array<Record<string, unknown>>) {
    const product = first<Record<string, unknown>>(row.products);
    const provider = first<{ display_name: string; display_name_he: string | null }>(product?.providers);
    const event = first<{ display_name: string }>(product?.events);
    items.push({
      tone: "new",
      headline: `${provider?.display_name_he ?? provider?.display_name ?? ""} הוסיפה חבילה חדשה`,
      detail: event?.display_name ?? (product?.title as string) ?? "",
    });
  }

  // Scraper anomalies from the latest run.
  const { data: anomalies } = await db
    .from("scrape_run_provider_results")
    .select("anomaly_reason, products_parsed, providers!inner(display_name, display_name_he)")
    .eq("anomaly_detected", true)
    .order("started_at", { ascending: false })
    .limit(3);

  for (const row of (anomalies ?? []) as Array<Record<string, unknown>>) {
    const provider = first<{ display_name: string; display_name_he: string | null }>(row.providers);
    items.push({
      tone: "warn",
      headline: `${provider?.display_name_he ?? provider?.display_name ?? ""} — בעיה בסריקה`,
      detail: (row.anomaly_reason as string) ?? "ירידה חריגה בכמות המוצרים",
      href: "/health",
    });
  }

  return items.slice(0, 8);
}

function formatMoney(amount: number, currency: string | null): string {
  const symbol = currency === "EUR" ? "€" : currency === "USD" ? "$" : currency === "ILS" ? "₪" : "";
  return `${symbol}${Math.round(Math.abs(amount))}`;
}

/* -------------------------------------------------------------------------- */
/* Daily summary                                                               */
/* -------------------------------------------------------------------------- */

export interface DailySummary {
  date: string;
  biggestMove: {
    providerName: string;
    eventName: string;
    delta: number;
    currency: string | null;
  } | null;
  biggestIsstaGap: {
    eventName: string;
    isstaPrice: number | null;
    competitorPrice: number | null;
    delta: number;
    currency: string | null;
    confidence: number;
  } | null;
  scrapingProblems: Array<{ providerName: string; reason: string }>;
}

/**
 * The morning report, per spec section 83.
 *
 * By the time someone opens the dashboard after the 10:00 run, this is what
 * should already be waiting: the day's largest competitor move, the widest
 * credible ISSTA gap, and anything wrong with collection.
 */
export const getDailySummary = cache(async (): Promise<Result<DailySummary>> => {
  if (!isConfigured()) return unconfigured();
  const db = getSupabaseAdmin();
  const today = jerusalemToday();

  const [movesRes, gapRes, problemsRes] = await Promise.all([
    db
      .from("product_changes")
      .select(
        "price_delta, currency, products!inner(title, providers!inner(display_name, display_name_he), events(display_name))",
      )
      .eq("change_date", today)
      .in("change_type", ["PRICE_DOWN", "PRICE_UP"])
      .limit(200),
    db
      .from("product_comparisons")
      .select(
        "price_delta, currency, confidence, events!inner(display_name), benchmark:products!product_comparisons_benchmark_product_id_fkey(current_price), competitor:products!product_comparisons_competitor_product_id_fkey(current_price)",
      )
      .gte("confidence", 70)
      .order("price_delta", { ascending: false })
      .limit(1),
    db
      .from("scrape_run_provider_results")
      .select("anomaly_reason, providers!inner(display_name, display_name_he)")
      .eq("anomaly_detected", true)
      .order("started_at", { ascending: false })
      .limit(5),
  ]);

  const moves = ((movesRes.data ?? []) as Array<Record<string, unknown>>)
    .map((row) => {
      const product = first<Record<string, unknown>>(row.products);
      const provider = first<{ display_name: string; display_name_he: string | null }>(
        product?.providers,
      );
      const event = first<{ display_name: string }>(product?.events);
      return {
        providerName: provider?.display_name_he ?? provider?.display_name ?? "",
        eventName: event?.display_name ?? (product?.title as string) ?? "",
        delta: (row.price_delta as number | null) ?? 0,
        currency: (row.currency as string | null) ?? null,
      };
    })
    .filter((move) => move.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));

  const gapRow = (gapRes.data ?? [])[0] as Record<string, unknown> | undefined;
  const gapDelta = (gapRow?.price_delta as number | null) ?? null;

  return {
    configured: true,
    date: today,
    biggestMove: moves[0] ?? null,
    biggestIsstaGap:
      gapRow && gapDelta != null && gapDelta > 0
        ? {
            eventName: first<{ display_name: string }>(gapRow.events)?.display_name ?? "",
            isstaPrice: first<{ current_price: number | null }>(gapRow.benchmark)?.current_price ?? null,
            competitorPrice:
              first<{ current_price: number | null }>(gapRow.competitor)?.current_price ?? null,
            delta: gapDelta,
            currency: (gapRow.currency as string | null) ?? null,
            confidence: (gapRow.confidence as number) ?? 0,
          }
        : null,
    scrapingProblems: ((problemsRes.data ?? []) as Array<Record<string, unknown>>).map((row) => {
      const provider = first<{ display_name: string; display_name_he: string | null }>(row.providers);
      return {
        providerName: provider?.display_name_he ?? provider?.display_name ?? "",
        reason: (row.anomaly_reason as string) ?? "ירידה חריגה בכמות המוצרים",
      };
    }),
  };
});

/* -------------------------------------------------------------------------- */
/* Events                                                                      */
/* -------------------------------------------------------------------------- */

export interface EventGroup {
  eventId: string;
  eventName: string;
  eventDate: string | null;
  eventTime: string | null;
  dateConfirmed: boolean;
  country: string | null;
  providerCount: number;
  lowestPackagePrice: number | null;
  lowestPackageCurrency: string | null;
  packages: DashboardProduct[];
  tickets: DashboardProduct[];
  benchmark: {
    isstaPrice: number | null;
    cheapestPrice: number | null;
    delta: number | null;
    confidence: number | null;
    currency: string | null;
  } | null;
}

export const getEventGroups = cache(
  async (limit = 40): Promise<Result<{ groups: EventGroup[] }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("products")
      .select(PRODUCT_SELECT)
      .eq("status", "ACTIVE")
      .not("event_id", "is", null)
      .order("current_price", { ascending: true })
      .limit(2000);

    if (error) {
      log.error("failed to load event groups", { message: error.message });
      return { configured: true, groups: [] };
    }

    const products = await attachDeltas((data ?? []).map((row) => mapProduct(row as RawJoinedProduct)));

    const byEvent = new Map<string, DashboardProduct[]>();
    for (const product of products) {
      if (!product.eventId) continue;
      const bucket = byEvent.get(product.eventId) ?? [];
      bucket.push(product);
      byEvent.set(product.eventId, bucket);
    }

    const comparisonsByEvent = await loadComparisonSummaries(Array.from(byEvent.keys()));

    const groups: EventGroup[] = Array.from(byEvent.entries())
      .map(([eventId, bucket]) => {
        const packages = bucket.filter((product) =>
          TRAVEL_PRODUCT_TYPES.includes(product.productType),
        );
        const tickets = bucket.filter((product) => product.productType === "TICKET_ONLY");
        const cheapestPackage = packages
          .filter((product) => product.price != null)
          .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
        const sample = bucket[0];

        return {
          eventId,
          eventName: sample?.eventName ?? "",
          eventDate: sample?.eventDate ?? null,
          eventTime: sample?.eventTime ?? null,
          dateConfirmed: sample?.eventDateConfirmed ?? false,
          country: sample?.eventCountry ?? null,
          providerCount: new Set(bucket.map((product) => product.providerSlug)).size,
          lowestPackagePrice: cheapestPackage?.price ?? null,
          lowestPackageCurrency: cheapestPackage?.currency ?? null,
          packages: packages.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)),
          tickets: tickets.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)),
          benchmark: comparisonsByEvent.get(eventId) ?? null,
        };
      })
      .sort((a, b) => {
        if (!a.eventDate) return 1;
        if (!b.eventDate) return -1;
        return a.eventDate.localeCompare(b.eventDate);
      })
      .slice(0, limit);

    return { configured: true, groups };
  },
);

async function loadComparisonSummaries(
  eventIds: string[],
): Promise<Map<string, NonNullable<EventGroup["benchmark"]>>> {
  const summaries = new Map<string, NonNullable<EventGroup["benchmark"]>>();
  if (eventIds.length === 0) return summaries;

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("product_comparisons")
    .select(
      "event_id, price_delta, currency, confidence, benchmark:products!product_comparisons_benchmark_product_id_fkey(current_price), competitor:products!product_comparisons_competitor_product_id_fkey(current_price)",
    )
    .in("event_id", eventIds);

  if (error) {
    log.warn("failed to load comparison summaries", { message: error.message });
    return summaries;
  }

  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const eventId = row.event_id as string;
    const delta = (row.price_delta as number | null) ?? null;
    const existing = summaries.get(eventId);
    // Keep the pair the analyst cares about: the biggest gap against ISSTA.
    if (existing && (existing.delta ?? -Infinity) >= (delta ?? -Infinity)) continue;

    summaries.set(eventId, {
      isstaPrice: first<{ current_price: number | null }>(row.benchmark)?.current_price ?? null,
      cheapestPrice: first<{ current_price: number | null }>(row.competitor)?.current_price ?? null,
      delta,
      confidence: (row.confidence as number | null) ?? null,
      currency: (row.currency as string | null) ?? null,
    });
  }

  return summaries;
}

/* -------------------------------------------------------------------------- */
/* Products table                                                              */
/* -------------------------------------------------------------------------- */

export interface ProductFilters {
  providers?: string[];
  productTypes?: ProductType[];
  search?: string;
  changeFilter?: "NEW" | "DOWN" | "UP" | "FLAT" | "REMOVED";
  ticketIncluded?: boolean;
  flightIncluded?: boolean;
  hotelIncluded?: boolean;
  minPrice?: number;
  maxPrice?: number;
  nights?: number;
  limit?: number;
}

export const getProducts = cache(
  async (filters: ProductFilters = {}): Promise<Result<{ products: DashboardProduct[]; total: number }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();

    let query = db
      .from("products")
      .select(PRODUCT_SELECT, { count: "exact" })
      .order("last_scraped_at", { ascending: false })
      .limit(filters.limit ?? 300);

    query =
      filters.changeFilter === "REMOVED"
        ? query.in("status", ["REMOVED", "POSSIBLY_REMOVED"])
        : query.eq("status", "ACTIVE");

    if (filters.providers?.length) query = query.in("providers.slug", filters.providers);
    if (filters.productTypes?.length) query = query.in("product_type", filters.productTypes);
    if (filters.search) query = query.ilike("title", `%${filters.search}%`);
    if (filters.ticketIncluded != null) query = query.eq("ticket_included", filters.ticketIncluded);
    if (filters.flightIncluded != null) query = query.eq("flight_included", filters.flightIncluded);
    if (filters.hotelIncluded != null) query = query.eq("hotel_included", filters.hotelIncluded);
    if (filters.minPrice != null) query = query.gte("current_price", filters.minPrice);
    if (filters.maxPrice != null) query = query.lte("current_price", filters.maxPrice);
    if (filters.nights != null) query = query.eq("nights", filters.nights);

    const { data, error, count } = await query;
    if (error) {
      log.error("failed to load products", { message: error.message });
      return { configured: true, products: [], total: 0 };
    }

    let products = await attachDeltas((data ?? []).map((row) => mapProduct(row as RawJoinedProduct)));

    // Change filters operate on the delta view, which cannot be expressed in the
    // same query.
    if (filters.changeFilter === "NEW") products = products.filter((product) => product.isNew);
    if (filters.changeFilter === "DOWN")
      products = products.filter((product) => (product.priceDelta ?? 0) < 0);
    if (filters.changeFilter === "UP")
      products = products.filter((product) => (product.priceDelta ?? 0) > 0);
    if (filters.changeFilter === "FLAT")
      products = products.filter((product) => product.priceDelta === 0);

    return { configured: true, products, total: count ?? products.length };
  },
);

/* -------------------------------------------------------------------------- */
/* Product detail                                                              */
/* -------------------------------------------------------------------------- */

export interface ProductDetail {
  product: DashboardProduct;
  metrics: {
    historicalMin: number | null;
    historicalMax: number | null;
    firstObservedPrice: number | null;
    observationCount: number;
  } | null;
  ticketOptions: Array<{
    id: string;
    name: string | null;
    category: string | null;
    area: TicketArea | null;
    supplement: number | null;
    currency: string | null;
    includedByDefault: boolean;
    sourceText: string | null;
  }>;
  hotelOptions: Array<{
    id: string;
    name: string | null;
    stars: number | null;
    mealPlan: MealPlan;
    roomType: string | null;
    supplement: number | null;
    currency: string | null;
    includedByDefault: boolean;
  }>;
  flightSegments: Array<{
    id: string;
    direction: string;
    airline: string | null;
    flightNumber: string | null;
    departureAirport: string | null;
    arrivalAirport: string | null;
    departureDate: string | null;
    departureTime: string | null;
    arrivalTime: string | null;
    isDirect: boolean | null;
    baggage: unknown;
  }>;
  extras: Array<{
    id: string;
    kind: string;
    name: string;
    included: boolean | null;
    price: number | null;
    currency: string | null;
    description: string | null;
  }>;
  history: Array<{ date: string; price: number | null }>;
  cancellation: unknown;
}

export async function getProductDetail(productId: string): Promise<Result<ProductDetail>> {
  if (!isConfigured()) return unconfigured();
  const db = getSupabaseAdmin();

  const { data, error } = await db
    .from("products")
    .select(`${PRODUCT_SELECT}, cancellation_json`)
    .eq("id", productId)
    .maybeSingle();

  if (error || !data) return { configured: true } as unknown as Result<ProductDetail>;

  const [product] = await attachDeltas([mapProduct(data as RawJoinedProduct)]);
  if (!product) return { configured: true } as unknown as Result<ProductDetail>;

  const [metricsRes, ticketsRes, hotelsRes, flightsRes, extrasRes, historyRes] = await Promise.all([
    db.from("product_price_metrics").select("*").eq("product_id", productId).maybeSingle(),
    db.from("ticket_options").select("*").eq("product_id", productId).order("position"),
    db.from("hotel_options").select("*").eq("product_id", productId).order("position"),
    db.from("flight_options").select("*").eq("product_id", productId).order("position"),
    db.from("package_extras").select("*").eq("product_id", productId).order("position"),
    db
      .from("product_snapshots")
      .select("snapshot_date, price")
      .eq("product_id", productId)
      .order("snapshot_date", { ascending: true })
      .limit(400),
  ]);

  const metricsRow = metricsRes.data as Record<string, unknown> | null;

  return {
    configured: true,
    product,
    metrics: metricsRow
      ? {
          historicalMin: (metricsRow.historical_min as number | null) ?? null,
          historicalMax: (metricsRow.historical_max as number | null) ?? null,
          firstObservedPrice: (metricsRow.first_observed_price as number | null) ?? null,
          observationCount: (metricsRow.observation_count as number) ?? 0,
        }
      : null,
    ticketOptions: (ticketsRes.data ?? []).map((row) => ({
      id: row.id as string,
      name: (row.name as string | null) ?? null,
      category: (row.category as string | null) ?? null,
      area: (row.area as TicketArea | null) ?? null,
      supplement: (row.supplement as number | null) ?? null,
      currency: (row.currency as string | null) ?? null,
      includedByDefault: Boolean(row.included_by_default),
      sourceText: (row.source_text as string | null) ?? null,
    })),
    hotelOptions: (hotelsRes.data ?? []).map((row) => ({
      id: row.id as string,
      name: (row.name as string | null) ?? null,
      stars: (row.stars as number | null) ?? null,
      mealPlan: (row.meal_plan as MealPlan) ?? "UNKNOWN",
      roomType: (row.room_type as string | null) ?? null,
      supplement: (row.supplement as number | null) ?? null,
      currency: (row.currency as string | null) ?? null,
      includedByDefault: Boolean(row.included_by_default),
    })),
    flightSegments: (flightsRes.data ?? []).map((row) => ({
      id: row.id as string,
      direction: row.direction as string,
      airline: (row.airline as string | null) ?? null,
      flightNumber: (row.flight_number as string | null) ?? null,
      departureAirport: (row.departure_airport as string | null) ?? null,
      arrivalAirport: (row.arrival_airport as string | null) ?? null,
      departureDate: (row.departure_date as string | null) ?? null,
      departureTime: (row.departure_time as string | null) ?? null,
      arrivalTime: (row.arrival_time as string | null) ?? null,
      isDirect: (row.is_direct as boolean | null) ?? null,
      baggage: row.baggage_json ?? null,
    })),
    extras: (extrasRes.data ?? []).map((row) => ({
      id: row.id as string,
      kind: row.kind as string,
      name: row.name as string,
      included: (row.included as boolean | null) ?? null,
      price: (row.price as number | null) ?? null,
      currency: (row.currency as string | null) ?? null,
      description: (row.description as string | null) ?? null,
    })),
    history: (historyRes.data ?? []).map((row) => ({
      date: row.snapshot_date as string,
      price: (row.price as number | null) ?? null,
    })),
    cancellation: (data as Record<string, unknown>).cancellation_json ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* Today's changes                                                             */
/* -------------------------------------------------------------------------- */

export interface ChangeEntry {
  id: string;
  changeType: string;
  oldValue: string | null;
  newValue: string | null;
  priceDelta: number | null;
  priceDeltaPct: number | null;
  currency: string | null;
  notes: string | null;
  productId: string;
  productTitle: string;
  productUrl: string;
  providerName: string;
  eventName: string | null;
  currentPrice: number | null;
}

export const getTodayChanges = cache(
  async (date?: string): Promise<Result<{ date: string; changes: ChangeEntry[] }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();
    const changeDate = date ?? jerusalemToday();

    const { data, error } = await db
      .from("product_changes")
      .select(
        "id, change_type, old_value, new_value, price_delta, price_delta_pct, currency, notes, product_id, products!inner(title, source_url, current_price, providers!inner(display_name, display_name_he), events(display_name))",
      )
      .eq("change_date", changeDate)
      .order("price_delta", { ascending: true })
      .limit(500);

    if (error) {
      log.error("failed to load changes", { message: error.message });
      return { configured: true, date: changeDate, changes: [] };
    }

    const changes: ChangeEntry[] = (data ?? []).map((row) => {
      const record = row as Record<string, unknown>;
      const product = first<Record<string, unknown>>(record.products);
      const provider = first<{ display_name: string; display_name_he: string | null }>(
        product?.providers,
      );
      const event = first<{ display_name: string }>(product?.events);
      return {
        id: record.id as string,
        changeType: record.change_type as string,
        oldValue: (record.old_value as string | null) ?? null,
        newValue: (record.new_value as string | null) ?? null,
        priceDelta: (record.price_delta as number | null) ?? null,
        priceDeltaPct: (record.price_delta_pct as number | null) ?? null,
        currency: (record.currency as string | null) ?? null,
        notes: (record.notes as string | null) ?? null,
        productId: record.product_id as string,
        productTitle: (product?.title as string) ?? "",
        productUrl: (product?.source_url as string) ?? "",
        providerName: provider?.display_name_he ?? provider?.display_name ?? "",
        eventName: event?.display_name ?? null,
        currentPrice: (product?.current_price as number | null) ?? null,
      };
    });

    return { configured: true, date: changeDate, changes };
  },
);

/* -------------------------------------------------------------------------- */
/* Competitors                                                                 */
/* -------------------------------------------------------------------------- */

export interface CompetitorSummary {
  slug: string;
  name: string;
  nameHe: string | null;
  implemented: boolean;
  isBenchmark: boolean;
  activeProducts: number;
  newThisWeek: number;
  priceDropsThisWeek: number;
  cheapestCount: number;
  averagePrice: number | null;
  currency: string | null;
}

export const getCompetitors = cache(
  async (): Promise<Result<{ competitors: CompetitorSummary[] }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();

    const [providersRes, productsRes, changesRes] = await Promise.all([
      db.from("providers").select("*").order("is_benchmark", { ascending: false }),
      db
        .from("products")
        .select("provider_id, current_price, currency, event_id, product_type")
        .eq("status", "ACTIVE"),
      db
        .from("product_changes")
        .select("change_type, products!inner(provider_id)")
        .gte("change_date", isoDaysAgo(7)),
    ]);

    const products = (productsRes.data ?? []) as Array<{
      provider_id: string;
      current_price: number | null;
      currency: string | null;
      event_id: string | null;
      product_type: ProductType;
    }>;

    // Cheapest-per-event, counted only within the travel-package category so a
    // ticket-only product never "wins" against a full package.
    const cheapestByEvent = new Map<string, { providerId: string; price: number }>();
    for (const product of products) {
      if (!product.event_id || product.current_price == null) continue;
      if (!TRAVEL_PRODUCT_TYPES.includes(product.product_type)) continue;
      const current = cheapestByEvent.get(product.event_id);
      if (!current || product.current_price < current.price) {
        cheapestByEvent.set(product.event_id, {
          providerId: product.provider_id,
          price: product.current_price,
        });
      }
    }

    const weekChanges = (changesRes.data ?? []) as Array<Record<string, unknown>>;

    const competitors: CompetitorSummary[] = ((providersRes.data ?? []) as Array<Record<string, unknown>>).map(
      (provider) => {
        const providerId = provider.id as string;
        const own = products.filter((product) => product.provider_id === providerId);
        const priced = own.filter((product) => product.current_price != null);
        const averagePrice =
          priced.length > 0
            ? Math.round(
                priced.reduce((sum, product) => sum + (product.current_price ?? 0), 0) / priced.length,
              )
            : null;

        const ownChanges = weekChanges.filter((change) => {
          const product = first<{ provider_id: string }>(change.products);
          return product?.provider_id === providerId;
        });

        return {
          slug: provider.slug as string,
          name: provider.display_name as string,
          nameHe: (provider.display_name_he as string | null) ?? null,
          implemented: Boolean(provider.implemented),
          isBenchmark: Boolean(provider.is_benchmark),
          activeProducts: own.length,
          newThisWeek: ownChanges.filter((change) => change.change_type === "NEW_PRODUCT").length,
          priceDropsThisWeek: ownChanges.filter((change) => change.change_type === "PRICE_DOWN").length,
          cheapestCount: Array.from(cheapestByEvent.values()).filter(
            (entry) => entry.providerId === providerId,
          ).length,
          averagePrice,
          currency: priced[0]?.currency ?? null,
        };
      },
    );

    return { configured: true, competitors };
  },
);

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/* -------------------------------------------------------------------------- */
/* Scraper health                                                              */
/* -------------------------------------------------------------------------- */

export interface ProviderHealthRow {
  slug: string;
  name: string;
  nameHe: string | null;
  implemented: boolean;
  status: ProviderHealth | "NEVER_RUN";
  productsParsed: number;
  urlsDiscovered: number;
  urlsScraped: number;
  parseErrors: number;
  firecrawlErrors: number;
  playwrightFallbacks: number;
  durationMs: number | null;
  lastRun: string | null;
  lastSuccessfulRun: string | null;
  anomalyDetected: boolean;
  anomalyReason: string | null;
  baseline: number | null;
}

export const getScraperHealth = cache(
  async (): Promise<Result<{ providers: ProviderHealthRow[]; lastRunAt: string | null }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();

    const [providersRes, resultsRes] = await Promise.all([
      db.from("providers").select("*").order("is_benchmark", { ascending: false }),
      db
        .from("scrape_run_provider_results")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(200),
    ]);

    const results = (resultsRes.data ?? []) as Array<Record<string, unknown>>;

    const providers: ProviderHealthRow[] = ((providersRes.data ?? []) as Array<Record<string, unknown>>).map(
      (provider) => {
        const providerId = provider.id as string;
        const own = results.filter((row) => row.provider_id === providerId);
        const latest = own[0];
        const lastSuccessful = own.find((row) => row.status === "OK");
        const healthyCounts = own
          .filter((row) => row.status === "OK")
          .map((row) => row.products_parsed as number);

        return {
          slug: provider.slug as string,
          name: provider.display_name as string,
          nameHe: (provider.display_name_he as string | null) ?? null,
          implemented: Boolean(provider.implemented),
          status: latest ? (latest.status as ProviderHealth) : "NEVER_RUN",
          productsParsed: (latest?.products_parsed as number) ?? 0,
          urlsDiscovered: (latest?.urls_discovered as number) ?? 0,
          urlsScraped: (latest?.urls_scraped as number) ?? 0,
          parseErrors: (latest?.parse_errors as number) ?? 0,
          firecrawlErrors: (latest?.firecrawl_errors as number) ?? 0,
          playwrightFallbacks: (latest?.playwright_fallbacks as number) ?? 0,
          durationMs: (latest?.duration_ms as number | null) ?? null,
          lastRun: (latest?.started_at as string | null) ?? null,
          lastSuccessfulRun: (lastSuccessful?.started_at as string | null) ?? null,
          anomalyDetected: Boolean(latest?.anomaly_detected),
          anomalyReason: (latest?.anomaly_reason as string | null) ?? null,
          baseline:
            healthyCounts.length > 0
              ? Math.round(healthyCounts.reduce((a, b) => a + b, 0) / healthyCounts.length)
              : null,
        };
      },
    );

    const { data: lastRun } = await db
      .from("scrape_runs")
      .select("started_at")
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    return {
      configured: true,
      providers,
      lastRunAt: (lastRun?.started_at as string | null) ?? null,
    };
  },
);

/* -------------------------------------------------------------------------- */
/* Price history                                                               */
/* -------------------------------------------------------------------------- */

export interface HistorySeries {
  productId: string;
  label: string;
  providerName: string;
  currency: string | null;
  points: Array<{ date: string; price: number | null }>;
}

export async function getEventPriceHistory(
  eventId: string,
  days = 30,
): Promise<Result<{ series: HistorySeries[] }>> {
  if (!isConfigured()) return unconfigured();
  const db = getSupabaseAdmin();

  const { data: products, error } = await db
    .from("products")
    .select("id, title, currency, providers!inner(display_name, display_name_he)")
    .eq("event_id", eventId)
    .eq("status", "ACTIVE")
    .limit(20);

  if (error || !products?.length) return { configured: true, series: [] };

  const ids = products.map((row) => row.id as string);
  const { data: snapshots } = await db
    .from("product_snapshots")
    .select("product_id, snapshot_date, price")
    .in("product_id", ids)
    .gte("snapshot_date", isoDaysAgo(days))
    .order("snapshot_date", { ascending: true });

  const byProduct = new Map<string, Array<{ date: string; price: number | null }>>();
  for (const row of snapshots ?? []) {
    const productId = row.product_id as string;
    const bucket = byProduct.get(productId) ?? [];
    bucket.push({ date: row.snapshot_date as string, price: (row.price as number | null) ?? null });
    byProduct.set(productId, bucket);
  }

  const series: HistorySeries[] = products.map((row) => {
    const provider = first<{ display_name: string; display_name_he: string | null }>(row.providers);
    return {
      productId: row.id as string,
      label: row.title as string,
      providerName: provider?.display_name_he ?? provider?.display_name ?? "",
      currency: (row.currency as string | null) ?? null,
      points: byProduct.get(row.id as string) ?? [],
    };
  });

  return { configured: true, series };
}

/** Events that have any price history, for the היסטוריית מחירים picker. */
export const getEventsWithHistory = cache(
  async (): Promise<Result<{ events: Array<{ id: string; name: string; date: string | null; providers: number }> }>> => {
    if (!isConfigured()) return unconfigured();
    const db = getSupabaseAdmin();

    const { data, error } = await db
      .from("products")
      .select("event_id, provider_id, events!inner(id, display_name, event_date)")
      .eq("status", "ACTIVE")
      .not("event_id", "is", null)
      .limit(2000);

    if (error) return { configured: true, events: [] };

    const byEvent = new Map<string, { name: string; date: string | null; providers: Set<string> }>();
    for (const row of data ?? []) {
      const record = row as Record<string, unknown>;
      const event = first<{ id: string; display_name: string; event_date: string | null }>(record.events);
      if (!event) continue;
      const entry = byEvent.get(event.id) ?? {
        name: event.display_name,
        date: event.event_date,
        providers: new Set<string>(),
      };
      entry.providers.add(record.provider_id as string);
      byEvent.set(event.id, entry);
    }

    const events = Array.from(byEvent.entries())
      .map(([id, entry]) => ({
        id,
        name: entry.name,
        date: entry.date,
        providers: entry.providers.size,
      }))
      .sort((a, b) => b.providers - a.providers);

    return { configured: true, events };
  },
);
