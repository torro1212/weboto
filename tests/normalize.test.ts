import { describe, expect, it } from "vitest";

import {
  calculateNights,
  isPlausibleEventDate,
  parseDate,
  parseDateRange,
  parseTime,
} from "@/domain/normalize/dates";
import {
  detectFromPrice,
  detectOccupancy,
  detectPriceBasis,
  computeDelta,
  normalizeCurrencyCode,
  parsePrice,
  parseSupplement,
} from "@/domain/normalize/money";
import {
  detectSeatsTogether,
  normalizeDeliveryMethod,
  normalizeTicketArea,
  normalizeTicketTier,
  parseCategoryNumber,
} from "@/domain/normalize/tickets";
import {
  inferProductType,
  normalizeAvailability,
  normalizeMealPlan,
  parseAvailabilityQuantity,
  parseIncluded,
  parseStars,
} from "@/domain/normalize/product";
import { normalizeAlias, splitVersus } from "@/domain/normalize/text";

describe("price parsing", () => {
  it("reads plain and grouped numbers", () => {
    expect(parsePrice("€2,049")).toBe(2049);
    expect(parsePrice("2.049 €")).toBe(2049);
    expect(parsePrice("₪7,499")).toBe(7499);
    expect(parsePrice(1999)).toBe(1999);
  });

  it("distinguishes decimal comma from thousands separator", () => {
    expect(parsePrice("1.234,56")).toBeCloseTo(1234.56);
    expect(parsePrice("1,234.56")).toBeCloseTo(1234.56);
    expect(parsePrice("12,50")).toBeCloseTo(12.5);
  });

  it("returns undefined rather than guessing", () => {
    expect(parsePrice("צרו קשר לפרטים")).toBeUndefined();
    expect(parsePrice(undefined)).toBeUndefined();
    expect(parsePrice(0)).toBeUndefined();
  });

  it("detects currency and price basis", () => {
    expect(normalizeCurrencyCode("€")).toBe("EUR");
    expect(normalizeCurrencyCode('1,200 ש"ח')).toBe("ILS");
    expect(detectPriceBasis("2,049 € לאדם בחדר זוגי")).toBe("PER_PERSON");
    expect(detectPriceBasis("המחיר לזוג")).toBe("PER_COUPLE");
    expect(detectPriceBasis("מחיר סופי")).toBeUndefined();
  });

  it("flags from-prices so they are never compared as final prices", () => {
    expect(detectFromPrice("החל מ-1,699 €")).toBe(true);
    expect(detectFromPrice("from €1,699")).toBe(true);
    expect(detectFromPrice("€1,699")).toBe(false);
  });

  it("reads occupancy assumptions", () => {
    expect(detectOccupancy("לאדם בחדר זוגי")).toBe("TWO_ADULTS_SHARED_ROOM");
    expect(detectOccupancy("single occupancy")).toBe("SINGLE_OCCUPANCY");
  });

  it("parses upgrade supplements", () => {
    expect(parseSupplement("+€68").amount).toBe(68);
    expect(parseSupplement("כלול").amount).toBe(0);
  });

  it("computes deltas", () => {
    expect(computeDelta(1699, 1749)).toEqual({ delta: -50, deltaPct: -2.86 });
    expect(computeDelta(1699, null)).toEqual({ delta: null, deltaPct: null });
  });
});

describe("date parsing", () => {
  it("reads Israeli day-first dates", () => {
    expect(parseDate("25/10/2026")).toBe("2026-10-25");
    expect(parseDate("03.04.2026")).toBe("2026-04-03");
    expect(parseDate("25-10-26")).toBe("2026-10-25");
  });

  it("reads ISO and written month names", () => {
    expect(parseDate("2026-10-25")).toBe("2026-10-25");
    expect(parseDate("25 באוקטובר 2026")).toBe("2026-10-25");
    expect(parseDate("25 October 2026")).toBe("2026-10-25");
    expect(parseDate("October 25, 2026")).toBe("2026-10-25");
  });

  it("rejects impossible dates instead of rolling them over", () => {
    expect(parseDate("31/02/2026")).toBeUndefined();
    expect(parseDate("לא נקבע")).toBeUndefined();
  });

  it("parses times", () => {
    expect(parseTime("21:00")).toBe("21:00");
    expect(parseTime("9:00 PM")).toBe("21:00");
    expect(parseTime("שעה תיקבע")).toBeUndefined();
  });

  it("parses compact ranges", () => {
    expect(parseDateRange("23–26/10/2026")).toEqual({ start: "2026-10-23", end: "2026-10-26" });
  });

  it("calculates nights from a date span", () => {
    expect(calculateNights("2026-10-23", "2026-10-26")).toBe(3);
    expect(calculateNights("2026-10-23", undefined)).toBeUndefined();
  });

  it("rejects implausible event dates", () => {
    const now = new Date("2026-08-18T00:00:00Z");
    expect(isPlausibleEventDate("2026-10-25", now)).toBe(true);
    expect(isPlausibleEventDate("2001-05-01", now)).toBe(false);
  });
});

