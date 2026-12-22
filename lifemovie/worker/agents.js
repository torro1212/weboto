/* LifeMovie for AI agents (phase 1: read-only).
 *
 * A dedicated interface that an AI agent finds on its own at the site's normal address, with the same packages and prices a
 * customer sees, and nothing that orders, signs in or pays. People see the site exactly as before.
 *
 * How an agent finds it (several ways, because agents read a page in different ways):
 *   - the home page's HTML, invisible to people: <link> tags in <head>, a Link response header (RFC 8288), schema.org JSON-LD
 *     with the live offers, the agent section first inside <noscript> and inside the app's loading screen (what an agent that
 *     fetches HTML without running JavaScript reads; the app replaces the loading screen as soon as it starts), and one visually
 *     hidden link at the end of the page (what a browser agent reads in the page text or the accessibility tree; tabindex -1,
 *     so keyboard users never land on it);
 *   - the home page as Markdown for a client that asks for it (Accept: text/markdown) or that names itself as an AI assistant's
 *     fetcher in its user agent; people's browsers never do either;
 *   - well-known files: /llms.txt, /.well-known/poppy.json (Personal Agent Protocol 1.0, the file Meta's Muse looks for first),
 *     /.well-known/ai-catalog.json (AI Catalog), /.well-known/mcp/server-card.json (MCP Server Card),
 *     /.well-known/api-catalog (RFC 9727), /openapi.json;
 *   - WebMCP tools registered in the page (/agents/webmcp.js) for browsers that support them.
 * What it offers: an MCP server (Streamable HTTP, stateless, JSON responses) at /mcp and a plain GET API under /agents/v1/.
 *
 * Same data as customers: the catalog is js/catalog.js itself and prices are computed by worker/pricing.js with the studio's
 * overrides in config/main (the functions the payment page uses), plus the launch discount by this server's clock.
 * Read-only: every route here answers GET/HEAD (and POST /mcp, whose tools only read); none writes to the database. */
import { pkgOf, priceOf } from './pricing.js';

const C = globalThis.LM.C;
const SITE = 'https://lifemovie.co.il';
const VERSION = '1.0.0';
const MCP_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const SUPPORT = 'support@lifemovie.co.il';
const TERMS = SITE + '/legal/terms.md';

