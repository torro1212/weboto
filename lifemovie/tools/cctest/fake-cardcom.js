// TEMPORARY (test copy only, removed before merge): the branch's worker with Cardcom's API answered by a stand-in,
// because the public test terminal refused our calls (401). The stand-in keeps pages in this copy's own D1, shows a
// page with "pay" / "cancel" buttons, sends the customer back like Cardcom does and calls the webhook.
import W from '../../worker/index.js';
const CC = 'https://secure.cardcom.solutions/api/v11/';
let ENV = null;
const realFetch = globalThis.fetch;
const get = async (lp) => { const r = await ENV.DB.prepare('SELECT v FROM meta WHERE k=?').bind('fakecc:' + lp).first(); return r ? JSON.parse(r.v) : null; };
const set = (lp, v) => ENV.DB.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('fakecc:' + lp, JSON.stringify(v)).run();
globalThis.fetch = async (u, init) => {
  const url = typeof u === 'string' ? u : u.url;
  if (!url.startsWith(CC)) return realFetch(u, init);
  const body = JSON.parse(init.body); const m = url.slice(CC.length);
  if (m === 'LowProfile/Create') {
    const lp = crypto.randomUUID(); await set(lp, { req: body, paid: null });
    return Response.json({ ResponseCode: 0, Description: 'OK', LowProfileId: lp, Url: 'https://secure.cardcom.solutions/External/LowProfile.aspx?LowProfileCode=' + lp });
  }
  if (m === 'LowProfile/GetLpResult') {
    const p = await get(body.LowProfileId); if (!p) return Response.json({ ResponseCode: 700, Description: 'no page' });
    if (!p.paid) return Response.json({ ResponseCode: 5100, Description: 'not completed' });
    return Response.json({ ResponseCode: 0, TerminalNumber: p.req.TerminalNumber, LowProfileId: body.LowProfileId, TranzactionId: p.paid.tid, ReturnValue: p.req.ReturnValue, Operation: 'ChargeOnly',
      TranzactionInfo: { ResponseCode: 0, TranzactionId: p.paid.tid, Amount: p.req.Amount, Last4CardDigitsString: '0000', Brand: 'Visa', ApprovalNumber: '0' + p.paid.tid },
      DocumentInfo: { ResponseCode: 0, DocumentType: p.req.Document.DocumentTypeToCreate, DocumentNumber: 5000 + (p.paid.tid % 1000) } });
  }
  return Response.json({ ResponseCode: 1, Description: 'not faked' });
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export default {
  async fetch(req, env, ctx) {
    ENV = env; const url = new URL(req.url);
    // Cardcom's page stands in at /__fakecardcom (the Url above is rewritten to it)
    if (url.pathname === '/__fakecardcom') {
      const lp = url.searchParams.get('lp') || ''; const p = await get(lp); if (!p) return new Response('no page', { status: 404 });
      const act = url.searchParams.get('act');
      if (act === 'pay') { p.paid = { tid: Math.floor(Math.random() * 900000) + 100000 }; await set(lp, p);
        const hook = await W.fetch(new Request(p.req.WebHookUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ LowProfileId: lp, ResponseCode: 0 }) }), env, ctx);
        console.log('fake webhook answered', hook.status);
        return Response.redirect(p.req.SuccessRedirectUrl, 302); }
      if (act === 'cancel') return Response.redirect(p.req.FailedRedirectUrl, 302);
      return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body dir="rtl" style="font-family:sans-serif;padding:20px">
        <h1>דף תשלום מדומה (בדיקה)</h1><p>סכום: ${esc(p.req.Amount)} ₪</p><p>מסמך: ${esc(p.req.Document.DocumentTypeToCreate)} · פטור ממע״מ: ${esc(p.req.Document.IsVatFree)} · נשלח אל: ${esc(p.req.Document.Email)}</p>
        <p>שורות: ${p.req.Document.Products.map((x) => esc(x.Description + ' ' + x.TotalLineCost)).join(' | ')}</p><p>תשלומים: עד ${esc(p.req.AdvancedDefinition.MaxNumOfPayments)}</p>
        <p><a id="pay" href="?lp=${esc(lp)}&act=pay">לשלם (מדומה)</a></p><p><a id="cancel" href="?lp=${esc(lp)}&act=cancel">ביטול</a></p></body>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    const res = await W.fetch(req, env, ctx);
    if (url.pathname === '/api/pay' || url.pathname === '/api/pay/round') { // point the customer at the stand-in page
      const j = await res.clone().json().catch(() => null);
      if (j && j.url) { const lp = new URL(j.url).searchParams.get('LowProfileCode'); return Response.json({ ...j, url: `${url.origin}/__fakecardcom?lp=${lp}` }); }
    }
    return res;
  },
  scheduled: () => {},
};
