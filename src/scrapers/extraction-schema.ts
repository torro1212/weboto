/**
 * The structured-extraction contract sent to Firecrawl.
 *
 * Two rules shape this schema:
 *
 *   1. Every field is optional. The prompt tells the model to omit anything the
 *      page does not state, and the normalizer treats a missing field as NULL.
 *      Nothing here may be inferred or filled with a plausible default.
 *   2. Source wording is captured alongside normalized values (`*SourceText`),
 *      so a bad normalization can always be re-derived from what the page said.
 *
 * Bumping EXTRACTION_VERSION marks every raw record written afterwards, which
 * makes it possible to re-parse an older corpus with a newer parser.
 */

export const EXTRACTION_VERSION = "2026.08.18-1";

const stringField = { type: "string" } as const;
const numberField = { type: "number" } as const;
const booleanField = { type: "boolean" } as const;

const baggageAllowance = {
  type: "object",
  properties: {
    included: booleanField,
    optional: booleanField,
    quantity: numberField,
    weightKg: numberField,
    price: numberField,
    currency: stringField,
    sourceText: stringField,
  },
} as const;

const flightSegment = {
  type: "object",
  properties: {
    airline: stringField,
    flightNumber: stringField,
    departureAirport: stringField,
    arrivalAirport: stringField,
    departureDate: stringField,
    departureTime: stringField,
    arrivalDate: stringField,
    arrivalTime: stringField,
    isDirect: booleanField,
    connectionDetails: stringField,
    sourceText: stringField,
  },
} as const;

