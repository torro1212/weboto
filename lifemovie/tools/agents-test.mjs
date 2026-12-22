// The read-only interface for AI agents (worker/agents.js): same prices as the payment page, the launch window to the second,
// nothing writes to the database, nothing orders or pays, people get the home page unchanged.
// Setup: esbuild worker/index.js --bundle --platform=node --format=esm --external:cloudflare:email --outfile=<dir>/worker.mjs
//        esbuild worker/agents.js --bundle --platform=node --format=esm --outfile=<dir>/agents.mjs
//        copy this file next to them and run: node agents-test.mjs <path to lifemovie/index.html>
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const W = (await import('./worker.mjs')).default;
const A = await import('./agents.mjs');
const C = globalThis.LM.C;
const INDEX = readFileSync(process.argv[2] || '../index.html', 'utf8');

const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ q, args, bind(...a) { return stmt(q, a); },
  async first() { return sql.prepare(q).get(...args) ?? null; }, async all() { return { results: sql.prepare(q).all(...args) }; },
  async run() { const r = sql.prepare(q).run(...args); return { meta: { changes: r.changes } }; } });
const DB = { prepare: (q) => stmt(q), async batch(list) { for (const s of list) await s.run(); } };
const assetsCalls = [];
const env = { DB, ASSETS: { fetch: async (r) => { assetsCalls.push(new URL(r.url).pathname); return new Response(INDEX, { headers: { 'content-type': 'text/html; charset=utf-8' } }); } }, PAY_MODE: 'off', OTP_DEV: '0' };
const go = async (method, path, { headers = {}, body } = {}) => {
  const r = await W.fetch(new Request('https://lifemovie.co.il' + path, { method, headers: { 'cf-connecting-ip': '1.1.1.1', ...headers }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body), redirect: 'manual' }), env);
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {} return { status: r.status, j, t, h: r.headers };
};
const rows = () => Object.fromEntries(['docs', 'meta', 'otp'].map((tb) => { try { return [tb, sql.prepare(`SELECT COUNT(*) n FROM ${tb}`).get().n]; } catch (e) { return [tb, null]; } }));
let pass = 0; const ok = (name, fn) => fn().then(() => { pass++; console.log('ok  ', name); }, (e) => { console.log('FAIL', name, '\n   ', e.message); process.exitCode = 1; });

await go('GET', '/api/hello'); // creates the tables, as the site does on its first request
// the studio's overrides (Studio › Settings): the interface must follow them, as the payment page does
const cfg = { packages: { classic: { price: 1450, roundPrice: 160 } }, extraPrices: { song: 120 } };
sql.prepare('INSERT INTO docs(path,parent,data,updated) VALUES(?,?,?,?)').run('config/main', 'config', JSON.stringify(cfg), Date.now());
const before = rows();

// prices: every combination, before / during / after the launch window, equal to what the payment page charges (pricing.js + launchOff)
await ok('Personal Agent Protocol file: version 1.0, domain = the host that served it, read-only ways in only', async () => {
  for (const host of ['lifemovie.co.il', 'www.lifemovie.co.il']) {
    const r = await W.fetch(new Request('https://' + host + '/.well-known/poppy.json', { headers: { 'user-agent': 'Muse-PersonalAgent/0.3', accept: 'application/json', 'x-personal-agent-id': 'muse-poppy' } }), env);
    assert.equal(r.status, 200); const j = await r.json();
    assert.equal(j.protocol_version, '1.0'); assert.equal(j.organization.domain, host); assert.equal(j.organization.name, 'LifeMovie');
    assert.equal(j.auth, undefined); // no sign-in for agents
    assert.deepEqual(j.apis.map((x) => x.type).sort(), ['mcp', 'openapi']);
    for (const x of j.apis) assert.ok(x.url.startsWith('https://' + host + '/'), x.url);
    assert.deepEqual(j.web, {}); // the website, as an ordinary signed-out visitor
    const all = JSON.stringify(j); assert.ok(!/http:\/\//.test(all)); // every URL is HTTPS (spec section 3)
  }
  const m = await go('GET', '/', { headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/156', 'x-personal-agent-id': 'muse-poppy', accept: 'text/html' } });
  assert.ok(m.h.get('content-type').startsWith('text/markdown')); // a personal agent that names itself gets the Markdown home
  const mc = await go('POST', '/mcp', { headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'poppy-session': 'x.y.z' }, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'muse', version: '0' } } } });
  assert.equal(mc.status, 200); assert.equal(mc.j.result.protocolVersion, '2025-06-18'); // takes the Session header, signed out
});
await ok('quote = payment-page price for every package and extra, in and out of the launch window', async () => {
  const L = C.launch; const times = [L.start - 1000, L.start, L.start + 3600e3, L.end - 1000, L.end, L.end + 86400e3];
  for (const t of times) for (const p of C.packages) for (const m of [0, 1, 3, 10, 11]) for (const s of [0, 1]) for (const d of [0, 1, 7, 30, 31]) {
    const q = A.quote(cfg, { package: p.id, extra_minutes: m, song: s, dreams: d }, t);
    const mm = Math.min(m, 10), dd = Math.min(d, 30);
    const base = p.id === 'classic' ? 1450 : p.price; const list = base + mm * 150 + (s ? 120 : 0) + dd * 50;
    const off = t >= L.start && t < L.end ? Math.round(list * L.pct / 100) : 0;
    assert.equal(q.list_total_ils, list, `${p.id} m${m} s${s} d${d}`); assert.equal(q.launch_discount_ils, off); assert.equal(q.total_now_ils, list - off);
    assert.equal(q.total_now_ils, q.list_total_ils - C.launchOff(q.list_total_ils, t)); // the very function the payment page uses
  }
});
await ok('launch window ends at 27.12.2026 20:00 Israel time, to the second', async () => {
  assert.equal(new Date(C.launch.end).toISOString(), '2026-12-27T18:00:00.000Z');
  assert.equal(A.launchInfo(C.launch.end - 1).active, true); assert.equal(A.launchInfo(C.launch.end).active, false);
  assert.equal(A.launchInfo(C.launch.end).ends_israel_time, '27.12.2026 20:00');
  const after = A.packagesView(cfg, C.launch.end); assert.deepEqual(after.map((p) => p.launch_price_ils), after.map((p) => p.price_ils));
  assert.ok(!A.llmsTxt(cfg, 'https://x', C.launch.end).includes('Launch discount'));
  assert.ok(A.llmsTxt(cfg, 'https://x', C.launch.end - 1).includes('Launch discount'));
});
await ok('the extra revision round shows its price and is never discounted', async () => {
  const pk = A.packagesView(cfg, C.launch.start + 1).find((p) => p.id === 'classic'); assert.equal(pk.extra_revision_round_price_ils, 160);
  assert.ok(A.launchInfo(C.launch.start + 1).not_applied_to[0].includes('revision round'));
});
await ok('studio overrides reach every view', async () => {
  const r = await go('GET', '/agents/v1/packages'); const c = r.j.packages.find((p) => p.id === 'classic');
  assert.equal(c.price_ils, 1450); assert.equal(r.j.extras.find((e) => e.id === 'song').price_ils, 120);
  const md = await go('GET', '/llms.txt'); assert.ok(md.t.includes('₪1,450'));
});
await ok('VAT wording matches terms 2.2 (final, no VAT added)', async () => {
  const r = await go('GET', '/agents/v1/business'); assert.match(r.j.vat, /final; no VAT is added/); assert.match(r.j.serves, /Israel only/);
});
await ok('recommend: 8 min, 70 photos, narration, song -> Classic + song', async () => {
  const r = A.recommend({}, { film_minutes: 8, photos: 70, narration: 1, personal_song: 1 }, C.launch.start + 1);
  assert.equal(r.recommended, 'classic'); assert.equal(r.options[0].quote.total_now_ils, Math.round((1390 + 100) * 0.9));
  const r2 = A.recommend({}, { photos: 130, narration: 1 }, C.launch.end + 1); assert.equal(r2.recommended, 'premiere'); assert.equal(r2.options[0].quote.total_now_ils, 2290);
});

