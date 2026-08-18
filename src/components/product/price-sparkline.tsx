import { formatDate, formatPrice } from "@/lib/format";

/**
 * Compact price history. Drawn as inline SVG rather than pulled from a charting
 * library so it inherits the theme tokens directly and stays legible in both
 * colour schemes.
 */
export function PriceSparkline({
  points,
  currency,
  height = 56,
}: {
  points: Array<{ date: string; price: number | null }>;
  currency: string | null;
  height?: number;
}) {
  const valid = points.filter(
    (point): point is { date: string; price: number } => point.price != null,
  );
  if (valid.length < 2) return null;

  const prices = valid.map((point) => point.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || 1;
  const width = 320;
  const padding = 4;

  const coords = valid.map((point, index) => {
    const x = padding + (index / (valid.length - 1)) * (width - padding * 2);
    const y = height - padding - ((point.price - min) / span) * (height - padding * 2);
    return { x, y, ...point };
  });

  const line = coords.map((coord, index) => `${index === 0 ? "M" : "L"}${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ");
  const area = `${line} L${(coords.at(-1)?.x ?? 0).toFixed(1)},${height - padding} L${padding},${height - padding} Z`;

  const firstPrice = valid[0]?.price ?? 0;
  const lastPrice = valid.at(-1)?.price ?? 0;
  const rising = lastPrice > firstPrice;
  const stroke = rising ? "var(--color-up)" : "var(--color-down)";

  return (
    <figure>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-14 w-full"
        role="img"
        aria-label={`מגמת מחיר מ-${formatPrice(firstPrice, currency)} ל-${formatPrice(lastPrice, currency)}`}
        preserveAspectRatio="none"
      >
        <path d={area} fill={stroke} opacity="0.12" />
        <path d={line} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx={coords.at(-1)?.x} cy={coords.at(-1)?.y} r="2.5" fill={stroke} />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[10px] text-[var(--color-ink-subtle)]">
        <span className="numeric">{formatDate(valid[0]?.date)}</span>
        <span className="numeric">
          {formatPrice(min, currency)} – {formatPrice(max, currency)}
        </span>
        <span className="numeric">{formatDate(valid.at(-1)?.date)}</span>
      </figcaption>
    </figure>
  );
}
