import type {
  DiscoverySource,
  ExtractionMethod,
  NormalizedProduct,
  ProviderName,
  UrlType,
} from "@/domain/types";

export interface DiscoveredUrl {
  provider: ProviderName;
  url: string;
  canonicalUrl: string;
  urlType: UrlType;
  discoverySource: DiscoverySource;
  possibleProductId?: string;
  discoveredAt: string;
}

export interface RawScrapeResult {
  provider: ProviderName;
  sourceUrl: string;
  canonicalUrl: string;
  fetchedAt: string;
  httpStatus?: number;
  markdown?: string;
  html?: string;
  structuredJson?: unknown;
  firecrawlMetadata?: unknown;
  extractionMethod: ExtractionMethod;
  extractionVersion: string;
  contentHash?: string;
  /** Populated when the page could not be retrieved. Never throws the whole provider. */
  error?: string;
  /** True when a Playwright fallback produced this result. */
  usedFallback?: boolean;
  /** Set by persistence once the raw row exists. */
  rawRecordId?: string;
}

export interface ValidationIssue {
  level: "ERROR" | "WARNING";
  code: string;
  field?: string;
  message: string;
  sourceUrl?: string;
}

export interface ValidationResult {
  /** Products that passed validation and may be persisted. */
  valid: NormalizedProduct[];
  /** Products rejected outright — an ERROR-level issue was raised. */
  rejected: Array<{ product: NormalizedProduct; issues: ValidationIssue[] }>;
  issues: ValidationIssue[];
}

/**
 * Per-provider configuration. Everything site-specific lives here or in the
 * adapter; nothing downstream of the adapter knows how a given site is built.
 */
export interface ProviderConfig {
  name: ProviderName;
  displayName: string;
  displayNameHe: string;
  baseUrl: string;
  isBenchmark?: boolean;

  discoverySeeds: string[];
  includePatterns?: string[];
  excludePatterns?: string[];
  discoveryMode: "MAP" | "CRAWL" | "HYBRID";

  /** Regexes that identify a product/package detail URL. */
  productUrlPatterns: RegExp[];
  /** Regexes that identify a listing/category URL worth crawling further. */
  listingUrlPatterns?: RegExp[];
  /** Extracts the site's own product id from a URL, when it exposes one. */
  productIdFromUrl?: (url: string) => string | undefined;

  preferredExtraction: "FIRECRAWL_JSON" | "FIRECRAWL_MARKDOWN" | "CUSTOM_PARSER";
  fallback: "PLAYWRIGHT" | "NONE";

  /**
   * Milliseconds to let a product page finish rendering before it is read.
   * Needed by sites that fetch the package itself client side, where scraping
   * immediately captures a shell with no price in it.
   */
  productWaitForMs?: number;

  /** Anomaly detection floor. A run below this is flagged, not treated as removals. */
  expectedMinProducts?: number;
  concurrency: number;
  crawlLimit: number;
  mapLimit: number;

  /** The product types this site actually sells; used to sanity check output. */
  expectedProductTypes: NormalizedProduct["productType"][];

  /** Set false until the adapter has been validated against the live site. */
  implemented: boolean;
  /** Human-readable note surfaced in the admin screen. */
  notes?: string;
}

export interface DiscoveryContext {
  runId?: string;
  /** URLs already known for this provider, so daily runs can refresh them cheaply. */
  knownProductUrls?: string[];
  /** Hard cap for this run, used by the admin "run now" button. */
  maxUrls?: number;
  signal?: AbortSignal;
}

export interface ScrapeContext {
  runId?: string;
  signal?: AbortSignal;
}

/**
 * Every provider implements this. The pipeline never branches on provider name.
 */
export interface ProviderAdapter {
  readonly provider: ProviderName;
  readonly config: ProviderConfig;

  discover(ctx?: DiscoveryContext): Promise<DiscoveredUrl[]>;
  scrape(urls: DiscoveredUrl[], ctx?: ScrapeContext): Promise<RawScrapeResult[]>;
  normalize(raw: RawScrapeResult[]): Promise<NormalizedProduct[]>;
  validate(products: NormalizedProduct[]): Promise<ValidationResult>;
}

/** Usage/telemetry accumulated while a provider runs. */
export interface ProviderRunStats {
  urlsDiscovered: number;
  urlsScraped: number;
  productsParsed: number;
  parseErrors: number;
  firecrawlErrors: number;
  playwrightFallbacks: number;
  creditsUsed: number;
  requestsMade: number;
  pagesProcessed: number;
}

export function emptyRunStats(): ProviderRunStats {
  return {
    urlsDiscovered: 0,
    urlsScraped: 0,
    productsParsed: 0,
    parseErrors: 0,
    firecrawlErrors: 0,
    playwrightFallbacks: 0,
    creditsUsed: 0,
    requestsMade: 0,
    pagesProcessed: 0,
  };
}
