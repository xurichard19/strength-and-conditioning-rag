/* Workout flow — page 07 frames 27–46 (310:793 … 310:2085).
 * Routes: workout-overview {iso} · already-did {iso} · workout-log {iso} · workout-saved {iso}
 * Overlays: workout-add · workout-note · workout-swap · workout-finish · workout-set-sheet
 * State: the workout item from App.workoutOf(iso) (status / sets / notes / order) and App.s.session
 *   session = { iso, exIndex, startedAt, restUntil, rest: { ei, si, total } | null }
 */
(function () {
  const { esc } = UI;
  const F = App.fmt;
  const A = 'assets/workout/';

  // ---------- local styles ----------
  const css = `
  .wk-dark{position:absolute;border-radius:30px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,.08);background-image:linear-gradient(134.06deg,#333 14.286%,#080808 85.714%);color:#fff}
  button.wk-step,.wk-step{position:absolute;width:56px;height:56px;border-radius:28px;background:rgba(255,255,255,.14);color:#fff;font-size:28px;display:flex;align-items:center;justify-content:center}
  .wk-pill{position:absolute;display:flex;align-items:center;justify-content:center;font-weight:500}
  button.wk-white-btn{position:absolute;background:#fff;color:#161616;border-radius:28px;font-size:17px;font-weight:500;display:flex;align-items:center;justify-content:center}
  button.wk-black-btn{position:absolute;background:#161616;color:#fff;border-radius:30px;font-size:17px;font-weight:500;display:flex;align-items:center;justify-content:center}
  button.wk-grey-btn{position:absolute;background:#e6e4e0;color:#161616;border-radius:24px;font-size:15px;font-weight:500}
  .wk-line{position:absolute;height:1px;display:block}
  .wk-sheet{z-index:101;position:absolute;left:0;width:390px;background:#fff;border-radius:28px 28px 0 0;overflow:hidden}
  .wk-dim{position:absolute;inset:0;z-index:100}
  .wk-pop,.sheet-wrap .wk-dark{z-index:101}
  .wk-reorder [data-row]{touch-action:none;cursor:grab}
  .wk-note textarea{border:0;outline:0;resize:none;background:transparent;font-size:17px;line-height:22px;color:#161616;padding:0}
  .wk-chipsel{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
  .wk-search{border:0;outline:0;background:transparent;font-size:15px;color:#161616}
  .wk-search::placeholder{color:#73706b}
  `;
  const styleEl = document.createElement('style'); styleEl.textContent = css; document.head.appendChild(styleEl);

  // ---------- small helpers ----------
  const P = (x, y, size, weight, color, text, extra = '') => `<p class="abs nowrap" style="left:${x}px;top:${y}px;font-size:${size}px;font-weight:${weight};color:${color};${extra}">${text}</p>`;
  const PR = (right, y, size, weight, color, text, extra = '') => `<p class="abs nowrap" style="right:${390 - right}px;top:${y}px;font-size:${size}px;font-weight:${weight};color:${color};text-align:right;${extra}">${text}</p>`;
  const PC = (cx, w, y, size, weight, color, text, extra = '') => `<p class="abs nowrap" style="left:${cx - w / 2}px;width:${w}px;top:${y}px;font-size:${size}px;font-weight:${weight};color:${color};text-align:center;${extra}">${text}</p>`;
  const line = (x, y, w, file = 'line.svg') => `<img class="wk-line" src="${A}${file}" alt="" style="left:${x}px;top:${y - 1}px;width:${w}px">`;
  const img = (file, x, y, extra = '') => `<img class="abs" src="${A}${file}" alt="" style="left:${x}px;top:${y}px;${extra}">`;
  const plus = (x, y, color) => `<span class="abs" style="left:${x}px;top:${y + 5}px;width:12px;height:2px;border-radius:1px;background:${color}"></span><span class="abs" style="left:${x + 5}px;top:${y}px;width:2px;height:12px;border-radius:1px;background:${color}"></span>`;

  const nowIso = () => new Date().toISOString();
  // e.pair = a dumbbell in each hand (weight is per hand); e.minutesOnly = timed item with no weight/reps
  const kgStr = (wt, e) => `${e && e.pair ? '2 × ' : ''}${F.kg(wt)}`;
  const setStr = (st, e) => (e && e.minutesOnly ? `${e.minutesOnly} min` : st.weight == null ? (e && App.timed(e.name) ? App.repsOf(e.name, st.reps) : `${st.reps} reps`) : `${kgStr(st.weight, e)} × ${st.reps}`);
  const res = (x) => x.done || x.skipped; // a set that's been dealt with: logged or skipped
  const firstOpen = (e) => e.sets.find((x) => !res(x)) || e.sets[0];
  const planStr = (e) => { if (e.minutesOnly) return `${e.minutesOnly} min`; const s = firstOpen(e); return `${e.sets.length} × ${App.repsOf(e.name, s.reps)}${s.weight == null ? '' : ' · ' + kgStr(s.weight, e)}`; };
  const exDone = (e) => e.sets.length > 0 && e.sets.every(res);
  const lowerFirst = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const restFor = (e) => (e.target.reps <= 6 ? 180 : 120);
  const clockLong = (sec) => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600); return h ? `${h}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` : F.clock(sec); };
  const rpeLabel = (v) => (v % 1 ? v.toFixed(1) : String(v));
  const lastRpe = (w) => { let r = null; w.exercises.forEach((e) => e.sets.forEach((s) => { if (s.done && s.rpe != null) r = s.rpe; })); return r; };

  function backHeader(label, act) {
    return `${img('back.svg', 22.9, 58.9)}${P(40, 57, 16, 500, '#161616', esc(label))}
      <button class="tap reset abs" data-act="${act}" aria-label="Back" style="left:5.5px;top:45px;width:${Math.max(88, 40 + label.length * 9)}px;height:44px"></button>`;
  }
  // the tab this page was opened from (Today or Calendar), so the header and tab bar point back the way you came
  const rootTab = () => { const r = App.routes[0] && App.routes[0].name; return ['today', 'program', 'progress', 'you'].includes(r) ? r : 'today'; };
  const backLabel = () => (rootTab() === 'today' && App.routes.length <= 2 ? 'Today' : 'Back');
  function goBackOr(name) { if (App.routes.length > 1) App.back(); else App.tab(name); }

  // ---------- session ----------
  function ensureSession(iso, w) {
    const s = App.s;
    if (!s.session || s.session.iso !== iso) {
      const idx = Math.max(0, w.exercises.findIndex((e) => !exDone(e)));
      const fresh = { iso, exIndex: idx, startedAt: w.startedAt || nowIso(), restUntil: null, rest: null };
      // a finished workout never re-opens a session (e.g. the render that runs while finishing)
      if (w.status === 'done') return fresh;
      s.session = fresh;
    }
    if (s.session.exIndex >= w.exercises.length) s.session.exIndex = Math.max(0, w.exercises.length - 1);
    return s.session;
  }
  /** Ends an expired rest and moves to the next unfinished lift when the current one is complete. Mutates only. */
  function sync(w, ss) {
    if (ss.rest && ss.restUntil && Date.now() >= ss.restUntil) { ss.rest = null; ss.restUntil = null; }
    if (!ss.rest) {
      const cur = w.exercises[ss.exIndex];
      if (cur && exDone(cur)) {
        const n = w.exercises.length;
        for (let k = 1; k <= n; k++) { const j = (ss.exIndex + k) % n; if (!exDone(w.exercises[j])) { ss.exIndex = j; break; } }
      }
    }
  }
  function startWorkout(iso) {
    const w = App.workoutOf(iso); if (!w) return;
    // change state without re-rendering, so the tapped button is still on screen to grow into the log
    if (w.status !== 'in_progress') { w.status = 'in_progress'; w.startedAt = w.startedAt || nowIso(); }
    ensureSession(iso, w);
    App.replace('workout-log', { iso }, { morph: true });
  }

  // =====================================================================
  // 27–30 · Workout overview
  // =====================================================================
  App.screen('workout-overview', {
    render(params, s) {
      const iso = params.iso || App.todayIso;
      const w = App.workoutOf(iso);
      if (!w) return `<div class="screen">${UI.statusBar()}${backHeader('Today', 'back')}${UI.tabBar(rootTab())}${UI.homeIndicator()}</div>`;
      const label = backLabel(); const future = iso > App.todayIso;
      const done = w.status === 'done';
      // the phase line: phase name, plus the week when the workout falls inside the current phase
      const ph = App.s.phase; let phaseLine = esc(w.phase || '');
      if (ph && w.phase === ph.name && iso >= ph.start && iso <= ph.end) phaseLine += ` · Week ${Math.floor((App.parse(iso) - App.parse(ph.start)) / (7 * 86400000)) + 1} of ${ph.weeks}`;
      let y = 176; let h = '';
      // the two numbers that size the session up
      h += `<p class="abs nowrap" style="left:24px;top:${y}px;font-size:34px;font-weight:600;color:#161616;line-height:40px">${w.minutes}<span style="font-size:17px;font-weight:500;color:#55524c"> min</span></p>`;
      h += P(24, y + 42, 13, 400, '#73706b', 'Duration');
      h += `<p class="abs nowrap" style="left:156px;top:${y}px;font-size:34px;font-weight:600;color:#161616;line-height:40px">${w.exercises.length}</p>`;
      h += P(156, y + 42, 13, 400, '#73706b', 'Exercises');
      y += 76;
      const startLabel = done ? 'View summary' : w.status === 'in_progress' ? 'Resume workout' : 'Start workout';
      const fixAll = done && !!params.edit; // opened from the summary's Edit workout
      if (fixAll) y -= 56 + 16;
      else h += future
        ? `<button class="tap reset wk-black-btn" disabled aria-disabled="true" style="left:24px;top:${y}px;width:342px;height:56px;border-radius:28px">${F.wdNum(iso)}</button>`
        : `<button class="tap reset wk-black-btn" data-act="wk-start" data-arg="${iso}" data-morph-color="#ffffff" style="left:24px;top:${y}px;width:342px;height:56px;border-radius:28px">${startLabel}</button>`;
      y += 56 + 16;
      if (w.tip && !fixAll) {
        // the coach's note for this session, in its card
        h += `<div class="abs" style="left:16px;top:${y}px;width:358px;height:69px;background:#d4dce0;border:1px solid #aebfc6;border-radius:20px;box-shadow:0 8px 30px rgba(0,0,0,.08);overflow:hidden">
          <img class="abs" src="${A}summary-label.svg" alt="" style="left:15px;top:13px;width:12px;height:12px">
          <p class="abs" style="left:39px;top:11px;width:305px;font-size:14px;line-height:18px;color:#162d41">${esc(w.tip)}</p></div>`;
        y += 69 + 28;
      } else y += 12;
      h += P(24, y, 20, 600, '#161616', 'Exercises'); y += 30;
      // one card per exercise: name with Edit at the top right, then every set as weight × reps and RPE
      w.exercises.forEach((e, i) => {
        const rows = e.minutesOnly ? [{ n: 1, txt: `${e.minutesOnly} min`, rpe: '', on: false }]
          : e.sets.map((st, k) => ({ n: k + 1, txt: setStr(st, e),
            rpe: st.done && st.rpe != null ? `RPE ${rpeLabel(+st.rpe)}` : st.skipped ? 'Skipped' : `RPE ${st.reps <= 6 ? 8 : 7}`, on: !!st.done, skip: !!st.skipped }));
        const ch = 16 + 24 + 12 + rows.length * 32 + 8;
        const fixing = done && !e.minutesOnly && !!params.edit;
        const list = rows.map((r, k) => { const t = 52 + k * 32;
          return `${fixing ? `<button class="tap reset abs" data-act="wk-saved-set" data-arg="${i}:${k}" aria-label="Edit set ${r.n}, ${esc(r.txt)}" style="left:0;top:${t - 4}px;width:358px;height:32px"></button>` : ''}<span class="abs" style="left:18px;top:${t}px;width:24px;height:24px;border-radius:12px;display:grid;place-items:center;font-size:12px;font-weight:600;${r.on ? 'background:#161616;color:#fff' : 'background:#e6e4e0;color:#161616'}">${r.n}</span>
            <p class="abs nowrap" style="left:54px;top:${t + 2}px;font-size:15px;color:${r.skip ? '#73706b' : '#161616'};${r.skip ? 'text-decoration:line-through' : ''}">${esc(r.txt)}</p>
            ${r.rpe ? `<p class="abs nowrap" style="right:${fixing ? 44 : 18}px;top:${t + 3}px;font-size:14px;font-weight:500;color:#55524c;text-align:right;pointer-events:none">${r.rpe}</p>` : ''}
            ${fixing ? `<svg class="abs" width="16" height="4" viewBox="0 0 16 4" aria-hidden="true" style="left:322px;top:${t + 10}px;pointer-events:none"><circle cx="2" cy="2" r="2" fill="#161616"/><circle cx="8" cy="2" r="2" fill="#161616"/><circle cx="14" cy="2" r="2" fill="#161616"/></svg>` : ''}`; }).join('');
        h += `<div class="abs" role="group" aria-label="${esc(e.name)}, ${rows.length} ${e.minutesOnly ? 'item' : 'sets'}" style="left:16px;top:${y}px;width:358px;height:${ch}px;border-radius:24px;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.08);overflow:hidden">
          <p class="abs nowrap" style="left:18px;top:16px;max-width:250px;overflow:hidden;text-overflow:ellipsis;font-size:17px;font-weight:600;color:#161616">${esc(e.name)}</p>
          ${!done ? `<button class="tap reset abs" data-act="wk-ex-edit" data-arg="${i}" aria-label="Edit ${esc(e.name)}" style="left:284px;top:6px;width:70px;height:44px"><svg width="18" height="4" viewBox="0 0 18 4" aria-hidden="true" style="position:absolute;left:26px;top:20px"><circle cx="2" cy="2" r="2" fill="#161616"/><circle cx="9" cy="2" r="2" fill="#161616"/><circle cx="16" cy="2" r="2" fill="#161616"/></svg></button>`
            : ''}
          ${list}</div>`;
        y += ch + 12;
      });
      if (!done) { y += 16; h += `<button class="tap reset wk-grey-btn" data-act="wk-add-open" data-arg="${iso}" style="left:77px;top:${y}px;width:236px;height:56px;border-radius:28px;font-size:17px;display:flex;align-items:center;justify-content:center;gap:10px"><span style="position:relative;width:12px;height:12px">${plus(0, 0, '#161616')}</span>Add exercise</button>`; y += 56; }
      return `<div class="screen">
        ${UI.statusBar()}<div class="top-fade short"></div>
        <div class="scroll" data-scroll="ov" style="top:0;bottom:0">
          <div style="position:relative;height:${Math.max(844, y + 180)}px">
            ${backHeader(label, 'wk-ov-back')}
            ${fixAll ? `<button class="tap reset abs nowrap" data-act="back" style="left:294px;top:45px;width:80px;height:44px;font-size:15px;font-weight:600;color:#161616;text-align:right;padding-right:8px">Done</button>` : ''}
            ${!future && (w.status === 'planned' || w.status === 'skipped') ? `<button class="tap reset abs nowrap" data-act="wk-already" data-arg="${iso}" style="left:263px;top:45px;width:111px;height:44px;padding-left:8px;font-size:15px;font-weight:500;color:#161616">Already did it</button>` : ''}
            ${P(24, 104, 30, 600, '#161616', esc(w.title))}
            ${P(24, 144, 15, 400, '#55524c', phaseLine)}
            ${h}
          </div>
        </div>
        ${UI.scrollFade()}${UI.tabBar(rootTab())}${UI.homeIndicator()}
      </div>`;
    },
  });

  // ---------- A finished workout in edit mode (from the summary's Edit workout): tap a set, fix what was logged ----------
  App.act('wk-saved-set', (arg) => {
    const iso = App.current().params.iso || App.todayIso; const [ei, si] = arg.split(':').map(Number);
    const st = App.workoutOf(iso).exercises[ei].sets[si];
    edit = { src: 'saved', iso, ei, si, weight: st.weight, reps: st.reps, rpe: st.rpe == null ? 8 : st.rpe };
    App.open('workout-set-sheet', {});
  });

  // ---------- Edit one exercise before starting: sets, reps, weight; swap or remove ----------
  let exEdit = null; // { iso, ei, sets, reps, weight, minutes }
  const exOf = () => exEdit && App.workoutOf(exEdit.iso).exercises[exEdit.ei];
  App.act('wk-ex-edit', (ei) => {
    const iso = App.current().params.iso || App.todayIso; const e = App.workoutOf(iso).exercises[+ei]; const st = firstOpen(e);
    exEdit = { iso, ei: +ei, sets: e.sets.length, reps: st.reps, weight: st.weight, minutes: e.minutesOnly || null };
    App.open('workout-ex-edit', {});
  });
  App.overlay('workout-ex-edit', {
    render() {
      const e = exOf(); if (!e) return '';
      const d = exEdit; const st = firstOpen(e);
      const changed = d.minutes ? d.minutes !== e.minutesOnly : d.sets !== e.sets.length || d.reps !== st.reps || d.weight !== st.weight;
      const rows = d.minutes ? [['Minutes', 'm', String(d.minutes), d.minutes <= 5]]
        : [['Sets', 's', String(d.sets), d.sets <= Math.max(1, e.sets.filter(res).length)], [App.timed(e.name) ? 'Seconds' : 'Reps', 'r', String(d.reps), d.reps <= 1], ['Weight', 'w', d.weight == null ? 'Body' : `${F.num(d.weight)}<span style="font-size:13px;font-weight:400;color:#55524c"> kg</span>`, d.weight == null]];
      const rowH = 64; const top0 = 92;
      const body = rows.map(([lbl, k, val, minOff], i) => {
        const t = top0 + i * rowH;
        return `${i ? `<div class="abs" style="left:24px;top:${t}px;width:342px;height:1px;background:#e6e4e0"></div>` : ''}
          ${P(24, t + 22, 17, 500, '#161616', lbl)}
          <button class="tap reset abs ob-step" data-act="wk-ex-step" data-arg="${k}-" aria-label="Less ${lbl.toLowerCase()}"${minOff ? ' disabled' : ''} style="left:204px;top:${t + 10}px">−</button>
          <span class="abs nowrap" aria-live="polite" style="left:248px;top:${t + 20}px;width:74px;text-align:center;font-weight:600;font-size:18px;color:#161616">${val}</span>
          <button class="tap reset abs ob-step" data-act="wk-ex-step" data-arg="${k}+" aria-label="More ${lbl.toLowerCase()}" style="left:322px;top:${t + 10}px">+</button>`;
      }).join('');
      const actTop = top0 + rows.length * rowH + 12;
      const h = actTop + 56 + 16 + 56 + 44;
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="wk-ex-cancel"></div>
        <div class="wk-sheet" style="top:${844 - h}px;height:${h}px" role="dialog" aria-label="Edit ${esc(e.name)}">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:#e6e4e0"></div>
          ${P(24, 36, 22, 600, '#161616', esc(e.name), 'max-width:262px;overflow:hidden;text-overflow:ellipsis')}
          <button class="tap reset abs" data-act="wk-ex-cancel" style="left:300px;top:28px;width:76px;height:40px;font-size:15px;font-weight:500;color:#73706b;text-align:right;padding-right:6px">Cancel</button>
          ${body}
          ${d.minutes ? '' : `<button class="tap reset wk-grey-btn" data-act="wk-ex-swap" style="left:24px;top:${actTop}px;width:165px;height:56px;border-radius:28px;font-size:17px;display:flex;align-items:center;justify-content:center;gap:6px"><img src="${A}swap-icon.svg" width="30" height="30" alt="">Swap</button>`}
          <button class="tap reset abs" data-act="wk-ex-remove" style="left:${d.minutes ? 24 : 201}px;top:${actTop}px;width:${d.minutes ? 342 : 165}px;height:56px;border-radius:28px;background:#db332e;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:500;color:#fff">Remove</button>
          <button class="tap reset wk-black-btn" data-act="wk-ex-save"${changed ? '' : ' disabled'} style="left:24px;top:${actTop + 72}px;width:342px;height:56px;border-radius:28px;${changed ? '' : 'opacity:.35'}">Save</button>
        </div>`;
    },
  });
  App.act('wk-ex-cancel', () => { exEdit = null; App.close(); });
  App.act('wk-ex-step', (arg) => {
    const d = exEdit; if (!d) return; const k = arg[0], dir = arg[1] === '+' ? 1 : -1; const e = exOf();
    if (k === 'm') d.minutes = Math.max(5, d.minutes + 5 * dir);
    if (k === 's') d.sets = Math.min(10, Math.max(Math.max(1, e.sets.filter(res).length), d.sets + dir));
    if (k === 'r') { const t = App.timed(exOf().name); d.reps = Math.min(t ? 300 : 50, Math.max(1, d.reps + (t ? 5 : 1) * dir)); }
    if (k === 'w') d.weight = d.weight == null ? (dir > 0 ? 2.5 : null) : (d.weight + 2.5 * dir <= 0 ? null : Math.round((d.weight + 2.5 * dir) * 10) / 10);
    App.render();
  });
  App.act('wk-ex-save', () => {
    const d = exEdit; const e = exOf(); if (!d || !e) return;
    const before = App.clone(e);
    App.update(() => {
      if (d.minutes) { e.minutesOnly = d.minutes; return; }
      e.sets.forEach((x) => { if (!res(x)) { x.reps = d.reps; x.weight = d.weight; } });
      while (e.sets.length < d.sets) e.sets.push({ weight: d.weight, reps: d.reps, rpe: null, done: false });
      for (let i = e.sets.length - 1; e.sets.length > d.sets && i >= 0; i--) if (!res(e.sets[i])) e.sets.splice(i, 1);
      e.target = { ...e.target, sets: d.sets, reps: d.reps, weight: d.weight };
    });
    exEdit = null; App.close();
    App.toast(`${e.name} updated`, { undo: () => App.update(() => { Object.keys(e).forEach((k) => delete e[k]); Object.assign(e, before); }) });
  });
  App.act('wk-ex-remove', () => {
    const d = exEdit; if (!d) return; const w = App.workoutOf(d.iso); const e = w.exercises[d.ei]; const i = d.ei;
    exEdit = null; App.close();
    App.update(() => { w.exercises.splice(i, 1); });
    App.toast(`${e.name} removed`, { undo: () => App.update(() => { w.exercises.splice(i, 0, e); }) });
  });
  App.act('wk-ex-swap', () => {
    const d = exEdit; if (!d) return; exEdit = null;
    App.overlays.pop(); App.open('workout-swap', { iso: d.iso, ei: d.ei, scope: 'today' });
  });
  App.act('wk-ov-back', () => goBackOr('today'));
  App.act('wk-start', (iso) => {
    if (iso > App.todayIso) return; // a session can't be started before its day
    const w = App.workoutOf(iso);
    if (w && w.status === 'done') { App.go('workout-saved', { iso, review: true }); return; }
    // today's session lives on the Today tab: from Calendar (or any other tab), switch to Today first
    // (the tab bar's circle travels home), then the log slides in from the right like any page pushed on Today
    if (w && iso === App.todayIso && rootTab() !== 'today') {
      if (w.status !== 'in_progress') { w.status = 'in_progress'; w.startedAt = w.startedAt || nowIso(); }
      ensureSession(iso, w); App.save();
      App.tab('today');
      const push = () => { if (App.current().name === 'workout-log') return; App._tap = null; App.go('workout-log', { iso }); };
      if (REDUCE_M.matches) push(); else setTimeout(push, 440); // after the tab switch has settled
      return;
    }
    startWorkout(iso);
  });
  App.act('wk-already', (iso) => { adDraft = null; App.go('already-did', { iso }); });

  // ---------- 29 · Add exercise sheet ----------
  function addCandidates(w, q) {
    const have = new Set(w.exercises.map((e) => e.name));
    const muscles = [...new Set(w.exercises.map((e) => e.muscle))];
    const list = App.library.filter((l) => !have.has(l.name) && (!q || l.name.toLowerCase().includes(q.toLowerCase())));
    list.sort((a, b) => { const ia = muscles.indexOf(a.muscle), ib = muscles.indexOf(b.muscle); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); });
    return list;
  }
  function addListHtml(iso, q) {
    const w = App.workoutOf(iso); let y = 0; let lastMuscle = null; let out = '';
    addCandidates(w, q).forEach((l, i) => {
      if (l.muscle !== lastMuscle) { if (i) y += 8; out += P(24, y, 13, 500, '#73706b', esc(l.muscle)); y += 36; lastMuscle = l.muscle; }
      else { out += line(24, y - 12, 342, 'line-sheet.svg'); }
      out += `<button class="tap reset abs" data-act="wk-add-pick" data-arg="${esc(l.name)}" aria-label="Add ${esc(l.name)}" style="left:0;top:${y - 12}px;width:390px;height:64px">
          ${P(24, 12, 17, 500, '#161616', esc(l.name))}${P(24, 36, 13, 400, '#73706b', `3 × ${App.repsOf(l.name, l.reps)}`)}
          ${img('add-circle-light.svg', 330, 12, 'width:36px;height:36px')}${plus(342, 24, '#161616')}</button>`;
      y += 64;
    });
    if (!out) out = '';
    return `<div style="position:relative;height:${y + 40}px">${out}</div>`;
  }
  App.overlay('workout-add', {
    render(p) {
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="close"></div>
        <div class="wk-sheet" style="top:284px;height:560px" role="dialog" aria-label="Add exercise">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:#e6e4e0"></div>
          ${P(24, 36, 22, 600, '#161616', 'Add exercise')}
          <button class="tap reset abs" data-act="close" style="left:306px;top:28px;width:76px;height:40px;padding-left:10px;font-size:15px;font-weight:500;color:#73706b;text-align:left">Cancel</button>
          <div class="abs" style="left:24px;top:82px;width:342px;height:44px;border-radius:22px;background:#e6e4e0"></div>
          ${img('search-icon.svg', 42, 97, 'width:12px;height:12px')}
          <span class="abs" style="left:50.6px;top:109.7px;width:6px;height:1.6px;border-radius:1px;background:#73706b;transform:rotate(45deg)"></span>
          <input class="abs wk-search" data-input="wk-add-q" placeholder="Search" aria-label="Search exercises" value="${esc(p.q || '')}" style="left:64px;top:82px;width:290px;height:44px">
          <div class="scroll" id="wk-add-list" style="top:148px;bottom:0">${addListHtml(p.iso, p.q || '')}</div>
        </div>`;
    },
  });
  App.input('wk-add-q', (v) => {
    const o = App.overlays[App.overlays.length - 1]; if (!o) return; o.params.q = v;
    const el = document.getElementById('wk-add-list'); if (el) el.innerHTML = addListHtml(o.params.iso, v);
  });
  App.act('wk-add-open', (iso) => App.open('workout-add', { iso, q: '' }));
  App.act('wk-add-pick', (name) => {
    const o = App.overlays[App.overlays.length - 1]; const iso = o.params.iso;
    const w = App.workoutOf(iso); const l = App.library.find((x) => x.name === name); if (!w || !l) return;
    const id = App.newId('e');
    App.overlays.pop();
    App.update(() => {
      w.exercises.push({ id, name: l.name, muscle: l.muscle, note: '', swappedFrom: null, added: true,
        target: { sets: 3, reps: l.reps, weight: l.weight }, last: null,
        sets: Array.from({ length: 3 }, () => ({ weight: l.weight, reps: l.reps, rpe: null, done: false })) });
    });
    App.toast(`${l.name} added`, { undo: () => App.update(() => { w.exercises = w.exercises.filter((e) => e.id !== id); }) });
  });

  // =====================================================================
  // 31 · Already did it — check the sets (draft until saved)
  // =====================================================================
  let adDraft = null; // { iso, date, minutes, open, exercises }
  function getDraft(iso) {
    const w = App.workoutOf(iso);
    if (!adDraft || adDraft.iso !== iso) {
      const ex = App.clone(w.exercises);
      if (w.status !== 'in_progress') ex.forEach((e) => e.sets.forEach((s) => { s.done = true; }));
      adDraft = { iso, date: w.savedFor || iso, minutes: w.durationMin || w.minutes, open: 0, exercises: ex };
    }
    return adDraft;
  }
  App.screen('already-did', {
    render(params) {
      const iso = params.iso; const w = App.workoutOf(iso);
      if (!w) return `<div class="screen">${UI.statusBar()}${backHeader('Today', 'back')}</div>`;
      const d = getDraft(iso);
      let y = 214; let html = '';
      d.exercises.forEach((e, ei) => {
        if (ei === d.open) {
          html += (exDone(e) ? img('exercise-done-check.svg', 22, 220 - 214 + y, '') : P(24, y + 2, 14, 400, '#73706b', ei + 1));
          html += P(48, y, 17, 500, '#161616', esc(e.name));
          html += `<button class="tap reset abs" data-act="wk-ad-open" data-arg="${ei}" aria-label="${esc(e.name)}" style="left:16px;top:${y - 10}px;width:358px;height:40px"></button>`;
          let r = y + 36;
          e.sets.forEach((s, si) => {
            const changed = s.weight !== e.target.weight || s.reps !== e.target.reps;
            html += P(48, r, 14, 400, '#73706b', `Set ${si + 1}`);
            html += P(130, r, 14, changed ? 600 : 400, s.done ? '#161616' : '#73706b', esc(setStr(s, e)));
            if (!e.minutesOnly) html += `<button class="tap reset abs" data-act="wk-ad-edit" data-arg="${ei}:${si}" aria-label="Edit set ${si + 1}" style="left:40px;top:${r - 10}px;width:290px;height:40px"></button>`;
            html += `<button class="tap reset abs" data-act="wk-ad-toggle" data-arg="${ei}:${si}" aria-label="Set ${si + 1} ${s.done ? 'done' : 'not done'}" aria-pressed="${s.done}" style="left:330px;top:${r - 10}px;width:44px;height:40px">${s.done ? `<img src="${A}check-small.svg" alt="" class="abs" style="left:23.1px;top:14.1px">` : ''}</button>`;
            html += line(48, r + 30, 318, 'line-set.svg');
            r += 40;
          });
          y = r - 40 + 30 + 18;
        } else {
          html += P(24, y + 2, 14, 400, '#73706b', exDone(e) ? '' : ei + 1);
          if (exDone(e)) html += img('exercise-done-check.svg', 22, y + 6, 'opacity:.55');
          html += P(48, y, 17, 500, '#161616', esc(e.name));
          html += PR(366, y + 2, 14, 400, '#73706b', esc(planStr(e)));
          html += `<button class="tap reset abs" data-act="wk-ad-open" data-arg="${ei}" aria-label="${esc(e.name)}" style="left:16px;top:${y - 12}px;width:358px;height:44px"></button>`;
          html += line(24, y + 40, 342, 'line-ex.svg');
          y += 56;
        }
      });
      const today = App.todayIso;
      const dateOpts = []; for (let k = 0; k >= -6; k--) { const dd = App.addDays(iso, k); if (dd <= today) dateOpts.push(dd); }
      if (!dateOpts.includes(d.date)) dateOpts.unshift(d.date);
      const durOpts = []; for (let m = 10; m <= 120; m += 5) durOpts.push(m); if (!durOpts.includes(d.minutes)) durOpts.push(d.minutes);
      const chip = (label, w0, left, sel) => `<div class="abs" style="left:${left}px;top:150px;height:36px;width:${w0}px;border-radius:18px;background:#e6e4e0;overflow:hidden">
          ${P(16, 9, 15, 500, '#161616', label)}<img class="abs" src="${A}chevron-down-small.svg" alt="" style="right:14.4px;top:15.2px">${sel}</div>`;
      const dateLabel = F.wdNum(d.date); const durLabel = `${d.minutes} min`;
      const w1 = 16 + dateLabel.length * 8.6 + 40; const w2 = 16 + durLabel.length * 8.6 + 34;
      return `<div class="screen">
        ${UI.statusBar()}
        <div class="scroll" data-scroll="ad" style="top:0;height:650px">
          <div style="position:relative;height:${Math.max(650, y + 40)}px">
            <button class="tap reset abs" data-act="wk-ad-cancel" style="left:16px;top:44px;width:66px;height:44px;padding-left:8px;font-size:15px;font-weight:500;color:#73706b;text-align:left">Cancel</button>
            ${P(24, 104, 28, 600, '#161616', esc(w.title))}
            ${chip(dateLabel, w1, 24, `<select class="wk-chipsel" data-input="wk-ad-date" aria-label="Date">${dateOpts.map((o) => `<option value="${o}"${o === d.date ? ' selected' : ''}>${F.wdMonDay(o)}</option>`).join('')}</select>`)}
            ${chip(durLabel, w2, 24 + w1 + 8, `<select class="wk-chipsel" data-input="wk-ad-dur" aria-label="Duration">${durOpts.map((o) => `<option value="${o}"${o === d.minutes ? ' selected' : ''}>${o} min</option>`).join('')}</select>`)}
            ${html}
          </div>
        </div>
        <button class="tap reset wk-black-btn" data-act="wk-ad-save" style="left:24px;top:660px;width:342px;height:56px;border-radius:28px;font-size:16px">Save workout</button>
        <button class="tap reset abs" data-act="mark-workout-skipped" data-arg="${iso}" style="left:24px;top:728px;width:342px;height:56px;border-radius:28px;background:#fff;border:1.5px solid #e6e4e0;font-size:16px;font-weight:500;color:#161616;text-align:center">Workout skipped</button>
        ${UI.homeIndicator()}
      </div>`;
    },
  });
  App.input('wk-ad-date', (v) => { if (adDraft) { adDraft.date = v; App.render(); } });
  App.input('wk-ad-dur', (v) => { if (adDraft) { adDraft.minutes = +v; App.render(); } });
  App.act('wk-ad-open', (ei) => { if (adDraft) { adDraft.open = +ei; App.render(); } });
  App.act('wk-ad-toggle', (arg) => { const [ei, si] = arg.split(':').map(Number); const s = adDraft.exercises[ei].sets[si]; s.done = !s.done; App.render(); });
  App.act('wk-ad-edit', (arg) => {
    const [ei, si] = arg.split(':').map(Number); const s = adDraft.exercises[ei].sets[si];
    edit = { src: 'draft', iso: adDraft.iso, ei, si, weight: s.weight, reps: s.reps, rpe: s.rpe == null ? 8 : s.rpe };
    App.open('workout-set-sheet', {});
  });
  App.act('wk-ad-cancel', () => { adDraft = null; goBackOr('today'); });
  App.act('wk-ad-save', () => {
    const d = adDraft; if (!d) return; const iso = d.iso; const w = App.workoutOf(iso);
    App.update((s) => {
      w.exercises = d.exercises; w.status = 'done'; w.savedFor = d.date; w.durationMin = d.minutes;
      w.finishedAt = nowIso(); const r = avgRpe(w); if (r != null) w.effort = r;
      if (s.session && s.session.iso === iso) s.session = null;
    });
    adDraft = null;
    App.replace('workout-saved', { iso });
  });

  // =====================================================================
  // Dark set card (frames 33 / 34 / 35) and rest card (frames 36 / 37)
  // =====================================================================
  let edit = null; // { src:'log'|'draft', iso, ei, si, weight, reps, rpe }

  const LOG_H = 290, EDIT_H = 290; // compact set card: same controls, less height
  function inputCard(top, label, vals, mode) {
    const r = vals.rpe; const opts = [-1, -0.5, 0, 0.5, 1];
    const rpe = opts.map((o, k) => {
      const v = r + o; if (v < 6 || v > 10) return '';
      const cx = 63 + 50 * k; const sel = o === 0;
      return `<button class="tap reset abs" data-act="wk-rpe" data-arg="${v}" data-glide="rpe:${v}" aria-label="RPE ${rpeLabel(v)}"${sel ? ' aria-pressed="true"' : ''} style="left:${cx - 25}px;top:0;width:50px;height:44px;text-align:center;color:${sel ? '#fff' : `rgba(255,255,255,${Math.abs(o) === 1 ? 0.25 : 0.55})`};font-size:${sel ? 22 : 15}px;font-weight:${sel ? 600 : 400};padding-top:${sel ? 0 : 2}px">${rpeLabel(v)}</button>`;
    }).join('');
    const timed = App.timed((mode === 'edit' ? (edit.src === 'draft' ? adDraft : App.workoutOf(edit.iso)).exercises[edit.ei] : vals).name);
    const wTxt = vals.weight == null ? 'Body' : F.num(vals.weight);
    const step = 'width:44px;height:44px;border-radius:22px;font-size:24px';
    const WX = 91, RX = 267; // centres of the weight and reps columns
    return `<div class="wk-dark" style="left:16px;top:${top}px;width:358px;height:${mode === 'log' ? LOG_H : EDIT_H}px;transform:scale(.933);transform-origin:top center" role="group" aria-label="${esc(label)}">
      ${mode === 'edit'
        ? `<span class="abs nowrap" style="left:20px;top:16px;display:flex;align-items:center;gap:7px;font-size:15px;font-weight:500;color:#22a447">${esc(label)}<img src="${A}done-check-green.svg" alt="Logged" width="12.2" height="9.2"></span>`
        : P(20, 16, 15, 500, 'rgba(255,255,255,.8)', esc(label))}
      ${mode === 'edit' ? `<button class="tap reset abs" data-act="wk-edit-cancel" style="left:279px;top:6px;width:72px;height:38px;padding-left:10px;font-size:14px;font-weight:500;color:rgba(255,255,255,.7);text-align:left">Cancel</button>` : ''}
      ${PC(WX, 140, 46, 13, 400, 'rgba(255,255,255,.7)', 'Weight')}
      <div class="abs nowrap" style="left:${WX - 80}px;top:62px;width:160px;display:flex;justify-content:center;align-items:baseline;gap:6px">
        <span style="font-size:${vals.weight == null ? 32 : 42}px;font-weight:300;color:#fff;line-height:48px">${wTxt}</span>${vals.weight == null ? '' : '<span style="font-size:15px;color:rgba(255,255,255,.8)">kg</span>'}</div>
      <button class="tap reset wk-step" data-act="wk-step" data-arg="w-" aria-label="Less weight" style="left:${WX - 50}px;top:116px;${step}"${vals.weight == null ? ' disabled' : ''}>−</button>
      <button class="tap reset wk-step" data-act="wk-step" data-arg="w+" aria-label="More weight" style="left:${WX + 6}px;top:116px;${step}">+</button>
      ${PC(RX, 140, 46, 13, 400, 'rgba(255,255,255,.7)', timed ? 'Seconds' : 'Reps')}
      ${PC(RX, 140, 62, 42, 300, '#fff', vals.reps, 'line-height:48px')}
      <button class="tap reset wk-step" data-act="wk-step" data-arg="r-" aria-label="Fewer reps" style="left:${RX - 50}px;top:116px;${step}"${vals.reps <= 1 ? ' disabled' : ''}>−</button>
      <button class="tap reset wk-step" data-act="wk-step" data-arg="r+" aria-label="More reps" style="left:${RX + 6}px;top:116px;${step}">+</button>
      <div class="abs" style="left:16px;top:172px;width:326px;height:44px">
        ${P(16, 13.5, 14, 500, '#fff', 'RPE')}
        <div class="abs" data-wheel="rpe" role="slider" aria-label="RPE" aria-valuenow="${r}" aria-valuemin="6" aria-valuemax="10" style="left:0;top:0;width:326px;height:44px;touch-action:pan-y">${rpe}</div>
      </div>
      ${mode === 'log'
        ? `<button class="tap reset wk-white-btn" data-act="wk-log" style="left:16px;top:226px;width:244px;height:48px;border-radius:24px">Log</button>
      <button class="tap reset abs" data-act="wk-skip-set" style="left:262px;top:228px;width:84px;height:44px;text-align:center;font-size:15px;font-weight:500;color:rgba(255,255,255,.7);text-decoration:underline;text-underline-offset:3px">Skip</button>`
        : `<button class="tap reset wk-white-btn" data-act="wk-update" style="left:16px;top:226px;width:326px;height:48px;border-radius:24px${updating ? ';pointer-events:none' : ''}"${updating ? ' aria-label="Updated"' : ''}>${updating ? CHECK : 'Update'}</button>`}
    </div>`;
  }

  function restCard(top, setNo, st, ss, e) {
    const left = Math.max(0, (ss.restUntil - Date.now()) / 1000);
    const total = ss.rest.total || 120; const frac = Math.min(1, Math.max(0, 1 - left / total));
    return `<div class="wk-dark" style="left:16px;top:${top}px;width:358px;height:${LOG_H}px;transform:scale(.933);transform-origin:top center" role="group" aria-label="Rest">
      ${P(20, 20, 15, 400, 'rgba(255,255,255,.7)', `Set ${setNo}`)}
      ${e && e.minutesOnly ? P(94, 20, 15, 500, '#fff', esc(setStr(st, e))) : `<div class="abs nowrap" style="left:74px;top:9px;height:40px;display:flex;align-items:center;gap:5px;font-size:15px;font-weight:500;color:#fff">
        ${st.weight == null ? '' : `<span>${esc(kgStr(st.weight, e))} ×</span>`}
        <button class="tap reset wk-mini" data-act="wk-rest-reps" data-arg="-1" aria-label="Fewer reps"${st.reps <= 1 ? ' disabled' : ''}>−</button>
        <span class="wk-rest-reps" aria-live="polite" style="min-width:20px;text-align:center;font-size:17px;font-weight:600">${st.reps}</span>
        <button class="tap reset wk-mini" data-act="wk-rest-reps" data-arg="1" aria-label="More reps">+</button>
        ${st.weight == null ? '<span style="color:rgba(255,255,255,.7)">' + (App.timed(e.name) ? 's' : 'reps') + '</span>' : ''}</div>`}
      ${st.rpe != null ? PR(318, 20, 15, 400, 'rgba(255,255,255,.7)', `RPE ${rpeLabel(st.rpe)}`, 'right:40px') : ''}
      <img class="abs" src="${A}done-check-green.svg" alt="" style="left:324.9px;top:23.9px">
      ${PC(179, 200, 62, 14, 400, 'rgba(255,255,255,.6)', 'Rest')}
      ${PC(179, 358, 80, 72, 300, '#fff', F.clock(left), 'line-height:84px')}
      <div class="abs" style="left:22px;top:180px;width:314px;height:4px;border-radius:2px;background:rgba(255,255,255,.2)"></div>
      <div class="abs" style="left:22px;top:180px;width:${(314 * frac).toFixed(1)}px;height:4px;border-radius:2px;background:#fff"></div>
      <button class="tap reset abs" data-act="wk-rest" data-arg="-15" style="left:22px;top:218px;width:99.333px;height:48px;border-radius:24px;background:rgba(255,255,255,.12);color:#fff;font-size:16px;font-weight:500;text-align:center">−15 s</button>
      <button class="tap reset abs" data-act="wk-rest" data-arg="30" style="left:129.33px;top:218px;width:99.333px;height:48px;border-radius:24px;background:rgba(255,255,255,.12);color:#fff;font-size:16px;font-weight:500;text-align:center">+30 s</button>
      <button class="tap reset wk-white-btn" data-act="wk-rest" data-arg="skip" style="left:236.67px;top:218px;width:99.333px;height:48px;border-radius:24px;font-size:16px">Skip rest</button>
    </div>`;
  }

  // =====================================================================
  // 33–44 · Workout log
  // =====================================================================
  let drag = null; // { iso, from, t, startY, dy, rowTop0 }
  let peek = new Set();   // exercises opened just to look at their sets; the current lift stays where it is
  let updating = false; // Update was tapped: the button shows a green check until the card closes
  const CHECK = '<svg width="22" height="17" viewBox="0 0 22 17" fill="none" aria-hidden="true"><path class="wk-chk" d="M2 9l6 6L20 2" stroke="#22a447" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0"/></svg>';
  let collapsed = false; // after Update: no card open, only the black pill on the set you're on
  let jumpToCurrent = false; // set by wk-to-current so the next mount scrolls to the lift you're on
  let mountedRoute = null; // route object last mounted, to detect a fresh entry into the log

  function header(w, ss) {
    const st = App.stats(w);
    const elapsed = (Date.now() - Date.parse(ss.startedAt || w.startedAt || nowIso())) / 1000;
    return `${backHeader(backLabel(), 'wk-log-back')}
      ${PC(195, 120, 57, 15, 500, '#55524c', clockLong(elapsed), 'height:18px')}
      <button class="tap reset abs" data-act="wk-finish" style="left:314px;top:44px;width:60px;height:44px;padding-left:8px;font-size:15px;font-weight:500;color:#161616;text-align:left">Finish</button>
      <div class="abs" style="left:24px;top:88px;width:342px;height:4px;border-radius:2px;background:#e6e4e0"></div>
      <div class="abs" style="left:24px;top:88px;width:${st.setsTotal ? (342 * st.setsDone / st.setsTotal).toFixed(1) : 0}px;height:4px;border-radius:2px;background:#161616"></div>`;
  }

  /** The set you'll log next: the current lift's next set, or (after its last set) the next unfinished lift's first. */
  function upcoming(w, ss) {
    const n = w.exercises.length; const base = ss.rest ? ss.rest.ei : ss.exIndex; const order = w.exercises.map((_, k) => (base + k) % n);
    for (const ei of order) { const si = w.exercises[ei].sets.findIndex((x) => !res(x)); if (si >= 0 && !w.exercises[ei].minutesOnly) return { ei, si }; }
    return null;
  }
  /** Normal mode: every lift is a white card (name, Edit, one row per set); the set you're on opens the dark log card inside it. */
  const ROW = 36;
  const setRow = (top, n, txt, rpe, state, act, aria) => `${act ? `<button class="tap reset abs" ${act} aria-label="${esc(aria)}" style="left:16px;top:${top - 6}px;width:358px;height:${ROW}px"></button>` : ''}
    <span class="abs" aria-hidden="true" style="left:34px;top:${top}px;width:24px;height:24px;border-radius:12px;display:grid;place-items:center;font-size:12px;font-weight:600;pointer-events:none;${state === 'done' ? 'background:#161616;color:#fff' : 'background:#e6e4e0;color:#161616'}">${n}</span>
    <p class="abs nowrap" style="left:70px;top:${top + 2}px;font-size:15px;pointer-events:none;color:${state === 'skip' ? '#73706b' : '#161616'};${state === 'skip' ? 'text-decoration:line-through' : ''}">${esc(txt)}</p>
    ${rpe ? `<p class="abs nowrap" style="right:${act ? 58 : 34}px;top:${top + 3}px;font-size:14px;font-weight:500;color:#55524c;text-align:right;pointer-events:none">${rpe}</p>` : ''}
    ${act ? `<svg class="abs" width="16" height="4" viewBox="0 0 16 4" aria-hidden="true" style="left:337px;top:${top + 10}px;pointer-events:none"><circle cx="2" cy="2" r="2" fill="#161616"/><circle cx="8" cy="2" r="2" fill="#161616"/><circle cx="14" cy="2" r="2" fill="#161616"/></svg>` : ''}`;
  function normalBody(iso, w, ss) {
    const cur = ss.rest ? ss.rest.ei : ss.exIndex;
    let y = 112; let h = '';
    const up = upcoming(w, ss);
    const editingAny = !!(edit && edit.src === 'log' && edit.iso === iso);
    const pillMode = editingAny || collapsed; // no card open: the set you're on shows as the black pill
    const here = ss.rest ? { ei: ss.rest.ei, si: ss.rest.si } : up;
    w.exercises.forEach((e, ei) => {
      const Y = y; const isCur = ei === cur; let c = '';
      if (isCur) c += `<span id="wk-current" data-y="${Y}"></span>`;
      c += `<p class="abs nowrap" data-hold="${ei}" style="left:34px;top:${Y + 16}px;max-width:244px;overflow:hidden;text-overflow:ellipsis;font-size:17px;font-weight:600;color:#161616">${esc(e.name)}</p>`;
      if (!e.minutesOnly) c += `<button class="tap reset abs" data-act="wk-swap-open" data-arg="${ei}" aria-label="Swap ${esc(e.name)}" style="left:286px;top:${Y + 6}px;width:38px;height:44px"><img src="${A}swap-icon.svg" width="34" height="34" alt="" style="margin-top:5px"></button>`;
      c += `<button class="tap reset abs" data-act="wk-note-open" data-arg="${ei}" aria-label="${e.note ? 'Edit note' : 'Add note'}" style="left:326px;top:${Y + 6}px;width:38px;height:44px"><img src="${A}${e.note ? 'note-icon-on.svg' : 'note-icon.svg'}" width="34" height="34" alt="" style="margin-top:5px"></button>`;
      let r = Y + 52;
      if (e.note) {
        c += `<button class="tap reset abs" data-act="wk-note-open" data-arg="${ei}" aria-label="Edit note" style="left:16px;top:${r - 6}px;width:358px;height:28px">
          <span class="abs" style="left:18px;top:4px;width:3px;height:18px;border-radius:2px;background:rgba(85,82,76,.4)"></span>
          <span class="abs nowrap" style="left:30px;top:4px;max-width:310px;overflow:hidden;text-overflow:ellipsis;font-size:14px;color:#55524c">${esc(e.note)}</span></button>`;
        r += 30;
      }
      if (e.minutesOnly) {
        const d = exDone(e);
        c += setRow(r, 1, `${e.minutesOnly} min`, '', d ? 'done' : 'open', '', '');
        r += ROW;
        if (!d && isCur) { c += `<button class="tap reset wk-black-btn" data-act="wk-timed-done" data-arg="${ei}" style="left:28px;top:${r + 2}px;width:334px;height:52px">Done</button>`; r += 62; }
      } else {
        const next = e.sets.findIndex((x) => !res(x));
        const editing = editingAny && edit.ei === ei;
        e.sets.forEach((st, si) => {
          const isRest = !pillMode && ss.rest && ss.rest.ei === ei && ss.rest.si === si;
          const isEdit = editing && edit.si === si;
          const isLog = isCur && !pillMode && !ss.rest && si === next;
          if (isRest || isEdit || isLog) {
            const top = r + 2;
            if (isRest) c += restCard(top, si + 1, st, ss, e);
            else if (isEdit) c += inputCard(top, `Set ${si + 1}`, edit, 'edit');
            else c += inputCard(top, `Set ${si + 1}`, { name: e.name, weight: st.weight, reps: st.reps, rpe: st.rpe != null ? st.rpe : (lastRpe(w) || 8) }, 'log');
            r = top + Math.round(LOG_H * 0.933) + 12; return;
          }
          if (pillMode && here && here.ei === ei && here.si === si) {
            const restLeft = ss.rest ? Math.max(0, (ss.restUntil - Date.now()) / 1000) : 0;
            const right = ss.rest ? `Rest ${F.clock(restLeft)}` : esc(setStr(st, e));
            c += `<button class="tap reset abs wk-dark" data-act="wk-to-current" aria-label="Current set: set ${si + 1}, ${right}" style="left:24px;top:${r - 5}px;width:342px;height:34px;border-radius:17px;box-shadow:none;background:linear-gradient(134.06deg,#333 14.286%,#080808 85.714%)">
              <span class="abs" style="left:5px;top:5px;width:24px;height:24px;border-radius:12px;display:grid;place-items:center;font-size:12px;font-weight:600;background:#fff;color:#161616">${si + 1}</span>
              ${P(46, 7, 15, 500, '#fff', right)}
              <span class="abs" style="left:318px;top:12px;width:10px;height:10px;border-radius:5px;background:#22a447"></span></button>`;
            r += ROW; return;
          }
          if (st.done || st.skipped) {
            c += setRow(r, si + 1, st.skipped ? 'Skipped' : setStr(st, e), st.done && st.rpe != null ? `RPE ${rpeLabel(+st.rpe)}` : '', st.skipped ? 'skip' : 'done',
              `data-act="wk-edit" data-arg="${ei}:${si}"`, `Edit set ${si + 1}, ${st.skipped ? 'skipped' : setStr(st, e)}`);
          } else {
            c += setRow(r, si + 1, setStr(st, e), `RPE ${st.reps <= 6 ? 8 : 7}`, 'open', '', '');
          }
          r += ROW;
        });
      }
      const ch = r + 8 - Y;
      h += `<div class="abs" role="group" aria-label="${esc(e.name)}" style="left:16px;top:${Y}px;width:358px;height:${ch}px;border-radius:24px;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.08)${isCur ? ';outline:1.5px solid rgba(22,22,22,.12)' : ''}"></div>${c}`;
      y = Y + ch + 12;
    });
    const addTop = y + 8;
    h += `<button class="tap reset wk-grey-btn" data-act="wk-add-open" data-arg="${iso}" style="left:77px;top:${addTop}px;width:236px;height:48px">${plus(68, 18, '#161616')}<span class="abs nowrap" style="left:88px;top:14px">Add exercise</span></button>`;
    return { html: h, bottom: addTop + 48 + 170 };
  }

  /** List / reorder mode (frames 42–44). */
  const LIST_TOP = 130, PITCH = 64;
  function listBody(iso, w, ss, reorder) {
    const order = w.exercises.map((e, i) => i);
    let disp = order;
    if (reorder && drag) { disp = order.filter((i) => i !== drag.from); disp.splice(drag.t, 0, drag.from); }
    const cur = ss.exIndex;
    let h = '';
    disp.forEach((ei, pos) => {
      const e = w.exercises[ei]; const y = LIST_TOP + PITCH * pos; const d = exDone(e);
      const lifted = reorder && drag && ei === drag.from;
      const right = reorder ? 330 : 366;
      const info = d && !e.minutesOnly ? `${e.sets.filter((x) => x.done).length} of ${e.sets.length}` : planStr(e);
      if (lifted) {
        h += `<div class="abs" style="left:24px;top:${y - 4}px;width:342px;height:56px;border-radius:16px;background:rgba(230,228,224,.7)"></div>`;
        return;
      }
      let row = '';
      row += d ? `<img class="abs" src="${A}exercise-done-check.svg" alt="" style="left:22px;top:${y + 6}px">` : ei === cur ? '' : P(24, y + 2, 14, 400, '#73706b', pos + 1);
      const curRow = ei === cur && !d;
      if (curRow) row += `<span class="abs" style="left:16px;top:${y - 8}px;width:358px;height:36px;border-radius:18px;background:#161616"></span>`
        + P(24, y + 2, 14, 400, 'rgba(255,255,255,.7)', pos + 1) + P(48, y, 17, 500, '#fff', esc(e.name))
        + PR(right - 22, y + 2, 14, 400, 'rgba(255,255,255,.75)', esc(info))
        + `<span class="abs" style="left:${right - 10}px;top:${y + 5}px;width:10px;height:10px;border-radius:5px;background:#22a447"></span>`;
      else row += P(48, y, 17, 500, '#161616', esc(e.name)) + PR(right, y + 2, 14, 400, '#73706b', esc(info));
      if (reorder) row += [3, 8, 13].map((o) => `<span class="abs" style="left:350px;top:${y + o}px;width:16px;height:2px;border-radius:1px;background:#73706b"></span>`).join('');
      row += line(24, y + 46, 342);
      if (reorder) h += `<div class="abs" data-row="${ei}" style="left:0;top:0;width:390px;height:0">${row}<div class="abs" data-grab="${ei}" style="left:16px;top:${y - 14}px;width:358px;height:60px"></div></div>`;
      else h += `${row}<button class="tap reset abs" data-act="wk-open" data-arg="${ei}" data-hold="${ei}" aria-label="${esc(e.name)}" style="left:16px;top:${y - 14}px;width:358px;height:60px"></button>`;
    });
    if (reorder && drag) {
      const e = w.exercises[drag.from]; const y = drag.rowTop0 + drag.dy;
      h += `<div class="abs" id="wk-lifted" style="left:16px;top:${y - 21}px;width:358px;height:64px;border-radius:18px;background:#fff;box-shadow:0 12px 28px rgba(0,0,0,.18);transform:rotate(1.5deg);z-index:5;pointer-events:none">
        ${P(36, 22, 17, 500, '#161616', esc(e.name))}
        ${PR(312, 24, 14, 400, '#73706b', esc(planStr(e)), 'right:46px')}
        ${[25, 30, 35].map((o) => `<span class="abs" style="left:330px;top:${o}px;width:16px;height:2px;border-radius:1px;background:#161616"></span>`).join('')}</div>`;
    }
    const lastLine = LIST_TOP + PITCH * (w.exercises.length - 1) + 46;
    const addTop = lastLine + 27;
    h += `<button class="tap reset wk-grey-btn" data-act="wk-add-open" data-arg="${iso}" style="left:77px;top:${addTop}px;width:236px;height:48px">${plus(68, 18, '#161616')}<span class="abs nowrap" style="left:88px;top:14px">Add exercise</span></button>`;
    return { html: h, bottom: addTop + 48 + 170 };
  }

  App.screen('workout-log', {
    live: true,
    render(params, s) {
      const iso = params.iso || App.todayIso; const w = App.workoutOf(iso);
      if (!w) return `<div class="screen">${UI.statusBar()}${backHeader(backLabel(), 'wk-log-back')}${UI.tabBar(rootTab())}${UI.homeIndicator()}</div>`;
      if (w.status === 'planned' || w.status === 'skipped') { w.status = 'in_progress'; w.startedAt = w.startedAt || nowIso(); }
      const ss = ensureSession(iso, w); sync(w, ss); App.save();
      const mode = params.mode || null;
      const body = mode ? listBody(iso, w, ss, mode === 'reorder') : normalBody(iso, w, ss);
      // shift content: the scroll area starts at y=100
      return `<div class="screen">
        ${UI.statusBar()}
        ${header(w, ss)}
        <div class="scroll${mode === 'reorder' ? ' wk-reorder' : ''}" data-scroll="log" style="top:100px;bottom:0">
          <div style="position:relative;height:${Math.max(744, body.bottom - 100)}px">
            <div class="abs" style="left:0;top:-100px;width:390px;height:${body.bottom}px">${body.html}</div>
          </div>
        </div>
        ${UI.scrollFade()}${UI.chatButton()}${UI.homeIndicator()}
      </div>`;
    },
    onMount(root, params) {
      bindHold(root, params.iso);
      const r = App.current();
      if (r !== mountedRoute || jumpToCurrent) {
        mountedRoute = r; jumpToCurrent = false;
        const anchor = root.querySelector('#wk-current'); const sc = root.querySelector('[data-scroll="log"]');
        if (anchor && sc) sc.scrollTop = Math.max(0, +anchor.dataset.y - 112);
      }
    },
  });

  App.act('wk-log-back', () => { edit = null; collapsed = false; peek = new Set(); goBackOr(rootTab()); });
  App.act('wk-open', (ei) => {
    ei = +ei;
    const iso = App.current().params.iso; const w = App.workoutOf(iso); const ss = ensureSession(iso, w);
    const cur = ss.rest ? ss.rest.ei : ss.exIndex;
    if (edit && edit.ei === ei) edit = null;
    if (ei !== cur) { if (peek.has(ei)) peek.delete(ei); else peek.add(ei); }
    // remember where things were, so the list can open/close smoothly instead of jumping
    const box = () => document.querySelector('#screen [data-scroll="log"] > div');
    const hdr = (b) => b && b.querySelector(`[data-act="wk-open"][data-arg="${ei}"]`);
    const add = (b) => b && b.querySelector('[data-act="wk-add-open"]');
    const b0 = box(); const h0 = hdr(b0), a0 = add(b0);
    const before = h0 && a0 && !App.current().params.mode ? { head: h0.offsetTop, add: a0.offsetTop, rows: [...b0.children].map((el) => ({ el, top: el.offsetTop })) } : null;
    if (App.current().params.mode) App.setParams({ mode: null }); else App.render();
    const b1 = box(); const h1 = hdr(b1), a1 = add(b1);
    if (!before || !h1 || !a1 || REDUCE_M.matches) return;
    const delta = a1.offsetTop - before.add; if (!delta) return;
    const ease = 'cubic-bezier(.32,.72,0,1)'; const start = h1.offsetTop + 40; // first row under this lift's name
    let k = 0;
    [...b1.children].forEach((el) => {
      const t = el.offsetTop; if (t < start) return;
      if (delta > 0 && t < start + delta) { // the sets that just opened drop in one after another
        el.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 40 + Math.min(6, Math.floor((t - start) / 40)) * 35, easing: ease, fill: 'backwards' }); k++;
      } else { // everything below glides to its new place
        el.animate([{ transform: `translateY(${-delta}px)` }, { transform: 'none' }], { duration: 360, easing: ease });
      }
    });
    if (delta < 0) { // closing: the sets fold away instead of vanishing
      const ghost = document.createElement('div'); ghost.className = 'abs'; ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { left: '0px', top: `${start}px`, width: '390px', height: `${-delta}px`, overflow: 'hidden', pointerEvents: 'none' });
      before.rows.forEach(({ el, top }) => { if (top >= start && top < start - delta) { const c = el.cloneNode(true); c.style.top = `${top - start}px`; c.removeAttribute('data-act'); ghost.appendChild(c); } });
      b1.appendChild(ghost);
      ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }], { duration: 220, easing: 'ease-out', fill: 'forwards' }).onfinish = () => ghost.remove();
    }
  });

  // ----- stepping / RPE (works on the edit draft when editing, else on the current set) -----
  function currentSet(iso) {
    const w = App.workoutOf(iso); const ss = ensureSession(iso, w); const e = w.exercises[ss.exIndex];
    const si = e.sets.findIndex((x) => !res(x)); return si < 0 ? null : { w, e, s: e.sets[si], si };
  }
  App.act('wk-step', (arg) => {
    const k = arg[0], dir = arg[1] === '+' ? 1 : -1;
    const apply = (o) => {
      if (k === 'w') { if (o.weight == null) { if (dir > 0) o.weight = 2.5; } else o.weight = Math.max(0, Math.round((o.weight + 2.5 * dir) * 10) / 10); }
      else { const t = App.timed(edit ? (edit.src === 'draft' ? adDraft : App.workoutOf(edit.iso)).exercises[edit.ei].name : currentSet(App.current().params.iso).e.name); o.reps = Math.max(1, o.reps + (t ? 5 : 1) * dir); }
    };
    if (edit) { apply(edit); App.render(); return; }
    const iso = App.current().params.iso; const c = currentSet(iso); if (!c) return;
    App.update(() => apply(c.s));
  });
  // RPE scrolls like the other pickers: drag or wheel steps it by 0.5, the numbers sliding along
  App.wheel('rpe', { axis: 'x', step: 50, move: (n) => {
    const c = edit ? null : currentSet(App.current().params.iso);
    const cur = edit ? edit.rpe : c && (c.s.rpe == null ? (lastRpe(c.w) || 8) : c.s.rpe); if (cur == null) return false;
    const nv = Math.max(6, Math.min(10, cur + 0.5 * n)); if (nv === cur) return false;
    App.actions['wk-rpe'](nv); return true;
  } });
  App.act('wk-rpe', (v) => {
    if (edit) { edit.rpe = +v; App.render(); return; }
    const c = currentSet(App.current().params.iso); if (!c) return;
    App.update(() => { c.s.rpe = +v; });
  });
  App.act('wk-timed-done', (ei) => {
    const iso = App.current().params.iso || App.todayIso; const w = App.workoutOf(iso); const e = w && w.exercises[+ei]; if (!e) return;
    if (App.s.session && App.s.session.exIndex !== +ei) return; // no skipping ahead
    App.update(() => { e.sets.forEach((x) => { x.done = true; }); const ss = ensureSession(iso, w); ss.rest = null; ss.restUntil = null; sync(w, ss); });
  });
  App.act('wk-log', () => {
    const iso = App.current().params.iso; const c = currentSet(iso); if (!c) return;
    const { w, e, s, si } = c;
    App.update((st) => {
      if (w.status !== 'in_progress') { w.status = 'in_progress'; w.startedAt = w.startedAt || nowIso(); }
      const ss = ensureSession(iso, w);
      if (s.rpe == null) s.rpe = lastRpe(w) || 8;
      s.done = true;
      // carry a changed weight/reps forward to this lift's remaining sets that still hold the plan
      e.sets.forEach((x, k) => { if (k > si && !res(x)) { if (x.weight === e.target.weight) x.weight = s.weight; if (x.reps === e.target.reps) x.reps = s.reps; } });
      const anyLeft = w.exercises.some((x) => x.sets.some((y) => !res(y)));
      if (anyLeft) { const total = restFor(e); ss.rest = { ei: ss.exIndex, si, total }; ss.restUntil = Date.now() + total * 1000; }
      else { ss.rest = null; ss.restUntil = null; }
    });
  });
  App.act('wk-to-current', () => {
    edit = null; collapsed = false; peek = new Set(); jumpToCurrent = true;
    if (App.current().params.mode) App.setParams({ mode: null }); else App.render();
  });
  App.act('wk-skip-set', () => {
    const iso = App.current().params.iso; const c = currentSet(iso); if (!c) return;
    App.update(() => {
      const ss = ensureSession(iso, c.w);
      c.s.skipped = true; c.s.done = false; ss.rest = null; ss.restUntil = null; sync(c.w, ss);
    });
    App.toast(`Set ${c.si + 1} skipped`, { undo: () => App.update(() => { c.s.skipped = false; const ss = ensureSession(iso, c.w); ss.exIndex = c.w.exercises.indexOf(c.e); }) });
  });
  // fix the reps of the set you just logged without leaving the rest timer
  App.act('wk-rest-reps', (arg) => {
    const iso = App.current().params.iso; const w = App.workoutOf(iso);
    const ss = ensureSession(iso, w); if (!ss.rest) return;
    const st = w.exercises[ss.rest.ei].sets[ss.rest.si]; const n = Math.max(1, st.reps + (App.timed(w.exercises[ss.rest.ei].name) ? 5 : 1) * Number(arg));
    if (n === st.reps) return;
    App.update(() => { st.reps = n; });
    const el = document.querySelector('#screen .wk-rest-reps');
    if (el && !REDUCE_M.matches) el.animate([{ transform: `translateY(${arg > 0 ? 8 : -8}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' });
  });
  App.act('wk-rest', (arg) => {
    const iso = App.current().params.iso; const w = App.workoutOf(iso);
    App.update(() => {
      const ss = ensureSession(iso, w); if (!ss.rest) return;
      if (arg === 'skip') { ss.rest = null; ss.restUntil = null; sync(w, ss); return; }
      const d = +arg; ss.restUntil = Math.max(Date.now(), ss.restUntil + d * 1000);
      if (d > 0) ss.rest.total += d; else ss.rest.total = Math.max(15, ss.rest.total + d);
    });
  });
  App.act('wk-edit', (arg) => {
    const iso = App.current().params.iso; const w = App.workoutOf(iso);
    const [ei, si] = arg.split(':').map(Number); const s = w.exercises[ei].sets[si];
    edit = { src: 'log', iso, ei, si, weight: s.weight, reps: s.reps, rpe: s.rpe == null ? 8 : s.rpe };
    App.render();
  });
  App.act('wk-edit-cancel', () => { const src = edit && edit.src; edit = null; if (src === 'draft' || src === 'saved') App.close(); else App.render(); });
  // Update: the button becomes a green check first, then everything closes (the card flows into the black pill)

  App.act('wk-update', () => {
    if (!edit || updating) return;
    const btn = document.querySelector('[data-act="wk-update"]');
    if (!btn || REDUCE_M.matches) { App.actions['wk-update-commit'](); return; }
    updating = true; App.render(); // re-renders keep the check (the log redraws every second for its timers)
    const nb = document.querySelector('#screen [data-act="wk-update"], .sheet-wrap [data-act="wk-update"]') || btn;
    nb.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.3,.6,.3,1)' });
    const chk = nb.querySelector('.wk-chk'); if (chk) chk.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 320, delay: 60, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards' });
    setTimeout(() => { updating = false; App.actions['wk-update-commit'](); }, 720);
  });
  App.act('wk-update-commit', () => {
    if (!edit) return; const ed = edit; edit = null;
    if (ed.src === 'log') { collapsed = true; peek = new Set(); }
    if (ed.src === 'draft') {
      const s = adDraft.exercises[ed.ei].sets[ed.si]; s.weight = ed.weight; s.reps = ed.reps; s.rpe = ed.rpe; s.done = true;
      App.close(); App.toast('Set updated'); return;
    }
    const w = App.workoutOf(ed.iso);
    App.update(() => { const s = w.exercises[ed.ei].sets[ed.si]; s.weight = ed.weight; s.reps = ed.reps; s.rpe = ed.rpe; if (s.skipped) { s.skipped = false; s.done = true; } });
    if (ed.src === 'saved') { App.close(); App.toast('Set updated'); }
  });

  // Set editor sheet for "Already did it" (reuses the frame 34 card)
  App.overlay('workout-set-sheet', {
    render() {
      if (!edit) return '';
      return `<div class="wk-dim" style="background:rgba(0,0,0,.38)" data-act="wk-edit-cancel"></div>${inputCard(237, `Set ${edit.si + 1}`, edit, 'edit')}`;
    },
  });

  // ----- 35 / 36 · Note -----
  let noteDraft = null; // { text, show }
  App.act('wk-note-open', (ei) => {
    const iso = App.current().params.iso; const e = App.workoutOf(iso).exercises[+ei];
    noteDraft = { text: e.note || '', show: e.noteShow !== false };
    App.open('workout-note', { iso, ei: +ei });
  });
  App.overlay('workout-note', {
    render(p) {
      const e = App.workoutOf(p.iso).exercises[p.ei]; const d = noteDraft || { text: '', show: true };
      const chips = [['Felt pain', 15], ['Used belt', 100], ['Paused reps', 190]];
      return `<div class="wk-dim" style="background:rgba(0,0,0,.38)" data-act="close"></div>
        <div class="abs wk-note wk-pop" role="dialog" aria-label="Note" style="left:24px;top:214px;width:342px;height:416px;border-radius:28px;background:#fefefe;box-shadow:0 16px 40px rgba(0,0,0,.18);overflow:hidden">
          ${P(24, 26, 24, 600, '#161616', 'Note')}
          ${P(24, 60, 15, 400, '#55524c', esc(e.name))}
          <div class="abs" style="left:16px;top:96px;width:310px;height:112px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,.95);box-shadow:0 8px 30px rgba(0,0,0,.12);overflow:hidden">
            <textarea class="abs" data-input="wk-note-text" aria-label="Note for ${esc(e.name)}" rows="2" style="left:19px;top:15px;width:276px;height:44px">${esc(d.text)}</textarea>
            ${chips.map(([c, x]) => `<button class="tap reset abs nowrap" data-act="wk-note-chip" data-arg="${c}" style="left:${x - 1}px;top:60px;height:32px;padding:0 12px;border-radius:16px;background:#f3f3f3;font-size:13px;font-weight:500;color:#161616">${c}</button>`).join('')}
          </div>
          ${P(32, 244, 15, 500, '#161616', 'Show next time')}
          <button class="tap reset abs" data-act="wk-note-show" role="switch" aria-checked="${d.show}" aria-label="Show next time" style="left:268px;top:238px;width:50px;height:30px">
            ${d.show ? `<img src="${A}switch-on.svg" width="50" height="30" alt="">` : '<svg width="50" height="30" viewBox="0 0 50 30"><rect width="50" height="30" rx="15" fill="#E6E4E0"/><circle cx="15" cy="15" r="12" fill="#FEFEFE"/></svg>'}</button>
          <button class="tap reset wk-black-btn" data-act="wk-note-done" style="left:16px;top:308px;width:310px;height:52px;border-radius:26px">Done</button>
          <button class="tap reset abs" data-act="close" style="left:138px;top:366px;width:66px;height:44px;font-size:15px;font-weight:500;color:#161616;text-align:center">Cancel</button>
        </div>`;
    },
    onMount(root) { const t = root.querySelector('.wk-note textarea'); if (t && !t.dataset.f) { t.dataset.f = 1; t.focus(); t.setSelectionRange(t.value.length, t.value.length); } },
  });
  App.input('wk-note-text', (v) => { if (noteDraft) noteDraft.text = v; });
  App.act('wk-note-chip', (c, el) => {
    if (!noteDraft) return; const t = noteDraft.text.trim();
    noteDraft.text = t ? `${t}, ${c.toLowerCase()}` : c;
    const ta = el.closest('.wk-note').querySelector('textarea'); if (ta) ta.value = noteDraft.text;
  });
  App.act('wk-note-show', () => { if (noteDraft) { noteDraft.show = !noteDraft.show; App.render(); } });
  App.act('wk-note-done', () => {
    const o = App.overlays[App.overlays.length - 1]; const w = App.workoutOf(o.params.iso); const e = w.exercises[o.params.ei];
    const d = noteDraft; noteDraft = null; App.overlays.pop();
    App.update(() => { e.note = d.text.trim(); e.noteShow = d.show; });
  });

  // ----- 39 / 40 / 41 · Swap -----
  function swapOptions(w, e) {
    const have = new Set(w.exercises.map((x) => x.name));
    return App.library.filter((l) => l.muscle === e.muscle && !have.has(l.name));
  }
  App.act('wk-swap-open', (ei) => App.open('workout-swap', { iso: App.current().params.iso, ei: +ei, scope: 'today' }));
  App.overlay('workout-swap', {
    render(p) {
      const w = App.workoutOf(p.iso); const e = w.exercises[p.ei]; const opts = swapOptions(w, e);
      const today = p.scope !== 'all';
      const rows = opts.map((l, i) => {
        const y = 28 + 72 * i;
        return `${i ? line(24, y - 14, 342, 'line-sheet.svg') : ''}
          <button class="tap reset abs" data-act="wk-swap-pick" data-arg="${esc(l.name)}" aria-label="Swap to ${esc(l.name)}" style="left:0;top:${y - 14}px;width:390px;height:72px">
            ${P(24, 14, 17, 500, '#161616', esc(l.name))}
            ${P(24, 40, 13, 400, '#73706b', `${e.sets.length} × ${App.repsOf(l.name, l.reps)}${l.weight == null ? '' : ' · ' + F.kg(l.weight)}`)}
            <img class="abs" src="${A}chevron-right.svg" alt="" style="left:355.1px;top:25.1px"></button>`;
      }).join('');
      const h = 470;
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="close"></div>
        <div class="wk-sheet" style="top:${844 - h}px;height:${h}px" role="dialog" aria-label="Swap ${esc(e.name)}">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:#e6e4e0"></div>
          ${P(24, 36, 22, 600, '#161616', `Swap ${esc(lowerFirst(e.name))}`, 'max-width:280px;overflow:hidden;text-overflow:ellipsis')}
          <button class="tap reset abs" data-act="close" style="left:306px;top:28px;width:76px;height:40px;padding-left:10px;font-size:15px;font-weight:500;color:#73706b;text-align:left">Cancel</button>
          <div class="abs" role="radiogroup" style="left:24px;top:82px;width:342px;height:40px;border-radius:20px;background:#e6e4e0;overflow:hidden">
            <div class="abs" style="left:${today ? 3 : 171}px;top:3px;width:168px;height:34px;border-radius:17px;background:#161616"></div>
            <button class="tap reset abs" role="radio" aria-checked="${today}" data-act="wk-swap-scope" data-arg="today" style="left:3px;top:0;width:168px;height:40px;text-align:center;font-size:14px;font-weight:500;color:${today ? '#fff' : '#161616'}">Just today</button>
            <button class="tap reset abs" role="radio" aria-checked="${!today}" data-act="wk-swap-scope" data-arg="all" style="left:171px;top:0;width:168px;height:40px;text-align:center;font-size:14px;font-weight:500;color:${today ? '#161616' : '#fff'}">From now on</button>
          </div>
          <div class="scroll" style="top:128px;bottom:0"><div style="position:relative;height:${28 + 72 * opts.length + 30}px">${rows}</div></div>
        </div>`;
    },
  });
  App.act('wk-swap-scope', (v) => { const o = App.overlays[App.overlays.length - 1]; o.params.scope = v; App.render(); });
  function swapInto(e, l) {
    e.swappedFrom = e.swappedFrom || e.name; e.name = l.name; e.last = null; e.note = '';
    e.target = { sets: e.sets.length, reps: l.reps, weight: l.weight };
    e.sets.forEach((s) => { if (!s.done) { s.weight = l.weight; s.reps = l.reps; } });
  }
  App.act('wk-swap-pick', (name) => {
    const o = App.overlays[App.overlays.length - 1]; const { iso, ei, scope } = o.params;
    const w = App.workoutOf(iso); const e = w.exercises[ei]; const l = App.library.find((x) => x.name === name); if (!l) return;
    const before = App.clone(e); const oldName = e.name; const futures = [];
    App.overlays.pop();
    App.update(() => {
      swapInto(e, l); App.fillLast(w, iso);
      if (scope === 'all') {
        // apply to the same lift in this template for the next 8 weeks
        for (let k = 1; k <= 56; k++) {
          const d = App.addDays(iso, k); const fw = App.workoutOf(d);
          if (fw && fw.template === w.template && fw.status === 'planned') { const fe = fw.exercises.find((x) => x.name === oldName); if (fe) { futures.push({ d, id: fe.id, before: App.clone(fe) }); swapInto(fe, l); App.fillLast(fw, d); } }
        }
      }
    });
    App.toast(scope === 'all' ? 'Swapped from now on' : 'Swapped for today', {
      undo: () => App.update(() => {
        Object.assign(e, before);
        futures.forEach((f) => { const fw = App.workoutOf(f.d); const fe = fw.exercises.find((x) => x.id === f.id); if (fe) Object.assign(fe, f.before); });
      }),
    });
  });

  // ----- 43 / 44 · Hold, lift and drag to reorder -----
  function rowTopOf(pos) { return LIST_TOP + PITCH * pos; }
  function bindHold(root, iso) {
    const params = App.current().params;
    if (params.mode === 'reorder') {
      root.querySelectorAll('[data-grab]').forEach((el) => el.addEventListener('pointerdown', (ev) => {
        if (drag) return;
        const from = +el.dataset.grab; const pos = from;
        drag = { iso, from, t: pos, startY: ev.clientY, dy: 0, rowTop0: rowTopOf(pos) };
        ev.preventDefault(); App.render();
      }));
      return;
    }
    root.querySelectorAll('[data-hold]').forEach((el) => el.addEventListener('pointerdown', (ev) => {
      const ei = +el.dataset.hold; const y0 = ev.clientY; const x0 = ev.clientX;
      const lift = () => {
        cleanup();
        drag = { iso, from: ei, t: ei, startY: y0, dy: 0, rowTop0: rowTopOf(ei) };
        App.setParams({ mode: 'reorder' });
      };
      const timer = setTimeout(lift, 450); // hold to lift (touch)
      const move = (e2) => {
        const dy = Math.abs(e2.clientY - y0);
        if (ev.pointerType === 'mouse' && dy > 8) { lift(); return; } // mouse: press and drag lifts right away
        if (dy > 8 || Math.abs(e2.clientX - x0) > 8) cleanup();
      };
      const cleanup = () => { clearTimeout(timer); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', cleanup); window.removeEventListener('pointercancel', cleanup); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', cleanup); window.addEventListener('pointercancel', cleanup);
    }));
  }
  window.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const w = App.workoutOf(drag.iso); if (!w) return;
    drag.dy = (ev.clientY - drag.startY) / App.SCALE;
    const n = w.exercises.length;
    const t = Math.max(0, Math.min(n - 1, Math.round((drag.rowTop0 + drag.dy - LIST_TOP) / PITCH)));
    const lifted = document.getElementById('wk-lifted');
    if (t !== drag.t) { drag.t = t; App.render(); }
    else if (lifted) lifted.style.top = `${drag.rowTop0 + drag.dy - 21}px`;
  });
  const endDrag = () => {
    if (!drag) return;
    const d = drag; drag = null;
    const w = App.workoutOf(d.iso); if (!w) return;
    if (d.t === d.from) { App.setParams({ mode: null }); return; }
    const beforeIds = w.exercises.map((e) => e.id);
    App.update((s) => {
      const ss = ensureSession(d.iso, w);
      const curObj = w.exercises[ss.exIndex]; const restObj = ss.rest ? w.exercises[ss.rest.ei] : null;
      const [m] = w.exercises.splice(d.from, 1); w.exercises.splice(d.t, 0, m);
      // the lift you're on stays the lift you're on; reordering never skips sets
      ss.exIndex = Math.max(0, w.exercises.indexOf(curObj));
      if (restObj) ss.rest.ei = w.exercises.indexOf(restObj);
      peek = new Set();
    });
    App.setParams({ mode: 'list' });
    App.toast('Order changed', {
      undo: () => App.update(() => {
        const cur = w.exercises[App.s.session ? App.s.session.exIndex : 0];
        w.exercises.sort((a, b) => beforeIds.indexOf(a.id) - beforeIds.indexOf(b.id));
        if (App.s.session && cur) App.s.session.exIndex = w.exercises.indexOf(cur);
      }),
    });
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  // ----- 45 · Finish -----
  App.act('wk-finish', () => {
    const iso = App.current().params.iso; const w = App.workoutOf(iso); const st = App.stats(w);
    edit = null;
    if (st.left > 0) App.open('workout-finish', { iso }); else finishWorkout(iso);
  });
  App.overlay('workout-finish', {
    render(p) {
      const st = App.stats(App.workoutOf(p.iso));
      return `<div class="wk-dim" style="background:rgba(0,0,0,.38)" data-act="close"></div>
        <div class="abs wk-pop" role="alertdialog" aria-label="Finish workout?" style="left:24px;top:276px;width:342px;height:292px;border-radius:28px;background:#fff;box-shadow:0 16px 40px rgba(0,0,0,.18);overflow:hidden">
          ${P(24, 28, 24, 600, '#161616', 'Finish workout?')}
          ${P(24, 64, 15, 400, '#55524c', `You still have ${st.left} ${st.left === 1 ? 'set' : 'sets'} left.`, 'line-height:20px')}
          <button class="tap reset wk-black-btn" data-act="close" style="left:16px;top:108px;width:310px;height:56px">Keep going</button>
          <button class="tap reset abs" data-act="wk-finish-anyway" style="left:16px;top:176px;width:310px;height:56px;border-radius:30px;background:#fff;border:1.5px solid #161616;font-size:17px;font-weight:500;color:#161616;text-align:center">Finish anyway</button>
          <button class="tap reset abs" data-act="wk-finish-later" style="left:16px;top:240px;width:310px;height:40px;font-size:15px;font-weight:500;color:#55524c;text-align:center">Save and finish later</button>
        </div>`;
    },
  });
  function avgRpe(w) {
    const r = w.exercises.flatMap((e) => e.sets).filter((s) => s.done && s.rpe != null).map((s) => s.rpe);
    return r.length ? Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 2) / 2 : null;
  }
  function finishWorkout(iso) {
    const w = App.workoutOf(iso);
    App.update((s) => {
      w.status = 'done'; w.finishedAt = nowIso(); w.savedFor = iso; w.startedAt = w.startedAt || (s.session && s.session.startedAt) || w.finishedAt;
      const r = avgRpe(w); if (r != null) w.effort = r;
      if (s.session && s.session.iso === iso) s.session = null;
    });
    App.replace('workout-saved', { iso });
  }
  App.act('wk-finish-anyway', () => { const iso = App.overlays[App.overlays.length - 1].params.iso; finishWorkout(iso); });
  App.act('wk-finish-later', () => { App.tab('today'); App.toast('Workout saved for later'); });

  // =====================================================================
  // 32 / 46 · Workout saved
  // =====================================================================
  const bestE1rm = (e) => { const d = e.sets.filter((s) => s.done && s.weight != null); return d.length ? Math.max(...d.map((s) => App.e1rm(s.weight, s.reps))) : null; };
  function highlight(w, iso) {
    let best = null;
    w.exercises.forEach((e) => {
      const now = bestE1rm(e); if (now == null) return;
      const prev = App.lastPerformance(e.name, iso); const pe = prev && prev.weight != null ? App.e1rm(prev.weight, prev.reps) : null;
      const delta = pe == null ? null : now - pe;
      if (!best || (delta != null && (best.delta == null || delta > best.delta))) best = { e, now, delta };
    });
    if (!best) return null;
    const series = [];
    Object.keys(App.s.days).sort().forEach((k) => {
      if (k > iso) return;
      App.s.days[k].items.forEach((it) => {
        if (it.kind !== 'workout' || (it !== w && it.status !== 'done')) return;
        const ex = it.exercises.find((x) => x.name === best.e.name); if (!ex) return;
        const v = bestE1rm(ex); if (v != null) series.push({ iso: k, v });
      });
    });
    best.series = series;
    return best;
  }
  function chart(series) {
    if (series.length < 2) return '';
    const W0 = 254, H0 = 96, X0 = 56, Y0 = 111.6;
    const vals = series.map((p) => p.v);
    let lo = Math.floor(Math.min(...vals) / 10) * 10, hi = Math.ceil(Math.max(...vals) / 10) * 10; if (hi === lo) hi = lo + 10;
    const pts = series.map((p, i) => [X0 + (W0 * i) / (series.length - 1), Y0 + H0 - ((p.v - lo) / (hi - lo)) * H0]);
    const last = pts[pts.length - 1];
    const months = []; let lastM = null; let lastX = -99;
    series.forEach((p, i) => { const m = p.iso.slice(0, 7); if (m !== lastM) { lastM = m; if (pts[i][0] - lastX >= 40) { months.push(`${P(pts[i][0], 224.6, 12, 400, 'rgba(255,255,255,.5)', F.monthShort(p.iso))}`); lastX = pts[i][0]; } } });
    return `<svg class="abs" width="342" height="250" viewBox="0 0 342 250" style="left:0;top:0" aria-hidden="true">
        <polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <img class="abs" src="${A}trend-ellipse.svg" alt="" style="left:${(last[0] - 6).toFixed(1)}px;top:${(last[1] - 6).toFixed(1)}px;width:12px;height:12px">
      <p class="abs nowrap" style="right:${342 - 44}px;top:106.2px;font-size:12px;color:rgba(255,255,255,.5)">${hi}</p>
      <p class="abs nowrap" style="right:${342 - 44}px;top:192.6px;font-size:12px;color:rgba(255,255,255,.5)">${lo}</p>
      ${months.join('')}`;
  }
  // "2026-11-30T08:22" (stored local) or a full ISO time (stamped live) → "08:22"
  const clockOf = (ts) => (/[zZ]|[+-]\d\d:\d\d$/.test(ts) ? (() => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; })() : ts.slice(11, 16));
  App.screen('workout-saved', {
    render(params) {
      const iso = params.iso; const w = App.workoutOf(iso);
      if (!w) return `<div class="screen">${UI.statusBar()}</div>`;
      const st = App.stats(w); const forIso = w.savedFor || iso;
      const hl = highlight(w, iso);
      const dur = w.durationMin || Math.max(1, Math.round(((w.finishedAt ? Date.parse(w.finishedAt) : Date.now()) - Date.parse(w.startedAt || w.finishedAt || nowIso())) / 60000));
      const done = w.exercises.filter((e) => !e.minutesOnly).flatMap((e) => e.sets).filter((s) => s.done);
      const withRpe = done.filter((s) => s.rpe != null);
      const hard = withRpe.filter((s) => s.rpe >= 7).length;
      const effort = avgRpe(w) != null ? avgRpe(w) : w.effort;
      const frac = st.setsTotal ? st.setsDone / st.setsTotal : 0; const C = 2 * Math.PI * 22;
      const metric = (left, top, big, unit, title, sub) => `<div class="abs" style="left:${left}px;top:${top}px;width:165px;height:160px;border-radius:24px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,.08);overflow:hidden">
          <div class="abs nowrap" style="left:16px;top:12px;display:flex;align-items:baseline;gap:4px"><span style="font-size:40px;font-weight:300;color:#161616">${big}</span><span style="font-size:16px;color:#161616">${unit}</span></div>
          ${P(18, 108, 17, 600, '#161616', title)}${P(18, 131, 14, 400, '#55524c', sub)}</div>`;
      let hlHtml = '';
      if (hl) {
        const d = hl.delta; const first = hl.series[0];
        hlHtml = `<div class="abs" style="left:4px;top:132px;width:342px;height:250px;overflow:hidden">
          ${P(20, 18, 14, 400, 'rgba(255,255,255,.7)', `${esc(hl.e.name)} · est. 1RM`)}
          ${P(20, 40, 30, 600, d == null || d >= 0 ? '#22a447' : '#fff', d == null ? `${hl.now} kg` : `${d >= 0 ? '+' : '−'}${Math.abs(d)} kg`)}
          ${P(20, 80, 13, 400, 'rgba(255,255,255,.75)', `${hl.now} kg${first && first.iso < forIso && hl.series.length > 1 ? ` · ${hl.now - first.v >= 0 ? '+' : '−'}${Math.abs(hl.now - first.v)} kg since ${F.monthShort(first.iso)}` : ''}`)}
          ${chart(hl.series)}</div>`;
      }
      return `<div class="screen">
        <div class="abs" style="left:0;top:0;width:390px;height:520px;background-image:linear-gradient(180deg,#333 0%,#0a0a0a 72%,rgba(10,10,10,.6) 84%,rgba(10,10,10,0) 100%)"></div>
        ${UI.statusBar(true)}
        ${img('saved-ellipse.svg', 24, 62, 'width:32px;height:32px')}
        ${img('saved-check.svg', 31.4, 71.4)}
        ${P(66, 60, 28, 600, '#fff', 'Workout saved')}
        ${P(24, 104, 15, 400, 'rgba(255,255,255,.7)', `${esc(w.title)} · ${F.wdNum(forIso)}${w.finishedAt ? ` · Completed ${clockOf(w.finishedAt)}` : ''}`)}
        ${hlHtml}
        <div class="abs" style="left:24px;top:388px;width:165px;height:160px;border-radius:24px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,.08);overflow:hidden">
          <svg class="abs" width="48" height="48" viewBox="0 0 48 48" style="left:18px;top:16px" aria-hidden="true">
            <circle cx="24" cy="24" r="22" stroke-width="4" stroke="#E6E4E0" fill="none"/>
            <circle cx="24" cy="24" r="22" stroke-width="4" stroke="#161616" fill="none" stroke-linecap="round" stroke-dasharray="${(C * frac).toFixed(2)} ${C.toFixed(2)}" transform="rotate(-90 24 24)"${frac === 0 ? ' opacity="0"' : ''}/></svg>
          ${PC(42, 48, 30, 17, 500, '#161616', st.setsDone)}
          ${P(18, 108, 17, 600, '#161616', 'Sets complete')}${P(18, 131, 14, 400, '#55524c', `${st.setsDone} of ${st.setsTotal} planned`)}
        </div>
        ${metric(201, 388, dur, 'min', 'Duration', `Planned ${w.minutes} min`)}
        ${metric(24, 572, withRpe.length ? hard : '–', 'sets', 'Hard sets', `of ${done.length} working sets`)}
        ${metric(201, 572, effort != null ? rpeLabel(effort) : '–', 'RPE', 'Effort', 'Target 7–8')}
        <button class="tap reset wk-grey-btn" data-act="wk-saved-edit" data-arg="${iso}" style="left:24px;top:756px;width:165px;height:56px;border-radius:28px;font-size:17px;display:flex;align-items:center;justify-content:center">Edit workout</button>
        <button class="tap reset wk-black-btn" data-act="wk-saved-done" style="left:201px;top:756px;width:165px;height:56px">Done</button>
        ${UI.homeIndicator()}
      </div>`;
    },
  });
  // opened from a list (Today, Program, Calendar) → back to it; straight after finishing → Today
  App.act('wk-saved-done', () => { if (App.current().params.review && App.routes.length > 1) App.back(); else App.tab('today'); });
  App.act('wk-saved-edit', (iso) => App.go('workout-overview', { iso, edit: true }));
  // ----- set → set liquid bridge -----
  // Switching sets never fades. The dark card's leading edge reaches out as a round tongue of liquid to the set
  // you're going to and connects; then the card drains into it from the far side (narrowing and rounding as it
  // empties) while the liquid pools at the tongue's tip and fills the new card back from there. A gooey filter (blur +
  // alpha threshold) melts the pieces into one surface, so every join is a soft rounded neck.
  const REDUCE_M = matchMedia('(prefers-reduced-motion: reduce)');
  const ioEase = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const outEase = (x) => { x = Math.min(1, Math.max(0, x)); return 1 - Math.pow(1 - x, 3); };
  const mix = (a, b, p) => a + (b - a) * p;
  function devRect(el) {
    const d = document.querySelector('.device').getBoundingClientRect(), r = el.getBoundingClientRect(), k = App.SCALE;
    return { x: (r.left - d.left) / k, y: (r.top - d.top) / k, w: r.width / k, h: r.height / k };
  }
  let stopBridge = null;
  function bridge(A, oldClone, nuEl) {
    if (stopBridge) stopBridge();
    const B = devRect(nuEl); const W = 390, H = 844, CX = 195, TONGUE = 168; // a thick neck, so it reads as one body of liquid moving, not a thread
    const sc = document.querySelector('#screen [data-scroll="log"]'); const v = sc ? devRect(sc) : { x: 0, y: 0, w: W, h: H };
    const down = B.y + B.h / 2 > A.y + A.h / 2, dir = down ? 1 : -1;
    const aLead = down ? A.y + A.h : A.y, aTrail = down ? A.y : A.y + A.h; // A's edge facing the move, and its far side
    const bLead = down ? B.y + B.h : B.y, bArrive = down ? B.y : B.y + B.h; // B's far edge (the tongue's target), and its near edge
    const RAD = parseFloat(getComputedStyle(nuEl).borderTopLeftRadius) || 30;
    // the cards' own gradient (134°), laid over the destination so the shape ends exactly as the real card
    const ang = (134.06 * Math.PI) / 180, dx = Math.sin(ang), dy = -Math.cos(ang), len = Math.abs(B.w * dx) + Math.abs(B.h * dy);
    const gx = B.x + B.w / 2, gy = B.y + B.h / 2;
    const layer = document.createElement('div'); layer.className = 'morph-layer';
    layer.style.clipPath = `inset(${v.y}px ${W - v.x - v.w}px ${H - v.y - v.h}px ${v.x}px)`; // stays under the header and tab bar
    layer.innerHTML = `<style>#screen .wk-dark{visibility:hidden}</style>
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0;overflow:visible">
      <defs><filter id="wk-goo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="11"/>
        <feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 30 -14"/></filter>
        <linearGradient id="wk-goo-fill" gradientUnits="userSpaceOnUse" x1="${gx - (dx * len) / 2}" y1="${gy - (dy * len) / 2}" x2="${gx + (dx * len) / 2}" y2="${gy + (dy * len) / 2}">
          <stop offset=".14286" stop-color="#333"/><stop offset=".85714" stop-color="#080808"/></linearGradient></defs>
      <g filter="url(#wk-goo)" fill="url(#wk-goo-fill)"><rect class="s"/><rect class="g"/><rect class="n"/></g></svg>`;
    document.querySelector('.device').appendChild(layer);
    const [rs, rg, rn] = ['s', 'g', 'n'].map((c) => layer.querySelector(`rect.${c}`));
    // the old card's words, lifted off its surface and dissolving as it starts to move
    Object.assign(oldClone.style, { left: `${A.x}px`, top: `${A.y}px`, margin: 0, background: 'none', boxShadow: 'none', visibility: 'visible' });
    oldClone.removeAttribute('role'); oldClone.setAttribute('aria-hidden', 'true'); oldClone.classList.remove('wk-dark'); oldClone.classList.add('abs');
    Object.assign(oldClone.style, { position: 'absolute', width: `${A.w}px`, height: `${A.h}px`, overflow: 'hidden', color: '#fff' });
    layer.appendChild(oldClone);
    const span = (el, cx, e1, e2, w, rad) => { // a vertical piece between two edges, centred on cx
      const y0 = Math.min(e1, e2), h = Math.abs(e2 - e1);
      el.setAttribute('x', (cx - w / 2).toFixed(1)); el.setAttribute('y', y0.toFixed(1)); el.setAttribute('width', Math.max(0, w).toFixed(1)); el.setAttribute('height', h.toFixed(1));
      el.setAttribute('rx', Math.min(rad, h / 2, w / 2).toFixed(1));
    };
    // ≈0.42 s overall (was 0.6 s); the three beats overlap more so it flows as one movement
    const END = 420, FADE = 110; let t = 0, last = performance.now(), raf = 0, done = false;
    const paint = () => {
      // 1 · the tongue reaches out of the leading edge all the way across (0–180 ms), its tail pulled in last
      const tip = mix(aLead, bLead, outEase(t / 180)), tail = mix(aLead, bLead, ioEase((t - 250) / 170));
      span(rn, CX, tail - dir * 20, tip, TONGUE, TONGUE / 2);
      // 2 · the old card drains toward its leading edge, narrowing only a little as it empties (90–340 ms)
      const ps = ioEase((t - 90) / 250);
      span(rs, CX, mix(aTrail, aLead, ps), aLead, mix(A.w, A.w * 0.7, ps), mix(30, 200, ps));
      // 3 · the liquid pools at the tongue's tip and the new card fills back from there, widening (50–390 ms)
      const pg = ioEase((t - 50) / 340), pw = ioEase((t - 90) / 300); // starts filling while the old card still drains, so the volume never dips
      span(rg, CX, bLead, mix(bLead, bArrive, pg), mix(B.w * 0.7, B.w, pw), mix(200, RAD, pw));
      oldClone.style.opacity = (1 - Math.min(1, t / 100)).toFixed(3);
      const sheet = layer.firstElementChild;
      if (t > END) { sheet.disabled = true; layer.style.opacity = (1 - Math.min(1, (t - END) / FADE)).toFixed(3); } // the real card's words arrive
      else sheet.disabled = false;
    };
    const frame = (now) => {
      if (done) return;
      t += Math.min(34, now - last) / (App.MOTION_SLOW || 1); last = now; paint();
      if (t < END + FADE) { raf = requestAnimationFrame(frame); return; }
      finish();
    };
    const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); layer.remove(); if (stopBridge === finish) stopBridge = null; };
    stopBridge = finish;
    App._bridgeAt = (ms) => { cancelAnimationFrame(raf); t = ms; paint(); }; // dev: freeze at a time
    paint(); raf = requestAnimationFrame(frame);
  }
  /** Wraps a set-switching action: remembers where the dark card was, runs it, and bridges to where it is now. */
  function liquidSwitch(name) {
    const fn = App.actions[name]; if (!fn) return;
    App.act(name, (...args) => {
      const old = document.querySelector('#screen .wk-dark');
      const before = old && !REDUCE_M.matches ? { r: devRect(old), clone: old.cloneNode(true) } : null;
      if (stopBridge) stopBridge();
      fn(...args);
      if (!before) return;
      const nu = document.querySelector('#screen .wk-dark'); if (!nu) return;
      const b = devRect(nu); if (Math.abs(b.y - before.r.y) < 6 && Math.abs(b.h - before.r.h) < 6) return; // same place: nothing travels
      bridge(before.r, before.clone, nu);
    });
  }
  /** Log → rest: the same card stays put; its height eases to the rest card's, the log controls fade out and the timer fades in. No liquid. */
  function inCardSwap(name) {
    const fn = App.actions[name]; if (!fn) return;
    App.act(name, (...args) => {
      const old = document.querySelector('#screen .wk-dark');
      const before = old && !REDUCE_M.matches ? { r: devRect(old), clone: old.cloneNode(true) } : null;
      if (stopBridge) stopBridge();
      fn(...args);
      const nu = document.querySelector('#screen .wk-dark');
      if (!before || !nu) return;
      const b = devRect(nu); const dh = before.r.h - b.h; const D = 340 * (App.MOTION_SLOW || 1);
      App._holdUntil = Date.now() + D + 60; // keep the 1 s timer redraw from cutting the animation
      const ease = 'cubic-bezier(.32,.72,0,1)';
      if (Math.abs(b.y - before.r.y) > 6) nu.animate([{ transform: `translateY(${before.r.y - b.y}px)` }, { transform: 'none' }], { duration: D, easing: ease });
      nu.animate([{ height: `${before.r.h}px` }, { height: `${b.h}px` }], { duration: D, easing: ease });
      const ghost = before.clone; ghost.removeAttribute('role'); ghost.setAttribute('aria-hidden', 'true');
      Object.assign(ghost.style, { left: '0px', top: '0px', background: 'none', boxShadow: 'none', pointerEvents: 'none', overflow: 'hidden' });
      ghost.classList.remove('wk-dark'); ghost.classList.add('abs');
      nu.appendChild(ghost);
      ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.97)' }], { duration: D * 0.45, easing: 'ease-out', fill: 'forwards' }).onfinish = () => ghost.remove();
      [...nu.children].forEach((c) => { if (c !== ghost) c.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: D * 0.6, delay: D * 0.35, easing: ease, fill: 'backwards' }); });
      // rows under the card follow its height instead of jumping
      [...nu.parentElement.children].forEach((c) => { if (c !== nu && c.offsetTop > nu.offsetTop) c.animate([{ transform: `translateY(${dh}px)` }, { transform: 'none' }], { duration: D, easing: ease }); });
    });
  }
  inCardSwap('wk-log');
  ['wk-edit', 'wk-to-current', 'wk-edit-cancel', 'wk-update-commit', 'wk-skip-set', 'wk-rest'].forEach(liquidSwitch);

})();
