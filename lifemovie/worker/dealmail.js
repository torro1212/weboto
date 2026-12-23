/* The transaction document (legal/07) as an HTML email, sent after payment. Every fact of C.txText (the plain-text
 * document in the personal area, also sent as the email's text part) appears here, laid out for reading:
 * a header with the logo, the order summary with prices, what the package includes, the customer, timing,
 * cancellation, deletion, the documents in force, and the seller in the footer.
 * Email-safe: tables for layout, inline styles only, no web fonts, no CSS that Gmail or Outlook drop. RTL Hebrew. */

import './catalog-shim.js';
import '../js/catalog.js';
const C = globalThis.LM.C;
const NAVY = '#0E1B3D', GOLD = '#D9A53F', GOLD_T = '#86600F', INK = '#152039', MUTE = '#5a6073', IVORY = '#F7F3EA', LINE = '#E4DDCD';
const FONT = "Arial,'Helvetica Neue',Helvetica,sans-serif";

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const money = (n) => { const v = Number(n) || 0; return (v < 0 ? '\u2212' : '') + Math.abs(v).toLocaleString('he-IL', { maximumFractionDigits: 2 }) + '\u00a0₪'; }; // a discount line shows a minus sign
// "6–8 דקות" flips to "8–6" inside Hebrew text; "6 עד 8 דקות" reads right everywhere
const range = (v) => String(v == null ? '' : v).replace(/(\d+)\s*[–-]\s*(\d+)/g, '$1 עד $2');
const dateHe = (x) => { const z = new Date(x); return isNaN(z) ? '' : z.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' }); };

// a titled section inside the white card
const section = (title, inner) => `
<tr><td class="px" style="padding:22px 28px 0 28px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">
    <tr><td style="font-family:${FONT};font-size:13px;font-weight:bold;letter-spacing:.3px;color:${GOLD_T};padding:0 0 8px 0;border-bottom:1px solid ${LINE}">${esc(title)}</td></tr>
    <tr><td style="padding-top:10px">${inner}</td></tr>
  </table>
</td></tr>`;

// label / value rows (two columns, label on the right)
const facts = (rows) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">${rows.filter((r) => r && r[1] !== '' && r[1] != null).map(([k, v]) => `
  <tr>
    <td valign="top" style="font-family:${FONT};font-size:14px;line-height:1.5;color:${MUTE};padding:4px 0 4px 12px;width:38%">${esc(k)}</td>
    <td valign="top" style="font-family:${FONT};font-size:14px;line-height:1.5;color:${INK};padding:4px 0">${v}</td>
  </tr>`).join('')}</table>`;

// plain lines with a small gold mark
const lines = (items) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">${items.map((x) => `
  <tr>
    <td valign="top" style="font-family:${FONT};font-size:14px;line-height:1.55;color:${GOLD};padding:3px 0 3px 8px;width:10px">•</td>
    <td valign="top" style="font-family:${FONT};font-size:14px;line-height:1.55;color:${INK};padding:3px 0">${x}</td>
  </tr>`).join('')}</table>`;

export function dealMail(t, host, link) {
  t = t || {}; const b = t.biz || {};
  const site = /^[a-z0-9.-]+$/.test(host || '') ? host : 'lifemovie.co.il';
  const first = String(t.name || '').trim().split(/\s+/)[0] || '';
  const mail = esc(b.email || 'support@lifemovie.co.il');
  const mailLink = `<a href="mailto:${mail}" style="color:${GOLD_T};text-decoration:none">${mail}</a>`;
  const phone = esc(b.phone || '');
  const logo = `https://${site}/media/brand/email-header.png`; // the navy band is part of the picture, so mail apps that recolour dark backgrounds (Gmail's dark mode) leave it as it is

  // line items: the package, then each extra with its price (older documents carry only the names and the total)
  const items = Array.isArray(t.items) ? t.items : (t.extras || []).map((label) => ({ label, price: null }));
  const known = t.base != null && items.every((e) => e.price != null);
  const itemRow = (label, sub, price) => `
    <tr>
      <td valign="top" style="font-family:${FONT};font-size:15px;line-height:1.45;color:${INK};padding:10px 0;border-bottom:1px solid ${LINE}">${label}${sub ? `<div style="font-size:12px;color:${MUTE};padding-top:2px">${sub}</div>` : ''}</td>
      <td valign="top" align="left" style="text-align:left;font-family:${FONT};font-size:15px;line-height:1.45;color:${INK};padding:10px 0;border-bottom:1px solid ${LINE};white-space:nowrap">${price}</td>
    </tr>`;
  const summary = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">
    ${itemRow(`חבילת ${esc(t.pkgName || '')}`, [t.minutes && `סרט של ${esc(range(t.minutes))}`, t.photos && `עד ${esc(t.photos)} תמונות`].filter(Boolean).join(' · '), known ? money(t.base) : '')}
    ${items.map((e) => itemRow(esc(e.label), '', e.price != null ? money(e.price) : 'כלול בסכום')).join('')}
    <tr>
      <td style="font-family:${FONT};font-size:16px;font-weight:bold;color:${NAVY};padding:14px 0 4px 0">סה״כ ששולם</td>
      <td align="left" style="text-align:left;font-family:${FONT};font-size:20px;font-weight:bold;color:${NAVY};padding:14px 0 4px 0;white-space:nowrap">${money(t.total)}</td>
    </tr>
    <tr><td colspan="2" style="font-family:${FONT};font-size:12px;line-height:1.5;color:${MUTE};padding:0 0 2px 0">בתשלום אחד${t.method ? ` · ${esc(t.method)}` : ''} · העוסק פטור ממע״מ, ולכן אין מע״מ</td></tr>
  </table>`;

  const button = link ? `
<tr><td align="center" style="padding:22px 28px 4px 28px;text-align:center">
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto"><tr>
    <td align="center" bgcolor="${GOLD}" style="background:${GOLD};border-radius:999px">
      <a href="${esc(link)}" style="display:inline-block;padding:13px 30px;font-family:${FONT};font-size:15px;font-weight:bold;color:${NAVY};text-decoration:none;border-radius:999px">לאזור האישי ולהעלאת התמונות</a>
    </td>
  </tr></table>
</td></tr>` : '';

  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<style>@media only screen and (max-width:480px){ .px{padding-left:18px!important;padding-right:18px!important} .h1{font-size:21px!important} }</style>
<title>פרטי העסקה שלך ב-LifeMovie</title>
</head>
<body dir="rtl" style="margin:0;padding:0;background:${IVORY};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">התשלום התקבל. כאן כל פרטי ההזמנה שלך, מספר ${esc(t.orderNo || '')}.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${IVORY}" style="width:100%;background:${IVORY}">
<tr><td align="center" style="padding:24px 12px;text-align:center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" align="center" style="max-width:600px;width:100%;margin:0 auto;text-align:right">

    <!-- header -->
    <tr><td align="center" bgcolor="${NAVY}" style="background:${NAVY};border-radius:16px 16px 0 0;padding:0;text-align:center;font-size:0;line-height:0">
      <img src="${logo}" width="600" alt="LifeMovie" style="display:block;margin:0 auto;width:100%;max-width:600px;height:auto;border:0;border-radius:16px 16px 0 0">
    </td></tr>
    <tr><td height="4" bgcolor="${GOLD}" style="background:${GOLD};font-size:0;line-height:0">&nbsp;</td></tr>

    <!-- card -->
    <tr><td bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 16px 16px;padding:0 0 28px 0">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" dir="rtl" style="width:100%">

        <tr><td class="px" style="padding:30px 28px 0 28px;text-align:right">
          <div style="font-family:${FONT};font-size:12px;font-weight:bold;letter-spacing:.4px;color:${GOLD_T};padding-bottom:6px">מסמך פרטי עסקה</div>
          <div style="font-family:${FONT};font-size:24px;line-height:1.3;font-weight:bold;color:${NAVY}" class="h1">${first ? `תודה, ${esc(first)}!` : 'תודה!'} התשלום התקבל</div>
          <div style="font-family:${FONT};font-size:15px;line-height:1.6;color:${MUTE};padding-top:8px">זה מסמך פרטי העסקה שלך. הוא שמור גם באזור האישי, והקבלה נשלחת אליך בנפרד מ-Cardcom.</div>
        </td></tr>

        <!-- order number + date -->
        <tr><td class="px" style="padding:22px 28px 0 28px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${IVORY}" style="width:100%;background:${IVORY};border-radius:12px">
            <tr>
              <td width="50%" align="center" style="width:50%;text-align:center;padding:14px 8px;border-left:1px solid ${LINE}">
                <div style="font-family:${FONT};font-size:12px;color:${MUTE}">מספר הזמנה</div>
                <div style="font-family:${FONT};font-size:17px;font-weight:bold;color:${NAVY};padding-top:3px;letter-spacing:.5px">${esc(t.orderNo || '')}</div>
              </td>
              <td width="50%" align="center" style="width:50%;text-align:center;padding:14px 8px">
                <div style="font-family:${FONT};font-size:12px;color:${MUTE}">תאריך העסקה</div>
                <div style="font-family:${FONT};font-size:17px;font-weight:bold;color:${NAVY};padding-top:3px">${esc(dateHe(t.paidAt))}</div>
              </td>
            </tr>
          </table>
        </td></tr>

        ${section('סיכום ההזמנה', summary)}
        ${button}

        ${section('מה כלול בסרט', facts([
          ['אורך הסרט', esc(range(t.minutes || ''))],
          ['מספר תמונות מרבי', esc(t.photos || '')],
          ['סבבי תיקונים', esc(t.revisions || '')],
          ['קריינות', esc(C.txNarration(t))],
          ['מוזיקה', esc(C.txMusic(t))],
          items.length ? null : ['תוספות', 'אין'],
        ]))}

        ${section('פרטי המזמין', facts([
          ['שם', esc(t.name || '')],
          ['טלפון', `<span dir="ltr">${esc(t.phone || '')}</span>`],
          ['מייל', esc(t.email || '')],
        ]))}

        ${section('זמן ההפקה', lines([
          `הגרסה הראשונה מוכנה תוך <b>${esc(t.days || '')}</b>, שנספרים מהיום שסימנת "סיום העלאה".`,
          'איחור של יותר מ-5 ימי עסקים מעבר לזה מאפשר ביטול עם החזר מלא.',
        ]))}

        ${section('ביטול העסקה', lines([
          '<b>לפני תחילת העבודה:</b> תוך 14 יום מיום העסקה או מקבלת מסמך זה, המאוחר מביניהם. דמי ביטול: 5% מהמחיר או 100 ₪, הנמוך מביניהם.',
          '<b>אחרי תחילת העבודה:</b> ביטול אפשרי עד המסירה, בניכוי לפי השלב שהושלם (סעיף 6.3 בתקנון).',
          'אזרח ותיק, אדם עם מוגבלות ועולה חדש: לפי הזכות המורחבת שבתקנון.',
          `<b>איך מבטלים:</b> כפתור "ביטול הזמנה" באזור האישי, ${mailLink}, או <span dir="ltr">${phone}</span>.`,
          'ההחזר לאמצעי התשלום המקורי תוך 14 יום מקבלת הודעת הביטול.',
        ]))}

        ${section('שמירת החומרים', lines([
          'החומרים והסרט נמחקים אוטומטית 30 יום אחרי המסירה (בסרט הנצחה, 14 יום נוספים).',
          'מומלץ להוריד את הסרט מיד כשהוא נמסר.',
        ]))}

        ${section('מסמכים בתוקף ביום ההזמנה', facts([
          [`תקנון${t.ver ? `, גרסה ${t.ver}` : ''}`, `<a href="https://${site}/#terms" style="color:${GOLD_T}">${site}/#terms</a>`],
          ['מדיניות פרטיות', `<a href="https://${site}/#privacy" style="color:${GOLD_T}">${site}/#privacy</a>`],
          ['הסכמה לדיוור', t.marketing ? 'כן' : 'לא'],
        ]))}

      </table>
    </td></tr>

    <!-- footer: the seller -->
    <tr><td align="center" style="padding:22px 20px 8px 20px;text-align:center">
      <div style="font-family:${FONT};font-size:13px;line-height:1.7;color:${INK};font-weight:bold">${esc(b.name || '')}, עוסק פטור${b.osek ? ` מס' ${esc(b.osek)}` : ''}${b.city ? `, ${esc(b.city)}` : ''}</div>
      <div style="font-family:${FONT};font-size:13px;line-height:1.7;color:${MUTE}">טלפון <span dir="ltr">${phone}</span> · ${mailLink} · <a href="https://${site}" style="color:${GOLD_T};text-decoration:none">${site}</a></div>
      <div style="font-family:${FONT};font-size:12px;line-height:1.7;color:${MUTE};padding-top:8px">שאלות? אפשר פשוט להשיב למייל הזה.</div>
    </td></tr>

  </table>
</td></tr>
</table>
</body>
</html>`;
}
