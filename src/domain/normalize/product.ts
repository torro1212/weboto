import type { AvailabilityStatus, MealPlan, ProductType } from "@/domain/types";
import { cleanText } from "./text";

// -----------------------------------------------------------------------------
// Meal plan
// -----------------------------------------------------------------------------

const MEAL_PLAN_PATTERNS: Array<[RegExp, MealPlan]> = [
  [/all\s*inclusive|הכל\s*כלול|אול\s*אינקלוסיב/i, "ALL_INCLUSIVE"],
  [/full\s*board|פנסיון\s*מלא/i, "FULL_BOARD"],
  [/half\s*board|חצי\s*פנסיון/i, "HALF_BOARD"],
  [/breakfast|ארוחת\s*בוקר|כולל\s*בוקר|לינה\s*וארוחת\s*בוקר|\bbb\b/i, "BREAKFAST"],
  [/room\s*only|ללא\s*ארוחות|לינה\s*בלבד|\bro\b/i, "ROOM_ONLY"],
];

export function normalizeMealPlan(input: unknown): MealPlan {
  const text = cleanText(input);
  if (!text) return "UNKNOWN";
  const upper = text.toUpperCase().replace(/[\s-]+/g, "_");
  if (
    upper === "ROOM_ONLY" ||
    upper === "BREAKFAST" ||
    upper === "HALF_BOARD" ||
    upper === "FULL_BOARD" ||
    upper === "ALL_INCLUSIVE"
  ) {
    return upper;
  }
  for (const [pattern, plan] of MEAL_PLAN_PATTERNS) {
    if (pattern.test(text)) return plan;
  }
  return "OTHER";
}

export const MEAL_PLAN_LABELS_HE: Record<MealPlan, string> = {
  ROOM_ONLY: "לינה בלבד",
  BREAKFAST: "ארוחת בוקר",
  HALF_BOARD: "חצי פנסיון",
  FULL_BOARD: "פנסיון מלא",
  ALL_INCLUSIVE: "הכל כלול",
  OTHER: "אחר",
  UNKNOWN: "לא זמין",
};

// -----------------------------------------------------------------------------
// Availability
// -----------------------------------------------------------------------------

const AVAILABILITY_PATTERNS: Array<[RegExp, AvailabilityStatus]> = [
  [/sold\s*out|אזל|אזלו\s*הכרטיסים|לא\s*במלאי|נמכר\s*הכל/i, "SOLD_OUT"],
  [/wait\s*list|waiting\s*list|רשימת\s*המתנה/i, "WAITLIST"],
  [/on\s*request|upon\s*request|בכפוף\s*לאישור|לפי\s*בקשה|בבירור/i, "ON_REQUEST"],
  [/last\s*(?:few\s*)?tickets|only\s*\d+\s*left|limited|hurry|נותרו\s*מעט|כרטיסים\s*אחרונים|מקומות\s*אחרונים|מלאי\s*מוגבל/i, "LIMITED"],
  [/available|in\s*stock|להזמנה|זמין|ניתן\s*להזמין/i, "AVAILABLE"],
];

export function normalizeAvailability(input: unknown): AvailabilityStatus | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  const upper = text.toUpperCase().replace(/[\s-]+/g, "_");
  if (
    upper === "AVAILABLE" ||
    upper === "SOLD_OUT" ||
    upper === "LIMITED" ||
    upper === "ON_REQUEST" ||
    upper === "WAITLIST"
  ) {
    return upper;
  }
  for (const [pattern, status] of AVAILABILITY_PATTERNS) {
    if (pattern.test(text)) return status;
  }
  return undefined;
}

/** "Only 4 left at this price" / "נותרו 4 מקומות" → 4 */
export function parseAvailabilityQuantity(input: unknown): number | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  const match = text.match(
    /(?:only|just|נותרו|נשארו|נותר)\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:left|remaining|מקומות\s*אחרונים|כרטיסים\s*נותרו)/i,
  );
  const raw = match?.[1] ?? match?.[2];
  if (!raw) return undefined;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : undefined;
}

export const AVAILABILITY_LABELS_HE: Record<AvailabilityStatus, string> = {
  AVAILABLE: "זמין",
  SOLD_OUT: "אזל",
  LIMITED: "מלאי מוגבל",
  ON_REQUEST: "בבירור",
  WAITLIST: "רשימת המתנה",
  UNKNOWN: "לא זמין",
};

