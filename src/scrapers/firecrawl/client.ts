import "server-only";

import Firecrawl, {
  type BatchScrapeJob,
  type CrawlJob,
  type Document,
  type MapData,
  type ScrapeOptions,
} from "@mendable/firecrawl-js";

import { serverEnv } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";
import { chunk, mapWithConcurrency, withRetry } from "@/lib/async";
import {
  PACKAGE_EXTRACTION_PROMPT,
  PACKAGE_EXTRACTION_SCHEMA,
} from "@/scrapers/extraction-schema";

const log = createLogger("firecrawl");

/**
 * Ceiling on parallel work handed to Firecrawl. Exceeding the account's own
 * concurrency allowance does not go faster — the surplus requests come back as
 * rate-limit errors — so this is set from the plan rather than from ambition.
 * Free accounts allow 2.
 */
const FIRECRAWL_MAX_CONCURRENCY = serverEnv.firecrawlMaxConcurrency;

export interface FirecrawlUsage {
  requests: number;
  creditsUsed: number;
  pagesProcessed: number;
  errors: number;
}

export interface ScrapeAttemptResult {
  url: string;
  document?: Document;
  error?: string;
  /** Which rung of the failure ladder produced this result. */
  strategy: "PRIMARY" | "RETRY_ADJUSTED" | "INTERACTIVE" | "FAILED";
}

/** A Firecrawl error that will never succeed on retry (auth, quota, 404). */
function isTerminal(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /\b(401|403|404|402|invalid api key|unauthorized|payment required|insufficient credits)\b/i.test(
    message,
  );
}

/**
 * Firecrawl states its own cooldown in the rate-limit message ("please retry
 * after 57s"). That window is far longer than the default exponential backoff,
 * so without honouring it every attempt is spent inside a single window and the
 * request fails having never actually been retried.
 */
function rateLimitDelayMs(error: unknown): number | undefined {
  const message = error instanceof Error ? error.message : String(error);
  if (!/rate limit/i.test(message)) return undefined;
  const stated = /retry after (\d+)\s*s/i.exec(message);
  // A rate-limit error without a stated window still deserves a long pause.
  const seconds = stated ? Number(stated[1]) : 30;
  // A second of slack: retrying on the exact boundary tends to race the reset.
  return (seconds + 1) * 1000;
}

/** Retry policy shared by every Firecrawl call that can be rate limited. */
function retryPolicy(operation: string, url: string) {
  return {
    // Rate-limit windows are served one per attempt, so allow enough attempts
    // to outlast a couple of them.
    attempts: 4,
    baseDelayMs: 2000,
    shouldRetry: (error: unknown) => !isTerminal(error),
    delayForError: rateLimitDelayMs,
    onRetry: (error: unknown, attempt: number, delay: number) =>
      log.warn(`${operation} retry`, { url, attempt, delay, ...errorToPlain(error) }),
  };
}

/**
 * Thin, accounted wrapper around the Firecrawl SDK.
 *
 * Every provider goes through this class so that credit usage, request counts
 * and error counts are attributable per provider run, and so retry/backoff
 * policy lives in one place.
 */
export class FirecrawlGateway {
  private readonly client: Firecrawl;
  readonly usage: FirecrawlUsage = {
    requests: 0,
    creditsUsed: 0,
    pagesProcessed: 0,
    errors: 0,
  };

  constructor(client?: Firecrawl) {
    this.client =
      client ??
      new Firecrawl({
        apiKey: serverEnv.firecrawlApiKey,
        ...(serverEnv.firecrawlApiUrl ? { apiUrl: serverEnv.firecrawlApiUrl } : {}),
      });
  }

  private countRequest() {
    this.usage.requests += 1;
  }

  private countError() {
    this.usage.errors += 1;
  }

  private countPages(n: number, credits?: number) {
    this.usage.pagesProcessed += n;
    if (typeof credits === "number") this.usage.creditsUsed += credits;
  }

  // ---------------------------------------------------------------------------
  // Level 1 — Map: cheap URL discovery
  // ---------------------------------------------------------------------------

  async map(
    url: string,
    options: { limit?: number; search?: string; includeSubdomains?: boolean } = {},
  ): Promise<string[]> {
    this.countRequest();
    try {
      const data: MapData = await withRetry(
        () =>
          this.client.map(url, {
            limit: options.limit ?? 2000,
            sitemap: "include",
            ignoreQueryParameters: true,
            includeSubdomains: options.includeSubdomains ?? false,
            ...(options.search ? { search: options.search } : {}),
          }),
        retryPolicy("map", url),
      );
      const links = (data.links ?? []).map((link) => link.url).filter(Boolean);
      log.info("map complete", { url, links: links.length });
      return links;
    } catch (error) {
      this.countError();
      log.error("map failed", { url, ...errorToPlain(error) });
      return [];
    }
  }

