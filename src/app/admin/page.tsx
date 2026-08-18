import Link from "next/link";

import { AdminUnlock } from "@/components/admin/admin-unlock";
import { RunProviderPanel } from "@/components/admin/run-provider";
import { isAuthenticated } from "@/lib/auth";
import { Badge, Card, EmptyState, NotConfigured, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { formatDateTime, NOT_AVAILABLE } from "@/lib/format";
import { getProviderDiagnostics } from "@/lib/admin-queries";
import { isDatabaseConfigured } from "@/lib/env";
import { allProviderConfigs, isProviderName, PROVIDER_ORDER } from "@/scrapers/registry";

export const dynamic = "force-dynamic";

/**
 * Diagnostics.
 *
 * Read access follows the dashboard; write access (running a scrape) requires
 * ADMIN_TOKEN, entered per action rather than stored.
 */
export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const requested = Array.isArray(params.provider) ? params.provider[0] : params.provider;
  const selected = requested && isProviderName(requested) ? requested : PROVIDER_ORDER[0];

  const configs = allProviderConfigs();
  const providerOptions = configs.map((config) => ({
    slug: config.name,
    label: config.displayNameHe,
  }));

  if (!isDatabaseConfigured()) {
    return (
      <>
        <PageHeader title="אבחון וניהול" />
        <NotConfigured />
      </>
    );
  }

  // The dashboard is public; this screen is not. It exposes raw captured pages
  // and can trigger paid collection, so it sits behind the admin token.
  if (!(await isAuthenticated())) {
    return (
      <>
        <PageHeader title="אבחון וניהול" description="אזור מוגבל" />
        <AdminUnlock
          title="נדרש אסימון ניהול"
          description="מסך זה מציג נתוני סריקה גולמיים ומאפשר הפעלת סריקות. שאר הדשבורד פתוח לצפייה ללא כניסה."
        />
      </>
    );
  }

  const diagnostics = selected ? await getProviderDiagnostics(selected) : null;
  const config = configs.find((entry) => entry.name === selected);

  return (
    <>
      <PageHeader
        title="אבחון וניהול"
        description="הרצת סריקה ידנית, בדיקת כתובות שהתגלו וניתוח כשלים לכל ספק"
      />

      <Card className="mb-5 px-4 py-3.5">
        <SectionTitle>הרצת סריקה ידנית</SectionTitle>
        <RunProviderPanel providers={providerOptions} />
        <p className="mt-2 text-[11px] text-[var(--color-ink-subtle)]">
          ריצה ידנית מוגבלת בכמות הכתובות כדי למנוע עלות מיותרת, ואינה מחשבת מחדש את ההשוואות.
        </p>
      </Card>

      <nav className="mb-4 table-scroll flex gap-1" aria-label="בחירת ספק">
        {configs.map((entry) => (
          <Link
            key={entry.name}
            href={`/admin?provider=${entry.name}`}
            aria-current={entry.name === selected ? "page" : undefined}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors ${
              entry.name === selected
                ? "bg-[var(--color-brand-soft)] font-semibold text-[var(--color-brand)]"
                : "text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)]"
            }`}
          >
            {entry.displayNameHe}
          </Link>
        ))}
      </nav>

      {!diagnostics ? (
        <EmptyState
          title="אין נתונים לספק זה"
          description="הספק טרם נסרק. ניתן להריץ סריקה ידנית מהחלונית שלמעלה."
        />
      ) : (
        <div className="flex flex-col gap-5">
          <Card className="px-4 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold">{diagnostics.nameHe ?? diagnostics.name}</h2>
                <p className="numeric text-[11px] text-[var(--color-ink-subtle)]">
                  {config?.baseUrl}
                </p>
              </div>
              {diagnostics.implemented ? (
                <Badge tone="down">מיושם</Badge>
              ) : (
                <Badge tone="warn">לא מיושם</Badge>
              )}
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
              <Stat label="כתובות שהתגלו" value={diagnostics.discoveredUrls} />
              <Stat label="מוצרים פעילים" value={diagnostics.activeProducts} />
              <Stat label="כשלים אחרונים" value={diagnostics.failedScrapes.length} />
              <Stat label="שיטת גילוי" value={config?.discoveryMode ?? NOT_AVAILABLE} />
            </dl>

            {config?.notes ? (
              <p className="mt-3 rounded-lg bg-[var(--color-surface-muted)] px-3 py-2 text-[11px] text-[var(--color-ink-muted)]">
                {config.notes}
              </p>
            ) : null}
          </Card>

          <section>
            <SectionTitle count={diagnostics.recentUrls.length}>כתובות שהתגלו</SectionTitle>
            <Card className="table-scroll">
              <table className="w-full min-w-[760px] text-right text-xs">
                <thead className="border-b border-[var(--color-border)]">
                  <tr className="text-[11px] text-[var(--color-ink-subtle)]">
                    <th scope="col" className="px-4 py-2.5 font-medium">כתובת</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">סוג</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">מקור גילוי</th>
                    <th scope="col" className="px-3 py-2.5 font-medium">התגלה</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">כשלים</th>
                  </tr>
                </thead>
                <tbody>
                  {diagnostics.recentUrls.map((entry) => (
                    <tr key={entry.url} className="border-b border-[var(--color-border)] last:border-0">
                      <td className="px-4 py-2">
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="numeric block max-w-[420px] truncate text-[var(--color-brand)] hover:underline"
                        >
                          {entry.url}
                        </a>
                      </td>
                      <td className="numeric px-3 py-2 text-[var(--color-ink-muted)]">{entry.urlType}</td>
                      <td className="numeric px-3 py-2 text-[var(--color-ink-muted)]">
                        {entry.discoverySource}
                      </td>
                      <td className="numeric px-3 py-2 text-[var(--color-ink-muted)]">
                        {formatDateTime(entry.lastDiscoveredAt)}
                      </td>
                      <td className="numeric px-4 py-2 text-[var(--color-ink-muted)]">{entry.failures}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          </section>

          {diagnostics.failedScrapes.length > 0 ? (
            <section>
              <SectionTitle count={diagnostics.failedScrapes.length}>כתובות שנכשלו</SectionTitle>
              <Card>
                <ul className="divide-y divide-[var(--color-border)]">
                  {diagnostics.failedScrapes.map((entry) => (
                    <li key={`${entry.url}-${entry.fetchedAt}`} className="px-4 py-2.5 text-xs">
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="numeric block truncate text-[var(--color-brand)] hover:underline"
                      >
                        {entry.url}
                      </a>
                      <p className="mt-0.5 text-[11px] text-[var(--color-warn)]">{entry.error}</p>
                      <p className="numeric text-[10px] text-[var(--color-ink-subtle)]">
                        {formatDateTime(entry.fetchedAt)} · {entry.method}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ) : null}

          <section>
            <SectionTitle count={diagnostics.latestRawScrapes.length}>סריקות גולמיות אחרונות</SectionTitle>
            <Card>
              <ul className="divide-y divide-[var(--color-border)]">
                {diagnostics.latestRawScrapes.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-xs">
                    <Link
                      href={`/admin/raw/${entry.id}`}
                      className="numeric min-w-0 flex-1 truncate text-[var(--color-brand)] hover:underline"
                    >
                      {entry.url}
                    </Link>
                    <span className="flex gap-1">
                      {entry.hasJson ? <Badge tone="down">JSON</Badge> : null}
                      {entry.hasMarkdown ? <Badge tone="neutral">Markdown</Badge> : null}
                      {entry.hasHtml ? <Badge tone="neutral">HTML</Badge> : null}
                    </span>
                    <span className="numeric text-[10px] text-[var(--color-ink-subtle)]">
                      {formatDateTime(entry.fetchedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        </div>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt className="text-[var(--color-ink-muted)]">{label}</dt>
      <dd className="numeric text-base font-bold">{value}</dd>
    </div>
  );
}
