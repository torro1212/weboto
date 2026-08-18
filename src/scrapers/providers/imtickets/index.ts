import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/** IMTickets — match tickets, frequently the cheapest ticket-only benchmark. */
export const imticketsConfig: ProviderConfig = {
  name: "imtickets",
  displayName: "IMTickets",
  displayNameHe: "איי אם טיקטס",
  baseUrl: "https://www.imtickets.co.il",

  discoverySeeds: [
    "https://www.imtickets.co.il",
    "https://www.imtickets.co.il/sport",
    "https://www.imtickets.co.il/football",
  ],
  includePatterns: ["/sport", "/football", "/tickets", "/event", "/team", "/league"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/event\/\d+/i, /\/tickets?\/\d+/i, /\/tickets?\/[a-z0-9-]+\/[a-z0-9-]+$/i],
  listingUrlPatterns: [/\/sport\/?$/i, /\/football\/?$/i, /\/league\//i, /\/team\//i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 20,
  concurrency: 5,
  crawlLimit: 500,
  mapLimit: 2500,
  expectedProductTypes: ["TICKET_ONLY", "HOSPITALITY"],

  implemented: false,
  notes: "Ticket-only inventory.",
};

export class ImTicketsAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(imticketsConfig);
  }

  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    const text = `${product.title} ${raw.markdown ?? ""}`;
    const hasTravel = product.flight?.included === true || product.hotel?.included === true;
    if (!hasTravel && product.productType === "OTHER") {
      product.productType = /hospitality|אירוח|vip/i.test(text) ? "HOSPITALITY" : "TICKET_ONLY";
    }
    if (product.pricing.priceBasis === "UNKNOWN" && product.productType === "TICKET_ONLY") {
      product.pricing.priceBasis = "PER_TICKET";
      product.fieldConfidence["pricing.priceBasis"] = "MEDIUM";
    }
    return product;
  }
}