describe("ticket normalization", () => {
  it("maps seating descriptions to canonical areas", () => {
    expect(normalizeTicketArea("Behind the Goal - Upper Tier")).toBe("BEHIND_GOAL");
    expect(normalizeTicketArea("מאחורי השער")).toBe("BEHIND_GOAL");
    expect(normalizeTicketArea("לאורך המגרש")).toBe("LONG_SIDE");
    expect(normalizeTicketArea("VIP Hospitality Lounge")).toBe("HOSPITALITY");
    expect(normalizeTicketArea("Zone 12")).toBeUndefined();
  });

  it("maps tiers", () => {
    expect(normalizeTicketTier("Behind the Goal - Upper Tier")).toBe("UPPER");
    expect(normalizeTicketTier("יציע תחתון")).toBe("LOWER");
  });

  it("extracts category numbers", () => {
    expect(parseCategoryNumber("CAT 3")).toBe("3");
    expect(parseCategoryNumber("קטגוריה 1")).toBe("1");
    expect(parseCategoryNumber("Category 2A")).toBe("2A");
    expect(parseCategoryNumber("Behind the goal")).toBeUndefined();
  });

  it("reads seats-together wording in both directions", () => {
    expect(detectSeatsTogether("Seats together guaranteed").seatsTogether).toBe(true);
    expect(detectSeatsTogether("המושבים לא בהכרח צמודים").seatsTogether).toBe(false);
    expect(detectSeatsTogether("Category 3").seatsTogether).toBeUndefined();
  });

  it("normalizes delivery methods", () => {
    expect(normalizeDeliveryMethod("Mobile ticket")).toBe("MOBILE_TICKET");
    expect(normalizeDeliveryMethod("הכרטיסים יימסרו במלון")).toBe("HOTEL_DELIVERY");
  });
});

describe("product normalization", () => {
  it("normalizes meal plans", () => {
    expect(normalizeMealPlan("ארוחת בוקר")).toBe("BREAKFAST");
    expect(normalizeMealPlan("Half Board")).toBe("HALF_BOARD");
    expect(normalizeMealPlan(undefined)).toBe("UNKNOWN");
  });

  it("normalizes availability and quantities", () => {
    expect(normalizeAvailability("אזלו הכרטיסים")).toBe("SOLD_OUT");
    expect(normalizeAvailability("Only 4 left at this price")).toBe("LIMITED");
    expect(parseAvailabilityQuantity("Only 4 left at this price")).toBe(4);
    expect(parseAvailabilityQuantity("נותרו 6 מקומות")).toBe(6);
  });

  it("leaves ambiguous inclusion flags undefined", () => {
    expect(parseIncluded("כלול")).toBe(true);
    expect(parseIncluded("לא כלול")).toBe(false);
    expect(parseIncluded("בכפוף לזמינות")).toBeUndefined();
  });

  it("parses star ratings", () => {
    expect(parseStars("4 כוכבים")).toBe(4);
    expect(parseStars("5*")).toBe(5);
    expect(parseStars("מלון בוטיק")).toBeUndefined();
  });

  it("classifies product types from what is included", () => {
    expect(inferProductType({ flightIncluded: true, hotelIncluded: true })).toBe("FULL_PACKAGE");
    expect(inferProductType({ ticketIncluded: true, flightIncluded: false, hotelIncluded: false })).toBe(
      "TICKET_ONLY",
    );
    expect(inferProductType({ hotelIncluded: true, ticketIncluded: true })).toBe("HOTEL_PLUS_TICKET");
    expect(inferProductType({ text: "חבילת אירוח VIP", ticketIncluded: true })).toBe("HOSPITALITY");
    expect(inferProductType({})).toBe("OTHER");
  });
});

describe("text handling", () => {
  it("normalizes aliases across languages and punctuation", () => {
    expect(normalizeAlias("מנצ׳סטר יונייטד")).toBe("מנצסטר יונייטד");
    expect(normalizeAlias("  FC   Barcelona!  ")).toBe("fc barcelona");
  });

  it("splits versus titles", () => {
    expect(splitVersus("Barcelona vs Real Madrid")).toEqual({
      home: "Barcelona",
      away: "Real Madrid",
    });
    expect(splitVersus("ברצלונה נגד ריאל מדריד")).toEqual({
      home: "ברצלונה",
      away: "ריאל מדריד",
    });
    expect(splitVersus("חבילה לברצלונה")).toBeUndefined();
  });
});
