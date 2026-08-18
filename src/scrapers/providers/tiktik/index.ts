import "server-only";

import type { NormalizedProduct } from "@/domain/types";
import { BaseFirecrawlAdapter } from "@/scrapers/base/adapter";
import { numericIdFromUrl } from "@/scrapers/base/url";
import type { DiscoveredUrl, ProviderConfig, RawScrapeResult } from "@/scrapers/types";
import type { PlaywrightFetchOptions } from "@/scrapers/playwright/fallback";

/**
 * TikTik — sports packages and event tickets. The catalogue is rendered
 * client-side on some listing routes, so this provider keeps the Playwright
 * fallback enabled and asks it to scroll for lazily-loaded cards.
 */
export const tiktikConfig: ProviderConfig = {
  name: "tiktik",
  displayName: "TikTik",
  displayNameHe: "טיקטיק",
  baseUrl: "https://www.tiktik-online.co.il",

  discoverySeeds: [
    "https://www.tiktik-online.co.il",
    "https://www.tiktik-online.co.il/sport",
    "https://www.tiktik-online.co.il/packages",
  ],
  includePatterns: ["/sport", "/packages", "/event", "/tickets", "/football", "/basketball"],
  excludePatterns: ["/blog", "/about", "/terms", "/contact", "/cart", "/checkout", "/login", "/account"],
  discoveryMode: "HYBRID",

  productUrlPatterns: [
    /\/event\/\d+/i,
    /\/packages?\/\d+/i,
    /\/sport\/[^/]+\/\d+/i,
    /\/tickets?\/\d+/i,
  ],
  listingUrlPatterns: [/\/sport\/?$/i, /\/packages\/?$/i, /\/sport\/[a-z-]+\/?$/i],
  productIdFromUrl: numericIdFromUrl,

  preferredExtraction: "FIRECRAWL_JSON",
  fallback: "PLAYWRIGHT",

  expectedMinProducts: 15,
  concurrency: 4,
  crawlLimit: 400,
  mapLimit: 2000,
  expectedProductTypes: ["FULL_PACKAGE", "TICKET_ONLY", "FLIGHT_PLUS_TICKET"],

  implemented: false,
  notes:
    "Some TikTik listings render client-side. Playwright fallback is enabled with auto-scroll; confirm which routes need it during the first live run.",
};

export class TiktikAdapter extends BaseFirecrawlAdapter {
  constructor() {
    super(tiktikConfig);
  }

  protected override playwrightOptionsFor(_entry: DiscoveredUrl): PlaywrightFetchOptions {
    return { autoScroll: true, waitMs: 3500, timeoutMs: 60_000 };
  }

  protected override refineProduct(
    product: NormalizedProduct,
    raw: RawScrapeResult,
  ): NormalizedProduct {
    const text = `${product.title} ${raw.markdown ?? ""}`;

    // TikTik sells both packages and bare tickets from the same template; the
    // distinguishing wording is in the inclusions block.
    if (product.productType === "OTHER") {
      if (/כולל\s*טיסה/.test(text) && /כולל\s*מלון|כולל\s*לינה/.test(text)) {
        product.productType = "FULL_PACKAGE";
      } else if (/כרטיס\s*בלבד|ללא\s*טיסה/.test(text)) {
        product.productType = "TICKET_ONLY";
      }
    }

    // Prices shown in shekels on this site are frequently "from" prices.
    if (product.pricing.currency === "ILS" && /החל\s*מ/.test(text)) {
      product.pricing.isFromPrice = true;
    }

    return product;
  }
}
