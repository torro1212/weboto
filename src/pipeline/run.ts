import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { ProviderName } from "@/domain/types";
import { createLogger, errorToPlain } from "@/lib/logger";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { ProductRow, ProviderRow } from "@/lib/supabase/rows";
import { mapWithConcurrency } from "@/lib/async";
import { getAdapter, getProviderConfig, PROVIDER_ORDER } from "@/scrapers/registry";
import type { ProviderAdapter } from "@/scrapers/types";
import { dedupeByFingerprint } from "./identity";
import { decideRemoval } from "./changes";
import {
  assessProviderRun,
  baselineFromHistory,
  overallRunStatus,
  type HealthAssessment,
} from "./health";
import {
  loadDictionary,
  loadKnownProductUrls,
  loadProviders,
  persistDiscoveredUrls,
  persistProducts,
  persistRawScrapes,
} from "./persist";
import { computeComparisons } from "./comparisons";

const log = createLogger("run");

export interface RunOptions {
  providers?: ProviderName[];
  trigger?: "CRON" | "MANUAL" | "ADMIN";
  /** Caps discovery per provider — used by the admin "run now" button. */
  maxUrlsPerProvider?: number;
  /** Skip comparison recomputation (useful when running a single provider). */
  skipComparisons?: boolean;
  /** How many providers may run at once. Deliberately small. */
  concurrency?: number;
  /**
   * Adopt a run row created by the caller instead of creating one. The run
   * console uses this so it can show a run id the instant the button is
   * pressed, while collection continues in the background.
   */
  existingRunId?: string;
}

/**
 * Creates the run row up front so a caller can return its id immediately and
 * hand the actual collection to a background task.
 */
export async function createRun(options: {
  trigger?: RunOptions["trigger"];
  providers?: ProviderName[];
}): Promise<string> {
  const db = getSupabaseAdmin();
  const targets = options.providers ?? PROVIDER_ORDER;

  const { data, error } = await db
    .from("scrape_runs")
    .insert({
      status: "RUNNING",
      trigger: options.trigger ?? "MANUAL",
      total_sources: targets.length,
    })
    .select("id")
    .single();

  if (error) throw new Error(`Failed to create scrape run: ${error.message}`);
  return data.id as string;
}

/** A run already in flight, so two overlapping runs cannot be started. */
export async function findRunningRun(): Promise<{ id: string; startedAt: string } | null> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from("scrape_runs")
    .select("id, started_at")
    .eq("status", "RUNNING")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return null;

  // A run that never reported completion is treated as abandoned after an hour,
  // otherwise a crashed process would block manual runs forever.
  const startedAt = data.started_at as string;
  const ageMs = Date.now() - Date.parse(startedAt);
  if (ageMs > 60 * 60 * 1000) return null;

  return { id: data.id as string, startedAt };
}

export interface RunSummary {
  runId: string;
  status: "SUCCESS" | "PARTIAL" | "FAILED";
  providers: Array<{
    provider: ProviderName;
    health: HealthAssessment;
    productsParsed: number;
    inserted: number;
    updated: number;
    removed: number;
    durationMs: number;
  }>;
  productsDiscovered: number;
  productsNormalized: number;
}

/**
 * The daily pipeline.
 *
 * Providers run with small concurrency: a daily job has no need to be fast, and
 * hammering ten sites in parallel is both rude and more likely to be throttled.
 * A provider that throws never takes the run down — it is recorded as FAILED
 * and the rest continue.
 */
