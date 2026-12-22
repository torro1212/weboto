/* LifeMovie — UI helpers: icons, toast, modal, routing, render scheduling */
window.LM = window.LM || {};
(() => {
  const P = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>', heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    people: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M15 14.5c3 0 6 1.8 6 5"/>',
    brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>', star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>', check: '<path d="M5 12l5 5L20 7"/>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', pause: '<path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor"/>', download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/>',
    left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>', doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>', bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    chat: '<path d="M4 5h16v11H8l-4 4z"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    wand: '<path d="M4 20L16 8M14 6l4 4M18 3v3M21 6h-3M9 3v2M10 4H8"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v11h14V9M10 13h4"/>', dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>', copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', up: '<path d="M18 15l-6-6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>', send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>', back: '<path d="M9 18l6-6-6-6"/>',
  };
  const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

  const ui = { ic };
  const $ = (s, r = document) => r.querySelector(s);
  ui.$ = $; ui.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  ui.toast = (msg, kind = 'ok') => {
    let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    while (box.children.length >= 2) box.firstElementChild.remove();
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.innerHTML = ic(kind === 'err' ? 'x' : 'check') + '<span></span>'; t.querySelector('span').textContent = msg;
    box.appendChild(t); setTimeout(() => t.remove(), kind === 'err' ? 8000 : 4000);
  };

  // modal dialog: named by its title, focus moves in and stays in (Tab cycles), the page behind is inert,
  // Escape / the close button close it and focus returns to what opened it
  let mSeq = 0;
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),video[controls],[tabindex]:not([tabindex="-1"])';
  ui.modal = (html, { wide = false, dark = false, onClose, label } = {}) => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    const id = 'mdl-' + (++mSeq);
    bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${dark ? 'dark' : ''}" role="dialog" aria-modal="true" aria-labelledby="${id}-t">${html}</div>`;
    const dlg = bg.firstElementChild;
    const title = dlg.querySelector('.mh h2, .mh h3, .mh b, h2, h3');
    if (title) title.id = id + '-t'; else { dlg.removeAttribute('aria-labelledby'); dlg.setAttribute('aria-label', label || 'חלון'); }
    const prev = document.activeElement;
    const prevSig = ui.focusSig(prev);
    const behind = Array.from(document.body.children).filter((c) => !c.classList.contains('toasts') && !c.inert);
    behind.forEach((c) => { c.inert = true; });
    const close = () => {
      if (!bg.isConnected) return;
      bg.remove(); behind.forEach((c) => { c.inert = false; }); document.removeEventListener('keydown', key, true); onClose && onClose();
      setTimeout(() => { const back = prev && prev.isConnected ? prev : ui.findBySig(prevSig); try { (back || ui.mainHeading())?.focus(); } catch (e) {} }, 0);
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = Array.from(dlg.querySelectorAll(FOCUSABLE)).filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (!dlg.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(bg);
    const f = dlg.querySelector('input,textarea,select,button:not([data-close]),a[href]') || dlg.querySelector('[data-close]'); setTimeout(() => f && f.focus(), 30);
    return { el: dlg, close };
  };
  ui.confirm = (title, text, okLabel = 'אישור', danger = false, cancelLabel = 'ביטול') => new Promise((res) => {
    const m = ui.modal(`<div class="mh"><h2></h2><button class="icon-btn" data-close aria-label="סגירה">${ic('x')}</button></div><p class="muted"></p><div class="row" style="margin-top:20px;justify-content:flex-end"><button class="btn ghost" data-close data-cancel></button><button class="btn ${danger ? 'danger' : ''}" data-ok></button></div>`, { onClose: () => res(false) });
    m.el.querySelector('[data-cancel]').textContent = cancelLabel; m.el.querySelector('h2').textContent = title; m.el.querySelector('p').textContent = text; m.el.querySelector('[data-ok]').textContent = okLabel;
    m.el.querySelector('[data-ok]').onclick = () => { res(true); m.close(); };
  });
  ui.video = (url, title, start, poster, onClose) => {
    const m = ui.modal(`<div class="mh"><b></b><button class="icon-btn" data-close aria-label="סגירה" style="background:transparent;color:#fff;border-color:rgba(255,255,255,.25)">${ic('x')}</button></div><video controls playsinline autoplay style="width:100%;aspect-ratio:16/9;background:#000"></video>`, { wide: true, dark: true, onClose });
    m.el.querySelector('b').textContent = title || ''; const v = m.el.querySelector('video'); if (poster) v.poster = poster; else if (/daphna-/.test(url)) v.poster = 'media/demo/daphna/poster.jpg'; else if (/maya-/.test(url)) v.poster = 'media/demo/maya/poster.jpg'; v.src = start ? url + '#t=' + start : url; if (start) { const seek = () => { if (Math.abs(v.currentTime - start) > 1.5) { try { v.currentTime = start; } catch (e) {} } }; v.addEventListener('loadedmetadata', seek, { once: true }); v.addEventListener('canplay', seek, { once: true }); }
    return m;
  };
  // focus that survives re-renders: views repaint with innerHTML, which would drop keyboard focus on <body>
  ui.focusSig = (e) => {
    if (!e || e === document.body || !e.tagName) return null;
    const data = Array.from(e.attributes).filter((a) => a.name.startsWith('data-') || a.name === 'id' || a.name === 'href' || a.name === 'for').map((a) => [a.name, a.value]);
    return { tag: e.tagName, data, text: (e.textContent || '').trim().slice(0, 40) };
  };
  ui.findBySig = (sig) => {
    if (!sig) return null;
    const idA = sig.data.find((a) => a[0] === 'id'); if (idA) { const x = document.getElementById(idA[1]); if (x) return x; }
    if (!sig.data.length) return null;
    const sel = sig.tag.toLowerCase() + sig.data.map(([k, v]) => `[${k}="${CSS.escape(v)}"]`).join('');
    const c = Array.from(document.querySelectorAll(sel)); return c.find((x) => (x.textContent || '').trim().slice(0, 40) === sig.text) || c[0] || null;
  };
  ui.mainHeading = () => { const h = document.querySelector('[role=dialog] h2, main h1, h1'); if (h && !h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); return h; };
  let lastSig = null, lastEl = null;
  document.addEventListener('focusin', (e) => { if (e.target.closest && e.target.closest('#app')) { lastEl = e.target; lastSig = ui.focusSig(e.target); } });
  new MutationObserver(() => {
    if (!lastEl || lastEl.isConnected) return;
    const a = document.activeElement; if (a && a !== document.body) return;
    const n = ui.findBySig(lastSig); lastEl = null;
    if (n && n.offsetParent !== null) { try { n.focus({ preventScroll: true }); } catch (e) {} }
  }).observe(document.documentElement, { childList: true, subtree: true });
  // a file-picker button (<span role="button" data-for="inputId">) opens its hidden <input type=file>
  // on click, Enter and Space, like a native button
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-for][role=button]'); if (!b) return;
    const inp = document.getElementById(b.dataset.for); if (inp) inp.click();
  });
  document.addEventListener('keydown', (e) => {
    const b = e.target.closest && e.target.closest('[data-for][role=button]');
    if (b && e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); }
  });
  // skip link: focus <main> without touching the hash router
  document.addEventListener('click', (e) => {
    const s = e.target.closest && e.target.closest('.skip-link'); if (!s) return;
    e.preventDefault(); const m = document.querySelector('[role=dialog]') ? null : document.querySelector('main');
    if (m) { if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1'); m.focus(); }
  });
  ui.copy = async (text) => { try { await navigator.clipboard.writeText(text); ui.toast('הועתק'); } catch (e) { ui.toast('ההעתקה נחסמה בדפדפן — סמנו והעתיקו ידנית', 'err'); } };

  // render scheduling: never clobber what the user is typing
  let pending = null;
  const editing = () => { const a = document.activeElement; return a && a.matches && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select') && a.closest('#app'); };
  ui.schedule = (fn) => { if (editing()) { pending = fn; return; } fn(); };
  document.addEventListener('focusout', () => setTimeout(() => { if (pending && !editing()) { const f = pending; pending = null; f(); } }, 120));

  ui.status = (st) => { const s = LM.C.status[st] || { label: st, tone: 'mute' }; return `<span class="badge ${s.tone}">${LM.U.esc(s.label)}</span>`; };
  ui.img = (url, alt = '', cls = '') => { const u = LM.U.safeUrl(url); return u ? `<img src="${LM.U.esc(u)}" alt="${LM.U.esc(alt)}" class="${cls}" loading="lazy">` : ''; };

  LM.ui = ui;
  ui.centerTab = (el) => { if (!el) return; const p = el.parentElement; const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect(); p.scrollLeft += (r.left + r.width / 2) - (pr.left + pr.width / 2); };
  LM.state = { cfg: {}, mine: [], all: [], mineLoaded: false, allLoaded: false };
})();
