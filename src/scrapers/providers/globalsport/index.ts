import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * Global Sport — sports travel packages across several sports, including
 * motorsport and tennis where the "event" has a performer rather than two teams.
 */
export const globalsportConfig: ProviderConfig = {
  name: "globalsport",
  displayName: "Global Sport",
  displayNameHe: "גלובל ספורט",
  baseUrl: "https://www.globalsport.co.il",

  discoverySeeds: [
    "https://www.globalsport.co.il",
    "https://www.globalsport.co.il/packages",
    "https://www.globalsport.co.il/sport",
  ],
  includePatterns: ["/packages", "/sport", "/football", "/tennis", "/formula", "/nba", "/tickets"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/packages?\/[^/]+$/i, /\/tour\/[^/]+$/i, /\/event\/\d+/i],
  listingUrlPatterns: [/\/packages\/?$/i, /\/sport\/?$/i, /\/(football|tennis|formula|nba)\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 10,
  concurrency: 4,
  crawlLimit: 400,
  mapLimit: 2000,
  expectedProductTypes: ["FULL_PACKAGE", "HOSPITALITY", "FLIGHT_PLUS_TICKET"],

  implemented: false,
  notes: "Multi-sport catalogue; non-team events (F1, tennis) populate event.performer instead of teams.",
};

export class GlobalSportAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(globalsportConfig);
  }

  /**
   * For motorsport and tennis there is no home/away pair. Keep the event name as
   * the performer so the matching engine does not try to split a versus title
   * that does not exist.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    _raw: RawScrapeResult,
  ): NormalizedProduct {
    const sport = product.event.sport ?? "";
    const isNonTeam = /formula|f1|moto|tennis|טניס|פורמולה|מוטו/i.test(
      `${sport} ${product.event.competition ?? ""} ${product.title}`,
    );
    if (isNonTeam && !product.event.homeTeam && !product.event.performer) {
      product.event.performer = product.event.eventName;
    }
    return product;
  }
}