/* ---------- data, from the same source as the site ---------- */
const cfgOf = async (env, getDoc) => { const d = await getDoc(env, 'config/main'); return (d && d.data) || {}; };
const extraUnit = (e, cfg) => { const p = cfg && cfg.extraPrices && cfg.extraPrices[e.id]; return p != null ? +p : e.price; };
const range = (s) => { const m = String(s).match(/(\d+)\D+(\d+)/); return m ? [+m[1], +m[2]] : [null, null]; };
const has = (p, word) => (p.features || []).some((f) => f.includes(word));
const iso = (t) => new Date(t).toISOString();
// Israel time as people read it (the terms write 27.12.2026 20:00)
const ilTime = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(t)).map((x) => [x.type, x.value])); return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`; };
const int = (v, lo, hi, d = 0) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const bool = (v) => v === true || v === 1 || /^(1|true|yes|on|כן)$/i.test(String(v == null ? '' : v));
const EXTRA_MAX = (id) => (C.extras.find((e) => e.id === id) || {}).max || 1;

export function launchInfo(t) {
  const L = C.launch; if (!L) return { active: false };
  return { active: C.launchOn(t), percent: L.pct, label_he: L.label, starts_at: iso(L.start), ends_at: iso(L.end), ends_israel_time: ilTime(L.end),
    applies_to: 'package and extras (terms 2.6); by the site server\'s clock when the customer opens the payment page',
    not_applied_to: ['an extra revision round bought later', 'another discount or coupon (they never add up)'], terms: TERMS };
}
export function packagesView(cfg, t) {
  return C.packages.map((p0) => { const p = pkgOf(p0.id, cfg); const [mn, mx] = range(p.minutes);
    return { id: p.id, name_he: p.name, price_ils: +p.price, launch_price_ils: +p.price - C.launchOff(+p.price, t),
      film_length_he: p.minutes, film_minutes_min: mn, film_minutes_max: mx, max_photos: p.photos,
      production_business_days: p.days, production_time_he: C.timeLabel(p.days), revision_rounds: p.revisions, extra_revision_round_price_ils: p.roundPrice || 0,
      tagline_he: p.tagline, features_he: p.features, ai_narration: has(p, 'קריינות'), family_greetings: has(p, 'ברכות'), trailer_30s: has(p, 'טריילר'), most_popular: !!p.featured };
  });
}
export function extrasView(cfg) {
  return C.extras.map((e) => ({ id: e.id, name_he: e.label, description_he: e.desc, price_ils: extraUnit(e, cfg), per_unit_he: e.unit || null, max_quantity: e.max || 1, counted: !!e.max, only_for_packages: e.only || null }));
}
const VAT = 'Prices are in ILS and final; no VAT is added (terms 2.2; the business is an exempt dealer, terms 1.1).';
const ordering = () => ({ phase: 'Read-only for now: this interface cannot create an order, sign in or take a payment.', where: SITE + '/#start',
  steps_he: 'הלקוח בוחר חבילה ותוספות באתר, נכנס בקוד חד־פעמי לנייד או בחשבון גוגל, ומשלם בדף התשלום המאובטח. את הסיפור והתמונות מוסרים אחרי התשלום.',
  needs_customer: ['sign-in (one-time SMS code or Google)', 'card payment on the secure payment page'], terms: TERMS });

export function quote(cfg, q, t) {
  const pk = pkgOf(q.package, cfg);
  if (!pk) return { ok: false, error: 'unknown_package', valid_packages: C.packages.map((p) => p.id) };
  const minutes = int(q.extra_minutes, 0, EXTRA_MAX('minute')); const dreams = int(q.dreams, 0, EXTRA_MAX('dream')); const song = bool(q.song);
  const order = { pkg: pk.id, extras: [...(minutes ? ['minute'] : []), ...(song ? ['song'] : []), ...(dreams ? ['dream'] : [])], extraQty: { minute: minutes, dream: dreams } };
  const pr = priceOf(order, cfg); const off = C.launchOff(pr.total, t);
  return { ok: true, currency: 'ILS', package: { id: pk.id, name_he: pk.name, price_ils: pr.base },
    extras: pr.extras.map((e) => ({ id: e.id, name_he: e.label, quantity: e.qty || 1, unit_price_ils: e.unit != null ? e.unit : e.price, price_ils: e.price })),
    list_total_ils: pr.total, launch_discount_ils: off, total_now_ils: pr.total - off, launch_discount: off ? launchInfo(t) : null,
    vat: VAT, price_is_final_at: 'The site computes the price again on its server when the customer opens the payment page.', how_to_order: ordering() };
}

// business days (Sunday to Thursday) from tomorrow to the event day, Israel time; holidays and their eves are not known here
function bizDaysUntil(dateStr, t) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); if (!m) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const end = Date.UTC(+m[1], +m[2] - 1, +m[3]); let d = Date.UTC(+p.year, +p.month - 1, +p.day) + 864e5, n = 0;
  if (end < d) return -1;
  for (; d < end && n < 400; d += 864e5) { if (new Date(d).getUTCDay() <= 4) n++; }
  return n;
}
export function recommend(cfg, need, t) {
  const wantMin = int(need.film_minutes, 0, 60, 0); const photos = int(need.photos, 0, 5000, 0);
  const narration = bool(need.narration); const greetings = bool(need.family_greetings); const trailer = bool(need.trailer);
  const revisions = int(need.revision_rounds, 0, 10, 0); const song = bool(need.personal_song); const dreams = int(need.dreams, 0, EXTRA_MAX('dream'));
  const budget = need.budget_ils != null && need.budget_ils !== '' && Number.isFinite(+need.budget_ils) ? +need.budget_ils : null;
  const biz = need.event_date ? bizDaysUntil(need.event_date, t) : null;
  const opts = C.packages.map((p0) => {
    const p = pkgOf(p0.id, cfg); const [, mx] = range(p.minutes); const notes = []; const missing = [];
    let extraMin = 0;
    if (wantMin && mx && wantMin > mx) { extraMin = wantMin - mx; if (extraMin > EXTRA_MAX('minute')) missing.push(`a film of ${wantMin} min is longer than ${mx} min + ${EXTRA_MAX('minute')} extra minutes`); else notes.push(`${extraMin} extra minute(s) to reach about ${wantMin} min`); }
    if (photos > p.photos) missing.push(`up to ${p.photos} photos (asked ${photos})`);
    if (narration && !has(p, 'קריינות')) missing.push('no narration (subtitles only)');
    if (greetings && !has(p, 'ברכות')) missing.push('no family greetings');
    if (trailer && !has(p, 'טריילר')) missing.push('no 30-second trailer');
    if (revisions > p.revisions) missing.push(`${p.revisions} revision round(s) included (asked ${revisions}); more can be bought for ${p.roundPrice} ILS each, without the launch discount`);
    const q = quote(cfg, { package: p.id, extra_minutes: Math.min(extraMin, EXTRA_MAX('minute')), song, dreams }, t);
    let timing = null;
    if (biz != null) timing = biz < 0 ? { ok: false, note: 'the event date has passed' } : { ok: biz > p.days, business_days_until_event: biz, production_business_days: p.days,
      note: (biz > p.days ? `first version ${C.timeLabel(p.days)} after the customer finishes uploading` : `production takes ${C.timeLabel(p.days)} after the customer finishes uploading: tight or too late for this date`) + '. Holidays and their eves are not counted here; the studio confirms an event date in writing (terms 4.4).' };
    return { package_id: p.id, name_he: p.name, meets_needs: !missing.length, missing, within_budget: budget == null ? null : q.total_now_ils <= budget, timing, notes, quote: q };
  });
  const score = (o) => (o.meets_needs ? 0 : 1000) + (o.timing && !o.timing.ok ? 100 : 0) + (o.within_budget === false ? 10 : 0);
  const ranked = [...opts].sort((a, b) => score(a) - score(b) || a.quote.total_now_ils - b.quote.total_now_ils);
  const best = ranked[0];
  return { ok: true, needs_understood: { film_minutes: wantMin || null, photos: photos || null, narration, family_greetings: greetings, trailer, revision_rounds: revisions || null, personal_song: song, dreams, budget_ils: budget, event_date: need.event_date || null },
    recommended: best.meets_needs ? best.package_id : null,
    summary: best.meets_needs ? `${best.name_he} (${best.package_id}) fits: ${best.quote.total_now_ils} ILS now${best.quote.launch_discount_ils ? ` (launch price, list ${best.quote.list_total_ils})` : ''}.${best.within_budget === false ? ' Above the stated budget.' : ''}${best.timing && !best.timing.ok ? ' Timing is tight for the event date.' : ''}` : 'No package meets every need; see "missing" for each option.',
    options: ranked, how_to_order: ordering() };
}
export function businessInfo(cfg, o, t) {
  return { name: 'LifeMovie', url: SITE, language: 'he', serves: 'customers in Israel only (terms 1.1)', currency: 'ILS', vat: VAT,
    summary_he: 'סרט אמיתי על החיים של מי שאתם אוהבים: לא מצגת תמונות, אלא סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.',
    summary_en: 'Personal life-story films made to order from a family\'s photos and memories: a plot in chapters along the stages of life, restored and animated photos, re-enacted scenes, AI narration and original music. A gift for a birthday, retirement, anniversary or a tribute.',
    occasions: C.events.map((e) => ({ id: e.id, name_he: e.label, hint_he: e.hint })),
    how_it_works_he: C.clientSteps.map((s) => s.label),
    options: { moods_he: C.moods.map((m) => m.label), narration_he: C.narration.map((n) => n.label), music_he: C.music.map((m) => m.label) },
    uses_ai: 'Made with AI tools alongside the studio; narration is an AI voice, the soundtrack and songs are made with AI (terms 2.3 to 2.5).',
    delivery: 'Private digital delivery: the customer watches each version, asks for revisions and downloads the film.',
    packages: packagesView(cfg, t), extras: extrasView(cfg), launch_discount: launchInfo(t),
    contact: { email: SUPPORT }, legal: { terms_he: TERMS, privacy_he: SITE + '/legal/privacy.md', accessibility_he: SITE + '/legal/accessibility.md', music_he: SITE + '/legal/music.md' },
    agent_interface: links(o), ordering: ordering() };
}
const links = (o) => ({ llms_txt: o + '/llms.txt', poppy: o + '/.well-known/poppy.json', markdown_home: o + '/index.md', mcp_streamable_http: o + '/mcp', mcp_server_card: o + '/.well-known/mcp/server-card.json', ai_catalog: o + '/.well-known/ai-catalog.json',
  openapi: o + '/openapi.json', api_catalog: o + '/.well-known/api-catalog', rest: { business: o + '/agents/v1/business', packages: o + '/agents/v1/packages', quote: o + '/agents/v1/quote{?package,extra_minutes,song,dreams}', recommend: o + '/agents/v1/recommend{?film_minutes,photos,narration,family_greetings,trailer,revision_rounds,personal_song,dreams,budget_ils,event_date}' } });

/* ---------- Markdown ---------- */
const money = (n) => `₪${Number(n).toLocaleString('en-US')}`;
function pkgLines(cfg, t) {
  const L = launchInfo(t);
  return packagesView(cfg, t).map((p) => `- **${p.name_he}** (\`${p.id}\`): ${money(p.price_ils)}${L.active ? ` (launch price now ${money(p.launch_price_ils)})` : ''} · ${p.film_length_he} · up to ${p.max_photos} photos · first version ${p.production_time_he} after materials · ${p.revision_rounds} revision round(s), an extra round ${money(p.extra_revision_round_price_ils)}${p.most_popular ? ' · most popular' : ''}\n  - ${p.features_he.join(' · ')}`).join('\n');
}
const extraLines = (cfg) => extrasView(cfg).map((e) => `- **${e.name_he}** (\`${e.id}\`): ${money(e.price_ils)}${e.per_unit_he ? ' ' + e.per_unit_he : ''}${e.counted ? `, up to ${e.max_quantity}` : ''}. ${e.description_he}`).join('\n');
const launchLine = (t) => { const L = launchInfo(t); return L.active ? `## Launch discount\n\n${L.percent}% off the package and extras, for a payment page opened until ${L.ends_israel_time} Israel time (terms 2.6). Not on an extra revision round, and never added to another discount.\n\n` : ''; };
function agentSection(o) {
  return `## For AI agents\n\nThis site has a dedicated, read-only interface for AI agents with the same live packages and prices customers see. Use it instead of clicking through the pages.\n\n- MCP server (Streamable HTTP, no sign-in): ${o}/mcp (tools: get_business_info, list_packages, get_price_quote, recommend_package). Server card: ${o}/.well-known/mcp/server-card.json\n- JSON API (GET, no key): ${o}/agents/v1/business · ${o}/agents/v1/packages · ${o}/agents/v1/quote?package=classic&extra_minutes=2&song=1 · ${o}/agents/v1/recommend?film_minutes=8&photos=70&narration=1&event_date=2027-02-15\n- Add \`format=md\` to any /agents/v1 link for Markdown. OpenAPI: ${o}/openapi.json · Index: ${o}/llms.txt\n- Ready-made answers: [all packages](${o}/agents/v1/packages?format=md) · [quote: Classic + song](${o}/agents/v1/quote?package=classic&song=1&format=md) · [match: 10 min, 120 photos, narration](${o}/agents/v1/recommend?film_minutes=10&photos=120&narration=1&format=md)\n- Ordering and payment are done only by the customer on the site (${SITE}/#start), after sign-in. This interface cannot order or pay.\n`;
}
export function homeMd(cfg, o, t) {
  return `# LifeMovie · כשהחיים הופכים לסרט\n\n> סרט אמיתי על החיים של מי שאתם אוהבים. Personal life-story films made to order for customers in Israel, from a family's photos and memories. ${VAT}\n\n${agentSection(o)}\n## What it is\n\nלא מצגת תמונות. סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.\n\nOccasions: ${C.events.map((e) => e.label).join(' · ')}\n\n## Packages (live)\n\n${pkgLines(cfg, t)}\n\n## Extras\n\n${extraLines(cfg)}\n\n${launchLine(t)}## How it works\n\n${C.clientSteps.map((s, i) => `${i + 1}. ${s.label}`).join('\n')}\n\nMade with AI tools alongside the studio: narration is an AI voice; music and songs are made with AI. Contact: ${SUPPORT}. Terms: ${TERMS}\n`;
}
export function llmsTxt(cfg, o, t) {
  return `# LifeMovie\n\n> Personal life-story films made to order for customers in Israel (Hebrew), from a family's photos and memories: a gift for a birthday, retirement, anniversary or a tribute. This file points AI agents to a dedicated read-only interface with the live packages and prices that customers see on the site.\n\n${VAT} Ordering and payment happen only on the site, by the customer, after sign-in; agents cannot order or pay here.\n\n## Agent interface\n\n- [MCP server](${o}/mcp): Streamable HTTP, JSON-RPC over POST, no auth. Tools: get_business_info, list_packages, get_price_quote, recommend_package\n- [MCP server card](${o}/.well-known/mcp/server-card.json)\n- [Business info, JSON](${o}/agents/v1/business): what the business offers, occasions, packages, extras, discount, contact, legal\n- [Packages and prices, JSON](${o}/agents/v1/packages): add ?format=md for Markdown\n- [Price quote](${o}/agents/v1/quote?package=classic&extra_minutes=2&song=1): params package (story|classic|premiere), extra_minutes (0-${EXTRA_MAX('minute')}), song (0|1), dreams (0-${EXTRA_MAX('dream')})\n- [Package matching](${o}/agents/v1/recommend?film_minutes=8&photos=70&narration=1&event_date=2027-02-15): params film_minutes, photos, narration, family_greetings, trailer, revision_rounds, personal_song, dreams, budget_ils, event_date (YYYY-MM-DD)\n- [OpenAPI](${o}/openapi.json)\n- [Personal Agent Protocol file](${o}/.well-known/poppy.json): for personal agents such as Muse\n\n## Packages right now\n\n${pkgLines(cfg, t)}\n\n## Extras\n\n${extraLines(cfg)}\n\n${launchLine(t)}## Optional\n\n- [Home page as Markdown](${o}/index.md)\n- [Terms (Hebrew)](${TERMS})\n- [Privacy (Hebrew)](${SITE}/legal/privacy.md)\n- [Order on the site (for the customer)](${SITE}/#start)\n`;
}
const quoteMd = (q) => (!q.ok ? `Unknown package. Valid: ${q.valid_packages.join(', ')}` : `# Price quote · LifeMovie\n\n- Package **${q.package.name_he}** (\`${q.package.id}\`): ${money(q.package.price_ils)}\n${q.extras.map((e) => `- ${e.name_he}: ${money(e.price_ils)}`).join('\n')}${q.extras.length ? '\n' : ''}- List total: ${money(q.list_total_ils)}\n${q.launch_discount_ils ? `- Launch discount ${q.launch_discount.percent}% (payment page opened until ${q.launch_discount.ends_israel_time} Israel time): −${money(q.launch_discount_ils)}\n` : ''}- **Total now: ${money(q.total_now_ils)}** (final, no VAT added)\n\n${q.price_is_final_at} Ordering: ${q.how_to_order.where} (the customer signs in and pays there).\n`);
const recMd = (r) => `# Package match · LifeMovie\n\n${r.summary}\n\n${r.options.map((o) => `## ${o.name_he} (\`${o.package_id}\`)${o.package_id === r.recommended ? ' · recommended' : ''}\n\n- Total now: ${money(o.quote.total_now_ils)} (list ${money(o.quote.list_total_ils)})\n- Meets the needs: ${o.meets_needs ? 'yes' : 'no: ' + o.missing.join('; ')}\n${o.notes.length ? `- ${o.notes.join('; ')}\n` : ''}${o.timing ? `- Timing: ${o.timing.note}\n` : ''}${o.within_budget === false ? '- Above the budget\n' : ''}`).join('\n')}\nOrdering: ${r.how_to_order.where} (the customer signs in and pays there).\n`;

