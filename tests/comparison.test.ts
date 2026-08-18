import { describe, expect, it } from "vitest";

import {
  benchmarkAgainstCompetitors,
  compareProducts,
  isCrossCategory,
  type ComparableProduct,
} from "@/domain/compare/comparison";
import {
  buildDictionary,
  isSameEvent,
  resolveEvent,
  resolveTeam,
} from "@/domain/events/matching";

function makeComparable(overrides: Partial<ComparableProduct> = {}): ComparableProduct {
  return {
    id: "p1",
    providerSlug: "issta",
    productType: "FULL_PACKAGE",
    eventId: "event-1",
    departureDate: "2026-10-23",
    returnDate: "2026-10-26",
    nights: 3,
    price: 2049,
    currency: "EUR",
    priceBasis: "PER_PERSON",
    ticketCategory: "CAT 3",
    ticketArea: "BEHIND_GOAL",
    ticketTier: "UPPER",
    flightIncluded: true,
    hotelIncluded: true,
    hotelStars: 3,
    mealPlan: "BREAKFAST",
    ...overrides,
  };
}

describe("comparison engine", () => {
  it("scores an identical package pair very highly", () => {
    const result = compareProducts(
      makeComparable(),
      makeComparable({ id: "p2", providerSlug: "goalzo", price: 1699 }),
    );
    expect(result.comparable).toBe(true);
    expect(result.confidence).toBeGreaterThanOrEqual(90);
  });

  it("refuses to compare a ticket against a travel package", () => {
    const result = compareProducts(
      makeComparable(),
      makeComparable({
        id: "p2",
        providerSlug: "imtickets",
        productType: "TICKET_ONLY",
        price: 900,
        flightIncluded: false,
        hotelIncluded: false,
      }),
    );
    expect(result.comparable).toBe(false);
    expect(result.confidence).toBe(0);
    expect(isCrossCategory("FULL_PACKAGE", "TICKET_ONLY")).toBe(true);
  });

  it("refuses to compare products from different events", () => {
    const result = compareProducts(
      makeComparable(),
      makeComparable({ id: "p2", providerSlug: "goalzo", eventId: "event-2" }),
    );
    expect(result.comparable).toBe(false);
  });

  it("lowers confidence and warns when the packages differ materially", () => {
    const result = compareProducts(
      makeComparable(),
      makeComparable({
        id: "p2",
        providerSlug: "arena",
        departureDate: "2026-10-23",
        returnDate: "2026-10-28",
        nights: 5,
        ticketCategory: "מאחורי השער",
        ticketArea: "BEHIND_GOAL",
        ticketTier: "LOWER",
        hotelStars: 5,
      }),
    );
    expect(result.confidence).toBeLessThan(80);
    expect(result.warnings.some((warning) => warning.includes("לילות"))).toBe(true);
  });

  it("warns when the price basis is not comparable", () => {
    const result = compareProducts(
      makeComparable(),
      makeComparable({ id: "p2", providerSlug: "goalzo", priceBasis: "PER_COUPLE" }),
    );
    expect(result.warnings.some((warning) => warning.includes("בסיס המחיר"))).toBe(true);
  });
});

describe("ISSTA benchmarking", () => {
  it("finds the cheapest comparable competitor and the gap", () => {
    const result = benchmarkAgainstCompetitors(makeComparable(), [
      makeComparable({ id: "p2", providerSlug: "goalzo", price: 1699 }),
      makeComparable({ id: "p3", providerSlug: "arena", price: 1999 }),
    ]);

    expect(result.cheapestCompetitor?.providerSlug).toBe("goalzo");
    expect(result.priceDelta).toBe(350);
    expect(result.priceDeltaPct).toBeCloseTo(20.6, 1);
    expect(result.isCheapest).toBe(false);
  });

  it("never compares across currencies", () => {
    const result = benchmarkAgainstCompetitors(makeComparable(), [
      makeComparable({ id: "p2", providerSlug: "tiktik", price: 6500, currency: "ILS" }),
    ]);
    expect(result.cheapestCompetitor).toBeUndefined();
    expect(result.warnings[0]).toContain("לא נמצאה חבילה מתחרה");
  });

  it("reports when ISSTA is the cheapest", () => {
    const result = benchmarkAgainstCompetitors(makeComparable({ price: 1599 }), [
      makeComparable({ id: "p2", providerSlug: "goalzo", price: 1699 }),
    ]);
    expect(result.isCheapest).toBe(true);
    expect(result.priceDelta).toBe(-100);
  });

  it("excludes ticket-only competitors from a package benchmark", () => {
    const result = benchmarkAgainstCompetitors(makeComparable(), [
      makeComparable({
        id: "p2",
        providerSlug: "imtickets",
        productType: "TICKET_ONLY",
        price: 900,
      }),
    ]);
    expect(result.cheapestCompetitor).toBeUndefined();
  });
});

