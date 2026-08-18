/**
 * URL canonicalization.
 *
 * Two URLs that point at the same product must produce the same canonical form,
 * otherwise a product appears twice and its price history splits in half.
 */

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "gclid",
  "fbclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "_ga",
  "ref",
  "referrer",
  "source",
]);

export function canonicalizeUrl(input: string, base?: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(input, base);
  } catch {
    return undefined;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;

  parsed.protocol = "https:";
  parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  parsed.hash = "";

  const params = new URLSearchParams();
  const keys = Array.from(parsed.searchParams.keys()).sort();
  for (const key of keys) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) continue;
    for (const value of parsed.searchParams.getAll(key)) params.append(key, value);
  }
  parsed.search = params.toString();

  // Drop a trailing slash except on the site root, so /package/7769 and
  // /package/7769/ are one product.
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  }

  return parsed.toString();
}

export function sameHost(url: string, baseUrl: string): boolean {
  try {
    const a = new URL(url);
    const b = new URL(baseUrl);
    return a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
  } catch {
    return false;
  }
}

export function matchesAny(url: string, patterns: readonly RegExp[] | undefined): boolean {
  if (!patterns || patterns.length === 0) return false;
  return patterns.some((pattern) => pattern.test(url));
}

/** Extracts the first numeric id in the path, a common product-id convention. */
export function numericIdFromUrl(url: string): string | undefined {
  try {
    const { pathname } = new URL(url);
    const matches = pathname.match(/\d{2,}/g);
    return matches?.[matches.length - 1];
  } catch {
    return undefined;
  }
}

/** Last non-empty path segment, used as a slug-style product id. */
export function slugFromUrl(url: string): string | undefined {
  try {
    const { pathname } = new URL(url);
    const segments = pathname.split("/").filter(Boolean);
    return segments[segments.length - 1];
  } catch {
    return undefined;
  }
}

/** Collects absolute, same-host links out of Firecrawl markdown or link lists. */
export function collectLinks(
  links: readonly string[] | undefined,
  markdown: string | undefined,
  baseUrl: string,
): string[] {
  const found = new Set<string>();

  for (const link of links ?? []) {
    const canonical = canonicalizeUrl(link, baseUrl);
    if (canonical && sameHost(canonical, baseUrl)) found.add(canonical);
  }

  if (markdown) {
    // Markdown links: [label](href)
    for (const match of markdown.matchAll(/\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g)) {
      const canonical = canonicalizeUrl(match[1] ?? "", baseUrl);
      if (canonical && sameHost(canonical, baseUrl)) found.add(canonical);
    }
  }

  return Array.from(found);
}
