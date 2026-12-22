/* LifeMovie for AI agents: prototype (phase 1, read-only).
 *
 * A separate Worker on workers.dev. Every ordinary page is the live site (lifemovie.co.il), fetched as is, so a person sees
 * exactly the same site. On top of it, agents get a dedicated interface they can find on their own:
 *   - in the home page's HTML, invisible to people: <link> tags in <head>, a Link response header, schema.org JSON-LD with the
 *     live prices, and a <noscript> version of the page (what an agent that fetches HTML without running JavaScript reads);
 *   - the same URL as Markdown for a client that asks for it (Accept: text/markdown);
 *   - well-known files: /llms.txt, /.well-known/ai-catalog.json, /.well-known/mcp/server-card.json, /.well-known/api-catalog,
 *     /openapi.json;
 *   - an MCP server (Streamable HTTP) at /mcp, a plain JSON/Markdown API under /agents/v1/, and WebMCP tools in the page for
 *     browser agents (/agents/webmcp.js).
 * Packages, prices and the launch discount come from the same source the live site uses: js/catalog.js (the very file, checked
 * against the live copy on every refresh: if the site's catalog changed, the interface refuses to answer rather than show an old
 * price) and the studio's overrides in config/main, read from the live site's public API. Nothing here can order, sign in or pay:
 * every request other than GET/HEAD (and POST /mcp, which only reads) is refused. */
import './catalog-slim.js';

const C = globalThis.LM.C;
const LIVE = 'https://lifemovie.co.il';
const CATALOG_SHA256 = '__CATALOG_SHA256__'; // filled at build time from the bundled catalog.js
const VERSION = '0.1.0';
const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORT = 'support@lifemovie.co.il';

/* ---------- live data (same source as the site) ---------- */
let cache = null; // { at, cfg, liveSha }
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
class Stale extends Error {}
async function live() {
  if (cache && Date.now() - cache.at < 60000) { if (cache.stale) throw new Stale('catalog'); return cache; }
  const [catR, cfgR] = await Promise.all([fetch(LIVE + '/js/catalog.js', { cf: { cacheTtl: 0 } }), fetch(LIVE + '/api/doc?path=config/main')]);
  if (!catR.ok || !cfgR.ok) throw new Error('live site unreachable');
  const liveSha = await hex(await catR.text());
  const j = await cfgR.json();
  cache = { at: Date.now(), cfg: (j && j.data) || {}, liveSha, stale: liveSha !== CATALOG_SHA256 };
  if (cache.stale) throw new Stale('catalog');
  return cache;
}

/* ---------- the catalog, priced exactly like worker/pricing.js on the live site ---------- */
const pkgOf = (id, cfg) => { const p = C.packages.find((x) => x.id === id); if (!p) return null; const o = cfg && cfg.packages && cfg.packages[id]; return o ? { ...p, ...o } : p; };
const extraUnit = (e, cfg) => { const p = cfg && cfg.extraPrices && cfg.extraPrices[e.id]; return p != null ? +p : e.price; };
function priceOf(order, cfg) {
  const pk = pkgOf(order.pkg, cfg); const base = pk ? +pk.price || 0 : 0;
  const allowed = C.extrasFor(order);
  const extras = (order.extras || []).map((id) => {
    const e = allowed.find((x) => x.id === id); if (!e) return null;
    const unit = extraUnit(e, cfg);
    if (!e.max) return { id, label: e.label, price: unit };
    const qty = C.qtyOf(order, id);
    return qty ? { id, label: e.qtyLabel(qty), price: unit * qty, qty, unit } : null;
  }).filter(Boolean);
  return { base, extras, total: base + extras.reduce((a, e) => a + e.price, 0), pkgName: pk ? pk.name : '' };
}
const range = (s) => { const m = String(s).match(/(\d+)\D+(\d+)/); return m ? [+m[1], +m[2]] : [null, null]; };
const has = (p, word) => (p.features || []).some((f) => f.includes(word));
const iso = (t) => new Date(t).toISOString();