describe("event matching", () => {
  const dictionary = buildDictionary(
    [
      { id: "t1", slug: "barcelona", canonicalKey: "BARCELONA", nameEn: "FC Barcelona", nameHe: "ברצלונה" },
      { id: "t2", slug: "real_madrid", canonicalKey: "REAL_MADRID", nameEn: "Real Madrid CF", nameHe: "ריאל מדריד" },
    ],
    [
      { aliasNormalized: "barcelona", teamId: "t1" },
      { aliasNormalized: "fc barcelona", teamId: "t1" },
      { aliasNormalized: "ברצלונה", teamId: "t1" },
      { aliasNormalized: "barca", teamId: "t1" },
      { aliasNormalized: "real madrid", teamId: "t2" },
      { aliasNormalized: "ריאל מדריד", teamId: "t2" },
    ],
    [{ id: "c1", slug: "la_liga", nameEn: "La Liga", nameHe: "לה ליגה" }],
  );

  it("resolves aliases across languages onto one canonical team", () => {
    expect(resolveTeam("FC Barcelona", dictionary).teamId).toBe("t1");
    expect(resolveTeam("ברצלונה", dictionary).teamId).toBe("t1");
    expect(resolveTeam("Barça", dictionary).teamId).toBe("t1");
    expect(resolveTeam("Some Unknown FC", dictionary).teamId).toBeUndefined();
  });

  it("builds the same event key from differently-worded titles", () => {
    const fromEnglish = resolveEvent(
      {
        eventName: "Barcelona vs Real Madrid",
        competition: "La Liga",
        eventDate: "2026-10-25",
        sport: "Football",
      },
      dictionary,
    );
    const fromHebrew = resolveEvent(
      {
        eventName: "ברצלונה נגד ריאל מדריד",
        competition: "לה ליגה",
        eventDate: "2026-10-25",
        sport: "כדורגל",
      },
      dictionary,
    );

    expect(fromEnglish.eventKey).toBe("football_la_liga_barcelona_real_madrid_2026_10_25");
    expect(fromHebrew.eventKey).toBe(fromEnglish.eventKey);
    expect(fromHebrew.confidence).toBeGreaterThanOrEqual(80);
  });

  it("scores an unresolvable event as low confidence", () => {
    const resolved = resolveEvent({ eventName: "טיול ספורט באירופה" }, dictionary);
    expect(resolved.confidence).toBeLessThan(40);
  });

  it("treats a one-day discrepancy as the same fixture", () => {
    const base = { homeTeamId: "t1", awayTeamId: "t2", eventDate: "2026-10-25", sportSlug: "football" };
    expect(isSameEvent(base, { ...base, eventDate: "2026-10-26" })).toBe(true);
    expect(isSameEvent(base, { ...base, eventDate: "2026-10-29" })).toBe(false);
  });

  it("matches a fixture listed from the away side's perspective", () => {
    expect(
      isSameEvent(
        { homeTeamId: "t1", awayTeamId: "t2", eventDate: "2026-10-25" },
        { homeTeamId: "t2", awayTeamId: "t1", eventDate: "2026-10-25" },
      ),
    ).toBe(true);
  });
});
