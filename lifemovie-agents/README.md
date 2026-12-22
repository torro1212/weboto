# LifeMovie for AI agents (prototype, phase 1: discovery + read-only info)

Test Worker `lifemovie-agents-lab` on workers.dev (https://lifemovie-agents-lab.shaharbar.workers.dev/). The live site is untouched.

## How an agent finds it (no setup, no hint from the customer)
Layered, so whatever kind of agent arrives finds one of them:
- HTML of every page (invisible to people): `<link rel="alternate" type="text/markdown" href="/llms.txt">`, `rel="api-catalog"`, `rel="service-desc"` (OpenAPI), `rel="mcp-server-card"`, a `<meta name="ai-agents">`, schema.org JSON-LD with live offers, a `<noscript>` block with packages, prices and the agent links (what a fetch-only agent reads, since the page is a JS app), and one visually hidden, aria-hidden line for DOM-reading browser agents.
- `Link:` response header with the same relations (RFC 8288).
- Content negotiation: `Accept: text/markdown` on `/` returns the Markdown home page (as Cloudflare's "Markdown for Agents").
- Well-known: `/llms.txt`, `/.well-known/ai-catalog.json` (AI Catalog), `/.well-known/mcp/server-card.json` (MCP Server Card, SEP-2127), `/.well-known/api-catalog` (RFC 9727), `/openapi.json`, robots.txt pointer.
- WebMCP tools registered in the page (`/agents/webmcp.js`, `document.modelContext.registerTool`) for browser agents that support it.

## What it serves
- MCP Streamable HTTP at `/mcp` (stateless JSON-RPC): get_business_info, list_packages, get_price_quote, recommend_package (all readOnlyHint).
- GET JSON/Markdown API: `/agents/v1/business|packages|quote|recommend` (`format=md`).
- Pages are the live site proxied as is; anything other than GET/HEAD (and POST /mcp) is refused, so nothing can sign in, order or pay.

## Same data as customers
Prices are computed like `lifemovie/worker/pricing.js`: catalog + the studio's overrides from live `config/main` (public `/api/doc`) + launch discount by the clock.
The prototype bundles the needed part of `js/catalog.js` (`catalog-slim.js`, verbatim from commit 4fb6994) and on every refresh checks the live `/js/catalog.js` sha256; if the site's catalog changed it answers 503 instead of a possibly old price. `/agents/v1/selftest` returns the bundled data for comparison.
In production this would live inside the `lifemovie` Worker and import `js/catalog.js` itself, so there is nothing to keep in sync.

## Delete
`DELETE /accounts/{account}/workers/scripts/lifemovie-agents-lab`
