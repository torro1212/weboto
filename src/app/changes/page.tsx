import { ProductDrawer } from "@/components/product/product-drawer";
import {
  Card,
  EmptyState,
  NotConfigured,
  PageHeader,
  SectionTitle,
  SourceLink,
} from "@/components/ui/primitives";
import {
  CHANGE_TYPE_LABELS_HE,
  formatDate,
  formatDelta,
  formatPct,
  formatPrice,
  NOT_AVAILABLE,
} from "@/lib/format";
import { getTodayChanges, type ChangeEntry } from "@/lib/queries";
import type { ChangeType } from "@/domain/types";

export const dynamic = "force-dynamic";

/** Everything that moved since yesterday, grouped by kind of movement. */
export default async function ChangesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const dateParam = Array.isArray(params.date) ? params.date[0] : params.date;

  const data = await getTodayChanges(dateParam);
  if (!data.configured) {
    return (
      <>
        <PageHeader title="שינויים היום" />
        <NotConfigured />
      </>
    );
  }

  const byType = (types: ChangeType[]) =>
    data.changes.filter((change) => types.includes(change.changeType as ChangeType));

  const priceDown = byType(["PRICE_DOWN"]);
  const priceUp = byType(["PRICE_UP"]);
  const newProducts = byType(["NEW_PRODUCT"]);
  const removed = byType(["REMOVED"]);
  const structural = byType([
    "TICKET_CATEGORY_CHANGED",
    "HOTEL_CHANGED",
    "FLIGHT_CHANGED",
    "DATES_CHANGED",
    "AVAILABILITY_CHANGED",
    "SOLD_OUT",
    "RETURNED_TO_STOCK",
  ]);

  const empty = data.changes.length === 0;

  return (
    <>
      <PageHeader
        title="שינויים היום"
        description={`כל השינויים שזוהו בתאריך ${formatDate(data.date)}`}
      />

      {empty ? (
        <EmptyState
          title="לא נרשמו שינויים"
          description="לא זוהו שינויים בתאריך זה. ייתכן שהסריקה טרם רצה, או שלא היו שינויים בשוק."
        />
      ) : (
        <div className="flex flex-col gap-7">
          <ChangeSection title="ירידות מחיר" tone="down" changes={priceDown} />
          <ChangeSection title="עליות מחיר" tone="up" changes={priceUp} />
          <ChangeSection title="חבילות חדשות" tone="new" changes={newProducts} />
          <ChangeSection title="חבילות שנעלמו" tone="warn" changes={removed} />
          <ChangeSection title="שינויים נוספים" tone="neutral" changes={structural} />
        </div>
      )}

      <ProductDrawer />
    </>
  );
}

function ChangeSection({
  title,
  tone,
  changes,
}: {
  title: string;
  tone: "down" | "up" | "new" | "warn" | "neutral";
  changes: ChangeEntry[];
}) {
  if (changes.length === 0) return null;

  const accent = {
    down: "text-[var(--color-down)]",
    up: "text-[var(--color-up)]",
    new: "text-[var(--color-new)]",
    warn: "text-[var(--color-warn)]",
    neutral: "text-[var(--color-ink-muted)]",
  }[tone];

  return (
    <section>
      <SectionTitle count={changes.length}>{title}</SectionTitle>
      <Card>
        <ul className="divide-y divide-[var(--color-border)]">
          {changes.map((change) => (
            <li key={change.id} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
              <a
                href={`?product=${change.productId}`}
                className="min-w-0 flex-1 text-right hover:underline"
              >
                <span className="block text-xs font-semibold">
                  {change.eventName ?? change.productTitle}
                </span>
                <span className="block truncate text-[11px] text-[var(--color-ink-subtle)]">
                  {change.providerName} · {change.productTitle}
                </span>
              </a>

              <span className={`text-xs font-semibold ${accent}`}>
                {renderMovement(change)}
              </span>

              <SourceLink href={change.productUrl} />
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function renderMovement(change: ChangeEntry): React.ReactNode {
  if (change.changeType === "PRICE_DOWN" || change.changeType === "PRICE_UP") {
    return (
      <>
        <span className="numeric">
          {formatPrice(Number(change.oldValue), change.currency)} →{" "}
          {formatPrice(Number(change.newValue), change.currency)}
        </span>
        <span className="numeric mr-2">
          {formatDelta(change.priceDelta, change.currency)} ({formatPct(change.priceDeltaPct)})
        </span>
      </>
    );
  }

  if (change.changeType === "NEW_PRODUCT") {
    return (
      <span className="numeric">
        חדש · {formatPrice(change.currentPrice, change.currency)}
      </span>
    );
  }

  if (change.changeType === "REMOVED") {
    return <>הוסר{change.notes ? ` · ${change.notes}` : ""}</>;
  }

  const label = CHANGE_TYPE_LABELS_HE[change.changeType as ChangeType] ?? change.changeType;
  if (change.oldValue && change.newValue) {
    return (
      <>
        {label}: {change.oldValue} → {change.newValue}
      </>
    );
  }
  return <>{label}{change.newValue ? `: ${change.newValue}` : ""}{!change.newValue && !change.oldValue ? ` (${NOT_AVAILABLE})` : ""}</>;
}
