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

export function getSupabaseAdmin(): SupabaseClient {
  client ??= createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: "public" },
    global: { headers: { "x-application-name": "sports-intel" } },
  });
  return client;
}
