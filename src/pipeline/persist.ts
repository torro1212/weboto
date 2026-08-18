import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { NormalizedProduct, ProviderName } from "@/domain/types";
import { jerusalemToday } from "@/domain/normalize/dates";
import {
  buildDictionary,
  resolveEvent,
  type CanonicalDictionary,
  type ResolvedEvent,
} from "@/domain/events/matching";
import { createLogger, errorToPlain } from "@/lib/logger";
import { serverEnv } from "@/lib/env";
import { chunk } from "@/lib/async";
import type { ProductRow, ProviderRow } from "@/lib/supabase/rows";
import type { RawScrapeResult } from "@/scrapers/types";
import { detectChanges, detectNewProduct, type DetectedChange, type ProductState } from "./changes";

const log = createLogger("persist");

/* -------------------------------------------------------------------------- */
/* Providers                                                                   */
/* -------------------------------------------------------------------------- */

export async function loadProviders(db: SupabaseClient): Promise<Map<ProviderName, ProviderRow>> {
  const { data, error } = await db.from("providers").select("*");
  if (error) throw new Error(`Failed to load providers: ${error.message}`);
  const map = new Map<ProviderName, ProviderRow>();
  for (const row of (data ?? []) as ProviderRow[]) {
    map.set(row.slug as ProviderName, row);
  }
  return map;
}

/** Reflects adapter reality back into the database for the health screen. */
export async function syncProviderImplementedFlag(
  db: SupabaseClient,
  providerId: string,
  implemented: boolean,
): Promise<void> {
  await db.from("providers").update({ implemented }).eq("id", providerId);
}

/* -------------------------------------------------------------------------- */
/* Canonical dictionary                                                        */
/* -------------------------------------------------------------------------- */

export async function loadDictionary(db: SupabaseClient): Promise<CanonicalDictionary> {
  const [teams, aliases, competitions] = await Promise.all([
    db.from("teams").select("id, slug, canonical_key, name_en, name_he"),
    db.from("team_aliases").select("team_id, alias_normalized"),
    db.from("competitions").select("id, slug, name_en, name_he"),
  ]);

  if (teams.error) throw new Error(`Failed to load teams: ${teams.error.message}`);

  return buildDictionary(
    (teams.data ?? []).map((row) => ({
      id: row.id as string,
      slug: row.slug as string,
      canonicalKey: row.canonical_key as string,
      nameEn: row.name_en as string,
      ...(row.name_he ? { nameHe: row.name_he as string } : {}),
    })),
    (aliases.data ?? []).map((row) => ({
      teamId: row.team_id as string,
      aliasNormalized: row.alias_normalized as string,
    })),
    (competitions.data ?? []).map((row) => ({
      id: row.id as string,
      slug: row.slug as string,
      nameEn: row.name_en as string,
      ...(row.name_he ? { nameHe: row.name_he as string } : {}),
    })),
  );
}

/* -------------------------------------------------------------------------- */
/* Raw scrapes                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Raw content is written before any normalization, so a parser bug can always
 * be replayed against exactly what the site returned.
 */
export async function persistRawScrapes(
  db: SupabaseClient,
  runId: string,
  providerId: string,
  results: RawScrapeResult[],
): Promise<Map<string, string>> {
  const byUrl = new Map<string, string>();
  if (results.length === 0) return byUrl;

  const storeHtml = serverEnv.rawHtmlRetentionEnabled;

  for (const batch of chunk(results, 50)) {
    const payload = batch.map((result) => ({
      run_id: runId,
      provider_id: providerId,
      source_url: result.canonicalUrl,
      fetched_at: result.fetchedAt,
      http_status: result.httpStatus ?? null,
      extraction_method: result.extractionMethod,
      extraction_version: result.extractionVersion,
      markdown: result.markdown ?? null,
      html: storeHtml ? (result.html ?? null) : null,
      structured_json: result.structuredJson ?? null,
      firecrawl_metadata: result.firecrawlMetadata ?? null,
      content_hash: result.contentHash ?? null,
      error: result.error ?? null,
    }));

    const { data, error } = await db.from("raw_scrapes").insert(payload).select("id, source_url");
    if (error) {
      log.error("failed to persist raw scrapes", { count: batch.length, message: error.message });
      continue;
    }
    for (const row of data ?? []) {
      byUrl.set(row.source_url as string, row.id as string);
    }
  }

  return byUrl;
}

