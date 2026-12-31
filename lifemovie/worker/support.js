/* ---------- "need help?" messages from the order screen (js/help.js) ----------
 * POST /api/support {name, reply, msg, step, oid, hp, ms}: a visitor who is stuck leaves a message, and it goes by email to the
 * studio's support inbox. Anyone may write (a customer stuck at the login code has no login yet), so the page carries a hidden
 * field (hp) and the time the form was open (ms), and the server counts sends per address and for the whole site.
 *
 * Sending: Cloudflare Email Service, the Worker's send_email binding MAIL (wrangler.jsonc). On the Workers Free plan it sends only
 * to a verified destination address of the account, and support@<domain> is an Email Routing address, not one. So the message is
 * addressed (its To header) to support@<domain>, which is how the support folder's mail filter finds it, and goes to the verified
 * address behind that address: SUPPORT_TO, a Worker variable or D1 meta 'support_to' (kept out of this public repo).
 * The customer's email, when given, is the Reply-To, so answering the email answers the customer.
 * Nothing is stored: the message lives only in the email. The address that sent it is kept one hour as a one-way hash, to count. */

const enc = new TextEncoder();
const b64 = (s) => { let out = ''; const u = enc.encode(s); for (let i = 0; i < u.length; i += 0x8000) out += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(out); };
const hdr = (s) => '=?UTF-8?B?' + b64(s) + '?='; // RFC 2047 encoded word (Hebrew subject / name)
const wrap = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\r\n?/g, '\n').trim().slice(0, max);
const oneLine = (s, max) => clean(s, max).replace(/\s+/g, ' ');
const STEPS = { event: 'האירוע והתאריך', start: 'חבילה ופרטים', code: 'קוד הכניסה', story: 'הסיפור', photos: 'תמונות וחומרים', pay: 'תשלום', edit: 'השלמת חומרים אחרי תשלום', other: 'אחר' };
const STATUS = { draft: 'טיוטה', new: 'חדשה', materials: 'ממתינה לחומרים', script: 'תסריט', production: 'בהפקה', review: 'גרסה לצפייה', revision: 'בתיקונים', delivered: 'נמסרה', archived: 'בארכיון' };
export const SUPPORT_LIMITS = { perHour: 5, perDay: 12, siteDay: 80 };

// one counter row in evq (shared with the visit statistics; the nightly job deletes expired rows). Returns the new count.
async function bump(env, sha256, key, ttl) {
  const t = Date.now(); const k = 'sup:' + (await sha256('lm-sup:' + key)).slice(0, 22);
  const r = await env.DB.prepare('INSERT INTO evq(k,n,exp) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n').bind(k, 1, t + ttl).first();
  return r ? r.n : 1;
}

export async function supportRoute(env, req, me, h) {
  const { J, bad, sha256, normPhone, isMobile, isMail, getDoc, setting, iso } = h;
  const raw = await req.text();
  if (raw.length > 8000) return bad('too_big', 413);
  let b; try { b = JSON.parse(raw); } catch (e) { return bad('json'); }
  if (!b || typeof b !== 'object') return bad('body');
  const name = oneLine(b.name, 80);
  const msg = clean(b.msg, 2000);
  const replyRaw = oneLine(b.reply, 120);
  const phone = normPhone(replyRaw); const mail = replyRaw.toLowerCase();
  const reply = isMobile(phone) ? { phone } : isMail(mail) ? { email: mail } : null;
  if (msg.length < 5) return bad('msg');
  if (!reply) return bad('reply');
  // a filled hidden field or a form sent within 3 seconds of opening: a script. It is told "sent", and nothing is sent.
  if (String(b.hp || '') !== '' || !(+b.ms >= 3000)) return J({ ok: true });
  const ip = req.headers.get('cf-connecting-ip') || 'x'; const t = Date.now();
  const hour = Math.floor(t / 3600000), day = Math.floor(t / 86400000);
  const [nh, nd, ns] = [await bump(env, sha256, 'h:' + ip + ':' + hour, 3600000), await bump(env, sha256, 'd:' + ip + ':' + day, 86400000), await bump(env, sha256, 'all:' + day, 86400000)];
  if (nh > SUPPORT_LIMITS.perHour || nd > SUPPORT_LIMITS.perDay) return bad('rate', 429);
  if (ns > SUPPORT_LIMITS.siteDay) { console.log(JSON.stringify({ sec: 'support_cap', at: iso() })); return bad('busy', 429); }
  const to = (await setting('SUPPORT_TO')).trim();
  if (!env.MAIL || !isMail(to)) { console.error('support: MAIL binding or SUPPORT_TO not set'); return bad('send', 502); }

  // the order the customer is on: read from the server, only when it is theirs (the page's word is not taken for it)
  let order = null;
  if (me.uid && /^[A-Za-z0-9_-]{1,80}$/.test(b.oid || '')) { const d = await getDoc(env, `clients/${me.uid}/orders/${b.oid}`); if (d) order = d.data; }
  const domain = 'lifemovie.co.il';
  const step = STEPS[b.step] || STEPS.other;
  const when = new Date(t).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
  const lines = [
    `${name || 'מישהו'} כתב/ה דרך העוזר באתר:`, '', msg, '', '———',
    `לחזור אל: ${reply.phone ? reply.phone.replace(/^(\d{3})/, '$1-') + ' (טלפון)' : reply.email}`,
    `איפה באתר: ${step}`,
    order ? `הזמנה: ${oneLine(order.code, 20) || '—'} · ${STATUS[order.status] || oneLine(order.status, 20)} · חבילה ${oneLine(order.pkg, 20) || 'לא נבחרה'}${order.contact && order.contact.name ? ' · ' + oneLine(order.contact.name, 60) : ''}` : 'הזמנה: אין הזמנה שמורה',
    `מחובר/ת: ${me.to ? 'כן, ' + (me.to.includes('@') ? me.to : me.to.replace(/^(\d{3})/, '$1-')) : 'לא'}`,
    `נשלח: ${when}`,
    '', reply.email ? 'כדי לענות, פשוט עונים למייל הזה.' : 'אין מייל: חוזרים בטלפון או ב-SMS.',
  ];
  const subject = `פנייה מהאתר: ${name || 'בלי שם'} · ${step}`;
  const from = `noreply@${domain}`;
  const raw822 = [
    `From: ${hdr('העוזר באתר LifeMovie')} <${from}>`,
    `To: <support@${domain}>`,
    ...(reply.email ? [`Reply-To: <${reply.email}>`] : []),
    `Subject: ${hdr(subject)}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    `Date: ${new Date(t).toUTCString().replace('GMT', '+0000')}`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    wrap(b64(lines.join('\n').replace(/\n/g, '\r\n'))),
  ].join('\r\n');
  try {
    const { EmailMessage } = await import('cloudflare:email');
    await env.MAIL.send(new EmailMessage(from, to, raw822));
  } catch (e) {
    console.error('support send', e && (e.code || e.message));
    return bad('send', 502);
  }
  console.log(JSON.stringify({ sec: 'support_sent', at: iso(), order: !!order, login: !!me.to }));
  return J({ ok: true });
}