  // ---------------------------------------------------------------------------
  // Level 2 — Crawl: scoped recursive discovery
  // ---------------------------------------------------------------------------

  async crawl(
    url: string,
    options: {
      limit?: number;
      includePaths?: string[];
      excludePaths?: string[];
      maxDiscoveryDepth?: number;
      timeoutSeconds?: number;
      /** When true the crawl also returns page content, not just links. */
      withContent?: boolean;
    } = {},
  ): Promise<{ urls: string[]; documents: Document[] }> {
    this.countRequest();
    try {
      const job: CrawlJob = await withRetry(
        () =>
          this.client.crawl(url, {
            limit: options.limit ?? 300,
            maxDiscoveryDepth: options.maxDiscoveryDepth ?? 3,
            sitemap: "include",
            ignoreQueryParameters: true,
            deduplicateSimilarURLs: true,
            crawlEntireDomain: false,
            allowExternalLinks: false,
            // Be a polite crawler: a daily run has no need to be fast.
            delay: 1,
            maxConcurrency: FIRECRAWL_MAX_CONCURRENCY,
            ...(options.includePaths?.length ? { includePaths: options.includePaths } : {}),
            ...(options.excludePaths?.length ? { excludePaths: options.excludePaths } : {}),
            scrapeOptions: options.withContent
              ? { formats: ["markdown", "links"], onlyMainContent: true }
              : { formats: ["links"], onlyMainContent: true },
            pollInterval: 3,
            timeout: options.timeoutSeconds ?? 600,
          }),
        retryPolicy("crawl", url),
      );

      this.countPages(job.completed ?? 0, job.creditsUsed);

      const documents = job.data ?? [];
      const urls = new Set<string>();
      for (const doc of documents) {
        const self = doc.metadata?.sourceURL ?? doc.metadata?.url;
        if (typeof self === "string") urls.add(self);
        for (const link of doc.links ?? []) urls.add(link);
      }

      log.info("crawl complete", {
        url,
        status: job.status,
        pages: job.completed,
        urls: urls.size,
      });
      return { urls: Array.from(urls), documents };
    } catch (error) {
      this.countError();
      log.error("crawl failed", { url, ...errorToPlain(error) });
      return { urls: [], documents: [] };
    }
  }

  // ---------------------------------------------------------------------------
  // Level 3 + 4 — Batch scrape with structured JSON extraction
  // ---------------------------------------------------------------------------

  /**
   * Preferred path for known product URLs. Batches are capped so that a single
   * failed job never costs a whole provider its run.
   */
  async batchScrapeProducts(
    urls: string[],
    options: {
      batchSize?: number;
      concurrency?: number;
      timeoutSeconds?: number;
      scrapeOptions?: Partial<ScrapeOptions>;
      includeHtml?: boolean;
    } = {},
  ): Promise<Map<string, Document>> {
    const results = new Map<string, Document>();
    if (urls.length === 0) return results;

    const batches = chunk(urls, options.batchSize ?? 50);

    const batchConcurrency = Math.min(options.concurrency ?? 2, FIRECRAWL_MAX_CONCURRENCY);

    await mapWithConcurrency(batches, batchConcurrency, async (batch) => {
      this.countRequest();
      try {
        const job: BatchScrapeJob = await withRetry(
          () =>
            this.client.batchScrape(batch as string[], {
              options: this.productScrapeOptions(options.includeHtml, options.scrapeOptions),
              maxConcurrency: FIRECRAWL_MAX_CONCURRENCY,
              ignoreInvalidURLs: true,
              pollInterval: 3,
              timeout: options.timeoutSeconds ?? 900,
            }),
          retryPolicy("batch scrape", batch[0] ?? ""),
        );

        this.countPages(job.completed ?? 0, job.creditsUsed);

        for (const doc of job.data ?? []) {
          const source = doc.metadata?.sourceURL ?? doc.metadata?.url;
          if (typeof source === "string") results.set(source, doc);
        }
      } catch (error) {
        this.countError();
        log.error("batch scrape failed", {
          batchSize: batch.length,
          first: batch[0],
          ...errorToPlain(error),
        });
        // Fall back to scraping this batch one URL at a time so a single bad
        // page cannot take the whole batch down with it.
        const individual = await mapWithConcurrency(batch, FIRECRAWL_MAX_CONCURRENCY, (url) =>
          this.scrapeWithLadder(url, options.includeHtml),
        );
        for (const result of individual) {
          if (result.document) results.set(result.url, result.document);
        }
      }
    });

    return results;
  }

