import Link from "next/link";
import { notFound } from "next/navigation";

import { Card, NotConfigured, PageHeader, SectionTitle } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/format";
import { AdminUnlock } from "@/components/admin/admin-unlock";
import { getRawScrape } from "@/lib/admin-queries";
import { isAuthenticated } from "@/lib/auth";
import { isDatabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Raw versus parsed.
 *
 * Being able to read exactly what the site returned next to what the extractor
 * made of it is what makes a bad parse diagnosable without re-scraping.
 */
export default async function RawScrapePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isDatabaseConfigured()) {
    return (
      <>
        <PageHeader title="סריקה גולמית" />
        <NotConfigured />
      </>
    );
  }

  // Raw captures are full copies of provider pages, so this stays behind the
  // admin token even though the dashboard itself is public.
  if (!(await isAuthenticated())) {
    return (
      <>
        <PageHeader title="סריקה גולמית" description="אזור מוגבל" />
        <AdminUnlock
          title="נדרש אסימון ניהול"
          description="תצוגת הסריקות הגולמיות מיועדת לתחזוקה בלבד."
        />
      </>
    );
  }

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const raw = await getRawScrape(id);
  if (!raw) notFound();

  return (
    <>
      <PageHeader
        title="סריקה גולמית"
        description={`${raw.method} · ${formatDateTime(raw.fetchedAt)}`}
        actions={
          <Link href="/admin" className="text-xs font-medium text-[var(--color-brand)] hover:underline">
            ← חזרה לאבחון
          </Link>
        }
      />

      <p className="mb-4 text-xs">
        <a
          href={raw.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="numeric text-[var(--color-brand)] hover:underline"
        >
          {raw.sourceUrl}
        </a>
      </p>

      {raw.error ? (
        <Card className="mb-4 border-[var(--color-warn)] px-4 py-3 text-xs text-[var(--color-warn)]">
          {raw.error}
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="min-w-0">
          <SectionTitle>פלט מובנה (JSON)</SectionTitle>
          <Card className="table-scroll max-h-[70vh] overflow-auto p-3">
            <pre className="numeric whitespace-pre-wrap break-words text-[11px] leading-relaxed">
              {raw.structuredJson
                ? JSON.stringify(raw.structuredJson, null, 2)
                : "לא נשמר פלט מובנה עבור סריקה זו"}
            </pre>
          </Card>
        </section>

        <section className="min-w-0">
          <SectionTitle>תוכן גולמי (Markdown)</SectionTitle>
          <Card className="table-scroll max-h-[70vh] overflow-auto p-3">
            <pre className="whitespace-pre-wrap break-words text-[11px] leading-relaxed">
              {raw.markdown ?? "לא נשמר תוכן Markdown עבור סריקה זו"}
            </pre>
          </Card>
        </section>
      </div>
    </>
  );
}
