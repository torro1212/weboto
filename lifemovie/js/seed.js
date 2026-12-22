/* LifeMovie — fictional demo data (no real customers). Used to seed the local store, and by
 * tools/seed-cloud.js to produce the documents written to the shared artifact database. */
window.LM = window.LM || {};
(() => {
  const U = LM.U;
  const P = (k) => 'media/demo/' + k + '-before.jpg';
  LM.buildSeed = () => {
    const T = U.todayStr();
    const ago = (d, h = 10) => { const x = U.parseDay(U.addDays(T, -d)); x.setHours(h, 12); return x.toISOString(); };
    const docs = {};
    const ph = (list) => { const o = {}; list.forEach(([k, cat, note], i) => { const id = 'p' + i + k; o[id] = { id, url: P(k), name: k + '.jpg', cat, note: note || '', w: 800, h: 900, addedAt: ago(5) }; }); return o; };
    const tl = (arr) => { const o = {}; arr.forEach(([d, type, text, by], i) => { const id = 'e' + i; o[id] = { id, at: ago(d, 9 + i), type, text, by }; }); return o; };
    const out = (arr) => { const o = {}; arr.forEach(([d, ch, kind, text], i) => { const id = 'm' + i; o[id] = { id, at: ago(d, 9 + i), channel: ch, kind, text, simulated: true }; }); return o; };
    const pay = (amt, d) => ({ status: 'paid', amount: amt, ref: 'DEMO-SEED' + amt, receipt: 'R' + (500000 + amt), method: 'דמו', at: ago(d), simulated: true });
    const base = (id, cid, x) => {
      const o = Object.assign({ id, code: 'LM-26' + id.slice(-4).toUpperCase(), clientId: cid, createdAt: ago(x.created || 10), updatedAt: ago(1), extras: [], photos: {}, requests: {}, outbox: {}, revisions: {}, timeline: {}, demo: true }, x);
      delete o.created;
      docs[`clients/${cid}`] = { id: cid, lastOrderAt: o.createdAt, lastOrderId: id, demo: true };
      docs[`clients/${cid}/orders/${id}`] = o;
      return o;
    };

    // 1 — in production
    const o1 = base('ord-r4ch', 'demo-c1', {
      created: 16, status: 'production', pkg: 'classic', extras: ['song'],
      event: { type: 'anniversary', date: U.addDays(T, 19), venue: 'אולם גני הדר' },
      hero: { name: 'אבי ומירי לוי', nickname: 'סבא אבי וסבתא מירי', gender: 'm', birthYear: 1936, relation: 'נכד או נכדה', traits: ['רומנטי', 'מצחיק', 'נדיב'], about: 'זוג שרוקד ביחד כבר שישים שנה.' },
      story: { mode: 'stations', stations: {
        childhood: 'אבי נולד בתל אביב ב־1936 וגדל בשכונת נווה צדק. הוא היה הילד שתמיד ניסה לתקן את האופניים של כל השכונה, גם כשלא ביקשו ממנו.',
        love: 'הוא פגש את מירי במסיבת קיץ ב־1958, מתחת לדגלונים צבעוניים. הוא הזמין אותה לרקוד שלוש פעמים עד שהסכימה. מאז הם רוקדים כל שישי בסלון.',
        family: 'שלושה ילדים, שמונה נכדים ונינה אחת. כל שישי ארוחה אצל סבתא, וסבא תמיד מספר את אותה בדיחה על המכונית של השכן.',
        career: 'אבי ניהל מוסך במושב במשך 35 שנה. מירי הייתה מורה למתמטיקה, והתלמידים שלה עדיין מתקשרים בחגים.',
        today: 'היום הם גרים במושב, מגדלים עגבניות ומכינים קפה שחור לכל מי שעובר. החלום שלהם: שכל המשפחה תהיה יחד.',
      } },
      photos: ph([['portrait', 'youth', 'אבי בגיל 20'], ['party', 'love', 'המסיבה שבה נפגשו'], ['car', 'love', 'המכונית של השכן'], ['farm', 'family', 'הבית במושב'], ['walk', 'today', '']]),
      style: { mood: 'nostalgic', narration: 'pro-f', music: 'israeli', humor: 2, elements: ['restore', 'reenact', 'timeline', 'subtitles'], notes: 'חשוב להזכיר את הריקוד של יום שישי', ending: 'סבא וסבתא, תודה שלימדתם אותנו מה זו אהבה.' },
      contact: { name: 'נועה לוי', phone: '050-0000001', email: 'noa@example.com', relation: 'נכד או נכדה', channel: 'whatsapp' },
      pricing: { base: 1390, extras: [{ id: 'song', label: 'שיר מקורי', price: 100 }], total: 1490 }, payment: pay(1490, 16), paidAt: ago(16),
      deadline: U.addDays(T, 9), materialsSubmittedAt: ago(12),
      timeline: tl([[16, 'paid', 'תשלום (דמו) התקבל: ₪1,490', 'system'], [12, 'submitted', 'הלקוח סימן שסיים להעלות חומרים', 'client'], [10, 'status', 'סטטוס עודכן: כתיבת תסריט', 'studio'], [6, 'status', 'סטטוס עודכן: בהפקה', 'studio']]),
      outbox: out([[16, 'whatsapp', 'paid', 'היי נועה, תודה שבחרתם ב־LifeMovie! ההזמנה התקבלה.'], [6, 'whatsapp', 'production', 'הסרט של סבא אבי וסבתא מירי נכנס להפקה!']]),
    });
    docs['studio/ord-r4ch'] = { notes: 'לבקש מהנכדה הקלטה קצרה של סבא צוחק — אם יש.', script: null, tasks: null, seededScript: true };

    // 2 — new, waiting for materials (auto request)
    base('ord-y0s3', 'demo-c2', {
      created: 1, status: 'materials', pkg: 'story',
      event: { type: 'birthday', date: U.addDays(T, 26), venue: 'בבית, בחצר' },
      hero: { name: 'יוסף אברהמי', nickname: 'סבא יוסי', gender: 'm', birthYear: 1946, relation: 'בן או בת', traits: ['חם', 'עקשן', 'סיפורי'] },
      story: { mode: 'free', free: 'אבא נולד בבגדד ועלה לארץ בגיל 5. גדל במעברה ליד רמלה. אוהב שש־בש, פיסטוקים, ולספר על הימים שבהם עבד בנמל.' },
      photos: ph([['portrait', 'youth'], ['farm', ''], ['walk', '']]),
      style: { mood: 'joyful', narration: 'pro-m', music: 'israeli', humor: 3, elements: ['restore', 'timeline'] },
      contact: { name: 'רונית אברהמי', phone: '050-0000002', email: 'ronit@example.com', relation: 'בן או בת', channel: 'whatsapp' },
      pricing: { base: 790, extras: [], total: 790 }, payment: pay(790, 1), paidAt: ago(1), deadline: U.addDays(T, 14),
      requests: { r1: { id: 'r1', at: ago(1), kind: 'photos', text: 'נשמח לעוד תמונות: יש לנו 3, ומומלץ לפחות 14. גם תמונות דהויות או מקופלות מתאימות.', status: 'open', auto: true }, r2: { id: 'r2', at: ago(1), kind: 'story', text: 'ספרו לנו עוד קצת על החיים שלו: כמה משפטים על כל תקופה מספיקים.', status: 'open', auto: true } },
      timeline: tl([[1, 'paid', 'תשלום (דמו) התקבל: ₪790', 'system'], [1, 'auto-request', 'זוהו 2 השלמות חסרות ונשלחה בקשה אוטומטית', 'system']]),
      outbox: out([[1, 'whatsapp', 'paid', 'היי רונית, תודה שבחרתם ב־LifeMovie! ההזמנה התקבלה.'], [1, 'whatsapp', 'materials', 'היי רונית, כדי שהסרט של סבא יוסי יהיה מושלם חסרים לנו כמה פרטים קטנים.']]),
    });

    // 3 — version ready for review
    base('ord-d3vo', 'demo-c3', {
      created: 22, status: 'review', pkg: 'classic',
      event: { type: 'retirement', date: U.addDays(T, 8), venue: 'משרדי החברה' },
      hero: { name: 'דבורה כץ', nickname: 'דבי', gender: 'f', birthYear: 1959, relation: 'עמית לעבודה', traits: ['חרוצה', 'מצחיקה', 'דואגת לכולם'] },
      story: { mode: 'stations', stations: { career: '38 שנה בהנהלת חשבונות. דבי זוכרת את יום ההולדת של כל אחד מ־200 העובדים, ותמיד יש לה שוקולד במגירה.', passions: 'צילום ציפורים בעמק החולה וטיולים עם הכלבה, לולה.' } },
      photos: ph([['party', 'career'], ['walk', 'passions'], ['portrait', 'youth'], ['car', 'youth']]),
      style: { mood: 'joyful', narration: 'pro-m', music: 'upbeat', humor: 3, elements: ['restore', 'greetings', 'subtitles'] },
      contact: { name: 'אורי שלום', phone: '050-0000003', email: 'ori@example.com', relation: 'עמית לעבודה', channel: 'both' },
      pricing: { base: 1390, extras: [], total: 1390 }, payment: pay(1390, 22), paidAt: ago(22), deadline: U.addDays(T, 5), materialsSubmittedAt: ago(19),
      delivery: { current: 'v1', versions: { v1: { id: 'v1', n: 1, at: ago(1), url: 'media/demo/daphna/daphna-720.mp4', name: 'גרסה 1', note: 'גרסה ראשונה — נשמח לשמוע!' } } },
      timeline: tl([[22, 'paid', 'תשלום (דמו) התקבל', 'system'], [15, 'status', 'סטטוס עודכן: בהפקה', 'studio'], [1, 'version', 'הועלתה גרסה 1 לצפייה', 'studio']]),
      outbox: out([[1, 'whatsapp', 'review', 'רגע מרגש: הגרסה הראשונה של הסרט של דבי מוכנה לצפייה.'], [1, 'email', 'review', 'רגע מרגש: הגרסה הראשונה של הסרט של דבי מוכנה לצפייה.']]),
    });

    // 4 — revision requested
    base('ord-h4na', 'demo-c4', {
      created: 30, status: 'revision', pkg: 'premiere', extras: ['minute'], extraMinutes: 2,
      event: { type: 'birthday', date: U.addDays(T, 4), venue: 'מסעדת הנמל' },
      hero: { name: 'חנה ברגר', nickname: 'סבתא חנה', gender: 'f', birthYear: 1936, relation: 'נכד או נכדה', traits: ['אופטימית', 'סקרנית'] },
      story: { mode: 'stations', stations: { childhood: 'נולדה בחיפה, בת בכורה לשישה ילדים.', love: 'הכירה את סבא בשיעור ריקודי עם בטכניון.', family: 'ארבעה ילדים ותריסר נכדים.' } },
      photos: ph([['party', 'love'], ['farm', 'family'], ['portrait', 'love'], ['walk', 'today'], ['car', 'family']]),
      style: { mood: 'moving', narration: 'family', music: 'piano', humor: 1, elements: ['restore', 'reenact', 'greetings'] },
      contact: { name: 'תמר ברגר', phone: '050-0000004', email: 'tamar@example.com', relation: 'נכד או נכדה', channel: 'whatsapp' },
      pricing: { base: 2290, extras: [{ id: 'minute', label: '2 דקות נוספות', price: 300, qty: 2, unit: 150 }], total: 2590 }, payment: pay(2590, 30), paidAt: ago(30), deadline: U.addDays(T, 1), materialsSubmittedAt: ago(26),
      delivery: { current: 'v1', versions: { v1: { id: 'v1', n: 1, at: ago(3), url: 'media/demo/daphna/daphna-720.mp4', name: 'גרסה 1' } } },
      revisions: { x1: { id: 'x1', at: ago(2), text: 'בסצנה של החתונה השם של הדוד כתוב לא נכון: צריך להיות "שמואל" ולא "שמעון". חוץ מזה מושלם!', time: '0:24', status: 'open', version: 'v1' } },
      timeline: tl([[30, 'paid', 'תשלום (דמו) התקבל', 'system'], [3, 'version', 'הועלתה גרסה 1 לצפייה', 'studio'], [2, 'revision', 'הלקוח ביקש תיקון', 'client']]),
    });

    // 5 — delivered last month
    base('ord-av1x', 'demo-c5', {
      created: 48, status: 'delivered', pkg: 'classic',
      event: { type: 'birthday', date: U.addDays(T, -12), venue: '' },
      hero: { name: 'אברהם מזרחי', nickname: 'אבי', gender: 'm', birthYear: 1956, relation: 'בן או בת', traits: ['הרפתקן'] },
      story: { mode: 'free', free: 'אבא, טייס מסוקים לשעבר, שמגדל היום זיתים בגליל.' },
      photos: ph([['car', 'youth'], ['walk', 'today']]),
      style: { mood: 'epic', narration: 'pro-m', music: 'orchestral', humor: 1, elements: ['restore', 'maps'] },
      contact: { name: 'גל מזרחי', phone: '050-0000005', email: 'gal@example.com', relation: 'בן או בת', channel: 'email' },
      pricing: { base: 1390, extras: [], total: 1390 }, payment: pay(1390, 48), paidAt: ago(48), deadline: U.addDays(T, -16), deliveredAt: ago(17),
      delivery: { current: 'v2', approvedAt: ago(17), versions: { v1: { id: 'v1', n: 1, at: ago(21), url: 'media/demo/daphna/daphna-720.mp4', name: 'גרסה 1' }, v2: { id: 'v2', n: 2, at: ago(18), url: 'media/demo/daphna/daphna-720.mp4', name: 'גרסה 2' } } },
      timeline: tl([[48, 'paid', 'תשלום (דמו) התקבל', 'system'], [17, 'approved', 'הלקוח אישר את הסרט', 'client']]),
    });

    // 6 — abandoned draft (follow-up opportunity)
    base('ord-m1kh', 'demo-c6', {
      created: 3, status: 'draft', step: 1, pkg: 'classic',
      event: { type: 'family', date: U.addDays(T, 40) },
      hero: { name: 'מיכאל וסוזן', gender: 'm', relation: 'בן או בת' },
      contact: { name: 'דנה', phone: '050-0000006', channel: 'whatsapp' },
    });

    // 7 — archived
    base('ord-ar7c', 'demo-c7', {
      created: 120, status: 'archived', pkg: 'story', materialsDeletedAt: ago(40),
      event: { type: 'tribute', date: U.addDays(T, -95) },
      hero: { name: 'שרה גולן', gender: 'f', birthYear: 1931, relation: 'נכד או נכדה' },
      contact: { name: 'עידו גולן', phone: '050-0000007', channel: 'whatsapp' },
      pricing: { base: 790, extras: [], total: 790 }, payment: pay(790, 120), paidAt: ago(120), deliveredAt: ago(100), archivedAt: ago(40),
      photos: {}, delivery: { current: 'v1', approvedAt: ago(100), versions: { v1: { id: 'v1', n: 1, at: ago(101), url: 'media/demo/daphna/daphna-720.mp4', name: 'גרסה 1' } } },
    });

    docs['config/main'] = { seeded: true, automation: { notify: true, autoRequests: true, reminders: true }, retentionDays: 60, packages: {}, templates: {} };
    void o1;
    return docs;
  };

  LM.seedLocal = async (db) => {
    const s = await db.doc('config/main').get();
    if (s.exists) return;
    const docs = LM.buildSeed();
    for (const [p, d] of Object.entries(docs)) await db.doc(p).set(d);
  };
})();