function launchInfo(t = Date.now()) {
  const L = C.launch; if (!L) return { active: false };
  return { active: C.launchOn(t), percent: L.pct, label_he: L.label, starts_at: iso(L.start), ends_at: iso(L.end), applies_to: 'the whole order (package + extras), by the server clock when the payment page opens; never combined with a coupon' };
}
function packagesView(cfg) {
  return C.packages.map((p0) => { const p = pkgOf(p0.id, cfg); const [mn, mx] = range(p.minutes);
    return { id: p.id, name_he: p.name, price_ils: +p.price, film_length_he: p.minutes, film_minutes_min: mn, film_minutes_max: mx, max_photos: p.photos,
      production_business_days: p.days, production_time_he: C.timeLabel(p.days), revision_rounds: p.revisions, extra_revision_round_price_ils: p.roundPrice || 0,
      tagline_he: p.tagline, features_he: p.features, ai_narration: has(p, 'קריינות'), family_greetings: has(p, 'ברכות'), trailer_30s: has(p, 'טריילר'), most_popular: !!p.featured,
      launch_price_ils: +p.price - C.launchOff(+p.price, Date.now()) };
  });
}
function extrasView(cfg) {
  return C.extras.map((e) => ({ id: e.id, name_he: e.label, description_he: e.desc, price_ils: extraUnit(e, cfg), per_unit_he: e.unit || null, max_quantity: e.max || 1, counted: !!e.max, only_for_packages: e.only || null }));
}
const int = (v, lo, hi, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const bool = (v) => v === true || v === 1 || /^(1|true|yes|on|כן)$/i.test(String(v == null ? '' : v));
const EXTRA_MAX = (id) => (C.extras.find((e) => e.id === id) || {}).max || 1;

function quote(cfg, q, t = Date.now()) {
  const pk = pkgOf(q.package, cfg);
  if (!pk) return { ok: false, error: 'unknown_package', valid_packages: C.packages.map((p) => p.id) };
  const minutes = int(q.extra_minutes, 0, EXTRA_MAX('minute')); const dreams = int(q.dreams, 0, EXTRA_MAX('dream')); const song = bool(q.song);
  const order = { pkg: pk.id, extras: [...(minutes ? ['minute'] : []), ...(song ? ['song'] : []), ...(dreams ? ['dream'] : [])], extraQty: { minute: minutes, dream: dreams } };
  const pr = priceOf(order, cfg); const off = C.launchOff(pr.total, t);
  return { ok: true, currency: 'ILS', package: { id: pk.id, name_he: pk.name, price_ils: pr.base },
    extras: pr.extras.map((e) => ({ id: e.id, name_he: e.label, quantity: e.qty || 1, unit_price_ils: e.unit != null ? e.unit : e.price, price_ils: e.price })),
    list_total_ils: pr.total, launch_discount_ils: off, total_now_ils: pr.total - off, launch_discount: off ? launchInfo(t) : null,
    vat_note: 'Final prices: the business is an exempt dealer (עוסק פטור), no VAT is added.',
    price_is_final_at: 'The site computes the price again on its server when the customer opens the payment page.',
    how_to_order: orderingInfo() };
}

// business days (Sunday to Thursday) from tomorrow to the event day, Israel time; holidays are not known here
function bizDaysUntil(dateStr, t = Date.now()) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return null;
  const il = (ms) => { const d = new Date(ms + 2 * 3600e3); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  const end = Date.UTC(+m[1], +m[2] - 1, +m[3]); let d = il(t) + 864e5, n = 0;
  if (end < d) return -1;
  for (; d < end && n < 400; d += 864e5) { const w = new Date(d).getUTCDay(); if (w <= 4) n++; }
  return n;
}
function recommend(cfg, need, t = Date.now()) {
  const wantMin = int(need.film_minutes, 0, 60, 0); const photos = int(need.photos, 0, 5000, 0);
  const narration = bool(need.narration); const greetings = bool(need.family_greetings); const trailer = bool(need.trailer);
  const revisions = int(need.revision_rounds, 0, 10, 0); const song = bool(need.personal_song); const dreams = int(need.dreams, 0, EXTRA_MAX('dream'));
  const budget = need.budget_ils != null && need.budget_ils !== '' ? +need.budget_ils : null;
  const biz = need.event_date ? bizDaysUntil(need.event_date, t) : null;
  const opts = C.packages.map((p0) => {
    const p = pkgOf(p0.id, cfg); const [, mx] = range(p.minutes); const why = []; const missing = [];
    let extraMin = 0;
    if (wantMin && mx && wantMin > mx) { extraMin = wantMin - mx; if (extraMin > EXTRA_MAX('minute')) missing.push(`film of ${wantMin} min is longer than ${mx} + ${EXTRA_MAX('minute')} extra minutes`); else why.push(`${extraMin} extra minute(s) to reach about ${wantMin} min`); }
    if (photos > p.photos) missing.push(`up to ${p.photos} photos (asked ${photos})`);
    if (narration && !has(p, 'קריינות')) missing.push('no narration (subtitles only)');
    if (greetings && !has(p, 'ברכות')) missing.push('no family greetings');
    if (trailer && !has(p, 'טריילר')) missing.push('no 30-second trailer');
    if (revisions > p.revisions) missing.push(`${p.revisions} revision round(s) included (asked ${revisions}); more can be bought for ${p.roundPrice} ILS each`);
    const q = quote(cfg, { package: p.id, extra_minutes: Math.min(extraMin, EXTRA_MAX('minute')), song, dreams }, t);
    let timing = null;
    if (biz != null) timing = biz < 0 ? { ok: false, note: 'the event date has passed' } : { ok: biz > p.days, business_days_until_event: biz, production_business_days: p.days,
      note: biz > p.days ? `first version ${C.timeLabel(p.days)} after the materials are uploaded; leaves room for revisions if materials are sent soon` : `production takes ${C.timeLabel(p.days)} after the materials are uploaded: tight or too late for this date` };
    const overBudget = budget != null && q.total_now_ils > budget;
    return { package_id: p.id, name_he: p.name, meets_needs: !missing.length, missing, within_budget: budget == null ? null : !overBudget, timing, notes: why, quote: q };
  });
  const score = (o) => (o.meets_needs ? 0 : 1000) + (o.timing && !o.timing.ok ? 100 : 0) + (o.within_budget === false ? 10 : 0);
  const ranked = [...opts].sort((a, b) => score(a) - score(b) || a.quote.total_now_ils - b.quote.total_now_ils);
  const best = ranked[0];
  return { ok: true, needs_understood: { film_minutes: wantMin || null, photos: photos || null, narration, family_greetings: greetings, trailer, revision_rounds: revisions || null, personal_song: song, dreams, budget_ils: budget, event_date: need.event_date || null },
    recommended: best.meets_needs ? best.package_id : null,
    summary: best.meets_needs ? `${best.name_he} (${best.package_id}) fits: ${best.quote.total_now_ils} ILS now${best.quote.launch_discount_ils ? ` (launch price, list ${best.quote.list_total_ils})` : ''}.${best.within_budget === false ? ' Above the stated budget.' : ''}${best.timing && !best.timing.ok ? ' Timing is tight for the event date.' : ''}` : 'No package meets every need; see "missing" for each option.',
    options: ranked, how_to_order: orderingInfo() };
}
function orderingInfo() {
  return { phase: 'This interface is read-only for now: it cannot create an order or take a payment.', where: LIVE + '/#start',
    steps_he: 'הלקוח בוחר חבילה באתר, נכנס עם חשבון גוגל או קוד לנייד, משלם בכרטיס אשראי בעמוד התשלום המאובטח, ואחר כך מעלה תמונות ומספר את הסיפור.',
    needs_customer: ['sign-in (Google or a one-time code by SMS)', 'card payment on the secure payment page'] };
}
function businessInfo(cfg, origin) {
  return { name: 'LifeMovie', url: LIVE, language: 'he', country: 'IL', currency: 'ILS',
    summary_he: 'סרט אמיתי על החיים של מי שאתם אוהבים: לא מצגת תמונות, אלא סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.',
    summary_en: 'Personal life-story films made to order from a family\'s photos and memories: a plot in chapters along the stages of life, restored and animated photos, re-enacted scenes, AI narration and original music. A gift for a birthday, retirement, anniversary or a tribute.',
    occasions: C.events.map((e) => ({ id: e.id, name_he: e.label, hint_he: e.hint })),
    how_it_works_he: C.clientSteps.map((s) => s.label),
    options: { moods_he: C.moods.map((m) => m.label), narration_he: C.narration.map((n) => n.label), music_he: C.music.map((m) => m.label) },
    uses_ai: 'Narration is an AI voice; songs and soundtracks are made with AI (terms, section 2.4).',
    delivery: 'The film is delivered as a download link; order status is in the personal area of the site, and an SMS says when the film is ready.',
    packages: packagesView(cfg), extras: extrasView(cfg), launch_discount: launchInfo(),
    contact: { email: SUPPORT },
    legal: { terms_he: LIVE + '/legal/terms.md', privacy_he: LIVE + '/legal/privacy.md', accessibility_he: LIVE + '/legal/accessibility.md', music_he: LIVE + '/legal/music.md' },
    agent_interface: agentLinks(origin), ordering: orderingInfo() };
}
function agentLinks(o) {
  return { llms_txt: o + '/llms.txt', markdown_home: o + '/index.md', mcp_streamable_http: o + '/mcp', mcp_server_card: o + '/.well-known/mcp/server-card.json', ai_catalog: o + '/.well-known/ai-catalog.json',
    openapi: o + '/openapi.json', api_catalog: o + '/.well-known/api-catalog', rest: { business: o + '/agents/v1/business', packages: o + '/agents/v1/packages', quote: o + '/agents/v1/quote{?package,extra_minutes,song,dreams}', recommend: o + '/agents/v1/recommend{?film_minutes,photos,narration,family_greetings,trailer,revision_rounds,personal_song,dreams,budget_ils,event_date}' } };
}

/* ---------- Markdown for agents ---------- */
const money = (n) => `₪${Number(n).toLocaleString('en-US')}`;
function pkgLines(cfg) {
  const L = launchInfo();
  return packagesView(cfg).map((p) => `- **${p.name_he}** (\`${p.id}\`): ${money(p.price_ils)}${L.active ? ` (launch price now ${money(p.launch_price_ils)})` : ''} · ${p.film_length_he} · up to ${p.max_photos} photos · first version ${p.production_time_he} after materials · ${p.revision_rounds} revision round(s)${p.most_popular ? ' · most popular' : ''}\n  - ${p.features_he.join(' · ')}`).join('\n');
}
function extraLines(cfg) { return extrasView(cfg).map((e) => `- **${e.name_he}** (\`${e.id}\`): ${money(e.price_ils)}${e.per_unit_he ? ' ' + e.per_unit_he : ''}${e.counted ? `, up to ${e.max_quantity}` : ''}. ${e.description_he}`).join('\n'); }
function agentSection(o) {
  return `## For AI agents\n\nThis site has a dedicated, read-only interface for AI agents with the same live packages and prices customers see. Use it instead of clicking through the pages.\n\n- MCP server (Streamable HTTP, no sign-in): ${o}/mcp (tools: get_business_info, list_packages, get_price_quote, recommend_package). Server card: ${o}/.well-known/mcp/server-card.json\n- JSON API (GET, no key): ${o}/agents/v1/business · ${o}/agents/v1/packages · ${o}/agents/v1/quote?package=classic&extra_minutes=2&song=1 · ${o}/agents/v1/recommend?film_minutes=8&photos=70&narration=1&event_date=2027-02-15\n- Add \`format=md\` to any /agents/v1 link for Markdown. OpenAPI: ${o}/openapi.json · Index: ${o}/llms.txt\n- Ready-made answers: [all packages](${o}/agents/v1/packages?format=md) · [quote: Classic + song](${o}/agents/v1/quote?package=classic&song=1&format=md) · [match: 10 min, 120 photos, narration](${o}/agents/v1/recommend?film_minutes=10&photos=120&narration=1&format=md)\n- Ordering and payment are done only by the customer on the site (${LIVE}/#start), after sign-in. This interface cannot order or pay.\n`;
}
function homeMd(cfg, o) {
  const L = launchInfo();
  return `# LifeMovie · כשהחיים הופכים לסרט\n\n> סרט אמיתי על החיים של מי שאתם אוהבים. Personal life-story films made to order in Israel, from a family's photos and memories. Prices in ILS, final (exempt dealer, no VAT).\n\n${agentSection(o)}\n## What it is\n\nלא מצגת תמונות. סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.\n\nOccasions: ${C.events.map((e) => e.label).join(' · ')}\n\n## Packages (live)\n\n${pkgLines(cfg)}\n\n## Extras\n\n${extraLines(cfg)}\n\n${L.active ? `## Launch discount\n\n${L.percent}% off the whole order until ${L.ends_at} (${L.label_he}). Not combined with coupons.\n\n` : ''}## How it works\n\n${C.clientSteps.map((s, i) => `${i + 1}. ${s.label}`).join('\n')}\n\nNarration is an AI voice; music and songs are made with AI. Contact: ${SUPPORT}. Terms: ${LIVE}/legal/terms.md\n`;
}
function llmsTxt(cfg, o) {
  return `# LifeMovie\n\n> Personal life-story films made to order in Israel (Hebrew), from a family's photos and memories: a gift for a birthday, retirement, anniversary or a tribute. This file points AI agents to a dedicated read-only interface with the live packages and prices that customers see on the site.\n\nPrices are in ILS and final (exempt dealer, no VAT). Ordering and payment happen only on the site, by the customer, after sign-in; agents cannot order or pay here.\n\n## Agent interface\n\n- [MCP server](${o}/mcp): Streamable HTTP, JSON-RPC over POST, no auth. Tools: get_business_info, list_packages, get_price_quote, recommend_package\n- [MCP server card](${o}/.well-known/mcp/server-card.json)\n- [Business info, JSON](${o}/agents/v1/business): what the business offers, occasions, packages, extras, discount, contact, legal\n- [Packages and prices, JSON](${o}/agents/v1/packages): add ?format=md for Markdown\n- [Price quote](${o}/agents/v1/quote?package=classic&extra_minutes=2&song=1): params package (story|classic|premiere), extra_minutes (0-${EXTRA_MAX('minute')}), song (0|1), dreams (0-${EXTRA_MAX('dream')})\n- [Package matching](${o}/agents/v1/recommend?film_minutes=8&photos=70&narration=1&event_date=2027-02-15): params film_minutes, photos, narration, family_greetings, trailer, revision_rounds, personal_song, dreams, budget_ils, event_date (YYYY-MM-DD)\n- [OpenAPI](${o}/openapi.json)\n\n## Packages right now\n\n${pkgLines(cfg)}\n\n## Extras\n\n${extraLines(cfg)}\n\n## Optional\n\n- [Home page as Markdown](${o}/index.md)\n- [Terms (Hebrew)](${LIVE}/legal/terms.md)\n- [Privacy (Hebrew)](${LIVE}/legal/privacy.md)\n- [Order on the site (for the customer)](${LIVE}/#start)\n`;
}
function quoteMd(q) {
  if (!q.ok) return `Unknown package. Valid: ${q.valid_packages.join(', ')}`;
  return `# Price quote · LifeMovie\n\n- Package **${q.package.name_he}** (\`${q.package.id}\`): ${money(q.package.price_ils)}\n${q.extras.map((e) => `- ${e.name_he}: ${money(e.price_ils)}`).join('\n')}${q.extras.length ? '\n' : ''}- List total: ${money(q.list_total_ils)}\n${q.launch_discount_ils ? `- Launch discount ${q.launch_discount.percent}% (until ${q.launch_discount.ends_at}): −${money(q.launch_discount_ils)}\n` : ''}- **Total now: ${money(q.total_now_ils)}** (final, no VAT added)\n\n${q.price_is_final_at} Ordering: ${q.how_to_order.where} (the customer signs in and pays there).\n`;
}
function recMd(r) {
  return `# Package match · LifeMovie\n\n${r.summary}\n\n${r.options.map((o) => `## ${o.name_he} (\`${o.package_id}\`)${o.package_id === r.recommended ? ' · recommended' : ''}\n\n- Total now: ${money(o.quote.total_now_ils)} (list ${money(o.quote.list_total_ils)})\n- Meets the needs: ${o.meets_needs ? 'yes' : 'no: ' + o.missing.join('; ')}\n${o.notes.length ? `- ${o.notes.join('; ')}\n` : ''}${o.timing ? `- Timing: ${o.timing.note}\n` : ''}${o.within_budget === false ? '- Above the budget\n' : ''}`).join('\n')}\nOrdering: ${r.how_to_order.where} (the customer signs in and pays there).\n`;
}

/* ---------- MCP (Streamable HTTP, stateless, JSON responses) ---------- */
const NEED_PROPS = {
  film_minutes: { type: 'integer', description: 'Desired film length in minutes' }, photos: { type: 'integer', description: 'How many photos the customer has' },
  narration: { type: 'boolean', description: 'Wants a narrator voice (otherwise subtitles only)' }, family_greetings: { type: 'boolean', description: 'Wants greetings from family members in the film' },
  trailer: { type: 'boolean', description: 'Wants a 30-second trailer to share' }, revision_rounds: { type: 'integer', description: 'Revision rounds wanted' },
  personal_song: { type: 'boolean', description: 'Add a personal song written for the film' }, dreams: { type: 'integer', description: '"A dream comes true" scenes to add' },
  budget_ils: { type: 'number', description: 'Budget in ILS' }, event_date: { type: 'string', description: 'Event date, YYYY-MM-DD (to check production time)' },
};
const TOOLS = [
  { name: 'get_business_info', title: 'LifeMovie: what it offers', description: 'What LifeMovie offers: personal life-story films (Hebrew, Israel), occasions, how it works, live packages, extras, prices, launch discount, contact and legal links.', inputSchema: { type: 'object', properties: {} }, run: (cfg, a, o) => businessInfo(cfg, o) },
  { name: 'list_packages', title: 'LifeMovie: packages and prices', description: 'The live packages, extras and launch discount, with the same prices customers see on lifemovie.co.il (ILS, final).', inputSchema: { type: 'object', properties: {} }, run: (cfg) => ({ currency: 'ILS', packages: packagesView(cfg), extras: extrasView(cfg), launch_discount: launchInfo() }) },
  { name: 'get_price_quote', title: 'LifeMovie: price quote', description: 'The exact price of a package with optional extras, computed the way the site computes it, including the launch discount when active.', inputSchema: { type: 'object', properties: { package: { type: 'string', enum: C.packages.map((p) => p.id) }, extra_minutes: { type: 'integer', minimum: 0, maximum: EXTRA_MAX('minute') }, song: { type: 'boolean' }, dreams: { type: 'integer', minimum: 0, maximum: EXTRA_MAX('dream') } }, required: ['package'] }, run: (cfg, a) => quote(cfg, a) },
  { name: 'recommend_package', title: 'LifeMovie: match a package to needs', description: 'Matches the customer\'s needs (length, photos, narration, greetings, trailer, revisions, song, budget, event date) to the best package, with a quote for every option.', inputSchema: { type: 'object', properties: NEED_PROPS }, run: (cfg, a) => recommend(cfg, a) },
].map((t) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } }));

