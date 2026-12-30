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

  const FORM_WHEELS = {};
  let formLive = null, formGoal = null, formHeld = false; // the form on screen, where it's scrolling to, and whether a finger is down
  const pickWheel = (key, k) => {
    const w = FORM_WHEELS[key]; if (!w || k < 0 || k >= w.n || (k === w.i && w.set)) return false;
    const focused = document.activeElement && document.activeElement.dataset.wheel === key;
    w.pick(k); App.save(); App.render();
    if (focused) { const el = document.querySelector(`#screen [data-wheel="${key}"]`); if (el) el.focus({ preventScroll: true }); }
    return true;
  };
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

    /** One question on a one-screen form. A locked question is faded and can't be used until the ones above it are answered. */
    formSection({ id, title, value = '', locked, body }) {
      return `<section class="fs" data-fs="${id}"${locked ? ' inert data-locked' : ''}><div class="fs-head"><h2>${esc(title)}</h2><span class="fs-value">${value}</span></div>${body}</section>`;
    },
    /** The app's own slider (same as the daily check-in), for a form card: the choice big in the middle, neighbours either side.
     *  options [[value, label]]; value null = not answered yet, so the middle one is faint until it's tapped or moved. */
    formWheel({ key, options, value, start, word = '', label, gap = 48, size = 52, side = 24, on }) {
      const set = value != null; let i = options.findIndex((o) => o[0] === (set ? value : start));
      if (i < 0) i = options.reduce((b, o, k) => (Math.abs(o[0] - value) < Math.abs(options[b][0] - value) ? k : b), 0);
      FORM_WHEELS[key] = { i, set, n: options.length, pick: (k) => on(options[k][0]) };
      App.wheel(key, { axis: 'x', step: gap, scrolls: true, move: (n) => pickWheel(key, FORM_WHEELS[key].i + n) });
      const items = [-2, -1, 0, 1, 2].map((o) => { const v = options[i + o]; if (!v) return ''; const sel = !o; const x = 171 + (Math.abs(o) === 2 ? Math.sign(o) * gap * 1.88 : o * gap);
        return `<button class="tap reset abs nowrap" tabindex="-1" data-act="fw-set" data-arg="${key}|${i + o}" data-glide="${key}:${esc(v[1])}" aria-label="${esc(v[1])}"
          style="left:${x}px;top:0;height:68px;transform:translateX(-50%);font-size:${sel ? size : side}px;line-height:68px;font-weight:${sel ? 600 : 400};color:#161616;opacity:${sel ? (set ? 1 : 0.28) : Math.abs(o) === 1 ? 0.6 : 0.3};min-width:44px;text-align:center">${esc(v[1])}</button>`; }).join('');
      return `<div class="fs-wheel" data-wheel="${key}" role="slider" tabindex="0" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="${options.length - 1}" aria-valuenow="${i}" aria-valuetext="${set ? esc(`${options[i][1]} ${word}`) : 'Not set'}">${items}
        ${word ? `<p class="abs nowrap" data-glide="${key}w:${esc(word)}" style="left:0;top:68px;width:342px;text-align:center;font-size:15px;line-height:20px;color:#55524c;pointer-events:none">${esc(word)}</p>` : ''}
        <img class="abs" src="assets/sport/selected-indicator.svg" alt="" style="left:168px;top:98px;width:6px;height:6px"></div>`;
    },
    /** Which questions are locked: everything after the first unanswered one. */
    formLocks(order, answered) { let open = true; const out = {}; order.forEach((k) => { out[k] = !open; if (!answered(k)) open = false; }); return out; },
    /** Runs the one-at-a-time scroll. box remembers how far the athlete has got; ids is the order; at opens on one question. */
    formMount(root, { box, ids, answered, at }) {
      const sc = root.querySelector('.scroll'); const list = sc.querySelector('.fs-list'); const cards = [...list.querySelectorAll('.fs')]; const LINE = 262;
      const target = (c) => Math.max(0, Math.min(c.offsetTop + c.offsetHeight / 2 - LINE, c.offsetTop - 24)); // a tall card lines up by its top
      const limit = () => { const k = ids.findIndex((id) => !answered(id)); return k < 0 ? ids.length - 1 : k; }; // can't get past an open question
      const near = () => { let b = 0; cards.forEach((c, k) => { if (Math.abs(sc.scrollTop - target(c)) < Math.abs(sc.scrollTop - target(cards[b]))) b = k; }); return Math.min(b, limit()); };
      let kept = at == null && box.focus != null ? ids.indexOf(box.focus) : -1; if (kept > limit()) kept = -1; // a redraw (opening the calendar, say) stays on the same question
      const paint = () => { const f = kept >= 0 ? kept : near(); box.focus = ids[f]; box.seen = Math.max(box.seen || 0, f); cards.forEach((c, k) => { c.classList.toggle('on', k === f); c.classList.toggle('done', k !== f && k <= box.seen && k <= limit() && answered(ids[k])); }); };
      let raf = 0, timer = 0; const stop = () => { cancelAnimationFrame(raf); raf = 0; };
      const glideTo = (k) => { kept = -1; stop(); clearTimeout(timer); App.stopScroll(sc); const c = cards[Math.max(0, Math.min(k, limit()))]; const from = sc.scrollTop, d = target(c) - from; if (Math.abs(d) < 1.5) { formGoal = null; return; }
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) { sc.scrollTop = from + d; formGoal = null; return; }
        const t0 = performance.now(); const tick = (now) => { if (!sc.isConnected) return; const x = Math.max(0, Math.min(1, (now - t0) / 460)); sc.scrollTop = from + d * (1 - Math.pow(1 - x, 3)); if (x < 1) raf = requestAnimationFrame(tick); else { raf = 0; formGoal = null; } };
        raf = requestAnimationFrame(tick); };
      const settle = () => { clearTimeout(timer); timer = setTimeout(() => { if (!sc.isConnected || raf) return; if (formHeld || App._sliding) return settle(); glideTo(near()); }, 170); };
      if (at != null) { box.seen = ids.length; sc.scrollTop = target(cards[Math.max(0, ids.indexOf(at))]); }
      paint(); formLive = { paint, free: () => { kept = -1; stop(); formGoal = null; settle(); } };
      requestAnimationFrame(() => list.classList.add('live'));
      sc.addEventListener('scroll', () => {
        const end = target(cards[limit()]) + 36; if (!raf && sc.scrollTop > end + 1) { App.stopScroll(sc); sc.scrollTop = end; } // a little give, then it stops at the open question
        paint(); if (!raf) settle(); }, { passive: true });
      sc.addEventListener('click', (e) => { // a blurred card comes into focus when it's tapped
        const k = cards.findIndex((c) => { const r = c.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom && e.clientX >= r.left && e.clientX <= r.right; });
        if (k >= 0 && !cards[k].matches('.on,.done')) glideTo(k); });
      sc.addEventListener('focusin', (e) => { const k = cards.indexOf(e.target.closest('.fs')); if (k >= 0 && !cards[k].matches('.on') && e.target.matches(':focus-visible')) glideTo(k); });
      // a one-tap answer moves on by itself, the first time through
      if (formGoal && formGoal.after != null) { const k = ids.indexOf(formGoal.after) + 1; formGoal = k > 0 && k < ids.length && k > box.seen ? { to: ids[k] } : null; }
      if (formGoal && formGoal.to != null && ids.includes(formGoal.to)) { const k = ids.indexOf(formGoal.to); setTimeout(() => { if (sc.isConnected && formGoal) glideTo(k); }, 220); } else if (kept >= 0) { const k = kept; setTimeout(() => { if (sc.isConnected && kept === k && !formHeld) glideTo(k); else if (sc.isConnected) settle(); }, 60); } else settle();
    },
    formNext(id) { formGoal = { after: id }; },
    formPaint() { if (formLive) formLive.paint(); },

    /** Toast (Figma 310:2260): dark pill 358x52 at x16 y674, text 15px, "Undo" semibold. */
    toast(text, undo) {
      return `<div role="status" style="position:absolute;left:16px;top:674px;width:358px;height:52px;background:#161616;border-radius:26px;box-shadow:0 6px 18px rgba(0,0,0,0.18);color:#fff;font-size:15px;line-height:20px;white-space:nowrap;overflow:hidden">
        <p style="position:absolute;left:20px;top:16px;width:${undo ? 263 : 318}px;height:20px;overflow:hidden;text-overflow:ellipsis">${esc(text)}</p>
        ${undo ? '<button class="tap reset" data-act="toast-undo" style="position:absolute;left:283px;top:0;width:75px;height:52px;padding-left:16px;font-weight:600;font-size:15px;color:#fff;text-align:left">Undo</button>' : ''}</div>`;
    },
  };

  App.act('fw-set', (arg) => { const [key, k] = arg.split('|'); pickWheel(key, +k); });
  document.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('.fs-wheel'); if (!el) return; const w = FORM_WHEELS[el.dataset.wheel];
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; const enter = e.key === 'Enter' || e.key === ' ';
    if (d || enter) { e.preventDefault(); pickWheel(el.dataset.wheel, w.i + (d || 0)); }
  });
  const hold = (on) => () => { formHeld = on; if (on && formLive) formLive.free(); };
  document.addEventListener('pointerdown', hold(true), true); document.addEventListener('touchstart', hold(true), { capture: true, passive: true });
  document.addEventListener('pointerup', hold(false), true); document.addEventListener('touchend', hold(false), true); document.addEventListener('touchcancel', hold(false), true);
  document.addEventListener('pointercancel', (e) => { if (e.pointerType === 'mouse') formHeld = false; }, true);
  document.addEventListener('wheel', () => { if (formLive) formLive.free(); }, { capture: true, passive: true });

  App.act('open-chat', () => App.go('chat'));
  window.UI = UI;
})();
