import type { TicketArea, TicketTier } from "@/domain/types";
import { cleanText } from "./text";

/**
 * Ticket category normalization.
 *
 * The source wording is always preserved verbatim alongside these normalized
 * values — a category string is the field competitors describe most
 * inconsistently, so we never throw the original away.
 */

const AREA_PATTERNS: Array<[RegExp, TicketArea]> = [
  // Order matters: hospitality/VIP wording often also mentions a stand.
  [/hospitality|vip\s*lounge|מסעדת|אירוח\s*vip|לאונג|lounge/i, "HOSPITALITY"],
  [/\bvip\b|יציע\s*vip|כרטיס\s*vip/i, "VIP"],
  [/behind\s*(?:the\s*)?goal|goal\s*end|מאחורי\s*השער|מאחורי\s*שער|שער\s*צפוני|שער\s*דרומי/i, "BEHIND_GOAL"],
  [/long\s*side|side\s*line|lateral|main\s*stand|לאורך\s*המגרש|יציע\s*ארוך|צד\s*ארוך|היציע\s*המרכזי/i, "LONG_SIDE"],
  [/short\s*side|יציע\s*קצר|צד\s*קצר/i, "SHORT_SIDE"],
  [/\bcorner\b|פינה|פינת\s*המגרש/i, "CORNER"],
  [/central|centre|center|midfield|halfway|מרכזי|מרכז\s*המגרש/i, "CENTRAL"],
  [/neutral\s*(?:zone|area)|אזור\s*ניטרלי/i, "NEUTRAL"],
];

const TIER_PATTERNS: Array<[RegExp, TicketTier]> = [
  [/premium|club\s*level|business\s*seat|פרימיום|יוקרתי/i, "PREMIUM"],
  [/upper\s*(?:tier|ring|deck|level)?|3rd\s*tier|third\s*tier|יציע\s*עליון|קומה\s*עליונה|טבעת\s*עליונה/i, "UPPER"],
  [/middle\s*(?:tier|ring|deck|level)?|2nd\s*tier|second\s*tier|יציע\s*אמצעי|טבעת\s*אמצעית/i, "MIDDLE"],
  [/lower\s*(?:tier|ring|deck|level)?|1st\s*tier|first\s*tier|יציע\s*תחתון|קומה\s*תחתונה|טבעת\s*תחתונה/i, "LOWER"],
];

export function normalizeTicketArea(input: unknown): TicketArea | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  for (const [pattern, area] of AREA_PATTERNS) {
    if (pattern.test(text)) return area;
  }
  return undefined;
}

export function normalizeTicketTier(input: unknown): TicketTier | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  for (const [pattern, tier] of TIER_PATTERNS) {
    if (pattern.test(text)) return tier;
  }
  return undefined;
}

/**
 * Pulls a numeric category out of "CAT 3", "Category 2", "קטגוריה 1", "Cat.4".
 * Returns the digits as a string so "1A" style categories survive.
 */
export function parseCategoryNumber(input: unknown): string | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  // No leading `\b`: it is ASCII-only in JS and would never match "קטגוריה".
  const match = text.match(/(?:cat(?:egory)?\.?|קטגוריה|קט\.?)\s*[:\-]?\s*([0-9]{1,2}[A-Za-z]?)\b/i);
  if (match?.[1]) return match[1].toUpperCase();
  return undefined;
}

const OFFICIAL_PATTERNS = [/\bofficial\b/i, /כרטיס\s*רשמי/, /רשמי\s*מהמועדון/, /from\s*the\s*club/i];
const GUARANTEED_PATTERNS = [/\bguarante/i, /מובטח/, /בהבטחה/];

export function detectOfficialTicket(input: string | undefined): boolean | undefined {
  if (!input) return undefined;
  return OFFICIAL_PATTERNS.some((p) => p.test(input)) ? true : undefined;
}

export function detectGuaranteedTicket(input: string | undefined): boolean | undefined {
  if (!input) return undefined;
  return GUARANTEED_PATTERNS.some((p) => p.test(input)) ? true : undefined;
}

/** "מושבים צמודים" / "seats together" / "seated together (2)". */
export function detectSeatsTogether(
  input: string | undefined,
): { seatsTogether?: boolean; count?: number } {
  if (!input) return {};
  const positive =
    /seats?\s*(?:are\s*)?together|sit\s*together|adjacent\s*seats|מושבים\s*צמודים|ישיבה\s*צמודה|יחד/i.test(
      input,
    );
  const negative = /not\s*(?:necessarily\s*)?together|לא\s*בהכרח\s*צמודים|ייתכן\s*ולא\s*צמודים/i.test(
    input,
  );
  if (negative) return { seatsTogether: false };
  if (!positive) return {};
  const count = input.match(/(\d{1,2})\s*(?:seats?|מושבים)\s*(?:together|צמודים)/i);
  return {
    seatsTogether: true,
    ...(count?.[1] ? { count: Number(count[1]) } : {}),
  };
}

const DELIVERY_PATTERNS: Array<[RegExp, string]> = [
  [/mobile\s*ticket|כרטיס\s*מובייל|כרטיס\s*נייד/i, "MOBILE_TICKET"],
  [/e-?ticket|כרטיס\s*אלקטרוני|כרטיס\s*דיגיטלי/i, "E_TICKET"],
  [/app\s*ticket|באפליקציה|דרך\s*האפליקציה/i, "APP_TICKET"],
  [/hotel\s*delivery|delivered\s*to\s*(?:the\s*)?hotel|מסירה\s*במלון|יימסרו\s*במלון/i, "HOTEL_DELIVERY"],
  [/box\s*office|collect(?:ion)?\s*at\s*(?:the\s*)?(?:stadium|venue)|איסוף\s*באצטדיון/i, "BOX_OFFICE"],
  [/courier|שליח|דואר\s*שליחים/i, "COURIER"],
];

export function normalizeDeliveryMethod(input: unknown): string | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  for (const [pattern, method] of DELIVERY_PATTERNS) {
    if (pattern.test(text)) return method;
  }
  return undefined;
}

/**
 * Human-readable Hebrew label for a normalized ticket area, for the dashboard.
 */
export const TICKET_AREA_LABELS_HE: Record<TicketArea, string> = {
  BEHIND_GOAL: "מאחורי השער",
  LONG_SIDE: "לאורך המגרש",
  SHORT_SIDE: "צד קצר",
  CORNER: "פינה",
  CENTRAL: "יציע מרכזי",
  VIP: "VIP",
  HOSPITALITY: "אירוח",
  NEUTRAL: "אזור ניטרלי",
  UNKNOWN: "לא זמין",
};

export const TICKET_TIER_LABELS_HE: Record<TicketTier, string> = {
  LOWER: "יציע תחתון",
  MIDDLE: "יציע אמצעי",
  UPPER: "יציע עליון",
  PREMIUM: "פרימיום",
  UNKNOWN: "לא זמין",
};
