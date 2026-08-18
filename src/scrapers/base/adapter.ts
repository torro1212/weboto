import "server-only";

import type { Document } from "@mendable/firecrawl-js";

import type { NormalizedProduct, ProviderName } from "@/domain/types";
import { validateProducts } from "@/domain/validation";
import { serverEnv } from "@/lib/env";
import { createLogger, errorToPlain, type Logger } from "@/lib/logger";
import { mapWithConcurrency } from "@/lib/async";
import { EXTRACTION_VERSION } from "@/scrapers/extraction-schema";
import { FirecrawlGateway, getFirecrawl } from "@/scrapers/firecrawl/client";
import { fetchWithPlaywright, type PlaywrightFetchOptions } from "@/scrapers/playwright/fallback";
import type {
  DiscoveredUrl,
  DiscoveryContext,
  ProviderAdapter,
  ProviderConfig,
  ProviderRunStats,
  RawScrapeResult,
  ScrapeContext,
  ValidationResult,
} from "@/scrapers/types";
import { emptyRunStats } from "@/scrapers/types";
import { normalizeDocument, type NormalizeOptions } from "./normalize-document";
import { canonicalizeUrl, collectLinks, matchesAny, sameHost } from "./url";

/**
 * Firecrawl-first provider adapter.
 *
 * Providers subclass this and supply a ProviderConfig plus, where needed, hooks:
 *   - `refineProduct`   site-specific corrections after generic normalization
 *   - `extraDiscovery`  site-specific URL discovery beyond Map/Crawl
 *   - `playwrightOptionsFor`  what the fallback must do to reveal content
 *
 * Nothing outside a provider package should ever branch on provider identity.
 */
export abstract class BaseFirecrawlAdapter implements ProviderAdapter {
  readonly provider: ProviderName;
  readonly config: ProviderConfig;
  readonly stats: ProviderRunStats = emptyRunStats();

  protected readonly firecrawl: FirecrawlGateway;
  protected readonly log: Logger;

  constructor(config: ProviderConfig, firecrawl?: FirecrawlGateway) {
    this.config = config;
    this.provider = config.name;
    this.firecrawl = firecrawl ?? getFirecrawl();
    this.log = createLogger(`provider:${config.name}`);
  }

  /* ------------------------------------------------------------------------ */
  /* Discovery                                                                 */
  /* ------------------------------------------------------------------------ */

  async discover(ctx: DiscoveryContext = {}): Promise<DiscoveredUrl[]> {
    const found = new Map<string, DiscoveredUrl>();
    const now = new Date().toISOString();

    const record = (
      url: string,
      source: DiscoveredUrl["discoverySource"],
      type?: DiscoveredUrl["urlType"],
    ) => {
      const canonical = canonicalizeUrl(url, this.config.baseUrl);
      if (!canonical) return;
      if (!sameHost(canonical, this.config.baseUrl)) return;
      if (matchesAny(canonical, this.config.excludePatterns?.map((p) => new RegExp(p)))) return;
      if (found.has(canonical)) return;

      const urlType = type ?? this.classifyUrl(canonical);
      if (urlType === "UNKNOWN") return;

      const productId = this.config.productIdFromUrl?.(canonical);
      found.set(canonical, {
        provider: this.provider,
        url,
        canonicalUrl: canonical,
        urlType,
        discoverySource: source,
        ...(productId ? { possibleProductId: productId } : {}),
        discoveredAt: now,
      });
    };

    // Known product URLs from previous runs are refreshed every day: prices and
    // availability change even when the catalogue does not.
    for (const known of ctx.knownProductUrls ?? []) {
      record(known, "KNOWN_PRODUCT", "PACKAGE");
    }

    // Level 1 — Map. Cheap, sitemap-aware, good at breadth.
    if (this.config.discoveryMode === "MAP" || this.config.discoveryMode === "HYBRID") {
      for (const seed of this.config.discoverySeeds) {
        const links = await this.firecrawl.map(seed, { limit: this.config.mapLimit });
        for (const link of links) record(link, "FIRECRAWL_MAP");
      }
    }

    // Level 2 — scoped Crawl. Never the whole domain: include paths only.
    if (this.config.discoveryMode === "CRAWL" || this.config.discoveryMode === "HYBRID") {
      for (const seed of this.config.discoverySeeds) {
        const { urls } = await this.firecrawl.crawl(seed, {
          limit: this.config.crawlLimit,
          ...(this.config.includePatterns?.length
            ? { includePaths: this.config.includePatterns }
            : {}),
          ...(this.config.excludePatterns?.length
            ? { excludePaths: this.config.excludePatterns }
            : {}),
        });
        for (const url of urls) record(url, "FIRECRAWL_CRAWL");
      }
    }

    // Follow listing pages one extra hop. A sitemap rarely lists every active
    // product, and category pages paginate.
    const listings = Array.from(found.values()).filter(
      (entry) => entry.urlType === "CATEGORY" || entry.urlType === "LISTING",
    );
    const listingBudget = listings.slice(0, 40);
    await mapWithConcurrency(listingBudget, this.listingConcurrency(), async (listing) => {
      const doc = await this.firecrawl.scrapeListing(listing.canonicalUrl);
      if (!doc) return;
      for (const link of collectLinks(doc.links, doc.markdown, this.config.baseUrl)) {
        record(link, "CATEGORY_PAGE");
      }
    });

    // Provider-specific discovery (pagination schemes, JSON endpoints the site
    // itself exposes publicly, and so on).
    for (const extra of await this.extraDiscovery(ctx)) {
      record(extra.url, extra.discoverySource, extra.urlType);
    }

    let results = Array.from(found.values()).filter(
      (entry) => entry.urlType === "PACKAGE" || entry.urlType === "PRODUCT",
    );
    if (ctx.maxUrls != null) results = results.slice(0, ctx.maxUrls);

    this.stats.urlsDiscovered = results.length;
    this.log.info("discovery complete", {
      products: results.length,
      considered: found.size,
    });
    return results;
  }

