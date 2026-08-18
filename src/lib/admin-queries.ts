import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isDatabaseConfigured } from "@/lib/env";
import type { ProviderName } from "@/domain/types";

/** Data behind the diagnostics screen. Kept apart from the dashboard queries. */

export interface ProviderDiagnostics {
  slug: string;
  name: string;
  nameHe: string | null;
  implemented: boolean;
  discoveredUrls: number;
  activeProducts: number;
  recentUrls: Array<{
    url: string;
    urlType: string;
    discoverySource: string;
    lastDiscoveredAt: string;
    lastScrapedAt: string | null;
    failures: number;
  }>;
  failedScrapes: Array<{
    url: string;
    fetchedAt: string;
    error: string;
    method: string;
  }>;
  latestRawScrapes: Array<{
    id: string;
    url: string;
    fetchedAt: string;
    method: string;
    hasMarkdown: boolean;
    hasJson: boolean;
    hasHtml: boolean;
  }>;
}

export async function getProviderDiagnostics(
  slug: ProviderName,
): Promise<ProviderDiagnostics | null> {
  if (!isDatabaseConfigured()) return null;
  const db = getSupabaseAdmin();

  const { data: provider } = await db
    .from("providers")
    .select("id, slug, display_name, display_name_he, implemented")
    .eq("slug", slug)
    .maybeSingle();

  if (!provider) return null;
  const providerId = provider.id as string;

  const [urlCount, productCount, urlsRes, failedRes, rawRes] = await Promise.all([
    db
      .from("discovered_urls")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", providerId),
    db
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("provider_id", providerId)
      .eq("status", "ACTIVE"),
    db
      .from("discovered_urls")
      .select("canonical_url, url_type, discovery_source, last_discovered_at, last_scraped_at, scrape_failures")
      .eq("provider_id", providerId)
      .order("last_discovered_at", { ascending: false })
      .limit(50),
    db
      .from("raw_scrapes")
      .select("source_url, fetched_at, error, extraction_method")
      .eq("provider_id", providerId)
      .not("error", "is", null)
      .order("fetched_at", { ascending: false })
      .limit(25),
    db
      .from("raw_scrapes")
      .select("id, source_url, fetched_at, extraction_method, markdown, structured_json, html")
      .eq("provider_id", providerId)
      .order("fetched_at", { ascending: false })
      .limit(15),
  ]);

  return {
    slug: provider.slug as string,
    name: provider.display_name as string,
    nameHe: (provider.display_name_he as string | null) ?? null,
    implemented: Boolean(provider.implemented),
    discoveredUrls: urlCount.count ?? 0,
    activeProducts: productCount.count ?? 0,
    recentUrls: (urlsRes.data ?? []).map((row) => ({
      url: row.canonical_url as string,
      urlType: row.url_type as string,
      discoverySource: row.discovery_source as string,
      lastDiscoveredAt: row.last_discovered_at as string,
      lastScrapedAt: (row.last_scraped_at as string | null) ?? null,
      failures: (row.scrape_failures as number) ?? 0,
    })),
    failedScrapes: (failedRes.data ?? []).map((row) => ({
      url: row.source_url as string,
      fetchedAt: row.fetched_at as string,
      error: (row.error as string) ?? "",
      method: row.extraction_method as string,
    })),
    latestRawScrapes: (rawRes.data ?? []).map((row) => ({
      id: row.id as string,
      url: row.source_url as string,
      fetchedAt: row.fetched_at as string,
      method: row.extraction_method as string,
      hasMarkdown: Boolean(row.markdown),
      hasJson: row.structured_json != null,
      hasHtml: Boolean(row.html),
    })),
  };
}

/** Raw record body, for the "compare raw vs parsed" view. */
export async function getRawScrape(id: string): Promise<{
  id: string;
  sourceUrl: string;
  fetchedAt: string;
  method: string;
  markdown: string | null;
  structuredJson: unknown;
  error: string | null;
} | null> {
  if (!isDatabaseConfigured()) return null;
  const db = getSupabaseAdmin();

  const { data } = await db
    .from("raw_scrapes")
    .select("id, source_url, fetched_at, extraction_method, markdown, structured_json, error")
    .eq("id", id)
    .maybeSingle();

  if (!data) return null;
  return {
    id: data.id as string,
    sourceUrl: data.source_url as string,
    fetchedAt: data.fetched_at as string,
    method: data.extraction_method as string,
    markdown: (data.markdown as string | null) ?? null,
    structuredJson: data.structured_json ?? null,
    error: (data.error as string | null) ?? null,
  };
}
