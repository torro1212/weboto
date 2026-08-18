import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * Goalzo — a football-travel specialist. The catalogue is organised by league
 * and by club, so team pages are treated as listings worth following.
 */
export const goalzoConfig: ProviderConfig = {
  name: "goalzo",
  displayName: "Goalzo",
  displayNameHe: "גולזו",
  baseUrl: "https://www.goalzo.co.il",

  discoverySeeds: [
    "https://www.goalzo.co.il",
    "https://www.goalzo.co.il/packages",
    "https://www.goalzo.co.il/football",
  ],
  includePatterns: ["/packages", "/football", "/team", "/league", "/match", "/tickets"],
  excludePatterns: ["/blog", "/about", "/terms", "/faq", "/contact", "/cart", "/checkout", "/login"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [
    /\/packages?\/[^/]+$/i,
    /\/match(?:es)?\/[^/]+$/i,
    /\/tickets?\/[^/]+\/[^/]+$/i,
    /\/p\/\d+/i,
  ],
  listingUrlPatterns: [/\/league\//i, /\/team\//i, /\/football\/?$/i, /\/packages\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 15,
  concurrency: 5,
  crawlLimit: 400,
  mapLimit: 2000,
  expectedProductTypes: ["FULL_PACKAGE", "FLIGHT_PLUS_TICKET", "HOTEL_PLUS_TICKET", "TICKET_ONLY"],

  implemented: false,
  notes: "URL patterns inferred from Goalzo's public structure; confirm against a live discovery run.",
};

export class GoalzoAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(goalzoConfig);
  }

  /**
   * Goalzo prices football packages in euros and prints the ticket category in
   * the package title ("חבילה לברצלונה - CAT 3"). When structured extraction
   * misses it, recover it from the title rather than leaving the field empty.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    if (product.ticket && !product.ticket.category) {
      // No leading `\b`: it is ASCII-only and would never match before "קטגוריה".
      const fromTitle = product.title.match(/(?:CAT|קטגוריה)\s*\.?\s*(\d{1,2}[A-Za-z]?)\b/i);
      if (fromTitle?.[0]) {
        product.ticket.category = fromTitle[0].trim();
        product.ticket.categoryNumber = fromTitle[1]?.toUpperCase();
        product.fieldConfidence["ticket.category"] = "MEDIUM";
      }
    }

    // A Goalzo listing that mentions neither flight nor hotel is a bare ticket.
    const text = `${product.title} ${raw.markdown ?? ""}`;
    if (
      product.productType === "OTHER" &&
      /כרטיס(?:ים)?\s*למשחק/.test(text) &&
      !/טיסה|מלון/.test(text)
    ) {
      product.productType = "TICKET_ONLY";
    }

    return product;
  }
}
