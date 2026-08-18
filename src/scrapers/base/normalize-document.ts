import type {
  AvailabilityInfo,
  BaggageAllowance,
  BaggageInfo,
  CancellationTerms,
  DataConflict,
  EventInfo,
  ExtraBenefit,
  FieldConfidence,
  FlightInfo,
  FlightSegment,
  HotelInfo,
  HotelOption,
  NormalizedProduct,
  PricingInfo,
  ProviderName,
  TicketInfo,
  TicketOption,
  TransferInfo,
  TravelInfo,
} from "@/domain/types";
import { calculateNights, parseDate, parseTime } from "@/domain/normalize/dates";
import {
  detectCurrency,
  detectFromPrice,
  detectOccupancy,
  detectPriceBasis,
  normalizeCurrencyCode,
  normalizePriceBasis,
  parsePrice,
  parseSupplement,
} from "@/domain/normalize/money";
import {
  detectGuaranteedTicket,
  detectOfficialTicket,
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
import { cleanText } from "@/domain/normalize/text";
import type { RawScrapeResult } from "@/scrapers/types";
import { canonicalizeUrl } from "./url";

/* -------------------------------------------------------------------------- */
/* Safe readers for untrusted AI output                                        */
/* -------------------------------------------------------------------------- */

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | undefined {
  return cleanText(value);
}

function num(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  return parsePrice(value);
}

function int(value: unknown): number | undefined {
  const parsed = num(value);
  if (parsed == null) return undefined;
  const rounded = Math.round(parsed);
  return Number.isInteger(rounded) ? rounded : undefined;
}

function bool(value: unknown): boolean | undefined {
  return parseIncluded(value);
}

/* -------------------------------------------------------------------------- */
/* Options                                                                     */
/* -------------------------------------------------------------------------- */

function normalizeTicketOptions(value: unknown, fallbackCurrency?: string): TicketOption[] {
  return asArray(value)
    .map((entry): TicketOption | undefined => {
      const row = asObject(entry);
      if (!row) return undefined;
      const sourceText = str(row.sourceText);
      const category = str(row.category) ?? str(row.name);
      const name = str(row.name) ?? category;
      if (!name && !category && !sourceText) return undefined;

      const context = [name, category, sourceText].filter(Boolean).join(" ");
      const supplementFromText = parseSupplement(sourceText);
      const supplement = num(row.supplement) ?? supplementFromText.amount;

      return {
        ...(name ? { name } : {}),
        ...(category ? { category } : {}),
        ...(normalizeTicketArea(context) ? { area: normalizeTicketArea(context) } : {}),
        ...(normalizeTicketTier(context) ? { tier: normalizeTicketTier(context) } : {}),
        ...(supplement != null ? { supplement } : {}),
        ...(normalizeCurrencyCode(row.currency) ??
        supplementFromText.currency ??
        fallbackCurrency
          ? {
              currency:
                normalizeCurrencyCode(row.currency) ?? supplementFromText.currency ?? fallbackCurrency,
            }
          : {}),
        includedByDefault: bool(row.includedByDefault) ?? supplement === 0,
        ...(sourceText ? { sourceText } : {}),
      };
    })
    .filter((option): option is TicketOption => option != null);
}

function normalizeHotelOptions(value: unknown, fallbackCurrency?: string): HotelOption[] {
  return asArray(value)
    .map((entry): HotelOption | undefined => {
      const row = asObject(entry);
      if (!row) return undefined;
      const name = str(row.name);
      const sourceText = str(row.sourceText);
      if (!name && !sourceText) return undefined;

      const supplementFromText = parseSupplement(sourceText);
      const supplement = num(row.supplement) ?? supplementFromText.amount;
      const mealPlanText = str(row.mealPlan);

      return {
        ...(name ? { name } : {}),
        ...(parseStars(row.stars) != null ? { stars: parseStars(row.stars) } : {}),
        ...(num(row.rating) != null ? { rating: num(row.rating) } : {}),
        ...(str(row.address) ? { address: str(row.address) } : {}),
        ...(str(row.area) ? { area: str(row.area) } : {}),
        ...(str(row.roomType) ? { roomType: str(row.roomType) } : {}),
        ...(str(row.occupancy) ? { occupancy: str(row.occupancy) } : {}),
        ...(mealPlanText
          ? { mealPlan: normalizeMealPlan(mealPlanText), mealPlanSourceText: mealPlanText }
          : {}),
        ...(supplement != null ? { supplement } : {}),
        ...(normalizeCurrencyCode(row.currency) ?? supplementFromText.currency ?? fallbackCurrency
          ? {
              currency:
                normalizeCurrencyCode(row.currency) ?? supplementFromText.currency ?? fallbackCurrency,
            }
          : {}),
        includedByDefault: bool(row.includedByDefault) ?? supplement === 0,
        ...(sourceText ? { sourceText } : {}),
      };
    })
    .filter((option): option is HotelOption => option != null);
}

function normalizeBaggageAllowance(value: unknown): BaggageAllowance | undefined {
  const row = asObject(value);
  if (!row) return undefined;
  const allowance: BaggageAllowance = {
    ...(bool(row.included) != null ? { included: bool(row.included) } : {}),
    ...(bool(row.optional) != null ? { optional: bool(row.optional) } : {}),
    ...(int(row.quantity) != null ? { quantity: int(row.quantity) } : {}),
    ...(num(row.weightKg) != null ? { weightKg: num(row.weightKg) } : {}),
    ...(num(row.price) != null ? { price: num(row.price) } : {}),
    ...(normalizeCurrencyCode(row.currency) ? { currency: normalizeCurrencyCode(row.currency) } : {}),
    ...(str(row.sourceText) ? { sourceText: str(row.sourceText) } : {}),
  };
  return Object.keys(allowance).length > 0 ? allowance : undefined;
}

function normalizeBaggage(value: unknown): BaggageInfo | undefined {
  const row = asObject(value);
  if (!row) return undefined;
  const info: BaggageInfo = {
    ...(normalizeBaggageAllowance(row.personalItem)
      ? { personalItem: normalizeBaggageAllowance(row.personalItem) }
      : {}),
    ...(normalizeBaggageAllowance(row.backpack)
      ? { backpack: normalizeBaggageAllowance(row.backpack) }
      : {}),
    ...(normalizeBaggageAllowance(row.carryOn)
      ? { carryOn: normalizeBaggageAllowance(row.carryOn) }
      : {}),
    ...(normalizeBaggageAllowance(row.trolley)
      ? { trolley: normalizeBaggageAllowance(row.trolley) }
      : {}),
    ...(normalizeBaggageAllowance(row.checked)
      ? { checked: normalizeBaggageAllowance(row.checked) }
      : {}),
    ...(str(row.sourceText) ? { sourceText: str(row.sourceText) } : {}),
  };
  return Object.keys(info).length > 0 ? info : undefined;
}

function normalizeSegment(value: unknown): FlightSegment | undefined {
  const row = asObject(value);
  if (!row) return undefined;
  const segment: FlightSegment = {
    ...(str(row.airline) ? { airline: str(row.airline) } : {}),
    ...(str(row.flightNumber) ? { flightNumber: str(row.flightNumber) } : {}),
    ...(str(row.departureAirport) ? { departureAirport: str(row.departureAirport) } : {}),
    ...(str(row.arrivalAirport) ? { arrivalAirport: str(row.arrivalAirport) } : {}),
    ...(parseDate(row.departureDate) ? { departureDate: parseDate(row.departureDate) } : {}),
    ...(parseTime(row.departureTime) ? { departureTime: parseTime(row.departureTime) } : {}),
    ...(parseDate(row.arrivalDate) ? { arrivalDate: parseDate(row.arrivalDate) } : {}),
    ...(parseTime(row.arrivalTime) ? { arrivalTime: parseTime(row.arrivalTime) } : {}),
    ...(bool(row.isDirect) != null ? { isDirect: bool(row.isDirect) } : {}),
    ...(str(row.connectionDetails) ? { connectionDetails: str(row.connectionDetails) } : {}),
    ...(str(row.sourceText) ? { sourceText: str(row.sourceText) } : {}),
  };
  return Object.keys(segment).length > 0 ? segment : undefined;
}

const TRANSFER_KINDS = new Set([
  "AIRPORT_TO_HOTEL",
  "HOTEL_TO_AIRPORT",
  "HOTEL_TO_STADIUM",
  "STADIUM_TO_HOTEL",
  "PRIVATE",
  "SHARED",
  "SHUTTLE",
  "OTHER",
]);

function normalizeTransfers(value: unknown): TransferInfo[] {
  return asArray(value)
    .map((entry): TransferInfo | undefined => {
      const row = asObject(entry);
      if (!row) return undefined;
      const rawKind = str(row.kind)?.toUpperCase().replace(/[\s-]+/g, "_") ?? "OTHER";
      const kind = (TRANSFER_KINDS.has(rawKind) ? rawKind : "OTHER") as TransferInfo["kind"];
      const transfer: TransferInfo = {
        kind,
        ...(bool(row.included) != null ? { included: bool(row.included) } : {}),
        ...(bool(row.optional) != null ? { optional: bool(row.optional) } : {}),
        ...(num(row.price) != null ? { price: num(row.price) } : {}),
        ...(normalizeCurrencyCode(row.currency) ? { currency: normalizeCurrencyCode(row.currency) } : {}),
        ...(str(row.description) ? { description: str(row.description) } : {}),
        ...(str(row.sourceText) ? { sourceText: str(row.sourceText) } : {}),
      };
      return Object.keys(transfer).length > 1 ? transfer : undefined;
    })
    .filter((transfer): transfer is TransferInfo => transfer != null);
}

const BENEFIT_KINDS = new Set(["VIP", "BENEFIT", "BAGGAGE", "OTHER"]);

function normalizeBenefits(value: unknown): ExtraBenefit[] {
  return asArray(value)
    .map((entry): ExtraBenefit | undefined => {
      const row = asObject(entry);
      if (!row) return undefined;
      const name = str(row.name);
      if (!name) return undefined;
      const rawKind = str(row.kind)?.toUpperCase() ?? "OTHER";
      const kind = (BENEFIT_KINDS.has(rawKind) ? rawKind : "OTHER") as ExtraBenefit["kind"];
      return {
        kind,
        name,
        ...(bool(row.included) != null ? { included: bool(row.included) } : {}),
        ...(bool(row.optional) != null ? { optional: bool(row.optional) } : {}),
        ...(num(row.price) != null ? { price: num(row.price) } : {}),
        ...(normalizeCurrencyCode(row.currency) ? { currency: normalizeCurrencyCode(row.currency) } : {}),
        ...(str(row.description) ? { description: str(row.description) } : {}),
        ...(str(row.sourceText) ? { sourceText: str(row.sourceText) } : {}),
      };
    })
    .filter((benefit): benefit is ExtraBenefit => benefit != null);
}

function normalizeCancellation(value: unknown): CancellationTerms | undefined {
  const row = asObject(value);
  if (!row) return undefined;
  const terms: CancellationTerms = {
    ...(bool(row.cancellationAllowed) != null
      ? { cancellationAllowed: bool(row.cancellationAllowed) }
      : {}),
    ...(str(row.cancellationDeadline) ? { cancellationDeadline: str(row.cancellationDeadline) } : {}),
    ...(num(row.cancellationFee) != null ? { cancellationFee: num(row.cancellationFee) } : {}),
    ...(bool(row.nonRefundable) != null ? { nonRefundable: bool(row.nonRefundable) } : {}),
    ...(num(row.changeFee) != null ? { changeFee: num(row.changeFee) } : {}),
    ...(str(row.postponementTerms) ? { postponementTerms: str(row.postponementTerms) } : {}),
    ...(str(row.eventCancellationTerms)
      ? { eventCancellationTerms: str(row.eventCancellationTerms) }
      : {}),
    ...(str(row.ticketDeliveryConditions)
      ? { ticketDeliveryConditions: str(row.ticketDeliveryConditions) }
      : {}),
    ...(str(row.rawText) ? { rawText: str(row.rawText) } : {}),
  };
  return Object.keys(terms).length > 0 ? terms : undefined;
}

function normalizeExtras(value: unknown): Record<string, unknown> {
  const extras: Record<string, unknown> = {};
  for (const entry of asArray(value)) {
    const row = asObject(entry);
    const label = str(row?.label);
    const val = str(row?.value);
    if (label && val) extras[label] = val;
  }
  return extras;
}

function normalizeConflicts(value: unknown): DataConflict[] {
  return asArray(value)
    .map((entry): DataConflict | undefined => {
      const row = asObject(entry);
      const field = str(row?.field);
      const values = asArray(row?.values)
        .map((v) => str(v))
        .filter((v): v is string => Boolean(v));
      if (!field || values.length < 2) return undefined;
      return { field, values, note: "Reported by extraction as self-contradictory on the page" };
    })
    .filter((conflict): conflict is DataConflict => conflict != null);
}

/* -------------------------------------------------------------------------- */
/* Main entry point                                                            */
/* -------------------------------------------------------------------------- */

export interface NormalizeOptions {
  provider: ProviderName;
  baseUrl: string;
  /** Provider hook, applied after generic normalization. */
  refine?: (product: NormalizedProduct, raw: RawScrapeResult, json: Json) => NormalizedProduct;
  /** Fallback product id derivation when the page exposes none. */
  productIdFromUrl?: (url: string) => string | undefined;
}

/**
 * Converts one raw scrape into a normalized product.
 *
 * Returns undefined when the page was not a product page — listings, articles
 * and error pages must not become products.
 */
export function normalizeDocument(
  raw: RawScrapeResult,
  options: NormalizeOptions,
): NormalizedProduct | undefined {
  const json = asObject(raw.structuredJson);
  if (!json) return undefined;
  if (json.isProductPage === false) return undefined;

  const markdown = raw.markdown ?? "";
  const conflicts = normalizeConflicts(json.conflictingFields);
  const confidence: Partial<Record<string, FieldConfidence>> = {};

  const title = str(json.title);
  if (!title) return undefined;

  /* --- pricing ----------------------------------------------------------- */

  const pricingRow = asObject(json.pricing) ?? {};
  const priceSourceText = str(pricingRow.priceSourceText);
  const price = num(pricingRow.price);
  const currency =
    normalizeCurrencyCode(pricingRow.currency) ??
    detectCurrency(priceSourceText) ??
    detectCurrency(markdown.slice(0, 4000));

  const pricing: PricingInfo = {
    ...(price != null ? { price } : {}),
    ...(currency ? { currency } : {}),
    priceBasis:
      normalizePriceBasis(pricingRow.priceBasis) ??
      detectPriceBasis(priceSourceText) ??
      detectPriceBasis(title) ??
      "UNKNOWN",
    ...(str(pricingRow.occupancy) ?? detectOccupancy(priceSourceText)
      ? { occupancy: str(pricingRow.occupancy) ?? detectOccupancy(priceSourceText) }
      : {}),
    isFromPrice: bool(pricingRow.isFromPrice) ?? detectFromPrice(priceSourceText ?? title) ?? false,
    ...(num(pricingRow.originalPrice) != null ? { originalPrice: num(pricingRow.originalPrice) } : {}),
    ...(num(pricingRow.salePrice) != null ? { salePrice: num(pricingRow.salePrice) } : {}),
    ...(num(pricingRow.priceMin) != null ? { priceMin: num(pricingRow.priceMin) } : {}),
    ...(num(pricingRow.priceMax) != null ? { priceMax: num(pricingRow.priceMax) } : {}),
    ...(bool(pricingRow.taxesIncluded) != null ? { taxesIncluded: bool(pricingRow.taxesIncluded) } : {}),
  };

  const fees = asArray(pricingRow.fees)
    .map((entry) => {
      const row = asObject(entry);
      const name = str(row?.name);
      if (!name) return undefined;
      return {
        name,
        ...(num(row?.amount) != null ? { amount: num(row?.amount) } : {}),
        ...(normalizeCurrencyCode(row?.currency) ? { currency: normalizeCurrencyCode(row?.currency) } : {}),
        ...(bool(row?.mandatory) != null ? { mandatory: bool(row?.mandatory) } : {}),
      };
    })
    .filter((fee): fee is NonNullable<typeof fee> => fee != null);
  if (fees.length) pricing.fees = fees;

  confidence["pricing.price"] = price != null && currency ? "HIGH" : price != null ? "MEDIUM" : "LOW";
  confidence["pricing.priceBasis"] = normalizePriceBasis(pricingRow.priceBasis) ? "HIGH" : "LOW";

  /* --- event ------------------------------------------------------------- */

  const eventRow = asObject(json.event) ?? {};
  const eventDate = parseDate(eventRow.eventDate);
  const event: EventInfo = {
    eventName: str(eventRow.eventName) ?? title,
    ...(str(eventRow.sport) ? { sport: str(eventRow.sport) } : {}),
    ...(str(eventRow.competition) ? { competition: str(eventRow.competition) } : {}),
    ...(str(eventRow.homeTeam) ? { homeTeam: str(eventRow.homeTeam) } : {}),
    ...(str(eventRow.awayTeam) ? { awayTeam: str(eventRow.awayTeam) } : {}),
    ...(str(eventRow.performer) ? { performer: str(eventRow.performer) } : {}),
    ...(eventDate ? { eventDate } : {}),
    ...(parseTime(eventRow.eventTime) ? { eventTime: parseTime(eventRow.eventTime) } : {}),
    ...(bool(eventRow.dateConfirmed) != null ? { dateConfirmed: bool(eventRow.dateConfirmed) } : {}),
    ...(bool(eventRow.timeConfirmed) != null ? { timeConfirmed: bool(eventRow.timeConfirmed) } : {}),
    ...(str(eventRow.venue) ? { venue: str(eventRow.venue) } : {}),
    ...(str(eventRow.city) ? { city: str(eventRow.city) } : {}),
    ...(str(eventRow.country) ? { country: str(eventRow.country) } : {}),
  };
  confidence["event.eventDate"] = eventDate ? "HIGH" : "LOW";

  /* --- travel ------------------------------------------------------------ */

  const travelRow = asObject(json.travel) ?? {};
  const departureDate = parseDate(travelRow.departureDate);
  const returnDate = parseDate(travelRow.returnDate);
  const statedNights = int(travelRow.nights);
  const calculatedNights = calculateNights(departureDate, returnDate);
  const nights = statedNights ?? calculatedNights;

  const travel: TravelInfo = {
    ...(departureDate ? { departureDate } : {}),
    ...(returnDate ? { returnDate } : {}),
    ...(nights != null ? { nights } : {}),
    ...(nights != null
      ? { nightsSource: statedNights != null ? ("SOURCE" as const) : ("CALCULATED" as const) }
      : {}),
    ...(int(travelRow.days) != null
      ? { days: int(travelRow.days) }
      : nights != null
        ? { days: nights + 1 }
        : {}),
    ...(str(travelRow.destination) ? { destination: str(travelRow.destination) } : {}),
    ...(str(travelRow.departureCity) ? { departureCity: str(travelRow.departureCity) } : {}),
  };

  // A stated nights count that contradicts the date span is a source conflict.
  if (statedNights != null && calculatedNights != null && statedNights !== calculatedNights) {
    conflicts.push({
      field: "travel.nights",
      values: [String(statedNights), String(calculatedNights)],
      note: "Stated night count does not match the departure/return span",
    });
  }

  /* --- ticket ------------------------------------------------------------ */

  const ticketRow = asObject(json.ticket) ?? {};
  const ticketCategory = str(ticketRow.category);
  const ticketContext = [ticketCategory, str(ticketRow.seatingArea), str(ticketRow.stand)]
    .filter(Boolean)
    .join(" ");
  const ticketOptions = normalizeTicketOptions(ticketRow.options, currency);
  const seatsTogetherSignals = detectSeatsTogether(ticketContext || markdown.slice(0, 4000));
  const seatsTogetherValue = bool(ticketRow.seatsTogether) ?? seatsTogetherSignals.seatsTogether;
  const seatsTogetherCount = int(ticketRow.seatsTogetherCount) ?? seatsTogetherSignals.count;
  const deliveryText = str(ticketRow.deliveryMethod);
  const normalizedDelivery = normalizeDeliveryMethod(deliveryText ?? markdown.slice(0, 4000));

  const ticket: TicketInfo = {
    ...(bool(ticketRow.included) != null ? { included: bool(ticketRow.included) } : {}),
    ...(num(ticketRow.price) != null ? { price: num(ticketRow.price) } : {}),
    ...(bool(ticketRow.official) ?? detectOfficialTicket(`${title} ${ticketContext}`)
      ? { official: true }
      : {}),
    ...(bool(ticketRow.guaranteed) ?? detectGuaranteedTicket(`${title} ${ticketContext}`)
      ? { guaranteed: true }
      : {}),
    ...(ticketCategory ? { category: ticketCategory } : {}),
    ...(str(ticketRow.categoryNumber) ?? parseCategoryNumber(ticketCategory)
      ? { categoryNumber: str(ticketRow.categoryNumber) ?? parseCategoryNumber(ticketCategory) }
      : {}),
    ...(normalizeTicketArea(ticketContext) ? { normalizedArea: normalizeTicketArea(ticketContext) } : {}),
    ...(normalizeTicketTier(ticketContext) ? { normalizedTier: normalizeTicketTier(ticketContext) } : {}),
    ...(str(ticketRow.seatingArea) ? { seatingArea: str(ticketRow.seatingArea) } : {}),
    ...(str(ticketRow.stand) ? { stand: str(ticketRow.stand) } : {}),
    ...(str(ticketRow.block) ? { block: str(ticketRow.block) } : {}),
    ...(str(ticketRow.section) ? { section: str(ticketRow.section) } : {}),
    ...(str(ticketRow.row) ? { row: str(ticketRow.row) } : {}),
    ...(seatsTogetherValue != null ? { seatsTogether: seatsTogetherValue } : {}),
    ...(seatsTogetherCount != null ? { seatsTogetherCount } : {}),
    ...(deliveryText ? { deliveryMethod: deliveryText } : {}),
    ...(normalizedDelivery ? { normalizedDeliveryMethod: normalizedDelivery } : {}),
    ...(str(ticketRow.deliveryTiming) ? { deliveryTiming: str(ticketRow.deliveryTiming) } : {}),
    ...(ticketOptions.length ? { options: ticketOptions } : {}),
  };
  confidence["ticket.category"] = ticketCategory ? "MEDIUM" : "LOW";

  /* --- flight ------------------------------------------------------------ */

  const flightRow = asObject(json.flight) ?? {};
  const outbound = normalizeSegment(flightRow.outbound);
  const inbound = normalizeSegment(flightRow.inbound);
  const flight: FlightInfo | undefined =
    Object.keys(flightRow).length > 0
      ? {
          ...(bool(flightRow.included) != null ? { included: bool(flightRow.included) } : {}),
          ...(str(flightRow.airline) ?? outbound?.airline
            ? { airline: str(flightRow.airline) ?? outbound?.airline }
            : {}),
          ...(bool(flightRow.isDirect) != null ? { isDirect: bool(flightRow.isDirect) } : {}),
          ...(outbound ? { outbound } : {}),
          ...(inbound ? { inbound } : {}),
          ...(normalizeBaggage(flightRow.baggage) ? { baggage: normalizeBaggage(flightRow.baggage) } : {}),
          ...(str(flightRow.sourceText) ? { sourceText: str(flightRow.sourceText) } : {}),
        }
      : undefined;

  /* --- hotel ------------------------------------------------------------- */

  const hotelRow = asObject(json.hotel) ?? {};
  const hotelOptions = normalizeHotelOptions(hotelRow.options, currency);
  const hotelMealPlanText = str(hotelRow.mealPlan);
  const hotel: HotelInfo | undefined =
    Object.keys(hotelRow).length > 0
      ? {
          ...(bool(hotelRow.included) != null ? { included: bool(hotelRow.included) } : {}),
          ...(str(hotelRow.name) ? { name: str(hotelRow.name) } : {}),
          ...(parseStars(hotelRow.stars) != null ? { stars: parseStars(hotelRow.stars) } : {}),
          ...(num(hotelRow.rating) != null ? { rating: num(hotelRow.rating) } : {}),
          ...(str(hotelRow.address) ? { address: str(hotelRow.address) } : {}),
          ...(str(hotelRow.area) ? { area: str(hotelRow.area) } : {}),
          ...(str(hotelRow.roomType) ? { roomType: str(hotelRow.roomType) } : {}),
          ...(str(hotelRow.occupancy) ? { occupancy: str(hotelRow.occupancy) } : {}),
          ...(hotelMealPlanText
            ? {
                mealPlan: normalizeMealPlan(hotelMealPlanText),
                mealPlanSourceText: hotelMealPlanText,
              }
            : {}),
          ...(parseDate(hotelRow.checkIn) ? { checkIn: parseDate(hotelRow.checkIn) } : {}),
          ...(parseDate(hotelRow.checkOut) ? { checkOut: parseDate(hotelRow.checkOut) } : {}),
          ...(int(hotelRow.nights) != null ? { nights: int(hotelRow.nights) } : {}),
          ...(hotelOptions.length ? { options: hotelOptions } : {}),
        }
      : undefined;
  confidence["hotel.name"] = hotel?.name ? "HIGH" : "LOW";

  /* --- availability ------------------------------------------------------ */

  const availabilityRow = asObject(json.availability) ?? {};
  const availabilityMessage = str(availabilityRow.sourceMessage);
  const availabilityQuantity =
    int(availabilityRow.quantity) ?? parseAvailabilityQuantity(availabilityMessage);
  const availability: AvailabilityInfo = {
    status:
      normalizeAvailability(availabilityRow.status) ??
      normalizeAvailability(availabilityMessage) ??
      "UNKNOWN",
    ...(availabilityQuantity != null ? { quantity: availabilityQuantity } : {}),
    ...(availabilityMessage ? { sourceMessage: availabilityMessage } : {}),
  };

  /* --- type -------------------------------------------------------------- */

  const declaredType = str(json.productType);
  const productType =
    declaredType &&
    ["FULL_PACKAGE", "TICKET_ONLY", "HOTEL_PLUS_TICKET", "FLIGHT_PLUS_TICKET", "HOSPITALITY"].includes(
      declaredType,
    )
      ? (declaredType as NormalizedProduct["productType"])
      : inferProductType({
          ...(flight?.included != null ? { flightIncluded: flight.included } : {}),
          ...(hotel?.included != null ? { hotelIncluded: hotel.included } : {}),
          ...(ticket.included != null ? { ticketIncluded: ticket.included } : {}),
          text: `${title} ${markdown.slice(0, 3000)}`,
        });

  /* --- assemble ---------------------------------------------------------- */

  const canonicalUrl = raw.canonicalUrl || canonicalizeUrl(raw.sourceUrl) || raw.sourceUrl;
  const sourceProductId = str(json.sourceProductId) ?? options.productIdFromUrl?.(canonicalUrl);

  const transfers = normalizeTransfers(json.transfers);
  const benefits = normalizeBenefits(json.benefits);
  const cancellation = normalizeCancellation(json.cancellation);

  const product: NormalizedProduct = {
    provider: options.provider,
    ...(sourceProductId ? { sourceProductId } : {}),
    sourceUrl: raw.sourceUrl,
    canonicalUrl,
    productType,
    title,
    event,
    travel,
    pricing,
    ...(Object.keys(ticket).length ? { ticket } : {}),
    ...(flight ? { flight } : {}),
    ...(hotel ? { hotel } : {}),
    ...(transfers.length ? { transfers } : {}),
    ...(benefits.length ? { benefits } : {}),
    availability,
    ...(cancellation ? { cancellation } : {}),
    extras: normalizeExtras(json.extras),
    fieldConfidence: confidence,
    dataConflicts: conflicts,
    scrapedAt: raw.fetchedAt,
    rawRecordId: raw.rawRecordId ?? "",
    extractionVersion: raw.extractionVersion,
    extractionMethod: raw.extractionMethod,
  };

  return options.refine ? options.refine(product, raw, json) : product;
}
