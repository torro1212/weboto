import { describe, expect, it } from "vitest";

import { reconcile, validateProduct, validateProducts } from "@/domain/validation";
import type { DataConflict, NormalizedProduct } from "@/domain/types";

function makeProduct(overrides: Partial<NormalizedProduct> = {}): NormalizedProduct {
  return {
    provider: "issta",
    sourceUrl: "https://www.issta.co.il/sportpackages/1",
    canonicalUrl: "https://issta.co.il/sportpackages/1",
    productType: "FULL_PACKAGE",
    title: "ברצלונה – ריאל מדריד",
    event: { eventName: "ברצלונה – ריאל מדריד", eventDate: "2026-10-25" },
    travel: { departureDate: "2026-10-23", returnDate: "2026-10-26", nights: 3 },
    pricing: { price: 2049, currency: "EUR", priceBasis: "PER_PERSON", isFromPrice: false },
    availability: { status: "AVAILABLE" },
    extras: {},
    fieldConfidence: {},
    dataConflicts: [],
    scrapedAt: "2026-08-18T07:00:00.000Z",
    rawRecordId: "raw-1",
    extractionVersion: "test",
    extractionMethod: "FIRECRAWL_JSON",
    ...overrides,
  };
}

describe("validation", () => {
  it("accepts a well-formed product", () => {
    expect(validateProduct(makeProduct()).filter((issue) => issue.level === "ERROR")).toHaveLength(0);
  });

  it("rejects a non-positive price", () => {
    const issues = validateProduct(
      makeProduct({ pricing: { price: 0, currency: "EUR", priceBasis: "PER_PERSON" } }),
    );
    expect(issues.some((issue) => issue.code === "INVALID_PRICE" && issue.level === "ERROR")).toBe(true);
  });

  it("rejects a return date before departure", () => {
    const issues = validateProduct(
      makeProduct({ travel: { departureDate: "2026-10-26", returnDate: "2026-10-23" } }),
    );
    expect(issues.some((issue) => issue.code === "RETURN_BEFORE_DEPARTURE")).toBe(true);
  });

  it("keeps a product with a missing price but warns", () => {
    const product = makeProduct({ pricing: { priceBasis: "UNKNOWN" } });
    const issues = validateProduct(product);
    expect(issues.some((issue) => issue.code === "MISSING_PRICE" && issue.level === "WARNING")).toBe(true);
    expect(issues.some((issue) => issue.level === "ERROR")).toBe(false);
  });

  it("warns rather than fails when a per-couple price appears", () => {
    const issues = validateProduct(
      makeProduct({ pricing: { price: 3800, currency: "EUR", priceBasis: "PER_COUPLE" } }),
    );
    expect(issues.some((issue) => issue.code === "PER_COUPLE_BASIS")).toBe(true);
    expect(issues.some((issue) => issue.level === "ERROR")).toBe(false);
  });

  it("separates valid from rejected products", () => {
    const result = validateProducts([
      makeProduct(),
      makeProduct({ pricing: { price: -5, currency: "EUR", priceBasis: "PER_PERSON" } }),
    ]);
    expect(result.valid).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
  });

  it("surfaces source self-contradictions as warnings", () => {
    const issues = validateProduct(
      makeProduct({ dataConflicts: [{ field: "ticket.category", values: ["CAT 3", "CAT 4"] }] }),
    );
    expect(issues.some((issue) => issue.code === "DATA_CONFLICT")).toBe(true);
  });
});

describe("reconcile", () => {
  it("returns the single agreed value", () => {
    const conflicts: DataConflict[] = [];
    expect(reconcile("ticket.category", ["CAT 3", "CAT 3", undefined], conflicts)).toBe("CAT 3");
    expect(conflicts).toHaveLength(0);
  });

  it("records a conflict and picks nothing when sources disagree", () => {
    const conflicts: DataConflict[] = [];
    const value = reconcile("ticket.category", ["CAT 3", "CAT 4"], conflicts);
    expect(value).toBeUndefined();
    expect(conflicts[0]?.values).toEqual(["CAT 3", "CAT 4"]);
  });

  it("returns undefined when nothing was observed", () => {
    const conflicts: DataConflict[] = [];
    expect(reconcile("hotel.name", [undefined, undefined], conflicts)).toBeUndefined();
    expect(conflicts).toHaveLength(0);
  });
});
