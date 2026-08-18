import { NextResponse } from "next/server";

import { isPipelineConfigured, serverEnv } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";
import { runPipeline } from "@/pipeline/run";

export const dynamic = "force-dynamic";
export const maxDuration = 800;

const log = createLogger("cron");

/**
 * Daily collection entry point, scheduled for 10:00 Asia/Jerusalem.
 *
 * Authentication: a shared secret in the Authorization header. Without
 * CRON_SECRET set the endpoint refuses to run rather than defaulting to open —
 * a public scrape trigger would be both a cost and an abuse problem.
 */
export async function POST(request: Request) {
  const denied = authorize(request);
  if (denied) return denied;

  if (!isPipelineConfigured()) {
    return NextResponse.json(
      { error: "Pipeline is not configured: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and FIRECRAWL_API_KEY are required" },
      { status: 503 },
    );
  }

  // Vercel Cron is UTC-only, so both candidate hours are registered and the
  // wrong one is dropped here. Manual and CI-driven invocations skip the gate.
  const skipped = gateOnLocalHour(request);
  if (skipped) return skipped;

  try {
    const summary = await runPipeline({ trigger: "CRON" });
    log.info("cron run finished", { runId: summary.runId, status: summary.status });
    return NextResponse.json(summary);
  } catch (error) {
    log.error("cron run failed", errorToPlain(error));
    return NextResponse.json({ error: errorToPlain(error).message }, { status: 500 });
  }
}

/** Vercel Cron issues GET requests; both verbs run the same job. */
export async function GET(request: Request) {
  return POST(request);
}

/** The daily run is scheduled for 10:00 Asia/Jerusalem, year round. */
const SCHEDULED_HOUR = 10;

function gateOnLocalHour(request: Request): NextResponse | null {
  const isPlatformCron = request.headers.has("x-vercel-cron");
  if (!isPlatformCron) return null;

  const localHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jerusalem",
      hour: "2-digit",
      hour12: false,
    }).format(new Date()),
  );

  if (localHour === SCHEDULED_HOUR) return null;

  log.info("skipping cron firing outside the scheduled local hour", { localHour });
  return NextResponse.json({ skipped: true, localHour, scheduledHour: SCHEDULED_HOUR });
}

function authorize(request: Request): NextResponse | null {
  const secret = serverEnv.cronSecret;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured; refusing to run" },
      { status: 503 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : header;
  if (!timingSafeEqual(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

/** Constant-time comparison so the secret cannot be probed byte by byte. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}
