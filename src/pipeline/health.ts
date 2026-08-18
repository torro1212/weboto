import type { ProviderHealth } from "@/domain/types";

/**
 * Scraper failure protection.
 *
 * The single most damaging failure mode in this system is a broken scraper
 * being read as "the competitor removed all their packages". Yesterday ISSTA
 * had 182 products; today the parser returns 0. That is a scraper failure, not
 * 182 removals — so an anomalous run marks the provider unhealthy, and the
 * removal logic then leaves that provider's products untouched.
 */

export interface ProviderRunSignals {
  productsParsed: number;
  urlsDiscovered: number;
  urlsScraped: number;
  parseErrors: number;
  firecrawlErrors: number;
  /** Median product count over recent healthy runs, if any exist. */
  baselineProductCount?: number;
  expectedMinProducts?: number;
  /** Set when the provider adapter has not been validated against the live site. */
  implemented: boolean;
  /** Set when the site could not be accessed by legitimate means. */
  unsupported?: boolean;
}

export interface HealthAssessment {
  status: ProviderHealth;
  anomalyDetected: boolean;
  anomalyReason?: string;
  /** Hebrew line for the "בריאות הסריקה" screen. */
  messageHe: string;
  /** False stops the removal logic from touching this provider's products. */
  healthy: boolean;
  dropPct?: number;
}

/** A drop this large against the baseline is treated as a failure, not a market move. */
export const DEFAULT_DROP_THRESHOLD = 0.6;

export function assessProviderRun(
  signals: ProviderRunSignals,
  dropThreshold = DEFAULT_DROP_THRESHOLD,
): HealthAssessment {
  if (signals.unsupported) {
    return {
      status: "UNSUPPORTED",
      anomalyDetected: false,
      messageHe: "האתר אינו נגיש באמצעים חוקיים — לא נאספים נתונים",
      healthy: false,
    };
  }

  if (!signals.implemented && signals.productsParsed === 0) {
    return {
      status: "NOT_IMPLEMENTED",
      anomalyDetected: false,
      messageHe: "לא מיושם — המתאם טרם אומת מול האתר החי",
      healthy: false,
    };
  }

  // Nothing at all came back.
  if (signals.productsParsed === 0) {
    const reason =
      signals.urlsDiscovered === 0
        ? "No URLs were discovered"
        : signals.urlsScraped === 0
          ? "URLs were discovered but none could be scraped"
          : "Pages were scraped but none parsed into products";
    return {
      status: "FAILED",
      anomalyDetected: true,
      anomalyReason: reason,
      messageHe: "⚠️ כשל בסריקה — לא נאספו מוצרים. הנתונים הקיימים נשמרו ללא שינוי",
      healthy: false,
    };
  }

  // Mass parse failure: pages came back but most of them did not parse.
  const parseAttempts = signals.productsParsed + signals.parseErrors;
  if (parseAttempts > 10 && signals.parseErrors / parseAttempts > 0.5) {
    return {
      status: "DEGRADED",
      anomalyDetected: true,
      anomalyReason: `${signals.parseErrors} of ${parseAttempts} pages failed to parse`,
      messageHe: `⚠️ יותר ממחצית העמודים לא נותחו בהצלחה (${signals.parseErrors} שגיאות)`,
      healthy: false,
    };
  }

  // Volume anomaly against the recent baseline.
  const baseline = signals.baselineProductCount;
  if (baseline != null && baseline > 0) {
    const dropPct = (baseline - signals.productsParsed) / baseline;
    if (dropPct >= dropThreshold) {
      const pct = Math.round(dropPct * 100);
      return {
        status: "DEGRADED",
        anomalyDetected: true,
        anomalyReason: `Product count fell ${pct}% below the baseline of ${baseline}`,
        messageHe: `⚠️ ירידה חריגה בכמות המוצרים (${signals.productsParsed} מול ${baseline} — ${pct}%-)`,
        healthy: false,
        dropPct,
      };
    }
  }

  // Absolute floor from the provider config.
  if (
    signals.expectedMinProducts != null &&
    signals.productsParsed < signals.expectedMinProducts
  ) {
    return {
      status: "DEGRADED",
      anomalyDetected: true,
      anomalyReason: `Only ${signals.productsParsed} products, below the expected minimum of ${signals.expectedMinProducts}`,
      messageHe: `⚠️ נאספו ${signals.productsParsed} מוצרים בלבד, פחות מהמינימום הצפוי (${signals.expectedMinProducts})`,
      healthy: false,
    };
  }

  const errorNote =
    signals.firecrawlErrors > 0 ? ` (${signals.firecrawlErrors} שגיאות Firecrawl)` : "";
  return {
    status: "OK",
    anomalyDetected: false,
    messageHe: `✅ ${signals.productsParsed} מוצרים${errorNote}`,
    healthy: true,
  };
}

/**
 * Median of recent runs, used as the anomaly baseline. The median rather than
 * the mean so a single failed run does not drag the baseline down and mask the
 * next failure.
 */
export function baselineFromHistory(counts: number[]): number | undefined {
  const healthy = counts.filter((count) => count > 0);
  if (healthy.length === 0) return undefined;
  const sorted = [...healthy].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2))
    : sorted[middle];
}

/** Overall run status from the per-provider assessments. */
export function overallRunStatus(
  assessments: HealthAssessment[],
): "SUCCESS" | "PARTIAL" | "FAILED" {
  const relevant = assessments.filter(
    (assessment) => assessment.status !== "NOT_IMPLEMENTED" && assessment.status !== "UNSUPPORTED",
  );
  if (relevant.length === 0) return "FAILED";
  const ok = relevant.filter((assessment) => assessment.status === "OK").length;
  if (ok === relevant.length) return "SUCCESS";
  if (ok === 0) return "FAILED";
  return "PARTIAL";
}