/* -------------------------------------------------------------------------- */
/* Events                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Resolves a product's event to a canonical row, creating it when new.
 * Events are keyed by event_key so two providers describing the same fixture
 * converge onto one row.
 */
export async function upsertEvent(
  db: SupabaseClient,
  resolved: ResolvedEvent,
  cache: Map<string, string>,
): Promise<string | undefined> {
  const cached = cache.get(resolved.eventKey);
  if (cached) return cached;

  const existing = await db
    .from("events")
    .select("id")
    .eq("event_key", resolved.eventKey)
    .maybeSingle();

  if (existing.data?.id) {
    const id = existing.data.id as string;
    cache.set(resolved.eventKey, id);
    return id;
  }

  const { data, error } = await db
    .from("events")
    .insert({
      event_key: resolved.eventKey,
      display_name: resolved.displayName,
      display_name_en: resolved.displayNameEn ?? null,
      home_team_id: resolved.homeTeamId ?? null,
      away_team_id: resolved.awayTeamId ?? null,
      competition_id: resolved.competitionId ?? null,
      performer: resolved.performer ?? null,
      event_date: resolved.eventDate ?? null,
      event_time: resolved.eventTime ?? null,
      country: resolved.country ?? null,
    })
    .select("id")
    .single();

  if (error) {
    // A concurrent insert of the same event is expected under parallel
    // providers; re-read rather than failing the product.
    const retry = await db.from("events").select("id").eq("event_key", resolved.eventKey).maybeSingle();
    if (retry.data?.id) {
      cache.set(resolved.eventKey, retry.data.id as string);
      return retry.data.id as string;
    }
    log.warn("failed to upsert event", { eventKey: resolved.eventKey, message: error.message });
    return undefined;
  }

  const id = data.id as string;
  cache.set(resolved.eventKey, id);
  return id;
}

/* -------------------------------------------------------------------------- */
/* Products                                                                    */
/* -------------------------------------------------------------------------- */

export interface PersistProductsResult {
  inserted: number;
  updated: number;
  productIds: string[];
  changes: number;
}

/**
 * Upserts one provider's products, appends today's snapshot for each, and
 * records what changed since the previous observation.
 */
export async function persistProducts(
  db: SupabaseClient,
  options: {
    runId: string;
    providerId: string;
    provider: ProviderName;
    products: Array<NormalizedProduct & { fingerprint: string }>;
    rawIdsByUrl: Map<string, string>;
    dictionary: CanonicalDictionary;
    eventCache: Map<string, string>;
  },
): Promise<PersistProductsResult> {
  const { runId, providerId, products, rawIdsByUrl, dictionary, eventCache } = options;
  const result: PersistProductsResult = { inserted: 0, updated: 0, productIds: [], changes: 0 };
  if (products.length === 0) return result;

  const fingerprints = products.map((product) => product.fingerprint);
  const existingRows = new Map<string, ProductRow>();

  for (const batch of chunk(fingerprints, 200)) {
    const { data, error } = await db
      .from("products")
      .select("*")
      .eq("provider_id", providerId)
      .in("fingerprint", batch);
    if (error) throw new Error(`Failed to read existing products: ${error.message}`);
    for (const row of (data ?? []) as ProductRow[]) existingRows.set(row.fingerprint, row);
  }

  const now = new Date().toISOString();
  const snapshotDate = jerusalemToday();

  for (const product of products) {
    try {
      const resolved = resolveEvent(product.event, dictionary);
      const eventId = await upsertEvent(db, resolved, eventCache);
      const rawRecordId = rawIdsByUrl.get(product.canonicalUrl) ?? null;
      const existing = existingRows.get(product.fingerprint);

      const row = buildProductRow(product, {
        providerId,
        eventId: eventId ?? null,
        resolved,
        rawRecordId,
        now,
      });

      let productId: string;

      if (existing) {
        const { error } = await db
          .from("products")
          .update({
            ...row,
            // first_seen_at belongs to the original observation.
            first_seen_at: existing.first_seen_at,
            missing_runs: 0,
            status: "ACTIVE",
            removed_at: null,
          })
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
        productId = existing.id;
        result.updated += 1;
      } else {
        const { data, error } = await db
          .from("products")
          .insert({ ...row, first_seen_at: now })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        productId = data.id as string;
        result.inserted += 1;
      }

      result.productIds.push(productId);

      await replaceOptions(db, productId, product);

      const currentState = toProductState(row);
      const previousState = existing ? rowToProductState(existing) : undefined;

      await writeSnapshot(db, {
        productId,
        runId,
        snapshotDate,
        state: currentState,
        rawRecordId,
        product,
      });

      const changes = previousState
        ? detectChanges(previousState, currentState)
        : detectNewProduct(currentState);
      await writeChanges(db, productId, runId, changes);
      result.changes += changes.length;
    } catch (error) {
      log.warn("failed to persist product", {
        url: product.canonicalUrl,
        ...errorToPlain(error),
      });
    }
  }

  return result;
}