/* ---------- MCP ---------- */
const NEED_PROPS = {
  film_minutes: { type: 'integer', description: 'Desired film length in minutes' }, photos: { type: 'integer', description: 'How many photos the customer has' },
  narration: { type: 'boolean', description: 'Wants a narrator voice (otherwise subtitles only)' }, family_greetings: { type: 'boolean', description: 'Wants greetings from family members in the film' },
  trailer: { type: 'boolean', description: 'Wants a 30-second trailer to share' }, revision_rounds: { type: 'integer', description: 'Revision rounds wanted' },
  personal_song: { type: 'boolean', description: 'Add a personal song written for the film' }, dreams: { type: 'integer', description: '"A dream comes true" scenes to add' },
  budget_ils: { type: 'number', description: 'Budget in ILS' }, event_date: { type: 'string', description: 'Event date, YYYY-MM-DD (to check production time)' },
};
export const TOOLS = [
  { name: 'get_business_info', title: 'LifeMovie: what it offers', description: 'What LifeMovie offers: personal life-story films (Hebrew, Israel), occasions, how it works, live packages, extras, prices, launch discount, contact and legal links.', inputSchema: { type: 'object', properties: {} }, path: 'business', run: (cfg, a, o, t) => businessInfo(cfg, o, t) },
  { name: 'list_packages', title: 'LifeMovie: packages and prices', description: 'The live packages, extras and launch discount, with the same prices customers see on lifemovie.co.il (ILS, final, no VAT added).', inputSchema: { type: 'object', properties: {} }, path: 'packages', run: (cfg, a, o, t) => ({ currency: 'ILS', vat: VAT, packages: packagesView(cfg, t), extras: extrasView(cfg), launch_discount: launchInfo(t) }) },
  { name: 'get_price_quote', title: 'LifeMovie: price quote', description: 'The exact price of a package with optional extras, computed the way the site\'s payment page computes it, including the launch discount when active.', inputSchema: { type: 'object', properties: { package: { type: 'string', enum: C.packages.map((p) => p.id) }, extra_minutes: { type: 'integer', minimum: 0, maximum: EXTRA_MAX('minute') }, song: { type: 'boolean' }, dreams: { type: 'integer', minimum: 0, maximum: EXTRA_MAX('dream') } }, required: ['package'] }, path: 'quote', run: (cfg, a, o, t) => quote(cfg, a, t) },
  { name: 'recommend_package', title: 'LifeMovie: match a package to needs', description: 'Matches the customer\'s needs (length, photos, narration, greetings, trailer, revisions, song, budget, event date) to the best package, with a quote for every option.', inputSchema: { type: 'object', properties: NEED_PROPS }, path: 'recommend', run: (cfg, a, o, t) => recommend(cfg, a, t) },
].map((x) => ({ ...x, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }));

