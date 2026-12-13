/*
 * signature.js — "Crafted by Basit" credit for browser extensions.
 * © Basit. Self-contained: the logo is embedded, no other files needed.
 *
 * Usage (load this file before your own scripts):
 *   BASIT_SIGNATURE.badge(document, { theme: 'dark' | 'light', size: 'sm' | 'md' })
 *       → returns an element to place in a header / footer / panel
 *   BASIT_SIGNATURE.mountFooter(document.body, { theme })
 *       → appends a centred footer row with the badge (handy for popups)
 *   BASIT_SIGNATURE.showCard()      → opens the animated credit card
 *   BASIT_SIGNATURE.hook(element)   → 5 quick clicks on element open the card
 *   <div data-basit-credit></div>    → filled with the badge automatically
 *       (optional data-theme="dark|light", data-size="md"; default picks the
 *        theme from the background colour behind the placeholder)
 * A styled credit line is also printed once in the DevTools console.
 */
(function attachBasitSignature(root) {
  'use strict';
  if (root.BASIT_SIGNATURE) return;

  const NAME = 'Basit';
  const ROLE = 'Chrome Extension Developer';
  const TAG = 'Crafted by ' + NAME;
  const LOGO = 'data:image/webp;base64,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';
  const EASE = 'cubic-bezier(.16,1,.3,1)';

  function manifest() {
    try { return root.chrome?.runtime?.getManifest?.() || {}; } catch (_) { return {}; }
  }

  /* ── Console ─────────────────────────────────────────────── */
  let printed = false;
  function printConsole() {
    if (printed || typeof console === 'undefined') return;
    printed = true;
    const m = manifest();
    try {
      console.log(
        '%c %c' + TAG + '%c' + (m.name ? '  ' + m.name + (m.version ? ' v' + m.version : '') : ''),
        'padding:14px;margin-right:8px;border-radius:50%;background:url(' + LOGO + ') center/cover no-repeat;box-shadow:0 0 0 2px #22d3ee;',
        'color:#e2e8f0;background:linear-gradient(90deg,#0f172a,#1e293b);padding:6px 12px;border-radius:8px 0 0 8px;font:600 12px/1.4 system-ui,sans-serif;',
        'color:#94a3b8;background:#0f172a;padding:6px 12px 6px 0;border-radius:0 8px 8px 0;font:500 11px/1.4 system-ui,sans-serif;'
      );
    } catch (_) {}
  }

  /* ── Shared styles ───────────────────────────────────────── */
  const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const MOTION_OFF = '@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation:none!important;transition:none!important}}';

  const BADGE_CSS = `
    :host { display: inline-flex; vertical-align: middle; line-height: 1; }
    .b {
      --fg: #e2e8f0; --muted: #94a3b8; --bg: rgba(15,23,42,.72); --line: rgba(148,163,184,.22); --ring-gap: #0f172a;
      display: inline-flex; align-items: center; gap: 7px;
      height: 24px; padding: 0 11px 0 3px; border-radius: 999px;
      background: var(--bg); border: 1px solid var(--line);
      font: 500 11px/1 ${FONT}; color: var(--muted); letter-spacing: .01em;
      cursor: pointer; user-select: none; white-space: nowrap;
      -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
      transition: transform .3s ${EASE}, box-shadow .3s ${EASE}, border-color .3s ${EASE};
      animation: enter .7s ${EASE} .25s both;
    }
    .b.light { --fg: #0f172a; --muted: #64748b; --bg: #ffffff; --line: #e2e8f0; --ring-gap: #ffffff; box-shadow: 0 1px 2px rgba(15,23,42,.06); }
    .b.md { height: 28px; gap: 8px; padding-right: 13px; font-size: 12px; }
    .b:hover { transform: translateY(-1px); border-color: rgba(34,211,238,.55); box-shadow: 0 8px 22px -10px rgba(34,211,238,.55); }
    .b:focus-visible { outline: 2px solid #22d3ee; outline-offset: 2px; }
    .av { position: relative; width: 18px; height: 18px; flex: none; }
    .md .av { width: 22px; height: 22px; }
    .av::before {
      content: ''; position: absolute; inset: -1.5px; border-radius: 50%;
      background: conic-gradient(from 0deg, #22d3ee, #818cf8, #e879f9, #22d3ee);
      animation: spin 6s linear infinite;
    }
    .av img { position: relative; display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; box-shadow: 0 0 0 1.5px var(--ring-gap); }
    .n {
      font-weight: 700; color: var(--fg);
      background: linear-gradient(100deg, var(--fg) 0 42%, #22d3ee 50%, var(--fg) 58% 100%);
      background-size: 260% 100%; background-position: 100% 0;
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: shine 6s ease-in-out 1.2s infinite;
    }
    @keyframes spin  { to { transform: rotate(360deg); } }
    @keyframes shine { 0%, 70% { background-position: 100% 0; } 100% { background-position: 0% 0; } }
    @keyframes enter { from { opacity: 0; transform: translateY(4px) scale(.97); } }
    ${MOTION_OFF}
  `;

  const CARD_CSS = `
    :host { all: initial; }
    .ov {
      position: fixed; inset: 0; z-index: 2147483647;
      display: grid; place-items: center; padding: 16px;
      background: rgba(2,6,23,.55); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
      font-family: ${FONT}; animation: fade .3s ease both;
    }
    .ov.out { animation: fadeOut .22s ease both; }
    .c {
      position: relative; width: 300px; max-width: 100%; padding: 30px 24px 20px; box-sizing: border-box;
      border-radius: 20px; text-align: center; color: #e2e8f0;
      background: radial-gradient(120% 80% at 50% 0%, rgba(34,211,238,.10), transparent 60%), linear-gradient(180deg, #0f172a, #0b1120);
      border: 1px solid rgba(148,163,184,.18);
      box-shadow: 0 30px 80px -20px rgba(0,0,0,.7), inset 0 1px 0 rgba(255,255,255,.04);
      animation: pop .5s ${EASE} both; overflow: hidden;
    }
    .ov.out .c { animation: popOut .22s ease both; }
    .c::before {
      content: ''; position: absolute; left: 0; right: 0; top: 0; height: 2px;
      background: linear-gradient(90deg, transparent, #22d3ee, #818cf8, #e879f9, transparent);
      background-size: 200% 100%; animation: flow 4s linear infinite;
    }
    .x {
      position: absolute; top: 10px; right: 10px; width: 28px; height: 28px; border-radius: 8px;
      border: 0; background: transparent; color: #64748b; font-size: 18px; line-height: 1; cursor: pointer;
      transition: background .2s, color .2s;
    }
    .x:hover { background: rgba(148,163,184,.12); color: #e2e8f0; }
    .av { position: relative; isolation: isolate; width: 84px; height: 84px; margin: 0 auto 16px; animation: rise .6s ${EASE} .08s both; }
    .av::before {
      content: ''; position: absolute; inset: -3px; border-radius: 50%;
      background: conic-gradient(from 0deg, #22d3ee, #818cf8, #e879f9, #22d3ee); animation: spin 5s linear infinite;
    }
    .av::after {
      content: ''; position: absolute; inset: -10px; border-radius: 50%;
      background: radial-gradient(circle, rgba(34,211,238,.35), transparent 70%); animation: pulse 3s ease-in-out infinite; z-index: -1;
    }
    .av img { position: relative; display: block; width: 100%; height: 100%; border-radius: 50%; object-fit: cover; box-shadow: 0 0 0 3px #0f172a; }
    .name {
      margin: 0; font-size: 24px; font-weight: 800; letter-spacing: -.02em;
      background: linear-gradient(90deg, #f8fafc, #67e8f9 45%, #c4b5fd 70%, #f8fafc);
      background-size: 200% 100%; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
      animation: rise .6s ${EASE} .14s both, flow 6s linear 1s infinite;
    }
    .role { margin-top: 4px; color: #94a3b8; font-size: 12.5px; font-weight: 500; animation: rise .6s ${EASE} .2s both; }
    .sep { height: 1px; margin: 18px 0 14px; background: linear-gradient(90deg, transparent, rgba(148,163,184,.25), transparent); }
    .prod { display: inline-flex; align-items: center; gap: 8px; color: #cbd5e1; font-size: 12px; font-weight: 600; animation: rise .6s ${EASE} .26s both; }
    .ver { padding: 3px 7px; border-radius: 6px; background: rgba(34,211,238,.12); color: #67e8f9; font-size: 10.5px; font-weight: 700; }
    .copy { margin-top: 14px; color: #475569; font-size: 10.5px; letter-spacing: .02em; animation: rise .6s ${EASE} .32s both; }
    @keyframes fade    { from { opacity: 0; } }
    @keyframes fadeOut { to   { opacity: 0; } }
    @keyframes pop     { from { opacity: 0; transform: translateY(14px) scale(.94); } }
    @keyframes popOut  { to   { opacity: 0; transform: translateY(6px) scale(.97); } }
    @keyframes rise    { from { opacity: 0; transform: translateY(8px); } }
    @keyframes spin    { to { transform: rotate(360deg); } }
    @keyframes pulse   { 0%, 100% { opacity: .55; transform: scale(.96); } 50% { opacity: 1; transform: scale(1.04); } }
    @keyframes flow    { to { background-position: -200% 0; } }
    ${MOTION_OFF}
  `;

  /* ── Credit card ─────────────────────────────────────────── */
  let openCard = null;
  function closeCard() {
    if (!openCard) return;
    const { host, ov, onKey } = openCard;
    openCard = null;
    root.removeEventListener?.('keydown', onKey, true);
    ov.classList.add('out');
    setTimeout(() => host.remove(), 230);
  }

  function showCard(container) {
    if (openCard) { closeCard(); return; }
    const doc = root.document;
    if (!doc) return;
    const host = doc.createElement('span');
    host.setAttribute('data-basit-card', '');
    const shadow = host.attachShadow({ mode: 'open' });
    const m = manifest();
    const year = new Date().getFullYear();
    shadow.innerHTML = `<style>${CARD_CSS}</style>
      <div class="ov" role="dialog" aria-modal="true" aria-label="${TAG}">
        <div class="c">
          <button class="x" type="button" aria-label="Close">×</button>
          <div class="av"><img alt="${NAME}" src="${LOGO}"></div>
          <h2 class="name">${NAME}</h2>
          <div class="role">${ROLE}</div>
          <div class="sep"></div>
          <div class="prod"><span class="pn"></span><span class="ver"></span></div>
          <div class="copy">© ${year} ${NAME} · All rights reserved</div>
        </div>
      </div>`;
    const pn = shadow.querySelector('.pn');
    const ver = shadow.querySelector('.ver');
    pn.textContent = m.name || '';
    if (m.version) ver.textContent = 'v' + m.version; else ver.remove();
    if (!m.name && !m.version) shadow.querySelector('.prod').remove();
    const ov = shadow.querySelector('.ov');
    ov.addEventListener('click', event => { if (event.target === ov) closeCard(); });
    shadow.querySelector('.x').addEventListener('click', closeCard);
    const onKey = event => { if (event.key === 'Escape') closeCard(); };
    root.addEventListener?.('keydown', onKey, true);
    (container && container.appendChild ? container : (doc.body || doc.documentElement)).appendChild(host);
    openCard = { host, ov, onKey };
    shadow.querySelector('.x').focus({ preventScroll: true });
  }

  /* ── Badge ───────────────────────────────────────────────── */
  function badge(doc, opts) {
    doc = doc || root.document;
    const options = opts || {};
    const host = doc.createElement('span');
    host.setAttribute('data-author', NAME);
    host.setAttribute('data-basit-badge', '');
    const shadow = host.attachShadow({ mode: 'open' });
    const theme = options.theme === 'light' ? ' light' : '';
    const size = options.size === 'md' ? ' md' : '';
    shadow.innerHTML = `<style>${BADGE_CSS}</style>
      <span class="b${theme}${size}" role="button" tabindex="0" title="${TAG}">
        <span class="av"><img alt="" src="${LOGO}"></span>
        <span>Crafted by <span class="n">${NAME}</span></span>
      </span>`;
    const button = shadow.querySelector('.b');
    const open = event => { event.stopPropagation(); event.preventDefault(); showCard(options.container); };
    button.addEventListener('click', open);
    button.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') open(event); });
    return host;
  }

  /** Centred footer row with the badge — for popups / option pages. */
  function mountFooter(parent, opts) {
    const doc = (parent && parent.ownerDocument) || root.document;
    if (!doc) return null;
    const row = doc.createElement('div');
    row.setAttribute('data-basit-footer', '');
    row.style.cssText = 'display:flex;justify-content:center;align-items:center;padding:10px 0 8px;';
    row.appendChild(badge(doc, opts));
    (parent || doc.body).appendChild(row);
    return row;
  }

  /** Hidden trigger: 5 quick clicks on `element` open the credit card. */
  function hook(element, container) {
    if (!element || element.__basitHooked) return;
    element.__basitHooked = true;
    try { element.setAttribute('data-author', NAME); } catch (_) {}
    let clicks = 0;
    let timer = null;
    element.addEventListener('click', () => {
      clicks += 1;
      clearTimeout(timer);
      timer = setTimeout(() => { clicks = 0; }, 1200);
      if (clicks >= 5) { clicks = 0; showCard(container); }
    });
  }

  /* ── Auto-mount for HTML pages (popups, side panels, options) ── */
  function isLightBehind(el) {
    const view = el.ownerDocument && el.ownerDocument.defaultView;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const match = (view.getComputedStyle(node).backgroundColor || '').match(/[\d.]+/g);
      if (!match) continue;
      const [r, g, b, a = 1] = match.map(Number);
      if (a < 0.5) continue;
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55;
    }
    const scheme = view.matchMedia && view.matchMedia('(prefers-color-scheme: light)').matches;
    return Boolean(scheme);
  }

  function autoMount(doc) {
    doc = doc || root.document;
    if (!doc || !doc.querySelectorAll) return;
    doc.querySelectorAll('[data-basit-credit]').forEach(slot => {
      if (slot.__basitMounted) return;
      slot.__basitMounted = true;
      if (!slot.getAttribute('style')) slot.style.cssText = 'display:flex;justify-content:center;align-items:center;padding:10px 0 8px;';
      const wanted = slot.getAttribute('data-theme');
      const theme = wanted === 'light' || wanted === 'dark' ? wanted : (isLightBehind(slot) ? 'light' : 'dark');
      slot.appendChild(badge(doc, { theme, size: slot.getAttribute('data-size') || 'sm' }));
    });
  }

  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => autoMount(), { once: true });
    else autoMount();
  }

  root.BASIT_SIGNATURE = Object.freeze({ name: NAME, tag: TAG, logo: LOGO, printConsole, badge, mountFooter, autoMount, showCard, hook });
  printConsole();
})(typeof self !== 'undefined' ? self : globalThis);
