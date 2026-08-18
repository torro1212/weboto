import Link from "next/link";
import type { ReadonlyURLSearchParams } from "next/navigation";
import { AlertTriangle, ArrowDown, ArrowUp, ExternalLink, Minus, Sparkles } from "lucide-react";

import { cn } from "@/lib/cn";
import {
  deltaLabel,
  deltaTone,
  formatDelta,
  formatPct,
  formatPrice,
  NOT_AVAILABLE,
  type DeltaTone,
} from "@/lib/format";

/* -------------------------------------------------------------------------- */
/* Layout primitives                                                           */
/* -------------------------------------------------------------------------- */

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">{description}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}

export function Card({
  children,
  className,
  as: Component = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
}) {
  return (
    <Component
      className={cn(
        "rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-surface)]",
        className,
      )}
    >
      {children}
    </Component>
  );
}

export function SectionTitle({
  children,
  count,
}: {
  children: React.ReactNode;
  count?: number;
}) {
  return (
    <h2 className="mb-3 flex items-baseline gap-2 text-sm font-semibold text-[var(--color-ink)]">
      {children}
      {count != null ? (
        <span className="numeric text-xs font-normal text-[var(--color-ink-subtle)]">{count}</span>
      ) : null}
    </h2>
  );
}

/* -------------------------------------------------------------------------- */
/* Empty and unconfigured states                                               */
/* -------------------------------------------------------------------------- */

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-2 px-6 py-14 text-center">
      <p className="text-sm font-semibold">{title}</p>
      {description ? (
        <p className="max-w-md text-sm text-[var(--color-ink-muted)]">{description}</p>
      ) : null}
      {action}
    </Card>
  );
}

/**
 * Shown when Supabase credentials are absent. It says so plainly rather than
 * rendering an empty dashboard that looks like "no packages in the market".
 */
export function NotConfigured() {
  return (
    <Card className="px-6 py-14 text-center">
      <AlertTriangle className="mx-auto mb-3 size-6 text-[var(--color-warn)]" aria-hidden />
      <p className="text-sm font-semibold">המערכת אינה מחוברת למסד הנתונים</p>
      <p className="mx-auto mt-2 max-w-lg text-sm text-[var(--color-ink-muted)]">
        יש להגדיר את משתני הסביבה <code className="numeric">SUPABASE_URL</code> ו-
        <code className="numeric">SUPABASE_SERVICE_ROLE_KEY</code>, להריץ את המיגרציות ולהפעיל סריקה
        ראשונה. עד אז לא מוצגים נתונים — המערכת לעולם אינה מציגה נתוני דמה.
      </p>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* KPI                                                                         */
/* -------------------------------------------------------------------------- */

export function KpiCard({
  label,
  value,
  tone = "neutral",
  hint,
  href,
}: {
  label: string;
  value: number | string;
  tone?: "neutral" | "down" | "up" | "new" | "warn";
  hint?: string;
  href?: string;
}) {
  const toneClass = {
    neutral: "text-[var(--color-ink)]",
    down: "text-[var(--color-down)]",
    up: "text-[var(--color-up)]",
    new: "text-[var(--color-new)]",
    warn: "text-[var(--color-warn)]",
  }[tone];

  const body = (
    <Card className="h-full px-4 py-3.5 transition-colors hover:border-[var(--color-border-strong)]">
      <p className="text-xs text-[var(--color-ink-muted)]">{label}</p>
      <p className={cn("numeric mt-1.5 text-2xl font-bold", toneClass)}>{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-[var(--color-ink-subtle)]">{hint}</p> : null}
    </Card>
  );

  return href ? (
    <Link href={href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}

/* -------------------------------------------------------------------------- */
/* Price movement                                                              */
/* -------------------------------------------------------------------------- */

const TONE_STYLES: Record<DeltaTone, { text: string; bg: string; Icon: typeof ArrowDown }> = {
  down: { text: "text-[var(--color-down)]", bg: "bg-[var(--color-down-soft)]", Icon: ArrowDown },
  up: { text: "text-[var(--color-up)]", bg: "bg-[var(--color-up-soft)]", Icon: ArrowUp },
  new: { text: "text-[var(--color-new)]", bg: "bg-[var(--color-new-soft)]", Icon: Sparkles },
  flat: { text: "text-[var(--color-ink-subtle)]", bg: "bg-[var(--color-surface-muted)]", Icon: Minus },
  warn: { text: "text-[var(--color-warn)]", bg: "bg-[var(--color-warn-soft)]", Icon: AlertTriangle },
};

/**
 * Daily price movement. Meaning is carried by an arrow, a word and the number —
 * colour is reinforcement, never the only channel.
 */
export function PriceChange({
  delta,
  deltaPct,
  currency,
  isNew,
  size = "md",
}: {
  delta: number | null | undefined;
  deltaPct?: number | null;
  currency: string | null | undefined;
  isNew?: boolean;
  size?: "sm" | "md";
}) {
  const tone = deltaTone(delta, Boolean(isNew));
  const { text, bg, Icon } = TONE_STYLES[tone];

  if (tone === "new") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold",
          text,
          bg,
          size === "sm" ? "text-[11px]" : "text-xs",
        )}
      >
        <Icon className="size-3" aria-hidden />
        חדש
      </span>
    );
  }

  if (tone === "flat") {
    return (
      <span className={cn(text, size === "sm" ? "text-[11px]" : "text-xs")}>ללא שינוי</span>
    );
  }

  if (tone === "warn") {
    return (
      <span className={cn(text, size === "sm" ? "text-[11px]" : "text-xs")}>{NOT_AVAILABLE}</span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 font-semibold",
        text,
        size === "sm" ? "text-[11px]" : "text-xs",
      )}
      title={deltaLabel(tone)}
    >
      <Icon className="size-3 shrink-0" aria-hidden />
      <span className="numeric">{formatDelta(delta, currency)}</span>
      {deltaPct != null ? <span className="numeric opacity-80">({formatPct(deltaPct)})</span> : null}
      <span className="sr-only">{deltaLabel(tone)}</span>
    </span>
  );
}