// discovery
await ok('an AI fetcher, or a client asking for Markdown, gets the home page as Markdown with the agent section', async () => {
  for (const h of [{ 'user-agent': 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ChatGPT-User/1.0; +https://openai.com/bot)' }, { 'user-agent': 'x Claude-User/1.0' }, { accept: 'text/markdown, text/html;q=0.9' }]) {
    const r = await go('GET', '/', { headers: h }); assert.match(r.h.get('content-type'), /text\/markdown/); assert.ok(r.t.includes('## For AI agents')); assert.ok(r.t.includes('https://lifemovie.co.il/mcp'));
  }
});
await ok('a person\'s browser gets the home page unchanged (outside Cloudflare there is no HTMLRewriter, so byte for byte)', async () => {
  const r = await go('GET', '/', { headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } });
  assert.equal(r.status, 200); assert.equal(r.t, INDEX);
});
await ok('well-known documents and llms.txt', async () => {
  const sc = await go('GET', '/.well-known/mcp/server-card.json'); assert.equal(sc.j.remotes[0].url, 'https://lifemovie.co.il/mcp');
  const ac = await go('GET', '/.well-known/ai-catalog.json'); assert.equal(ac.j.entries[0].type, 'application/mcp-server-card+json');
  const ap = await go('GET', '/.well-known/api-catalog'); assert.ok(ap.j.linkset.length >= 1);
  const oa = await go('GET', '/openapi.json'); assert.equal(oa.j.openapi, '3.1.0');
  assert.equal((await go('GET', '/.well-known/nothing-here.json')).status, 404); // unknown well-known paths: 404, never the app's page
  const wm = await go('GET', '/agents/webmcp.js'); assert.match(wm.t, /registerTool/);
});

// MCP
const rpc = (b) => go('POST', '/mcp', { headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: b });
await ok('MCP: initialize, 4 read-only tools, a quote, notifications', async () => {
  const i = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); assert.equal(i.j.result.protocolVersion, '2025-06-18');
  const l = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }); assert.deepEqual(l.j.result.tools.map((x) => x.name), ['get_business_info', 'list_packages', 'get_price_quote', 'recommend_package']);
  assert.ok(l.j.result.tools.every((x) => x.annotations.readOnlyHint === true && x.annotations.destructiveHint === false));
  const c = await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_price_quote', arguments: { package: 'premiere', song: true } } });
  assert.equal(c.j.result.structuredContent.list_total_ils, 2290 + 120);
  assert.equal((await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'create_order', arguments: {} } })).j.error.code, -32602);
  assert.equal((await rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.equal((await go('GET', '/mcp')).status, 405);
});

// read-only
await ok('nothing writes: other methods are refused and the database is unchanged after every call', async () => {
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) for (const p of ['/agents/v1/quote?package=classic', '/agents/v1/packages', '/llms.txt', '/.well-known/mcp/server-card.json', '/']) assert.equal((await go(m, p, { body: '{}' })).status, 405, m + ' ' + p);
  assert.deepEqual(rows(), before);
});
await ok('the site\'s own routes are untouched', async () => {
  assert.equal((await go('GET', '/api/hello')).j.ok, true);
  assert.equal((await go('GET', '/ig')).status, 302);
  assert.equal((await go('GET', '/llms.txt')).status, 200);
});
console.log(`${pass} passed`);
