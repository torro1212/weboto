import "server-only";

/**
 * Server-side environment access.
 *
 * Importing "server-only" makes a build fail loudly if any client component
 * pulls this module in, so the service-role key can never reach the browser.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable ${name}. See .env.example for the full list.`,
    );
  }
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name];
  return value && value.length > 0 ? value : undefined;
}

export const serverEnv = {
  get supabaseUrl() {
    return required("SUPABASE_URL");
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY");
  },
  get firecrawlApiKey() {
    return required("FIRECRAWL_API_KEY");
  },
  get firecrawlApiUrl() {
    return optional("FIRECRAWL_API_URL");
  },
  /**
   * Parallel requests allowed against Firecrawl. Must not exceed the account's
   * own concurrency allowance (2 on the free plan) or the surplus simply comes
   * back as rate-limit errors.
   */
  get firecrawlMaxConcurrency() {
    const raw = Number(optional("FIRECRAWL_MAX_CONCURRENCY"));
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 2;
  },
  get cronSecret() {
    return optional("CRON_SECRET");
  },
  get adminToken() {
    return optional("ADMIN_TOKEN");
  },
  get playwrightEnabled() {
    return optional("PLAYWRIGHT_FALLBACK_ENABLED") === "true";
  },
  get rawHtmlRetentionEnabled() {
    // Storing full HTML is expensive; markdown + structured JSON are always kept.
    return optional("STORE_RAW_HTML") !== "false";
  },
};

/** True when the deployment has everything needed to actually run a scrape. */
export function isPipelineConfigured(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.FIRECRAWL_API_KEY,
  );
}

/** True when the dashboard can read data (Firecrawl not required for reads). */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export const TIMEZONE = "Asia/Jerusalem";