// -----------------------------------------------------------------------------
// Product type
// -----------------------------------------------------------------------------

export interface ProductTypeSignals {
  flightIncluded?: boolean;
  hotelIncluded?: boolean;
  ticketIncluded?: boolean;
  hospitality?: boolean;
  text?: string;
}

/**
 * Derives the product type from what the package actually contains, falling
 * back to page wording. Getting this right matters: TICKET_ONLY products are
 * never price-compared against travel packages.
 */
export function inferProductType(signals: ProductTypeSignals): ProductType {
  const text = signals.text ?? "";

  const hospitality =
    signals.hospitality === true ||
    /hospitality|vip\s*experience|חבילת\s*אירוח|כרטיס\s*אירוח/i.test(text);

  const flight =
    signals.flightIncluded ??
    (/\bflight|טיסה\s*כלולה|כולל\s*טיסה|כולל\s*טיסות/i.test(text) ? true : undefined);
  const hotel =
    signals.hotelIncluded ??
    (/\bhotel|מלון\s*כלול|כולל\s*מלון|כולל\s*לינה/i.test(text) ? true : undefined);
  const ticket =
    signals.ticketIncluded ??
    (/\bticket|כרטיס\s*כלול|כולל\s*כרטיס/i.test(text) ? true : undefined);

  if (flight === true && hotel === true) return "FULL_PACKAGE";
  if (hospitality && ticket !== false) return "HOSPITALITY";
  if (hotel === true && ticket === true) return "HOTEL_PLUS_TICKET";
  if (flight === true && ticket === true) return "FLIGHT_PLUS_TICKET";

  const ticketOnlyWording =
    /ticket\s*only|כרטיס\s*בלבד|כרטיסים\s*בלבד|ללא\s*טיסה|ללא\s*חבילה/i.test(text);
  if (ticket === true && flight !== true && hotel !== true) {
    return ticketOnlyWording || (flight === false && hotel === false) ? "TICKET_ONLY" : "TICKET_ONLY";
  }
  if (ticketOnlyWording) return "TICKET_ONLY";

  return "OTHER";
}

export const PRODUCT_TYPE_LABELS_HE: Record<ProductType, string> = {
  FULL_PACKAGE: "חבילה מלאה",
  TICKET_ONLY: "כרטיס בלבד",
  HOTEL_PLUS_TICKET: "מלון + כרטיס",
  FLIGHT_PLUS_TICKET: "טיסה + כרטיס",
  HOSPITALITY: "אירוח / VIP",
  OTHER: "אחר",
};

// -----------------------------------------------------------------------------
// Boolean-ish source values
// -----------------------------------------------------------------------------

/**
 * Interprets an inclusion flag from an AI extraction or page text. Returns
 * undefined for anything ambiguous — an unknown inclusion must not become
 * "false", which would silently change the product type.
 */
export function parseIncluded(input: unknown): boolean | undefined {
  if (typeof input === "boolean") return input;
  const text = cleanText(input);
  if (!text) return undefined;
  if (/^(true|yes|1|כן|כלול|כלולה|כלולים|included|✓|v)$/i.test(text)) return true;
  if (/^(false|no|0|לא|לא\s*כלול|not\s*included|✗|x)$/i.test(text)) return false;
  if (/\b(not\s*included|excluded)\b|לא\s*כלול|אינו\s*כלול|ללא/i.test(text)) return false;
  if (/\b(included)\b|כלול|כולל/i.test(text)) return true;
  return undefined;
}

/** Parses "5 כוכבים", "4*", "4 stars", "4.5" into a star rating. */
export function parseStars(input: unknown): number | undefined {
  if (typeof input === "number") {
    return input >= 1 && input <= 7 ? input : undefined;
  }
  const text = cleanText(input);
  if (!text) return undefined;
  const match = text.match(/(\d(?:\.\d)?)\s*(?:\*|★|stars?|כוכבים|כוכב)/i) ?? text.match(/^(\d(?:\.\d)?)$/);
  if (!match?.[1]) return undefined;
  const value = Number.parseFloat(match[1]);
  return Number.isFinite(value) && value >= 1 && value <= 7 ? value : undefined;
}
