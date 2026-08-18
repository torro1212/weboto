import { NextResponse } from "next/server";

import { isPipelineConfigured, serverEnv } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";
import { runPipeline } from "@/pipeline/run";
import { isProviderName } from "@/scrapers/registry";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

const log = createLogger("admin");

/**
 * Manual "run now" from the diagnostics screen.
 *
 * Scoped to a single provider and capped in size so an operator cannot
 * accidentally trigger a full-cost run from the browser.
 */
export async function POST(request: Request) {
  const token = serverEnv.adminToken;
  if (!token) {
    return NextResponse.json(
      { error: "ADMIN_TOKEN אינו מוגדר — פעולות ניהול חסומות" },
      { status: 503 },
    );
  }

  const header = request.headers.get("x-admin-token") ?? "";
  if (header !== token) {
    return NextResponse.json({ error: "לא מורשה" }, { status: 401 });
  }

  if (!isPipelineConfigured()) {
    return NextResponse.json({ error: "המערכת אינה מוגדרת במלואה" }, { status: 503 });
  }

  let body: { provider?: string; maxUrls?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "גוף הבקשה אינו JSON תקין" }, { status: 400 });
  }

  const provider = body.provider;
  if (!provider || !isProviderName(provider)) {
    return NextResponse.json({ error: "יש לציין ספק תקין" }, { status: 400 });
  }

  const maxUrls = Math.min(Math.max(Number(body.maxUrls) || 25, 1), 200);

  try {
    const summary = await runPipeline({
      providers: [provider],
      trigger: "ADMIN",
      maxUrlsPerProvider: maxUrls,
      skipComparisons: true,
      concurrency: 1,
    });
    log.info("admin run finished", { provider, runId: summary.runId });
    return NextResponse.json(summary);
  } catch (error) {
    log.error("admin run failed", { provider, ...errorToPlain(error) });
    return NextResponse.json({ error: errorToPlain(error).message }, { status: 500 });
  }
}
