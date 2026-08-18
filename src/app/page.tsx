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
import { formatDate, formatDateTime, formatPrice } from "@/lib/format";
import { getDailySummary, getOverview, type DailySummary } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function OverviewPage() {
  const [data, summary] = await Promise.all([getOverview(), getDailySummary()]);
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

      {summary.configured && hasData ? (
        <section className="mt-8">
          <SectionTitle>דוח יומי — {formatDate(summary.date)}</SectionTitle>
          <DailyReport summary={summary} kpis={kpis} />
        </section>
      ) : null}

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

/**
 * The morning report. Deliberately a short, fixed shape: an ISSTA employee
 * should be able to read the state of the market from it in under a minute.
 */
function DailyReport({
  summary,
  kpis,
}: {
  summary: DailySummary;
  kpis: { activeProducts: number; newToday: number; priceDown: number; priceUp: number; removed: number };
}) {
  return (
    <Card className="grid gap-x-8 gap-y-5 px-5 py-4 lg:grid-cols-3">
      <div>
        <p className="mb-2 text-xs font-semibold text-[var(--color-ink-muted)]">תמונת מצב</p>
        <ul className="flex flex-col gap-1 text-xs">
          <SummaryLine value={kpis.activeProducts} label="חבילות פעילות" />
          <SummaryLine value={kpis.newToday} label="חבילות חדשות" tone="new" />
          <SummaryLine value={kpis.priceDown} label="ירידות מחיר" tone="down" />
          <SummaryLine value={kpis.priceUp} label="עליות מחיר" tone="up" />
          <SummaryLine value={kpis.removed} label="חבילות שנעלמו" tone="warn" />
        </ul>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-[var(--color-ink-muted)]">השינוי הגדול ביותר</p>
        {summary.biggestMove ? (
          <div className="text-xs">
            <p className="font-semibold">{summary.biggestMove.eventName}</p>
            <p className="text-[var(--color-ink-muted)]">{summary.biggestMove.providerName}</p>
            <p
              className={`numeric mt-1 text-base font-bold ${
                summary.biggestMove.delta < 0 ? "text-[var(--color-down)]" : "text-[var(--color-up)]"
              }`}
            >
              {summary.biggestMove.delta < 0 ? "−" : "+"}
              {formatPrice(Math.abs(summary.biggestMove.delta), summary.biggestMove.currency)}
            </p>
          </div>
        ) : (
          <p className="text-xs text-[var(--color-ink-subtle)]">לא נרשמו שינויי מחיר משמעותיים</p>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-[var(--color-ink-muted)]">פער איסתא הגדול ביותר</p>
        {summary.biggestIsstaGap ? (
          <div className="text-xs">
            <p className="font-semibold">{summary.biggestIsstaGap.eventName}</p>
            <p className="numeric mt-1 text-[var(--color-ink-muted)]">
              איסתא: {formatPrice(summary.biggestIsstaGap.isstaPrice, summary.biggestIsstaGap.currency)}
              {" · "}
              המתחרה הזול:{" "}
              {formatPrice(summary.biggestIsstaGap.competitorPrice, summary.biggestIsstaGap.currency)}
            </p>
            <p className="numeric mt-1 text-base font-bold text-[var(--color-up)]">
              +{formatPrice(summary.biggestIsstaGap.delta, summary.biggestIsstaGap.currency)}
            </p>
            <p className="numeric text-[10px] text-[var(--color-ink-subtle)]">
              התאמה {Math.round(summary.biggestIsstaGap.confidence)}%
            </p>
          </div>
        ) : (
          <p className="text-xs text-[var(--color-ink-subtle)]">
            לא נמצא פער מובהק מול מתחרה בת-השוואה
          </p>
        )}
      </div>

      {summary.scrapingProblems.length > 0 ? (
        <div className="lg:col-span-3">
          <p className="mb-2 text-xs font-semibold text-[var(--color-warn)]">בעיות סריקה</p>
          <ul className="flex flex-col gap-1 text-xs text-[var(--color-warn)]">
            {summary.scrapingProblems.map((problem, index) => (
              <li key={`${problem.providerName}-${index}`}>
                <strong>{problem.providerName}:</strong> {problem.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

function SummaryLine({
  value,
  label,
  tone,
}: {
  value: number;
  label: string;
  tone?: "down" | "up" | "new" | "warn";
}) {
  const toneClass = tone
    ? {
        down: "text-[var(--color-down)]",
        up: "text-[var(--color-up)]",
        new: "text-[var(--color-new)]",
        warn: "text-[var(--color-warn)]",
      }[tone]
    : "text-[var(--color-ink)]";

  return (
    <li className="flex items-baseline gap-2">
      <span className={`numeric w-10 text-left text-sm font-bold ${toneClass}`}>{value}</span>
      <span className="text-[var(--color-ink-muted)]">{label}</span>
    </li>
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
