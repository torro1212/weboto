# Sports Travel Competitive Intelligence Platform

Daily competitive pricing intelligence for the Israeli sports-travel market, built for ISSTA Sport.

Every morning the system collects every publicly available sports package and ticket product from
ten Israeli providers, normalizes them into one schema, groups them by the match they are selling,
compares ISSTA against the market, and surfaces the result in a Hebrew RTL dashboard.

---

## Status of this build

| Area | State |
| --- | --- |
| Database schema and migrations | Complete |
| Firecrawl-first collection layer (Map → Crawl → Batch → JSON → interaction ladder) | Complete |
| Playwright fallback (Level 6) | Complete, disabled by default |
| Provider adapter framework | Complete |
| Ten provider adapters | Written, **none validated against a live site** — see below |
| Normalization, validation, conflict detection | Complete |
| Event matching and canonical dictionaries | Complete |
| Product identity, snapshots, change detection, removal grace | Complete |
| Scraper failure protection | Complete |
| Comparison engine + ISSTA benchmarking | Complete |
| Hebrew RTL dashboard (8 screens + drawer + diagnostics) | Complete |
| Scheduling at 10:00 Asia/Jerusalem | Complete (GitHub Actions and Vercel Cron) |
| Unit tests for the collection-independent logic | 62 tests, passing |

### The one thing that still needs a live environment

**No adapter has been run against a real site yet.** The environment this was built in has no
outbound network access to the provider domains or to `api.firecrawl.dev` — every request is
refused by the egress policy — so live discovery could not be exercised here.

Consequently every provider is marked `implemented: false`. The dashboard and the health screen
render those providers as **לא מיושם** rather than as "0 products", and the pipeline's anomaly
detection distinguishes an unvalidated adapter from a genuine failure. **No demo or placeholder
product data exists anywhere in the codebase** — the only seeded rows are the provider list and the
canonical sport/competition/team/venue dictionaries.

