import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * Arena Tickets — packages built around a match, typically quoted per person
 * with an explicit nights count.
 */
export const arenaConfig: ProviderConfig = {
  name: "arena",
  displayName: "Arena Tickets",
  displayNameHe: "ארנה טיקטס",
  baseUrl: "https://www.arenatickets.co.il",

  discoverySeeds: [
    "https://www.arenatickets.co.il",
    "https://www.arenatickets.co.il/packages",
    "https://www.arenatickets.co.il/sport",
  ],
  includePatterns: ["/packages", "/sport", "/tickets", "/match", "/league", "/team"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/packages?\/[^/]+$/i, /\/match\/[^/]+$/i, /\/tickets?\/[^/]+\/[^/]+$/i],
  listingUrlPatterns: [/\/league\//i, /\/team\//i, /\/packages\/?$/i, /\/sport\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 10,
  concurrency: 5,
  crawlLimit: 400,
  mapLimit: 2000,
  expectedProductTypes: ["FULL_PACKAGE", "HOTEL_PLUS_TICKET", "TICKET_ONLY"],

  implemented: false,
  notes: "Confirm package URL shape and the nights wording on the first live run.",
};

export class ArenaAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(arenaConfig);
  }

  /**
   * Arena states the trip length as "5 ימים / 4 לילות". When the extraction only
   * captured days, derive nights from the same phrase rather than guessing.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    if (product.travel.nights == null) {
      const match = `${product.title} ${raw.markdown ?? ""}`.match(/(\d{1,2})\s*לילות/);
      if (match?.[1]) {
        product.travel.nights = Number(match[1]);
        product.travel.nightsSource = "SOURCE";
      }
    }
    return product;
  }
}
