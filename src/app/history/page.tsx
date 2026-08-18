import Link from "next/link";

import { PriceHistoryChart } from "@/components/product/price-history-chart";
import { Card, EmptyState, NotConfigured, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/format";
import { getEventPriceHistory, getEventsWithHistory } from "@/lib/queries";

export const dynamic = "force-dynamic";

const RANGES = [
  { days: 7, label: "7 ימים" },
  { days: 30, label: "30 ימים" },
  { days: 90, label: "90 ימים" },
  { days: 3650, label: "הכל" },
] as const;

/**
 * Price history for one event, with every provider tracking that event drawn on
 * the same axes.
 */
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const eventId = Array.isArray(params.event) ? params.event[0] : params.event;
  const rangeParam = Array.isArray(params.range) ? params.range[0] : params.range;
  const days = Number(rangeParam) || 30;

  const events = await getEventsWithHistory();
  if (!events.configured) {
    return (
      <>
        <PageHeader title="היסטוריית מחירים" />
        <NotConfigured />
      </>
    );
  }

  if (events.events.length === 0) {
    return (
      <>
        <PageHeader title="היסטוריית מחירים" />
        <EmptyState
          title="אין עדיין היסטוריית מחירים"
          description="היסטוריה נבנית מצילומי מצב יומיים. לאחר שתי סריקות לפחות יופיעו כאן גרפים."
        />
      </>
    );
  }

  const selectedId = eventId ?? events.events[0]?.id;
  const selected = events.events.find((event) => event.id === selectedId);
  const history = selectedId ? await getEventPriceHistory(selectedId, days) : null;

  return (
    <>
      <PageHeader
        title="היסטוריית מחירים"
        description="מעקב אחר תנועת המחירים של כל הספקים באותו אירוע"
      />

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card className="max-h-[70vh] overflow-y-auto p-2">
          <ul className="flex flex-col gap-0.5">
            {events.events.map((event) => (
              <li key={event.id}>
                <Link
                  href={`/history?event=${event.id}&range=${days}`}
                  aria-current={event.id === selectedId ? "true" : undefined}
                  className={`block rounded-lg px-2.5 py-2 text-xs transition-colors ${
                    event.id === selectedId
                      ? "bg-[var(--color-brand-soft)] font-semibold text-[var(--color-brand)]"
                      : "hover:bg-[var(--color-surface-muted)]"
                  }`}
                >
                  <span className="block truncate">{event.name}</span>
                  <span className="numeric block text-[10px] text-[var(--color-ink-subtle)]">
                    {formatDate(event.date)} · {event.providers} ספקים
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{selected?.name ?? ""}</h2>
            <nav className="flex gap-1" aria-label="טווח זמן">
              {RANGES.map((range) => (
                <Link
                  key={range.days}
                  href={`/history?event=${selectedId}&range=${range.days}`}
                  className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
                    days === range.days
                      ? "bg-[var(--color-brand-soft)] font-semibold text-[var(--color-brand)]"
                      : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
                  }`}
                >
                  {range.label}
                </Link>
              ))}
            </nav>
          </div>

          <Card className="p-4">
            {history?.configured && history.series.length > 0 ? (
              <PriceHistoryChart
                series={history.series}
                currency={history.series[0]?.currency ?? null}
              />
            ) : (
              <p className="px-4 py-10 text-center text-xs text-[var(--color-ink-muted)]">
                אין מספיק נתונים להצגת גרף בטווח שנבחר.
              </p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