  /** Providers override to add discovery the generic Map/Crawl path misses. */
  protected async extraDiscovery(_ctx: DiscoveryContext): Promise<DiscoveredUrl[]> {
    return [];
  }

  /**
   * How many pages this provider may fetch at once. A provider's own
   * `concurrency` is an upper bound on politeness towards that site, but the
   * Firecrawl account's allowance binds first: going above it earns rate-limit
   * errors, not throughput.
   */
  protected listingConcurrency(): number {
    return Math.max(1, Math.min(this.config.concurrency, serverEnv.firecrawlMaxConcurrency));
  }

  protected classifyUrl(url: string): DiscoveredUrl["urlType"] {
    if (matchesAny(url, this.config.productUrlPatterns)) return "PACKAGE";
    if (matchesAny(url, this.config.listingUrlPatterns)) return "CATEGORY";
    return "UNKNOWN";
  }

  /* ------------------------------------------------------------------------ */
  /* Scraping                                                                  */
  /* ------------------------------------------------------------------------ */

  async scrape(urls: DiscoveredUrl[], _ctx: ScrapeContext = {}): Promise<RawScrapeResult[]> {
    if (urls.length === 0) return [];

    const targets = urls.map((entry) => entry.canonicalUrl);
    const documents = await this.firecrawl.batchScrapeProducts(targets, {
      concurrency: Math.max(1, Math.min(4, Math.ceil(this.config.concurrency / 4))),
      includeHtml: this.config.preferredExtraction === "CUSTOM_PARSER",
      ...(this.config.productWaitForMs
        ? { scrapeOptions: { waitFor: this.config.productWaitForMs } }
        : {}),
    });

    const results: RawScrapeResult[] = [];
    const missing: DiscoveredUrl[] = [];

    for (const entry of urls) {
      const doc = this.matchDocument(documents, entry.canonicalUrl);
      if (doc) {
        results.push(this.toRawResult(entry, doc, "FIRECRAWL_JSON"));
      } else {
        missing.push(entry);
      }
    }

    // Anything the batch missed goes through the single-page ladder, then the
    // provider's fallback. One dead page never fails the provider.
    if (missing.length > 0) {
      this.log.info("retrying pages missed by batch", { count: missing.length });
      const retried = await mapWithConcurrency(
        missing,
        this.listingConcurrency(),
        async (entry) => {
          const attempt = await this.firecrawl.scrapeWithLadder(
            entry.canonicalUrl,
            this.config.preferredExtraction === "CUSTOM_PARSER",
          );
          if (attempt.document) {
            return this.toRawResult(entry, attempt.document, "FIRECRAWL_JSON");
          }
          return this.fallbackScrape(entry, attempt.error);
        },
      );
      results.push(...retried);
    }

    this.stats.urlsScraped = results.filter((result) => !result.error).length;
    this.stats.firecrawlErrors = this.firecrawl.usage.errors;
    return results;
  }

  /**
   * Firecrawl reports the URL it actually fetched, which may differ from ours by
   * a redirect or a trailing slash.
   */
  private matchDocument(documents: Map<string, Document>, canonical: string): Document | undefined {
    const direct = documents.get(canonical);
    if (direct) return direct;
    for (const [key, doc] of documents) {
      if (canonicalizeUrl(key) === canonical) return doc;
    }
    return undefined;
  }