  private productScrapeOptions(
    includeHtml?: boolean,
    overrides?: Partial<ScrapeOptions>,
  ): ScrapeOptions {
    return {
      formats: [
        "markdown",
        "links",
        ...(includeHtml ? (["rawHtml"] as const) : []),
        {
          type: "json",
          prompt: PACKAGE_EXTRACTION_PROMPT,
          schema: PACKAGE_EXTRACTION_SCHEMA as unknown as Record<string, unknown>,
        },
      ],
      onlyMainContent: false,
      timeout: 90_000,
      blockAds: true,
      ...overrides,
    };
  }

  // ---------------------------------------------------------------------------
  // Level 5 — single-page ladder, including client-side rendering
  // ---------------------------------------------------------------------------

  /**
   * The per-URL failure strategy:
   *   PRIMARY           → standard scrape
   *   RETRY_ADJUSTED    → longer wait, full page, stealth proxy
   *   INTERACTIVE       → wait + scroll actions for content behind lazy loading
   * A URL that fails all three is returned with an error; the provider run
   * continues regardless.
   */
  async scrapeWithLadder(url: string, includeHtml?: boolean): Promise<ScrapeAttemptResult> {
    const attempts: Array<{ strategy: ScrapeAttemptResult["strategy"]; options: ScrapeOptions }> = [
      {
        strategy: "PRIMARY",
        options: this.productScrapeOptions(includeHtml),
      },
      {
        strategy: "RETRY_ADJUSTED",
        options: this.productScrapeOptions(includeHtml, {
          waitFor: 5000,
          timeout: 120_000,
          proxy: "stealth",
          onlyMainContent: false,
        }),
      },
      {
        strategy: "INTERACTIVE",
        options: this.productScrapeOptions(includeHtml, {
          waitFor: 4000,
          timeout: 150_000,
          proxy: "stealth",
          actions: [
            { type: "wait", milliseconds: 3000 },
            { type: "scroll", direction: "down" },
            { type: "wait", milliseconds: 2000 },
            { type: "scroll", direction: "down" },
            { type: "wait", milliseconds: 2000 },
          ],
        }),
      },
    ];

    let lastError = "unknown error";

    for (const attempt of attempts) {
      this.countRequest();
      try {
        // Only rate limits are retried within a rung: a rejected request costs
        // no credits, while a page that genuinely failed to render is the next
        // rung's job, not something to pay for again at this one.
        const doc = await withRetry(() => this.client.scrape(url, attempt.options), {
          ...retryPolicy(`scrape ${attempt.strategy}`, url),
          shouldRetry: (error: unknown) => !isTerminal(error) && rateLimitDelayMs(error) != null,
        });
        this.countPages(1);
        if (this.documentIsUsable(doc)) {
          return { url, document: doc, strategy: attempt.strategy };
        }
        lastError = "document returned no usable content";
      } catch (error) {
        this.countError();
        lastError = errorToPlain(error).message;
        if (isTerminal(error)) {
          log.warn("scrape terminal failure", { url, error: lastError });
          return { url, error: lastError, strategy: "FAILED" };
        }
      }
    }

    log.warn("scrape ladder exhausted", { url, error: lastError });
    return { url, error: lastError, strategy: "FAILED" };
  }

  /** A page with neither markdown nor structured JSON gave us nothing to parse. */
  private documentIsUsable(doc: Document): boolean {
    const hasMarkdown = typeof doc.markdown === "string" && doc.markdown.trim().length > 200;
    const hasJson = doc.json != null && typeof doc.json === "object";
    return hasMarkdown || hasJson;
  }

  /**
   * Scrape a listing page for links only — much cheaper than a product scrape.
   *
   * `waitFor` is for listings that render their results client side: without it
   * the scrape returns the page shell and the provider looks empty.
   */
  async scrapeListing(url: string, options: { waitFor?: number } = {}): Promise<Document | undefined> {
    this.countRequest();
    try {
      const doc = await withRetry(
        () =>
          this.client.scrape(url, {
            formats: ["markdown", "links"],
            onlyMainContent: false,
            timeout: options.waitFor ? 120_000 : 60_000,
            blockAds: true,
            ...(options.waitFor ? { waitFor: options.waitFor } : {}),
          }),
        retryPolicy("listing scrape", url),
      );
      this.countPages(1);
      return doc;
    } catch (error) {
      this.countError();
      log.warn("listing scrape failed", { url, ...errorToPlain(error) });
      return undefined;
    }
  }
}

let cached: FirecrawlGateway | undefined;

/** Shared gateway. Usage counters are read and reset per provider run. */
export function getFirecrawl(): FirecrawlGateway {
  cached ??= new FirecrawlGateway();
  return cached;
}