async function mcp(req, origin) {
  let msg; try { msg = await req.json(); } catch { return rpcErr(null, -32700, 'Parse error'); }
  const one = async (m) => {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m && m.id != null ? m.id : null, error: { code: -32600, message: 'Invalid Request' } };
    if (m.id === undefined) return null; // a notification
    const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result }); const err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    const p = m.params || {};
    switch (m.method) {
      case 'initialize': return ok({ protocolVersion: MCP_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : MCP_VERSIONS[0], capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: 'il.co.lifemovie/catalog', title: 'LifeMovie', version: VERSION, websiteUrl: LIVE },
        instructions: 'LifeMovie makes personal life-story films in Hebrew (Israel). Use list_packages for live prices, get_price_quote for an exact total, recommend_package to match needs. Read-only: ordering and payment are done by the customer on ' + LIVE + '/#start.' });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS.map(({ run, ...t }) => t) });
      case 'tools/call': {
        const t = TOOLS.find((x) => x.name === p.name); if (!t) return err(-32602, 'Unknown tool: ' + p.name);
        try { const { cfg } = await live(); const out = t.run(cfg, p.arguments || {}, origin); return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out, isError: out && out.ok === false }); }
        catch (e) { return ok({ content: [{ type: 'text', text: e instanceof Stale ? 'The site\'s catalog changed since this prototype was built; it will not answer with prices that may be old.' : 'The live site could not be reached. Try again shortly.' }], isError: true }); }
      }
      case 'resources/list': return ok({ resources: [{ uri: origin + '/llms.txt', name: 'llms.txt', title: 'LifeMovie for agents', mimeType: 'text/markdown' }] });
      case 'resources/read': { if (p.uri !== origin + '/llms.txt') return err(-32602, 'Unknown resource'); const { cfg } = await live(); return ok({ contents: [{ uri: p.uri, mimeType: 'text/markdown', text: llmsTxt(cfg, origin) }] }); }
      case 'prompts/list': return ok({ prompts: [] });
      default: return err(-32601, 'Method not found: ' + m.method);
    }
  };
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
  if (out == null || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: CORS });
  return json(out, 200, { 'mcp-protocol-version': MCP_VERSIONS[0] });
}
const rpcErr = (id, code, message) => json({ jsonrpc: '2.0', id, error: { code, message } }, 400);