type ProductInsert = Record<string, unknown>;

function buildProductRow(
  product: NormalizedProduct & { fingerprint: string },
  context: {
    providerId: string;
    eventId: string | null;
    resolved: ResolvedEvent;
    rawRecordId: string | null;
    now: string;
  },
): ProductInsert {
  return {
    provider_id: context.providerId,
    source_product_id: product.sourceProductId ?? null,
    source_url: product.sourceUrl,
    canonical_url: product.canonicalUrl,
    fingerprint: product.fingerprint,
    product_type: product.productType,

    event_id: context.eventId,
    event_match_confidence: context.resolved.confidence,
    event_match_method: context.resolved.method,

    title: product.title,

    departure_date: product.travel.departureDate ?? null,
    return_date: product.travel.returnDate ?? null,
    nights: product.travel.nights ?? null,
    nights_source: product.travel.nightsSource ?? null,
    days: product.travel.days ?? null,
    destination: product.travel.destination ?? null,
    departure_city: product.travel.departureCity ?? null,

    current_price: product.pricing.price ?? null,
    currency: product.pricing.currency ?? null,
    price_basis: product.pricing.priceBasis ?? "UNKNOWN",
    occupancy: product.pricing.occupancy ?? null,
    is_from_price: product.pricing.isFromPrice ?? false,
    original_price: product.pricing.originalPrice ?? null,
    sale_price: product.pricing.salePrice ?? null,
    source_previous_price: product.pricing.sourcePreviousPrice ?? null,
    price_min: product.pricing.priceMin ?? null,
    price_max: product.pricing.priceMax ?? null,
    taxes_included: product.pricing.taxesIncluded ?? null,
    fees_json: product.pricing.fees ?? null,

    ticket_included: product.ticket?.included ?? null,
    ticket_official: product.ticket?.official ?? null,
    ticket_guaranteed: product.ticket?.guaranteed ?? null,
    ticket_price: product.ticket?.price ?? null,
    ticket_category: product.ticket?.category ?? null,
    ticket_category_number: product.ticket?.categoryNumber ?? null,
    ticket_area: product.ticket?.normalizedArea ?? null,
    ticket_tier: product.ticket?.normalizedTier ?? null,
    ticket_stand: product.ticket?.stand ?? null,
    ticket_block: product.ticket?.block ?? null,
    ticket_section: product.ticket?.section ?? null,
    ticket_row: product.ticket?.row ?? null,
    seats_together: product.ticket?.seatsTogether ?? null,
    seats_together_count: product.ticket?.seatsTogetherCount ?? null,
    ticket_delivery_method: product.ticket?.deliveryMethod ?? null,
    ticket_delivery_timing: product.ticket?.deliveryTiming ?? null,

    flight_included: product.flight?.included ?? null,
    airline: product.flight?.airline ?? null,
    direct_flight: product.flight?.isDirect ?? null,

    hotel_included: product.hotel?.included ?? null,
    hotel_name: product.hotel?.name ?? null,
    hotel_stars: product.hotel?.stars ?? null,
    hotel_rating: product.hotel?.rating ?? null,
    hotel_room_type: product.hotel?.roomType ?? null,
    meal_plan: product.hotel?.mealPlan ?? "UNKNOWN",
    meal_plan_source_text: product.hotel?.mealPlanSourceText ?? null,

    availability_status: product.availability?.status ?? "UNKNOWN",
    availability_quantity: product.availability?.quantity ?? null,
    availability_message: product.availability?.sourceMessage ?? null,

    cancellation_json: product.cancellation ?? null,
    transfers_json: product.transfers ?? null,
    extras_json: product.extras ?? {},
    field_confidence_json: product.fieldConfidence ?? {},
    data_conflicts: product.dataConflicts ?? [],

    raw_record_id: context.rawRecordId,
    extraction_version: product.extractionVersion,

    last_seen_at: context.now,
    last_scraped_at: context.now,
  };
}

