"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";

import { Card } from "@/components/ui/primitives";

/**
 * The single admin credential.
 *
 * The dashboard itself is open — anyone with the link reads it. This gate sits
 * only in front of the operational surface: triggering collection and reading
 * raw scrape internals. One token, entered once per browser, held as an
 * httpOnly cookie for 12 hours.
 */
export function AdminUnlock({ title, description }: { title: string; description: string }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((response) => response.json())
      .then((body) => setEnabled(Boolean(body.enabled)))
      .catch(() => setEnabled(false));
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.error ?? "אסימון שגוי");
        return;
      }
      setToken("");
      router.refresh();
    } catch {
      setError("שגיאת רשת");
    } finally {
      setSubmitting(false);
    }
  }

  if (enabled === false) {
    return (
      <Card className="px-6 py-10 text-center">
        <Lock className="mx-auto mb-3 size-6 text-[var(--color-ink-subtle)]" aria-hidden />
        <p className="text-sm font-semibold">{title}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--color-ink-muted)]">
          <code className="numeric">ADMIN_TOKEN</code> אינו מוגדר בשרת, ולכן אזור הניהול מושבת.
          שאר הדשבורד פתוח לצפייה כרגיל.
        </p>
      </Card>
    );
  }

  return (
    <Card className="px-6 py-10">
      <div className="mx-auto max-w-sm text-center">
        <Lock className="mx-auto mb-3 size-6 text-[var(--color-ink-subtle)]" aria-hidden />
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-2 text-sm text-[var(--color-ink-muted)]">{description}</p>

        <form onSubmit={submit} className="mt-4 flex flex-col items-center gap-2">
          <input
            type="password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            autoComplete="current-password"
            placeholder="אסימון ניהול"
            className="w-full rounded-lg border border-[var(--color-border)] bg-[var(--color-canvas)] px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={!token || submitting}
            className="w-full rounded-lg bg-[var(--color-brand)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {submitting ? "בודק…" : "כניסה"}
          </button>
          {error ? (
            <p role="alert" className="text-xs text-[var(--color-up)]">
              {error}
            </p>
          ) : null}
        </form>
      </div>
    </Card>
  );
}