  protected toRawResult(
    entry: DiscoveredUrl,
    doc: Document,
    method: RawScrapeResult["extractionMethod"],
  ): RawScrapeResult {
    return {
      provider: this.provider,
      sourceUrl: entry.url,
      canonicalUrl: entry.canonicalUrl,
      fetchedAt: new Date().toISOString(),
      ...(typeof doc.metadata?.statusCode === "number"
        ? { httpStatus: doc.metadata.statusCode }
        : {}),
      ...(doc.markdown ? { markdown: doc.markdown } : {}),
      ...(doc.rawHtml ?? doc.html ? { html: doc.rawHtml ?? doc.html } : {}),
      ...(doc.json != null ? { structuredJson: doc.json } : {}),
      ...(doc.metadata ? { firecrawlMetadata: doc.metadata } : {}),
      extractionMethod: method,
      extractionVersion: EXTRACTION_VERSION,
      contentHash: hashContent(doc.markdown ?? doc.rawHtml ?? ""),
    };
  }

  /**
   * Level 6. Only reached when Firecrawl could not retrieve public content, and
   * only when the provider opts in.
   */
  protected async fallbackScrape(
    entry: DiscoveredUrl,
    firecrawlError?: string,
  ): Promise<RawScrapeResult> {
    const base: RawScrapeResult = {
      provider: this.provider,
      sourceUrl: entry.url,
      canonicalUrl: entry.canonicalUrl,
      fetchedAt: new Date().toISOString(),
      extractionMethod: "FIRECRAWL_JSON",
      extractionVersion: EXTRACTION_VERSION,
      error: firecrawlError ?? "Firecrawl returned no usable content",
    };

    if (this.config.fallback !== "PLAYWRIGHT") return base;

    this.stats.playwrightFallbacks += 1;
    const result = await fetchWithPlaywright(
      entry.canonicalUrl,
      this.playwrightOptionsFor(entry),
    );
    if (result.error || !result.html) {
      return {
        ...base,
        error: `Firecrawl: ${base.error}; Playwright: ${result.error ?? "no content"}`,
        usedFallback: true,
      };
    }

    return {
      ...base,
      html: result.html,
      ...(result.text ? { markdown: result.text } : {}),
      extractionMethod: "PLAYWRIGHT",
      contentHash: hashContent(result.html),
      usedFallback: true,
      ...{ error: undefined },
    };
  }

  protected playwrightOptionsFor(_entry: DiscoveredUrl): PlaywrightFetchOptions {
    return { autoScroll: true, waitMs: 2500 };
  }

  /* ------------------------------------------------------------------------ */
  /* Normalization                                                             */
  /* ------------------------------------------------------------------------ */

  async normalize(raw: RawScrapeResult[]): Promise<NormalizedProduct[]> {
    const products: NormalizedProduct[] = [];

    for (const record of raw) {
      if (record.error && !record.structuredJson && !record.html) {
        this.stats.parseErrors += 1;
        continue;
      }
      try {
        const product = normalizeDocument(record, this.normalizeOptions());
        if (product) {
          products.push(product);
        } else if (record.structuredJson) {
          // Not a product page — expected for listing URLs that slipped through
          // classification, so not counted as a parse error.
          this.log.debug("skipped non-product page", { url: record.canonicalUrl });
        } else {
          this.stats.parseErrors += 1;
        }
      } catch (error) {
        this.stats.parseErrors += 1;
        this.log.warn("normalize failed", {
          url: record.canonicalUrl,
          ...errorToPlain(error),
        });
      }
    }

    this.stats.productsParsed = products.length;
    return products;
  }

  protected normalizeOptions(): NormalizeOptions {
    return {
      provider: this.provider,
      baseUrl: this.config.baseUrl,
      ...(this.config.productIdFromUrl
        ? { productIdFromUrl: this.config.productIdFromUrl }
        : {}),
      refine: (product, raw, json) => this.refineProduct(product, raw, json),
    };
  }

  /** Site-specific corrections. Default is identity. */
  protected refineProduct(
    product: NormalizedProduct,
    _raw: RawScrapeResult,
    _json: Record<string, unknown>,
  ): NormalizedProduct {
    return product;
  }

  /* ------------------------------------------------------------------------ */
  /* Validation                                                                */
  /* ------------------------------------------------------------------------ */

  async validate(products: NormalizedProduct[]): Promise<ValidationResult> {
    const result = validateProducts(products);
    if (result.rejected.length > 0) {
      this.log.warn("products rejected by validation", {
        rejected: result.rejected.length,
        accepted: result.valid.length,
      });
    }
    return result;
  }
}

/** Stable, cheap content hash used to skip re-processing unchanged pages. */
export function hashContent(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
