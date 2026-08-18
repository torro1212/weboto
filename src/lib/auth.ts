import "server-only";

import { createHash, timingSafeEqual as nodeTimingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

import { serverEnv } from "./env";

/**
 * Admin session.
 *
 * The operator enters ADMIN_TOKEN once; the browser then holds an httpOnly
 * cookie carrying a hash of it, so triggering a run does not mean retyping a
 * secret. The raw token never reaches the cookie jar, and the cookie is not
 * readable from JavaScript.
 */

const COOKIE_NAME = "sports_intel_admin";
const MAX_AGE_SECONDS = 60 * 60 * 12; // one working day

function fingerprint(token: string): string {
  return createHash("sha256").update(`sports-intel:${token}`).digest("hex");
}

/** Constant-time string comparison that tolerates unequal lengths. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Still perform a comparison so the timing does not leak the length.
    nodeTimingSafeEqual(bufA, bufA);
    return false;
  }
  return nodeTimingSafeEqual(bufA, bufB);
}

/** True when manual runs are possible at all in this deployment. */
export function isAdminEnabled(): boolean {
  return Boolean(process.env.ADMIN_TOKEN);
}

export function verifyToken(candidate: string): boolean {
  const token = serverEnv.adminToken;
  if (!token) return false;
  return safeEqual(candidate, token);
}

export async function isAuthenticated(): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;
  const store = await cookies();
  const value = store.get(COOKIE_NAME)?.value;
  if (!value) return false;
  return safeEqual(value, fingerprint(token));
}

/** Accepts a request authenticated either by session cookie or by header. */
export async function isAuthorizedRequest(request: Request): Promise<boolean> {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return false;

  const header = request.headers.get("x-admin-token");
  if (header && safeEqual(header, token)) return true;

  return isAuthenticated();
}

export async function startSession(): Promise<void> {
  const token = serverEnv.adminToken;
  if (!token) throw new Error("ADMIN_TOKEN is not configured");

  const store = await cookies();
  store.set(COOKIE_NAME, fingerprint(token), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}
