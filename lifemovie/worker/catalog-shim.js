// js/catalog.js is written for the page (it sets window.LM.C). The worker loads the same file so the price is
// computed from the same list; this module runs first and gives it a `window`.
if (!globalThis.window) globalThis.window = globalThis;