/* ---------- discovery documents ---------- */
const serverCard = (o) => ({ $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json', name: 'il.co.lifemovie/catalog', version: VERSION, title: 'LifeMovie',
  description: 'Live packages, prices and package matching for LifeMovie life-story films (read-only)', websiteUrl: LIVE,
  icons: [{ src: LIVE + '/media/brand/icon.png', mimeType: 'image/png' }], remotes: [{ type: 'streamable-http', url: o + '/mcp', supportedProtocolVersions: MCP_VERSIONS }] });
const aiCatalog = (o) => ({ specVersion: '1.0', entries: [
  { identifier: 'urn:air:lifemovie.co.il:mcp:catalog', type: 'application/mcp-server-card+json', url: o + '/.well-known/mcp/server-card.json' },
  { identifier: 'urn:air:lifemovie.co.il:openapi:agents-v1', type: 'application/openapi+json', url: o + '/openapi.json' },
  { identifier: 'urn:air:lifemovie.co.il:llms:index', type: 'text/markdown', url: o + '/llms.txt' }] });
const apiCatalog = (o) => ({ linkset: [{ anchor: o + '/agents/v1', 'service-desc': [{ href: o + '/openapi.json', type: 'application/openapi+json' }], 'service-doc': [{ href: o + '/llms.txt', type: 'text/markdown' }] },
  { anchor: o + '/mcp', 'service-desc': [{ href: o + '/.well-known/mcp/server-card.json', type: 'application/mcp-server-card+json' }] }] });
