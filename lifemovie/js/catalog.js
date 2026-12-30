/* LifeMovie — content catalog (demo values; prices/packages are editable in Studio › Settings) */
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
      tagline: 'הסיפור המלא, עם קריינות והומור',
      features: ['עד 80 תמונות', '15 סצנות משוחזרות ומונפשות', 'קריינות בקול AI', 'הומור ותסריט אישי', 'שני סבבי תיקונים'],
    },
    {
      id: 'premiere', name: 'פרימיירה', price: 2290, minutes: '10–12 דקות', photos: 150, days: 7, revisions: 3, roundPrice: 150,
      tagline: 'סרט קולנועי מלא לאירוע הגדול',
      features: ['עד 150 תמונות', 'שחזור סצנות קולנועי מלא', 'קריינות בקול AI + ברכות מהמשפחה', 'טריילר 30 שניות לשיתוף', 'שלושה סבבי תיקונים'],
    },
  ];

  // the free taste before any payment: one photo and one sentence over WhatsApp, a short scene back (on: false hides it everywhere).
  // tel: empty = the business phone (LM.client.biz, the number in the terms)
  C.sample = { on: true, tel: '', text: 'היי, אשמח לסצנה לדוגמה, בחינם. מצרפים כאן תמונה אחת, ומשפט על מי שרואים בה:' };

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

  // gender templates {m|f} or {m|f|p}; {n1} {n2} = first names of the two heroes
  const tpl = (o, t) => {
    const h = (o && o.hero) || {}; const ps = Array.isArray(h.people) ? h.people : [];
    const fn = (i) => ((ps[i] && (ps[i].nickname || ps[i].name)) || '').trim().split(' ')[0] || 'גיבור/ת ' + (i + 1);
    return String(t).replace(/\{n1\}/g, fn(0)).replace(/\{n2\}/g, fn(1))
      .replace(/\{([^|}]*)\|([^|}]*)(?:\|([^}]*))?\}/g, (_, m, f, p) => (h.gender === 'f' ? f : h.gender === 'p' && p != null ? p : m));
  };
  C.tpl = tpl;

  /* Story sections = photo categories. q: one hero (living), qp: several heroes, qt: tribute (past tense).
     label: plain label (studio, old orders); lt: label template for the customer. */
  const sec = (id, label, icon, q, qp, qt, lt) => ({ id, label, icon, q, qp: qp || q, qt: qt || q, lt });
  C.sections = [
    sec('parents', 'ההורים והבית', 'home', ['מי היו ההורים {שלו|שלה}, ומאיפה הם הגיעו?', 'איך נראה הבית שבו {גדל|גדלה}?', 'איזה ריח או מנהג מהבית {הוא זוכר|היא זוכרת} עד היום?'], ['מי היו ההורים של כל אחד מהם, ומאיפה הגיעו?', 'איך נראו הבתים שבהם גדלו?'], ['מי היו ההורים {שלו|שלה}, ומאיפה הם הגיעו?', 'איך נראה הבית שבו {גדל|גדלה}?', 'מה {הוא סיפר|היא סיפרה} על הבית של ההורים?']),
    sec('childhood', 'ילדות', 'spark', ['איפה {נולד|נולדה}, ואיך נראו שנות הילדות?', 'מה היה המשחק או השובבות {האהובים עליו|האהובים עליה}?', 'איזה סיפור מהילדות מספרים {עליו|עליה} במשפחה?', 'מי היו האנשים החשובים בילדות {שלו|שלה}?'], ['איפה כל אחד מהם גדל, ואיך נראה הבית?', 'איזה סיפור מהילדות של כל אחד מספרים במשפחה?'], ['איפה {נולד|נולדה}, ואיך נראו שנות הילדות?', 'במה {הוא אהב|היא אהבה} לשחק בילדות?', 'איזה סיפור מהילדות {שלו|שלה} מספרים במשפחה?']),
    sec('school', 'בית ספר', 'doc', ['באיזה בית ספר {למד|למדה}, ואיך {הוא היה|היא הייתה} בכיתה?', 'מורה או טיול שנתי שזכורים במיוחד?', 'איזה סיפור מבית הספר מספרים עד היום?'], ['איפה הם למדו, ואיך הם היו בכיתה?']),
    sec('friends', 'חברים', 'people', ['מי החברים הכי קרובים {שלו|שלה}, ואיך הם הכירו?', 'מה החבורה אוהבת לעשות יחד?', 'סיפור שהחברים תמיד מספרים?'], ['מי החברים הכי קרובים שלהם?', 'מה החבורה אוהבת לעשות יחד?']),
    sec('youth', 'נעורים', 'spark', ['מה {הוא אהב|היא אהבה} לעשות בגיל 16?', 'האם היה חבר או חברה קרובים במיוחד?', 'איזו מוזיקה {שמע|שמעה} אז?', 'איזה מעשה קונדס {הוא זוכר|היא זוכרת} עד היום?'], ['מה כל אחד מהם אהב לעשות בגיל 16?', 'איזו מוזיקה שמעו אז?'], ['מה {הוא אהב|היא אהבה} לעשות בגיל 16?', 'מי היו החברים הקרובים {שלו|שלה}?', 'איזו מוזיקה {שמע|שמעה} אז?']),
    sec('army', 'צבא או טיול', 'flag', ['איפה {שירת|שירתה}, או לאן {טס|טסה} אחרי הצבא?', 'רגע מהשירות או מהטיול {שהוא מספר|שהיא מספרת} עליו?', 'מה השתנה {בו|בה} בתקופה הזאת?'], ['איפה הם שירתו, או לאן טסו אחרי הצבא?']),
    sec('service', 'שירות והתחלות', 'flag', ['איפה {שירת|שירתה} ומה {עשה|עשתה} שם?', 'מה הייתה העבודה הראשונה {שלו|שלה}?', 'רגע שבו {הרגיש|הרגישה} {שהוא מתבגר|שהיא מתבגרת}?'], ['איפה כל אחד שירת ומה עשה?', 'מה הייתה העבודה הראשונה של כל אחד?'], ['איפה {שירת|שירתה}, ומה {עשה|עשתה} שם?', 'מה הייתה העבודה הראשונה {שלו|שלה}?']),
    sec('love', 'אהבה וזוגיות', 'heart', ['איך {הכיר|הכירה} את בן או בת הזוג?', 'איך נראה הדייט הראשון?', 'מה הסוד של הזוגיות {שלו|שלה}, לדעתכם?'], ['איך הם הכירו?', 'איך נראה הדייט הראשון, או הרגע שבו הבינו שזה זה?', 'מה הסוד של הקשר ביניהם?'], ['איך {הכיר|הכירה} את בן או בת הזוג?', 'איך נראה הדייט הראשון?', 'מה היה הסוד של הזוגיות {שלו|שלה}?']),
    sec('loves', 'אהבות ותחביבים', 'heart', ['מה {הוא הכי אוהב|היא הכי אוהבת} לעשות היום?', 'יש בן או בת זוג? איך הם הכירו?', 'תחביב שכולם יודעים {שהוא משוגע עליו|שהיא משוגעת עליו}?'], ['מה הם הכי אוהבים לעשות?', 'תחביב שכולם יודעים שהם משוגעים עליו?']),
    sec('before1', 'גיבור/ת 1 לפני שהכירו', 'user', ['איפה {n1} גדל/ה, ואיך נראה הבית?', 'מה {n1} אהב/ה לעשות לפני ההיכרות?', 'סיפור על {n1} מהתקופה ההיא?'], null, null, '{n1} לפני שהכירו'),
    sec('before2', 'גיבור/ת 2 לפני שהכירו', 'user', ['איפה {n2} גדל/ה, ואיך נראה הבית?', 'מה {n2} אהב/ה לעשות לפני ההיכרות?', 'סיפור על {n2} מהתקופה ההיא?'], null, null, '{n2} לפני שהכירו'),
    sec('met', 'איך הכירו', 'heart', ['איפה ומתי הם נפגשו בפעם הראשונה?', 'איך נראה הדייט הראשון?', 'מתי הם הבינו שזה זה?']),
    sec('wedding', 'החתונה', 'star', ['איפה ומתי הייתה החתונה?', 'מי היו שם, ומה זוכרים מהערב?', 'סיפור מרגש או מצחיק מהחתונה?']),
    sec('home1', 'הבית הראשון', 'home', ['איפה הם גרו בהתחלה?', 'איך נראו השנים הראשונות יחד?']),
    sec('kids', 'הילדים', 'people', ['מה {הוא הכי אוהב|היא הכי אוהבת} לעשות עם הילדים?', 'איזה מנהג משפחתי {הוא התחיל|היא התחילה}?', 'משפט שכל הילדים מכירים {ממנו|ממנה}?'], ['מה הם הכי אוהבים לעשות עם הילדים?', 'איזה מנהג משפחתי הם התחילו?', 'משפט שכל הילדים מכירים מהם?'], ['מה {הוא הכי אהב|היא הכי אהבה} לעשות עם הילדים?', 'איזה מנהג משפחתי {הוא התחיל|היא התחילה}?', 'משפט שכל הילדים זוכרים {ממנו|ממנה}?']),
    sec('grandkids', 'הנכדים', 'smile', ['מה {הוא עושה|היא עושה} עם הנכדים כשהם באים?', 'איך הנכדים קוראים {לו|לה}?', 'רגע עם הנכדים שכולם זוכרים?'], ['מה הם עושים עם הנכדים כשהם באים?', 'איך הנכדים קוראים להם?'], ['מה {הוא אהב|היא אהבה} לעשות עם הנכדים?', 'איך הנכדים קראו {לו|לה}?', 'רגע עם הנכדים שכולם זוכרים?']),
    sec('family', 'המשפחה', 'people', ['איך המשפחה ליוותה את הדרך?', 'מה {הוא מתכנן|היא מתכננת} לעשות עכשיו עם המשפחה?', 'משפט שכל המשפחה מכירה {ממנו|ממנה}?'], ['מה הם הכי אוהבים לעשות יחד עם המשפחה?', 'משפט שכל המשפחה מכירה מהם?'], ['איך נראו החיים המשפחתיים {שלו|שלה}?', 'משפט שכל המשפחה זוכרת {ממנו|ממנה}?']),
    sec('career', 'עבודה ועשייה', 'brief', ['במה {עבד|עבדה} רוב השנים?', 'במה {הוא גאה|היא גאה} במיוחד?', 'רגע מקצועי שמספרים עליו עד היום?'], ['במה כל אחד עבד רוב השנים?', 'במה הם גאים במיוחד?'], ['במה {עבד|עבדה} רוב השנים?', 'במה {הוא היה גאה|היא הייתה גאה} במיוחד?', 'רגע מהעבודה שמספרים עליו עד היום?']),
    sec('rstart', 'ההתחלה', 'flag', ['איך {הוא הגיע|היא הגיעה} למקצוע?', 'איך נראה היום הראשון בעבודה?'], ['איך הם הגיעו למקצוע?']),
    sec('path', 'הדרך המקצועית', 'brief', ['אילו תפקידים {הוא מילא|היא מילאה} לאורך השנים?', 'במה {הוא הכי גאה|היא הכי גאה}?'], ['אילו תפקידים הם מילאו לאורך השנים?']),
    sec('colleagues', 'עמיתים', 'people', ['מי היו האנשים החשובים בעבודה?', 'מה העמיתים אומרים {עליו|עליה}?'], ['מה העמיתים אומרים עליהם?']),
    sec('workmoments', 'רגעים מהעבודה', 'star', ['רגע מהעבודה שמספרים עליו עד היום?', 'מסורת או בדיחה פנימית במקום העבודה?']),
    sec('next', 'מה הלאה', 'sun', ['מה {הוא מתכנן|היא מתכננת} לעשות עכשיו?', 'חלום {שעכשיו יש לו|שעכשיו יש לה} זמן להגשים?'], ['מה הם מתכננים לעשות עכשיו?']),
    sec('generations', 'הדורות', 'people', ['מאיפה המשפחה הגיעה, ומי הדור הראשון?', 'איזה סיפור עובר במשפחה מדור לדור?']),
    sec('holidays', 'חגים ומפגשים', 'cal', ['איך נראה חג אצלכם?', 'מתכון, שיר או מנהג שכל המשפחה מכירה?']),
    sec('passions', 'תחביבים ותשוקות', 'star', ['מה {ממלא אותו|ממלא אותה} באנרגיה?', 'יש תחביב שהוא ממש חלק מהזהות {שלו|שלה}?', 'מקום בעולם {שהוא אוהב|שהיא אוהבת} במיוחד?'], ['מה הם אוהבים לעשות יחד?', 'מקום בעולם שהם אוהבים במיוחד?'], ['מה מילא {אותו|אותה} באנרגיה?', 'איזה תחביב היה חלק מהזהות {שלו|שלה}?', 'מקום בעולם {שהוא אהב|שהיא אהבה} במיוחד?']),
    sec('trips', 'טיולים ורגעים', 'star', ['לאן הם אוהבים לטייל?', 'רגע משותף שכולם מספרים עליו?']),
    sec('today', 'היום', 'sun', ['איך נראה יום טיפוסי {שלו|שלה} היום?', 'מה הכי חשוב {לו|לה} בחיים?', 'מה הייתם רוצים להגיד {לו|לה} בסוף הסרט?'], ['איך נראה יום רגיל שלהם היום?', 'מה הייתם רוצים להגיד להם בסוף הסרט?']),
    sec('lateyears', 'השנים האחרונות', 'sun', null, null, ['איך נראו השנים האחרונות {שלו|שלה}?', 'מה היה הכי חשוב {לו|לה}?', 'משפט {שהוא נהג|שהיא נהגה} להגיד לכם?']),
    sec('remember', 'רגעים שנזכור', 'heart', null, null, ['איזה רגע {איתו|איתה|איתם} תמיד תזכרו?', 'מה תרצו שיזכרו {ממנו|ממנה|מהם}?', 'מה הייתם רוצים להגיד {לו|לה|להם} היום?']),
    sec('funny', 'רגעים מצחיקים', 'smile', ['איזה סיפור מצחיק מספרים {עליו|עליה|עליהם} בכל ארוחה?', 'משפט או הרגל מצחיק {שלו|שלה|שלהם}?']),
    sec('smile', 'רגע מחייך', 'smile', null, null, ['רגע מחייך שמזכיר לכם {אותו|אותה|אותם}?', 'משפט או הרגל {שלו|שלה|שלהם} שתמיד העלה חיוך?'], 'רגע מחייך שמאפיין {אותו|אותה|אותם}'),
    sec('other', 'אחר', 'doc', ['משהו נוסף שחשוב לכם שיופיע בסרט?']),
  ];
  C.sections.forEach((s) => { if (!s.q) s.q = s.qt; if (!s.qp) s.qp = s.q; });
  const LEGACY = { family: 'משפחה וילדים', childhood: 'ילדות ובית', career: 'עשייה וקריירה' };
  const LIFE = ['parents', 'childhood', 'youth', 'service', 'love', 'kids', 'grandkids', 'career', 'passions', 'today'];
  const MAP = {
    life: LIFE,
    young: ['childhood', 'school', 'friends', 'army', 'loves', 'today'],
    kid: ['childhood', 'school', 'friends', 'loves', 'today'],
    mid: ['childhood', 'school', 'friends', 'army', 'love', 'kids', 'career', 'today'],
    anniversary: ['before1', 'before2', 'met', 'wedding', 'home1', 'kids', 'trips', 'today'],
    retirement: ['rstart', 'path', 'colleagues', 'workmoments', 'family', 'next'],
    family: ['generations', 'parents', 'kids', 'grandkids', 'holidays'],
    tribute: ['parents', 'childhood', 'youth', 'service', 'love', 'kids', 'grandkids', 'career', 'passions', 'lateyears', 'remember'],
  };
  const LBL = { family: { parents: 'ההורים' } }; // per-event label tweaks
  // the age the film celebrates: typed in the event, or worked out from the birth year
  C.ageOf = (o) => {
    const e = (o && o.event) || {}; if (+e.age > 0) return +e.age;
    const by = +((o && o.hero && o.hero.birthYear) || 0); if (!by) return null;
    const y = e.date ? +String(e.date).slice(0, 4) : new Date().getFullYear(); const a = y - by; return a > 0 && a < 120 ? a : null;
  };
  C.storyKind = (o) => {
    const t = (o && o.event && o.event.type) || '';
    if (t === 'birthday') { const a = C.ageOf(o); return a == null || a >= 50 ? 'life' : a < 18 ? 'kid' : a <= 35 ? 'young' : 'mid'; }
    return MAP[t] ? t : 'life';
  };
  const byId = (id) => C.sections.find((s) => s.id === id);
  const resolve = (o, s, kind) => {
    const T = C.isTribute(o), P = o && o.hero && o.hero.gender === 'p';
    const L = T ? s.qt : P || kind === 'anniversary' ? s.qp : s.q;
    return { id: s.id, label: tpl(o, (LBL[kind] || {})[s.id] || s.lt || s.label), icon: s.icon, qs: L.map((x) => tpl(o, x)), optional: s.id === 'smile' || s.id === 'other' };
  };
  // the story sections (and photo categories) for this order; old orders keep any section they already used
  C.storyFor = (o, withLegacy) => {
    const kind = C.storyKind(o);
    const ids = MAP[kind].concat(C.isTribute(o) ? ['smile', 'other'] : ['funny', 'other']);
    const out = ids.map((id) => resolve(o, byId(id), kind));
    if (withLegacy) {
      const used = new Set(Object.keys((o && o.story && o.story.stations) || {}).filter((k) => String(o.story.stations[k] || '').trim()));
      Object.values((o && o.photos) || {}).forEach((p) => { if (p && !p.removed && p.cat) used.add(p.cat); });
      used.forEach((id) => { if (!ids.includes(id)) { const s = byId(id); out.splice(out.length - 1, 0, s ? resolve(o, s, kind) : { id, label: C.secLabel(id, o), icon: 'doc', qs: ['משהו נוסף שחשוב לכם שיופיע בסרט?'], optional: true }); } });
    }
    return out;
  };
  C.photoCatsFor = (o, pkPhotos) => {
    const list = C.storyFor(o, true); const n = list.filter((s) => !s.optional).length || 1;
    const rec = Math.max(2, Math.min(8, Math.round((pkPhotos || 80) / n / 2)));
    return list.map((s) => ({ id: s.id, label: s.label, optional: s.optional, rec: s.optional ? 0 : s.id === 'funny' ? 2 : rec }));
  };
  C.secLabel = (id, o) => { const s = byId(id); if (s) return o ? tpl(o, s.lt || s.label) : s.label; return LEGACY[id] || id || 'אחר'; };
  // every section ever offered: the studio and old orders look labels up here
  C.stations = C.sections.map((s) => ({ id: s.id, label: s.label, icon: s.icon, q: s.q, qp: s.qp }));
  C.photoCats = C.stations.map((s) => ({ id: s.id, label: s.label }));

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
  // the song brief (orders with a song): the customer answers a few plain questions; tempo, instruments, voice and arc are derived for Suno
  C.songBrief = {
    songGenre: { label: 'סגנון השיר', opts: [['pop', 'פופ', 'pop'], ['ballad', 'בלדה', 'ballad'], ['israeli', 'ישראלי קלאסי', 'classic Israeli folk-pop'], ['mizrahi', 'מזרחי', 'Mizrahi, Middle Eastern pop'], ['rock', 'רוק', 'rock'], ['acoustic', 'אקוסטי', 'acoustic'], ['kids', 'שיר ילדים', "children's song"], ['other', 'אחר', '']] },
    songVoice: { label: 'מי שר', opts: [['male', 'זמר', 'male vocals'], ['female', 'זמרת', 'female vocals'], ['duet', 'דואט', 'male and female duet'], ['choir', 'מקהלה', 'choir vocals'], ['none', 'בלי שירה', 'instrumental']] },
    songMood: { label: 'אווירה של השיר', opts: [['happy', 'שמח', 'happy'], ['moving', 'מרגש', 'emotional, heartfelt'], ['festive', 'חגיגי', 'festive, celebratory'], ['nostalgic', 'נוסטלגי', 'nostalgic'], ['calm', 'שקט', 'calm, gentle'], ['hopeful', 'מחזק', 'hopeful, warm']] },
  };
  // derived, not asked: what each style usually sounds like, and what each mood does to the voice and the arc
  C.songGenreSound = { pop: 'mid-tempo, piano, drums', ballad: 'slow tempo, piano, strings', israeli: 'mid-tempo, acoustic guitar, piano', mizrahi: 'mid-tempo, oud, darbuka, strings', rock: 'driving tempo, electric guitar, drums', acoustic: 'mid-tempo, acoustic guitar, light percussion', kids: 'bouncy, ukulele, glockenspiel' };
  C.songMoodShape = { happy: ['bright', 'upbeat throughout'], moving: ['warm', 'starts soft, builds to a big final chorus'], festive: ['powerful', 'high energy throughout'], nostalgic: ['warm', 'gentle build'], calm: ['soft, intimate', 'steady and gentle'], hopeful: ['warm', 'builds to an uplifting final chorus'] };
  // short voice recordings where spelling is not enough: how a name or a word sounds
  C.voiceMax = 20;
  C.voiceLabel = (key) => (key === 'hero' ? 'השם והכינוי' : key === 'song' ? 'שמות ומילים לשיר' : key === 'story' ? 'הקלטה לסיפור' : /^p\d$/.test(key) ? 'שם גיבור/ה ' + (+key.slice(1) + 1) : key);
  C.songMoodsFor = (o) => (C.isTribute(o) ? ['moving', 'nostalgic', 'calm', 'hopeful'] : ['happy', 'moving', 'festive', 'nostalgic']);
  C.musicFor = (o) => (C.isTribute(o) ? [C.music[0], C.music[5], { id: 'special', label: tpl(o, '{בסגנון השיר שהוא אהב|בסגנון השיר שהיא אהבה|בסגנון השיר שהם אהבו}') }] : C.music.slice(0, 5));
  C.memorial = [['azkara', 'אזכרה'], ['shloshim', 'שלושים'], ['year', 'שנה'], ['other', 'אחר']];
  C.humor = ['בלי הומור', 'קורטוב', 'בנדיבות', 'הרבה צחוק'];
  C.elements = [
    { id: 'restore', label: 'שחזור והנפשת תמונות' }, { id: 'reenact', label: 'סצנות שחזור מהעבר' },
    { id: 'timeline', label: 'ציר זמן עם שנים' }, { id: 'maps', label: 'מפות ומקומות' },
    { id: 'greetings', label: 'ברכות מהמשפחה' }, { id: 'subtitles', label: 'כתוביות' },
  ];
  C.traits = ['מצחיק', 'חם', 'עקשן', 'נדיב', 'הרפתקן', 'שקט', 'חרוץ', 'רומנטי', 'סקרן', 'אופטימי', 'דואג לכולם', 'סיפורי'];
  C.relations = ['בן או בת', 'נכד או נכדה', 'בן או בת זוג', 'אח או אחות', 'חבר או חברה', 'עמית לעבודה', 'אחר'];

  // pipeline
  C.status = {
    draft: { label: 'טיוטה', tone: 'mute', client: 'עוד לא הושלם' },
    new: { label: 'הזמנה חדשה', tone: 'gold', client: 'ההזמנה התקבלה' },
    materials: { label: 'ממתין לחומרים', tone: 'warn', client: 'מחכים להשלמות ממך' },
    script: { label: 'כתיבת תסריט', tone: 'blue', client: 'כותבים את התסריט' },
    production: { label: 'בהפקה', tone: 'blue', client: 'הסרט בהפקה' },
    review: { label: 'גרסה לצפייה', tone: 'gold', client: 'הסרט מוכן לצפייה' },
    revision: { label: 'בתיקונים', tone: 'warn', client: 'מבצעים את התיקונים' },
    delivered: { label: 'נמסר', tone: 'ok', client: 'הסרט שלכם' },
    archived: { label: 'בארכיון', tone: 'mute', client: 'הסרט שלכם' },
  };
  C.clientSteps = [
    { id: 'new', label: 'הזמנה' }, { id: 'materials', label: 'חומרים' }, { id: 'script', label: 'תסריט' },
    { id: 'production', label: 'הפקה' }, { id: 'review', label: 'צפייה ואישור' }, { id: 'delivered', label: 'מסירה' },
  ];
  C.stepIndex = (st) => ({ draft: -1, new: 0, materials: 1, script: 2, production: 3, review: 4, revision: 4, delivered: 5, archived: 5 }[st] ?? 0);

  // auto-message templates (simulated sends). {name} {hero} {code} {link}
  C.templates = {
    paid: 'היי {name}, תודה שבחרתם ב־LifeMovie. ההזמנה {code} התקבלה. עכשיו ממלאים את הסיפור ומעלים תמונות, והסטודיו מתחיל לעבוד כשתלחצו "שליחה לסטודיו". ממשיכים כאן: {link}',
    materials: 'היי {name}, כדי שהסרט של {hero} יהיה מושלם חסרים לנו כמה פרטים קטנים. ריכזנו הכול כאן: {link}',
    script: 'עדכון מהסטודיו: התחלנו לכתוב את התסריט לסרט של {hero}. אין צורך לעשות דבר כרגע.',
    production: 'הסרט של {hero} נכנס להפקה! נעדכן כשהגרסה הראשונה תהיה מוכנה.',
    review: 'רגע מרגש: הגרסה הראשונה של הסרט של {hero} מוכנה לצפייה. צפו, אשרו או בקשו תיקונים: {link}',
    revision: 'קיבלנו את הערות התיקון שלכם. אנחנו על זה ונעדכן ברגע שהגרסה המעודכנת תעלה.',
    delivered: 'הסרט של {hero} מוכן ומחכה לכם להורדה: {link}. מזל טוב!',
    reminder: 'תזכורת עדינה: עדיין מחכים לכמה חומרים לסרט של {hero}. זה לוקח רק כמה דקות: {link}',
    song: 'היי {name}, השיר לסרט של {hero} מוכן לשמיעה. אפשר לאשר אותו או לבקש שינוי: {link}',
  };

  // a tribute gets quiet wording: no congratulations, no exclamation marks
  C.templatesTribute = {
    paid: 'שלום {name}, ההזמנה {code} התקבלה. נעבוד על הסרט {לזכרו|לזכרה|לזכרם} של {hero} ברגישות ובתשומת לב. אפשר לעקוב כאן: {link}',
    materials: 'שלום {name}, כדי להשלים את הסרט {לזכרו|לזכרה|לזכרם} של {hero} חסרים לנו עוד כמה פרטים. ריכזנו הכול כאן: {link}',
    script: 'עדכון מהסטודיו: התחלנו לכתוב את התסריט לסרט {לזכרו|לזכרה|לזכרם} של {hero}. אין צורך לעשות דבר כרגע.',
    production: 'הסרט {לזכרו|לזכרה|לזכרם} של {hero} נכנס להפקה. נעדכן כשהגרסה הראשונה תהיה מוכנה.',
    review: 'הגרסה הראשונה של הסרט {לזכרו|לזכרה|לזכרם} של {hero} מוכנה לצפייה. אפשר לצפות, לאשר או לבקש תיקונים: {link}',
    revision: 'קיבלנו את הערות התיקון. נעדכן כשהגרסה המעודכנת תעלה.',
    delivered: 'הסרט {לזכרו|לזכרה|לזכרם} של {hero} מוכן לצפייה: {link}. לפני שהחומרים יימחקו, אפשר להוריד מאותו עמוד גם את התמונות המקוריות.',
    reminder: 'תזכורת עדינה: עדיין חסרים כמה חומרים לסרט {לזכרו|לזכרה|לזכרם} של {hero}. אפשר להשלים כאן, בקצב שלכם: {link}',
    song: 'השיר לסרט {לזכרו|לזכרה|לזכרם} של {hero} מוכן לשמיעה. אפשר לאשר אותו או לבקש שינוי: {link}',
  };

  C.faq = [
    ['כמה זמן לוקחת ההפקה?', 'הגרסה הראשונה מוכנה תוך 2 עד 7 ימי עסקים, לפי החבילה. הזמן נספר מהרגע שסימנתם שסיימתם להעלות את החומרים, בימים א\'–ה\' בלי חגים וערבי חג. יש תאריך אירוע? ציינו אותו בהזמנה, ונאשר לכם בכתב אם נספיק. האירוע קרוב? שאלו אותנו לפני התשלום.'],
    ['אני לא טכנולוגי. זה יהיה לי מסובך?', 'ממש לא. הכול עובד מהטלפון, צעד אחרי צעד, ואפשר לעצור ולהמשיך מתי שנוח. בכל שלב מופיעות שאלות מנחות.'],
    ['כמה תמונות צריך?', 'בין 20 ל־80 בדרך כלל. גם תמונות ישנות, מקופלות או דהויות מתאימות: אנחנו משחזרים אותן.'],
    ['מה קורה עם התמונות שלנו אחרי הסרט?', 'החומרים נשמרים באחסון פרטי, ורק צוות ההפקה רואה אותם. כדי לשחזר ולהנפיש, התמונות שבחרנו עוברות לכלי AI של ספקים שמעבדים בשבילנו רק לצורך ההפקה, כמפורט במדיניות הפרטיות. החומרים נמחקים אוטומטית 30 יום אחרי המסירה (בסרט הנצחה, 14 יום נוספים), ולפני כן אפשר להוריד את התמונות המקוריות. טיוטה שלא שולמה נמחקת 30 יום אחרי השינוי האחרון.'],
    ['אפשר לבקש תיקונים?', 'כן. לכל חבילה יש סבבי תיקונים כלולים. מסמנים את הרגע בסרט וכותבים מה לשנות.'],
    ['מה ההבדל ממצגת תמונות?', 'מצגת מציגה תמונות אחת אחרי השנייה. סרט חיים מספר סיפור: תסריט אישי בפרקים לפי תחנות החיים, קריינות או כתוביות, סצנות משוחזרות מרגעים שאין להם תמונה, ומוזיקה מקורית.'],
  ];

  // The launch discount (the page and the server read the same window): 10% off the order (package + extras) for a payment
  // page opened from Sun Dec 20 2026 20:00 to Sun Dec 27 2026 20:00, Israel time. The server decides by its own clock; the page
  // only shows it, by the server's clock (/api/hello now). Once it ends it is over, nothing resets it. Not on extra revision rounds.
  C.launch = { start: Date.parse('2026-12-20T18:00:00Z'), end: Date.parse('2026-12-27T18:00:00Z'), pct: 10, label: 'הנחת השקה' };
  C.launchOn = (t) => t >= C.launch.start && t < C.launch.end;
  C.launchOff = (total, t) => (C.launchOn(t) && total > 0 ? Math.round(total * C.launch.pct / 100) : 0);

  // coupons are off for now (his call, Dec 20): the pay step has no coupon box and the server takes none. true brings them back
  C.couponsOn = false;

  LM.C = C;
  // what the order really includes (the document prevails over the terms, 1.4): no narration in a package without it, a song only for
  // an order with the song extra. Documents written before terms 3.2 have neither field: narration as they said, the song by its extra
  C.txNarration = (t) => (t.narration === false ? 'אין, הסיפור מסופר בכתוביות' : 'בינה מלאכותית');
  C.txMusic = (t) => ((t.song != null ? t.song : (t.extras || []).some((x) => /שיר/.test(x))) ? 'פסקול מקורי ושיר אישי' : 'פסקול מקורי');
  // the transaction document as plain text: shown in the personal area and sent by email after payment (legal/07)
  C.txText = (t, host) => {
    const b = t.biz || {}; const d = (x) => { const z = new Date(x); return isNaN(z) ? '' : z.toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' }); };
    return [
      'מסמך פרטי עסקה, LifeMovie', '',
      '1. העוסק', `${b.name || ''}, עוסק פטור${b.osek ? ` מס' ${b.osek}` : ''}, ${b.city || ''}`, `טלפון ${b.phone || ''} | ${b.email || ''} | ${host}`, '',
      '2. העסקה', `מספר הזמנה: ${t.orderNo || ''}`, `תאריך העסקה: ${d(t.paidAt)}`, `המזמין: ${[t.name, t.phone, t.email].filter(Boolean).join(', ')}`,
      `סכום ששולם: ${t.total} ₪, בתשלום אחד. העוסק פטור ממע"מ, ולכן אין מע"מ.`, `אמצעי תשלום: ${t.method || ''}`, '',
      '3. השירות', `חבילה: ${t.pkgName || ''}`, `אורך הסרט: ${t.minutes || ''} | מספר תמונות מרבי: ${t.photos || ''}`,
      `סבבי תיקונים: ${t.revisions} | קריינות: ${C.txNarration(t)} | מוזיקה: ${C.txMusic(t)}`, `תוספות: ${(t.extras || []).join(', ') || 'אין'}`, '',
      '4. זמן הפקה', `${t.days || ''}, שנספרים מיום שסימנת "סיום העלאה" ועד הגרסה הראשונה.`, 'איחור של יותר מ-5 ימי עסקים מעבר לזה מאפשר ביטול עם החזר מלא.', '',
      '5. ביטול', 'לפני תחילת העבודה: תוך 14 יום מיום העסקה או מקבלת מסמך זה, המאוחר מביניהם.', 'דמי ביטול: 5% מהמחיר או 100 ₪, הנמוך מביניהם.',
      'אחרי תחילת העבודה: ביטול אפשרי עד המסירה, בניכוי לפי שלב העבודה (סעיף 6.3 בתקנון).', 'אזרח ותיק, אדם עם מוגבלות ועולה חדש: לפי הזכות המורחבת שבתקנון.',
      `איך מבטלים: כפתור "ביטול הזמנה" באזור האישי, ${b.email || ''}, או ${b.phone || ''}.`, 'ההחזר לאמצעי התשלום המקורי תוך 14 יום מקבלת הודעת הביטול.', '',
      '6. מחיקה', 'החומרים והסרט נמחקים אוטומטית 30 יום אחרי המסירה (בסרט הנצחה, 14 יום נוספים).', 'מומלץ להוריד את הסרט מיד כשהוא נמסר.', '',
      '7. מסמכים בתוקף ביום ההזמנה', `תקנון: ${host}/#terms (גרסה ${t.ver || ''}) | מדיניות פרטיות: ${host}/#privacy`, `הסכמה לדיוור: ${t.marketing ? 'כן' : 'לא'}`,
    ].join('\n');
  };
})();
