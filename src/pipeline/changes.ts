import type { AvailabilityStatus, ChangeType } from "@/domain/types";
import { computeDelta } from "@/domain/normalize/money";

/**
 * Change detection.
 *
 * Compares the state a product had at the end of the previous run against the
 * state observed now. Price is only one of the things that can change; a
 * downgraded ticket category or a swapped hotel matters just as much to a
 * pricing analyst.
 */

export interface ProductState {
  price: number | null;
  currency: string | null;
  availabilityStatus: AvailabilityStatus;
  ticketCategory: string | null;
  hotelName: string | null;
  flightAirline: string | null;
  departureDate: string | null;
  returnDate: string | null;
  nights: number | null;
}

export interface DetectedChange {
  changeType: ChangeType;
  field?: string;
  oldValue?: string;
  newValue?: string;
  priceDelta?: number;
  priceDeltaPct?: number;
  currency?: string;
  notes?: string;
}

/** A brand new product produces exactly one NEW_PRODUCT change. */
export function detectNewProduct(current: ProductState): DetectedChange[] {
  return [
    {
      changeType: "NEW_PRODUCT",
      ...(current.price != null ? { newValue: String(current.price) } : {}),
      ...(current.currency ? { currency: current.currency } : {}),
    },
  ];
}

export function detectChanges(previous: ProductState, current: ProductState): DetectedChange[] {
  const changes: DetectedChange[] = [];

  /* Price ------------------------------------------------------------------ */
  if (previous.price != null && current.price != null) {
    const { delta, deltaPct } = computeDelta(current.price, previous.price);
    if (delta != null && delta !== 0) {
      changes.push({
        changeType: delta > 0 ? "PRICE_UP" : "PRICE_DOWN",
        field: "price",
        oldValue: String(previous.price),
        newValue: String(current.price),
        priceDelta: delta,
        ...(deltaPct != null ? { priceDeltaPct: deltaPct } : {}),
        ...(current.currency ? { currency: current.currency } : {}),
      });
    } else {
      changes.push({
        changeType: "PRICE_UNCHANGED",
        field: "price",
        newValue: String(current.price),
        priceDelta: 0,
        priceDeltaPct: 0,
        ...(current.currency ? { currency: current.currency } : {}),
      });
    }
  }

  /* Availability ----------------------------------------------------------- */
  if (previous.availabilityStatus !== current.availabilityStatus) {
    if (current.availabilityStatus === "SOLD_OUT") {
      changes.push({
        changeType: "SOLD_OUT",
        field: "availability_status",
        oldValue: previous.availabilityStatus,
        newValue: current.availabilityStatus,
      });
    } else if (previous.availabilityStatus === "SOLD_OUT") {
      changes.push({
        changeType: "RETURNED_TO_STOCK",
        field: "availability_status",
        oldValue: previous.availabilityStatus,
        newValue: current.availabilityStatus,
      });
    } else {
      changes.push({
        changeType: "AVAILABILITY_CHANGED",
        field: "availability_status",
        oldValue: previous.availabilityStatus,
        newValue: current.availabilityStatus,
      });
    }
  }

  /* Structural changes ------------------------------------------------------
     Only fire when both sides are known: a field going from a value to NULL is
     an extraction gap, not a real product change, and must not be reported as
     "the hotel changed".                                                      */
  pushIfChanged(changes, "TICKET_CATEGORY_CHANGED", "ticket_category", previous.ticketCategory, current.ticketCategory);
  pushIfChanged(changes, "HOTEL_CHANGED", "hotel_name", previous.hotelName, current.hotelName);
  pushIfChanged(changes, "FLIGHT_CHANGED", "flight_airline", previous.flightAirline, current.flightAirline);

  const datesChanged =
    bothKnownAndDifferent(previous.departureDate, current.departureDate) ||
    bothKnownAndDifferent(previous.returnDate, current.returnDate) ||
    bothKnownAndDifferent(
      previous.nights == null ? null : String(previous.nights),
      current.nights == null ? null : String(current.nights),
    );

  if (datesChanged) {
    changes.push({
      changeType: "DATES_CHANGED",
      field: "travel_dates",
      oldValue: formatDates(previous),
      newValue: formatDates(current),
    });
  }

  return changes;
}

function pushIfChanged(
  changes: DetectedChange[],
  changeType: ChangeType,
  field: string,
  previous: string | null,
  current: string | null,
): void {
  if (!bothKnownAndDifferent(previous, current)) return;
  changes.push({
    changeType,
    field,
    oldValue: previous ?? undefined,
    newValue: current ?? undefined,
  });
}

function bothKnownAndDifferent(previous: string | null, current: string | null): boolean {
  if (previous == null || current == null) return false;
  return previous.trim() !== current.trim();
}

function formatDates(state: ProductState): string {
  return [state.departureDate ?? "?", state.returnDate ?? "?", `${state.nights ?? "?"} nights`].join(" → ");
}

/* -------------------------------------------------------------------------- */
/* Removal handling                                                            */
/* -------------------------------------------------------------------------- */

export type RemovalDecision =
  | { status: "ACTIVE"; missingRuns: number }
  | { status: "POSSIBLY_REMOVED"; missingRuns: number }
  | { status: "REMOVED"; missingRuns: number; change: DetectedChange };

/**
 * A product missing from today's discovery is not automatically gone: the page
 * may have moved, the scraper may have failed, or the product may just be sold
 * out. It is only marked REMOVED after it has been missing for `graceRuns`
 * consecutive runs — unless the page itself said it was sold out and then
 * disappeared, which is a genuine removal.
 */
export function decideRemoval(options: {
  previousMissingRuns: number;
  graceRuns: number;
  /** True when the last successful scrape of this product said SOLD_OUT. */
  lastSeenSoldOut: boolean;
  /** True when the provider's own run was healthy — see anomaly detection. */
  providerHealthy: boolean;
}): RemovalDecision {
  // A provider whose run failed tells us nothing about its products.
  if (!options.providerHealthy) {
    return { status: "ACTIVE", missingRuns: options.previousMissingRuns };
  }

  const missingRuns = options.previousMissingRuns + 1;

  if (options.lastSeenSoldOut) {
    return {
      status: "REMOVED",
      missingRuns,
      change: {
        changeType: "REMOVED",
        notes: "Product was sold out at the last observation and is no longer listed",
      },
    };
  }

  if (missingRuns >= options.graceRuns) {
    return {
      status: "REMOVED",
      missingRuns,
      change: {
        changeType: "REMOVED",
        notes: `Not discovered in ${missingRuns} consecutive runs`,
      },
    };
  }

  return { status: "POSSIBLY_REMOVED", missingRuns };
}