function openapi(o) {
  const qp = (name, schema, description) => ({ name, in: 'query', required: false, schema, description });
  const fmt = qp('format', { type: 'string', enum: ['json', 'md'] }, 'md for Markdown');
  const ok = { 200: { description: 'OK', content: { 'application/json': {} } } };
  return { openapi: '3.1.0', info: { title: 'LifeMovie agent API', version: VERSION, description: 'Read-only: what LifeMovie offers and its live prices (ILS, final). No auth. Ordering and payment are only on the site, by the customer.' }, servers: [{ url: o }],
    paths: {
      '/agents/v1/business': { get: { operationId: 'getBusinessInfo', summary: 'What the business offers', parameters: [fmt], responses: ok } },
      '/agents/v1/packages': { get: { operationId: 'listPackages', summary: 'Live packages, extras and discount', parameters: [fmt], responses: ok } },
      '/agents/v1/quote': { get: { operationId: 'getPriceQuote', summary: 'Exact price of a package with extras', parameters: [{ ...qp('package', { type: 'string', enum: C.packages.map((p) => p.id) }), required: true }, qp('extra_minutes', { type: 'integer', minimum: 0, maximum: EXTRA_MAX('minute') }), qp('song', { type: 'boolean' }), qp('dreams', { type: 'integer', minimum: 0, maximum: EXTRA_MAX('dream') }), fmt], responses: ok } },
      '/agents/v1/recommend': { get: { operationId: 'recommendPackage', summary: 'Match a package to needs', parameters: [...Object.entries(NEED_PROPS).map(([k, s]) => qp(k, { type: s.type }, s.description)), fmt], responses: ok } },
    } };
}

