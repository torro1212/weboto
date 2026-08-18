import type { NormalizedProduct } from "@/domain/types";
import type { ValidationIssue, ValidationResult } from "@/scrapers/types";
import { isPlausibleEventDate } from "./normalize/dates";

/**
 * Validation runs between normalization and persistence.
 *
 * ERROR-level issues reject a product; WARNING-level issues are recorded and
 * surfaced in the admin screen but do not block storage. The bias is towards
 * storing a partially-known product rather than losing it, except where the
 * value would actively mislead (a negative price, a return before departure).
 */

const VALID_CURRENCIES = new Set(["EUR", "USD", "ILS", "GBP", "CHF", "TRY"]);

export function validateProduct(product: NormalizedProduct): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const at = product.sourceUrl;

  const error = (code: string, message: string, field?: string) =>
    issues.push({ level: "ERROR", code, message, sourceUrl: at, ...(field ? { field } : {}) });
  const warn = (code: string, message: string, field?: string) =>
    issues.push({ level: "WARNING", code, message, sourceUrl: at, ...(field ? { field } : {}) });

  // --- identity ------------------------------------------------------------
  if (!product.sourceUrl || !/^https?:\/\//i.test(product.sourceUrl)) {
    error("INVALID_SOURCE_URL", "Source URL is missing or not absolute", "sourceUrl");
  }
  if (!product.title || product.title.trim().length < 3) {
    error("MISSING_TITLE", "Product has no usable title", "title");
  }
  if (!product.event?.eventName) {
    warn("MISSING_EVENT_NAME", "No event name could be extracted", "event.eventName");
  }

  // --- pricing -------------------------------------------------------------
  const price = product.pricing?.price;
  if (price != null) {
    if (!Number.isFinite(price) || price <= 0) {
      error("INVALID_PRICE", `Price must be greater than zero (got ${price})`, "pricing.price");
    } else if (price > 100_000) {
      warn("IMPLAUSIBLE_PRICE", `Price ${price} is implausibly high`, "pricing.price");
    }
    if (!product.pricing?.currency) {
      warn("MISSING_CURRENCY", "Price present without a currency", "pricing.currency");
    }
  } else {
    warn("MISSING_PRICE", "No price could be extracted", "pricing.price");
  }

  const currency = product.pricing?.currency;
  if (currency && !VALID_CURRENCIES.has(currency)) {
    warn("UNKNOWN_CURRENCY", `Unrecognized currency code "${currency}"`, "pricing.currency");
  }

  if (product.pricing?.priceBasis === "PER_COUPLE" && product.productType !== "TICKET_ONLY") {
    // Not an error, but comparisons must never silently treat this as per-person.
    warn(
      "PER_COUPLE_BASIS",
      "Price is quoted per couple; comparisons must account for the basis",
      "pricing.priceBasis",
    );
  }

  // --- travel dates --------------------------------------------------------
  const { departureDate, returnDate, nights } = product.travel ?? {};
  if (departureDate && returnDate && returnDate < departureDate) {
    error(
      "RETURN_BEFORE_DEPARTURE",
      `Return date ${returnDate} precedes departure ${departureDate}`,
      "travel.returnDate",
    );
  }
  if (nights != null && (!Number.isInteger(nights) || nights < 0)) {
    error("INVALID_NIGHTS", `Nights must be a non-negative integer (got ${nights})`, "travel.nights");
  }
  if (nights != null && nights > 30) {
    warn("IMPLAUSIBLE_NIGHTS", `${nights} nights is implausible for a sports package`, "travel.nights");
  }

  // --- event date ----------------------------------------------------------
  const eventDate = product.event?.eventDate;
  if (eventDate && !isPlausibleEventDate(eventDate)) {
    warn("IMPLAUSIBLE_EVENT_DATE", `Event date ${eventDate} is outside a plausible window`, "event.eventDate");
  }
  if (eventDate && departureDate && departureDate > eventDate) {
    warn(
      "DEPARTURE_AFTER_EVENT",
      `Departure ${departureDate} is after the event ${eventDate}`,
      "travel.departureDate",
    );
  }

  // --- structural consistency ---------------------------------------------
  if (product.productType === "TICKET_ONLY") {
    if (product.flight?.included === true || product.hotel?.included === true) {
      warn(
        "TICKET_ONLY_WITH_TRAVEL",
        "Product typed TICKET_ONLY but flight or hotel is marked included",
        "productType",
      );
    }
  }
  if (product.productType === "FULL_PACKAGE" && product.ticket?.included === false) {
    warn("PACKAGE_WITHOUT_TICKET", "FULL_PACKAGE with ticket explicitly not included", "productType");
  }

  // --- source self-contradiction ------------------------------------------
  for (const conflict of product.dataConflicts ?? []) {
    warn(
      "DATA_CONFLICT",
      `Source page gave conflicting values for ${conflict.field}: ${conflict.values.join(" / ")}`,
      conflict.field,
    );
  }

  return issues;
}

export function validateProducts(products: NormalizedProduct[]): ValidationResult {
  const valid: NormalizedProduct[] = [];
  const rejected: ValidationResult["rejected"] = [];
  const allIssues: ValidationIssue[] = [];

  for (const product of products) {
    const issues = validateProduct(product);
    allIssues.push(...issues);
    if (issues.some((issue) => issue.level === "ERROR")) {
      rejected.push({ product, issues });
    } else {
      valid.push(product);
    }
  }

  return { valid, rejected, issues: allIssues };
}

/**
 * Records a contradiction rather than picking a winner. Callers pass every
 * value they saw for a field; if they disagree, a conflict is registered and no
 * value is chosen.
 */
export function reconcile<T>(
  field: string,
  candidates: Array<T | undefined>,
  conflicts: NormalizedProduct["dataConflicts"],
): T | undefined {
  const present = candidates.filter((value): value is T => value != null && value !== "");
  if (present.length === 0) return undefined;

  const distinct = Array.from(new Set(present.map((value) => String(value))));
  if (distinct.length === 1) return present[0];

  conflicts.push({
    field,
    values: distinct,
    note: "Source page reported more than one value for this field",
  });
  // Deliberately return undefined: the dashboard shows "מידע לא עקבי" rather
  // than an arbitrarily chosen value.
  return undefined;
}
