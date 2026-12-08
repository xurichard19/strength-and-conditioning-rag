/* Shared chrome built from page 07 frame 15 (status time, floating tab bar, chat button, home indicator)
 * and frame 51 (Toast, node 310:2260). Screen modules compose these instead of redrawing them. */
(function () {
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Tab icons: exact vector paths from the Figma "Floating tab bar" (310:317). Coordinates are in the 304x112 SVG box.
  const TABS = [
    { name: 'today', cx: 60, label: 'Today', paths: ['M50.25 46.375L60 38.25L69.75 46.375V56.6667C69.75 56.954 69.6359 57.2295 69.4327 57.4327C69.2295 57.6359 68.954 57.75 68.6667 57.75H63.25V51.25H56.75V57.75H51.3333C51.046 57.75 50.7705 57.6359 50.5673 57.4327C50.3641 57.2295 50.25 56.954 50.25 56.6667V46.375Z'] },
    { name: 'calendar', cx: 121.3, label: 'Calendar', paths: ['M114.258 39.875H128.342C129.837 39.875 131.05 41.0876 131.05 42.5833V55.0417C131.05 56.5374 129.837 57.75 128.342 57.75H114.258C112.763 57.75 111.55 56.5374 111.55 55.0417V42.5833C111.55 41.0876 112.763 39.875 114.258 39.875Z', 'M111.55 45.2917H131.05M116.967 37.7083V42.0417M125.633 37.7083V42.0417'] },
    { name: 'progress', cx: 182.6, label: 'Progress', paths: ['M175.017 56.6667V48M182.6 56.6667V40.4167M190.183 56.6667V51.25'] },
    { name: 'you', cx: 243.9, label: 'You', paths: ['M248.233 43.6667C248.233 46.0599 246.293 48 243.9 48C241.507 48 239.567 46.0599 239.567 43.6667C239.567 41.2734 241.507 39.3333 243.9 39.3333C246.293 39.3333 248.233 41.2734 248.233 43.6667Z', 'M235.233 57.75C236.858 53.4167 240.108 51.25 243.9 51.25C247.692 51.25 250.942 53.4167 252.567 57.75'] },
  ];

  const UI = {
    esc,
    statusBar: (light) => `<p class="status-time${light ? ' light' : ''}">9:41</p>`,
    homeIndicator: (light) => `<div class="home-indicator${light ? ' light' : ''}"></div>`,
    scrollFade: () => '<div class="scroll-fade"></div>',
    /** Small centred page title pinned at the top; content scrolls under a soft fade. fade=false over photos. */
    topTitle: (text, light, fade = true) => `${fade ? '<div class="top-fade"></div>' : ''}<p class="top-title${light ? ' light' : ''}" role="heading" aria-level="1">${esc(text)}</p>`,

    /** Floating tab bar + chat button. active: 'today' | 'calendar' | 'progress' | 'you' */
    tabBar(active) {
      const icons = TABS.map((t) => {
        const on = t.name === active;
        const p = t.paths.map((d) => `<path d="${d}" stroke-width="${on ? 2.6 : 1.95}" stroke-linecap="round" stroke-linejoin="round" stroke="${on ? '#fff' : '#161616'}"/>`).join('');
        let dx = 0;
        if (on) { dx = UI._blobCx == null ? 0 : UI._blobCx - t.cx; UI._blobCx = t.cx; }
        return `${on ? `<circle class="tab-blob" cx="${t.cx}" cy="48" r="24" fill="#161616"${dx ? ` data-dx="${dx.toFixed(1)}"` : ''}/>` : ''}<g${on ? ' class="tab-on"' : ' opacity="0.6"'}>${p}</g>`;
      }).join('');
      const hits = TABS.map((t) => `<button class="tap reset tab-hit" style="left:${t.cx - 28}px" data-act="tab" data-arg="${t.name}" aria-label="${t.label}"${t.name === active ? ' aria-current="page"' : ''}></button>`).join('');
      return `<div class="tabbar"><svg width="304" height="112" viewBox="0 0 304 112" fill="none" overflow="visible">
          <g filter="url(#tabShadow)"><rect x="24" y="16" width="256" height="64" rx="32" fill="white"/>${icons}</g>
          <defs><filter id="tabShadow" x="0" y="0" width="304" height="112" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
            <feFlood flood-opacity="0" result="B"/><feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="A"/>
            <feOffset dy="8"/><feGaussianBlur stdDeviation="12"/><feColorMatrix type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.14 0"/>
            <feBlend mode="normal" in2="B" result="S"/><feBlend mode="normal" in="SourceGraphic" in2="S" result="shape"/></filter></defs></svg>${hits}</div>
        <div class="chat-btn"><button class="tap reset tab-hit" data-act="open-chat" data-morph-color="#fff" aria-label="Ask Arcel" style="overflow:visible"><img src="assets/shared/chat-button.svg" width="112" height="112" alt="" style="position:absolute;left:-24px;top:-16px;max-width:none;pointer-events:none"></button></div>`;
    },

    /** Bottom Back / Next bar for step-by-step pages (onboarding, sport log). Back is a plain label with a caret;
     *  Next is the black pill with a caret. Both stay put while the step pages slide underneath. */
    /** Plan-building loader: the ribbon mark draws itself over a faint copy while a status line steps through what's happening. */
    buildLoader(top, sub) {
      return `<div class="abs build-loader" role="status" aria-label="Building your first week" style="left:0;top:${top}px;width:390px;height:150px">
        <div class="abs" style="left:150px;top:0;width:90px;height:53px">
          <img src="assets/brand/logo-mark-ink.png" alt="" width="90" height="53" class="abs" style="left:0;top:0;opacity:.12">
          <img src="assets/brand/logo-mark-ink.png" alt="" width="90" height="53" class="abs bl-draw" style="left:0;top:0"></div>
        <p class="abs nowrap bl-line" style="left:0;top:76px;width:390px;text-align:center;font-weight:600;font-size:17px;color:#161616">Building your first week…</p>
        ${sub ? `<p class="abs nowrap" style="left:0;top:102px;width:390px;text-align:center;font-size:14px;color:#73706b">${esc(sub)}</p>` : ''}
      </div>`;
    },
    stepBar(back, next) {
      const car = (dir, color) => `<svg width="8" height="14" viewBox="0 0 8 14" fill="none" aria-hidden="true" style="flex:none"><path d="${dir < 0 ? 'M6.8 1.2L1.2 7L6.8 12.8' : 'M1.2 1.2L6.8 7L1.2 12.8'}" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      const attrs = (o) => `data-act="${o.act}"${o.arg != null ? ` data-arg="${esc(o.arg)}"` : ''}${o.id ? ` id="${o.id}"` : ''}${o.disabled ? ' disabled' : ''}`;
      return `<div class="abs step-fixed" style="left:0;top:744px;width:390px;height:64px;z-index:5">
        ${back ? `<button class="tap reset abs" data-step-back ${attrs(back)} style="left:12px;top:4px;height:56px;padding:0 14px;display:flex;align-items:center;gap:9px;font-weight:500;font-size:17px;color:#161616">${car(-1, '#161616')}${esc(back.label || 'Back')}</button>` : ''}
        ${next ? `<button class="tap reset abs step-next" data-step-next ${attrs(next)} style="right:24px;top:4px;min-width:150px;height:56px;padding:0 26px;border-radius:28px;background:#161616;color:#fff;display:flex;align-items:center;justify-content:center;gap:10px;font-weight:500;font-size:17px">${esc(next.label || 'Next')}${car(1, '#fff')}</button>` : ''}
      </div>`;
    },

    /** Toast (Figma 310:2260): dark pill 358x52 at x16 y674, text 15px, "Undo" semibold. */
    toast(text, undo) {
      return `<div role="status" style="position:absolute;left:16px;top:674px;width:358px;height:52px;background:#161616;border-radius:26px;box-shadow:0 6px 18px rgba(0,0,0,0.18);color:#fff;font-size:15px;line-height:20px;white-space:nowrap;overflow:hidden">
        <p style="position:absolute;left:20px;top:16px;width:${undo ? 263 : 318}px;height:20px;overflow:hidden;text-overflow:ellipsis">${esc(text)}</p>
        ${undo ? '<button class="tap reset" data-act="toast-undo" style="position:absolute;left:283px;top:0;width:75px;height:52px;padding-left:16px;font-weight:600;font-size:15px;color:#fff;text-align:left">Undo</button>' : ''}</div>`;
    },
  };

  App.act('open-chat', () => App.go('chat'));
  window.UI = UI;
})();
