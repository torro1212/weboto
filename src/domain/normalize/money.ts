import type { PriceBasis } from "@/domain/types";
import { cleanText } from "./text";

const CURRENCY_SYMBOLS: Array<[RegExp, string]> = [
  [/€|eur\b|אירו/i, "EUR"],
  [/\$|usd\b|דולר/i, "USD"],
  [/₪|ils\b|nis\b|ש["״']?ח|שקל/i, "ILS"],
  [/£|gbp\b|ליש["״']?ט|פאונד/i, "GBP"],
];

export function detectCurrency(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  for (const [pattern, code] of CURRENCY_SYMBOLS) {
    if (pattern.test(input)) return code;
  }
  return undefined;
}

export function normalizeCurrencyCode(input: unknown): string | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  const direct = text.toUpperCase();
  if (/^(EUR|USD|ILS|GBP|CHF|TRY)$/.test(direct)) return direct;
  return detectCurrency(text);
}

/**
 * Parses a price out of arbitrary source text.
 *
 * Handles both European (1.234,56) and Anglo (1,234.56) grouping. Returns
 * undefined rather than guessing when nothing numeric is present — we never
 * invent a price.
 */
export function parsePrice(input: unknown): number | undefined {
  if (typeof input === "number") {
    return Number.isFinite(input) && input > 0 ? input : undefined;
  }
  const text = cleanText(input);
  if (!text) return undefined;

  // Grab the first number-like run, allowing thousands separators and decimals.
  const match = text.match(/\d{1,3}(?:[., \s]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/);
  if (!match) return undefined;
  let raw = match[0].replace(/[ \s]/g, "");

  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    // Whichever appears last is the decimal separator.
    if (lastComma > lastDot) raw = raw.replace(/\./g, "").replace(",", ".");
    else raw = raw.replace(/,/g, "");
  } else if (lastComma !== -1) {
    const decimals = raw.length - lastComma - 1;
    // "1,234" is grouping; "12,50" is a decimal comma.
    raw = decimals === 3 ? raw.replace(/,/g, "") : raw.replace(",", ".");
  } else if (lastDot !== -1) {
    const decimals = raw.length - lastDot - 1;
    if (decimals === 3) raw = raw.replace(/\./g, "");
  }

  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * "From" pricing must be flagged, otherwise a €1,699 "starting from" figure gets
 * compared against a competitor's all-in price as if they were equivalent.
 */
const FROM_PRICE_PATTERNS = [
  /\bfrom\b/i,
  /\bstarting (?:at|from)\b/i,
  /החל\s*מ/,
  /מחיר\s*התחלתי/,
  /\bab\b/i,
];

export function detectFromPrice(input: string | undefined | null): boolean {
  if (!input) return false;
  return FROM_PRICE_PATTERNS.some((p) => p.test(input));
}

const PRICE_BASIS_PATTERNS: Array<[RegExp, PriceBasis]> = [
  [/per\s*person|pp\b|לאדם|למטייל|לנוסע/i, "PER_PERSON"],
  [/per\s*couple|לזוג|עבור\s*זוג/i, "PER_COUPLE"],
  [/per\s*room|לחדר/i, "PER_ROOM"],
  [/per\s*ticket|לכרטיס/i, "PER_TICKET"],
  [/total\s*price|סה["״']?כ|מחיר\s*כולל/i, "TOTAL"],
];

export function detectPriceBasis(input: string | undefined | null): PriceBasis | undefined {
  if (!input) return undefined;
  for (const [pattern, basis] of PRICE_BASIS_PATTERNS) {
    if (pattern.test(input)) return basis;
  }
  return undefined;
}

export function normalizePriceBasis(input: unknown): PriceBasis | undefined {
  const text = cleanText(input);
  if (!text) return undefined;
  const upper = text.toUpperCase().replace(/[\s-]+/g, "_");
  if (
    upper === "PER_PERSON" ||
    upper === "PER_COUPLE" ||
    upper === "PER_ROOM" ||
    upper === "PER_TICKET" ||
    upper === "TOTAL"
  ) {
    return upper;
  }
  return detectPriceBasis(text);
}

const OCCUPANCY_PATTERNS: Array<[RegExp, string]> = [
  [/two\s*adults?\s*shar|בחדר\s*זוגי|זוג\s*בחדר|בהרכב\s*זוג|double\s*room/i, "TWO_ADULTS_SHARED_ROOM"],
  [/single\s*(?:room|occupancy)|בחדר\s*ליחיד|יחיד\s*בחדר/i, "SINGLE_OCCUPANCY"],
  [/triple\s*room|בחדר\s*לשלושה/i, "THREE_ADULTS_SHARED_ROOM"],
  [/quad\s*room|בחדר\s*לארבעה/i, "FOUR_ADULTS_SHARED_ROOM"],
];

export function detectOccupancy(input: string | undefined | null): string | undefined {
  if (!input) return undefined;
  for (const [pattern, value] of OCCUPANCY_PATTERNS) {
    if (pattern.test(input)) return value;
  }
  return undefined;
}

/** Extracts a supplement like "+€68" / "תוספת 68 יורו" from option text. */
export function parseSupplement(input: unknown): { amount?: number; currency?: string } {
  const text = cleanText(input);
  if (!text) return {};
  // `\b` is ASCII-only in JS regex, so Hebrew alternatives must not rely on it.
  if (/\bincluded\b|\bno\s*extra\b|כלול|ללא\s*תוספת/i.test(text) && !/\+/.test(text)) {
    return { amount: 0, currency: detectCurrency(text) };
  }
  return { amount: parsePrice(text), currency: detectCurrency(text) };
}

export function computeDelta(
  current: number | null | undefined,
  previous: number | null | undefined,
): { delta: number | null; deltaPct: number | null } {
  if (current == null || previous == null) return { delta: null, deltaPct: null };
  const delta = Number((current - previous).toFixed(2));
  if (previous === 0) return { delta, deltaPct: null };
  const deltaPct = Number(((delta / previous) * 100).toFixed(2));
  return { delta, deltaPct };
}