function toProductState(row: ProductInsert): ProductState {
  return {
    price: (row.current_price as number | null) ?? null,
    currency: (row.currency as string | null) ?? null,
    availabilityStatus: (row.availability_status as ProductState["availabilityStatus"]) ?? "UNKNOWN",
    ticketCategory: (row.ticket_category as string | null) ?? null,
    hotelName: (row.hotel_name as string | null) ?? null,
    flightAirline: (row.airline as string | null) ?? null,
    departureDate: (row.departure_date as string | null) ?? null,
    returnDate: (row.return_date as string | null) ?? null,
    nights: (row.nights as number | null) ?? null,
  };
}

function rowToProductState(row: ProductRow): ProductState {
  return {
    price: row.current_price,
    currency: row.currency,
    availabilityStatus: row.availability_status,
    ticketCategory: row.ticket_category,
    hotelName: row.hotel_name,
    flightAirline: row.airline,
    departureDate: row.departure_date,
    returnDate: row.return_date,
    nights: row.nights,
  };
}

/**
 * Option rows are replaced wholesale each run: they describe the current offer,
 * and their history lives in the snapshot's normalized_json.
 */
async function replaceOptions(
  db: SupabaseClient,
  productId: string,
  product: NormalizedProduct,
): Promise<void> {
  await Promise.all([
    db.from("ticket_options").delete().eq("product_id", productId),
    db.from("hotel_options").delete().eq("product_id", productId),
    db.from("flight_options").delete().eq("product_id", productId),
    db.from("package_extras").delete().eq("product_id", productId),
  ]);

  const ticketRows = (product.ticket?.options ?? []).map((option, index) => ({
    product_id: productId,
    name: option.name ?? null,
    category: option.category ?? null,
    area: option.area ?? null,
    tier: option.tier ?? null,
    supplement: option.supplement ?? null,
    currency: option.currency ?? null,
    included_by_default: option.includedByDefault,
    source_text: option.sourceText ?? null,
    position: index,
  }));
  if (ticketRows.length) await db.from("ticket_options").insert(ticketRows);

  const hotelRows = (product.hotel?.options ?? []).map((option, index) => ({
    product_id: productId,
    name: option.name ?? null,
    stars: option.stars ?? null,
    rating: option.rating ?? null,
    address: option.address ?? null,
    area: option.area ?? null,
    room_type: option.roomType ?? null,
    occupancy: option.occupancy ?? null,
    meal_plan: option.mealPlan ?? "UNKNOWN",
    meal_plan_source_text: option.mealPlanSourceText ?? null,
    supplement: option.supplement ?? null,
    currency: option.currency ?? null,
    included_by_default: option.includedByDefault,
    source_text: option.sourceText ?? null,
    position: index,
  }));
  if (hotelRows.length) await db.from("hotel_options").insert(hotelRows);

  const flightRows = [
    ...(product.flight?.outbound ? [{ segment: product.flight.outbound, direction: "OUTBOUND" }] : []),
    ...(product.flight?.inbound ? [{ segment: product.flight.inbound, direction: "INBOUND" }] : []),
  ].map((entry, index) => ({
    product_id: productId,
    direction: entry.direction,
    airline: entry.segment.airline ?? product.flight?.airline ?? null,
    flight_number: entry.segment.flightNumber ?? null,
    departure_airport: entry.segment.departureAirport ?? null,
    arrival_airport: entry.segment.arrivalAirport ?? null,
    departure_date: entry.segment.departureDate ?? null,
    departure_time: entry.segment.departureTime ?? null,
    arrival_date: entry.segment.arrivalDate ?? null,
    arrival_time: entry.segment.arrivalTime ?? null,
    is_direct: entry.segment.isDirect ?? product.flight?.isDirect ?? null,
    connection_details: entry.segment.connectionDetails ?? null,
    baggage_json: product.flight?.baggage ?? null,
    source_text: entry.segment.sourceText ?? null,
    position: index,
  }));
  if (flightRows.length) await db.from("flight_options").insert(flightRows);

  const extraRows = [
    ...(product.transfers ?? []).map((transfer, index) => ({
      product_id: productId,
      kind: "TRANSFER",
      name: transfer.kind,
      included: transfer.included ?? null,
      optional: transfer.optional ?? null,
      price: transfer.price ?? null,
      currency: transfer.currency ?? null,
      description: transfer.description ?? null,
      source_text: transfer.sourceText ?? null,
      position: index,
    })),
    ...(product.benefits ?? []).map((benefit, index) => ({
      product_id: productId,
      kind: benefit.kind,
      name: benefit.name,
      included: benefit.included ?? null,
      optional: benefit.optional ?? null,
      price: benefit.price ?? null,
      currency: benefit.currency ?? null,
      description: benefit.description ?? null,
      source_text: benefit.sourceText ?? null,
      position: index,
    })),
  ];
  if (extraRows.length) await db.from("package_extras").insert(extraRows);
}