export const PACKAGE_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    isProductPage: {
      type: "boolean",
      description:
        "True only if this page is a single bookable package or ticket product page. False for category, listing, article or homepage.",
    },

    sourceProductId: {
      type: "string",
      description: "The site's own product/package identifier if visibly present (SKU, product number, id in the page).",
    },
    title: { type: "string", description: "The package or product title exactly as shown." },

    productType: {
      type: "string",
      enum: [
        "FULL_PACKAGE",
        "TICKET_ONLY",
        "HOTEL_PLUS_TICKET",
        "FLIGHT_PLUS_TICKET",
        "HOSPITALITY",
        "OTHER",
      ],
      description:
        "FULL_PACKAGE = flight + hotel + ticket. TICKET_ONLY = a match ticket with no travel. Choose OTHER if genuinely unclear.",
    },

    event: {
      type: "object",
      properties: {
        sport: stringField,
        competition: { type: "string", description: "League, cup or tournament name as written." },
        eventName: { type: "string", description: "The match or event name as written, e.g. 'Barcelona vs Real Madrid'." },
        homeTeam: stringField,
        awayTeam: stringField,
        performer: { type: "string", description: "For non-team events (concert, race, fight)." },
        eventDate: { type: "string", description: "Match date exactly as printed on the page." },
        eventTime: { type: "string", description: "Kick-off time exactly as printed." },
        dateConfirmed: {
          type: "boolean",
          description: "False when the page says the date is provisional / subject to change.",
        },
        timeConfirmed: { type: "boolean", description: "False when the kick-off time is marked as not yet set." },
        venue: stringField,
        city: stringField,
        country: stringField,
      },
    },

    travel: {
      type: "object",
      properties: {
        departureDate: stringField,
        returnDate: stringField,
        nights: { type: "number", description: "Only if the page states a number of nights. Do not calculate it." },
        days: { type: "number", description: "Only if the page states a number of days." },
        destination: stringField,
        departureCity: stringField,
      },
    },

    pricing: {
      type: "object",
      properties: {
        price: { type: "number", description: "The headline current price as a number, no currency symbol." },
        currency: { type: "string", description: "ISO code: EUR, USD, ILS, GBP." },
        priceBasis: {
          type: "string",
          enum: ["PER_PERSON", "PER_COUPLE", "PER_ROOM", "PER_TICKET", "TOTAL", "UNKNOWN"],
          description: "What the price covers. Use UNKNOWN if the page does not say — never assume per person.",
        },
        occupancy: { type: "string", description: "e.g. 'two adults sharing a room', as written." },
        isFromPrice: {
          type: "boolean",
          description: "True when the price is presented as 'from' / 'starting at' / 'החל מ'.",
        },
        originalPrice: { type: "number", description: "Struck-through / was price, if shown." },
        salePrice: numberField,
        priceMin: numberField,
        priceMax: numberField,
        taxesIncluded: booleanField,
        priceSourceText: { type: "string", description: "The full price line as printed, including any qualifiers." },
        fees: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: stringField,
              amount: numberField,
              currency: stringField,
              mandatory: booleanField,
            },
          },
          description: "Service fees, mandatory supplements, taxes listed separately.",
        },
      },
    },

    ticket: {
      type: "object",
      properties: {
        included: booleanField,
        price: { type: "number", description: "Ticket price when the page prices the ticket separately." },
        official: { type: "boolean", description: "True if described as an official club ticket." },
        guaranteed: booleanField,
        category: { type: "string", description: "Ticket category / seating description exactly as written." },
        categoryNumber: { type: "string", description: "e.g. '3' from 'CAT 3'." },
        seatingArea: stringField,
        stand: stringField,
        block: stringField,
        section: stringField,
        row: stringField,
        seatsTogether: booleanField,
        seatsTogetherCount: numberField,
        deliveryMethod: { type: "string", description: "How tickets are delivered, as written." },
        deliveryTiming: { type: "string", description: "When tickets are delivered, as written." },
        options: {
          type: "array",
          description:
            "EVERY ticket option or upgrade shown, including the default one. Do not return only the default.",
          items: {
            type: "object",
            properties: {
              name: stringField,
              category: stringField,
              supplement: { type: "number", description: "Extra cost over the base package, 0 if included." },
              currency: stringField,
              includedByDefault: booleanField,
              sourceText: stringField,
            },
          },
        },
      },
    },

    flight: {
      type: "object",
      properties: {
        included: booleanField,
        airline: stringField,
        isDirect: booleanField,
        outbound: flightSegment,
        inbound: flightSegment,
        baggage: {
          type: "object",
          properties: {
            personalItem: baggageAllowance,
            backpack: baggageAllowance,
            carryOn: baggageAllowance,
            trolley: baggageAllowance,
            checked: baggageAllowance,
            sourceText: stringField,
          },
        },
        sourceText: stringField,
      },
    },

    hotel: {
      type: "object",
      properties: {
        included: booleanField,
        name: stringField,
        stars: numberField,
        rating: numberField,
        address: stringField,
        area: stringField,
        roomType: stringField,
        occupancy: stringField,
        mealPlan: { type: "string", description: "Board basis exactly as written." },
        checkIn: stringField,
        checkOut: stringField,
        nights: numberField,
        options: {
          type: "array",
          description: "EVERY hotel choice offered on the page, not only the first or cheapest.",
          items: {
            type: "object",
            properties: {
              name: stringField,
              stars: numberField,
              rating: numberField,
              address: stringField,
              area: stringField,
              roomType: stringField,
              occupancy: stringField,
              mealPlan: stringField,
              supplement: numberField,
              currency: stringField,
              includedByDefault: booleanField,
              sourceText: stringField,
            },
          },
        },
      },
    },

    transfers: {
      type: "array",
      items: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: [
              "AIRPORT_TO_HOTEL",
              "HOTEL_TO_AIRPORT",
              "HOTEL_TO_STADIUM",
              "STADIUM_TO_HOTEL",
              "PRIVATE",
              "SHARED",
              "SHUTTLE",
              "OTHER",
            ],
          },
          included: booleanField,
          optional: booleanField,
          price: numberField,
          currency: stringField,
          description: stringField,
          sourceText: stringField,
        },
      },
    },

    benefits: {
      type: "array",
      description:
        "Every additional benefit shown: hospitality lounge, food, drinks, VIP entrance, stadium tour, museum, merchandise, match programme, dedicated representative, early access, and anything else. Do not discard unusual items.",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["VIP", "BENEFIT", "BAGGAGE", "OTHER"] },
          name: stringField,
          included: booleanField,
          optional: booleanField,
          price: numberField,
          currency: stringField,
          description: stringField,
          sourceText: stringField,
        },
      },
    },

    availability: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["AVAILABLE", "SOLD_OUT", "LIMITED", "ON_REQUEST", "WAITLIST", "UNKNOWN"],
        },
        quantity: { type: "number", description: "Only when a numeric remaining quantity is displayed." },
        sourceMessage: {
          type: "string",
          description: "The availability wording as printed, e.g. 'Only 4 left at this price'.",
        },
      },
    },

    cancellation: {
      type: "object",
      properties: {
        cancellationAllowed: booleanField,
        cancellationDeadline: stringField,
        cancellationFee: numberField,
        nonRefundable: booleanField,
        changeFee: numberField,
        postponementTerms: stringField,
        eventCancellationTerms: stringField,
        ticketDeliveryConditions: stringField,
        rawText: { type: "string", description: "The cancellation/terms block verbatim." },
      },
    },

    extras: {
      type: "array",
      description:
        "Any other useful labelled information on the page that does not fit the fields above. Keep it rather than dropping it.",
      items: {
        type: "object",
        properties: {
          label: stringField,
          value: stringField,
        },
      },
    },

    conflictingFields: {
      type: "array",
      description:
        "Fields where the page states two different values in different places (e.g. 'Category 3' in the title and 'Category 4' in the details). List each field with every value seen. Do not pick one.",
      items: {
        type: "object",
        properties: {
          field: stringField,
          values: { type: "array", items: stringField },
        },
      },
    },
  },
  required: ["isProductPage"],
} as const;