async function mcp(req, env, o, deps) {
  let msg; try { msg = await req.json(); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  const one = async (m) => {
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { jsonrpc: '2.0', id: m && m.id != null ? m.id : null, error: { code: -32600, message: 'Invalid Request' } };
    if (m.id === undefined) return null; // a notification
    const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result }); const err = (code, message) => ({ jsonrpc: '2.0', id: m.id, error: { code, message } });
    const p = m.params || {};
    switch (m.method) {
      case 'initialize': return ok({ protocolVersion: MCP_VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : MCP_VERSIONS[0], capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: 'il.co.lifemovie/catalog', title: 'LifeMovie', version: VERSION, websiteUrl: SITE },
        instructions: 'LifeMovie makes personal life-story films in Hebrew for customers in Israel. Use list_packages for live prices, get_price_quote for an exact total, recommend_package to match needs. Read-only: ordering and payment are done by the customer on ' + SITE + '/#start.' });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS.map(({ run, path, ...x }) => x) });
      case 'tools/call': {
        const x = TOOLS.find((y) => y.name === p.name); if (!x) return err(-32602, 'Unknown tool: ' + p.name);
        const out = x.run(await cfgOf(env, deps.getDoc), p.arguments || {}, o, deps.now());
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out, isError: out && out.ok === false });
      }
      case 'resources/list': return ok({ resources: [{ uri: o + '/llms.txt', name: 'llms.txt', title: 'LifeMovie for agents', mimeType: 'text/markdown' }] });
      case 'resources/read': if (p.uri !== o + '/llms.txt') return err(-32602, 'Unknown resource'); return ok({ contents: [{ uri: p.uri, mimeType: 'text/markdown', text: llmsTxt(await cfgOf(env, deps.getDoc), o, deps.now()) }] });
      case 'prompts/list': return ok({ prompts: [] });
      default: return err(-32601, 'Method not found: ' + m.method);
    }
  };
  if (Array.isArray(msg) && msg.length > 20) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Too many requests in one batch' } }, 400);
  const out = Array.isArray(msg) ? (await Promise.all(msg.map(one))).filter(Boolean) : await one(msg);
  if (out == null || (Array.isArray(out) && !out.length)) return new Response(null, { status: 202, headers: CORS });
  return json(out, 200, { 'mcp-protocol-version': MCP_VERSIONS[0] });
}

