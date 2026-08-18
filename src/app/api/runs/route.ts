import { NextResponse, after } from "next/server";

import { isAuthorizedRequest, isAdminEnabled } from "@/lib/auth";
import { isPipelineConfigured } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";
import { createRun, findRunningRun, runPipeline } from "@/pipeline/run";
import { isProviderName, PROVIDER_ORDER } from "@/scrapers/registry";
import type { ProviderName } from "@/domain/types";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

const log = createLogger("runs-api");

/**
 * Starts a collection run on demand.
 *
 * A full run takes minutes, far longer than a request should be held open, so
 * the run row is created first and its id returned immediately; the collection
 * itself continues in the background via `after()`. The console then polls
 * /api/runs/latest for progress.
 */
export async function POST(request: Request) {
  if (!isAdminEnabled()) {
    return NextResponse.json(
      { error: "ADMIN_TOKEN אינו מוגדר — הרצה ידנית מושבתת" },
      { status: 503 },
    );
  }
  if (!(await isAuthorizedRequest(request))) {
    return NextResponse.json({ error: "לא מורשה" }, { status: 401 });
  }
  if (!isPipelineConfigured()) {
    return NextResponse.json(
      {
        error:
          "המערכת אינה מוגדרת במלואה. נדרשים SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY ו-FIRECRAWL_API_KEY",
      },
      { status: 503 },
    );
  }

  let body: { providers?: string[]; maxUrls?: number } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    // An empty body means "run everything", which is the common case.
  }

  const providers: ProviderName[] | undefined = body.providers?.length
    ? body.providers.filter((slug): slug is ProviderName => isProviderName(slug))
    : undefined;

  if (body.providers?.length && !providers?.length) {
    return NextResponse.json({ error: "לא צוינו ספקים תקינים" }, { status: 400 });
  }

  // Two overlapping runs would double the Firecrawl spend and race on the same
  // product rows, so a run already in flight is reported rather than duplicated.
  const running = await findRunningRun();
  if (running) {
    return NextResponse.json(
      {
        error: "סריקה כבר פועלת כעת",
        runId: running.id,
        startedAt: running.startedAt,
        alreadyRunning: true,
      },
      { status: 409 },
    );
  }

  const targets = providers ?? PROVIDER_ORDER;
  const maxUrls = body.maxUrls != null ? Math.min(Math.max(body.maxUrls, 1), 500) : undefined;

  let runId: string;
  try {
    runId = await createRun({ trigger: "MANUAL", providers: targets });
  } catch (error) {
    log.error("failed to create run", errorToPlain(error));
    return NextResponse.json({ error: errorToPlain(error).message }, { status: 500 });
  }

  after(async () => {
    try {
      const summary = await runPipeline({
        existingRunId: runId,
        providers: targets,
        trigger: "MANUAL",
        ...(maxUrls != null ? { maxUrlsPerProvider: maxUrls } : {}),
      });
      log.info("manual run finished", { runId, status: summary.status });
    } catch (error) {
      log.error("manual run failed", { runId, ...errorToPlain(error) });
    }
  });

  return NextResponse.json({ runId, providers: targets, startedAt: new Date().toISOString() });
}
