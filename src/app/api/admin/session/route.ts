import { NextResponse } from "next/server";

import { endSession, isAdminEnabled, isAuthenticated, startSession, verifyToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Whether this browser already holds a valid admin session. */
export async function GET() {
  return NextResponse.json({
    enabled: isAdminEnabled(),
    authenticated: await isAuthenticated(),
  });
}

/** Exchange ADMIN_TOKEN for an httpOnly session cookie. */
export async function POST(request: Request) {
  if (!isAdminEnabled()) {
    return NextResponse.json(
      { error: "ADMIN_TOKEN אינו מוגדר — הרצה ידנית מושבתת" },
      { status: 503 },
    );
  }

  let body: { token?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "גוף הבקשה אינו JSON תקין" }, { status: 400 });
  }

  if (!body.token || !verifyToken(body.token)) {
    return NextResponse.json({ error: "אסימון שגוי" }, { status: 401 });
  }

  await startSession();
  return NextResponse.json({ authenticated: true });
}

export async function DELETE() {
  await endSession();
  return NextResponse.json({ authenticated: false });
}