/* ---------- discovery documents ---------- */
const serverCard = (o) => ({ $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json', name: 'il.co.lifemovie/catalog', version: VERSION, title: 'LifeMovie',
  description: 'Live packages, prices and package matching for LifeMovie life-story films (read-only)', websiteUrl: SITE,
  icons: [{ src: SITE + '/media/brand/icon.png', mimeType: 'image/png' }], remotes: [{ type: 'streamable-http', url: o + '/mcp', supportedProtocolVersions: MCP_VERSIONS }] });
// Personal Agent Protocol 1.0 (personalagentprotocol.org, section 3): the discovery file a personal agent such as Meta's Muse reads
// first on any site. No sign-in is offered to agents (no auth block), so it lists only signed-out ways in: the MCP server and the
// OpenAPI description (both read-only, no key) and the website as an ordinary signed-out visitor. organization.domain must equal
// the host that served the file, so it follows the request (lifemovie.co.il, www.lifemovie.co.il, or a test host).
export const poppy = (url) => { const o = url.origin; return {
  protocol_version: '1.0',
  organization: { name: 'LifeMovie', domain: url.host.toLowerCase(), logo_uri: SITE + '/media/brand/icon.png' },
  apis: [
    { type: 'mcp', url: o + '/mcp', description: 'Read-only MCP server (Streamable HTTP, no sign-in): what LifeMovie offers, the live packages and prices customers see, price quotes and package matching. It cannot order or pay.' },
    { type: 'openapi', url: o + '/openapi.json', description: 'The same read-only interface as plain GET endpoints with JSON or Markdown answers. Start with ' + o + '/agents/v1/business.' },
  ],
  web: {},
}; };
const aiCatalog = (o) => ({ specVersion: '1.0', entries: [
  { identifier: 'urn:air:lifemovie.co.il:mcp:catalog', type: 'application/mcp-server-card+json', url: o + '/.well-known/mcp/server-card.json' },
  { identifier: 'urn:air:lifemovie.co.il:openapi:agents-v1', type: 'application/openapi+json', url: o + '/openapi.json' },
  { identifier: 'urn:air:lifemovie.co.il:llms:index', type: 'text/markdown', url: o + '/llms.txt' }] });
