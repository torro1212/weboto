import { CheckCircle2, XCircle } from "lucide-react";

import { Badge, Card, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { allProviderConfigs } from "@/scrapers/registry";
import { isAuthenticated } from "@/lib/auth";
import { productTypeLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Configuration overview.
 *
 * Only presence flags are rendered — never a secret's value. Reading
 * process.env here is safe because this is a server component.
 */
export default async function SettingsPage() {
  // Which variables are configured is operational detail. The schedule and the
  // provider list are useful to everyone, so only this section is gated.
  const admin = await isAuthenticated();

  const configuration = [
    { key: "SUPABASE_URL", set: Boolean(process.env.SUPABASE_URL), required: true },
    {
      key: "SUPABASE_SERVICE_ROLE_KEY",
      set: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      required: true,
    },
    { key: "FIRECRAWL_API_KEY", set: Boolean(process.env.FIRECRAWL_API_KEY), required: true },
    { key: "CRON_SECRET", set: Boolean(process.env.CRON_SECRET), required: true },
    { key: "ADMIN_TOKEN", set: Boolean(process.env.ADMIN_TOKEN), required: false },
    {
      key: "PLAYWRIGHT_FALLBACK_ENABLED",
      set: process.env.PLAYWRIGHT_FALLBACK_ENABLED === "true",
      required: false,
    },
  ];

  const providers = allProviderConfigs();

  return (
    <>
      <PageHeader title="הגדרות" description="תצורת המערכת, לוח הזמנים והספקים במעקב" />

      <section className="mb-8">
        <SectionTitle>לוח זמנים</SectionTitle>
        <Card className="px-4 py-3.5 text-xs">
          <dl className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            <Row label="שעת הרצה יומית" value="10:00" />
            <Row label="אזור זמן" value="Asia/Jerusalem" />
            <Row label="נקודת קצה" value="POST /api/cron/daily" />
            <Row label="אימות" value="Authorization: Bearer CRON_SECRET" />
          </dl>
        </Card>
      </section>

      {admin ? (
      <section className="mb-8">
        <SectionTitle>משתני סביבה</SectionTitle>
        <Card>
          <ul className="divide-y divide-[var(--color-border)]">
            {configuration.map((entry) => (
              <li key={entry.key} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                <span className="numeric font-medium">{entry.key}</span>
                <span className="flex items-center gap-2">
                  {entry.required ? <Badge tone="neutral">נדרש</Badge> : <Badge tone="neutral">אופציונלי</Badge>}
                  {entry.set ? (
                    <span className="inline-flex items-center gap-1 text-[var(--color-down)]">
                      <CheckCircle2 className="size-3.5" aria-hidden />
                      מוגדר
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 ${
                        entry.required ? "text-[var(--color-up)]" : "text-[var(--color-ink-subtle)]"
                      }`}
                    >
                      <XCircle className="size-3.5" aria-hidden />
                      לא מוגדר
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <p className="mt-2 text-[11px] text-[var(--color-ink-subtle)]">
          ערכי המפתחות אינם נחשפים בממשק. מפתח השירות של Supabase נשאר בצד השרת בלבד.
        </p>
      </section>
      ) : null}

      <section className="mb-8">
        <SectionTitle>גישה</SectionTitle>
        <Card className="px-4 py-3.5 text-xs">
          <p>
            הדשבורד פתוח לצפייה לכל מי שיש לו את הכתובת — אין צורך בהתחברות כדי לראות חבילות,
            מחירים, שינויים והשוואות.
          </p>
          <p className="mt-2 text-[var(--color-ink-muted)]">
            הפעלת סריקה ומסך האבחון מוגנים באסימון ניהול יחיד. מי שמקבל את האסימון יכול להריץ
            סריקות; כל השאר יכולים רק לצפות.
          </p>
        </Card>
      </section>

      <section>
        <SectionTitle count={providers.length}>ספקים במעקב</SectionTitle>
        <Card>
          <div className="table-scroll">
            <table className="w-full min-w-[820px] text-right text-xs">
              <thead className="border-b border-[var(--color-border)]">
                <tr className="text-[11px] text-[var(--color-ink-subtle)]">
                  <th scope="col" className="px-4 py-2.5 font-medium">ספק</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">אתר</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">מצב</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">שיטת גילוי</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">מינימום צפוי</th>
                  <th scope="col" className="px-3 py-2.5 font-medium">גיבוי</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">סוגי מוצר</th>
                </tr>
              </thead>
              <tbody>
                {providers.map((provider) => (
                  <tr key={provider.name} className="border-b border-[var(--color-border)] last:border-0">
                    <td className="px-4 py-2.5 font-semibold">{provider.displayNameHe}</td>
                    <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                      {provider.baseUrl.replace(/^https?:\/\//, "")}
                    </td>
                    <td className="px-3 py-2.5">
                      {provider.implemented ? (
                        <Badge tone="down">פעיל</Badge>
                      ) : (
                        <Badge tone="warn">לא מיושם</Badge>
                      )}
                    </td>
                    <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                      {provider.discoveryMode}
                    </td>
                    <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                      {provider.expectedMinProducts ?? "—"}
                    </td>
                    <td className="numeric px-3 py-2.5 text-[var(--color-ink-muted)]">
                      {provider.fallback === "PLAYWRIGHT" ? "Playwright" : "אין"}
                    </td>
                    <td className="px-4 py-2.5 text-[var(--color-ink-muted)]">
                      {provider.expectedProductTypes.map(productTypeLabel).join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <p className="mt-2 text-[11px] text-[var(--color-ink-subtle)]">
          ספק מסומן כ״לא מיושם״ עד שריצה חיה מחזירה ממנו מוצרים אמיתיים. המערכת לעולם אינה ממלאת
          ספקים כאלה בנתוני דמה.
        </p>
      </section>
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-[var(--color-ink-muted)]">{label}</dt>
      <dd className="numeric font-medium">{value}</dd>
    </div>
  );
}
