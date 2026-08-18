"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  Loader2,
  Lock,
  Play,
  XCircle,
} from "lucide-react";

import { Badge, Card, SectionTitle } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/format";
import { formatCountdownHe } from "@/lib/schedule";
import type { RunProgress, RunProviderProgress } from "@/lib/run-queries";

interface Props {
  adminEnabled: boolean;
  pipelineConfigured: boolean;
  nextScheduledRunIso: string;
  initialRun: RunProgress | null;
}

/** How often to re-poll while a run is in flight. */
const POLL_INTERVAL_MS = 3000;

export function RunConsole({
  adminEnabled,
  pipelineConfigured,
  nextScheduledRunIso,
  initialRun,
}: Props) {
  const router = useRouter();
  const [authenticated, setAuthenticated] = useState(false);
  const [token, setToken] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [run, setRun] = useState<RunProgress | null>(initialRun);
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isRunning = run?.status === "RUNNING";
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------------------------------------------------------------- session */
  useEffect(() => {
    fetch("/api/admin/session")
      .then((response) => response.json())
      .then((body) => setAuthenticated(Boolean(body.authenticated)))
      .catch(() => setAuthenticated(false));
  }, []);

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    setUnlockError(null);
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await response.json();
      if (!response.ok) {
        setUnlockError(body.error ?? "אסימון שגוי");
        return;
      }
      setAuthenticated(true);
      setToken("");
    } catch {
      setUnlockError("שגיאת רשת");
    }
  }

  async function lock() {
    await fetch("/api/admin/session", { method: "DELETE" }).catch(() => undefined);
    setAuthenticated(false);
  }

  /* ---------------------------------------------------------------- polling */
  const poll = useCallback(async (runId?: string) => {
    try {
      const url = runId ? `/api/runs/latest?runId=${runId}` : "/api/runs/latest";
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return;
      const body = await response.json();
      setRun(body.run ?? null);
    } catch {
      // A dropped poll is not worth surfacing; the next tick will retry.
    }
  }, []);

  useEffect(() => {
    if (!isRunning || !run) return;
    const runId = run.runId;

    function schedule() {
      pollTimer.current = setTimeout(async () => {
        await poll(runId);
        schedule();
      }, POLL_INTERVAL_MS);
    }
    schedule();

    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
  }, [isRunning, run, poll]);

  // When a run finishes, refresh the server components so the rest of the
  // dashboard reflects the freshly collected data.
  const previousStatus = useRef(run?.status);
  useEffect(() => {
    if (previousStatus.current === "RUNNING" && run?.status && run.status !== "RUNNING") {
      router.refresh();
    }
    previousStatus.current = run?.status;
  }, [run?.status, router]);

  /* ------------------------------------------------------------------- start */
  async function startRun() {
    setStarting(true);
    setActionError(null);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const body = await response.json();

      if (!response.ok) {
        if (body.alreadyRunning && body.runId) {
          await poll(body.runId);
          setActionError("סריקה כבר פועלת — מוצגת ההתקדמות שלה");
        } else {
          setActionError(body.error ?? "הפעלת הסריקה נכשלה");
        }
        return;
      }

      await poll(body.runId);
    } catch {
      setActionError("שגיאת רשת בעת הפעלת הסריקה");
    } finally {
      setStarting(false);
    }
  }

  const canRun = adminEnabled && authenticated && pipelineConfigured && !isRunning && !starting;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <Card className="flex flex-col gap-4 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">הרצה ידנית</h2>
              <p className="mt-0.5 text-xs text-[var(--color-ink-muted)]">
                סורק את כל הספקים עכשיו. לא מבטל את ההרצה הקבועה של 10:00.
              </p>
            </div>

            {adminEnabled && authenticated ? (
              <button
                type="button"
                onClick={lock}
                className="text-[11px] text-[var(--color-ink-subtle)] hover:underline"
              >
                נעילה
              </button>
            ) : null}
          </div>

          {!adminEnabled ? (
            <Notice tone="warn">
              ההרצה הידנית מושבתת כי <code className="numeric">ADMIN_TOKEN</code> אינו מוגדר.
              ההרצה הקבועה של 10:00 אינה מושפעת.
            </Notice>
          ) : !authenticated ? (
            <form onSubmit={unlock} className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-medium text-[var(--color-ink-muted)]">
                  אסימון ניהול
                </span>
                <input
                  type="password"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  autoComplete="current-password"
                  placeholder="ADMIN_TOKEN"
                  className="w-56 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-xs"
                />
              </label>
              <button
                type="submit"
                disabled={!token}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Lock className="size-3.5" aria-hidden />
                פתיחה
              </button>
              <p className="w-full text-[11px] text-[var(--color-ink-subtle)]">
                נדרש פעם אחת. לאחר מכן ניתן להריץ בלחיצה למשך 12 שעות.
              </p>
              {unlockError ? (
                <p role="alert" className="w-full text-xs text-[var(--color-up)]">
                  {unlockError}
                </p>
              ) : null}
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={startRun}
                disabled={!canRun}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-brand)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {isRunning || starting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Play className="size-4" aria-hidden />
                )}
                {isRunning ? "סריקה פועלת…" : starting ? "מפעיל…" : "הרץ סריקה עכשיו"}
              </button>

              {!pipelineConfigured ? (
                <span className="text-xs text-[var(--color-warn)]">
                  חסרה תצורה — יש להגדיר Supabase ו-Firecrawl
                </span>
              ) : null}
            </div>
          )}

          {actionError ? (
            <p role="alert" className="text-xs text-[var(--color-warn)]">
              {actionError}
            </p>
          ) : null}
        </Card>

        <ScheduleCard nextRunIso={nextScheduledRunIso} />
      </div>

      {run ? <RunProgressPanel run={run} /> : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */

function ScheduleCard({ nextRunIso }: { nextRunIso: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const target = Date.parse(nextRunIso);
  const remaining = target - now;

  return (
    <Card className="flex flex-col justify-center gap-1 px-5 py-4">
      <p className="text-xs text-[var(--color-ink-muted)]">ההרצה הקבועה הבאה</p>
      <p className="numeric text-xl font-bold">10:00</p>
      <p className="numeric text-xs text-[var(--color-ink-muted)]">{formatDateTime(nextRunIso)}</p>
      <p className="mt-1 text-xs font-medium text-[var(--color-brand)]">
        {formatCountdownHe(remaining)}
      </p>
      <p className="mt-1 text-[10px] text-[var(--color-ink-subtle)]">
        שעון ישראל · רצה אוטומטית כל יום, כך שהתוצאות מוכנות בבוקר
      </p>
    </Card>
  );
}

function RunProgressPanel({ run }: { run: RunProgress }) {
  const done = run.providers.filter((provider) => provider.state === "DONE").length;
  const total = run.providers.length;
  const pct = total === 0 ? 0 : Math.round((done / total) * 100);
  const isRunning = run.status === "RUNNING";

  return (
    <section>
      <SectionTitle>{isRunning ? "התקדמות הסריקה" : "הריצה האחרונה"}</SectionTitle>
      <Card>
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <RunStatusBadge status={run.status} />
            <span className="text-[var(--color-ink-muted)]">
              {run.trigger === "MANUAL" ? "הופעלה ידנית" : run.trigger === "ADMIN" ? "מסך אבחון" : "מתוזמנת"}
            </span>
            <span className="numeric text-[var(--color-ink-subtle)]">
              {formatDateTime(run.startedAt)}
            </span>
          </div>
          <p className="numeric text-xs font-semibold">
            {done}/{total} ספקים · {run.productsNormalized} מוצרים
          </p>
        </header>

        <div
          className="h-1 w-full bg-[var(--color-surface-muted)]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="התקדמות הסריקה"
        >
          <div
            className="h-full bg-[var(--color-brand)] transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <ul className="divide-y divide-[var(--color-border)]">
          {run.providers.map((provider) => (
            <ProviderRow key={provider.slug} provider={provider} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

function ProviderRow({ provider }: { provider: RunProviderProgress }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-xs">
      <span className="flex min-w-[150px] items-center gap-2">
        <ProviderStateIcon provider={provider} />
        <span className="font-semibold">{provider.nameHe}</span>
      </span>

      <span className="numeric min-w-[90px] text-[var(--color-ink-muted)]">
        {provider.state === "PENDING" ? "ממתין" : `${provider.productsParsed} מוצרים`}
      </span>

      <span className="numeric min-w-[110px] text-[var(--color-ink-subtle)]">
        {provider.state === "PENDING"
          ? ""
          : `${provider.urlsScraped}/${provider.urlsDiscovered} נסרקו`}
      </span>

      <span className="numeric min-w-[60px] text-[var(--color-ink-subtle)]">
        {provider.durationMs != null ? `${Math.round(provider.durationMs / 1000)}s` : ""}
      </span>

      {provider.anomalyReason ? (
        <span className="flex-1 text-[var(--color-warn)]">{provider.anomalyReason}</span>
      ) : null}
    </li>
  );
}

function ProviderStateIcon({ provider }: { provider: RunProviderProgress }) {
  if (provider.state === "PENDING") {
    return <CircleDashed className="size-3.5 text-[var(--color-ink-subtle)]" aria-label="ממתין" />;
  }
  if (provider.state === "RUNNING") {
    return <Loader2 className="size-3.5 animate-spin text-[var(--color-brand)]" aria-label="פועל" />;
  }
  switch (provider.status) {
    case "OK":
      return <CheckCircle2 className="size-3.5 text-[var(--color-down)]" aria-label="תקין" />;
    case "DEGRADED":
      return <AlertTriangle className="size-3.5 text-[var(--color-warn)]" aria-label="ירידה חריגה" />;
    case "FAILED":
      return <XCircle className="size-3.5 text-[var(--color-up)]" aria-label="כשל" />;
    default:
      return <CircleDashed className="size-3.5 text-[var(--color-ink-subtle)]" aria-label="לא מיושם" />;
  }
}

function RunStatusBadge({ status }: { status: RunProgress["status"] }) {
  switch (status) {
    case "RUNNING":
      return (
        <Badge tone="new">
          <Loader2 className="size-3 animate-spin" aria-hidden />
          פועלת
        </Badge>
      );
    case "SUCCESS":
      return <Badge tone="down">הושלמה</Badge>;
    case "PARTIAL":
      return <Badge tone="warn">הושלמה חלקית</Badge>;
    case "FAILED":
      return <Badge tone="up">נכשלה</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

function Notice({ children, tone }: { children: React.ReactNode; tone: "warn" }) {
  return (
    <p
      className={`rounded-lg px-3 py-2 text-xs ${
        tone === "warn"
          ? "bg-[var(--color-warn-soft)] text-[var(--color-warn)]"
          : "bg-[var(--color-surface-muted)]"
      }`}
    >
      {children}
    </p>
  );
}
