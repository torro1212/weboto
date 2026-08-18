import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { serverEnv } from "@/lib/env";

/**
 * Service-role Supabase client.
 *
 * Every table has RLS enabled with no permissive policies, so this key is the
 * only way in. It must never reach the browser — `server-only` above turns any
 * client-side import into a build error.
 */
let client: SupabaseClient | undefined;

/**
 * Queries are bounded so an unreachable or stalled database surfaces as an
 * error state rather than a dashboard page that hangs until the platform's own
 * request timeout kills it.
 */
const QUERY_TIMEOUT_MS = Number(process.env.SUPABASE_TIMEOUT_MS ?? 15_000);

const fetchWithTimeout: typeof fetch = (input, init) => {
  const signal = init?.signal;
  const timeout = AbortSignal.timeout(QUERY_TIMEOUT_MS);
  return fetch(input, {
    ...init,
    // Next.js patches fetch with its own caching layer. Competitive pricing data
    // is read fresh on every request, so opt out rather than risk a cached or
    // retried query.
    cache: "no-store",
    // Preserve a caller-supplied signal alongside the timeout.
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
};

export function getSupabaseAdmin(): SupabaseClient {
  client ??= createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: "public" },
    global: {
      headers: { "x-application-name": "sports-intel" },
      fetch: fetchWithTimeout,
    },
  });
  return client;
}