Each adapter's URL patterns and discovery seeds are written against each site's public structure and
are the part most likely to need correction on first contact. The workflow for validating one is in
[Bringing a provider online](#bringing-a-provider-online); a provider flips to `implemented: true`
automatically the first time it produces real products in a healthy run.

---

## Deploying to a shareable URL

[**DEPLOY.md**](./DEPLOY.md) is a step-by-step runbook (in Hebrew) that takes you from nothing to a
public URL on Vercel in about half an hour: Supabase project and migrations, secrets, deploy, the
GitHub Actions schedule, and a first verification scrape.

Access model once deployed:

| Area | Who gets in |
| --- | --- |
| Every dashboard screen — overview, events, packages, changes, history, competitors, health | Anyone with the link, no sign-in |
| The run button on `/run` | Holders of `ADMIN_TOKEN` |
| `/admin` diagnostics and raw captures | Holders of `ADMIN_TOKEN` |

There is one admin credential, not a user system. It is entered once per browser and kept in an
httpOnly cookie for 12 hours, storing a hash of the token rather than the token itself. If viewing
should be restricted too, put Vercel's Deployment Protection in front of the whole app.

Scheduled collection runs in GitHub Actions rather than through the web app, so a full ten-provider
run is not bounded by serverless function limits.

## Getting started (local)

### 1. Install

```bash
npm install
cp .env.example .env.local   # then fill in the values
```

### 2. Create the database

Run both migrations against your Supabase project, in order:

```bash
supabase db push
# or paste supabase/migrations/0001_init.sql then 0002_seed_reference_data.sql
# into the Supabase SQL editor
```

`0001` creates the schema. `0002` seeds reference data only: the ten providers, and the canonical
sports, competitions, cities, venues, teams and team aliases the event matcher resolves against.

### 3. Verify an adapter's discovery

```bash
npm run scrape:discover -- issta --max 40
```

This performs discovery only: no scraping, no database writes. If it prints product URLs, the
adapter's patterns are right. If it prints nothing, fix `discoverySeeds` and `productUrlPatterns` in
`src/scrapers/providers/issta/index.ts` before going further.

### 4. Run a small real scrape

```bash
npm run scrape -- issta --max 20
```

Then open `/admin`, pick the provider, and compare the raw capture against the parsed output.

### 5. Run the dashboard

```bash
npm run dev
```

---

## Architecture

```
Firecrawl Map ─┐
Firecrawl Crawl ┼─→ discovered_urls ─→ Batch Scrape ─→ raw_scrapes (never discarded)
listing pages  ─┘                        │
                                         ↓
                              structured JSON extraction
                                         ↓
                        normalize → validate → dedupe by fingerprint
                                         ↓
                            event matching (canonical dictionaries)
                                         ↓
       products ──→ product_snapshots (daily, append-only) ──→ product_changes
                                         ↓
                          comparison engine → product_comparisons
                                         ↓
                              Hebrew RTL dashboard
```

### Directory layout

```
src/
  domain/            pure logic — no I/O, fully unit tested
    normalize/       text, money, dates, tickets, product fields
    events/          canonical team resolution and event matching
    compare/         comparability scoring and ISSTA benchmarking
    types.ts         the shared vocabulary (mirrors the Postgres enums)
    validation.ts    pre-persistence validation and conflict handling
  scrapers/
    firecrawl/       accounted Firecrawl gateway with the failure ladder
    playwright/      Level 6 fallback
    base/            adapter base class, URL canonicalization, document normalizer
    providers/       one directory per site — the only site-specific code
    registry.ts      the single place that knows which providers exist
  pipeline/          orchestration, identity, persistence, snapshots, changes, health
  lib/               env, logging, Supabase access, dashboard queries, formatting
  app/               Next.js App Router — the Hebrew RTL dashboard
  cli/               local runners
supabase/migrations/ schema and reference-data seed
tests/               unit tests for everything that does not need the network
```

---

## Design decisions worth knowing

**Raw data is never discarded.** Every fetch is written to `raw_scrapes` before normalization, and
every product points back at the raw record it came from. A parser bug can be diagnosed — and old
pages re-parsed for new fields — without re-scraping. `EXTRACTION_VERSION` stamps each record so a
corpus can be replayed through a newer parser.

**Price is not part of product identity.** Identity is the provider's own product id, else the
canonical URL, else a deterministic fingerprint over event, dates, default ticket category, hotel
and product type. A price moving from €1,999 to €2,049 updates the product and appends a snapshot;
it never creates a new product, and never produces a phantom "removed" plus a phantom "new".

**A broken scraper is not a competitor emptying their catalogue.** This is the most damaging failure
mode in the system, so it is guarded explicitly. Before removal detection runs, the provider's run is
assessed against a median baseline of its recent healthy runs, an absolute product floor, and its
parse-error ratio. An unhealthy run leaves that provider's products completely untouched, and the
health screen says so. Even in a healthy run, a missing product becomes `POSSIBLY_REMOVED` first and
`REMOVED` only after a second consecutive miss — unless the page itself said sold out before
vanishing.

**Ticket-only products are never price-compared against travel packages.** `compareProducts` rejects
cross-category pairs outright, the dashboard renders them in separate sections, and the
"cheapest provider" statistics are computed within the travel-package category only.

**Comparisons carry a confidence score.** Same event (40), travel dates (15), ticket category (15),
nights (10), product type (10), hotel level (5), meal plan (5). Below 70 the dashboard shows the gap
with an explicit "התאמה נמוכה" warning, because a €350 difference between a 3-night and a 5-night
package is not a price disadvantage.

**Prices are never converted.** A EUR package and an ILS package are reported as not comparable
rather than silently normalized through an exchange rate the source never quoted.

**Nothing is invented.** Missing fields are stored as NULL and rendered as **לא זמין**. When a source
page contradicts itself, both values are kept, the field is flagged `DATA_CONFLICT`, and the
dashboard shows **מידע לא עקבי באתר המקור** instead of a value picked at random. A "from" price is
flagged as such so it is never treated as a final price, and a price basis is only `PER_PERSON` when
the page says so.

**Freshness is never faked.** If today's run failed, the header shows the last *successful*
collection time next to **⚠️ הסריקה של היום נכשלה**.

**Only public information, collected politely.** No CAPTCHA solving, no auth or paywall bypass, no
fake accounts, no evasion of bot protection. Crawls are scoped to relevant paths with delays and
bounded concurrency. A site that cannot be accessed legitimately is marked `UNSUPPORTED` and
reported on the health screen.

---

## Running a collection

There are two ways a run happens, and they are the same pipeline:

**On demand — the `/run` screen.** Press **הרץ סריקה עכשיו** and collection starts immediately. The
run row is created and its id returned straight away, with collection continuing in the background,
so the button never waits on a request that takes minutes. The screen then polls every three seconds
and shows each provider moving from ממתין → פועל → done, with its product count, scraped/discovered
ratio, duration and any anomaly. When the run finishes, the rest of the dashboard refreshes itself.

A manual run **never replaces or cancels the 10:00 run** — it only brings the data forward. Two runs
cannot overlap: starting one while another is in flight returns the running one's progress instead
of doubling the Firecrawl spend. A run whose process died is considered abandoned after an hour so a
crash cannot block manual runs permanently.

Unlocking is a one-time step per browser: enter `ADMIN_TOKEN` once and an httpOnly cookie (holding a
hash of the token, never the token itself) keeps the button live for 12 hours. Reading run status
needs no authorization; only starting one does.

`/admin` keeps a separate, size-capped single-provider runner for diagnosing one site.

## Scheduling

The daily run is due at **10:00 Asia/Jerusalem, year round**, so the morning report is already
waiting when someone opens the dashboard. The `/run` screen shows a live countdown to the next one. Both schedulers only understand UTC,
and Israel shifts between UTC+2 and UTC+3, so both candidate hours are registered and the wrong one
is dropped by a local-hour check:

- **GitHub Actions** (`.github/workflows/daily-scrape.yml`) — the recommended path. Fires at 07:00
  and 08:00 UTC, gates on `TZ=Asia/Jerusalem date +%H`, and runs the pipeline directly via the CLI,
  so a long run is not bounded by any serverless timeout. Needs the `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY` and `FIRECRAWL_API_KEY` repository secrets. `workflow_dispatch` also
  accepts a provider list and a URL cap for ad-hoc runs.
- **Vercel Cron** (`vercel.json`) — an alternative for deployments on a plan with a long enough
  function limit. Same two schedules; `/api/cron/daily` drops firings outside the scheduled local
  hour when it sees the `x-vercel-cron` header.

Invoking the HTTP endpoint directly skips the hour gate but still requires `CRON_SECRET`:

```bash
curl -X POST https://your-app/api/cron/daily -H "Authorization: Bearer $CRON_SECRET"
```

---

## Bringing a provider online

1. `npm run scrape:discover -- <provider> --max 40` — if no URLs appear, fix `discoverySeeds` and
   `productUrlPatterns` in that provider's directory.
2. `npm run scrape -- <provider> --max 20` — a real, small scrape.
3. Open `/admin?provider=<provider>` and read the raw capture beside the parsed output. Fields the
   generic extractor misses are corrected in that provider's `refineProduct` hook, never in shared
   code.
4. Set a realistic `expectedMinProducts` — it is the floor anomaly detection uses.
5. Once a run comes back healthy with real products, the provider flips to `implemented: true`
   automatically and starts appearing in the dashboard as a live source.

Adding an eleventh site means adding one directory under `src/scrapers/providers/` and one line in
`src/scrapers/registry.ts`. Nothing else in the system changes.

---

## Dashboard

| Route | Screen |
| --- | --- |
| `/` | סקירה כללית — KPI cards and the "דורש תשומת לב" feed |
| `/events` | משחקים ואירועים — packages grouped by match, with the ISSTA benchmark line |
| `/products` | כל החבילות — the full table, every field available as an optional column |
| `/changes` | שינויים היום — drops, rises, new, removed, structural changes |
| `/history` | היסטוריית מחירים — 7/30/90/all, all providers on one axis |
| `/competitors` | מתחרים — per-provider activity and market position |
| `/health` | בריאות הסריקה — per-provider collection health and anomalies |
| `/run` | הרצת סריקה — run on demand, live progress, countdown to the 10:00 run |
| `/settings` | הגדרות — configuration state, schedule, tracked providers |
| `/admin` | Diagnostics — per-provider run, discovered URLs, failures, raw vs parsed |

The whole dashboard is `<html lang="he" dir="rtl">`, dates are `DD/MM/YYYY`, and price movement is
signalled by arrow, word and number as well as colour, so meaning never rests on colour alone.

---

## Commands

```bash
npm run dev                              # dashboard, http://localhost:3000
npm run build                            # production build
npm run typecheck                        # tsc --noEmit
npm test                                 # unit tests
npm run scrape                           # full pipeline, all providers
npm run scrape -- issta --max 20         # one provider, capped
npm run scrape:discover -- goalzo        # discovery dry run, no writes
```

---

## Security

`SUPABASE_SERVICE_ROLE_KEY`, `FIRECRAWL_API_KEY`, `CRON_SECRET` and `ADMIN_TOKEN` are server-side
only; `src/lib/env.ts` imports `server-only`, so a client-side import fails the build. Every table
has RLS enabled with no permissive policies, so a leaked anon key reads nothing. `/api/cron/daily`
compares its secret in constant time and refuses to run when `CRON_SECRET` is unset rather than
defaulting to open. `/api/admin/run` requires `ADMIN_TOKEN`, is scoped to one provider and caps
discovery size. The settings screen shows only whether a variable is set, never its value.
