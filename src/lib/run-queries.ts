import "server-only";

import { isDatabaseConfigured } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { ProviderHealth, RunStatus } from "@/domain/types";
import { allProviderConfigs } from "@/scrapers/registry";

const log = createLogger("run-queries");

/** Live view of a collection run, polled by the run console while it works. */

export interface RunProviderProgress {
  slug: string;
  name: string;
  nameHe: string;
  /** PENDING until the provider's result row appears. */
  state: "PENDING" | "RUNNING" | "DONE";
  status: ProviderHealth | null;
  productsParsed: number;
  urlsDiscovered: number;
  urlsScraped: number;
  parseErrors: number;
  durationMs: number | null;
  anomalyReason: string | null;
}

export interface RunProgress {
  runId: string;
  status: RunStatus;
  trigger: string;
  startedAt: string;
  completedAt: string | null;
  totalSources: number;
  successfulSources: number;
  failedSources: number;
  productsNormalized: number;
  providers: RunProviderProgress[];
  errors: unknown[];
}

/**
 * The most recent run and its per-provider progress.
 *
 * Providers that have not reported yet are listed as PENDING rather than
 * omitted, so the console shows the full expected set from the first poll.
 */
export async function getLatestRunProgress(runId?: string): Promise<RunProgress | null> {
  if (!isDatabaseConfigured()) return null;

  let run: Record<string, unknown> | null;
  let results: Array<Record<string, unknown>> | null;
  try {
    const db = getSupabaseAdmin();
    const runQuery = db.from("scrape_runs").select("*");
    const runResult = runId
      ? await runQuery.eq("id", runId).maybeSingle()
      : await runQuery.order("started_at", { ascending: false }).limit(1).maybeSingle();

    run = runResult.data as Record<string, unknown> | null;
    if (!run) return null;

    const resultsResult = await db
      .from("scrape_run_provider_results")
      .select("*, providers!inner(slug, display_name, display_name_he)")
      .eq("run_id", run.id as string);
    results = resultsResult.data as Array<Record<string, unknown>> | null;
  } catch (error) {
    // A status read that fails must not take down the run console — the point
    // of the screen is being able to start a run when something is wrong.
    log.warn("failed to read run progress", errorToPlain(error));
    return null;
  }

  const bySlug = new Map<string, Record<string, unknown>>();
  for (const row of (results ?? []) as Array<Record<string, unknown>>) {
    const joined = row.providers as
      | { slug: string }
      | Array<{ slug: string }>
      | undefined;
    const provider = Array.isArray(joined) ? joined[0] : joined;
    if (provider?.slug) bySlug.set(provider.slug, row);
  }

  const providers: RunProviderProgress[] = allProviderConfigs().map((config) => {
    const row = bySlug.get(config.name);
    if (!row) {
      return {
        slug: config.name,
        name: config.displayName,
        nameHe: config.displayNameHe,
        state: "PENDING",
        status: null,
        productsParsed: 0,
        urlsDiscovered: 0,
        urlsScraped: 0,
        parseErrors: 0,
        durationMs: null,
        anomalyReason: null,
      };
    }

    const completed = Boolean(row.completed_at);
    return {
      slug: config.name,
      name: config.displayName,
      nameHe: config.displayNameHe,
      state: completed ? "DONE" : "RUNNING",
      status: completed ? (row.status as ProviderHealth) : null,
      productsParsed: (row.products_parsed as number) ?? 0,
      urlsDiscovered: (row.urls_discovered as number) ?? 0,
      urlsScraped: (row.urls_scraped as number) ?? 0,
      parseErrors: (row.parse_errors as number) ?? 0,
      durationMs: (row.duration_ms as number | null) ?? null,
      anomalyReason: (row.anomaly_reason as string | null) ?? null,
    };
  });

  return {
    runId: run.id as string,
    status: run.status as RunStatus,
    trigger: (run.trigger as string) ?? "CRON",
    startedAt: run.started_at as string,
    completedAt: (run.completed_at as string | null) ?? null,
    totalSources: (run.total_sources as number) ?? providers.length,
    successfulSources: (run.successful_sources as number) ?? 0,
    failedSources: (run.failed_sources as number) ?? 0,
    productsNormalized: (run.products_normalized as number) ?? 0,
    providers,
    errors: (run.errors_json as unknown[]) ?? [],
  };
}

/** Recent run history for the console's "last runs" list. */
export async function getRecentRuns(limit = 10): Promise<
  Array<{
    id: string;
    status: RunStatus;
    trigger: string;
    startedAt: string;
    completedAt: string | null;
    productsNormalized: number;
    successfulSources: number;
    failedSources: number;
  }>
> {
  if (!isDatabaseConfigured()) return [];

  let data: Array<Record<string, unknown>> | null = null;
  try {
    const db = getSupabaseAdmin();
    const result = await db
      .from("scrape_runs")
      .select("id, status, trigger, started_at, completed_at, products_normalized, successful_sources, failed_sources")
      .order("started_at", { ascending: false })
      .limit(limit);
    data = result.data as Array<Record<string, unknown>> | null;
  } catch (error) {
    log.warn("failed to read recent runs", errorToPlain(error));
    return [];
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    status: row.status as RunStatus,
    trigger: (row.trigger as string) ?? "CRON",
    startedAt: row.started_at as string,
    completedAt: (row.completed_at as string | null) ?? null,
    productsNormalized: (row.products_normalized as number) ?? 0,
    successfulSources: (row.successful_sources as number) ?? 0,
    failedSources: (row.failed_sources as number) ?? 0,
  }));
}
