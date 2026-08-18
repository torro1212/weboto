import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import type { DiscoveredUrl, DiscoveryContext, ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * ISSTA links every result through a redirector:
 *   /loader.aspx?url=/sport/details?sid=3&vid=15&pid=7771&...
 * The inner target is what we want, and it is embedded unencoded, so it is
 * lifted out by pattern rather than by query parsing.
 */
function unwrapLoader(url: string): string {
  const inner = /[?&]url=(\/sport\/details\?[^\s"']+)/i.exec(url);
  if (!inner?.[1]) return url;
  return new URL(inner[1], "https://www.issta.co.il").toString();
}

/**
 * A package is identified by its `pid`. The rest of the query string — the
 * departure airport, the date, and a per-session `seid` — varies between
 * searches for what is the same product, so it cannot take part in identity.
 */
function isstaProductId(url: string): string | undefined {
  try {
    return new URL(unwrapLoader(url)).searchParams.get("pid") ?? undefined;
  } catch {
    return undefined;
  }
}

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

  // /sport/results with no filters applied lists the whole catalogue, which is
  // the only page on the site that leads to individual packages. The category
  // pages under /sportcategory are editorial: they carry a search form and
  // marketing copy, and link to no products at all.
  discoverySeeds: ["https://www.issta.co.il/sport/results"],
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

  // A package is always /sport/details?…&pid=…, reached either directly or via
  // the loader redirect. Patterns anchored on path segments alone are not
  // enough here, and a loose /sport/<x>/<digits> rule additionally matches
  // image paths like /resources/.../Sport/marathon/190X190/….webp.
  productUrlPatterns: [/\/sport\/details\?/i, /[?&]url=\/sport\/details\?/i],
  listingUrlPatterns: [/\/sport\/results/i, /\/sportcategory/i],
  productIdFromUrl: isstaProductId,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",
  // Detail pages fetch the package after load, same as the results grid.
  productWaitForMs: 9000,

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
   * The results grid is rendered client side after the search runs, so neither
   * Map nor Crawl sees a single package: both read the server-rendered shell.
   * Discovery therefore rests entirely on scraping the results page with a wait
   * for the grid to populate, and reading the package links out of it.
   */
  protected override async extraDiscovery(_ctx: DiscoveryContext): Promise<DiscoveredUrl[]> {
    const found = new Map<string, DiscoveredUrl>();
    const now = new Date().toISOString();

    for (const seed of this.config.discoverySeeds) {
      const doc = await this.firecrawl.scrapeListing(seed, { waitFor: 9000 });
      if (!doc) continue;

      for (const link of doc.links ?? []) {
        if (!/\/sport\/details\?/i.test(link)) continue;
        const url = unwrapLoader(link);
        const pid = isstaProductId(url);
        // Without a pid there is no stable identity to track this product by
        // across runs, so it is not worth the scrape.
        if (!pid || found.has(pid)) continue;
        found.set(pid, {
          provider: this.provider,
          url,
          canonicalUrl: url,
          urlType: "PACKAGE",
          discoverySource: "CATEGORY_PAGE",
          discoveredAt: now,
        });
      }
    }

    this.log.info("issta results discovery", { packages: found.size });
    return Array.from(found.values());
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
