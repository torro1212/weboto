"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CalendarDays,
  LayoutDashboard,
  LineChart,
  Package,
  PlayCircle,
  Settings,
  TrendingUpDown,
  Users,
  Wrench,
} from "lucide-react";

import { cn } from "@/lib/cn";

const NAV_ITEMS = [
  { href: "/", label: "סקירה כללית", icon: LayoutDashboard },
  { href: "/events", label: "משחקים ואירועים", icon: CalendarDays },
  { href: "/products", label: "כל החבילות", icon: Package },
  { href: "/changes", label: "שינויים היום", icon: TrendingUpDown },
  { href: "/history", label: "היסטוריית מחירים", icon: LineChart },
  { href: "/competitors", label: "מתחרים", icon: Users },
  { href: "/health", label: "בריאות הסריקה", icon: Activity },
  { href: "/run", label: "הרצת סריקה", icon: PlayCircle },
  { href: "/settings", label: "הגדרות", icon: Settings },
] as const;

export function SideNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="ניווט ראשי"
      className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-l border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-5 lg:flex"
    >
      <div className="px-3 pb-6">
        <p className="text-sm font-semibold leading-tight">מודיעין תחרותי</p>
        <p className="text-xs text-[var(--color-ink-subtle)]">נסיעות ספורט · ISSTA</p>
      </div>

      <ul className="flex flex-1 flex-col gap-0.5">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                  active
                    ? "bg-[var(--color-brand-soft)] font-semibold text-[var(--color-brand)]"
                    : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>

      <Link
        href="/admin"
        className={cn(
          "mt-4 flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--color-border-strong)] px-3 py-2 text-sm text-[var(--color-ink-muted)] transition-colors hover:text-[var(--color-ink)]",
          pathname.startsWith("/admin") && "text-[var(--color-ink)]",
        )}
      >
        <Wrench className="size-4 shrink-0" aria-hidden />
        אבחון וניהול
      </Link>
    </nav>
  );
}

/** Horizontal nav used on small screens, where the sidebar is hidden. */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="ניווט ראשי" className="table-scroll flex gap-1 lg:hidden">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors",
              active
                ? "bg-[var(--color-brand-soft)] font-semibold text-[var(--color-brand)]"
                : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
