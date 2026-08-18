import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { benchmarkAgainstCompetitors, compareProducts, type ComparableProduct } from "@/domain/compare/comparison";
import { createLogger } from "@/lib/logger";
import type { ProductRow } from "@/lib/supabase/rows";
import { BENCHMARK_PROVIDER } from "@/scrapers/registry";
import { chunk } from "@/lib/async";

const log = createLogger("comparisons");

/**
 * Recomputes ISSTA-vs-competitor comparisons after every run.
 *
 * Only active products with an event and a price take part. Cross-category
 * pairs (ticket-only vs travel package) are rejected inside compareProducts and
 * never reach the table.
 */
export async function computeComparisons(db: SupabaseClient, runId: string): Promise<number> {
  const { data, error } = await db
    .from("products")
    .select(
      "id, provider_id, product_type, event_id, departure_date, return_date, nights, current_price, currency, price_basis, ticket_category, ticket_area, ticket_tier, flight_included, hotel_included, hotel_stars, meal_plan, providers!inner(slug)",
    )
    .eq("status", "ACTIVE")
    .not("event_id", "is", null)
    .not("current_price", "is", null);

  if (error) {
    log.error("failed to load products for comparison", { message: error.message });
    return 0;
  }

  const products: ComparableProduct[] = (data ?? []).map((row) => {
    const joined = row as unknown as ProductRow & { providers: { slug: string } | { slug: string }[] };
    const provider = Array.isArray(joined.providers) ? joined.providers[0] : joined.providers;
    return {
      id: joined.id,
      providerSlug: provider?.slug ?? "",
      productType: joined.product_type,
      eventId: joined.event_id,
      departureDate: joined.departure_date,
      returnDate: joined.return_date,
      nights: joined.nights,
      price: joined.current_price,
      currency: joined.currency,
      priceBasis: joined.price_basis,
      ticketCategory: joined.ticket_category,
      ticketArea: joined.ticket_area,
      ticketTier: joined.ticket_tier,
      flightIncluded: joined.flight_included,
      hotelIncluded: joined.hotel_included,
      hotelStars: joined.hotel_stars,
      mealPlan: joined.meal_plan,
    };
  });

  const byEvent = new Map<string, ComparableProduct[]>();
  for (const product of products) {
    if (!product.eventId) continue;
    const bucket = byEvent.get(product.eventId) ?? [];
    bucket.push(product);
    byEvent.set(product.eventId, bucket);
  }

  const rows: Array<Record<string, unknown>> = [];

  for (const [eventId, bucket] of byEvent) {
    const benchmarks = bucket.filter((product) => product.providerSlug === BENCHMARK_PROVIDER);
    if (benchmarks.length === 0) continue;
    const competitors = bucket.filter((product) => product.providerSlug !== BENCHMARK_PROVIDER);
    if (competitors.length === 0) continue;

    for (const benchmark of benchmarks) {
      for (const competitor of competitors) {
        const comparison = compareProducts(benchmark, competitor);
        if (!comparison.comparable) continue;

        const priceDelta =
          benchmark.price != null && competitor.price != null
            ? Number((benchmark.price - competitor.price).toFixed(2))
            : null;
        const priceDeltaPct =
          priceDelta != null && competitor.price
            ? Number(((priceDelta / competitor.price) * 100).toFixed(2))
            : null;

        rows.push({
          run_id: runId,
          event_id: eventId,
          benchmark_product_id: benchmark.id,
          competitor_product_id: competitor.id,
          confidence: comparison.confidence,
          confidence_breakdown: {
            ...comparison.breakdown,
            warnings: comparison.warnings,
          },
          price_delta: priceDelta,
          price_delta_pct: priceDeltaPct,
          currency: benchmark.currency,
          computed_at: new Date().toISOString(),
        });
      }
    }
  }

  // Comparisons describe the current state, so the table is rebuilt each run.
  await db.from("product_comparisons").delete().neq("id", "00000000-0000-0000-0000-000000000000");

  for (const batch of chunk(rows, 500)) {
    const { error: insertError } = await db.from("product_comparisons").insert(batch);
    if (insertError) log.warn("failed to insert comparisons", { message: insertError.message });
  }

  log.info("comparisons computed", { pairs: rows.length, events: byEvent.size });
  return rows.length;
}

/**
 * Per-event ISSTA benchmark summary, used by the overview KPIs and the
 * "איסתא יקרה/זולה מהשוק" filters.
 */
export interface EventBenchmarkSummary {
  eventId: string;
  isstaPrice: number | null;
  cheapestCompetitorPrice: number | null;
  cheapestCompetitorSlug: string | null;
  delta: number | null;
  deltaPct: number | null;
  currency: string | null;
  confidence: number | null;
  warnings: string[];
  isstaIsCheapest: boolean;
}

export function summarizeBenchmarks(
  productsByEvent: Map<string, ComparableProduct[]>,
): EventBenchmarkSummary[] {
  const summaries: EventBenchmarkSummary[] = [];

  for (const [eventId, bucket] of productsByEvent) {
    const benchmark = bucket
      .filter((product) => product.providerSlug === BENCHMARK_PROVIDER)
      .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))[0];
    if (!benchmark) continue;

    const result = benchmarkAgainstCompetitors(benchmark, bucket);
    summaries.push({
      eventId,
      isstaPrice: benchmark.price,
      cheapestCompetitorPrice: result.cheapestCompetitor?.price ?? null,
      cheapestCompetitorSlug: result.cheapestCompetitor?.providerSlug ?? null,
      delta: result.priceDelta ?? null,
      deltaPct: result.priceDeltaPct ?? null,
      currency: result.currency ?? null,
      confidence: result.confidence ?? null,
      warnings: result.warnings,
      isstaIsCheapest: result.isCheapest,
    });
  }

  return summaries;
}
