/* Prototype only: the parts of lifemovie/js/catalog.js (commit 4fb6994, sha256 e6e01b82…) that the agent interface uses, copied verbatim. The production version imports js/catalog.js itself. /selftest compares this data with the real file. */
if (!globalThis.window) globalThis.window = globalThis;
window.LM = window.LM || {};
(() => {
  const C = {};

  C.events = [
    { id: 'birthday', label: 'יום הולדת', hint: 'גיל עגול: 60, 70, 80, 90' },
    { id: 'anniversary', label: 'יום נישואין', hint: 'סיפור של זוג לאורך השנים' },
    { id: 'retirement', label: 'פרישה', hint: 'מחווה לדרך מקצועית' },
    { id: 'family', label: 'אירוע משפחתי', hint: 'כנס משפחה, איחוד, חג' },
    { id: 'tribute', label: 'מחווה והנצחה', hint: 'לזכרו או לזכרה, ברגישות' },
    { id: 'other', label: 'אירוע אחר', hint: 'ספרו לנו במילה או שתיים' },
  ];

  C.packages = [
    {
      id: 'story', name: 'סיפור', price: 790, minutes: '3–4 דקות', photos: 40, days: 2, revisions: 1, roundPrice: 85,
      tagline: 'הסיפור בקצרה, עם הרבה לב',
      features: ['עד 40 תמונות', '6 תמונות משוחזרות ומונפשות', 'פסקול מקורי שנוצר ב-AI', 'כתוביות בעברית', 'סבב תיקונים אחד'],
    },
    {
      id: 'classic', name: 'קלאסי', price: 1390, minutes: '6–8 דקות', photos: 80, days: 4, revisions: 2, roundPrice: 150, featured: true,
      tagline: 'הבחירה של רוב המשפחות',
      features: ['עד 80 תמונות', '15 סצנות משוחזרות ומונפשות', 'קריינות בקול AI', 'הומור ותסריט אישי', 'שני סבבי תיקונים'],
    },
    {
      id: 'premiere', name: 'פרימיירה', price: 2290, minutes: '10–12 דקות', photos: 150, days: 7, revisions: 3, roundPrice: 150,
      tagline: 'סרט קולנועי מלא לאירוע הגדול',
      features: ['עד 150 תמונות', 'שחזור סצנות קולנועי מלא', 'קריינות בקול AI + ברכות מהמשפחה', 'טריילר 30 שניות לשיתוף', 'שלושה סבבי תיקונים'],
    },
  ];

  C.extras = [
    { id: 'minute', label: 'דקות נוספות', desc: 'עוד זמן לסיפור בסרט, דקה בכל פעם', price: 150, max: 10, unit: 'לדקה', qtyLabel: (n) => (n === 1 ? 'דקה נוספת' : n + ' דקות נוספות') },
    { id: 'song', label: 'שיר אישי', desc: 'שיר עם מילים עליו, שנכתב ומולחן במיוחד בעזרת AI, ומלווה את הסרט', price: 100 },
    { id: 'dream', label: 'החלום שמתגשם', desc: 'סצנה שבה חלום מתגשם על המסך: להבקיע בגמר בטדי, להטיס מטוס, לשיר מול אלפים. כמה חלומות שרוצים', price: 50, max: 30, unit: 'לחלום', qtyLabel: (n) => (n === 1 ? 'החלום שמתגשם' : n + ' חלומות שמתגשמים') },
  ];
  // how many extra minutes an order has (0–10); older orders that only ticked the extra count as one minute
  // how many of a counted extra (minutes, dreams) an order has; an extra that was only ticked counts as one
  C.qtyOf = (o, id) => {
    const e = C.extras.find((x) => x.id === id); const q = o && o.extraQty && o.extraQty[id];
    const n = q != null ? parseInt(q, 10) : id === 'minute' && o && o.extraMinutes != null ? parseInt(o.extraMinutes, 10) : ((o && o.extras || []).includes(id) ? 1 : 0);
    return Math.max(0, Math.min(e && e.max || 1, n || 0));
  };
  C.extraMinutes = (o) => C.qtyOf(o, 'minute');
  C.minutesLabel = (n) => (n === 1 ? 'דקה נוספת' : n + ' דקות נוספות');
  // production time as customers read it, in business days (terms 4.1: Sunday to Thursday, no holidays or their eves, from "upload done" to the first version)
  C.timeLabel = (d) => { d = +d || 0; return d === 1 ? 'יום עסקים אחד' : d + ' ימי עסקים'; };
  C.isTribute = (o) => !!(o && o.event && o.event.type === 'tribute');
  // extras offered for this order (an extra may be limited to some packages with `only`)
  C.extrasFor = (o) => C.extras.filter((e) => !e.only || e.only.includes(o && o.pkg));
  C.moods = [
    { id: 'nostalgic', label: 'נוסטלגי וחם', desc: 'אור זהוב, קצב רגוע, הרבה געגוע', img: 'media/demo/walk-after.jpg' },
    { id: 'joyful', label: 'שמח וקליל', desc: 'קצב, הומור וחיוכים', img: 'media/demo/party-after.jpg' },
    { id: 'moving', label: 'מרגש ועמוק', desc: 'רגעים שקטים ומילים שנוגעות', img: 'media/demo/portrait-after.jpg' },
    { id: 'epic', label: 'קולנועי ואפי', desc: 'פתיחה גדולה, מוזיקה תזמורתית', img: 'media/demo/car-after.jpg' },
    { id: 'calm', label: 'שקט ומכבד', desc: 'קצב איטי, הרבה מקום לשקט', img: 'media/demo/walk-after.jpg' },
  ];
  C.moodsFor = (o) => (C.isTribute(o) ? ['moving', 'calm', 'nostalgic'] : ['nostalgic', 'joyful', 'moving', 'epic']).map((id) => C.moods.find((m) => m.id === id));
  C.narration = [
    // the narration is an AI voice (terms 2.4); recordings only help it say names right
    { id: 'pro-m', label: 'קריינות בקול גברי' }, { id: 'pro-f', label: 'קריינות בקול נשי' },
    { id: 'none', label: 'בלי קריינות, רק כתוביות' },
  ];
  C.music = [
    { id: 'piano', label: 'פסנתר עדין' }, { id: 'israeli', label: 'ישראלית נוסטלגית' },
    { id: 'orchestral', label: 'תזמורתית' }, { id: 'upbeat', label: 'שמחה וקצבית' },
    { id: 'special', label: 'בסגנון של שיר שאנחנו אוהבים' }, { id: 'strings', label: 'מיתרים עדינים' },
  ];
  C.clientSteps = [
    { id: 'new', label: 'הזמנה' }, { id: 'materials', label: 'חומרים' }, { id: 'script', label: 'תסריט' },
    { id: 'production', label: 'הפקה' }, { id: 'review', label: 'צפייה ואישור' }, { id: 'delivered', label: 'מסירה' },
  ];
  C.launch = { start: Date.parse('2026-12-20T18:00:00Z'), end: Date.parse('2026-12-27T18:00:00Z'), pct: 10, label: 'הנחת השקה' };
  C.launchOn = (t) => t >= C.launch.start && t < C.launch.end;
  C.launchOff = (total, t) => (C.launchOn(t) && total > 0 ? Math.round(total * C.launch.pct / 100) : 0);
  LM.C = C;
})();