export const PACKAGE_EXTRACTION_PROMPT = `You are extracting a sports travel product from a commercial web page. The page may be in Hebrew, English, or a mix.

Rules, in priority order:
1. Extract ONLY what the page actually states. If a field is not present, omit it. Never guess, never infer, never fill in a typical value.
2. Do not translate values that are identifiers or wording we need verbatim (ticket category, hotel name, availability message, price line). Keep them in the original language.
3. Capture EVERY ticket option and EVERY hotel option shown, not just the default or the cheapest.
4. Never convert a price. Report the number and currency exactly as displayed.
5. If the price is a "from"/"starting at"/"החל מ" price, set isFromPrice true.
6. If the page states the price is per couple or per room, set priceBasis accordingly. Only use PER_PERSON when the page says so. Otherwise use UNKNOWN.
7. If the page contradicts itself about a field, list it in conflictingFields with every value seen instead of choosing one.
8. Set isProductPage false for category listings, search results, blog posts and homepages.`;

/** URL-listing extraction, used when Map/Crawl need help finding product links. */
export const LISTING_EXTRACTION_SCHEMA = {
  type: "object",
  properties: {
    productUrls: {
      type: "array",
      description: "Absolute URLs of individual package or ticket product pages linked from this listing.",
      items: { type: "string" },
    },
    nextPageUrl: {
      type: "string",
      description: "Absolute URL of the next page of results, if pagination exists.",
    },
    categoryUrls: {
      type: "array",
      description: "Absolute URLs of further category, league or team listing pages linked from here.",
      items: { type: "string" },
    },
  },
} as const;

export const LISTING_EXTRACTION_PROMPT = `List the links on this page that lead to individual bookable sports packages or ticket products. Return absolute URLs only. Also return the next-page URL if the listing is paginated, and links to further category, league or team listing pages. Do not invent URLs that are not present on the page.`;
