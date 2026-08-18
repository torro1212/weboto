"use client";

import { useState } from "react";
import { Play } from "lucide-react";

/**
 * Manual provider run.
 *
 * The admin token is typed in and held only in component state for the length
 * of the request — it is never persisted to storage or a cookie.
 */
export function RunProviderPanel({ providers }: { providers: Array<{ slug: string; label: string }> }) {
  const [token, setToken] = useState("");
  const [provider, setProvider] = useState(providers[0]?.slug ?? "");
  const [maxUrls, setMaxUrls] = useState(25);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  async function run() {
    setStatus("running");
    setMessage("");
    try {
      const response = await fetch("/api/admin/run", {
        method: "POST",
        headers: { "content-type": "application/json", "x-admin-token": token },
        body: JSON.stringify({ provider, maxUrls }),
      });
      const body = await response.json();
      if (!response.ok) {
        setStatus("error");
        setMessage(body.error ?? "הריצה נכשלה");
        return;
      }
      const summary = body.providers?.[0];
      setStatus("done");
      setMessage(
        summary
          ? `הסתיים: ${summary.productsParsed} מוצרים · ${summary.inserted} חדשים · ${summary.updated} עודכנו · סטטוס ${summary.health?.status ?? ""}`
          : "הריצה הסתיימה",
      );
    } catch {
      setStatus("error");
      setMessage("שגיאת רשת בעת הפעלת הסריקה");
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-[var(--color-ink-muted)]">ספק</span>
        <select
          value={provider}
          onChange={(event) => setProvider(event.target.value)}
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        >
          {providers.map((entry) => (
            <option key={entry.slug} value={entry.slug}>
              {entry.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-[var(--color-ink-muted)]">מקסימום כתובות</span>
        <input
          type="number"
          min={1}
          max={200}
          value={maxUrls}
          onChange={(event) => setMaxUrls(Number(event.target.value))}
          className="numeric w-24 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-[10px] font-medium text-[var(--color-ink-muted)]">אסימון ניהול</span>
        <input
          type="password"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          autoComplete="off"
          placeholder="ADMIN_TOKEN"
          className="w-48 rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1.5 text-xs"
        />
      </label>

      <button
        type="button"
        onClick={run}
        disabled={status === "running" || !token || !provider}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-brand)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
      >
        <Play className="size-3.5" aria-hidden />
        {status === "running" ? "רץ…" : "הרץ סריקה"}
      </button>

      {message ? (
        <p
          role="status"
          className={`w-full text-xs ${
            status === "error" ? "text-[var(--color-up)]" : "text-[var(--color-down)]"
          }`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
