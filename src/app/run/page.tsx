import { Card, NotConfigured, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { RunConsole } from "@/components/run/run-console";
import { isDatabaseConfigured, isPipelineConfigured } from "@/lib/env";
import { isAdminEnabled } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { getLatestRunProgress, getRecentRuns } from "@/lib/run-queries";
import { nextScheduledRun } from "@/lib/schedule";

export const dynamic = "force-dynamic";

/**
 * הרצת סריקה — the operator's control room.
 *
 * Manual runs and the 10:00 schedule are the same pipeline; running by hand
 * never replaces or cancels the scheduled run, it just brings the data forward.
 */
export default async function RunPage() {
  if (!isDatabaseConfigured()) {
    return (
      <>
        <PageHeader title="הרצת סריקה" />
        <NotConfigured />
      </>
    );
  }

  const [latest, recent] = await Promise.all([getLatestRunProgress(), getRecentRuns(8)]);

  return (
    <>
      <PageHeader
        title="הרצת סריקה"
        description="הרצה ידנית מתי שרוצים, לצד ההרצה האוטומטית הקבועה של 10:00 בבוקר"
      />

      <RunConsole
        adminEnabled={isAdminEnabled()}
        pipelineConfigured={isPipelineConfigured()}
        nextScheduledRunIso={nextScheduledRun().toISOString()}
        initialRun={latest}
      />

      {recent.length > 0 ? (
        <section className="mt-7">
          <SectionTitle count={recent.length}>ריצות אחרונות</SectionTitle>
          <Card>
            <div className="table-scroll">
              <table className="w-full min-w-[640px] text-right text-xs">
                <thead className="border-b border-[var(--color-border)]">
                  <tr className="text-[11px] text-[var(--color-ink-subtle)]">
                    <th scope="col" className="px-4 py-2.5 font-medium">התחילה</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">הסתיימה</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">אופן הפעלה</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">סטטוס</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">מוצרים</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">מקורות</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((run) => (
                    <tr key={run.id} className="border-b border-[var(--color-border)] last:border-0">
                      <td className="numeric px-4 py-2.5">{formatDateTime(run.startedAt)}</td>
                      <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                        {formatDateTime(run.completedAt)}
                      </td>
                      <td className="px-3 py-2.5 text-[var(--color-ink-muted)]">
                        {triggerHe(run.trigger)}
                      </td>
                      <td className="px-3 py-2.5">{statusHe(run.status)}</td>
                      <td className="numeric px-3 py-2.5 font-semibold">{run.productsNormalized}</td>
                      <td className="numeric px-4 py-2.5 text-[var(--color-ink-muted)]">
                        {run.successfulSources} תקינים · {run.failedSources} בעייתיים
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </section>
      ) : null}
    </>
  );
}

function triggerHe(trigger: string): string {
  switch (trigger) {
    case "CRON":
      return "מתוזמנת";
    case "MANUAL":
      return "ידנית";
    case "ADMIN":
      return "מסך אבחון";
    default:
      return trigger;
  }
}

function statusHe(status: string): string {
  switch (status) {
    case "SUCCESS":
      return "הושלמה";
    case "PARTIAL":
      return "הושלמה חלקית";
    case "FAILED":
      return "נכשלה";
    case "RUNNING":
      return "פועלת";
    default:
      return status;
  }
}