/* -------------------------------------------------------------------------- */
/* Snapshots                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * One snapshot per product per Jerusalem day. Re-running on the same day
 * refreshes that day's row; it never overwrites an earlier day.
 */
async function writeSnapshot(
  db: SupabaseClient,
  input: {
    productId: string;
    runId: string;
    snapshotDate: string;
    state: ProductState;
    rawRecordId: string | null;
    product: NormalizedProduct;
  },
): Promise<void> {
  const { error } = await db.from("product_snapshots").upsert(
    {
      product_id: input.productId,
      run_id: input.runId,
      scraped_at: new Date().toISOString(),
      snapshot_date: input.snapshotDate,
      price: input.state.price,
      currency: input.state.currency,
      availability_status: input.state.availabilityStatus,
      ticket_category: input.state.ticketCategory,
      ticket_area: input.product.ticket?.normalizedArea ?? null,
      hotel_name: input.state.hotelName,
      flight_airline: input.state.flightAirline,
      departure_date: input.state.departureDate,
      return_date: input.state.returnDate,
      nights: input.state.nights,
      normalized_json: input.product,
      raw_record_id: input.rawRecordId,
    },
    { onConflict: "product_id,snapshot_date" },
  );

  if (error) log.warn("failed to write snapshot", { productId: input.productId, message: error.message });
}

async function writeChanges(
  db: SupabaseClient,
  productId: string,
  runId: string,
  changes: DetectedChange[],
): Promise<void> {
  // PRICE_UNCHANGED is derivable from the snapshots and would dominate the
  // changes table, so it is not persisted.
  const meaningful = changes.filter((change) => change.changeType !== "PRICE_UNCHANGED");
  if (meaningful.length === 0) return;

  const { error } = await db.from("product_changes").insert(
    meaningful.map((change) => ({
      product_id: productId,
      run_id: runId,
      change_type: change.changeType,
      field: change.field ?? null,
      old_value: change.oldValue ?? null,
      new_value: change.newValue ?? null,
      price_delta: change.priceDelta ?? null,
      price_delta_pct: change.priceDeltaPct ?? null,
      currency: change.currency ?? null,
      notes: change.notes ?? null,
    })),
  );

  if (error) log.warn("failed to write changes", { productId, message: error.message });
}

/* -------------------------------------------------------------------------- */
/* Discovered URLs                                                             */
/* -------------------------------------------------------------------------- */

export async function persistDiscoveredUrls(
  db: SupabaseClient,
  providerId: string,
  urls: Array<{
    url: string;
    canonicalUrl: string;
    urlType: string;
    discoverySource: string;
    possibleProductId?: string;
  }>,
): Promise<void> {
  if (urls.length === 0) return;
  const now = new Date().toISOString();

  for (const batch of chunk(urls, 200)) {
    const { error } = await db.from("discovered_urls").upsert(
      batch.map((entry) => ({
        provider_id: providerId,
        url: entry.url,
        canonical_url: entry.canonicalUrl,
        url_type: entry.urlType,
        discovery_source: entry.discoverySource,
        possible_product_id: entry.possibleProductId ?? null,
        last_discovered_at: now,
        is_active: true,
      })),
      { onConflict: "provider_id,canonical_url" },
    );
    if (error) log.warn("failed to persist discovered urls", { message: error.message });
  }
}

export async function loadKnownProductUrls(
  db: SupabaseClient,
  providerId: string,
): Promise<string[]> {
  const { data, error } = await db
    .from("discovered_urls")
    .select("canonical_url")
    .eq("provider_id", providerId)
    .eq("is_active", true)
    .in("url_type", ["PACKAGE", "PRODUCT"])
    .limit(5000);

  if (error) {
    log.warn("failed to load known product urls", { message: error.message });
    return [];
  }
  return (data ?? []).map((row) => row.canonical_url as string);
}
