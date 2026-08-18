/**
 * Local pipeline runner.
 *
 *   npm run scrape                     # every provider
 *   npm run scrape -- issta            # one provider
 *   npm run scrape -- issta --max 20   # capped discovery, for a first look
 *
 * Reads the same environment variables as the deployed app.
 */
import { isPipelineConfigured } from "@/lib/env";
import { isProviderName } from "@/scrapers/registry";
import { runPipeline } from "@/pipeline/run";
import type { ProviderName } from "@/domain/types";

async function main() {
  const args = process.argv.slice(2);
  const providers: ProviderName[] = [];
  let maxUrls: number | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--max") {
      maxUrls = Number(args[++i]);
      continue;
    }
    if (arg && isProviderName(arg)) providers.push(arg);
    else if (arg) {
      console.error(`Unknown argument "${arg}"`);
      process.exit(1);
    }
  }

  if (!isPipelineConfigured()) {
    console.error(
      "Missing configuration. SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and FIRECRAWL_API_KEY must be set.",
    );
    process.exit(1);
  }

  const summary = await runPipeline({
    ...(providers.length ? { providers } : {}),
    ...(maxUrls != null ? { maxUrlsPerProvider: maxUrls } : {}),
    trigger: "MANUAL",
  });

  console.log(`\nRun ${summary.runId} — ${summary.status}`);
  for (const entry of summary.providers) {
    console.log(
      [
        entry.provider.padEnd(14),
        String(entry.productsParsed).padStart(5),
        "products",
        `(+${entry.inserted} new, ${entry.updated} updated, ${entry.removed} removed)`,
        `${Math.round(entry.durationMs / 1000)}s`,
        entry.health.status,
        entry.health.anomalyReason ? `— ${entry.health.anomalyReason}` : "",
      ].join(" "),
    );
  }

  // A run where nothing collected should fail CI and the local shell alike.
  process.exit(summary.status === "FAILED" ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
