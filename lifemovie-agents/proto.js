/* LifeMovie for AI agents: prototype, round 2 (read-only).
 *
 * A separate Worker on workers.dev that runs the very module the live site runs (lifemovie/worker/agents.js, bundled from the
 * repo), so what is tested here is what would go live. Differences from the live Worker, and only these:
 *   - config/main (the studio's price overrides) is read from the live site's public API, as the browser does, not from D1;
 *   - the home page's HTML is the live site's own static index.html (fetched raw, the copy bundled from the repo as a fallback);
 *   - every other page, file and GET API call is the live site, fetched as is; anything that is not GET/HEAD (or POST /mcp, which
 *     only reads) is refused, so nothing here can sign in, order or pay.
 * Prices: the bundled js/catalog.js is checked against the live copy; if the live catalog changed, price answers are refused. */
import { agentsRoute, isAgentPath } from '../lifemovie/worker/agents.js';
import INDEX from '../lifemovie/index.html';
const CATALOG_SHA256 = '__CATALOG_SHA256__'; // sha-256 of the bundled js/catalog.js, filled in at build time

const LIVE = 'https://lifemovie.co.il';
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
let chk = null; // { at, ok }
async function catalogSame() {
  if (chk && Date.now() - chk.at < 60000) return chk.ok;
  const r = await fetch(LIVE + '/js/catalog.js'); const ok = r.ok && (await hex(await r.text())) === CATALOG_SHA256;
  chk = { at: Date.now(), ok }; return ok;
}
const getDoc = async (env, path) => { const r = await fetch(LIVE + '/api/doc?path=' + encodeURIComponent(path), { headers: { accept: 'application/json' } }); if (!r.ok) throw new Error('live ' + r.status); const j = await r.json(); return j && j.exists ? { data: j.data, updated: j.updated } : null; };
// the live home page's static HTML, before the live Worker adds its agent hints (an unknown path is answered by the static
// files' single-page fallback, which is index.html as deployed)
async function rawHome() {
  try { const r = await fetch(LIVE + '/__lm-raw-home', { headers: { accept: 'text/html' } }); const t = await r.text(); if (r.ok && t.includes('<div id="app"') && !t.includes('for-ai-agents')) return t; } catch (e) { /* fall back */ }
  return INDEX;
}
const ASSETS = { fetch: async () => new Response(await rawHome(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } }) };
const PRICE_PATHS = (p) => p === '/' || p === '/index.html' || p === '/index.md' || p.startsWith('/llms') || p === '/agents' || p.startsWith('/agents/v1/') || p === '/mcp' || p === '/.well-known/llms.txt';
const pick = (hs, names) => { const h = new Headers(); for (const n of names) { const v = hs.get(n); if (v) h.set(n, v); } return h; };

export default {
  async fetch(req, env) {
    const url = new URL(req.url); const p = url.pathname.replace(/\/+$/, '') || '/';
    try {
      if (isAgentPath(url.pathname) || isAgentPath(p)) {
        if (PRICE_PATHS(p) && !(await catalogSame())) {
          if (p === '/' || p === '/index.html') return fetch(LIVE + '/', { headers: pick(req.headers, ['accept', 'accept-language', 'user-agent']) });
          return new Response(JSON.stringify({ ok: false, error: 'catalog_changed', message: 'The site catalog changed since this prototype was built; it will not answer with prices that may be old.' }), { status: 503, headers: { 'content-type': 'application/json' } });
        }
        const r = await agentsRoute(req, { ASSETS }, url, { getDoc, now: () => Date.now() });
        if (r) return r;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('זה עותק בדיקה של האתר: אפשר רק לצפות. להזמנה: ' + LIVE, { status: 405, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      if (p === '/robots.txt') { const r = await fetch(LIVE + '/robots.txt'); return new Response((await r.text()).replaceAll(LIVE + '/llms.txt', url.origin + '/llms.txt'), { headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
      const up = await fetch(LIVE + url.pathname + url.search, { method: req.method, headers: pick(req.headers, ['accept', 'accept-language', 'range', 'if-none-match', 'if-modified-since', 'user-agent']), redirect: 'manual' });
      const h = new Headers(up.headers); h.delete('set-cookie');
      const loc = h.get('location'); if (loc && loc.startsWith(LIVE)) h.set('location', loc.slice(LIVE.length) || '/');
      return new Response(up.body, { status: up.status, headers: h });
    } catch (e) { console.error(e && e.message); return new Response(JSON.stringify({ ok: false, error: 'live_site_unreachable' }), { status: 502, headers: { 'content-type': 'application/json' } }); }
  },
};
