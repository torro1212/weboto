import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * LiveTickets — predominantly a ticket marketplace. Its inventory is large and
 * almost entirely TICKET_ONLY, which the dashboard keeps in a separate section
 * from travel packages.
 */
export const liveticketsConfig: ProviderConfig = {
  name: "livetickets",
  displayName: "LiveTickets",
  displayNameHe: "לייב טיקטס",
  baseUrl: "https://www.livetickets.co.il",

  discoverySeeds: [
    "https://www.livetickets.co.il",
    "https://www.livetickets.co.il/sport",
    "https://www.livetickets.co.il/football",
  ],
  includePatterns: ["/sport", "/football", "/basketball", "/tickets", "/event", "/team", "/league"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login", "/account"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/event\/\d+/i, /\/tickets?\/\d+/i, /\/tickets?\/[a-z0-9-]+\/[a-z0-9-]+$/i],
  listingUrlPatterns: [/\/sport\/?$/i, /\/football\/?$/i, /\/league\//i, /\/team\//i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  // Ticket marketplaces carry far more SKUs than package sellers.
  expectedMinProducts: 50,
  concurrency: 6,
  crawlLimit: 800,
  mapLimit: 4000,
  expectedProductTypes: ["TICKET_ONLY", "HOSPITALITY"],

  implemented: false,
  notes: "High-volume ticket inventory. Expect TICKET_ONLY products; these are never compared against packages.",
};

export class LiveTicketsAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(liveticketsConfig);
  }

  /**
   * This site sells tickets, not travel. Anything that leaves the generic
   * classifier as OTHER without any travel signal is a bare ticket here.
   */
  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    const text = `${product.title} ${raw.markdown ?? ""}`;
    const hasTravel = product.flight?.included === true || product.hotel?.included === true;

    if (!hasTravel && (product.productType === "OTHER" || product.productType === "FULL_PACKAGE")) {
      product.productType = /hospitality|אירוח|vip/i.test(text) ? "HOSPITALITY" : "TICKET_ONLY";
    }
    if (product.pricing.priceBasis === "UNKNOWN" && product.productType === "TICKET_ONLY") {
      product.pricing.priceBasis = "PER_TICKET";
      product.fieldConfidence["pricing.priceBasis"] = "MEDIUM";
    }
    return product;
  }
}
