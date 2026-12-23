// The transaction document (terms 1.4: it prevails over the terms) says what the order really includes: no narration in a package
// without it, a song only for an order with the song extra. Run: node tools/deal-doc-test.mjs
import assert from 'node:assert/strict';
import '../worker/catalog-shim.js'; import '../js/catalog.js';
import { dealMail } from '../worker/dealmail.js';
const C = globalThis.LM.C; const host = 'lifemovie.co.il';
const both = (t) => [C.txText(t, host), dealMail(t, host, '').replace(/<[^>]+>/g, ' ')];
for (const s of both({ pkgName: 'סיפור', narration: false, song: false, extras: [] })) { assert.match(s, /אין, הסיפור מסופר בכתוביות/); assert.match(s, /פסקול מקורי/); assert.doesNotMatch(s, /שיר (אישי|מקורי)/); }
for (const s of both({ pkgName: 'קלאסי', narration: true, song: true, extras: ['שיר אישי'] })) { assert.match(s, /בינה מלאכותית/); assert.match(s, /פסקול מקורי ושיר אישי/); }
for (const s of both({ pkgName: 'קלאסי', narration: true, song: false, extras: ['2 דקות נוספות'] })) assert.doesNotMatch(s, /שיר (אישי|מקורי)/);
// a document written before these fields existed, for an order with the song
for (const s of both({ pkgName: 'קלאסי', extras: ['שיר אישי'] })) { assert.match(s, /בינה מלאכותית/); assert.match(s, /ושיר אישי/); }
console.log('deal-doc-test: all passed');