export async function runPipeline(options: RunOptions = {}): Promise<RunSummary> {
  const db = getSupabaseAdmin();
  const targets = options.providers ?? PROVIDER_ORDER;

  const runId =
    options.existingRunId ??
    (await createRun({
      ...(options.trigger ? { trigger: options.trigger } : {}),
      providers: targets,
    }));
  log.info("run started", { runId, providers: targets });

  // Setup failures must still close the run row, otherwise it stays RUNNING and
  // blocks the next manual run.
  let providers: Awaited<ReturnType<typeof loadProviders>>;
  let dictionary: Awaited<ReturnType<typeof loadDictionary>>;
  try {
    providers = await loadProviders(db);
    dictionary = await loadDictionary(db);
  } catch (error) {
    await db
      .from("scrape_runs")
      .update({
        completed_at: new Date().toISOString(),
        status: "FAILED",
        errors_json: [{ stage: "setup", ...errorToPlain(error) }],
      })
      .eq("id", runId);
    throw error;
  }

  const eventCache = new Map<string, string>();

  const summaries: RunSummary["providers"] = [];
  const errors: unknown[] = [];

  await mapWithConcurrency(targets, options.concurrency ?? 2, async (providerName) => {
    const providerRow = providers.get(providerName);
    if (!providerRow) {
      log.warn("provider missing from database", { provider: providerName });
      return;
    }
    if (!providerRow.is_enabled) {
      log.info("provider disabled, skipping", { provider: providerName });
      return;
    }

    try {
      const summary = await runProvider(db, {
        runId,
        providerName,
        providerRow,
        dictionary,
        eventCache,
        ...(options.maxUrlsPerProvider != null
          ? { maxUrls: options.maxUrlsPerProvider }
          : {}),
      });
      summaries.push(summary);
    } catch (error) {
      log.error("provider run threw", { provider: providerName, ...errorToPlain(error) });
      errors.push({ provider: providerName, ...errorToPlain(error) });
      summaries.push({
        provider: providerName,
        health: {
          status: "FAILED",
          anomalyDetected: true,
          anomalyReason: errorToPlain(error).message,
          messageHe: "⚠️ הסריקה נכשלה",
          healthy: false,
        },
        productsParsed: 0,
        inserted: 0,
        updated: 0,
        removed: 0,
        durationMs: 0,
      });
    }
  });

  if (!options.skipComparisons) {
    try {
      await computeComparisons(db, runId);
    } catch (error) {
      log.error("comparison computation failed", errorToPlain(error));
      errors.push({ stage: "comparisons", ...errorToPlain(error) });
    }
  }

  const status = overallRunStatus(summaries.map((entry) => entry.health));
  const productsNormalized = summaries.reduce((sum, entry) => sum + entry.productsParsed, 0);

  await db
    .from("scrape_runs")
    .update({
      completed_at: new Date().toISOString(),
      status,
      successful_sources: summaries.filter((entry) => entry.health.status === "OK").length,
      failed_sources: summaries.filter(
        (entry) => entry.health.status === "FAILED" || entry.health.status === "DEGRADED",
      ).length,
      products_discovered: productsNormalized,
      products_normalized: productsNormalized,
      errors_json: errors,
    })
    .eq("id", runId);

  log.info("run complete", { runId, status, productsNormalized });

  return {
    runId,
    status,
    providers: summaries,
    productsDiscovered: productsNormalized,
    productsNormalized,
  };
}

async function runProvider(
  db: SupabaseClient,
  context: {
    runId: string;
    providerName: ProviderName;
    providerRow: ProviderRow;
    dictionary: Awaited<ReturnType<typeof loadDictionary>>;
    eventCache: Map<string, string>;
    maxUrls?: number;
  },
): Promise<RunSummary["providers"][number]> {
  const { runId, providerName, providerRow, dictionary, eventCache } = context;
  const config = getProviderConfig(providerName);
  const adapter: ProviderAdapter = getAdapter(providerName);
  const providerLog = log.child(providerName);
  const startedAt = Date.now();

  const resultRow = await db
    .from("scrape_run_provider_results")
    .insert({ run_id: runId, provider_id: providerRow.id, status: "OK" })
    .select("id")
    .single();
  const resultId = resultRow.data?.id as string | undefined;

  /* ---------------------------------------------------------------- discover */
  const knownUrls = await loadKnownProductUrls(db, providerRow.id);
  const discovered = await adapter.discover({
    runId,
    knownProductUrls: knownUrls,
    ...(context.maxUrls != null ? { maxUrls: context.maxUrls } : {}),
  });
  await persistDiscoveredUrls(db, providerRow.id, discovered);
  providerLog.info("discovered", { count: discovered.length });

  /* ------------------------------------------------------------------ scrape */
  const raw = await adapter.scrape(discovered, { runId });
  const rawIdsByUrl = await persistRawScrapes(db, runId, providerRow.id, raw);

  /* --------------------------------------------------------------- normalize */
  const rawWithIds = raw.map((record) => ({
    ...record,
    rawRecordId: rawIdsByUrl.get(record.canonicalUrl) ?? "",
  }));
  const normalized = await adapter.normalize(rawWithIds);
  const validation = await adapter.validate(normalized);
  const deduped = dedupeByFingerprint(validation.valid);

  /* ------------------------------------------------------------------ health */
  const baseline = await loadBaseline(db, providerRow.id);
  const stats = "stats" in adapter ? (adapter as { stats: Record<string, number> }).stats : {};
  const health = assessProviderRun({
    productsParsed: deduped.length,
    urlsDiscovered: discovered.length,
    urlsScraped: raw.filter((record) => !record.error).length,
    parseErrors: (stats.parseErrors as number) ?? validation.rejected.length,
    firecrawlErrors: (stats.firecrawlErrors as number) ?? 0,
    ...(baseline != null ? { baselineProductCount: baseline } : {}),
    ...(config.expectedMinProducts != null
      ? { expectedMinProducts: config.expectedMinProducts }
      : {}),
    implemented: config.implemented,
  });

  providerLog.info("health assessed", { status: health.status, products: deduped.length });

  /* ----------------------------------------------------------------- persist */
  const persisted = await persistProducts(db, {
    runId,
    providerId: providerRow.id,
    provider: providerName,
    products: deduped,
    rawIdsByUrl,
    dictionary,
    eventCache,
  });

  /* ---------------------------------------------------------------- removals */
  const removed = await handleRemovals(db, {
    runId,
    providerId: providerRow.id,
    seenProductIds: new Set(persisted.productIds),
    providerHealthy: health.healthy,
  });

  /* ------------------------------------------------------------------ record */
  const durationMs = Date.now() - startedAt;
  if (resultId) {
    await db
      .from("scrape_run_provider_results")
      .update({
        status: health.status,
        completed_at: new Date().toISOString(),
        duration_ms: durationMs,
        urls_discovered: discovered.length,
        urls_scraped: raw.filter((record) => !record.error).length,
        products_parsed: deduped.length,
        parse_errors: (stats.parseErrors as number) ?? 0,
        firecrawl_errors: (stats.firecrawlErrors as number) ?? 0,
        playwright_fallbacks: (stats.playwrightFallbacks as number) ?? 0,
        anomaly_detected: health.anomalyDetected,
        anomaly_reason: health.anomalyReason ?? null,
        errors_json: validation.rejected.slice(0, 20).map((entry) => ({
          url: entry.product.sourceUrl,
          issues: entry.issues,
        })),
      })
      .eq("id", resultId);
  }

  // Once a provider has produced real products, it is genuinely implemented.
  if (health.status === "OK" && !providerRow.implemented) {
    await db.from("providers").update({ implemented: true }).eq("id", providerRow.id);
  }

  return {
    provider: providerName,
    health,
    productsParsed: deduped.length,
    inserted: persisted.inserted,
    updated: persisted.updated,
    removed,
    durationMs,
  };
}