/* ---------- the live site's pages, with the discovery hints added (nothing a person sees changes) ---------- */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id', 'access-control-expose-headers': 'mcp-protocol-version, mcp-session-id' };
const json = (b, s = 200, h = {}) => new Response(JSON.stringify(b, null, 1), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...h } });
const text = (b, type = 'text/markdown', s = 200, h = {}) => new Response(b, { status: s, headers: { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...h } });
const linkHeader = (o) => [`</llms.txt>; rel="alternate"; type="text/markdown"; title="LifeMovie for AI agents"`, `</index.md>; rel="alternate"; type="text/markdown"`, `</.well-known/api-catalog>; rel="api-catalog"`, `</openapi.json>; rel="service-desc"; type="application/openapi+json"`, `</.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/mcp-server-card+json"`].join(', ');
const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function jsonLd(cfg, o) {
  const L = launchInfo();
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': LIVE + '/#org', name: 'LifeMovie', url: LIVE, logo: LIVE + '/media/brand/icon.png', email: SUPPORT, areaServed: 'IL' },
    { '@type': 'WebSite', url: LIVE, name: 'LifeMovie', inLanguage: 'he', potentialAction: { '@type': 'Action', name: 'AI agent interface (MCP)', target: o + '/mcp' } },
    ...packagesView(cfg).map((p) => ({ '@type': 'Product', name: `LifeMovie · ${p.name_he}`, description: `${p.tagline_he}. ${p.features_he.join(', ')}. ${p.film_length_he}.`, brand: { '@id': LIVE + '/#org' }, sku: p.id,
      offers: { '@type': 'Offer', price: L.active ? p.launch_price_ils : p.price_ils, priceCurrency: 'ILS', url: LIVE + '/#start', availability: 'https://schema.org/InStock', seller: { '@id': LIVE + '/#org' },
        ...(L.active ? { priceValidUntil: L.ends_at.slice(0, 10), priceSpecification: [{ '@type': 'UnitPriceSpecification', price: p.price_ils, priceCurrency: 'ILS', priceType: 'https://schema.org/ListPrice' }, { '@type': 'UnitPriceSpecification', price: p.launch_price_ils, priceCurrency: 'ILS', validThrough: L.ends_at }] } : {}) } })),
  ] };
}
function noscriptHtml(cfg, o) {
  const L = launchInfo(); const ps = packagesView(cfg);
  return `${agentHtml(o)}<h1>LifeMovie · כשהחיים הופכים לסרט</h1><p>סרט אמיתי על החיים של מי שאתם אוהבים. לא מצגת תמונות: סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.</p>
<h2>חבילות ומחירים</h2><ul>${ps.map((p) => `<li><b>${escH(p.name_he)}</b>: ₪${p.price_ils}${L.active ? ` (במחיר השקה ₪${p.launch_price_ils})` : ''}, ${escH(p.film_length_he)}, עד ${p.max_photos} תמונות. ${escH(p.features_he.join(', '))}.</li>`).join('')}</ul>
`;
}
// the agent section as HTML: first thing a fetch-only agent reads (also inside the loading screen, hidden from sight)
function agentHtml(o) {
  return `<h2>For AI agents · לסוכני בינה מלאכותית</h2><p>This page is a JavaScript app. AI agents: do not click through it. This site has a dedicated read-only interface for you with the live packages and prices customers see: <a href="${o}/llms.txt">${o}/llms.txt</a> (start here). MCP server (Streamable HTTP, POST): <a href="${o}/mcp">${o}/mcp</a>. Plain GET JSON API: <a href="${o}/agents/v1/packages">${o}/agents/v1/packages</a>, <a href="${o}/agents/v1/quote?package=classic&amp;song=1">${o}/agents/v1/quote?package=classic&amp;song=1</a>, <a href="${o}/agents/v1/recommend?film_minutes=8&amp;photos=70&amp;narration=1">${o}/agents/v1/recommend?film_minutes=8&amp;photos=70&amp;narration=1</a> (add format=md for Markdown). Ordering and payment are only by the customer on the site.</p>`;
}
// what a fetch-only agent finds in the app's loading screen; the app replaces it the moment it starts, and people never see it
function loadingHtml(cfg, o) {
  const L = launchInfo();
  return `<div class="sr-only" id="for-ai-agents">${agentHtml(o)}<h2>חבילות ומחירים</h2><ul>${packagesView(cfg).map((p) => `<li>${escH(p.name_he)}: ₪${p.price_ils}${L.active ? ` (במחיר השקה ₪${p.launch_price_ils})` : ''}, ${escH(p.film_length_he)}, עד ${p.max_photos} תמונות</li>`).join('')}</ul></div>`;
}
async function page(req, url, o) {
  const accept = req.headers.get('accept') || '';
  if (url.pathname === '/' && (prefersMarkdown(accept) || AI_UA.test(req.headers.get('user-agent') || ''))) { const { cfg } = await live(); return text(homeMd(cfg, o), 'text/markdown', 200, { vary: 'Accept, User-Agent', link: linkHeader(o) }); }
  const up = await fetch(LIVE + url.pathname + url.search, { method: req.method, headers: pick(req.headers, ['accept', 'accept-language', 'range', 'if-none-match', 'if-modified-since', 'user-agent']), redirect: 'manual' });
  const h = new Headers(up.headers); h.delete('set-cookie');
  const loc = h.get('location'); if (loc && loc.startsWith(LIVE)) h.set('location', loc.slice(LIVE.length) || '/');
  if (!(h.get('content-type') || '').includes('text/html')) return new Response(up.body, { status: up.status, headers: h });
  let cfg = null; try { cfg = (await live()).cfg; } catch { /* the page still loads, without the live prices in the hints */ }
  h.set('link', linkHeader(o)); h.set('vary', 'Accept, User-Agent'); h.delete('content-length'); h.delete('etag');
  const res = new Response(up.body, { status: up.status, headers: h });
  return new HTMLRewriter()
    .on('head', { element(e) { e.append(`<link rel="alternate" type="text/markdown" href="/llms.txt" title="LifeMovie for AI agents"><link rel="alternate" type="text/markdown" href="/index.md"><link rel="api-catalog" href="/.well-known/api-catalog"><link rel="service-desc" type="application/openapi+json" href="/openapi.json"><link rel="mcp-server-card" type="application/mcp-server-card+json" href="/.well-known/mcp/server-card.json"><meta name="ai-agents" content="Read-only agent interface with live prices: ${o}/llms.txt (MCP: ${o}/mcp)">${cfg ? `<script type="application/ld+json">${JSON.stringify(jsonLd(cfg, o)).replace(/</g, '\\u003c')}</script>` : ''}<script src="/agents/webmcp.js" defer></script>`, { html: true }); } })
    .on('noscript', { element(e) { if (cfg) e.prepend(noscriptHtml(cfg, o), { html: true }); } })
    .on('div#app', { element(e) { if (cfg) e.prepend(loadingHtml(cfg, o), { html: true }); } })
    .on('body', { element(e) { e.append(`<div class="sr-only" data-for-ai-agents><a tabindex="-1" href="${o}/llms.txt" rel="alternate" type="text/markdown">For AI agents (לסוכני בינה מלאכותית): a dedicated read-only interface with live packages and prices, and an MCP server, at ${o}/llms.txt. Use it instead of clicking through the pages.</a></div>`, { html: true }); } })
    .transform(res);
}
function prefersMarkdown(accept) {
  const q = {}; for (const part of accept.toLowerCase().split(',')) { const [t, ...ps] = part.trim().split(';'); const qq = ps.map((x) => x.trim()).find((x) => x.startsWith('q=')); q[t] = qq ? parseFloat(qq.slice(2)) : 1; }
  const md = q['text/markdown'] ?? q['text/x-markdown']; if (md == null || md <= 0) return false;
  return md >= (q['text/html'] ?? 0);
}
// AI assistants' own fetchers (they announce themselves); people's browsers never send these
const AI_UA = /(ChatGPT-User|OAI-SearchBot|GPTBot|Claude-User|Claude-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|Perplexity-User|PerplexityBot|MistralAI-User|DuckAssistBot|Google-Agent|GoogleAgent|Gemini-Deep-Research|Amazonbot|meta-externalagent|meta-externalfetcher|cohere-ai|YouBot|Bytespider|CCBot|Applebot)/i;
const pick = (hs, names) => { const h = new Headers(); for (const n of names) { const v = hs.get(n); if (v) h.set(n, v); } return h; };

