"use client";

import { useMemo, useState } from "react";
import { Columns3 } from "lucide-react";

import { cn } from "@/lib/cn";
import type { DashboardProduct } from "@/lib/queries";
import {
  availabilityLabel,
  formatDate,
  formatDateTime,
  formatNights,
  formatPrice,
  mealPlanLabel,
  NOT_AVAILABLE,
  PRICE_BASIS_LABELS_HE,
  productTypeLabel,
  ticketAreaLabel,
} from "@/lib/format";
import { PriceChange, SourceLink } from "@/components/ui/primitives";

/**
 * The advanced "כל החבילות" table.
 *
 * Every collected field is available; only a readable default set is visible.
 * This is the one place in the dashboard where horizontal scrolling is allowed.
 */

interface ColumnDef {
  key: string;
  label: string;
  defaultVisible: boolean;
  align?: "start" | "end";
  render: (product: DashboardProduct) => React.ReactNode;
}

const COLUMNS: ColumnDef[] = [
  {
    key: "provider",
    label: "אתר",
    defaultVisible: true,
    render: (p) => (
      <span className={cn("font-semibold", p.isBenchmark && "text-[var(--color-brand)]")}>
        {p.providerNameHe ?? p.providerName}
      </span>
    ),
  },
  {
    key: "title",
    label: "חבילה / משחק",
    defaultVisible: true,
    render: (p) => (
      <a href={`?product=${p.id}`} className="block max-w-[280px] truncate hover:underline">
        {p.eventName ?? p.title}
        <span className="block truncate text-[10px] text-[var(--color-ink-subtle)]">{p.title}</span>
      </a>
    ),
  },
  { key: "productType", label: "סוג מוצר", defaultVisible: false, render: (p) => productTypeLabel(p.productType) },
  {
    key: "eventDate",
    label: "תאריך משחק",
    defaultVisible: true,
    render: (p) => <span className="numeric">{formatDate(p.eventDate)}</span>,
  },
  {
    key: "departureDate",
    label: "יציאה",
    defaultVisible: true,
    render: (p) => <span className="numeric">{formatDate(p.departureDate)}</span>,
  },
  {
    key: "returnDate",
    label: "חזרה",
    defaultVisible: true,
    render: (p) => <span className="numeric">{formatDate(p.returnDate)}</span>,
  },
  {
    key: "price",
    label: "מחיר",
    defaultVisible: true,
    render: (p) => (
      <span className="numeric font-semibold">
        {p.isFromPrice ? <span className="text-[10px] font-normal">החל מ-</span> : null}
        {formatPrice(p.price, p.currency)}
      </span>
    ),
  },
  {
    key: "delta",
    label: "שינוי מאתמול",
    defaultVisible: true,
    render: (p) => (
      <PriceChange delta={p.priceDelta} deltaPct={p.priceDeltaPct} currency={p.currency} isNew={p.isNew} size="sm" />
    ),
  },
  {
    key: "deltaPct",
    label: "שינוי %",
    defaultVisible: false,
    render: (p) => (
      <span className="numeric">{p.priceDeltaPct != null ? `${p.priceDeltaPct}%` : NOT_AVAILABLE}</span>
    ),
  },
  {
    key: "previousPrice",
    label: "מחיר אתמול",
    defaultVisible: false,
    render: (p) => <span className="numeric">{formatPrice(p.previousPrice, p.currency)}</span>,
  },
  { key: "currency", label: "מטבע", defaultVisible: false, render: (p) => p.currency ?? NOT_AVAILABLE },
  {
    key: "priceBasis",
    label: "בסיס מחיר",
    defaultVisible: false,
    render: (p) => PRICE_BASIS_LABELS_HE[p.priceBasis],
  },
  {
    key: "isFrom",
    label: "החל מ-",
    defaultVisible: false,
    render: (p) => (p.isFromPrice ? "כן" : "לא"),
  },
  {
    key: "ticketIncluded",
    label: "כרטיס",
    defaultVisible: true,
    render: (p) => <Bool value={p.ticketIncluded} />,
  },
  {
    key: "ticketCategory",
    label: "קטגוריית כרטיס",
    defaultVisible: false,
    render: (p) => <span className="block max-w-[160px] truncate">{p.ticketCategory ?? NOT_AVAILABLE}</span>,
  },
  {
    key: "ticketArea",
    label: "אזור ישיבה",
    defaultVisible: false,
    render: (p) => ticketAreaLabel(p.ticketArea),
  },
  {
    key: "seatsTogether",
    label: "מושבים יחד",
    defaultVisible: false,
    render: (p) => <Bool value={p.seatsTogether} />,
  },
  {
    key: "flightIncluded",
    label: "טיסה",
    defaultVisible: true,
    render: (p) => <Bool value={p.flightIncluded} />,
  },
  { key: "airline", label: "חברת תעופה", defaultVisible: false, render: (p) => p.airline ?? NOT_AVAILABLE },
  {
    key: "directFlight",
    label: "טיסה ישירה",
    defaultVisible: false,
    render: (p) => <Bool value={p.directFlight} />,
  },
  {
    key: "hotelIncluded",
    label: "מלון",
    defaultVisible: true,
    render: (p) => <Bool value={p.hotelIncluded} />,
  },
  {
    key: "hotelName",
    label: "שם מלון",
    defaultVisible: false,
    render: (p) => <span className="block max-w-[160px] truncate">{p.hotelName ?? NOT_AVAILABLE}</span>,
  },
  {
    key: "hotelStars",
    label: "דירוג מלון",
    defaultVisible: false,
    render: (p) => (p.hotelStars != null ? `${p.hotelStars}★` : NOT_AVAILABLE),
  },
  {
    key: "roomType",
    label: "סוג חדר",
    defaultVisible: false,
    render: (p) => p.hotelRoomType ?? NOT_AVAILABLE,
  },
  {
    key: "nights",
    label: "לילות",
    defaultVisible: true,
    render: (p) => (
      <span className="numeric">
        {p.nights ?? NOT_AVAILABLE}
        {p.nightsSource === "CALCULATED" ? <span className="text-[10px]"> (מחושב)</span> : null}
      </span>
    ),
  },
  { key: "mealPlan", label: "ארוחות", defaultVisible: false, render: (p) => mealPlanLabel(p.mealPlan) },
  {
    key: "destination",
    label: "יעד",
    defaultVisible: false,
    render: (p) => p.destination ?? NOT_AVAILABLE,
  },
  {
    key: "availability",
    label: "זמינות",
    defaultVisible: true,
    render: (p) => (
      <span title={p.availabilityMessage ?? undefined}>{availabilityLabel(p.availabilityStatus)}</span>
    ),
  },
  {
    key: "conflicts",
    label: "הערות",
    defaultVisible: false,
    render: (p) =>
      p.dataConflicts.length > 0 ? (
        <span className="text-[var(--color-warn)]">מידע לא עקבי</span>
      ) : (
        <span className="text-[var(--color-ink-subtle)]">—</span>
      ),
  },
  {
    key: "scrapedAt",
    label: "זמן סריקה",
    defaultVisible: false,
    render: (p) => <span className="numeric">{formatDateTime(p.lastScrapedAt)}</span>,
  },
  {
    key: "source",
    label: "מקור",
    defaultVisible: true,
    render: (p) => <SourceLink href={p.sourceUrl} />,
  },
];

