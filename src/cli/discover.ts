/**
 * Discovery-only dry run.
 *
 *   npm run scrape:discover -- issta
 *
 * Lists the product URLs a provider's adapter finds without scraping or writing
 * anything. This is the first thing to run when validating a new adapter: if the
 * URL patterns are wrong, nothing downstream can work.
 */
import { getAdapter, isProviderName, PROVIDER_ORDER } from "@/scrapers/registry";
import type { ProviderName } from "@/domain/types";

async function main() {
  const args = process.argv.slice(2);
  const requested = args.filter((arg) => !arg.startsWith("--"));
  const limitArg = args.indexOf("--max");
  const maxUrls = limitArg !== -1 ? Number(args[limitArg + 1]) : 40;

  const providers: ProviderName[] = requested.length
    ? requested.filter((arg): arg is ProviderName => isProviderName(arg))
    : PROVIDER_ORDER;

  if (!process.env.FIRECRAWL_API_KEY) {
    console.error("FIRECRAWL_API_KEY must be set.");
    process.exit(1);
  }

  for (const providerName of providers) {
    const adapter = getAdapter(providerName);
    console.log(`\n=== ${providerName} ===`);
    try {
      const urls = await adapter.discover({ maxUrls });
      if (urls.length === 0) {
        console.log("No product URLs discovered. Check discoverySeeds and productUrlPatterns.");
        continue;
      }
      for (const entry of urls) {
        console.log(
          `${entry.urlType.padEnd(8)} ${entry.discoverySource.padEnd(18)} ${entry.canonicalUrl}`,
        );
      }
      console.log(`\n${urls.length} product URLs`);
    } catch (error) {
      console.error(`Discovery failed:`, error);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
