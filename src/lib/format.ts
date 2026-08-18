import {
  AVAILABILITY_LABELS_HE,
  MEAL_PLAN_LABELS_HE,
  PRODUCT_TYPE_LABELS_HE,
} from "@/domain/normalize/product";
import { TICKET_AREA_LABELS_HE, TICKET_TIER_LABELS_HE } from "@/domain/normalize/tickets";
import type {
  AvailabilityStatus,
  ChangeType,
  MealPlan,
  PriceBasis,
  ProductType,
  TicketArea,
  TicketTier,
} from "@/domain/types";

/** Everything user-facing is Hebrew, and every date is DD/MM/YYYY. */

export const NOT_AVAILABLE = "לא זמין";

export function formatDate(value: string | null | undefined): string {
  if (!value) return NOT_AVAILABLE;
  const date = new Date(value.length <= 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return NOT_AVAILABLE;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

/** Short form for compact table cells: 23/10 */
export function formatDateShort(value: string | null | undefined): string {
  if (!value) return NOT_AVAILABLE;
  const full = formatDate(value);
  return full === NOT_AVAILABLE ? full : full.slice(0, 5);
}

/** "23–26/10" for a package's travel window. */
export function formatDateRange(
  start: string | null | undefined,
  end: string | null | undefined,
): string {
  if (!start && !end) return NOT_AVAILABLE;
  if (!start || !end) return formatDate(start ?? end);

  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return `${formatDate(start)} – ${formatDate(end)}`;
  }

  const sameMonth =
    startDate.getUTCMonth() === endDate.getUTCMonth() &&
    startDate.getUTCFullYear() === endDate.getUTCFullYear();

  if (sameMonth) {
    const day1 = String(startDate.getUTCDate()).padStart(2, "0");
    const day2 = String(endDate.getUTCDate()).padStart(2, "0");
    const month = String(endDate.getUTCMonth() + 1).padStart(2, "0");
    return `${day1}–${day2}/${month}`;
  }
  return `${formatDateShort(start)} – ${formatDateShort(end)}`;
}

/** Date and time of the last scrape: 18/08/2026 10:04 */
export function formatDateTime(value: string | null | undefined): string {
  if (!value) return NOT_AVAILABLE;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return NOT_AVAILABLE;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: "€",
  USD: "$",
  ILS: "₪",
  GBP: "£",
};

export function currencySymbol(currency: string | null | undefined): string {
  if (!currency) return "";
  return CURRENCY_SYMBOLS[currency] ?? `${currency} `;
}

export function formatPrice(
  amount: number | null | undefined,
  currency: string | null | undefined,
): string {
  if (amount == null) return NOT_AVAILABLE;
  const rounded = Number.isInteger(amount) ? amount : Number(amount.toFixed(2));
  const formatted = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(rounded);
  return `${currencySymbol(currency)}${formatted}`;
}

/** Signed delta for the price-change column: "+€61" / "-€50". */
export function formatDelta(
  delta: number | null | undefined,
  currency: string | null | undefined,
): string {
  if (delta == null) return NOT_AVAILABLE;
  if (delta === 0) return "ללא שינוי";
  const sign = delta > 0 ? "+" : "−";
  return `${sign}${currencySymbol(currency)}${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 2,
  }).format(Math.abs(delta))}`;
}

export function formatPct(pct: number | null | undefined): string {
  if (pct == null) return "";
  const sign = pct > 0 ? "+" : pct < 0 ? "−" : "";
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

export type DeltaTone = "up" | "down" | "new" | "flat" | "warn";

export function deltaTone(
  delta: number | null | undefined,
  isNew: boolean,
): DeltaTone {
  if (isNew) return "new";
  if (delta == null) return "warn";
  if (delta > 0) return "up";
  if (delta < 0) return "down";
  return "flat";
}

/** Text label so meaning never rests on colour alone. */
export function deltaLabel(tone: DeltaTone): string {
  switch (tone) {
    case "up":
      return "עלה";
    case "down":
      return "ירד";
    case "new":
      return "חדש";
    case "flat":
      return "ללא שינוי";
    case "warn":
      return "אין נתון";
  }
}

export function formatNights(nights: number | null | undefined): string {
  if (nights == null) return NOT_AVAILABLE;
  if (nights === 1) return "לילה אחד";
  return `${nights} לילות`;
}

export function formatStars(stars: number | null | undefined): string {
  if (stars == null) return NOT_AVAILABLE;
  return `${stars}★`;
}

export function formatBoolean(value: boolean | null | undefined): string {
  if (value == null) return NOT_AVAILABLE;
  return value ? "✓" : "✗";
}

export const PRICE_BASIS_LABELS_HE: Record<PriceBasis, string> = {
  PER_PERSON: "לאדם",
  PER_COUPLE: "לזוג",
  PER_ROOM: "לחדר",
  PER_TICKET: "לכרטיס",
  TOTAL: "מחיר כולל",
  UNKNOWN: NOT_AVAILABLE,
};

export const CHANGE_TYPE_LABELS_HE: Record<ChangeType, string> = {
  NEW_PRODUCT: "חבילה חדשה",
  PRICE_UP: "עליית מחיר",
  PRICE_DOWN: "ירידת מחיר",
  PRICE_UNCHANGED: "ללא שינוי",
  TICKET_CATEGORY_CHANGED: "קטגוריית כרטיס השתנתה",
  HOTEL_CHANGED: "מלון השתנה",
  FLIGHT_CHANGED: "חברת תעופה השתנתה",
  DATES_CHANGED: "תאריכי החבילה השתנו",
  AVAILABILITY_CHANGED: "זמינות השתנתה",
  SOLD_OUT: "אזל המלאי",
  RETURNED_TO_STOCK: "חזר למלאי",
  REMOVED: "הוסר",
};

export function productTypeLabel(type: ProductType): string {
  return PRODUCT_TYPE_LABELS_HE[type];
}

export function availabilityLabel(status: AvailabilityStatus): string {
  return AVAILABILITY_LABELS_HE[status];
}

export function mealPlanLabel(plan: MealPlan): string {
  return MEAL_PLAN_LABELS_HE[plan];
}

export function ticketAreaLabel(area: TicketArea | null | undefined): string {
  if (!area) return NOT_AVAILABLE;
  return TICKET_AREA_LABELS_HE[area];
}

export function ticketTierLabel(tier: TicketTier | null | undefined): string {
  if (!tier) return NOT_AVAILABLE;
  return TICKET_TIER_LABELS_HE[tier];
}

/** "לפני 3 שעות" style freshness label for the header. */
export function relativeTimeHe(value: string | null | undefined): string {
  if (!value) return NOT_AVAILABLE;
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return NOT_AVAILABLE;
  const minutes = Math.round((Date.now() - then) / 60_000);
  if (minutes < 1) return "עכשיו";
  if (minutes < 60) return `לפני ${minutes} דקות`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `לפני ${hours} שעות`;
  const days = Math.round(hours / 24);
  return days === 1 ? "אתמול" : `לפני ${days} ימים`;
}
