import { NextResponse } from "next/server";

import { isDatabaseConfigured } from "@/lib/env";
import { getLatestRunProgress } from "@/lib/run-queries";

export const dynamic = "force-dynamic";

/**
 * Progress of the current or most recent run.
 *
 * Read-only and free of secrets, so the console can poll it without holding an
 * admin session — only starting a run requires authorization.
 */
export async function GET(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "המערכת אינה מחוברת למסד הנתונים" }, { status: 503 });
  }

  const runId = new URL(request.url).searchParams.get("runId") ?? undefined;
  if (runId && !/^[0-9a-f-]{36}$/i.test(runId)) {
    return NextResponse.json({ error: "מזהה ריצה לא תקין" }, { status: 400 });
  }

  const progress = await getLatestRunProgress(runId);
  if (!progress) {
    return NextResponse.json({ run: null });
  }

  return NextResponse.json({ run: progress });
}