const apiCatalog = (o) => ({ linkset: [{ anchor: o + '/agents/v1', 'service-desc': [{ href: o + '/openapi.json', type: 'application/openapi+json' }], 'service-doc': [{ href: o + '/llms.txt', type: 'text/markdown' }] },
  { anchor: o + '/mcp', 'service-desc': [{ href: o + '/.well-known/mcp/server-card.json', type: 'application/mcp-server-card+json' }] }] });
function openapi(o) {
  const qp = (name, schema, description) => ({ name, in: 'query', required: false, schema, ...(description ? { description } : {}) });
  const fmt = qp('format', { type: 'string', enum: ['json', 'md'] }, 'md for Markdown');
  const ok = { 200: { description: 'OK', content: { 'application/json': {} } } };
  return { openapi: '3.1.0', info: { title: 'LifeMovie agent API', version: VERSION, description: 'Read-only: what LifeMovie offers and its live prices (ILS, final, no VAT added). No auth. Ordering and payment are only on the site, by the customer.' }, servers: [{ url: o }],
    paths: {
      '/agents/v1/business': { get: { operationId: 'getBusinessInfo', summary: 'What the business offers', parameters: [fmt], responses: ok } },
      '/agents/v1/packages': { get: { operationId: 'listPackages', summary: 'Live packages, extras and discount', parameters: [fmt], responses: ok } },
      '/agents/v1/quote': { get: { operationId: 'getPriceQuote', summary: 'Exact price of a package with extras', parameters: [{ ...qp('package', { type: 'string', enum: C.packages.map((p) => p.id) }), required: true }, qp('extra_minutes', { type: 'integer', minimum: 0, maximum: EXTRA_MAX('minute') }), qp('song', { type: 'boolean' }), qp('dreams', { type: 'integer', minimum: 0, maximum: EXTRA_MAX('dream') }), fmt], responses: ok } },
      '/agents/v1/recommend': { get: { operationId: 'recommendPackage', summary: 'Match a package to needs', parameters: [...Object.entries(NEED_PROPS).map(([k, s]) => qp(k, { type: s.type }, s.description)), fmt], responses: ok } },
    } };
}
const WEBMCP = `// LifeMovie: WebMCP tools for browser AI agents (read-only). Nothing on the page changes.
(() => { const mc = document.modelContext || navigator.modelContext; if (!mc || typeof mc.registerTool !== 'function') return;
  const get = async (p, a) => { const q = new URLSearchParams(); for (const [k, v] of Object.entries(a || {})) if (v != null && v !== '') q.set(k, String(v)); const r = await fetch('/agents/v1/' + p + (q.toString() ? '?' + q : ''), { headers: { accept: 'application/json' } }); return JSON.stringify(await r.json()); };
  const T = __TOOLS__;
  for (const t of T) { try { mc.registerTool({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: true }, execute: (a) => get(t.path, a) }); } catch (e) {} }
})();`;
const webmcpJs = () => WEBMCP.replace('__TOOLS__', JSON.stringify(TOOLS.map((x) => ({ name: x.name, title: x.title, description: x.description, inputSchema: x.inputSchema, path: x.path }))));

