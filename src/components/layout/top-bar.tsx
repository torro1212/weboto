import { AlertTriangle, Clock } from "lucide-react";

import { formatDateTime } from "@/lib/format";
import { getOverview } from "@/lib/queries";
import { MobileNav } from "./side-nav";

/**
 * Freshness header.
 *
 * The dashboard must never present stale data as fresh: when today's run failed,
 * the timestamp shown is the last *successful* collection, with an explicit
 * warning next to it.
 */
export async function TopBar() {
  const overview = await getOverview();

  const configured = overview.configured;
  const lastRun = configured ? overview.lastRun : null;
  const lastSuccess = configured ? overview.lastSuccessfulRunAt : null;
  const failed = configured ? overview.todayRunFailed : false;

  return (
    <header className="sticky top-0 z-20 border-b border-[var(--color-border)] bg-[var(--color-surface)]/90 backdrop-blur">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
        <MobileNav />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {!configured ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--color-warn)]">
              <AlertTriangle className="size-3.5" aria-hidden />
              המערכת אינה מחוברת למסד הנתונים
            </span>
          ) : failed ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[var(--color-ink-muted)]">
                <Clock className="size-3.5" aria-hidden />
                הנתונים האחרונים התקבלו:{" "}
                <span className="numeric font-medium text-[var(--color-ink)]">
                  {formatDateTime(lastSuccess)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-warn-soft)] px-2 py-0.5 font-semibold text-[var(--color-warn)]">
                <AlertTriangle className="size-3.5" aria-hidden />
                הסריקה של היום נכשלה
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[var(--color-ink-muted)]">
              <Clock className="size-3.5" aria-hidden />
              נבדק לאחרונה:{" "}
              <span className="numeric font-medium text-[var(--color-ink)]">
                {formatDateTime(lastRun?.completedAt ?? lastRun?.startedAt ?? null)}
              </span>
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
