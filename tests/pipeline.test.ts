import { describe, expect, it } from "vitest";

import { buildFingerprint, dedupeByFingerprint } from "@/pipeline/identity";
import { decideRemoval, detectChanges, type ProductState } from "@/pipeline/changes";
import { assessProviderRun, baselineFromHistory, overallRunStatus } from "@/pipeline/health";
import type { NormalizedProduct } from "@/domain/types";

function makeProduct(overrides: Partial<NormalizedProduct> = {}): NormalizedProduct {
  return {
    provider: "issta",
    sourceUrl: "https://www.issta.co.il/sportpackages/barcelona-real",
    canonicalUrl: "https://issta.co.il/sportpackages/barcelona-real",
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

function makeState(overrides: Partial<ProductState> = {}): ProductState {
  return {
    price: 2049,
    currency: "EUR",
    availabilityStatus: "AVAILABLE",
    ticketCategory: "CAT 3",
    hotelName: "Hotel Barcelona Center",
    flightAirline: "Wizz Air",
    departureDate: "2026-10-23",
    returnDate: "2026-10-26",
    nights: 3,
    ...overrides,
  };
}

describe("product identity", () => {
  it("prefers the provider's own product id", () => {
    const fingerprint = buildFingerprint(makeProduct({ sourceProductId: "7769" }));
    expect(fingerprint).toBe("id:7769");
  });

  it("never changes when only the price changes", () => {
    const before = buildFingerprint(makeProduct({ sourceProductId: "7769" }));
    const after = buildFingerprint(
      makeProduct({
        sourceProductId: "7769",
        pricing: { price: 2149, currency: "EUR", priceBasis: "PER_PERSON", isFromPrice: false },
      }),
    );
    expect(after).toBe(before);
  });

  it("separates packages that differ by travel dates", () => {
    const base = makeProduct({ canonicalUrl: "", sourceUrl: "https://x.test/a" });
    const a = buildFingerprint({ ...base, canonicalUrl: "" });
    const b = buildFingerprint({
      ...base,
      canonicalUrl: "",
      travel: { departureDate: "2026-10-22", returnDate: "2026-10-25", nights: 3 },
    });
    expect(a).not.toBe(b);
  });

  it("collapses duplicates within a run onto the richest record", () => {
    const sparse = makeProduct({ sourceProductId: "7769" });
    const rich = makeProduct({
      sourceProductId: "7769",
      hotel: { name: "Hotel Barcelona Center", included: true },
      ticket: { category: "CAT 3", included: true },
    });

    const result = dedupeByFingerprint([sparse, rich]);
    expect(result).toHaveLength(1);
    expect(result[0]?.hotel?.name).toBe("Hotel Barcelona Center");
  });
});

describe("change detection", () => {
  it("reports a price drop with delta and percentage", () => {
    const changes = detectChanges(makeState({ price: 1799 }), makeState({ price: 1699 }));
    const priceChange = changes.find((change) => change.changeType === "PRICE_DOWN");
    expect(priceChange?.priceDelta).toBe(-100);
    expect(priceChange?.priceDeltaPct).toBeCloseTo(-5.56, 1);
  });

  it("reports a price rise", () => {
    const changes = detectChanges(makeState({ price: 1888 }), makeState({ price: 1949 }));
    expect(changes.some((change) => change.changeType === "PRICE_UP")).toBe(true);
  });

  it("detects a ticket category downgrade", () => {
    const changes = detectChanges(
      makeState({ ticketCategory: "CAT 2" }),
      makeState({ ticketCategory: "CAT 3" }),
    );
    expect(changes.some((change) => change.changeType === "TICKET_CATEGORY_CHANGED")).toBe(true);
  });

  it("does not report a change when a field merely became unavailable", () => {
    const changes = detectChanges(makeState(), makeState({ hotelName: null }));
    expect(changes.some((change) => change.changeType === "HOTEL_CHANGED")).toBe(false);
  });

  it("detects sold out and return to stock", () => {
    const soldOut = detectChanges(makeState(), makeState({ availabilityStatus: "SOLD_OUT" }));
    expect(soldOut.some((change) => change.changeType === "SOLD_OUT")).toBe(true);

    const restocked = detectChanges(
      makeState({ availabilityStatus: "SOLD_OUT" }),
      makeState({ availabilityStatus: "AVAILABLE" }),
    );
    expect(restocked.some((change) => change.changeType === "RETURNED_TO_STOCK")).toBe(true);
  });

  it("detects a change in travel dates", () => {
    const changes = detectChanges(makeState(), makeState({ returnDate: "2026-10-28", nights: 5 }));
    expect(changes.some((change) => change.changeType === "DATES_CHANGED")).toBe(true);
  });
});

describe("removal grace strategy", () => {
  it("marks a first miss as possibly removed, not removed", () => {
    const decision = decideRemoval({
      previousMissingRuns: 0,
      graceRuns: 2,
      lastSeenSoldOut: false,
      providerHealthy: true,
    });
    expect(decision.status).toBe("POSSIBLY_REMOVED");
  });

  it("removes after the grace period", () => {
    const decision = decideRemoval({
      previousMissingRuns: 1,
      graceRuns: 2,
      lastSeenSoldOut: false,
      providerHealthy: true,
    });
    expect(decision.status).toBe("REMOVED");
  });

  it("removes immediately when the page said sold out before vanishing", () => {
    const decision = decideRemoval({
      previousMissingRuns: 0,
      graceRuns: 2,
      lastSeenSoldOut: true,
      providerHealthy: true,
    });
    expect(decision.status).toBe("REMOVED");
  });

  it("leaves products untouched when the provider run was unhealthy", () => {
    const decision = decideRemoval({
      previousMissingRuns: 3,
      graceRuns: 2,
      lastSeenSoldOut: false,
      providerHealthy: false,
    });
    expect(decision.status).toBe("ACTIVE");
    expect(decision.missingRuns).toBe(3);
  });
});

describe("scraper failure protection", () => {
  it("treats a total collapse as a scraper failure, not 182 removals", () => {
    const assessment = assessProviderRun({
      productsParsed: 0,
      urlsDiscovered: 0,
      urlsScraped: 0,
      parseErrors: 0,
      firecrawlErrors: 3,
      baselineProductCount: 182,
      implemented: true,
    });
    expect(assessment.status).toBe("FAILED");
    expect(assessment.healthy).toBe(false);
    expect(assessment.anomalyDetected).toBe(true);
  });

  it("flags a large drop against the baseline", () => {
    const assessment = assessProviderRun({
      productsParsed: 23,
      urlsDiscovered: 40,
      urlsScraped: 30,
      parseErrors: 2,
      firecrawlErrors: 0,
      baselineProductCount: 80,
      implemented: true,
    });
    expect(assessment.status).toBe("DEGRADED");
    expect(assessment.healthy).toBe(false);
    expect(assessment.messageHe).toContain("ירידה חריגה");
  });

  it("accepts a normal run", () => {
    const assessment = assessProviderRun({
      productsParsed: 182,
      urlsDiscovered: 200,
      urlsScraped: 195,
      parseErrors: 3,
      firecrawlErrors: 0,
      baselineProductCount: 180,
      expectedMinProducts: 20,
      implemented: true,
    });
    expect(assessment.status).toBe("OK");
    expect(assessment.healthy).toBe(true);
  });

  it("distinguishes an unvalidated adapter from a failure", () => {
    const assessment = assessProviderRun({
      productsParsed: 0,
      urlsDiscovered: 0,
      urlsScraped: 0,
      parseErrors: 0,
      firecrawlErrors: 0,
      implemented: false,
    });
    expect(assessment.status).toBe("NOT_IMPLEMENTED");
    expect(assessment.anomalyDetected).toBe(false);
  });

  it("flags mass parse failure", () => {
    const assessment = assessProviderRun({
      productsParsed: 5,
      urlsDiscovered: 40,
      urlsScraped: 40,
      parseErrors: 30,
      firecrawlErrors: 0,
      implemented: true,
    });
    expect(assessment.status).toBe("DEGRADED");
  });

  it("uses the median so one bad run does not poison the baseline", () => {
    expect(baselineFromHistory([180, 182, 0, 179, 181])).toBe(181);
    expect(baselineFromHistory([])).toBeUndefined();
  });

  it("summarizes overall run status", () => {
    const ok = { status: "OK" as const, anomalyDetected: false, messageHe: "", healthy: true };
    const failed = { status: "FAILED" as const, anomalyDetected: true, messageHe: "", healthy: false };
    const notImplemented = {
      status: "NOT_IMPLEMENTED" as const,
      anomalyDetected: false,
      messageHe: "",
      healthy: false,
    };

    expect(overallRunStatus([ok, ok])).toBe("SUCCESS");
    expect(overallRunStatus([ok, failed])).toBe("PARTIAL");
    expect(overallRunStatus([failed, failed])).toBe("FAILED");
    expect(overallRunStatus([ok, notImplemented])).toBe("SUCCESS");
  });
});
