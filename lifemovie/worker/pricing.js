/* The order's price, computed on the server from the same catalog the page uses (js/catalog.js) and the studio's
 * overrides in config/main. Mirrors LM.pricing / LM.pkg / LM.extraUnit in js/services.js: keep the two in step. */
import './catalog-shim.js';
import '../js/catalog.js';

const C = globalThis.LM.C;

export const pkgOf = (id, cfg) => {
  const p = C.packages.find((x) => x.id === id); if (!p) return null;
  const o = cfg && cfg.packages && cfg.packages[id];
  return o ? { ...p, ...o } : p;
};
const extraUnit = (e, cfg) => { const p = cfg && cfg.extraPrices && cfg.extraPrices[e.id]; return p != null ? +p : e.price; };

export function priceOf(order, cfg) {
  const pk = pkgOf(order.pkg, cfg);
  const base = pk ? +pk.price || 0 : 0;
  const allowed = C.extrasFor(order);
  const extras = (order.extras || []).map((id) => {
    const e = allowed.find((x) => x.id === id); if (!e) return null;
    const unit = extraUnit(e, cfg);
    if (!e.max) return { id, label: e.label, price: unit };
    const qty = C.qtyOf(order, id);
    return qty ? { id, label: e.qtyLabel(qty), price: unit * qty, qty, unit } : null;
  }).filter(Boolean);
  return { base, extras, total: base + extras.reduce((a, e) => a + e.price, 0), pkgName: pk ? pk.name : '' };
}
