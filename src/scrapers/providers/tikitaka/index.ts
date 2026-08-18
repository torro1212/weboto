import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { slugFromUrl } from "@/scrapers/base/url";
import type { ProviderConfig, RawScrapeResult } from "@/scrapers/types";

/**
 * TikiTaka (ti-ki.com) — football travel packages. Product URLs are slug-based
 * rather than numeric, so identity falls back to the canonical URL.
 */
export const tikitakaConfig: ProviderConfig = {
  name: "tikitaka",
  displayName: "TikiTaka",
  displayNameHe: "טיקי טאקה",
  baseUrl: "https://www.ti-ki.com",

  discoverySeeds: [
    "https://www.ti-ki.com",
    "https://www.ti-ki.com/packages",
    "https://www.ti-ki.com/football",
  ],
  includePatterns: ["/packages", "/football", "/match", "/tickets", "/team", "/league"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [/\/packages?\/[a-z0-9-]+$/i, /\/match\/[a-z0-9-]+$/i, /\/trip\/[a-z0-9-]+$/i],
  listingUrlPatterns: [/\/packages\/?$/i, /\/football\/?$/i, /\/league\//i, /\/team\//i],
  productIdFromUrl: slugFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 8,
  concurrency: 4,
  crawlLimit: 300,
  mapLimit: 1500,
  expectedProductTypes: ["FULL_PACKAGE", "HOTEL_PLUS_TICKET"],

  implemented: false,
  notes: "Slug-based product URLs; identity relies on the canonical URL rather than a numeric id.",
};

export class TikiTakaAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(tikitakaConfig);
  }

  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    // TikiTaka lists hotel choices as a bulleted block; when extraction returned
    // a single hotel but the page offers several, flag it rather than pretending
    // the first is the only option.
    const markdown = raw.markdown ?? "";
    const hotelMentions = markdown.match(/מלון\s+[^\n]{3,60}/g)?.length ?? 0;
    if (product.hotel && (product.hotel.options?.length ?? 0) <= 1 && hotelMentions > 2) {
      product.extras["hotelOptionsSuspected"] = hotelMentions;
      product.fieldConfidence["hotel.name"] = "LOW";
    }
    return product;
  }
}