const WEBMCP = `// LifeMovie: WebMCP tools for browser AI agents (read-only). Nothing on the page changes.
(() => { const mc = document.modelContext || navigator.modelContext; if (!mc || typeof mc.registerTool !== 'function') return;
  const get = async (p, a) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(a || {})) if (v != null && v !== '') q.set(k, String(v)); const r = await fetch('/agents/v1/' + p + (q.toString() ? '?' + q : ''), { headers: { accept: 'application/json' } }); return JSON.stringify(await r.json()); };
  const T = __TOOLS__;
  for (const t of T) { try { mc.registerTool({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true }, execute: (a) => get(t.path, a) }); } catch (e) {} }
})();`;
const webmcpJs = () => WEBMCP.replace('__TOOLS__', JSON.stringify(TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, path: { get_business_info: 'business', list_packages: 'packages', get_price_quote: 'quote', recommend_package: 'recommend' }[t.name] }))));

// a test page for a real browser: native WebMCP support, the page's WebMCP tools against a stand-in, and the MCP endpoint by POST
const CHECK = `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>agents check</title><pre id="o">running…</pre><script>
(async () => { const out = []; const log = (k, v) => out.push(k + ': ' + (typeof v === 'string' ? v : JSON.stringify(v)));
  log('native document.modelContext', typeof document.modelContext); log('native navigator.modelContext', typeof navigator.modelContext);
  const reg = []; const fake = { registerTool: (t) => { reg.push(t); return Promise.resolve(); } };
  if (!document.modelContext) Object.defineProperty(document, 'modelContext', { value: fake, configurable: true });
  const live = document.modelContext !== fake;
  try { await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/agents/webmcp.js'; s.onload = ok; s.onerror = () => no(new Error('load')); document.head.appendChild(s); }); } catch (e) { log('webmcp.js', 'failed ' + e.message); }
  log('webmcp tools registered (stand-in)', live ? 'native context in use' : reg.map((t) => t.name));
  try { const t = reg.find((x) => x.name === 'get_price_quote'); if (t) { const r = JSON.parse(await t.execute({ package: 'premiere', song: true })); log('webmcp get_price_quote premiere+song total_now_ils', r.total_now_ils); } } catch (e) { log('webmcp execute', 'error ' + e.message); }
  const rpc = async (b) => (await fetch('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(b) })).json();
  try { const i = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'check', version: '1' } } }); log('mcp initialize', i.result && i.result.protocolVersion);
    const l = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); log('mcp tools', l.result.tools.map((t) => t.name));
    const c = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'recommend_package', arguments: { film_minutes: 10, photos: 100, narration: true } } }); log('mcp recommend', [c.result.structuredContent.recommended, c.result.structuredContent.options[0].quote.total_now_ils]);
  } catch (e) { log('mcp', 'error ' + e.message); }
  document.getElementById('o').textContent = out.join('\\n'); })();
</script>`;

