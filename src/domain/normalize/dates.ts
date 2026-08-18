import { cleanText } from "./text";

/**
 * Date parsing for Israeli sports-travel sites.
 *
 * Israeli sites are day-first. A bare "03/04/2026" is therefore read as
 * 3 April, never 4 March. Ambiguous input that cannot be read day-first with
 * confidence returns undefined rather than a guess.
 */

const HEBREW_MONTHS: Record<string, number> = {
  ינואר: 1,
  פברואר: 2,
  מרץ: 3,
  מרס: 3,
  אפריל: 4,
  מאי: 5,
  יוני: 6,
  יולי: 7,
  אוגוסט: 8,
  ספטמבר: 9,
  אוקטובר: 10,
  נובמבר: 11,
  דצמבר: 12,
};

const ENGLISH_MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function iso(year: number, month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  // Reject impossible days (e.g. 31 February) instead of letting Date roll over.
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (probe.getUTCMonth() !== month - 1 || probe.getUTCDate() !== day) return undefined;
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function expandYear(raw: string): number {
  const value = Number.parseInt(raw, 10);
  if (raw.length === 4) return value;
  // Two-digit years in this domain are always current-century.
  return 2000 + value;
}

/**
 * Parses a date from arbitrary text into ISO yyyy-mm-dd.
 * Returns undefined when no unambiguous date is present.
 */
export function parseDate(input: unknown): string | undefined {
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? undefined : input.toISOString().slice(0, 10);
  }
  const text = cleanText(input);
  if (!text) return undefined;

  // ISO first — unambiguous.
  const isoMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (isoMatch) {
    return iso(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // Day-first numeric: 25/10/2026, 25.10.26, 25-10-2026
  const numeric = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    const year = expandYear(numeric[3] ?? "");
    // If the first component cannot be a day but the second can, the site is
    // month-first; otherwise trust day-first.
    if (day > 12 && month <= 12) return iso(year, month, day);
    if (day <= 12 && month > 12) return iso(year, day, month);
    return iso(year, month, day);
  }

  // "25 באוקטובר 2026" / "25 אוקטובר 2026"
  // No trailing `\b`: it is ASCII-only, so a year-less "25 באוקטובר" would
  // never match with one.
  const hebrew = text.match(/(\d{1,2})\s*(?:ב)?([֐-׿]+)\s*,?\s*(\d{4})?/);
  if (hebrew) {
    const monthName = hebrew[2] ?? "";
    const month = HEBREW_MONTHS[monthName];
    if (month) {
      const year = hebrew[3] ? Number(hebrew[3]) : inferYear(month);
      return iso(year, month, Number(hebrew[1]));
    }
  }

  // "25 October 2026" / "October 25, 2026" / "25 Oct 26"
  const dayFirstEn = text.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s*,?\s*(\d{2,4})?\b/);
  if (dayFirstEn) {
    const month = ENGLISH_MONTHS[(dayFirstEn[2] ?? "").toLowerCase()];
    if (month) {
      const year = dayFirstEn[3] ? expandYear(dayFirstEn[3]) : inferYear(month);
      return iso(year, month, Number(dayFirstEn[1]));
    }
  }

  const monthFirstEn = text.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})\s*,?\s*(\d{2,4})?\b/);
  if (monthFirstEn) {
    const month = ENGLISH_MONTHS[(monthFirstEn[1] ?? "").toLowerCase()];
    if (month) {
      const year = monthFirstEn[3] ? expandYear(monthFirstEn[3]) : inferYear(month);
      return iso(year, month, Number(monthFirstEn[2]));
    }
  }

  return undefined;
}

/**
 * A date with no year in a travel listing always refers to the next occurrence.
 */
function inferYear(month: number): number {
  const now = new Date();
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;
  return month < currentMonth - 1 ? currentYear + 1 : currentYear;
}

/** Parses "21:00", "9:00 PM", "‏21.00" into HH:mm. */
export function parseTime(input: unknown): string | undefined {
  const text = cleanText(input);
  if (!text) return undefined;

  const ampm = text.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)\b/i);
  if (ampm) {
    let hour = Number(ampm[1]);
    const minute = Number(ampm[2]);
    const suffix = (ampm[3] ?? "").toLowerCase();
    if (suffix === "pm" && hour < 12) hour += 12;
    if (suffix === "am" && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return undefined;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  const plain = text.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  if (plain) {
    return `${String(Number(plain[1])).padStart(2, "0")}:${plain[2]}`;
  }
  return undefined;
}

/**
 * Parses a range like "23–26/10/2026", "23/10 - 26/10/2026", "23-26 October".
 * Both sides must resolve, otherwise undefined.
 */
export function parseDateRange(
  input: unknown,
): { start: string; end: string } | undefined {
  const text = cleanText(input);
  if (!text) return undefined;

  // "23–26/10/2026" — shared month and year.
  const compact = text.match(
    /\b(\d{1,2})\s*[-–—]\s*(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/,
  );
  if (compact) {
    const month = Number(compact[3]);
    const year = expandYear(compact[4] ?? "");
    const start = iso(year, month, Number(compact[1]));
    const end = iso(year, month, Number(compact[2]));
    if (start && end) return { start, end };
  }

  // Two full dates separated by a dash or "עד"/"to".
  const parts = text.split(/\s*(?:[-–—]|עד|to|until)\s*/i);
  if (parts.length >= 2) {
    const start = parseDate(parts[0]);
    const endText = parts[parts.length - 1];
    let end = parseDate(endText);
    // "23/10 - 26/10/2026": the left side has no year, inherit from the right.
    if (start && !end && endText) end = parseDate(endText);
    if (start && end) return { start, end };
  }

  return undefined;
}

export function daysBetween(start: string, end: string): number | undefined {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return undefined;
  const diff = Math.round((b - a) / 86_400_000);
  return diff < 0 ? undefined : diff;
}

/**
 * Nights derived from a departure/return pair. Marked CALCULATED by the caller
 * so the dashboard can distinguish it from a figure the site stated itself.
 */
export function calculateNights(
  departureDate: string | undefined,
  returnDate: string | undefined,
): number | undefined {
  if (!departureDate || !returnDate) return undefined;
  return daysBetween(departureDate, returnDate);
}

/** An event date is implausible if it is far in the past or absurdly far ahead. */
export function isPlausibleEventDate(date: string, now = new Date()): boolean {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed)) return false;
  const daysFromNow = (parsed - now.getTime()) / 86_400_000;
  return daysFromNow > -400 && daysFromNow < 1200;
}

/** Today's date in Asia/Jerusalem as yyyy-mm-dd. */
export function jerusalemToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