export function Price({
  amount,
  currency,
  isFrom,
  className,
}: {
  amount: number | null | undefined;
  currency: string | null | undefined;
  isFrom?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-baseline gap-1", className)}>
      {isFrom ? <span className="text-[10px] text-[var(--color-ink-subtle)]">החל מ-</span> : null}
      <span className="numeric font-semibold">{formatPrice(amount, currency)}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Badges                                                                      */
/* -------------------------------------------------------------------------- */

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?: "neutral" | "brand" | "warn" | "down" | "up" | "new";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)]",
    brand: "bg-[var(--color-brand-soft)] text-[var(--color-brand)]",
    warn: "bg-[var(--color-warn-soft)] text-[var(--color-warn)]",
    down: "bg-[var(--color-down-soft)] text-[var(--color-down)]",
    up: "bg-[var(--color-up-soft)] text-[var(--color-up)]",
    new: "bg-[var(--color-new-soft)] text-[var(--color-new)]",
  }[tone];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        tones,
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ProviderBadge({
  name,
  isBenchmark,
}: {
  name: string;
  isBenchmark?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-semibold",
        isBenchmark ? "text-[var(--color-brand)]" : "text-[var(--color-ink)]",
      )}
    >
      {name}
      {isBenchmark ? (
        <span className="rounded bg-[var(--color-brand-soft)] px-1 text-[10px] font-bold">
          שלנו
        </span>
      ) : null}
    </span>
  );
}

/** Confidence chip for a package comparison. */
export function ConfidenceBadge({ confidence }: { confidence: number | null | undefined }) {
  if (confidence == null) return null;
  const low = confidence < 70;
  return (
    <Badge tone={low ? "warn" : "neutral"}>
      {low ? <AlertTriangle className="size-3" aria-hidden /> : null}
      <span className="numeric">{Math.round(confidence)}%</span> התאמה
    </Badge>
  );
}

/** Warning shown when the source page contradicted itself. */
export function ConflictBadge({ conflicts }: { conflicts: Array<{ field: string }> }) {
  if (!conflicts?.length) return null;
  return (
    <Badge tone="warn" className="whitespace-nowrap">
      <AlertTriangle className="size-3" aria-hidden />
      מידע לא עקבי באתר המקור
    </Badge>
  );
}

export function SourceLink({ href, label = "מקור" }: { href: string; label?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-[var(--color-brand)] hover:underline"
    >
      {label}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}

export function Field({
  label,
  value,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-xs text-[var(--color-ink-muted)]">{label}</dt>
      <dd className="min-w-0 text-left text-xs font-medium">
        {value}
        {hint ? (
          <span className="block text-[10px] font-normal text-[var(--color-ink-subtle)]">{hint}</span>
        ) : null}
      </dd>
    </div>
  );
}

/** Builds a query string while preserving existing params. */
export function withParam(
  params: ReadonlyURLSearchParams | URLSearchParams,
  key: string,
  value: string | null,
): string {
  const next = new URLSearchParams(params.toString());
  if (value == null || value === "") next.delete(key);
  else next.set(key, value);
  const qs = next.toString();
  return qs ? `?${qs}` : "";
}
