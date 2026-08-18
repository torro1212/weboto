import { AlertTriangle, MapPin } from "lucide-react";

import { ProductDrawer } from "@/components/product/product-drawer";
import {
  Badge,
  Card,
  ConfidenceBadge,
  ConflictBadge,
  EmptyState,
  NotConfigured,
  PageHeader,
  Price,
  PriceChange,
  ProviderBadge,
  SourceLink,
} from "@/components/ui/primitives";
import {
  availabilityLabel,
  formatDate,
  formatDateRange,
  formatDelta,
  formatNights,
  formatPrice,
  NOT_AVAILABLE,
  ticketAreaLabel,
} from "@/lib/format";
import { getEventGroups, type DashboardProduct, type EventGroup } from "@/lib/queries";

export const dynamic = "force-dynamic";

/**
 * The primary screen: packages grouped under the match they belong to.
 *
 * Travel packages and ticket-only products are shown in separate sections and
 * are never mixed into one price ranking.
 */
export default async function EventsPage() {
  const data = await getEventGroups();
  if (!data.configured) {
    return (
      <>
        <PageHeader title="משחקים ואירועים" />
        <NotConfigured />
      </>
    );
  }

  if (data.groups.length === 0) {
    return (
      <>
        <PageHeader title="משחקים ואירועים" />
        <EmptyState
          title="לא נמצאו אירועים"
          description="אירועים נוצרים לאחר שהסריקה מזהה חבילות ומשייכת אותן למשחק. יש להריץ סריקה תחילה."
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="משחקים ואירועים"
        description="כל החבילות בשוק, מקובצות לפי המשחק שאליו הן משויכות"
      />
      <div className="flex flex-col gap-5">
        {data.groups.map((group) => (
          <EventCard key={group.eventId} group={group} />
        ))}
      </div>
      <ProductDrawer />
    </>
  );
}

function EventCard({ group }: { group: EventGroup }) {
  return (
    <Card as="article" className="overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 border-b border-[var(--color-border)] px-4 py-3.5">
        <div className="min-w-0">
          <h2 className="text-base font-bold">{group.eventName}</h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
            <span className="numeric">{formatDate(group.eventDate)}</span>
            {group.eventTime ? <span className="numeric">{group.eventTime.slice(0, 5)}</span> : null}
            {!group.dateConfirmed && group.eventDate ? (
              <Badge tone="warn">
                <AlertTriangle className="size-3" aria-hidden />
                מועד לא סופי
              </Badge>
            ) : null}
            {group.country ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3" aria-hidden />
                {group.country}
              </span>
            ) : null}
            <span>{group.providerCount} ספקים</span>
          </p>
        </div>

        {group.lowestPackagePrice != null ? (
          <p className="text-xs text-[var(--color-ink-muted)]">
            החל מ-
            <span className="numeric mr-1 text-base font-bold text-[var(--color-ink)]">
              {formatPrice(group.lowestPackagePrice, group.lowestPackageCurrency)}
            </span>
          </p>
        ) : null}
      </header>

      {group.packages.length > 0 ? (
        <section>
          <h3 className="px-4 pt-3 text-xs font-semibold text-[var(--color-ink-muted)]">
            חבילות מלאות
          </h3>
          <ProductTable products={group.packages} />
        </section>
      ) : null}

      {group.benchmark && group.benchmark.delta != null ? (
        <BenchmarkLine benchmark={group.benchmark} />
      ) : null}

      {group.tickets.length > 0 ? (
        <section className="border-t border-[var(--color-border)]">
          <h3 className="px-4 pt-3 text-xs font-semibold text-[var(--color-ink-muted)]">
            כרטיסים בלבד
          </h3>
          <ProductTable products={group.tickets} compact />
        </section>
      ) : null}
    </Card>
  );
}

function BenchmarkLine({ benchmark }: { benchmark: NonNullable<EventGroup["benchmark"]> }) {
  const delta = benchmark.delta ?? 0;
  const cheaper = delta < 0;
  const lowConfidence = (benchmark.confidence ?? 0) < 70;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--color-border)] bg-[var(--color-surface-muted)] px-4 py-2.5 text-xs">
      <span className={cheaper ? "text-[var(--color-down)]" : "text-[var(--color-up)]"}>
        <strong className="font-semibold">
          איסתא {cheaper ? "זולה ב-" : "יקרה ב-"}
          <span className="numeric">
            {formatDelta(Math.abs(delta), benchmark.currency).replace(/^[+−]/, "")}
          </span>
        </strong>{" "}
        {cheaper ? "מהמתחרה הזול ביותר" : "מהחבילה הזולה ביותר"}
      </span>
      <ConfidenceBadge confidence={benchmark.confidence} />
      {lowConfidence ? (
        <span className="text-[var(--color-warn)]">
          התאמה נמוכה — יש לבדוק את פרטי החבילות לפני הסקת מסקנה
        </span>
      ) : null}
    </div>
  );
}

