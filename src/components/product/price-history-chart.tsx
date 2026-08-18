import { formatDate, formatPrice } from "@/lib/format";
import type { HistorySeries } from "@/lib/queries";

/** Palette for multi-provider comparison. Distinguishable in both themes. */
const SERIES_COLORS = [
  "oklch(52% 0.15 258)",
  "oklch(55% 0.15 155)",
  "oklch(58% 0.17 25)",
  "oklch(60% 0.14 300)",
  "oklch(56% 0.13 75)",
  "oklch(54% 0.12 200)",
];

/**
 * Multi-series price history for one event, so ISSTA's line can be read against
 * every competitor tracking the same match.
 */
export function PriceHistoryChart({
  series,
  currency,
}: {
  series: HistorySeries[];
  currency: string | null;
}) {
  const withData = series.filter((entry) => entry.points.filter((p) => p.price != null).length >= 2);
  if (withData.length === 0) {
    return (
      <p className="px-4 py-10 text-center text-xs text-[var(--color-ink-muted)]">
        אין מספיק היסטוריית מחירים להצגת גרף. נדרשות לפחות שתי סריקות יומיות.
      </p>
    );
  }

  const allDates = Array.from(
    new Set(withData.flatMap((entry) => entry.points.filter((p) => p.price != null).map((p) => p.date))),
  ).sort();
  const allPrices = withData.flatMap((entry) =>
    entry.points.filter((p) => p.price != null).map((p) => p.price as number),
  );

  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const span = max - min || 1;

  const width = 900;
  const height = 300;
  const padding = { top: 16, right: 16, bottom: 28, left: 56 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const xFor = (date: string) => {
    const index = allDates.indexOf(date);
    const ratio = allDates.length <= 1 ? 0 : index / (allDates.length - 1);
    return padding.left + ratio * plotWidth;
  };
  const yFor = (price: number) =>
    padding.top + plotHeight - ((price - min) / span) * plotHeight;

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    y: padding.top + plotHeight * (1 - ratio),
    value: min + span * ratio,
  }));

  return (
    <div>
      <div className="table-scroll">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[300px] w-full min-w-[640px]"
          role="img"
          aria-label="גרף היסטוריית מחירים לפי ספק"
        >
          {gridLines.map((line) => (
            <g key={line.y}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={line.y}
                y2={line.y}
                stroke="var(--color-border)"
                strokeWidth="1"
              />
              {/* Axis labels render LTR so the currency reads correctly. */}
              <text
                x={padding.left - 8}
                y={line.y + 3}
                textAnchor="end"
                fontSize="10"
                fill="var(--color-ink-subtle)"
                direction="ltr"
              >
                {formatPrice(Math.round(line.value), currency)}
              </text>
            </g>
          ))}

          {allDates.map((date, index) => {
            const step = Math.ceil(allDates.length / 8);
            if (index % step !== 0 && index !== allDates.length - 1) return null;
            return (
              <text
                key={date}
                x={xFor(date)}
                y={height - 8}
                textAnchor="middle"
                fontSize="10"
                fill="var(--color-ink-subtle)"
                direction="ltr"
              >
                {formatDate(date).slice(0, 5)}
              </text>
            );
          })}

          {withData.map((entry, seriesIndex) => {
            const color = SERIES_COLORS[seriesIndex % SERIES_COLORS.length] as string;
            const points = entry.points.filter((p) => p.price != null);
            const path = points
              .map(
                (point, index) =>
                  `${index === 0 ? "M" : "L"}${xFor(point.date).toFixed(1)},${yFor(point.price as number).toFixed(1)}`,
              )
              .join(" ");
            return (
              <g key={entry.productId}>
                <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" />
                {points.map((point) => (
                  <circle
                    key={`${entry.productId}-${point.date}`}
                    cx={xFor(point.date)}
                    cy={yFor(point.price as number)}
                    r="2"
                    fill={color}
                  />
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 px-1">
        {withData.map((entry, index) => (
          <li key={entry.productId} className="flex items-center gap-1.5 text-xs">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
              aria-hidden
            />
            <span className="font-medium">{entry.providerName}</span>
            <span className="max-w-[220px] truncate text-[var(--color-ink-subtle)]">{entry.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