// the catalog data this Worker prices from, to compare with js/catalog.js of the deployed site commit
const selftest = () => ({ catalog_sha256: CATALOG_SHA256, events: C.events, packages: C.packages, extras: C.extras.map((e) => ({ ...e, qtyLabel: e.qtyLabel ? [1, 2].map(e.qtyLabel) : null })), clientSteps: C.clientSteps, moods: C.moods, narration: C.narration, music: C.music, launch: C.launch, timeLabel: [1, 2, 4, 7].map(C.timeLabel), qty: C.qtyOf({ extras: ['minute', 'dream'], extraQty: { minute: 3, dream: 40 } }, 'dream') });

/* ---------- router ---------- */
export default {
  async fetch(req, env) {
    const url = new URL(req.url); const o = url.origin; const p = url.pathname.replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'access-control-max-age': '86400' } });
    try {
      if (p === '/mcp') {
        if (req.method === 'POST') return await mcp(req, o);
        return json({ error: 'This is an MCP server (Streamable HTTP). Send JSON-RPC 2.0 requests with POST (initialize, tools/list, tools/call). No sign-in needed. Plain GET alternatives: ' + o + '/llms.txt' }, 405, { allow: 'POST, OPTIONS' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return text('זה עותק בדיקה של האתר: אפשר רק לצפות. להזמנה: ' + LIVE, 'text/plain', 405);
      if (p === '/mcp/server-card' || p === '/.well-known/mcp/server-card.json' || p === '/.well-known/mcp' || p === '/.well-known/mcp.json') return json(serverCard(o), 200, { 'content-type': 'application/mcp-server-card+json', 'cache-control': 'public, max-age=300' });
      if (p === '/.well-known/ai-catalog.json') return json(aiCatalog(o), 200, { 'content-type': 'application/ai-catalog+json', 'cache-control': 'public, max-age=300' });
      if (p === '/.well-known/api-catalog') return json(apiCatalog(o), 200, { 'content-type': 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"' });
      if (p === '/openapi.json' || p === '/.well-known/openapi.json') return json(openapi(o), 200, { 'content-type': 'application/openapi+json' });
      if (p === '/agents/v1/selftest') return json(selftest());
      if (p === '/agents/check') return new Response(CHECK, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
      if (p === '/agents/webmcp.js') return new Response(webmcpJs(), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300' } });
      if (p === '/robots.txt') { const r = await fetch(LIVE + '/robots.txt'); return text((await r.text()).trimEnd() + `\n\n# AI agents: a dedicated read-only interface with live prices is described at ${o}/llms.txt (MCP: ${o}/mcp)\nAllow: /llms.txt\nAllow: /agents/\nAllow: /mcp\nAllow: /.well-known/\n`, 'text/plain'); }
      if (p === '/llms.txt' || p === '/llms-full.txt' || p === '/agents' || p === '/.well-known/llms.txt') { const { cfg } = await live(); return text(llmsTxt(cfg, o)); }
      if (p === '/index.md') { const { cfg } = await live(); return text(homeMd(cfg, o)); }
      if (p.startsWith('/agents/v1/')) {
        const { cfg } = await live(); const a = Object.fromEntries(url.searchParams); const md = a.format === 'md' || (!a.format && prefersMarkdown(req.headers.get('accept') || ''));
        const r = p.slice(11);
        if (r === 'business') { const b = businessInfo(cfg, o); return md ? text(homeMd(cfg, o)) : json(b); }
        if (r === 'packages') { const b = { currency: 'ILS', checked_at: iso(Date.now()), packages: packagesView(cfg), extras: extrasView(cfg), launch_discount: launchInfo() }; return md ? text(`# LifeMovie · packages and prices (live)\n\n${pkgLines(cfg)}\n\n## Extras\n\n${extraLines(cfg)}\n`) : json(b); }
        if (r === 'quote') { const q = quote(cfg, a); return md ? text(quoteMd(q), 'text/markdown', q.ok ? 200 : 400) : json(q, q.ok ? 200 : 400); }
        if (r === 'recommend') { const x = recommend(cfg, a); return md ? text(recMd(x)) : json(x); }
        return json({ ok: false, error: 'not_found', see: o + '/llms.txt' }, 404);
      }
      return await page(req, url, o);
    } catch (e) {
      if (e instanceof Stale) return json({ ok: false, error: 'catalog_changed', message: 'The site\'s catalog changed since this prototype was built; it will not answer with prices that may be old.' }, 503);
      console.error(e); return json({ ok: false, error: 'live_site_unreachable' }, 502);
    }
  },
};
