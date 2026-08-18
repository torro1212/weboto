import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { DiscoveredUrl, DiscoveryContext, ProviderConfig, RawScrapeResult } from "@/scrapers/types";
import { collectLinks } from "@/scrapers/base/url";
import { mapWithConcurrency } from "@/lib/async";

/**
 * ISSTA Sport — the benchmark provider.
 *
 * ISSTA is a large general travel agency whose sports catalogue sits under a
 * sports section rather than at the site root, so discovery is scoped rather
 * than crawling the whole domain (which would be mostly flights and holidays).
 */
export const isstaConfig: ProviderConfig = {
  name: "issta",
  displayName: "ISSTA Sport",
  displayNameHe: "איסתא ספורט",
  baseUrl: "https://www.issta.co.il",
  isBenchmark: true,

  discoverySeeds: [
    "https://www.issta.co.il/sport",
    "https://www.issta.co.il/sportcategory",
    "https://www.issta.co.il/sportpackages",
  ],
  includePatterns: ["/sport", "/sportcategory", "/sportpackages", "/package"],
  excludePatterns: [
    "/blog",
    "/articles",
    "/about",
    "/terms",
    "/privacy",
    "/contact",
    "/login",
    "/cart",
    "/checkout",
    "/search",
  ],
  discoveryMode: "HYBRID",

  productUrlPatterns: [
    /\/sportpackages?\/[^/]+/i,
    /\/sport\/[^/]+\/\d+/i,
    /\/package\/\d+/i,
    /\/sport[^/]*\/.*\bpkg\b/i,
  ],
  listingUrlPatterns: [/\/sportcategory/i, /\/sport\/?$/i, /\/sport\/[a-z-]+\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 20,
  concurrency: 6,
  crawlLimit: 500,
  mapLimit: 3000,
  expectedProductTypes: ["FULL_PACKAGE", "FLIGHT_PLUS_TICKET", "HOTEL_PLUS_TICKET", "HOSPITALITY"],

  implemented: false,
  notes:
    "Adapter written against ISSTA's public sports section. URL patterns and the expected product floor must be confirmed against a live run before this is marked implemented.",
};

export class IsstaAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(isstaConfig);
  }

  /**
   * ISSTA paginates its sports category listings. Map/Crawl reach page one
   * reliably; the remaining pages are walked explicitly so we do not stop after
   * the first page of a category.
   */
  protected override async extraDiscovery(ctx: DiscoveryContext): Promise<DiscoveredUrl[]> {
    const found: DiscoveredUrl[] = [];
    const now = new Date().toISOString();
    const maxPages = ctx.maxUrls != null ? 3 : 12;

    await mapWithConcurrency(this.config.discoverySeeds, 2, async (seed) => {
      for (let page = 2; page <= maxPages; page++) {
        const url = `${seed}?page=${page}`;
        const doc = await this.firecrawl.scrapeListing(url);
        if (!doc?.markdown) break;

        const links = collectLinks(doc.links, doc.markdown, this.config.baseUrl).filter((link) =>
          this.config.productUrlPatterns.some((pattern) => pattern.test(link)),
        );
        // An empty page means we walked past the end of the listing.
        if (links.length === 0) break;

        for (const link of links) {
          found.push({
            provider: this.provider,
            url: link,
            canonicalUrl: link,
            urlType: "PACKAGE",
            discoverySource: "PAGINATION",
            discoveredAt: now,
          });
        }
      }
    });

    return found;
  }

  /**
   * ISSTA quotes sports packages per person in a shared double room and says so
   * in body copy rather than in a structured field, so the basis is recovered
   * from the page text when extraction left it UNKNOWN.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    const text = `${product.title} ${raw.markdown ?? ""}`;

    if (product.pricing.priceBasis === "UNKNOWN" && /לאדם\s*בחדר\s*זוגי|לאדם\s*בזוגי/.test(text)) {
      product.pricing.priceBasis = "PER_PERSON";
      product.pricing.occupancy ??= "TWO_ADULTS_SHARED_ROOM";
      product.fieldConfidence["pricing.priceBasis"] = "MEDIUM";
    }

    // ISSTA labels club-sourced tickets in Hebrew; the generic detector only
    // covers the English wording.
    if (product.ticket && product.ticket.official == null && /כרטיס\s*רשמי/.test(text)) {
      product.ticket.official = true;
    }

    return product;
  }
}