function ProductTable({
  products,
  compact = false,
}: {
  products: DashboardProduct[];
  compact?: boolean;
}) {
  return (
    <div className="table-scroll">
      <table className="w-full min-w-[860px] text-right text-xs">
        <thead>
          <tr className="text-[11px] text-[var(--color-ink-subtle)]">
            <th scope="col" className="px-4 py-2 font-medium">ספק</th>
            <th scope="col" className="px-3 py-2 font-medium">מחיר</th>
            <th scope="col" className="px-3 py-2 font-medium">שינוי</th>
            {!compact ? (
              <>
                <th scope="col" className="px-3 py-2 font-medium">תאריכי חבילה</th>
                <th scope="col" className="px-3 py-2 font-medium">לילות</th>
              </>
            ) : null}
            <th scope="col" className="px-3 py-2 font-medium">כרטיס</th>
            {!compact ? (
              <>
                <th scope="col" className="px-3 py-2 font-medium">טיסה</th>
                <th scope="col" className="px-3 py-2 font-medium">מלון</th>
              </>
            ) : null}
            <th scope="col" className="px-3 py-2 font-medium">זמינות</th>
            <th scope="col" className="px-4 py-2 font-medium">מקור</th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr
              key={product.id}
              className="border-t border-[var(--color-border)] align-middle hover:bg-[var(--color-surface-muted)]"
            >
              <td className="px-4 py-2.5">
                <a
                  href={`?product=${product.id}`}
                  className="inline-flex flex-col gap-0.5 text-right hover:underline"
                >
                  <ProviderBadge
                    name={product.providerNameHe ?? product.providerName}
                    isBenchmark={product.isBenchmark}
                  />
                  <span className="max-w-[220px] truncate text-[11px] font-normal text-[var(--color-ink-subtle)]">
                    {product.title}
                  </span>
                </a>
              </td>
              <td className="px-3 py-2.5">
                <Price
                  amount={product.price}
                  currency={product.currency}
                  isFrom={product.isFromPrice}
                />
              </td>
              <td className="px-3 py-2.5">
                <PriceChange
                  delta={product.priceDelta}
                  deltaPct={product.priceDeltaPct}
                  currency={product.currency}
                  isNew={product.isNew}
                  size="sm"
                />
              </td>
              {!compact ? (
                <>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {formatDateRange(product.departureDate, product.returnDate)}
                  </td>
                  <td className="px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {formatNights(product.nights)}
                    {product.nightsSource === "CALCULATED" ? (
                      <span className="block text-[10px] text-[var(--color-ink-subtle)]">מחושב</span>
                    ) : null}
                  </td>
                </>
              ) : null}
              <td className="px-3 py-2.5">
                <span className="block max-w-[160px] truncate">
                  {product.ticketCategory ?? ticketAreaLabel(product.ticketArea)}
                </span>
                {product.ticketOfficial ? (
                  <span className="text-[10px] text-[var(--color-ink-subtle)]">רשמי</span>
                ) : null}
              </td>
              {!compact ? (
                <>
                  <td className="px-3 py-2.5">
                    <Included value={product.flightIncluded} />
                  </td>
                  <td className="px-3 py-2.5">
                    <Included value={product.hotelIncluded} />
                    {product.hotelName ? (
                      <span className="block max-w-[130px] truncate text-[10px] text-[var(--color-ink-subtle)]">
                        {product.hotelName}
                      </span>
                    ) : null}
                  </td>
                </>
              ) : null}
              <td className="px-3 py-2.5 text-[var(--color-ink-muted)]">
                {availabilityLabel(product.availabilityStatus)}
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <SourceLink href={product.sourceUrl} />
                  <ConflictBadge conflicts={product.dataConflicts} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Included({ value }: { value: boolean | null }) {
  if (value == null) return <span className="text-[var(--color-ink-subtle)]">{NOT_AVAILABLE}</span>;
  return value ? (
    <span className="text-[var(--color-down)]" title="כלול">
      ✓<span className="sr-only">כלול</span>
    </span>
  ) : (
    <span className="text-[var(--color-ink-subtle)]" title="לא כלול">
      ✗<span className="sr-only">לא כלול</span>
    </span>
  );
}
