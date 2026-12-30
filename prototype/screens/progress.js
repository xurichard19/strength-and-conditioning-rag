/* Progress tab — page 07 frames 77–87 (310:3415 … 312:93).
 * Routes
 *   'progress'      { range: '4w'|'12w'|'all' }                         77 / 81
 *   'lift'          { name, range, sel }                                78 / 79 / 80 (metric per lift in App.s.progressMetric)
 *   'metric'        { key: 'workouts'|'time'|'effort'|'sport'|'hardsets', range, sel }   82–86
 *   'sport-summary' { iso, itemId }                                     87
 * Every number is computed from App.s.days. Charts are inline SVG / divs drawn from that data. */
(function () {
  const { esc } = UI;
  const A = 'assets/progress/';
  const F = App.fmt;
  const C = () => App.cal; // helpers from calendar.js
  const MAIN_LIFTS = ['Back squat', 'Bench press', 'Deadlift', 'Overhead press'];
  const GREEN = '#22a447', RED = '#db332e', BLUE = '#2e6bff', AMBER = '#f5ba21';
  const RANGES = [['d', 'Day'], ['w', 'Week'], ['m', 'Month']]; // Day ≈ last 4 weeks, Week = 12 weeks, Month = everything
  const r1 = (n) => F.num(Math.round(n * 10) / 10);
  const half = (n) => F.num(Math.round(n * 2) / 2);
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  // ---------- data ----------
  const firstIso = () => Object.keys(App.s.days).filter((k) => App.s.days[k].items.some((i) => i.status === 'done')).sort()[0] || App.todayIso;
  function weeksFor(range) {
    const cur = App.mondayOf(App.todayIso);
    const n = range === 'd' || range === '4w' ? 4 : range === 'w' || range === '12w' ? 12 : Math.round((App.parse(cur) - App.parse(App.mondayOf(firstIso()))) / (7 * 86400000)) + 1;
    return Array.from({ length: Math.max(1, n) }, (_, i) => App.addDays(cur, -7 * (n - 1 - i)));
  }
  const rangeStart = (range) => weeksFor(range)[0];
  const sinceLabel = (range) => (range === 'd' || range === '4w' ? 'in 4 weeks' : range === 'w' || range === '12w' ? 'in 12 weeks' : `since ${F.monthShort(firstIso())}`);
  const tomorrow = () => App.addDays(App.todayIso, 1);

  /** One entry per completed session that logged the lift: best set by est. 1RM, volume. */
  function liftSessions(name, from, to) {
    return App.doneWorkouts(from, to || tomorrow()).map(({ iso, w }) => {
      const e = w.exercises.find((x) => x.name === name); if (!e) return null;
      const done = e.sets.filter((x) => x.done && x.weight != null); if (!done.length) return null;
      const best = done.reduce((b, x) => (App.e1rm(x.weight, x.reps) > App.e1rm(b.weight, b.reps) ? x : b));
      return { iso, w, e, best, e1rm: App.e1rm(best.weight, best.reps), volume: sum(done.map((x) => x.weight * x.reps)), sets: done.length, reps: sum(done.map((x) => x.reps)) };
    }).filter(Boolean);
  }
  function liftWeeks(name, range) {
    const weeks = weeksFor(range); const ss = liftSessions(name, weeks[0]);
    const out = weeks.map((mon) => { const s = ss.filter((x) => x.iso >= mon && x.iso < App.addDays(mon, 7)); return { mon, sessions: s, volume: sum(s.map((x) => x.volume)) }; });
    if (out.length > 1 && !out[out.length - 1].volume) out.pop(); // the current week has nothing logged yet
    return out;
  }
  const dayItems = (iso) => (App.s.days[iso] ? App.s.days[iso].items : iso >= App.todayIso && iso < App.addDays(App.mondayOf(App.todayIso), 7) ? App.day(iso).items : []);
  const weekItems = (mon) => Array.from({ length: 7 }, (_, d) => App.addDays(mon, d)).flatMap((iso) => dayItems(iso).map((it) => ({ iso, it })));
  const sportName = () => (App.s.profile && App.s.profile.sport) || 'Sport';
  const band = (n) => (App.effortBand ? App.effortBand(n).label : n <= 4 ? 'Easy' : n <= 7 ? 'Moderate' : 'Hard');
  const bandColor = (b) => (b === 'Easy' ? GREEN : b === 'Moderate' ? AMBER : RED);

  // ---------- shared chrome ----------
  function rangeToggle(range, dark, top) {
    const i = Math.max(0, RANGES.findIndex((r) => r[0] === range));
    const btns = RANGES.map(([k, label], j) => `<button class="tap reset abs" data-act="pg-range" data-arg="${k}" aria-pressed="${j === i}" style="left:${4 + 111.333 * j}px;top:4px;width:111.333px;height:32px;border-radius:16px;text-align:center;font-size:14px;font-weight:${j === i ? 500 : 400};color:${j === i ? (dark ? '#161616' : '#fff') : dark ? '#fff' : '#161616'};z-index:1">${label}</button>`).join('');
    return `<div class="abs" role="group" aria-label="Range" style="left:24px;top:${top}px;width:342px;height:40px;border-radius:20px;overflow:hidden;${dark ? 'background:rgba(255,255,255,0.12)' : 'background:#fff;box-shadow:0 8px 30px rgba(0,0,0,0.2)'}">
      <div class="abs seg-blob" data-seg="range" style="left:${4 + 111.333 * i}px;top:4px;width:111.333px;height:32px;border-radius:16px;background:${dark ? '#fff' : '#161616'}"></div>${btns}</div>`;
  }
  const backTo = (label, dark) => `<button class="tap reset abs" data-act="back" aria-label="Back to ${esc(label)}" style="left:5.5px;top:25px;width:180px;height:44px">
      <svg class="abs" style="left:17.4px;top:13.9px;overflow:visible" width="9.2" height="16.2" viewBox="0 0 9.2 16.2" fill="none" aria-hidden="true"><path d="M8.1 1.1L1.1 8.1L8.1 15.1" stroke="${dark ? '#fff' : '#161616'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <span class="abs nowrap" style="left:34.5px;top:12px;font-weight:500;font-size:16px;color:${dark ? '#fff' : '#161616'}">${esc(label)}</span></button>`;
  const shell = (inner, dark) => `<div class="screen">${UI.statusBar(dark)}${inner}
      <div class="abs pg-bg" style="left:0;top:738px;width:390px;height:106px;pointer-events:none;background:linear-gradient(to bottom, rgba(241,241,241,0), rgba(241,241,241,0.92) 45%, #f1f1f1)"></div>
      ${UI.tabBar(C().tabOf('progress'))}${UI.homeIndicator()}</div>`;
  const barX = (i, n) => { const slot = 318 / n; const w = Math.min(14, slot * 0.6); return { x: 48 + slot * i + (slot - w) / 2, w, cx: 48 + slot * i + slot / 2 }; };
  function monthLabels(isos, xs, top, color) {
    let lastX = -99; let out = ''; let prevM = null;
    isos.forEach((iso, i) => {
      const m = F.monthShort(iso); if (m === prevM) return; prevM = m;
      let x = xs[i] - 2; if (x > 366 - 22) x = 366 - 22; if (x < 48) x = 48;
      if (x - lastX < 34) return; lastX = x;
      out += `<p class="abs nowrap" style="left:${x}px;top:${top}px;font-size:11px;color:${color}">${m}</p>`;
    });
    return out;
  }
  // the big number on a detail page, set exactly like the preview card's (40 pt light + 15 pt unit)
  const bigNum = (n, u, top, dark) => `<div class="abs" style="left:24px;top:${top}px;display:flex;align-items:baseline;gap:5px;white-space:nowrap"><span style="font-weight:300;font-size:40px;line-height:47px;color:${dark ? '#fff' : '#161616'}">${n}</span>${u ? `<span style="font-size:15px;color:${dark ? 'rgba(255,255,255,0.7)' : '#55524c'}">${u}</span>` : ''}</div>`;
  const statBlock = (left, val, label, color) => `<p class="abs nowrap" style="left:${left}px;top:64px;font-weight:600;font-size:20px;color:${color || '#161616'}">${val}</p><p class="abs nowrap" style="left:${left}px;top:90px;font-size:12px;color:#55524c">${label}</p>`;
  const selCard = (top, h, inner, label) => `<div class="abs pg-sel" role="region" aria-live="polite" aria-label="${esc(label)}" style="left:24px;top:${top}px;width:342px;height:${h}px;border-radius:26px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden;white-space:nowrap">${inner}</div>`;
  const openLink = (top, text, act, arg) => `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg)}" style="left:6px;top:${top - 12}px;height:44px;padding:0 12px;font-weight:500;font-size:14px;color:#161616">${text}</button>`;
  const legend = (items) => { let x = 24; return items.map(([c, t]) => { const h = `<div class="abs" style="left:${x}px;top:261px;width:8px;height:8px;border-radius:4px;background:${c}"></div><p class="abs nowrap" style="left:${x + 12}px;top:258px;font-size:11px;color:#55524c">${t}</p>`; x += 12 + t.length * 6 + 17; return h; }).join(''); };
  const scrub = (cx, top, bottom, handleTop, dark, halo) => `<div class="abs" style="left:${cx - 0.5}px;top:${top}px;width:1px;height:${bottom - top}px;background:${dark ? 'rgba(255,255,255,0.45)' : 'rgba(22,22,22,0.35)'};pointer-events:none"></div>
      ${halo ? `<div class="abs" style="left:${cx - 22}px;top:${handleTop + (dark ? 8 : 7) - 22}px;width:44px;height:44px;border-radius:22px;background:${dark ? 'rgba(255,255,255,0.25)' : 'rgba(22,22,22,0.12)'};pointer-events:none"></div>` : ''}
      <img class="abs" src="${A}${dark ? 'scrub-handle' : 'scrub-handle-dark'}.svg" alt="" style="left:${cx - (dark ? 8 : 7)}px;top:${handleTop}px;width:${dark ? 16 : 14}px;height:${dark ? 16 : 14}px;pointer-events:none">`;

  // Chart scrubbing: the rendered chart registers x positions + keys; pointer down/drag selects the nearest.
  let chart = null; let dragging = false;
  const chartHit = (top, h, label) => `<div class="abs" data-chart role="img" aria-label="${esc(label)}" style="left:24px;top:${top}px;width:366px;height:${h}px;touch-action:none;cursor:pointer"></div>`;
  function bindChart(root) {
    const el = root.querySelector('[data-chart]'); if (!el || !chart) return;
    const c = chart;
    const pick = (ev, first) => {
      const r = root.getBoundingClientRect(); const x = ((ev.clientX - r.left) * 390) / r.width;
      let best = 0; c.xs.forEach((cx, i) => { if (Math.abs(cx - x) < Math.abs(c.xs[best] - x)) best = i; });
      const key = c.pick ? c.pick(c.keys[best], first) : c.keys[best];
      if (first || key !== App.current().params.sel) { App.current().params.sel = key; App.save(); App.render(); }
    };
    el.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); dragging = true; pick(ev, true);
      const move = (e) => { if (dragging) pick(e); };
      const up = () => { dragging = false; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); App.render(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
  }

  // ---------- 77 / 81 Progress home ----------
  const metricOf = (name) => ((App.s.progressMetric || {})[name] === 'volume' ? 'volume' : 'e1rm');
  function liftCard(name, left, top, range) {
    const ss = liftSessions(name, rangeStart(range));
    const vol = metricOf(name) === 'volume';
    const card = (inner, aria) => `<button class="tap reset abs" data-act="pg-lift" data-arg="${esc(name)}" data-morph-style="slide" aria-label="${esc(aria)}" style="left:${left}px;top:${top}px;width:165px;height:165px;border-radius:24px;overflow:hidden;background-image:linear-gradient(135deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%);color:#fff;text-align:left">
        <p class="abs nowrap" style="left:16px;top:16px;font-weight:500;font-size:15px;color:rgba(255,255,255,0.75)">${esc(name)}</p>
        <p class="abs nowrap" style="left:141px;top:12px;font-size:20px;color:rgba(255,255,255,0.6)">›</p>${inner}</button>`;
    const big = (n, u, s) => `<div class="abs" style="left:16px;top:38px;display:flex;gap:5px;white-space:nowrap"><span style="font-weight:300;font-size:40px;line-height:47px">${n}</span><span style="padding-top:7px;display:flex;flex-direction:column"><span style="font-size:15px;line-height:18px;color:rgba(255,255,255,0.7)">${u}</span><span style="font-size:11px;line-height:13px;color:rgba(255,255,255,0.7);opacity:0.75">${s}</span></span></div>`;
    const delta = (txt, c) => `<p class="abs nowrap" style="left:16px;top:90px;font-weight:500;font-size:14px;color:${c}">${txt}</p>`;
    if (!ss.length) return card(`${big('–', 'kg', vol ? 'per week' : 'est. 1RM')}${delta('No sessions yet', 'rgba(255,255,255,0.6)')}`, `${name}, no sessions in range`);
    if (vol) {
      const wk = liftWeeks(name, range); const last = wk[wk.length - 1]; const firstW = wk.find((x) => x.volume) || last;
      const pct = firstW.volume ? Math.round(((last.volume - firstW.volume) / firstW.volume) * 100) : 0;
      const mini = wk.slice(-8); const mx = Math.max(...mini.map((x) => x.volume), 1);
      const bars = mini.map((x, i) => { const h = Math.max(2, (20 * x.volume) / mx); const isLast = i === mini.length - 1; return `<div class="abs" style="left:${16 + 17 * i + (8 - mini.length) * 17}px;top:${148 - h}px;width:12px;height:${h}px;border-radius:3px;background:${isLast ? '#fff' : 'rgba(255,255,255,0.35)'}"></div>`; }).join('');
      const t = r1(last.volume / 1000);
      return card(`${big(t, 't', 'per week')}${delta(pct ? `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% since ${F.monthShort(firstW.mon)}` : `Same as ${F.monthShort(firstW.mon)} · holding`, pct > 0 ? GREEN : '#fff')}${bars}`, `${name}, ${t} tonnes per week`);
    }
    const first = ss[0], last = ss[ss.length - 1]; const d = last.e1rm - first.e1rm;
    const vals = ss.map((x) => x.e1rm); const lo = Math.min(...vals), hi = Math.max(...vals);
    const pts = ss.map((x, i) => [ss.length > 1 ? (133 * i) / (ss.length - 1) : 133, hi === lo ? 15 : 30 - ((x.e1rm - lo) / (hi - lo)) * 30]);
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    const end = pts[pts.length - 1];
    return card(`${big(last.e1rm, 'kg', 'est. 1RM')}${delta(d ? `${d > 0 ? '+' : '−'}${Math.abs(d)} kg since ${F.monthShort(first.iso)}` : `Same as ${F.monthShort(first.iso)} · holding`, d > 0 ? GREEN : '#fff')}
      <svg class="abs" style="left:16px;top:118px;overflow:visible" width="133" height="30" viewBox="0 0 133 30" fill="none"><path d="${path}" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <img class="abs" src="${A}trend-dot.svg" alt="" style="left:${16 + end[0] - 4}px;top:${118 + end[1] - 4}px;width:8px;height:8px">`, `${name}, estimated one-rep max ${last.e1rm} kilograms`);
  }

  function otherCards(range, top) {
    const weeks = weeksFor(range); const today = App.todayIso;
    // Workouts done · this month
    const ms = today.slice(0, 8) + '01'; let mDone = 0, mPlan = 0;
    Object.keys(App.s.days).forEach((iso) => { if (iso >= ms && iso <= today) App.s.days[iso].items.forEach((it) => { if (it.kind === 'workout' && (iso < today || it.status === 'done')) { mPlan++; if (it.status === 'done') mDone++; } }); });
    const frac = mPlan ? mDone / mPlan : 0; const Cc = 2 * Math.PI * 23.66;
    // Training time per week
    const wkMin = weeks.map((mon) => sum(weekItems(mon).filter((x) => x.it.status === 'done').map((x) => C().itemMin(x.it))));
    const withData = wkMin.filter((m) => m > 0); const avgH = withData.length ? sum(withData) / withData.length / 60 : 0;
    // Effort
    const sess = App.doneWorkouts(weeks[0], tomorrow()).map(({ iso, w }) => C().effortOf(w)).filter((e) => e != null);
    const inT = sess.filter((e) => e >= 7 && e <= 8).length;
    // Sport
    const sp = weeks.flatMap((mon) => weekItems(mon)).filter((x) => x.it.kind === 'sport' && x.it.status === 'done');
    // Hard sets
    const hs = hardSets(range);
    const big = (n, u) => `<div class="abs" style="left:16px;top:12px;display:flex;align-items:baseline;gap:4px;white-space:nowrap"><span style="font-weight:300;font-size:40px;color:#161616">${n}</span><span style="font-size:15px;color:#55524c">${u}</span></div>`;
    const card = (key, left, top, inner, title, sub, aria) => `<button class="tap reset abs" data-act="pg-metric-open" data-arg="${key}" data-morph-style="slide" aria-label="${esc(aria)}" style="left:${left}px;top:${top}px;width:165px;height:165px;border-radius:24px;overflow:hidden;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.14);text-align:left">
        ${inner}<p class="abs nowrap" style="left:16px;top:111px;font-weight:600;font-size:16px;color:#161616">${title}</p>
        <p class="abs nowrap" style="left:16px;top:133px;font-size:13px;color:#55524c">${sub}</p>
        <p class="abs nowrap" style="left:141px;top:12px;font-size:20px;color:rgba(22,22,22,0.45)">›</p></button>`;
    // Each preview is a small copy of its detail chart, with the same encoding: the area 16..149 × 62..98.
    const PX = 16, PW = 133, PT = 62, PH = 34;
    const line = (vals, lo, hi, band, dotColor) => {
      if (!vals.length) return `<div class="abs" style="left:${PX}px;top:${PT + PH / 2}px;width:${PW}px;height:1px;background:#e6e4e0"></div>`;
      const Yv = (v) => PT + PH - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * PH;
      const pts = vals.map((v, i) => [PX + (vals.length > 1 ? (PW * i) / (vals.length - 1) : PW), Yv(v)]);
      const end = pts[pts.length - 1];
      return `<div class="abs" style="left:${PX}px;top:${Yv(band[1])}px;width:${PW}px;height:${Yv(band[0]) - Yv(band[1])}px;background:rgba(34,164,71,0.14)"></div>
        <svg class="abs" style="left:0;top:0;overflow:visible" width="165" height="110" viewBox="0 0 165 110" fill="none">
          <path d="${pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')}" stroke="#161616" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          ${vals.map((v, i) => (dotColor && dotColor(v) ? `<circle cx="${pts[i][0].toFixed(1)}" cy="${pts[i][1].toFixed(1)}" r="2.5" fill="${dotColor(v)}"/>` : '')).join('')}
          <circle cx="${end[0].toFixed(1)}" cy="${end[1].toFixed(1)}" r="4" fill="#161616" stroke="#fff" stroke-width="2"/></svg>`;
    };
    const cols = (n) => { const gap = 4; const w = (PW - gap * (n - 1)) / n; return Array.from({ length: n }, (_, i) => ({ x: PX + i * (w + gap), w })); };
    // Training time: lifting (dark) under sport (blue) per week, the last 6 weeks
    const tw = weeks.slice(-6).map((mon) => { const its = weekItems(mon).filter((x) => x.it.status === 'done');
      return { l: sum(its.filter((x) => x.it.kind === 'workout').map((x) => C().itemMin(x.it))) / 60, s: sum(its.filter((x) => x.it.kind === 'sport').map((x) => x.it.minutes || 0)) / 60 }; });
    const tMax = Math.max(...tw.map((x) => x.l + x.s), 0.1); const tc = cols(tw.length);
    const timePrev = tw.map((x, i) => { const hl = (PH * x.l) / tMax, hs = (PH * x.s) / tMax;
      return `${hl ? `<div class="abs" style="left:${tc[i].x}px;top:${PT + PH - hl}px;width:${tc[i].w}px;height:${hl}px;background:#161616;${hs ? '' : 'border-radius:3px 3px 0 0'}"></div>` : ''}
        ${hs ? `<div class="abs" style="left:${tc[i].x}px;top:${PT + PH - hl - hs}px;width:${tc[i].w}px;height:${Math.max(0, hs - (hl ? 1 : 0))}px;background:${BLUE};border-radius:3px 3px 0 0"></div>` : ''}
        ${!hl && !hs ? `<div class="abs" style="left:${tc[i].x}px;top:${PT + PH - 2}px;width:${tc[i].w}px;height:2px;background:#e6e4e0"></div>` : ''}`; }).join('');
    const twAll = weeks.map((mon) => { const its = weekItems(mon).filter((x) => x.it.status === 'done');
      return { l: sum(its.filter((x) => x.it.kind === 'workout').map((x) => C().itemMin(x.it))) / 60, s: sum(its.filter((x) => x.it.kind === 'sport').map((x) => x.it.minutes || 0)) / 60 }; }).filter((x) => x.l + x.s > 0);
    const lastT = { l: twAll.length ? sum(twAll.map((x) => x.l)) / twAll.length : 0, s: twAll.length ? sum(twAll.map((x) => x.s)) / twAll.length : 0 }; // weekly averages
    // Sport: one block per session, coloured by how hard it was, the last 6 weeks
    const sw = weeks.slice(-6).map((mon) => sp.filter((x) => x.iso >= mon && x.iso < App.addDays(mon, 7)));
    const sMax = Math.max(2, ...sw.map((x) => x.length)); const sc = cols(sw.length); const bh = (PH - 2 * (sMax - 1)) / sMax;
    const sportPrev = sw.map((ss, i) => ss.length ? ss.map((x, k) => `<div class="abs" style="left:${sc[i].x}px;top:${PT + PH - (bh + 2) * (k + 1) + 2}px;width:${sc[i].w}px;height:${bh}px;border-radius:${k === ss.length - 1 ? '3px 3px 0 0' : '0'};background:${bandColor(band(x.it.log ? x.it.log.effort : 5))}"></div>`).join('')
      : `<div class="abs" style="left:${sc[i].x}px;top:${PT + PH - 2}px;width:${sc[i].w}px;height:2px;background:#e6e4e0"></div>`).join('');
    // Hard sets: the top 3 muscles against the 10–20 target band
    const top3 = hs.rows.slice(0, 3); const hAxis = Math.max(20, ...top3.map((r) => r.v)); const HX = PX + 52, HW = PW - 52 - 18;
    const hsPrev = top3.length ? `<div class="abs" style="left:${HX + (10 * HW) / hAxis}px;top:${PT - 2}px;width:${(10 * HW) / hAxis}px;height:${PH + 4}px;background:rgba(34,164,71,0.14)"></div>
      ${top3.map((r, i) => { const y = PT + i * 12; const w = Math.max(2, (r.v * HW) / hAxis); return `<p class="abs nowrap" style="left:${PX}px;top:${y - 1}px;width:50px;overflow:hidden;text-overflow:ellipsis;font-size:10px;line-height:12px;color:#55524c">${esc(r.m)}</p>
        <div class="abs" style="left:${HX}px;top:${y + 2}px;width:${w}px;height:7px;border-radius:0 3px 3px 0;background:${r.v >= 10 && r.v <= 20 ? '#161616' : 'rgba(22,22,22,0.35)'}"></div>
        <p class="abs nowrap" style="left:${HX + w + 3}px;top:${y - 1}px;font-size:10px;line-height:12px;font-weight:500;color:#161616">${r.v}</p>`; }).join('')}` : line([], 0, 1, [0, 0]);
    const rd = readinessDays(range); const rAvg = rd.length ? Math.round(sum(rd.map((x) => x.r.score)) / rd.length) : '–';
    const effAvg = sess.length ? r1(sum(sess) / sess.length) : '–';
    return [
      { key: 'workouts', title: 'Workouts done', value: mDone, unit: `of ${mPlan}`, sub: 'this month', aria: `Workouts done, ${mDone} of ${mPlan} this month` },
      { key: 'time', title: 'Training time', value: r1(avgH), unit: 'h/wk', sub: `${half(lastT.l)} h lift · ${half(lastT.s)} h ${esc(sportName().toLowerCase())}`, aria: `Training time, ${r1(avgH)} hours per week` },
      { key: 'effort', title: 'Avg effort', value: effAvg, unit: 'RPE', sub: `${inT} of ${sess.length} in target`, aria: `Average effort, ${inT} of ${sess.length} sessions in the 7 to 8 target` },
      { key: 'sport', title: sportName(), value: sp.length, unit: sp.length === 1 ? 'session' : 'sessions', sub: `${half(sum(sp.map((x) => x.it.minutes || 0)) / 60)} h played`, aria: `${sportName()}, ${sp.length} sessions` },
      { key: 'hardsets', title: 'Hard sets', value: hs.total, unit: '/wk', sub: `${hs.inTarget} of ${hs.rows.length} muscles in target`, aria: `Hard sets, ${hs.total} a week, ${hs.inTarget} of ${hs.rows.length} muscles in target` },
      { key: 'readiness', title: 'Readiness', value: rAvg, unit: 'avg', sub: rd.length ? `${rd.length} check-ins` : 'No check-ins yet', aria: `Readiness, average ${rAvg} over ${rd.length} check-ins` },
    ].map((c, i) => { const { x, y } = gridPos(i, top); return miniCard({ act: 'pg-metric-open', arg: c.key, x, y, title: c.title, value: c.value, unit: c.unit, sub: c.sub, aria: c.aria }); }).join('');
  }

  // ---------- compact cards: three a row ----------
  const GX = [24, 141, 258], CW = 108, CH = 126, GAP = 9;
  const gridPos = (i, top) => ({ x: GX[i % 3], y: top + Math.floor(i / 3) * (CH + GAP) });
  function miniCard({ act, arg, x, y, title, value, unit, sub, subColor, aria, dark }) {
    const fg = dark ? '#fff' : '#161616', fg2 = dark ? 'rgba(255,255,255,0.7)' : '#55524c';
    return `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg)}" data-morph-style="slide" aria-label="${esc(aria)}" style="left:${x}px;top:${y}px;width:${CW}px;height:${CH}px;border-radius:20px;overflow:hidden;${dark ? 'background-image:linear-gradient(135deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%)' : 'background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.12)'};text-align:left">
      <p class="abs" style="left:12px;top:11px;width:78px;max-height:28px;overflow:hidden;font-weight:600;font-size:12px;line-height:14px;color:${dark ? 'rgba(255,255,255,0.8)' : fg}">${esc(title)}</p>
      <p class="abs nowrap" style="left:92px;top:8px;font-size:16px;color:${dark ? 'rgba(255,255,255,0.5)' : 'rgba(22,22,22,0.4)'}">›</p>
      <div class="abs" style="left:12px;top:42px;display:flex;align-items:baseline;gap:3px;white-space:nowrap"><span style="font-weight:300;font-size:28px;color:${fg}">${value}</span><span style="font-size:12px;color:${fg2}">${esc(unit || '')}</span></div>
      <p class="abs" style="left:12px;top:84px;width:88px;height:28px;overflow:hidden;font-weight:500;font-size:11px;line-height:14px;color:${subColor || fg2}">${sub}</p></button>`;
  }
  function liftMini(name, i, top, range) {
    const { x, y } = gridPos(i, top); const ss = liftSessions(name, rangeStart(range)); const vol = metricOf(name) === 'volume';
    const base = { act: 'pg-lift', arg: name, x, y, title: name, dark: true };
    if (!ss.length) return miniCard({ ...base, value: '–', unit: 'kg', sub: 'No sessions yet', aria: `${name}, no sessions in range` });
    if (vol) {
      const wk = liftWeeks(name, range); const last = wk[wk.length - 1]; const firstW = wk.find((w) => w.volume) || last;
      const pct = firstW.volume ? Math.round(((last.volume - firstW.volume) / firstW.volume) * 100) : 0; const t = r1(last.volume / 1000);
      return miniCard({ ...base, value: t, unit: 't/wk', sub: pct ? `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% since ${F.monthShort(firstW.mon)}` : 'Holding', subColor: pct > 0 ? GREEN : null, aria: `${name}, ${t} tonnes per week` });
    }
    const first = ss[0], last = ss[ss.length - 1]; const d = last.e1rm - first.e1rm;
    return miniCard({ ...base, value: last.e1rm, unit: 'kg', sub: d ? `${d > 0 ? '+' : '−'}${Math.abs(d)} kg since ${F.monthShort(first.iso)}` : 'Holding', subColor: d > 0 ? GREEN : null, aria: `${name}, estimated one-rep max ${last.e1rm} kilograms` });
  }
  const plusCard = (i, top) => { const { x, y } = gridPos(i, top);
    return `<button class="tap reset abs" data-act="pg-add-card" aria-label="Add progress card" style="left:${x}px;top:${y}px;width:${CW}px;height:${CH}px;border-radius:20px;border:1.5px dashed rgba(22,22,22,0.25);display:grid;place-items:center">
      <svg width="26" height="26" viewBox="0 0 26 26" fill="none" aria-hidden="true"><path d="M13 4v18M4 13h18" stroke="#161616" stroke-opacity="0.55" stroke-width="2.2" stroke-linecap="round"/></svg></button>`; };
  const liftsShown = () => [...MAIN_LIFTS, ...(App.s.progressLifts || [])];

  // ---------- workout time chart (no card behind it): one bar per day, week or month ----------
  function durationChart(range, top) {
    const today = App.todayIso; const mins = (from, to) => sum(App.doneWorkouts(from, to).map(({ w }) => C().itemMin(w)));
    let buckets;
    if (range === 'd') buckets = Array.from({ length: 14 }, (_, i) => { const iso = App.addDays(today, i - 13); return { label: String(F.dayNum(iso)), v: mins(iso, App.addDays(iso, 1)) }; });
    else if (range === 'm') {
      const first = firstIso().slice(0, 7); buckets = [];
      for (let k = 5; k >= 0; k--) { const d = App.parse(today.slice(0, 8) + '01'); d.setUTCMonth(d.getUTCMonth() - k); const ms = App.toIso(d); if (ms.slice(0, 7) < first) continue;
        const n = App.parse(ms); n.setUTCMonth(n.getUTCMonth() + 1); buckets.push({ label: F.monthShort(ms), v: mins(ms, App.toIso(n)) }); }
    } else buckets = Array.from({ length: 8 }, (_, i) => { const mon = App.addDays(App.mondayOf(today), -7 * (7 - i)); return { label: `${F.monthShort(mon)} ${F.dayNum(mon)}`, v: mins(mon, App.addDays(mon, 7)) }; });
    const inH = range !== 'd'; const fmt = (m) => (inH ? `${r1(m / 60)} h` : `${Math.round(m)} min`);
    const withV = buckets.filter((b) => b.v > 0); const avg = withV.length ? sum(withV.map((b) => b.v)) / withV.length : 0;
    const per = range === 'd' ? 'a training day' : range === 'm' ? 'a month' : 'a week';
    const mx = Math.max(...buckets.map((b) => b.v), 1); const H = 84, base = top + 80 + H; const n = buckets.length;
    const slot = 342 / n, bw = Math.min(28, slot - 6);
    const bars = buckets.map((b, i) => { const h = (H * b.v) / mx; const x = 24 + i * slot + (slot - bw) / 2; const last = i === n - 1;
      return `${h ? `<div class="abs" style="left:${x}px;top:${base - h}px;width:${bw}px;height:${h}px;border-radius:4px 4px 0 0;background:${last ? '#161616' : 'rgba(22,22,22,0.22)'}"></div>` : ''}
        ${last && b.v ? `<p class="abs nowrap" style="left:${x + bw / 2 - 30}px;top:${base - h - 18}px;width:60px;text-align:center;font-weight:600;font-size:12px;color:#161616">${fmt(b.v)}</p>` : ''}
        <p class="abs nowrap" style="left:${24 + i * slot}px;top:${base + 6}px;width:${slot}px;text-align:center;font-size:${n > 8 ? 10 : 11}px;font-weight:${last ? 600 : 400};color:${last ? '#161616' : '#73706b'}">${esc(b.label)}</p>`; }).join('');
    const value = avg ? (inH ? r1(avg / 60) : Math.round(avg)) : '–';
    return { h: 80 + H + 30, html: `<div class="abs" role="img" aria-label="Workout time, average ${value} ${inH ? 'hours' : 'minutes'} ${per}; ${buckets.map((b) => `${b.label} ${fmt(b.v)}`).join(', ')}" style="left:0;top:${top}px;width:390px;height:${80 + H + 30}px"></div>
      <div class="abs" style="left:24px;top:${top}px;display:flex;align-items:baseline;gap:5px;white-space:nowrap"><span style="font-weight:300;font-size:40px;color:#161616">${value}</span><span style="font-size:15px;color:#55524c">${inH ? 'h' : 'min'} ${per}</span></div>
      <p class="abs nowrap" style="left:24px;top:${top + 50}px;font-size:13px;font-weight:500;color:#55524c">Workout time</p>
      <div class="abs" style="left:24px;top:${base}px;width:342px;height:1px;background:#e6e4e0"></div>${bars}` };
  }

  App.screen('progress', {
    render(p, s) {
      const range = p.range || 'w';
      const ch = durationChart(range, 196);
      const lt = 196 + ch.h + 20; const names = liftsShown();
      const liftGrid = names.map((n, i) => liftMini(n, i, lt + 56, range)).join('') + plusCard(names.length, lt + 56);
      const ot = lt + 56 + Math.ceil((names.length + 1) / 3) * (CH + GAP) + 18;
      const end = ot + 56 + 2 * (CH + GAP);
      return `<div class="screen">${UI.statusBar()}
        <div class="scroll" data-scroll="main" style="top:0;bottom:0"><div style="position:relative;height:${end + 140 - 52}px;margin-top:-52px">
          ${rangeToggle(range, false, 140)}
          ${ch.html}
          <p class="abs nowrap" style="left:24px;top:${lt}px;font-weight:600;font-size:18px;color:#161616">Main lifts</p>
          <p class="abs nowrap" style="left:24px;top:${lt + 26}px;font-size:14px;color:#55524c">Week to week improvement for different lifts</p>
          ${liftGrid}
          <p class="abs nowrap" style="left:24px;top:${ot}px;font-weight:600;font-size:18px;color:#161616">Other progress</p>
          <p class="abs nowrap" style="left:24px;top:${ot + 26}px;font-size:14px;color:#55524c">Training time, effort, sport and recovery</p>
          ${otherCards(range, ot + 56)}
        </div></div>
        <div class="abs" style="left:0;top:728px;width:390px;height:116px;pointer-events:none;background:linear-gradient(to bottom, rgba(241,241,241,0), rgba(241,241,241,0.92) 45%, #f1f1f1)"></div>
        ${UI.topTitle('Progress')}${UI.tabBar('progress')}${UI.homeIndicator()}</div>`;
    },
  });

  // ---------- 78 / 79 / 80 Lift detail ----------
  function liftScreen(p, s) {
    const name = p.name; const range = p.range || 'w'; const vol = metricOf(name) === 'volume';
    const head = `<div class="abs pg-bg" style="left:0;top:0;width:390px;height:740px;background-image:linear-gradient(180deg, rgb(51,51,51) 0%, rgb(10,10,10) 76%, rgba(10,10,10,0.55) 88%, rgba(10,10,10,0) 100%)"></div>
      ${backTo('Progress', true)}
      <p class="abs nowrap" style="left:24px;top:64px;font-weight:600;font-size:36px;color:#fff">${esc(name)}</p>
      ${rangeToggle(range, true, 123)}
      <button class="tap reset abs" data-act="pg-metric" data-arg="${esc(name)}" aria-label="Metric: ${vol ? 'Weekly volume' : 'Est. 1-rep max'}. Switch" style="left:24px;top:189px;height:28px;padding:0 10px 0 14px;border-radius:14px;background:#fff;display:flex;gap:4px;align-items:center;white-space:nowrap">
        <span style="font-weight:500;font-size:13px;color:#181818">${vol ? 'Weekly volume' : 'Est. 1-rep max'}</span><img src="${A}chevron-down.svg" width="16" height="16" alt=""></button>`;
    let body = '';
    if (!vol) {
      const ss = liftSessions(name, rangeStart(range));
      if (!ss.length) { chart = null; return shell(`${head}${bigNum('–', 'kg', 215, true)}<p class="abs nowrap" style="left:24px;top:266px;font-size:13px;color:rgba(255,255,255,0.7)">No sessions in this range</p>`, true); }
      let si = ss.findIndex((x) => x.iso === p.sel); if (si < 0) si = ss.length - 1; const sel = ss[si];
      const vals = ss.map((x) => x.e1rm); let lo = Math.floor(Math.min(...vals) / 10) * 10, hi = Math.ceil(Math.max(...vals) / 10) * 10; if (hi === lo) hi += 10;
      const X = (i) => (ss.length > 1 ? 48 + (318 * i) / (ss.length - 1) : 366); const Y = (v) => 328 + ((hi - v) / (hi - lo)) * 144;
      const pts = ss.map((x, i) => [X(i), Y(x.e1rm)]);
      const line = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ');
      const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} 478.75 L${pts[0][0].toFixed(1)} 478.75 Z`;
      const first = ss[0]; const d = sel.e1rm - first.e1rm; const pct = Math.round((d / first.e1rm) * 100);
      const wks = (App.parse(ss[ss.length - 1].iso) - App.parse(first.iso)) / (7 * 86400000);
      const rate = wks >= 1 ? half((ss[ss.length - 1].e1rm - first.e1rm) / wks) : null;
      const sub = si === 0 ? `${F.monDay(sel.iso)} · first session in range` : `${F.monDay(sel.iso)} · <span style="font-weight:500;color:${d > 0 ? GREEN : '#fff'}">${d >= 0 ? '+' : '−'}${Math.abs(d)} kg since ${F.monthShort(first.iso)}</span> (${pct >= 0 ? '+' : '−'}${Math.abs(pct)}%)${rate != null ? ` · ${+rate >= 0 ? '+' : ''}${rate} kg a week` : ''}`;
      chart = { xs: pts.map((q) => q[0]), keys: ss.map((x) => x.iso) };
      body = `${bigNum(sel.e1rm, 'kg', 215, true)}
        <p class="abs nowrap" style="left:24px;top:266px;font-size:13px;color:rgba(255,255,255,0.7)">${sub}</p>
        <p class="abs nowrap" style="left:24px;top:321.18px;font-size:11px;color:rgba(255,255,255,0.5)">${hi}</p>
        <p class="abs nowrap" style="left:24px;top:465.25px;font-size:11px;color:rgba(255,255,255,0.5)">${lo}</p>
        <svg class="abs" style="left:0;top:0;overflow:visible;pointer-events:none" width="390" height="560" viewBox="0 0 390 560" fill="none">
          <defs><linearGradient id="pgArea" x1="0" y1="328" x2="0" y2="478.75" gradientUnits="userSpaceOnUse"><stop stop-color="#fff" stop-opacity="0.22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
          <path d="${area}" fill="url(#pgArea)"/><path d="${line}" stroke="#fff" stroke-opacity="0.9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          ${pts.map((q, i) => (i === si ? '' : `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="2.5" fill="#fff" fill-opacity="0.55"/>`)).join('')}
        </svg>
        ${monthLabels(ss.map((x) => x.iso), chart.xs, 533.28, 'rgba(255,255,255,0.5)')}
        ${scrub(pts[si][0], 318.67, 494.76, 490.76, true, dragging)}
        <img class="abs" src="${A}selected-point.svg" alt="" style="left:${pts[si][0] - 7}px;top:${pts[si][1] - 7}px;width:14px;height:14px;pointer-events:none">
        ${chartHit(300, 220, `${name} estimated one-rep max, ${ss.length} sessions`)}
        ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">${F.wdMonDay(sel.iso)}</p>
          <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${esc(sel.w.title)}</p>
          ${statBlock(18, `${F.num(sel.best.weight)} × ${sel.best.reps}`, 'Best set (kg)')}${statBlock(126, `${sel.e1rm} kg`, 'Est. 1RM')}${statBlock(234, sel.best.rpe != null ? `RPE ${F.num(sel.best.rpe)}` : '–', 'Effort')}
          ${openLink(118, 'Open this workout ›', 'pg-open-workout', sel.iso)}`, `${F.wdMonDay(sel.iso)}, ${sel.e1rm} kilograms`)}`;
    } else {
      const wk = liftWeeks(name, range);
      let si = wk.findIndex((x) => x.mon === p.sel); if (si < 0) si = wk.length - 1; const sel = wk[si];
      const mx = Math.max(...wk.map((x) => x.volume), 1); const topT = Math.max(1, Math.ceil(mx / 1000));
      const Y = (v) => 474.75 - (v / (topT * 1000)) * 134.75;
      const bx = wk.map((_, i) => barX(i, wk.length));
      const withV = wk.filter((x) => x.volume); const av = withV.length ? sum(withV.map((x) => x.volume)) / withV.length : 0;
      const firstW = withV[0] || sel; const pct = firstW.volume ? Math.round(((sel.volume - firstW.volume) / firstW.volume) * 100) : 0;
      chart = { xs: bx.map((b) => b.cx), keys: wk.map((x) => x.mon) };
      const bars = wk.map((x, i) => { const h = 474.75 - Y(x.volume); return h > 0 ? `<div class="abs" style="left:${bx[i].x}px;top:${Y(x.volume)}px;width:${bx[i].w}px;height:${h}px;border-radius:4px 4px 0 0;background:${i === si ? '#fff' : 'rgba(255,255,255,0.3)'};pointer-events:none"></div>` : ''; }).join('');
      const sets = sum(sel.sessions.map((x) => x.sets)); const reps = sum(sel.sessions.map((x) => x.reps));
      const topW = sel.sessions.length ? Math.max(...sel.sessions.map((x) => x.best.weight)) : null;
      const lastSess = sel.sessions[sel.sessions.length - 1];
      body = `${bigNum(r1(sel.volume / 1000), 't', 215, true)}
        <p class="abs nowrap" style="left:24px;top:266px;font-size:13px;color:rgba(255,255,255,0.7)">Week of ${F.monDay(sel.mon)}${sel !== firstW && firstW.volume ? ` · <span style="font-weight:500;color:${pct > 0 ? GREEN : '#fff'}">${pct >= 0 ? '+' : '−'}${Math.abs(pct)}% since ${F.monthShort(firstW.mon)}</span>` : ''}</p>
        <p class="abs nowrap" style="left:24px;top:333.18px;font-size:11px;color:rgba(255,255,255,0.5)">${topT} t</p>
        <p class="abs nowrap" style="left:24px;top:465.25px;font-size:11px;color:rgba(255,255,255,0.5)">0</p>
        ${bars}
        ${av ? `<img class="abs" src="${A}avg-line.svg" alt="" style="left:48px;top:${Y(av) - 0.6}px;width:318px;height:1.2px;pointer-events:none"><p class="abs nowrap" style="left:110px;top:${Y(av) - 16}px;font-weight:500;font-size:11px;color:#fff">avg ${r1(av / 1000)} t</p>` : ''}
        ${monthLabels(wk.map((x) => x.mon), chart.xs, 533.28, 'rgba(255,255,255,0.5)')}
        ${dragging ? `<div class="abs" style="left:${bx[si].cx - 22}px;top:476.76px;width:44px;height:44px;border-radius:22px;background:rgba(255,255,255,0.25)"></div>` : ''}
        <img class="abs" src="${A}scrub-handle.svg" alt="" style="left:${bx[si].cx - 8}px;top:490.76px;width:16px;height:16px;pointer-events:none">
        ${chartHit(320, 200, `${name} weekly volume, ${wk.length} weeks`)}
        ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">Week of ${F.monDay(sel.mon)}</p>
          <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${sel.sessions.length ? esc([...new Set(sel.sessions.map((x) => x.w.title))].join(', ')) : 'No sessions'}</p>
          ${statBlock(18, `${sets} sets`, 'Hard sets')}${statBlock(126, `${reps} reps`, topW != null ? `At ${F.num(topW)} kg` : 'Reps')}${statBlock(234, `${r1(sel.volume / 1000)} t`, 'Volume')}
          ${lastSess ? openLink(118, 'Open this workout ›', 'pg-open-workout', lastSess.iso) : ''}`, `Week of ${F.monDay(sel.mon)}, ${r1(sel.volume / 1000)} tonnes`)}`;
    }
    return shell(head + body, true);
  }
  App.screen('lift', { render: liftScreen, onMount: (root) => bindChart(root) });

  // ---------- 82–86 metric detail ----------
  const metricHead = (title, range) => `${backTo('Progress', false)}
      <p class="abs nowrap" style="left:24px;top:64px;font-weight:600;font-size:36px;color:#161616">${esc(title)}</p>
      ${rangeToggle(range, false, 123)}`;
  const headline = (n, u, sub) => `${bigNum(n, u, 184, false)}
      <p class="abs nowrap" style="left:24px;top:235px;font-size:13px;color:#55524c">${sub}</p>`;

  function workoutsMetric(p, range) {
    const today = App.todayIso; const weeks = weeksFor(range);
    const wk = weeks.map((mon) => { const its = weekItems(mon).filter((x) => x.it.kind === 'workout'); return { mon, its, planned: its.length, done: its.filter((x) => x.it.status === 'done').length }; });
    const past = wk.flatMap((x) => x.its).filter((x) => x.iso < today || x.it.status === 'done');
    const done = past.filter((x) => x.it.status === 'done').length; const missed = past.length - done;
    let si = wk.findIndex((x) => x.mon === p.sel); if (si < 0) si = wk.length - 1; const sel = wk[si];
    const mx = Math.max(1, ...wk.map((x) => x.planned)); const Y = (v) => 481.38 - (v / mx) * 174.02;
    const bx = wk.map((_, i) => barX(i, wk.length));
    chart = { xs: bx.map((b) => b.cx), keys: wk.map((x) => x.mon) };
    const bars = wk.map((x, i) => `${x.planned ? `<div class="abs" style="left:${bx[i].x}px;top:${Y(x.planned)}px;width:${bx[i].w}px;height:${481.38 - Y(x.planned)}px;border-radius:4px 4px 0 0;background:#e6e4e0"></div>` : ''}
      ${x.done ? `<div class="abs" style="left:${bx[i].x}px;top:${Y(x.done)}px;width:${bx[i].w}px;height:${481.38 - Y(x.done)}px;border-radius:4px 4px 0 0;background:${i === si ? GREEN : 'rgba(34,164,71,0.45)'}"></div>` : ''}`).join('');
    // Day row: M–S status for the selected week
    const days = Array.from({ length: 7 }, (_, d) => {
      const iso = App.addDays(sel.mon, d); const its = dayItems(iso); const w = its.find((i) => i.kind === 'workout'); const sp = its.find((i) => i.kind === 'sport');
      const L = 20 + 44 * d; let icon, label = '';
      if (w && w.status === 'done') icon = `<img class="abs" src="${A}day-done.svg" alt="" style="left:${L}px;top:81px;width:22px;height:22px"><p class="abs" style="left:${L}px;top:84px;width:22px;text-align:center;font-weight:600;font-size:13px;color:#fff">✓</p>`;
      else if (w && (w.status === 'skipped' || iso < today)) { icon = `<img class="abs" src="${A}day-skipped.svg" alt="" style="left:${L}px;top:81px;width:22px;height:22px">`; label = `<p class="abs" style="left:${L - 10}px;top:107px;width:42px;text-align:center;font-size:11px;color:#ed7d21">${esc(w.skipReason || (w.status === 'skipped' ? 'Skipped' : 'Missed'))}</p>`; }
      else if (!w && sp) { icon = `<img class="abs" src="${A}day-soccer.svg" alt="" style="left:${L}px;top:81px;width:22px;height:22px">`; label = `<p class="abs" style="left:${L - 10}px;top:107px;width:42px;text-align:center;font-size:11px;color:${BLUE}">${esc(sportName())}</p>`; }
      else icon = `<img class="abs" src="${A}day-rest.svg" alt="" style="left:${L + 7}px;top:88px;width:8px;height:8px">`;
      return `<p class="abs" style="left:${L - 4}px;top:64px;width:30px;text-align:center;font-weight:500;font-size:12px;color:#55524c">${F.wd(iso)[0]}</p>${icon}${label}`;
    }).join('');
    return `${headline(done, `of ${past.length}`, `${past.length ? Math.round((100 * done) / past.length) : 0}% done · ${missed} missed ${sinceLabel(range)}`)}
      ${legend([[GREEN, 'Done'], ['#e6e4e0', 'Missed']])}
      <p class="abs nowrap" style="left:24px;top:301.9px;font-size:11px;color:#55524c">${mx}</p><p class="abs nowrap" style="left:24px;top:473.85px;font-size:11px;color:#55524c">0</p>
      ${bars}${monthLabels(wk.map((x) => x.mon), chart.xs, 521.49, '#55524c')}
      ${scrub(bx[si].cx, 294.93, 497.95, 490.96, false, dragging)}
      ${chartHit(290, 220, `Workouts done per week, ${wk.length} weeks`)}
      ${selCard(549, 163, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">Week of ${F.monDay(sel.mon)}</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${sel.done} of ${sel.planned} done</p>${days}
        ${openLink(130, 'Open this week ›', 'pg-open-week', sel.mon)}`, `Week of ${F.monDay(sel.mon)}, ${sel.done} of ${sel.planned} done`)}`;
  }

  function timeMetric(p, range) {
    const weeks = weeksFor(range); const today = App.todayIso; const curMon = App.mondayOf(today);
    const wk = weeks.map((mon) => { const its = weekItems(mon).filter((x) => x.it.status === 'done'); const l = its.filter((x) => x.it.kind === 'workout'); const sp = its.filter((x) => x.it.kind === 'sport');
      return { mon, lift: sum(l.map((x) => C().itemMin(x.it))) / 60, sport: sum(sp.map((x) => x.it.minutes || 0)) / 60, nl: l.length, ns: sp.length }; });
    const withData = wk.filter((x) => x.lift + x.sport > 0);
    let si = wk.findIndex((x) => x.mon === p.sel); if (si < 0) { si = wk.length - 1; while (si > 0 && !(wk[si].lift + wk[si].sport)) si--; } const sel = wk[si];
    const av = withData.length ? sum(withData.map((x) => x.lift + x.sport)) / withData.length : 0;
    const topH = Math.max(1, Math.ceil(Math.max(...wk.map((x) => x.lift + x.sport), 1)));
    const Y = (v) => 490.84 - (v / topH) * 182; const bx = wk.map((_, i) => barX(i, wk.length));
    chart = { xs: bx.map((b) => b.cx), keys: wk.map((x) => x.mon) };
    const bars = wk.map((x, i) => { const on = i === si; const yl = Y(x.lift); const ys = Y(x.lift + x.sport);
      return `${x.lift ? `<div class="abs" style="left:${bx[i].x}px;top:${yl}px;width:${bx[i].w}px;height:${490.84 - yl}px;background:${on ? '#161616' : 'rgba(22,22,22,0.35)'};${x.sport ? '' : 'border-radius:4px 4px 0 0'}"></div>` : ''}
        ${x.sport ? `<div class="abs" style="left:${bx[i].x}px;top:${ys}px;width:${bx[i].w}px;height:${Math.max(0, yl - ys - 2)}px;border-radius:4px 4px 0 0;background:${on ? BLUE : 'rgba(46,107,255,0.35)'}"></div>` : ''}`; }).join('');
    const tot = sel.lift + sel.sport; const diff = av ? Math.round(((tot - av) / av) * 100) : 0;
    const share = tot ? (306 * sel.lift) / tot : 0;
    return `${headline(half(tot), 'h', `${sel.mon === curMon ? 'This week' : 'Week of ' + F.monDay(sel.mon)} · ${diff >= 0 ? '+' : '−'}${Math.abs(diff)}% vs your ${r1(av)} h average`)}
      ${legend([['#161616', 'Lifting'], [BLUE, esc(sportName())]])}
      <p class="abs nowrap" style="left:24px;top:303.15px;font-size:11px;color:#55524c">${topH} h</p><p class="abs nowrap" style="left:24px;top:483.25px;font-size:11px;color:#55524c">0</p>
      ${bars}
      ${av ? `<img class="abs" src="${A}avg-line-dark.svg" alt="" style="left:48px;top:${Y(av) - 0.6}px;width:318px;height:1.2px"><p class="abs nowrap" style="left:50px;top:${Y(av) - 16}px;font-weight:500;font-size:11px;color:#161616">avg ${r1(av)} h</p>` : ''}
      ${monthLabels(wk.map((x) => x.mon), chart.xs, 533.16, '#55524c')}
      ${scrub(bx[si].cx, 295.55, 508.2, 501.2, false, dragging)}
      ${chartHit(290, 225, `Training time per week, ${wk.length} weeks`)}
      ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">Week of ${F.monDay(sel.mon)}</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${half(tot)} h · ${sel.nl} ${sel.nl === 1 ? 'lift' : 'lifts'}, ${sel.ns} ${esc(sportName().toLowerCase())}</p>
        ${tot ? `${sel.lift ? `<div class="abs" style="left:18px;top:64px;width:${sel.sport ? share - 1 : 306}px;height:12px;border-radius:${sel.sport ? '4px 0 0 4px' : '4px'};background:#161616"></div>` : ''}
        ${sel.sport ? `<div class="abs" style="left:${18 + share + (sel.lift ? 1 : 0)}px;top:64px;width:${306 - share - (sel.lift ? 1 : 0)}px;height:12px;border-radius:${sel.lift ? '0 4px 4px 0' : '4px'};background:${BLUE}"></div>` : ''}` : '<div class="abs" style="left:18px;top:64px;width:306px;height:12px;border-radius:4px;background:#e6e4e0"></div>'}
        <p class="abs" style="left:18px;top:84px;font-weight:500;font-size:13px;color:#161616">Lifting ${half(sel.lift)} h</p>
        <p class="abs" style="right:18px;top:84px;font-weight:500;font-size:13px;color:${BLUE}">${esc(sportName())} ${half(sel.sport)} h</p>
        ${openLink(118, 'Open this week ›', 'pg-open-week', sel.mon)}`, `Week of ${F.monDay(sel.mon)}, ${half(tot)} hours`)}`;
  }

  function nextWeightOf(name) {
    for (let d = 0; d < 21; d++) { const iso = App.addDays(App.todayIso, d); const w = App.workoutOf(iso); const e = w && w.status !== 'done' && w.exercises.find((x) => x.name === name); if (e) return e.target.weight; }
    return null;
  }
  function effortMetric(p, range) {
    const ss = App.doneWorkouts(rangeStart(range), tomorrow()).map(({ iso, w }) => ({ iso, w, e: C().effortOf(w) })).filter((x) => x.e != null);
    if (!ss.length) { chart = null; return headline('–', '', 'No sessions in this range'); }
    let si = ss.findIndex((x) => x.iso === p.sel); if (si < 0) si = ss.length - 1; const sel = ss[si];
    const X = (i) => (ss.length > 1 ? 48 + (318 * i) / (ss.length - 1) : 366); const Y = (v) => 297.3 + (10 - Math.max(5, Math.min(10, v))) * 38.7;
    const pts = ss.map((x, i) => [X(i), Y(x.e)]);
    chart = { xs: pts.map((q) => q[0]), keys: ss.map((x) => x.iso) };
    const inT = ss.filter((x) => x.e >= 7 && x.e <= 8).length; const avgE = sum(ss.map((x) => x.e)) / ss.length;
    const status = (e) => (e > 8 ? 'above target' : e < 7 ? 'below target' : 'in target');
    const hardest = sel.w.exercises.flatMap((e) => e.sets.filter((x) => x.done && x.rpe != null).map((x) => ({ n: e.name, rpe: +x.rpe }))).reduce((b, x) => (!b || x.rpe > b.rpe ? x : b), null);
    const nx = hardest ? nextWeightOf(hardest.n) : null;
    const dots = pts.map((q, i) => { if (i === si) return ''; const hi = ss[i].e > 8; return `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3" fill="${hi ? RED : '#161616'}"/>`; }).join('');
    let lastLbl = -99;
    const hiLabels = pts.map((q, i) => (ss[i].e > 8 && i !== si && Math.abs(q[0] - (pts[si] || [-99])[0]) > 26 && q[0] - lastLbl > 26 && (lastLbl = q[0]) ? `<p class="abs" style="left:${q[0] - 20}px;top:${q[1] - 26}px;width:40px;text-align:center;font-weight:500;font-size:11px;color:${RED}">${r1(ss[i].e)}</p>` : '')).join('');
    const selHi = sel.e > 8;
    return `${headline(r1(avgE), 'RPE', `${inT} of ${ss.length} sessions in target`)}
      <div class="abs" style="left:48px;top:${Y(8)}px;width:318px;height:${Y(7) - Y(8)}px;background:rgba(34,164,71,0.14)"></div>
      <p class="abs nowrap" style="left:24px;top:${Y(7.5) - 7}px;font-weight:500;font-size:11px;color:${GREEN}">7–8</p>
      <p class="abs nowrap" style="left:24px;top:289.85px;font-size:11px;color:#55524c">10</p><p class="abs nowrap" style="left:24px;top:483.25px;font-size:11px;color:#55524c">5</p>
      <svg class="abs" style="left:0;top:0;overflow:visible;pointer-events:none" width="390" height="560" viewBox="0 0 390 560" fill="none">
        <path d="${pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')}" stroke="#161616" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${dots}</svg>
      ${hiLabels}
      ${monthLabels(ss.map((x) => x.iso), chart.xs, 533.16, '#55524c')}
      ${scrub(pts[si][0], 295.55, 508.2, 501.2, false, dragging)}
      <svg class="abs" style="left:${pts[si][0] - 7}px;top:${pts[si][1] - 7}px;pointer-events:none" width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="${selHi ? RED : '#161616'}" stroke="#fff" stroke-width="3"/></svg>
      ${chartHit(290, 225, `Average effort per session, ${ss.length} sessions`)}
      ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">${F.wdMonDay(sel.iso)}</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${esc(sel.w.title)} · ${status(sel.e)}</p>
        ${statBlock(18, r1(sel.e), 'Effort', selHi ? RED : null)}
        ${hardest ? statBlock(126, `RPE ${F.num(hardest.rpe)}`, esc(hardest.n)) : ''}
        ${hardest && nx != null ? statBlock(234, `${F.num(nx)} kg`, `Next ${esc(hardest.n.split(' ')[0].toLowerCase())}`) : ''}
        ${openLink(118, 'Open this workout ›', 'pg-open-workout', sel.iso)}`, `${F.wdMonDay(sel.iso)}, effort ${r1(sel.e)}, ${status(sel.e)}`)}`;
  }

  function sportMetric(p, range) {
    const weeks = weeksFor(range);
    const wk = weeks.map((mon) => ({ mon, ss: weekItems(mon).filter((x) => x.it.kind === 'sport' && x.it.status === 'done').map((x) => ({ iso: x.iso, it: x.it, key: `${x.iso}|${x.it.id}` })) }));
    const all = wk.flatMap((x) => x.ss);
    const totalH = sum(all.map((x) => x.it.minutes || 0)) / 60;
    const matches = all.filter((x) => x.it.log && /match/i.test(x.it.log.type || '')).length;
    const bx = wk.map((_, i) => barX(i, wk.length));
    chart = { xs: bx.map((b) => b.cx), keys: wk.map((x) => x.mon), pick: (mon, first) => { const w = wk.find((x) => x.mon === mon); if (!w || !w.ss.length) return App.current().params.sel; const cur = w.ss.findIndex((x) => x.key === App.current().params.sel); if (cur >= 0 && !first) return w.ss[cur].key; return cur > 0 ? w.ss[cur - 1].key : w.ss[w.ss.length - 1].key; } };
    const head = `${headline(all.length, all.length === 1 ? 'session' : 'sessions', `${half(totalH)} h on the pitch${matches ? ` · ${matches} ${matches === 1 ? 'match' : 'matches'}` : ''}`)}
      ${legend([[GREEN, 'Easy'], [AMBER, 'Moderate'], [RED, 'Hard']])}`;
    if (!all.length) { chart = null; return head; }
    const sel = all.find((x) => x.key === p.sel) || all[all.length - 1];
    const selWeek = wk.findIndex((x) => x.ss.includes(sel));
    const mx = Math.max(...wk.map((x) => x.ss.length)); const hb = Math.min(56, 174 / mx);
    const blocks = wk.map((x, i) => x.ss.map((s, k) => {
      const top = 483.14 - hb * (k + 1) - (k ? 2 * k : 0) + (k ? 0 : 0); const isTop = k === x.ss.length - 1; const on = s === sel;
      const b = band(s.it.log ? s.it.log.effort : 5);
      return `<div class="abs" style="left:${bx[i].x}px;top:${top}px;width:${bx[i].w}px;height:${hb}px;background:${bandColor(b)};${isTop ? 'border-radius:4px 4px 0 0;' : ''}${on ? 'outline:2px solid #161616;outline-offset:-2px' : ''}"></div>`;
    }).join('')).join('');
    const log = sel.it.log || {}; const b = band(log.effort || 5);
    const liftsThatWeek = weekItems(wk[selWeek].mon).filter((x) => x.it.kind === 'workout' && x.it.status === 'done').length;
    return `${head}${blocks}
      ${monthLabels(wk.map((x) => x.mon), chart.xs, 533.16, '#55524c')}
      ${scrub(bx[selWeek].cx, 295.55, 508.2, 501.2, false, dragging)}
      ${chartHit(290, 225, `${sportName()} sessions per week`)}
      ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">${F.wdMonDay(sel.iso)}</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${esc(log.type || sel.it.name)} · ${b}</p>
        ${statBlock(18, `${sel.it.minutes || 0} min`, 'Duration')}${statBlock(126, log.effort != null ? `RPE ${log.effort}` : '–', 'Effort')}${statBlock(234, `${liftsThatWeek} ${liftsThatWeek === 1 ? 'lift' : 'lifts'}`, 'Same week')}
        ${openLink(118, 'Open this session ›', 'pg-open-sport', sel.key)}`, `${F.wdMonDay(sel.iso)}, ${b}`)}`;
  }

  function hardSets(range) {
    const weeks = weeksFor(range); const ws = App.doneWorkouts(weeks[0], tomorrow());
    const nWeeks = Math.max(1, new Set(ws.map((x) => App.mondayOf(x.iso))).size);
    const by = {};
    ws.forEach(({ w }) => w.exercises.forEach((e) => { const n = e.sets.filter((x) => x.done && (x.rpe == null || +x.rpe >= 7)).length; if (!n) return; const m = (by[e.muscle] = by[e.muscle] || { v: 0, ex: {} }); m.v += n; m.ex[e.name] = (m.ex[e.name] || 0) + n; }));
    const rows = Object.keys(by).map((m) => ({ m, v: Math.round(by[m].v / nWeeks), ex: Object.entries(by[m].ex).map(([n, v]) => ({ n, v: Math.round(v / nWeeks) })).sort((a, b) => b.v - a.v) })).sort((a, b) => b.v - a.v);
    return { rows, total: sum(rows.map((r) => r.v)), inTarget: rows.filter((r) => r.v >= 10 && r.v <= 20).length };
  }
  function hardsetsMetric(p, range) {
    const hs = hardSets(range); chart = null;
    const head = headline(hs.total, 'a week', `avg · ${hs.inTarget} of ${hs.rows.length} muscles in target`);
    if (!hs.rows.length) return head;
    const sel = hs.rows.find((r) => r.m === p.sel) || hs.rows[0];
    const axis = Math.max(20, Math.ceil(Math.max(...hs.rows.map((r) => r.v)) / 10) * 10); const S = 203.1 / axis; const X0 = 108.35;
    const rows = hs.rows.slice(0, 6).map((r, i) => {
      const top = 306.2 + 40.87 * i; const on = r === sel; const below = r.v < 10; const w = Math.max(2, r.v * S);
      const bar = on ? `background:#161616` : below ? `border:1.5px solid rgba(22,22,22,0.6)` : `background:rgba(22,22,22,0.45)`;
      return `<button class="tap reset abs" data-act="pg-muscle" data-arg="${esc(r.m)}" aria-pressed="${on}" aria-label="${esc(r.m)}, ${r.v} hard sets a week" style="left:16px;top:${top - 13}px;width:358px;height:40px"></button>
        <p class="abs nowrap" style="left:24px;top:${top}px;font-size:12px;font-weight:${on ? 500 : 400};color:${on ? '#161616' : '#55524c'};pointer-events:none">${esc(r.m)}</p>
        <div class="abs" style="left:${X0}px;top:${top}px;width:${w}px;height:14px;border-radius:0 4px 4px 0;${bar};pointer-events:none"></div>
        <p class="abs nowrap" style="left:${X0 + w + 5}px;top:${top}px;font-weight:500;font-size:12px;color:${below && !on ? '#55524c' : '#161616'};pointer-events:none">${r.v}</p>`;
    }).join('');
    const status = sel.v > 20 ? 'above target' : sel.v < 10 ? 'below target' : 'in target';
    const parts = sel.ex.slice(0, 3); const rest = sum(sel.ex.slice(3).map((x) => x.v)); if (rest) parts.push({ n: 'Other', v: rest });
    const tot = sum(parts.map((x) => x.v)) || 1; let x = 18; const alphas = [1, 0.6, 0.3, 0.18];
    const seg = parts.map((pt, i) => { const w = ((304 - 2 * (parts.length - 1)) * pt.v) / tot; const h = `<div class="abs" style="left:${x}px;top:64px;width:${w}px;height:12px;background:rgba(34,164,71,${alphas[i]});border-radius:${parts.length === 1 ? '4px' : i === 0 ? '4px 0 0 4px' : i === parts.length - 1 ? '0 4px 4px 0' : '0'}"></div>
        <p class="abs nowrap" style="left:${x}px;top:84px;font-weight:500;font-size:12px;color:#161616">${w > 50 ? `${esc(pt.n)} ${pt.v}` : pt.v}</p>`; x += w + 2; return h; }).join('');
    const trendLift = (App.library.find((l) => sel.ex.some((e) => e.n === l.name) && l.weight != null) || {}).name || (sel.ex[0] && sel.ex[0].n);
    const bandL = X0 + 10 * S, bandR = X0 + 20 * S;
    return `${head}
      <div class="abs" style="left:${bandL}px;top:285.44px;width:${bandR - bandL}px;height:252.27px;background:rgba(34,164,71,0.14)"></div>
      <p class="abs nowrap" style="left:${bandL + 4}px;top:269.44px;font-weight:500;font-size:10px;color:${GREEN}">Target 10–20</p>
      ${rows}
      ${[0, axis / 2, axis].map((v) => `<p class="abs nowrap" style="left:${X0 + v * S - (v ? 6 : 3.5)}px;top:532.82px;font-size:11px;color:#55524c">${v}</p>`).join('')}
      ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">${esc(sel.m)} · ${sel.v} sets</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${status}</p>${seg}
        ${trendLift ? openLink(118, `Open ${esc(trendLift)} trend ›`, 'pg-lift', trendLift) : ''}`, `${sel.m}, ${sel.v} sets, ${status}`)}`;
  }

  // ---------- readiness history ----------
  function readinessDays(range) {
    const from = rangeStart(range);
    return Object.keys(App.s.days).filter((k) => k >= from && k <= App.todayIso).sort()
      .map((iso) => ({ iso, r: App.s.days[iso].readiness })).filter((x) => x.r && x.r.score != null);
  }
  function readinessMetric(p, range) {
    const ss = readinessDays(range);
    if (!ss.length) { chart = null; return headline('–', '', 'No check-ins in this range'); }
    let si = ss.findIndex((x) => x.iso === p.sel); if (si < 0) si = ss.length - 1; const sel = ss[si];
    const X = (i) => (ss.length > 1 ? 48 + (318 * i) / (ss.length - 1) : 366); const Y = (v) => 297.3 + ((100 - v) * 186) / 100;
    const pts = ss.map((x, i) => [X(i), Y(x.r.score)]);
    chart = { xs: pts.map((q) => q[0]), keys: ss.map((x) => x.iso) };
    const avg = Math.round(sum(ss.map((x) => x.r.score)) / ss.length); const good = ss.filter((x) => x.r.score >= 70).length;
    const w = App.workoutOf(sel.iso); const done = w && w.status === 'done';
    return `${headline(avg, 'avg', `${good} of ${ss.length} check-ins 70 or higher`)}
      <div class="abs" style="left:48px;top:${Y(100)}px;width:318px;height:${Y(70) - Y(100)}px;background:rgba(34,164,71,0.14)"></div>
      <p class="abs nowrap" style="left:24px;top:${Y(85) - 7}px;font-weight:500;font-size:11px;color:${GREEN}">70+</p>
      <p class="abs nowrap" style="left:24px;top:${Y(50) - 7}px;font-size:11px;color:#55524c">50</p><p class="abs nowrap" style="left:24px;top:${Y(0) - 7}px;font-size:11px;color:#55524c">0</p>
      <svg class="abs" style="left:0;top:0;overflow:visible;pointer-events:none" width="390" height="560" viewBox="0 0 390 560" fill="none">
        <path d="${pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(' ')}" stroke="#161616" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      ${monthLabels(ss.map((x) => x.iso), chart.xs, 533.16, '#55524c')}
      ${scrub(pts[si][0], 295.55, 508.2, 501.2, false, dragging)}
      <svg class="abs" style="left:${pts[si][0] - 7}px;top:${pts[si][1] - 7}px;pointer-events:none" width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.5" fill="#161616" stroke="#fff" stroke-width="3"/></svg>
      ${chartHit(290, 225, `Readiness score per check-in, ${ss.length} check-ins`)}
      ${selCard(561, 151, `<p class="abs" style="left:18px;top:16px;font-weight:600;font-size:17px;color:#161616">${F.wdMonDay(sel.iso)} · ${sel.r.score}</p>
        <p class="abs" style="left:18px;top:38px;font-size:14px;color:#55524c">${done ? `${esc(w.title)} · done` : w ? esc(w.title) : 'No lifting'}</p>
        ${statBlock(18, `${sel.r.sleep}/10`, 'Sleep')}${statBlock(126, `${sel.r.energy}/10`, 'Energy')}${statBlock(234, `${sel.r.body}/10`, 'Muscles')}
        ${done ? openLink(118, 'Open this workout ›', 'pg-open-workout', sel.iso) : ''}`, `${F.wdMonDay(sel.iso)}, readiness ${sel.r.score}`)}`;
  }

  const METRICS = { readiness: ['Readiness', readinessMetric], workouts: ['Workouts done', workoutsMetric], time: ['Training time', timeMetric], effort: ['Avg effort', effortMetric], sport: [null, sportMetric], hardsets: ['Hard sets', hardsetsMetric] };
  App.screen('metric', {
    render(p) {
      const m = METRICS[p.key] || METRICS.workouts; const range = p.range || 'w';
      chart = null; const body = m[1](p, range);
      return shell(metricHead(m[0] || sportName(), range) + body, false);
    },
    onMount: (root) => bindChart(root),
  });

  // ---------- 87 Sport session summary ----------
  App.screen('sport-summary', {
    render(p) {
      const it = App.day(p.iso).items.find((i) => i.id === p.itemId);
      if (!it) return shell(`${backTo(sportName(), false)}<p class="abs" style="left:24px;top:120px;font-size:17px;color:#55524c">Session not found</p>`, false);
      const log = it.log || {}; const b = log.effort != null ? band(log.effort) : null;
      const row = (label, value, step, last) => `<div style="position:relative;padding:16px 20px 16px;${last ? '' : 'border-bottom:1px solid #e6e4e0;margin:0 20px;padding-left:0;padding-right:0'}${last ? ';margin:0 20px;padding-left:0;padding-right:0' : ''}">
          <p style="font-weight:500;font-size:13px;color:#55524c">${label}</p>
          <div style="margin-top:6px;width:236px;font-size:16px;color:#161616">${value}</div>
          <button class="tap reset" data-act="ss-edit" data-arg="${step}" aria-label="Edit ${label.toLowerCase()}" style="position:absolute;right:-12px;top:4px;height:40px;padding:0 12px;font-weight:500;font-size:15px;color:#161616">Edit</button></div>`;
      const rows = [
        row('What you did', esc(log.type || '–'), 'type'),
        row('How hard', b ? `<span style="display:inline-flex;align-items:center;gap:6px"><img src="${A}band-dot-${b.toLowerCase()}.svg" width="8" height="8" alt="">${log.effort} · ${b}</span>` : '–', 'effort'),
        row('Notes', log.notes ? esc(log.notes) : '–', 'notes', !log.photo),
      ];
      if (log.photo) rows.push(row('Photo', `<span style="display:inline-flex;align-items:center;gap:12px"><span style="position:relative;display:inline-block;width:40px;height:40px;border-radius:10px;background:#f0f2f5;overflow:hidden"><span class="abs" style="left:7px;top:10px;width:24px;height:4px;border-radius:2px;background:rgba(85,82,76,0.5)"></span><span class="abs" style="left:7px;top:18px;width:18px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></span><span class="abs" style="left:7px;top:26px;width:26px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></span></span>${esc(log.photo.name)}</span>`, 'notes', true));
      return shell(`${backTo(sportName(), false)}
        <p class="abs" style="left:0;top:150px;width:390px;text-align:center;font-weight:600;font-size:30px;color:#161616">Summary</p>
        <p class="abs" style="left:0;top:192px;width:390px;text-align:center;font-size:15px;color:#55524c">${F.wdMonDay(p.iso)} · ${it.minutes || 0} min</p>
        <div class="abs" style="left:24px;top:234px;width:342px;border-radius:24px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">${rows.join('')}</div>`, false);
    },
  });

  // ---------- actions ----------
  App.act('pg-range', (r) => App.setParams({ range: r, sel: null }));
  // + card: pick another logged lift to follow
  const addable = () => { const shown = new Set(liftsShown()); const out = [];
    App.doneWorkouts(firstIso(), tomorrow()).forEach(({ w }) => w.exercises.forEach((e) => { if (!shown.has(e.name) && !out.includes(e.name) && e.sets.some((x) => x.done && x.weight != null)) out.push(e.name); }));
    return out.sort(); };
  App.act('pg-add-card', () => App.open('pg-add-sheet', {}));
  App.overlay('pg-add-sheet', {
    render() {
      const list = addable(); const h = Math.min(640, 110 + Math.max(1, list.length) * 56 + 30);
      const rows = list.length ? list.map((n, i) => `${i ? `<div class="abs" style="left:24px;top:${96 + i * 56}px;width:342px;height:1px;background:#e6e4e0"></div>` : ''}
        <button class="tap reset abs" data-act="pg-add-lift" data-arg="${esc(n)}" style="left:0;top:${96 + i * 56}px;width:390px;height:56px;text-align:left;padding-left:24px;font-weight:500;font-size:17px;color:#161616">${esc(n)}<span style="position:absolute;right:24px;top:16px;font-size:20px;color:#73706b">+</span></button>`).join('')
        : `<p class="abs nowrap" style="left:24px;top:100px;font-size:15px;color:#73706b">Every logged lift is already shown</p>`;
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="close"></div>
        <div class="wk-sheet" style="top:${844 - h}px;height:${h}px;overflow:auto" role="dialog" aria-label="Add progress card">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:#e6e4e0"></div>
          <p class="abs nowrap" style="left:24px;top:36px;font-weight:600;font-size:22px;color:#161616">Add card</p>
          <button class="tap reset abs" data-act="close" style="left:300px;top:28px;width:76px;height:40px;font-size:15px;font-weight:500;color:#73706b;text-align:right;padding-right:6px">Cancel</button>${rows}</div>`;
    },
  });
  App.act('pg-add-lift', (name) => App.closeAll(() => {
    App.update((s) => { s.progressLifts = [...(s.progressLifts || []), name]; });
    App.toast(`${name} added`, { undo: () => App.update((s) => { s.progressLifts = (s.progressLifts || []).filter((x) => x !== name); }) });
  }));
  App.act('pg-lift', (name) => App.go('lift', { name, range: App.current().params.range || 'w' }));
  App.act('pg-metric-open', (key) => App.go('metric', { key, range: App.current().params.range || 'w' }));
  App.act('pg-metric', (name) => App.update((s) => { s.progressMetric = s.progressMetric || {}; s.progressMetric[name] = metricOf(name) === 'volume' ? 'e1rm' : 'volume'; App.current().params.sel = null; }));
  App.act('pg-muscle', (m) => App.setParams({ sel: m }));
  App.act('pg-open-workout', (iso) => App.go('past-workout', { iso }));
  App.act('pg-open-week', (mon) => { const today = App.todayIso; App.tab('calendar', { view: 'week', iso: today >= mon && today < App.addDays(mon, 7) ? today : mon }); });
  App.act('pg-open-sport', (key) => { const [iso, itemId] = key.split('|'); App.go('sport-summary', { iso, itemId }); });
  App.act('ss-edit', (step) => { const p = App.current().params; App.go('sport-log', { iso: p.iso, itemId: p.itemId, step }); });
})();
