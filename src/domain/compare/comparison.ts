import type {
  MealPlan,
  PriceBasis,
  ProductType,
  TicketArea,
  TicketTier,
} from "@/domain/types";
import { TRAVEL_PRODUCT_TYPES } from "@/domain/types";
import { daysBetween } from "@/domain/normalize/dates";

/**
 * Package comparison.
 *
 * Two packages for the same match are not automatically equivalent. This module
 * produces a 0–100 comparability score plus the breakdown behind it, so the
 * dashboard can say "92% התאמה" and warn when a price gap rests on a weak match.
 */

export interface ComparableProduct {
  id: string;
  providerSlug: string;
  productType: ProductType;
  eventId: string | null;
  departureDate: string | null;
  returnDate: string | null;
  nights: number | null;
  price: number | null;
  currency: string | null;
  priceBasis: PriceBasis;
  ticketCategory: string | null;
  ticketArea: TicketArea | null;
  ticketTier: TicketTier | null;
  flightIncluded: boolean | null;
  hotelIncluded: boolean | null;
  hotelStars: number | null;
  mealPlan: MealPlan;
}

export interface ComparisonBreakdown {
  sameEvent: number;
  travelDates: number;
  nights: number;
  productType: number;
  ticketCategory: number;
  hotelLevel: number;
  mealPlan: number;
}

export interface ComparisonResult {
  confidence: number;
  breakdown: ComparisonBreakdown;
  /** Reasons the comparison is weak, rendered as Hebrew warnings in the UI. */
  warnings: string[];
  /** False when the two products must never be price-compared at all. */
  comparable: boolean;
}

const WEIGHTS = {
  sameEvent: 40,
  travelDates: 15,
  nights: 10,
  productType: 10,
  ticketCategory: 15,
  hotelLevel: 5,
  mealPlan: 5,
} as const;

/** Ticket-only and travel packages live in different worlds. */
export function isCrossCategory(a: ProductType, b: ProductType): boolean {
  const aTravel = TRAVEL_PRODUCT_TYPES.includes(a);
  const bTravel = TRAVEL_PRODUCT_TYPES.includes(b);
  return aTravel !== bTravel;
}

export function compareProducts(a: ComparableProduct, b: ComparableProduct): ComparisonResult {
  const warnings: string[] = [];
  const breakdown: ComparisonBreakdown = {
    sameEvent: 0,
    travelDates: 0,
    nights: 0,
    productType: 0,
    ticketCategory: 0,
    hotelLevel: 0,
    mealPlan: 0,
  };

  // A €900 ticket is not a cheaper version of a €1,999 travel package.
  if (isCrossCategory(a.productType, b.productType)) {
    return {
      confidence: 0,
      breakdown,
      warnings: ["לא ניתן להשוות כרטיס בלבד מול חבילת נסיעה"],
      comparable: false,
    };
  }

  /* Event ------------------------------------------------------------------ */
  if (a.eventId && b.eventId && a.eventId === b.eventId) {
    breakdown.sameEvent = WEIGHTS.sameEvent;
  } else {
    return {
      confidence: 0,
      breakdown,
      warnings: ["המוצרים אינם משויכים לאותו אירוע"],
      comparable: false,
    };
  }

  /* Travel dates ----------------------------------------------------------- */
  if (a.departureDate && b.departureDate && a.returnDate && b.returnDate) {
    const departureGap = Math.abs(daysBetween(a.departureDate, b.departureDate) ?? 99);
    const returnGap = Math.abs(daysBetween(a.returnDate, b.returnDate) ?? 99);
    if (departureGap === 0 && returnGap === 0) {
      breakdown.travelDates = WEIGHTS.travelDates;
    } else if (departureGap <= 1 && returnGap <= 1) {
      breakdown.travelDates = Math.round(WEIGHTS.travelDates * 0.6);
      warnings.push("תאריכי החבילה שונים ביום");
    } else {
      warnings.push("תאריכי החבילה שונים");
    }
  } else {
    warnings.push("תאריכי החבילה חסרים באחד המוצרים");
  }

  /* Nights ----------------------------------------------------------------- */
  if (a.nights != null && b.nights != null) {
    if (a.nights === b.nights) {
      breakdown.nights = WEIGHTS.nights;
    } else if (Math.abs(a.nights - b.nights) === 1) {
      breakdown.nights = Math.round(WEIGHTS.nights * 0.5);
      warnings.push("מספר הלילות שונה בלילה אחד");
    } else {
      warnings.push(`מספר לילות שונה (${a.nights} מול ${b.nights})`);
    }
  } else {
    warnings.push("מספר הלילות חסר באחד המוצרים");
  }

  /* Product type ----------------------------------------------------------- */
  if (a.productType === b.productType) {
    breakdown.productType = WEIGHTS.productType;
  } else {
    breakdown.productType = Math.round(WEIGHTS.productType * 0.5);
    warnings.push("סוג המוצר שונה");
  }

  /* Ticket --------------------------------------------------------------- */
  breakdown.ticketCategory = scoreTicket(a, b, warnings);

  /* Hotel ----------------------------------------------------------------- */
  if (a.hotelStars != null && b.hotelStars != null) {
    const gap = Math.abs(a.hotelStars - b.hotelStars);
    if (gap === 0) breakdown.hotelLevel = WEIGHTS.hotelLevel;
    else if (gap <= 1) breakdown.hotelLevel = Math.round(WEIGHTS.hotelLevel * 0.5);
    else warnings.push("רמת המלון שונה");
  } else if (a.hotelIncluded !== b.hotelIncluded) {
    warnings.push("מלון כלול באחד המוצרים בלבד");
  }

  /* Meal plan ------------------------------------------------------------- */
  if (a.mealPlan !== "UNKNOWN" && b.mealPlan !== "UNKNOWN") {
    if (a.mealPlan === b.mealPlan) breakdown.mealPlan = WEIGHTS.mealPlan;
    else warnings.push("בסיס האירוח שונה");
  }

  /* Flight ---------------------------------------------------------------- */
  if (a.flightIncluded !== b.flightIncluded && (a.flightIncluded != null || b.flightIncluded != null)) {
    warnings.push("טיסה כלולה באחד המוצרים בלבד");
  }

  /* Price basis ------------------------------------------------------------ */
  if (a.priceBasis !== b.priceBasis && a.priceBasis !== "UNKNOWN" && b.priceBasis !== "UNKNOWN") {
    warnings.push("בסיס המחיר שונה — ההשוואה אינה ישירה");
  }
  if (a.priceBasis === "UNKNOWN" || b.priceBasis === "UNKNOWN") {
    warnings.push("בסיס המחיר לא ידוע באחד המוצרים");
  }
  if (a.currency && b.currency && a.currency !== b.currency) {
    warnings.push("המחירים נקובים במטבעות שונים");
  }

  const confidence = Math.min(
    100,
    Object.values(breakdown).reduce((sum, value) => sum + value, 0),
  );

  return { confidence, breakdown, warnings, comparable: true };
}