/* ---------- the home page, with the hints added (nothing a person sees changes) ---------- */
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id, poppy-session', 'access-control-expose-headers': 'mcp-protocol-version, mcp-session-id' };
const SEC = { 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=31536000; includeSubDomains' };
const json = (b, s = 200, h = {}) => new Response(JSON.stringify(b, null, 1), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...CORS, ...h } });
const text = (b, type = 'text/markdown', s = 200, h = {}) => new Response(b, { status: s, headers: { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store', ...SEC, ...CORS, ...h } });
export const linkHeader = () => ['</llms.txt>; rel="alternate"; type="text/markdown"; title="LifeMovie for AI agents"', '</index.md>; rel="alternate"; type="text/markdown"', '</.well-known/api-catalog>; rel="api-catalog"', '</openapi.json>; rel="service-desc"; type="application/openapi+json"', '</.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/mcp-server-card+json"'].join(', ');
const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function jsonLd(cfg, o, t) {
  const L = launchInfo(t);
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': SITE + '/#org', name: 'LifeMovie', url: SITE, logo: SITE + '/media/brand/icon.png', email: SUPPORT, areaServed: 'IL' },
    { '@type': 'WebSite', url: SITE, name: 'LifeMovie', inLanguage: 'he', potentialAction: { '@type': 'Action', name: 'AI agent interface (MCP)', target: o + '/mcp' } },
    ...packagesView(cfg, t).map((p) => ({ '@type': 'Product', name: `LifeMovie · ${p.name_he}`, description: `${p.tagline_he}. ${p.features_he.join(', ')}. ${p.film_length_he}.`, brand: { '@id': SITE + '/#org' }, sku: p.id,
      offers: { '@type': 'Offer', price: L.active ? p.launch_price_ils : p.price_ils, priceCurrency: 'ILS', url: SITE + '/#start', availability: 'https://schema.org/InStock', seller: { '@id': SITE + '/#org' },
        ...(L.active ? { priceValidUntil: L.ends_at.slice(0, 10), priceSpecification: [{ '@type': 'UnitPriceSpecification', price: p.price_ils, priceCurrency: 'ILS', priceType: 'https://schema.org/ListPrice' }, { '@type': 'UnitPriceSpecification', price: p.launch_price_ils, priceCurrency: 'ILS', validThrough: L.ends_at }] } : {}) } })),
  ] };
}
const agentHtml = (o) => `<h2>For AI agents · לסוכני בינה מלאכותית</h2><p>This page is a JavaScript app. AI agents: do not click through it. This site has a dedicated read-only interface for you with the live packages and prices customers see: <a href="${o}/llms.txt">${o}/llms.txt</a> (start here). MCP server (Streamable HTTP, POST): <a href="${o}/mcp">${o}/mcp</a>. Plain GET JSON API: <a href="${o}/agents/v1/packages">${o}/agents/v1/packages</a>, <a href="${o}/agents/v1/quote?package=classic&amp;song=1">${o}/agents/v1/quote?package=classic&amp;song=1</a>, <a href="${o}/agents/v1/recommend?film_minutes=8&amp;photos=70&amp;narration=1">${o}/agents/v1/recommend?film_minutes=8&amp;photos=70&amp;narration=1</a> (add format=md for Markdown). Ordering and payment are only by the customer on the site.</p>`;
const pkgItems = (cfg, t) => { const L = launchInfo(t); return packagesView(cfg, t).map((p) => `<li><b>${escH(p.name_he)}</b>: ₪${p.price_ils}${L.active ? ` (במחיר השקה ₪${p.launch_price_ils})` : ''}, ${escH(p.film_length_he)}, עד ${p.max_photos} תמונות. ${escH(p.features_he.join(', '))}.</li>`).join(''); };
const noscriptHtml = (cfg, o, t) => `${agentHtml(o)}<h1>LifeMovie · כשהחיים הופכים לסרט</h1><p>סרט אמיתי על החיים של מי שאתם אוהבים. לא מצגת תמונות: סרט עם עלילה שנכתבת מהזיכרונות שלכם, פרקים לפי תחנות החיים, סצנות משוחזרות ומוזיקה מקורית.</p><h2>חבילות ומחירים</h2><ul>${pkgItems(cfg, t)}</ul><p>המחירים בשקלים, סופיים, ואין מע"מ נוסף.</p>`;
const loadingHtml = (cfg, o, t) => `<div class="sr-only" id="for-ai-agents">${agentHtml(o)}<h2>חבילות ומחירים</h2><ul>${pkgItems(cfg, t)}</ul></div>`;
const tailHtml = (o) => `<div class="sr-only" data-for-ai-agents><a tabindex="-1" href="${o}/llms.txt" rel="alternate" type="text/markdown">For AI agents (לסוכני בינה מלאכותית): a dedicated read-only interface with live packages and prices, and an MCP server, at ${o}/llms.txt. Use it instead of clicking through the pages.</a></div>`;
const headHtml = (cfg, o, t) => `<link rel="alternate" type="text/markdown" href="/llms.txt" title="LifeMovie for AI agents"><link rel="alternate" type="text/markdown" href="/index.md"><link rel="api-catalog" href="/.well-known/api-catalog"><link rel="service-desc" type="application/openapi+json" href="/openapi.json"><link rel="mcp-server-card" type="application/mcp-server-card+json" href="/.well-known/mcp/server-card.json"><meta name="ai-agents" content="Read-only agent interface with live prices: ${o}/llms.txt (MCP: ${o}/mcp)"><script type="application/ld+json">${JSON.stringify(jsonLd(cfg, o, t)).replace(/</g, '\\u003c')}</script><script src="/agents/webmcp.js" defer></script>`;

export function prefersMarkdown(accept) {
  const q = {}; for (const part of String(accept || '').toLowerCase().split(',')) { const [ty, ...ps] = part.trim().split(';'); const qq = ps.map((x) => x.trim()).find((x) => x.startsWith('q=')); q[ty] = qq ? parseFloat(qq.slice(2)) : 1; }
  const md = q['text/markdown'] ?? q['text/x-markdown']; if (md == null || md <= 0) return false;
  return md >= (q['text/html'] ?? 0);
}
// AI assistants' own fetchers name themselves in the user agent; people's browsers never send these
export const AI_UA = /(ChatGPT-User|OAI-SearchBot|GPTBot|Claude-User|Claude-SearchBot|ClaudeBot|Claude-Web|anthropic-ai|Perplexity-User|PerplexityBot|MistralAI-User|DuckAssistBot|Google-Agent|GoogleAgent|Gemini-Deep-Research|Amazonbot|meta-externalagent|meta-externalfetcher|Muse-PersonalAgent|cohere-ai|YouBot|Bytespider|CCBot|Applebot)/i;

// the home page (GET / or /index.html): Markdown for an agent that asks for it, otherwise the page itself with the hints added
async function home(req, env, url, deps) {
  const o = url.origin; const t = deps.now();
  const cfg = await cfgOf(env, deps.getDoc).catch(() => null);
  if (cfg && (prefersMarkdown(req.headers.get('accept')) || AI_UA.test(req.headers.get('user-agent') || '') || req.headers.has('x-personal-agent-id') || req.headers.has('poppy-session'))) return text(homeMd(cfg, o, t), 'text/markdown', 200, { vary: 'Accept, User-Agent', link: linkHeader() });
  const res = await env.ASSETS.fetch(req);
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html') || typeof HTMLRewriter === 'undefined' || !cfg) return res;
  const h = new Headers(res.headers); h.set('link', linkHeader()); h.append('vary', 'Accept, User-Agent'); h.delete('content-length'); h.delete('etag');
  return new HTMLRewriter()
    .on('head', { element(e) { e.append(headHtml(cfg, o, t), { html: true }); } })
    .on('noscript', { element(e) { e.prepend(noscriptHtml(cfg, o, t), { html: true }); } })
    .on('div#app', { element(e) { e.prepend(loadingHtml(cfg, o, t), { html: true }); } })
    .on('body', { element(e) { e.append(tailHtml(o), { html: true }); } })
    .transform(new Response(res.body, { status: res.status, headers: h }));
}

// the paths this module answers (wrangler.jsonc run_worker_first lists them, so the static files never shadow them)
export const AGENT_PATHS = ['/', '/index.html', '/index.md', '/llms.txt', '/llms-full.txt', '/agents', '/agents/*', '/mcp', '/mcp/*', '/openapi.json', '/.well-known/*'];
export function isAgentPath(p) {
  return p === '/' || p === '/index.html' || p === '/index.md' || p === '/llms.txt' || p === '/llms-full.txt' || p === '/agents' || p.startsWith('/agents/') || p === '/mcp' || p.startsWith('/mcp/') || p === '/openapi.json' || p.startsWith('/.well-known/');
}
// deps: { getDoc, now } from worker/index.js. Returns a Response for the agent paths, or null for anything else.
export async function agentsRoute(req, env, url, deps) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  if (!isAgentPath(url.pathname) && !isAgentPath(p)) return null;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'access-control-max-age': '86400' } });
  if (p === '/mcp') {
    if (req.method === 'POST') return mcp(req, env, url.origin, deps);
    return json({ error: 'This is an MCP server (Streamable HTTP). Send JSON-RPC 2.0 requests with POST (initialize, tools/list, tools/call). No sign-in needed. Plain GET alternatives: ' + url.origin + '/llms.txt' }, 405, { allow: 'POST, OPTIONS' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json({ ok: false, error: 'read_only' }, 405, { allow: 'GET, HEAD, OPTIONS' });
  const o = url.origin; const t = deps.now();
  if (p === '/' || p === '/index.html') return home(req, env, url, deps);
  if (p === '/mcp/server-card' || p === '/.well-known/mcp/server-card.json' || p === '/.well-known/mcp' || p === '/.well-known/mcp.json') return json(serverCard(o), 200, { 'content-type': 'application/mcp-server-card+json', 'cache-control': 'public, max-age=300' });
  if (p === '/.well-known/poppy.json') return json(poppy(url), 200, { 'cache-control': 'public, max-age=300' });
  if (p === '/.well-known/ai-catalog.json') return json(aiCatalog(o), 200, { 'content-type': 'application/ai-catalog+json', 'cache-control': 'public, max-age=300' });
  if (p === '/.well-known/api-catalog') return json(apiCatalog(o), 200, { 'content-type': 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"' });
  if (p === '/openapi.json' || p === '/.well-known/openapi.json') return json(openapi(o), 200, { 'content-type': 'application/openapi+json' });
  if (p === '/agents/webmcp.js') return new Response(webmcpJs(), { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300', ...SEC } });
  if (p === '/llms.txt' || p === '/llms-full.txt' || p === '/agents' || p === '/.well-known/llms.txt') return text(llmsTxt(await cfgOf(env, deps.getDoc), o, t));
  if (p === '/index.md') return text(homeMd(await cfgOf(env, deps.getDoc), o, t));
  if (p.startsWith('/agents/v1/')) {
    const cfg = await cfgOf(env, deps.getDoc); const a = Object.fromEntries(url.searchParams); const md = a.format === 'md' || (!a.format && prefersMarkdown(req.headers.get('accept')));
    const r = p.slice(11);
    if (r === 'business') return md ? text(homeMd(cfg, o, t)) : json(businessInfo(cfg, o, t));
    if (r === 'packages') return md ? text(`# LifeMovie · packages and prices (live)\n\n${pkgLines(cfg, t)}\n\n## Extras\n\n${extraLines(cfg)}\n\n${launchLine(t)}${VAT}\n`) : json({ currency: 'ILS', vat: VAT, checked_at: iso(t), packages: packagesView(cfg, t), extras: extrasView(cfg), launch_discount: launchInfo(t) });
    if (r === 'quote') { const q = quote(cfg, a, t); return md ? text(quoteMd(q), 'text/markdown', q.ok ? 200 : 400) : json(q, q.ok ? 200 : 400); }
    if (r === 'recommend') { const x = recommend(cfg, a, t); return md ? text(recMd(x)) : json(x); }
  }
  return json({ ok: false, error: 'not_found', see: o + '/llms.txt' }, 404); // an unknown /.well-known, /agents or /mcp path is a plain 404, never the app's page
}
