import { createHash } from "node:crypto";

import type { NormalizedProduct } from "@/domain/types";
import { slugify } from "@/domain/normalize/text";

/**
 * Product identity across daily runs.
 *
 * Preference order:
 *   1. the provider's own product id — the only truly stable handle
 *   2. the canonical product URL
 *   3. a deterministic fingerprint of the package's defining attributes
 *
 * Price is deliberately excluded from every branch. A package whose price moved
 * from €1,999 to €2,049 is the same package; treating it as new would destroy
 * its price history and produce a phantom "removed" plus a phantom "new".
 */
export function buildFingerprint(product: NormalizedProduct): string {
  if (product.sourceProductId) {
    return `id:${slugify(product.sourceProductId)}`;
  }
  if (product.canonicalUrl) {
    return `url:${hash(product.canonicalUrl)}`;
  }

  const parts = [
    product.provider,
    product.productType,
    product.event.eventName,
    product.event.eventDate ?? "",
    product.travel.departureDate ?? "",
    product.travel.returnDate ?? "",
    // The default ticket category distinguishes two otherwise identical
    // packages sold at different seating levels.
    product.ticket?.category ?? product.ticket?.normalizedArea ?? "",
    product.hotel?.name ?? "",
    String(product.travel.nights ?? ""),
  ];

  return `fp:${hash(parts.join("|"))}`;
}

function hash(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 32);
}

/**
 * Two products from the same provider that share a fingerprint are the same
 * product. Within one scrape run, duplicates are collapsed onto whichever
 * record carries the most information, so a product listed under two categories
 * does not become two rows.
 */
export function dedupeByFingerprint(
  products: NormalizedProduct[],
): Array<NormalizedProduct & { fingerprint: string }> {
  const byFingerprint = new Map<string, NormalizedProduct & { fingerprint: string }>();

  for (const product of products) {
    const fingerprint = buildFingerprint(product);
    const withKey = { ...product, fingerprint };
    const existing = byFingerprint.get(fingerprint);
    if (!existing || informationScore(withKey) > informationScore(existing)) {
      byFingerprint.set(fingerprint, withKey);
    }
  }

  return Array.from(byFingerprint.values());
}

/** Counts populated high-value fields, used only to pick between duplicates. */
function informationScore(product: NormalizedProduct): number {
  let score = 0;
  if (product.pricing.price != null) score += 3;
  if (product.pricing.currency) score += 1;
  if (product.event.eventDate) score += 2;
  if (product.travel.departureDate) score += 1;
  if (product.travel.returnDate) score += 1;
  if (product.ticket?.category) score += 2;
  if (product.hotel?.name) score += 2;
  if (product.flight?.airline) score += 1;
  score += product.ticket?.options?.length ?? 0;
  score += product.hotel?.options?.length ?? 0;
  score += Object.keys(product.extras).length;
  return score;
}
