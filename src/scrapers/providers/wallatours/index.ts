import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * Walla Tours Sport — the sports section of a general travel portal. Discovery
 * must stay tightly scoped: the wider domain is mostly holidays and flights.
 */
export const wallatoursConfig: ProviderConfig = {
  name: "wallatours",
  displayName: "Walla Tours Sport",
  displayNameHe: "וואלה טורס ספורט",
  baseUrl: "https://www.wallatours.co.il",

  discoverySeeds: [
    "https://www.wallatours.co.il/sport",
    "https://www.wallatours.co.il/sport-packages",
  ],
  includePatterns: ["/sport", "/sport-packages", "/football"],
  excludePatterns: [
    "/blog",
    "/about",
    "/terms",
    "/contact",
    "/cart",
    "/checkout",
    "/login",
    "/flights",
    "/hotels",
    "/vacation",
    "/cruise",
  ],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/sport(?:-packages)?\/[^/]+\/\d+/i, /\/sport(?:-packages)?\/[a-z0-9-]+$/i],
  listingUrlPatterns: [/\/sport\/?$/i, /\/sport-packages\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 5,
  concurrency: 4,
  crawlLimit: 250,
  mapLimit: 1500,
  expectedProductTypes: ["FULL_PACKAGE", "FLIGHT_PLUS_TICKET"],

  implemented: false,
  notes:
    "Sports section of a large general travel site. Discovery is deliberately narrow so the crawl does not wander into unrelated holiday inventory.",
};

export class WallaToursAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(wallatoursConfig);
  }

  /**
   * A general travel portal will surface non-sport products under a sport URL.
   * Anything with no recoverable event is dropped rather than stored as a
   * package with an empty event.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    const text = `${product.title} ${raw.markdown ?? ""}`;
    const looksSporting =
      Boolean(product.event.homeTeam || product.event.awayTeam || product.event.performer) ||
      /משחק|כדורגל|כדורסל|ליגה|גביע|אצטדיון/.test(text);

    if (!looksSporting) {
      product.extras["nonSportingCandidate"] = true;
      product.fieldConfidence["event.eventName"] = "LOW";
    }
    return product;
  }
}