export function ProductsTable({ products }: { products: DashboardProduct[] }) {
  const [visible, setVisible] = useState<Set<string>>(
    () => new Set(COLUMNS.filter((column) => column.defaultVisible).map((column) => column.key)),
  );
  const [pickerOpen, setPickerOpen] = useState(false);

  const columns = useMemo(() => COLUMNS.filter((column) => visible.has(column.key)), [visible]);

  function toggle(key: string) {
    setVisible((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-xs text-[var(--color-ink-muted)]">
          <span className="numeric">{products.length}</span> חבילות מוצגות
        </p>
        <button
          type="button"
          onClick={() => setPickerOpen((open) => !open)}
          aria-expanded={pickerOpen}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--color-surface-muted)]"
        >
          <Columns3 className="size-3.5" aria-hidden />
          עמודות ({columns.length})
        </button>
      </div>

      {pickerOpen ? (
        <fieldset className="mb-3 rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
          <legend className="px-1 text-xs font-semibold">בחירת עמודות</legend>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-5">
            {COLUMNS.map((column) => (
              <label key={column.key} className="flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={visible.has(column.key)}
                  onChange={() => toggle(column.key)}
                  className="size-3.5 accent-[var(--color-brand)]"
                />
                {column.label}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <div className="table-scroll rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)]">
        <table className="w-full text-right text-xs">
          <thead className="border-b border-[var(--color-border)]">
            <tr className="text-[11px] text-[var(--color-ink-subtle)]">
              {columns.map((column) => (
                <th key={column.key} scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {products.map((product) => (
              <tr
                key={product.id}
                className="border-b border-[var(--color-border)] last:border-0 hover:bg-[var(--color-surface-muted)]"
              >
                {columns.map((column) => (
                  <td key={column.key} className="whitespace-nowrap px-3 py-2.5 align-middle">
                    {column.render(product)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Bool({ value }: { value: boolean | null }) {
  if (value == null) return <span className="text-[var(--color-ink-subtle)]">{NOT_AVAILABLE}</span>;
  return value ? (
    <span className="text-[var(--color-down)]">✓<span className="sr-only">כלול</span></span>
  ) : (
    <span className="text-[var(--color-ink-subtle)]">✗<span className="sr-only">לא כלול</span></span>
  );
}