/** Median product count over the provider's recent successful runs. */
async function loadBaseline(db: SupabaseClient, providerId: string): Promise<number | undefined> {
  const { data, error } = await db
    .from("scrape_run_provider_results")
    .select("products_parsed, status")
    .eq("provider_id", providerId)
    .in("status", ["OK"])
    .order("started_at", { ascending: false })
    .limit(7);

  if (error || !data?.length) return undefined;
  return baselineFromHistory(data.map((row) => row.products_parsed as number));
}

/**
 * Products not seen this run. Nothing is deleted, and nothing is touched at all
 * when the provider's run was unhealthy — that is the guard against reporting a
 * broken scraper as a competitor emptying their catalogue.
 */
async function handleRemovals(
  db: SupabaseClient,
  context: {
    runId: string;
    providerId: string;
    seenProductIds: Set<string>;
    providerHealthy: boolean;
  },
): Promise<number> {
  if (!context.providerHealthy) {
    log.warn("skipping removal detection for unhealthy provider", {
      providerId: context.providerId,
    });
    return 0;
  }

  const { data, error } = await db
    .from("products")
    .select("id, missing_runs, availability_status, status")
    .eq("provider_id", context.providerId)
    .in("status", ["ACTIVE", "POSSIBLY_REMOVED"]);

  if (error) {
    log.warn("failed to load products for removal check", { message: error.message });
    return 0;
  }

  const graceRuns = 2;
  let removedCount = 0;

  for (const row of (data ?? []) as Array<Pick<ProductRow, "id" | "missing_runs" | "availability_status" | "status">>) {
    if (context.seenProductIds.has(row.id)) continue;

    const decision = decideRemoval({
      previousMissingRuns: row.missing_runs,
      graceRuns,
      lastSeenSoldOut: row.availability_status === "SOLD_OUT",
      providerHealthy: true,
    });

    await db
      .from("products")
      .update({
        status: decision.status,
        missing_runs: decision.missingRuns,
        ...(decision.status === "REMOVED" ? { removed_at: new Date().toISOString() } : {}),
      })
      .eq("id", row.id);

    if (decision.status === "REMOVED") {
      removedCount += 1;
      await db.from("product_changes").insert({
        product_id: row.id,
        run_id: context.runId,
        change_type: "REMOVED",
        notes: decision.change.notes ?? null,
      });
    }
  }

  return removedCount;
}
