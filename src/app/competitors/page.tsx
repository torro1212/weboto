import Link from "next/link";

import { Badge, Card, NotConfigured, PageHeader } from "@/components/ui/primitives";
import { formatPrice } from "@/lib/format";
import { getCompetitors, type CompetitorSummary } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function CompetitorsPage() {
  const data = await getCompetitors();
  if (!data.configured) {
    return (
      <>
        <PageHeader title="מתחרים" />
        <NotConfigured />
      </>
    );
  }

  return (
    <>
      <PageHeader title="מתחרים" description="תמונת מצב לכל ספק במעקב" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {data.competitors.map((competitor) => (
          <CompetitorCard key={competitor.slug} competitor={competitor} />
        ))}
      </div>
    </>
  );
}

function CompetitorCard({ competitor }: { competitor: CompetitorSummary }) {
  return (
    <Card className="flex flex-col gap-3 px-4 py-3.5">
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold">{competitor.nameHe ?? competitor.name}</h2>
          <p className="text-[11px] text-[var(--color-ink-subtle)]">{competitor.name}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          {competitor.isBenchmark ? <Badge tone="brand">ספק הייחוס</Badge> : null}
          {!competitor.implemented ? <Badge tone="warn">לא מיושם</Badge> : null}
        </div>
      </header>

      {competitor.implemented || competitor.activeProducts > 0 ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          <Stat label="חבילות פעילות" value={competitor.activeProducts} />
          <Stat label="חדשות השבוע" value={competitor.newThisWeek} />
          <Stat label="ירידות מחיר השבוע" value={competitor.priceDropsThisWeek} />
          <Stat label="פעמים הזול ביותר" value={competitor.cheapestCount} />
          <Stat
            label="מחיר ממוצע"
            value={
              competitor.averagePrice != null
                ? formatPrice(competitor.averagePrice, competitor.currency)
                : "לא זמין"
            }
            wide
          />
        </dl>
      ) : (
        <p className="text-xs text-[var(--color-ink-muted)]">
          המתאם קיים אך טרם אומת מול האתר החי, ולכן לא נאספו נתונים. אין מוצגים נתוני דמה.
        </p>
      )}

      <Link
        href={`/products?provider=${competitor.slug}`}
        className="text-xs font-medium text-[var(--color-brand)] hover:underline"
      >
        הצגת החבילות של הספק ←
      </Link>
    </Card>
  );
}

function Stat({
  label,
  value,
  wide,
}: {
  label: string;
  value: number | string;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2 flex items-baseline justify-between" : ""}>
      <dt className="text-[var(--color-ink-muted)]">{label}</dt>
      <dd className="numeric font-semibold">{value}</dd>
    </div>
  );
}
