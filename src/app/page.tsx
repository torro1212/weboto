import Link from "next/link";
import { AlertTriangle, ArrowDown, ArrowUp, Sparkles } from "lucide-react";

import {
  Card,
  EmptyState,
  KpiCard,
  NotConfigured,
  PageHeader,
  SectionTitle,
} from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/format";
import { getOverview } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const data = await getOverview();
  if (!data.configured) {
    return (
      <>
        <PageHeader title="סקירה כללית" />
        <NotConfigured />
      </>
    );
  }

  const { kpis, attention, lastRun } = data;
  const hasData = kpis.activeProducts > 0;

  return (
    <>
      <PageHeader
        title="סקירה כללית"
        description="תמונת מצב יומית של שוק חבילות הספורט הישראלי"
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="חבילות פעילות" value={kpis.activeProducts} href="/products" />
        <KpiCard label="חדשות היום" value={kpis.newToday} tone="new" href="/changes" />
        <KpiCard label="ירדו במחיר" value={kpis.priceDown} tone="down" href="/changes" />
        <KpiCard label="עלו במחיר" value={kpis.priceUp} tone="up" href="/changes" />
        <KpiCard label="נעלמו" value={kpis.removed} tone="warn" href="/changes" />
        <KpiCard
          label="איסתא יקרה מהשוק"
          value={kpis.isstaMoreExpensive}
          tone="up"
          hint={`איסתא הזולה בשוק: ${kpis.isstaCheapest}`}
          href="/events"
        />
      </div>

      <section className="mt-8">
        <SectionTitle count={attention.length}>דורש תשומת לב</SectionTitle>
        {attention.length === 0 ? (
          <EmptyState
            title={hasData ? "אין שינויים חריגים היום" : "אין עדיין נתונים"}
            description={
              hasData
                ? "לא זוהו תנועות מחיר משמעותיות, חבילות חדשות או בעיות סריקה מאז הריצה הקודמת."
                : "לאחר הרצת הסריקה הראשונה יוצגו כאן השינויים החשובים בשוק."
            }
          />
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {attention.map((item, index) => (
              <li key={`${item.headline}-${index}`}>
                <AttentionRow item={item} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {lastRun ? (
        <section className="mt-8">
          <SectionTitle>הריצה האחרונה</SectionTitle>
          <Card className="grid gap-x-8 gap-y-2 px-4 py-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <Row label="התחילה" value={formatDateTime(lastRun.startedAt)} />
            <Row label="הסתיימה" value={formatDateTime(lastRun.completedAt)} />
            <Row label="סטטוס" value={runStatusHe(lastRun.status)} />
            <Row
              label="מקורות"
              value={`${lastRun.successfulSources} תקינים · ${lastRun.failedSources} בעייתיים`}
            />
          </Card>
        </section>
      ) : null}

      {!hasData ? (
        <section className="mt-8">
          <EmptyState
            title="לא נאספו עדיין חבילות"
            description="המערכת מציגה רק נתונים שנאספו בפועל מאתרי הספקים. יש להגדיר מפתח Firecrawl ולהריץ סריקה מסך האבחון."
            action={
              <Link
                href="/admin"
                className="mt-2 rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-xs font-semibold text-white"
              >
                מעבר לאבחון וניהול
              </Link>
            }
          />
        </section>
      ) : null}
    </>
  );
}

function AttentionRow({
  item,
}: {
  item: { tone: "down" | "up" | "new" | "warn"; headline: string; detail: string; href?: string };
}) {
  const config = {
    down: { Icon: ArrowDown, className: "text-[var(--color-down)] bg-[var(--color-down-soft)]" },
    up: { Icon: ArrowUp, className: "text-[var(--color-up)] bg-[var(--color-up-soft)]" },
    new: { Icon: Sparkles, className: "text-[var(--color-new)] bg-[var(--color-new-soft)]" },
    warn: { Icon: AlertTriangle, className: "text-[var(--color-warn)] bg-[var(--color-warn-soft)]" },
  }[item.tone];
  const Icon = config.Icon;

  const content = (
    <Card className="flex items-start gap-3 px-4 py-3 transition-colors hover:border-[var(--color-border-strong)]">
      <span className={`mt-0.5 rounded-lg p-1.5 ${config.className}`}>
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{item.headline}</span>
        <span className="block truncate text-xs text-[var(--color-ink-muted)]">{item.detail}</span>
      </span>
    </Card>
  );

  return item.href ? <Link href={item.href}>{content}</Link> : content;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-[var(--color-ink-muted)]">{label}</span>
      <span className="numeric font-medium">{value}</span>
    </div>
  );
}

function runStatusHe(status: string): string {
  switch (status) {
    case "SUCCESS":
      return "הושלמה בהצלחה";
    case "PARTIAL":
      return "הושלמה חלקית";
    case "FAILED":
      return "נכשלה";
    case "RUNNING":
      return "פועלת כעת";
    default:
      return status;
  }
}