function scoreTicket(a: ComparableProduct, b: ComparableProduct, warnings: string[]): number {
  const categoryA = a.ticketCategory?.trim().toLowerCase();
  const categoryB = b.ticketCategory?.trim().toLowerCase();

  if (categoryA && categoryB && categoryA === categoryB) return WEIGHTS.ticketCategory;

  const areaMatch =
    a.ticketArea && b.ticketArea && a.ticketArea !== "UNKNOWN" && a.ticketArea === b.ticketArea;
  const tierMatch =
    a.ticketTier && b.ticketTier && a.ticketTier !== "UNKNOWN" && a.ticketTier === b.ticketTier;

  if (areaMatch && tierMatch) return WEIGHTS.ticketCategory;
  if (areaMatch) return Math.round(WEIGHTS.ticketCategory * 0.7);
  if (tierMatch) return Math.round(WEIGHTS.ticketCategory * 0.4);

  if (!a.ticketCategory && !a.ticketArea) warnings.push("קטגוריית הכרטיס לא זמינה באחד המוצרים");
  else if (!b.ticketCategory && !b.ticketArea) warnings.push("קטגוריית הכרטיס לא זמינה באחד המוצרים");
  else warnings.push("קטגוריית הכרטיס שונה");

  return 0;
}

/** Below this a price gap is shown with an explicit "התאמה נמוכה" warning. */
export const LOW_CONFIDENCE_THRESHOLD = 70;

export interface BenchmarkResult {
  eventId: string;
  benchmark: ComparableProduct;
  cheapestCompetitor?: ComparableProduct;
  priceDelta?: number;
  priceDeltaPct?: number;
  currency?: string;
  confidence?: number;
  warnings: string[];
  /** True when ISSTA is the cheapest comparable offer for the event. */
  isCheapest: boolean;
}

/**
 * Benchmarks one ISSTA product against the competitor set for its event.
 *
 * Only comparable products participate, and only competitors quoted in the same
 * currency — we never convert a price, so a EUR/ILS pair is reported as
 * incomparable rather than silently normalized.
 */
export function benchmarkAgainstCompetitors(
  benchmark: ComparableProduct,
  competitors: ComparableProduct[],
): BenchmarkResult {
  const warnings: string[] = [];
  if (benchmark.price == null || !benchmark.eventId) {
    return { eventId: benchmark.eventId ?? "", benchmark, warnings: ["למוצר אין מחיר"], isCheapest: false };
  }

  const candidates = competitors
    .filter((competitor) => competitor.providerSlug !== benchmark.providerSlug)
    .filter((competitor) => competitor.price != null)
    .filter((competitor) => competitor.currency === benchmark.currency)
    .map((competitor) => ({ competitor, comparison: compareProducts(benchmark, competitor) }))
    .filter((entry) => entry.comparison.comparable);

  if (candidates.length === 0) {
    return {
      eventId: benchmark.eventId,
      benchmark,
      warnings: ["לא נמצאה חבילה מתחרה בת-השוואה"],
      isCheapest: false,
    };
  }

  const cheapest = candidates.reduce((best, entry) =>
    (entry.competitor.price ?? Infinity) < (best.competitor.price ?? Infinity) ? entry : best,
  );

  const competitorPrice = cheapest.competitor.price as number;
  const delta = Number((benchmark.price - competitorPrice).toFixed(2));
  const deltaPct =
    competitorPrice === 0 ? undefined : Number(((delta / competitorPrice) * 100).toFixed(2));

  warnings.push(...cheapest.comparison.warnings);
  if (cheapest.comparison.confidence < LOW_CONFIDENCE_THRESHOLD) {
    warnings.push("התאמה נמוכה — יש לבדוק את פרטי החבילות לפני הסקת מסקנה");
  }

  return {
    eventId: benchmark.eventId,
    benchmark,
    cheapestCompetitor: cheapest.competitor,
    priceDelta: delta,
    ...(deltaPct != null ? { priceDeltaPct: deltaPct } : {}),
    ...(benchmark.currency ? { currency: benchmark.currency } : {}),
    confidence: cheapest.comparison.confidence,
    warnings,
    isCheapest: delta <= 0,
  };
}
