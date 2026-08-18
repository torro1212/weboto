import { AlertTriangle, CheckCircle2, CircleDashed, XCircle } from "lucide-react";

import { Badge, Card, NotConfigured, PageHeader } from "@/components/ui/primitives";
import { formatDateTime, NOT_AVAILABLE } from "@/lib/format";
import { getScraperHealth, type ProviderHealthRow } from "@/lib/queries";

export const dynamic = "force-dynamic";

/**
 * Scraper health.
 *
 * This screen exists so that a collection failure is never mistaken for a
 * market change — the "⚠️ ISSTA SCRAPER FAILURE" case has to be visible.
 */
export default async function HealthPage() {
  const data = await getScraperHealth();
  if (!data.configured) {
    return (
      <>
        <PageHeader title="בריאות הסריקה" />
        <NotConfigured />
      </>
    );
  }

  const problems = data.providers.filter(
    (provider) => provider.status === "FAILED" || provider.status === "DEGRADED",
  );

  return (
    <>
      <PageHeader
        title="בריאות הסריקה"
        description={`הריצה האחרונה: ${formatDateTime(data.lastRunAt)}`}
      />

      {problems.length > 0 ? (
        <Card className="mb-4 flex items-start gap-3 border-[var(--color-warn)] px-4 py-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--color-warn)]" aria-hidden />
          <div className="text-xs">
            <p className="font-semibold text-[var(--color-warn)]">
              {problems.length} ספקים עם בעיית איסוף
            </p>
            <p className="mt-0.5 text-[var(--color-ink-muted)]">
              מוצרים של ספקים אלה לא סומנו כ״נעלמו״ — המערכת מבדילה בין כשל סריקה לבין הסרה אמיתית.
            </p>
          </div>
        </Card>
      ) : null}

      <Card>
        <div className="table-scroll">
          <table className="w-full min-w-[900px] text-right text-xs">
            <thead className="border-b border-[var(--color-border)]">
              <tr className="text-[11px] text-[var(--color-ink-subtle)]">
                <th scope="col" className="px-4 py-2.5 font-medium">ספק</th>
                <th scope="col" className="px-3 py-2.5 font-medium">סטטוס</th>
                <th scope="col" className="px-3 py-2.5 font-medium">מוצרים</th>
                <th scope="col" className="px-3 py-2.5 font-medium">ממוצע היסטורי</th>
                <th scope="col" className="px-3 py-2.5 font-medium">כתובות שהתגלו</th>
                <th scope="col" className="px-3 py-2.5 font-medium">נסרקו</th>
                <th scope="col" className="px-3 py-2.5 font-medium">שגיאות ניתוח</th>
                <th scope="col" className="px-3 py-2.5 font-medium">שגיאות Firecrawl</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Playwright</th>
                <th scope="col" className="px-3 py-2.5 font-medium">משך</th>
                <th scope="col" className="px-4 py-2.5 font-medium">ריצה אחרונה</th>
              </tr>
            </thead>
            <tbody>
              {data.providers.map((provider) => (
                <tr key={provider.slug} className="border-b border-[var(--color-border)] last:border-0">
                  <td className="px-4 py-2.5">
                    <span className="font-semibold">{provider.nameHe ?? provider.name}</span>
                    <span className="block text-[10px] text-[var(--color-ink-subtle)]">
                      {provider.name}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <StatusCell provider={provider} />
                  </td>
                  <td className="numeric px-3 py-2.5 font-semibold">{provider.productsParsed}</td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.baseline ?? NOT_AVAILABLE}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.urlsDiscovered}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.urlsScraped}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.parseErrors}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.firecrawlErrors}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.playwrightFallbacks}
                  </td>
                  <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                    {provider.durationMs != null ? `${Math.round(provider.durationMs / 1000)}s` : NOT_AVAILABLE}
                  </td>
                  <td className="numeric px-4 py-2.5 text-[var(--color-ink-muted)]">
                    {formatDateTime(provider.lastRun)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ul className="mt-4 flex flex-col gap-1.5">
        {data.providers
          .filter((provider) => provider.anomalyReason)
          .map((provider) => (
            <li key={provider.slug} className="text-xs text-[var(--color-warn)]">
              <strong>{provider.nameHe ?? provider.name}:</strong> {provider.anomalyReason}
            </li>
          ))}
      </ul>
    </>
  );
}

function StatusCell({ provider }: { provider: ProviderHealthRow }) {
  switch (provider.status) {
    case "OK":
      return (
        <span className="inline-flex items-center gap-1 text-[var(--color-down)]">
          <CheckCircle2 className="size-3.5" aria-hidden />
          תקין
        </span>
      );
    case "DEGRADED":
      return (
        <span className="inline-flex items-center gap-1 text-[var(--color-warn)]">
          <AlertTriangle className="size-3.5" aria-hidden />
          ירידה חריגה
        </span>
      );
    case "FAILED":
      return (
        <span className="inline-flex items-center gap-1 text-[var(--color-up)]">
          <XCircle className="size-3.5" aria-hidden />
          כשל
        </span>
      );
    case "UNSUPPORTED":
      return <Badge tone="warn">לא נתמך</Badge>;
    case "NOT_IMPLEMENTED":
      return <Badge tone="neutral">לא מיושם</Badge>;
    default:
      return (
        <span className="inline-flex items-center gap-1 text-[var(--color-ink-subtle)]">
          <CircleDashed className="size-3.5" aria-hidden />
          טרם רץ
        </span>
      );
  }
}
