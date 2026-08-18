"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, X } from "lucide-react";

import type { ProductDetail } from "@/lib/queries";
import {
  availabilityLabel,
  formatDate,
  formatNights,
  formatPrice,
  mealPlanLabel,
  NOT_AVAILABLE,
  PRICE_BASIS_LABELS_HE,
  productTypeLabel,
  ticketAreaLabel,
  ticketTierLabel,
  formatDateTime,
} from "@/lib/format";
import { Badge, Field, Price, PriceChange, SourceLink } from "@/components/ui/primitives";
import { PriceSparkline } from "@/components/product/price-sparkline";

/**
 * Product detail drawer.
 *
 * Opened by `?product=<id>` so a package can be linked to directly, and closed
 * by removing the parameter — clicking a package never navigates away from the
 * screen the analyst was reading.
 */
export function ProductDrawer() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const productId = searchParams.get("product");

  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const close = useCallback(() => {
    const next = new URLSearchParams(searchParams.toString());
    next.delete("product");
    const qs = next.toString();
    router.push(qs ? `?${qs}` : window.location.pathname, { scroll: false });
  }, [router, searchParams]);

  useEffect(() => {
    if (!productId) {
      setDetail(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/products/${productId}`)
      .then(async (response) => {
        const body = await response.json();
        if (cancelled) return;
        if (!response.ok) {
          setError(body.error ?? "אירעה שגיאה בטעינת המוצר");
          setDetail(null);
          return;
        }
        setDetail(body as ProductDetail);
      })
      .catch(() => {
        if (!cancelled) setError("אירעה שגיאה בטעינת המוצר");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [productId]);

  useEffect(() => {
    if (!productId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [productId, close]);

  if (!productId) return null;

  const product = detail?.product;

  return (
    <div className="fixed inset-0 z-40 flex" role="dialog" aria-modal="true" aria-label="פרטי חבילה">
      <button
        type="button"
        aria-label="סגירה"
        onClick={close}
        className="flex-1 bg-black/40 backdrop-blur-[2px]"
      />

      <aside className="table-scroll h-full w-full max-w-md overflow-y-auto border-l border-[var(--color-border)] bg-[var(--color-surface)] shadow-2xl sm:max-w-lg">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs text-[var(--color-ink-muted)]">
              {product ? (product.providerNameHe ?? product.providerName) : "טוען…"}
            </p>
            <h2 className="truncate text-sm font-bold">{product?.title ?? ""}</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="סגירה"
            className="rounded-lg p-1.5 text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
          >
            <X className="size-4" aria-hidden />
          </button>
        </header>

        {loading ? <p className="px-4 py-8 text-center text-xs text-[var(--color-ink-muted)]">טוען…</p> : null}
        {error ? <p className="px-4 py-8 text-center text-xs text-[var(--color-warn)]">{error}</p> : null}

        {detail && product ? <DrawerBody detail={detail} /> : null}
      </aside>
    </div>
  );
}

function DrawerBody({ detail }: { detail: ProductDetail }) {
  const { product, metrics, ticketOptions, hotelOptions, flightSegments, extras, history } = detail;

  return (
    <div className="flex flex-col gap-5 px-4 py-4">
      {product.dataConflicts.length > 0 ? (
        <p className="flex items-start gap-2 rounded-lg bg-[var(--color-warn-soft)] px-3 py-2 text-xs text-[var(--color-warn)]">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            מידע לא עקבי באתר המקור:{" "}
            {product.dataConflicts.map((conflict) => conflict.field).join(", ")}
          </span>
        </p>
      ) : null}

      {/* ---------------------------------------------------------- מחיר */}
      <Section title="מחיר">
        <div className="mb-2 flex items-baseline gap-3">
          <Price
            amount={product.price}
            currency={product.currency}
            isFrom={product.isFromPrice}
            className="text-lg"
          />
          <PriceChange
            delta={product.priceDelta}
            deltaPct={product.priceDeltaPct}
            currency={product.currency}
            isNew={product.isNew}
          />
        </div>
        <dl className="divide-y divide-[var(--color-border)]">
          <Field label="בסיס מחיר" value={PRICE_BASIS_LABELS_HE[product.priceBasis]} />
          {product.occupancy ? <Field label="הרכב" value={occupancyHe(product.occupancy)} /> : null}
          <Field
            label="מחיר אתמול"
            value={
              product.previousPrice != null
                ? formatPrice(product.previousPrice, product.currency)
                : NOT_AVAILABLE
            }
          />
          <Field
            label="מחיר מינימום"
            value={
              metrics?.historicalMin != null
                ? formatPrice(metrics.historicalMin, product.currency)
                : NOT_AVAILABLE
            }
          />
          <Field
            label="מחיר מקסימום"
            value={
              metrics?.historicalMax != null
                ? formatPrice(metrics.historicalMax, product.currency)
                : NOT_AVAILABLE
            }
          />
          {product.originalPrice != null ? (
            <Field
              label="מחיר מקורי באתר"
              value={formatPrice(product.originalPrice, product.currency)}
            />
          ) : null}
        </dl>

        {history.length > 1 ? (
          <div className="mt-3">
            <PriceSparkline points={history} currency={product.currency} />
          </div>
        ) : null}
      </Section>

      {/* --------------------------------------------------------- כרטיס */}
      <Section title="כרטיס">
        <dl className="divide-y divide-[var(--color-border)]">
          <Field label="כרטיס כלול" value={boolHe(product.ticketIncluded)} />
          <Field label="כרטיס רשמי" value={boolHe(product.ticketOfficial)} />
          <Field label="קטגוריה" value={product.ticketCategory ?? NOT_AVAILABLE} />
          <Field label="אזור" value={ticketAreaLabel(product.ticketArea)} />
          <Field label="יציע" value={ticketTierLabel(product.ticketTier)} />
          <Field label="מושבים יחד" value={boolHe(product.seatsTogether)} />
          <Field label="מסירה" value={deliveryHe(product.ticketDeliveryMethod)} />
        </dl>

        {ticketOptions.length > 0 ? (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-semibold">שדרוגי כרטיס</p>
            <ul className="flex flex-col gap-1">
              {ticketOptions.map((option) => (
                <li
                  key={option.id}
                  className="flex items-baseline justify-between gap-3 rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-1.5 text-xs"
                >
                  <span className="min-w-0 truncate">
                    {option.name ?? option.category ?? ticketAreaLabel(option.area)}
                  </span>
                  <span className="numeric shrink-0 font-medium">
                    {option.includedByDefault || option.supplement === 0
                      ? "כלול"
                      : option.supplement != null
                        ? `+${formatPrice(option.supplement, option.currency ?? product.currency)}`
                        : NOT_AVAILABLE}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      {/* --------------------------------------------------------- טיסה */}
      <Section title="טיסה">
        <dl className="divide-y divide-[var(--color-border)]">
          <Field label="טיסה כלולה" value={boolHe(product.flightIncluded)} />
          <Field label="חברת תעופה" value={product.airline ?? NOT_AVAILABLE} />
          <Field label="טיסה ישירה" value={boolHe(product.directFlight)} />
        </dl>

        {flightSegments.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-1.5">
            {flightSegments.map((segment) => (
              <li key={segment.id} className="rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-2 text-xs">
                <p className="font-semibold">
                  {segment.direction === "OUTBOUND" ? "הלוך" : "חזור"}
                  {segment.flightNumber ? (
                    <span className="numeric mr-2 font-normal text-[var(--color-ink-muted)]">
                      {segment.flightNumber}
                    </span>
                  ) : null}
                </p>
                <p className="numeric mt-0.5 text-[var(--color-ink-muted)]">
                  {segment.departureAirport ?? "?"} → {segment.arrivalAirport ?? "?"}
                  {segment.departureTime ? ` · ${segment.departureTime.slice(0, 5)}` : ""}
                  {segment.arrivalTime ? `–${segment.arrivalTime.slice(0, 5)}` : ""}
                </p>
                {segment.departureDate ? (
                  <p className="numeric text-[10px] text-[var(--color-ink-subtle)]">
                    {formatDate(segment.departureDate)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      {/* ---------------------------------------------------------- מלון */}
      <Section title="מלון">
        <dl className="divide-y divide-[var(--color-border)]">
          <Field label="מלון כלול" value={boolHe(product.hotelIncluded)} />
          <Field label="שם המלון" value={product.hotelName ?? NOT_AVAILABLE} />
          <Field
            label="כוכבים"
            value={product.hotelStars != null ? `${product.hotelStars}★` : NOT_AVAILABLE}
          />
          <Field label="סוג חדר" value={product.hotelRoomType ?? NOT_AVAILABLE} />
          <Field label="ארוחות" value={mealPlanLabel(product.mealPlan)} />
          <Field
            label="מספר לילות"
            value={formatNights(product.nights)}
            {...(product.nightsSource === "CALCULATED" ? { hint: "מחושב מתאריכי הנסיעה" } : {})}
          />
        </dl>

        {hotelOptions.length > 1 ? (
          <div className="mt-3">
            <p className="mb-1.5 text-xs font-semibold">מלונות לבחירה</p>
            <ul className="flex flex-col gap-1">
              {hotelOptions.map((option) => (
                <li
                  key={option.id}
                  className="flex items-baseline justify-between gap-3 rounded-lg bg-[var(--color-surface-muted)] px-2.5 py-1.5 text-xs"
                >
                  <span className="min-w-0 truncate">
                    {option.name ?? NOT_AVAILABLE}
                    {option.stars != null ? ` · ${option.stars}★` : ""}
                    {option.mealPlan !== "UNKNOWN" ? ` · ${mealPlanLabel(option.mealPlan)}` : ""}
                  </span>
                  <span className="numeric shrink-0 font-medium">
                    {option.includedByDefault || option.supplement === 0
                      ? "כלול"
                      : option.supplement != null
                        ? `+${formatPrice(option.supplement, option.currency ?? product.currency)}`
                        : NOT_AVAILABLE}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      {/* -------------------------------------------------------- נוספים */}
      <Section title="נוספים">
        <dl className="divide-y divide-[var(--color-border)]">
          <Field label="סוג מוצר" value={productTypeLabel(product.productType)} />
          <Field label="זמינות" value={availabilityLabel(product.availabilityStatus)} />
          {product.availabilityMessage ? (
            <Field label="הודעת זמינות" value={product.availabilityMessage} />
          ) : null}
          <Field label="יעד" value={product.destination ?? NOT_AVAILABLE} />
        </dl>

        {extras.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {extras.map((extra) => (
              <li key={extra.id}>
                <Badge tone={extra.included ? "down" : "neutral"}>
                  {extra.name}
                  {extra.price != null ? (
                    <span className="numeric">+{formatPrice(extra.price, extra.currency)}</span>
                  ) : null}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      {/* ---------------------------------------------------------- מקור */}
      <Section title="מקור">
        <div className="flex items-center justify-between gap-3">
          <SourceLink href={product.sourceUrl} label="מעבר לחבילה המקורית" />
          <span className="numeric text-[10px] text-[var(--color-ink-subtle)]">
            נבדק: {formatDateTime(product.lastScrapedAt)}
          </span>
        </div>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-bold text-[var(--color-ink-muted)]">{title}</h3>
      {children}
    </section>
  );
}

function boolHe(value: boolean | null | undefined): string {
  if (value == null) return NOT_AVAILABLE;
  return value ? "כן" : "לא";
}

function occupancyHe(value: string): string {
  switch (value) {
    case "TWO_ADULTS_SHARED_ROOM":
      return "זוג בחדר";
    case "SINGLE_OCCUPANCY":
      return "יחיד בחדר";
    case "THREE_ADULTS_SHARED_ROOM":
      return "שלושה בחדר";
    case "FOUR_ADULTS_SHARED_ROOM":
      return "ארבעה בחדר";
    default:
      return value;
  }
}

function deliveryHe(value: string | null): string {
  if (!value) return NOT_AVAILABLE;
  switch (value) {
    case "MOBILE_TICKET":
      return "כרטיס מובייל";
    case "E_TICKET":
      return "כרטיס אלקטרוני";
    case "APP_TICKET":
      return "באפליקציה";
    case "HOTEL_DELIVERY":
      return "מסירה במלון";
    case "BOX_OFFICE":
      return "איסוף באצטדיון";
    case "COURIER":
      return "שליח";
    default:
      return value;
  }
}
