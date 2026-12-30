/* Calendar tab — page 07 frames 68–76 (310:2723 … 310:3358).
 * Routes
 *   'calendar'         { view: 'month'|'week', iso, month }   68 month · 69–71 week
 *   'past-workout'     { iso, open, edit }                     72 list · 73 exercise opened · 74 fix a set · 75 toast
 *   'workout-summary'  { iso }                                 76
 * Everything is computed from App.s.days / App.s.phase. Exposes App.cal helpers (used by progress.js). */
(function () {
  const { esc } = UI;
  const A = 'assets/calendar/';
  const F = App.fmt;
  const CARD_DARK = (deg) => `background-image:linear-gradient(${deg}deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%)`;
  const TABS = ['today', 'program', 'progress', 'you'];
  const tabOf = (fallback) => (TABS.includes(App.routes[0] && App.routes[0].name) ? App.routes[0].name : fallback);

  // ---------- data helpers ----------
  const durMin = (w) => {
    if (w.startedAt && w.finishedAt) { const d = Math.round((new Date(w.finishedAt) - new Date(w.startedAt)) / 60000); if (d > 0) return d; }
    return w.minutes;
  };
  const itemMin = (it) => (it.kind === 'workout' ? (it.status === 'done' ? durMin(it) : it.minutes) : it.minutes || 0);
  const kg = (w) => (w == null ? 'body' : `${F.num(w)} kg`);
  const topSet = (e) => {
    const done = e.sets.filter((x) => x.done); const pool = done.length ? done : e.sets;
    return pool.reduce((b, x) => (b == null || (x.weight || 0) > (b.weight || 0) ? x : b), null) || { weight: e.target.weight, reps: e.target.reps };
  };
  const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const r1 = (n) => (n == null ? '–' : F.num(Math.round(n * 10) / 10));
  const effortOf = (w) => {
    if (w.effort != null) return +w.effort;
    const r = w.exercises.flatMap((e) => e.sets).filter((x) => x.done && x.rpe != null).map((x) => +x.rpe);
    return r.length ? avg(r) : null;
  };
  const hours = (min) => { const h = Math.round((min / 60) * 2) / 2; return F.num(h); };
  /** Phase week (1-based) for a date, or null when outside the phase. */
  const phaseWeek = (iso) => {
    const p = App.s.phase; if (!p || iso < p.start || iso > p.end) return null;
    return Math.floor((App.parse(iso) - App.parse(p.start)) / (7 * 86400000)) + 1;
  };
  const daysBetween = (a, b) => { const out = []; for (let d = a; d <= b; d = App.addDays(d, 1)) out.push(d); return out; };
  const monthStart = (iso) => iso.slice(0, 8) + '01';
  const addMonths = (iso, n) => { const d = App.parse(monthStart(iso)); d.setUTCMonth(d.getUTCMonth() + n); return App.toIso(d); };
  const weekRangeLabel = (mon) => {
    const sun = App.addDays(mon, 6);
    return F.monthShort(mon) === F.monthShort(sun) ? `${F.monDay(mon)} – ${F.dayNum(sun)}` : `${F.monDay(mon)} – ${F.monDay(sun)}`;
  };
  App.cal = { durMin, itemMin, topSet, effortOf, phaseWeek, avg, r1, hours, kg, tabOf, weekRangeLabel, card: (...a) => workoutCard(...a), sportCard: (...a) => sportCard(...a) };

  // ---------- month view (frame 68) ----------
  const COLX = (i) => 38.14 + 52.2867 * i;
  function dotsMonth(cx, top, items, isToday) {
    const lifts = items.filter((i) => i.kind === 'workout'); const sports = items.filter((i) => i.kind === 'sport');
    const dots = [];
    if (lifts.length) dots.push(lifts.every((w) => w.status === 'skipped') ? 'lift-skipped.svg' : isToday ? 'lift-today.svg' : 'lift-done.svg');
    if (sports.length) dots.push(isToday ? 'sport-today.svg' : 'sport-planned.svg');
    const x0 = dots.length === 2 ? cx - 8 : cx - 3;
    return dots.map((d, i) => `<img class="abs" src="${A}${d}" alt="" style="left:${x0 + i * 10}px;top:${top}px;width:6px;height:6px">`).join('');
  }

  function monthView(p, s) {
    const today = App.todayIso;
    const month = p.month || monthStart(p.iso || today);
    const first = App.mondayOf(month);
    const nextMonth = addMonths(month, 1);
    const rows = []; for (let m = first; m < nextMonth; m = App.addDays(m, 7)) rows.push(m);
    const ph = s.phase;
    const sel = p.iso && p.iso.slice(0, 7) === month.slice(0, 7) ? p.iso : (today.slice(0, 7) === month.slice(0, 7) ? today : null);
    let cells = '';
    // the current program's dates: one soft band per row, start to end
    const prog = App.programs ? App.programs().find((x) => x.status === 'current') : null;
    rows.forEach((mon, r) => {
      const top = 196 + 56 * r;
      if (prog) {
        const cs = []; for (let c = 0; c < 7; c++) { const iso = App.addDays(mon, c); if (iso >= prog.start && iso <= prog.end && iso.slice(0, 7) === month.slice(0, 7)) cs.push(c); }
        if (cs.length) { const a = cs[0], b = cs[cs.length - 1]; const st = App.addDays(mon, a) === prog.start, en = App.addDays(mon, b) === prog.end;
          cells += `<div class="abs" aria-hidden="true" style="left:${COLX(a) - 24}px;top:${top - 6}px;width:${COLX(b) - COLX(a) + 48}px;height:48px;border-radius:${st ? 24 : 6}px ${en ? 24 : 6}px ${en ? 24 : 6}px ${st ? 24 : 6}px;background:rgba(22,22,22,0.08)"></div>`; }
      }
      for (let c = 0; c < 7; c++) {
        const iso = App.addDays(mon, c); const cx = COLX(c); const inMonth = iso.slice(0, 7) === month.slice(0, 7);
        const isToday = iso === today;
        const items = inMonth ? App.day(iso).items : [];
        const label = `${F.wdLong(iso)}, ${F.month(iso)} ${F.dayNum(iso)}${items.length ? ', ' + items.map((i) => (i.kind === 'workout' ? i.title + ' ' + i.status : i.name)).join(', ') : ''}`;
        cells += `${iso === sel && inMonth ? `<div class="abs" id="cal-sel" aria-hidden="true" style="left:${cx - 23}px;top:${top - 5}px;width:46px;height:46px;border-radius:23px;background:#d3d0ca"></div>` : ''}${isToday ? `<div class="abs" style="left:${cx - 23.14}px;top:${top - 5}px;width:46px;height:46px;border-radius:40px;background:#161616"></div>` : ''}
          <p class="abs" style="left:${cx - 20}px;top:${top}px;width:40px;height:21px;text-align:center;font-size:18px;font-weight:${isToday ? 500 : 400};color:${isToday ? '#fff' : inMonth ? '#161616' : 'rgba(85,82,76,0.4)'}">${F.dayNum(iso)}</p>
          ${dotsMonth(cx, top + 28, items, isToday)}
          <button class="tap reset abs" data-act="cal-day" data-arg="${iso}" aria-label="${esc(label)}" style="left:${cx - 24}px;top:${top - 13.5}px;width:48px;height:48px;border-radius:24px"></button>`;
        // cycle start / end: a short muted bar above the date number
        if (!prog && (iso === ph.start || iso === ph.end)) cells += `<div class="abs" aria-hidden="true" style="left:${cx - 10}px;top:${top - 7}px;width:20px;height:3px;border-radius:1.5px;background:${iso === ph.start ? '#86b893' : '#d99a93'}"></div>`;
      }
    });
    const gridBottom = 196 + 56 * rows.length;
    // the tapped day, right under the month: its workout (done or planned) and any sport
    let dayHtml = ''; let dy = gridBottom + 20;
    if (sel) {
      const items = App.day(sel).items;
      dayHtml += `<p class="abs nowrap" style="left:24px;top:${dy}px;font-weight:600;font-size:17px;color:#161616">${F.wdLong(sel)}, ${F.month(sel)} ${F.dayNum(sel)}${sel === today ? ' <span style="font-weight:400;color:#73706b">· Today</span>' : ''}</p>`;
      dy += 34;
      if (!items.length) { dayHtml += `<p class="abs nowrap" style="left:24px;top:${dy}px;font-size:15px;color:#73706b">Rest</p>`; dy += 30; }
      items.forEach((it) => {
        if (it.kind === 'workout') { const r = workoutCard(it, sel, dy); dayHtml += r.html; dy += r.h + 12; }
        else { dayHtml += sportCard(it, sel, dy); dy += 64 + 12; }
      });
      dy += 12;
    }
    const cardTop = dy + 4;
    // the cycle shown under the month: the current program if its dates touch this month, else the phase
    const touches = (x) => x && x.start <= App.addDays(nextMonth, -1) && x.end >= month;
    const cyc = touches(prog) ? prog : touches(ph) ? ph : null;
    // The phase card belongs to months whose grid touches the phase; its bars start at the phase's first week.
    const overlap = rows.some((mon) => mon <= ph.end && App.addDays(mon, 6) >= ph.start);
    const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => `<p class="abs" style="left:${COLX(i) - 15}px;top:164px;width:30px;text-align:center;font-weight:500;font-size:13px;color:#55524c">${l}</p>`).join('');
    const body = `
      <p class="abs nowrap" style="left:24px;top:76px;font-weight:600;font-size:36px;color:#161616">${F.month(month)}${month.slice(0, 4) !== today.slice(0, 4) ? ' ' + month.slice(0, 4) : ''}</p>
      ${cyc ? `<p class="abs nowrap" style="left:24px;top:122px;font-size:15px;color:#55524c"><span style="font-weight:600;color:#161616">${esc(cyc.name)}</span> · ${F.monDay(cyc.start)} – ${F.monDay(cyc.end)}</p>` : ''}
      <button class="tap reset abs" data-act="cal-month" data-arg="-1" aria-label="Previous month" style="left:315px;top:86px;width:32px;height:32px"><img src="${A}prev.svg" width="32" height="32" alt=""></button>
      <button class="tap reset abs" data-act="cal-month" data-arg="1" aria-label="Next month" style="left:342px;top:86px;width:32px;height:32px"><img src="${A}next.svg" width="32" height="32" alt=""></button>
      ${heads}${cells}${dayHtml}
`;
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="month" style="top:0;bottom:0"><div style="position:relative;height:${Math.max(844, cardTop + 140)}px">${body}</div></div>
      ${UI.topTitle('Calendar')}
      ${App.routes.length > 1 ? `<button class="tap reset abs" data-act="back" aria-label="Back to Program" style="left:7.5px;top:38px;width:44px;height:40px;z-index:46"><img class="abs" src="${A}back.svg" alt="" style="left:17.4px;top:12px;width:9.2px;height:16.2px"></button>` : ''}
      ${UI.tabBar('program')}${UI.homeIndicator()}</div>`;
  }

  /** Phase analytics card (frame 68 "This month (analytics)"): bars are the grid's weeks. */
  function phaseCard(top, rows) {
    const s = App.s; const ph = s.phase; const today = App.todayIso;
    const days = daysBetween(ph.start, ph.end);
    let total = 0, done = 0, minDone = 0, minAll = 0, setsDone = 0, setsAll = 0; const efforts = [];
    days.forEach((iso) => App.day(iso).items.forEach((it) => {
      total++; minAll += it.kind === 'workout' ? it.minutes : it.minutes || 0;
      if (it.status === 'done') { done++; minDone += itemMin(it); }
      if (it.kind === 'workout' && (iso < today || it.status === 'done')) {
        const st = App.stats(it); setsDone += st.setsDone; setsAll += st.setsTotal;
        if (it.status === 'done') { const e = effortOf(it); if (e != null) efforts.push(e); }
      }
    }));
    const n = rows.length; const curMon = App.mondayOf(today);
    const bars = rows.map((mon, i) => {
      let sd = 0, sa = 0;
      for (let d = 0; d < 7; d++) App.day(App.addDays(mon, d)).items.forEach((it) => { if (it.kind === 'workout') { const st = App.stats(it); sd += st.setsDone; sa += st.setsTotal; } });
      const x = 341 - 18 - 32 * (n - 1 - i); const h = sa ? (70 * sd) / sa : 0; const cur = mon === curMon;
      return `<div class="abs" style="left:${x}px;top:65px;width:18px;height:70px;border-radius:4px 4px 0 0;background:rgba(255,255,255,0.28)"></div>
        ${h ? `<div class="abs" style="left:${x}px;top:${135 - h}px;width:18px;height:${h}px;background:#fff${h >= 69 ? ';border-radius:4px 4px 0 0' : ''}"></div>` : ''}
        <p class="abs" style="left:${x + 9 - 19}px;top:141px;width:38px;height:13px;text-align:center;font-size:11px;font-weight:${cur ? 500 : 400};color:${cur ? '#fff' : 'rgba(255,255,255,0.72)'}">${F.dayNum(mon)}</p>`;
    }).join('');
    return `<div class="abs" role="group" aria-label="${esc(ph.name)}" style="left:16px;top:${top}px;width:358px;height:242px;border-radius:28px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);${CARD_DARK(145.94)};color:#fff">
      <p class="abs nowrap" style="left:19px;top:19px;font-weight:600;font-size:15px">${esc(ph.name)}</p>
      <p class="abs nowrap" style="left:19px;top:37px;font-size:13px;color:rgba(255,255,255,0.6)">${esc(ph.title)}</p>
      <p class="abs nowrap" style="right:19px;top:21px;font-size:13px;color:rgba(255,255,255,0.6)">${F.monDay(ph.start)} – ${F.monDay(ph.end)}</p>
      <div class="abs" style="left:19px;top:68px;display:flex;align-items:baseline;gap:6px;white-space:nowrap"><span style="font-weight:300;font-size:48px;line-height:1">${done}</span><span style="font-size:16px">${done === 1 ? 'session' : 'sessions'}</span></div>
      <p class="abs nowrap" style="left:19px;top:126px;font-size:13px;color:rgba(255,255,255,0.72)">of ${total} completed</p>
      ${bars}
      <img class="abs" src="${A}line.svg" alt="" style="left:19px;top:162px;width:318px;height:1px">
      <p class="abs nowrap" style="left:19px;top:177px;font-weight:600;font-size:20px">${hours(minDone)}/${hours(minAll)} h</p>
      <p class="abs nowrap" style="left:19px;top:205px;font-size:12px;color:rgba(255,255,255,0.72)">Completed</p>
      <p class="abs nowrap" style="left:131px;top:177px;font-weight:600;font-size:20px">${setsAll ? Math.round((100 * setsDone) / setsAll) : 0}%</p>
      <p class="abs nowrap" style="left:131px;top:205px;font-size:12px;color:rgba(255,255,255,0.72)">Sets completed</p>
      <p class="abs nowrap" style="left:243px;top:177px;font-weight:600;font-size:20px">${r1(avg(efforts))}</p>
      <p class="abs nowrap" style="left:243px;top:205px;font-size:12px;color:rgba(255,255,255,0.72)">Avg RPE</p>
      <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
    </div>`;
  }

  // ---------- week view (frames 69–71) ----------
  const WX = (i) => 48 + 49 * i;
  function weekView(p, s) {
    const today = App.todayIso; const sel = p.iso || today; const mon = App.mondayOf(sel);
    // Scrollable day strip: the selected day sits in the centre; scroll or tap to move.
    const SPAN = 56, PITCH = 49; let days = '';
    for (let k = -SPAN; k <= SPAN; k++) {
      const iso = App.addDays(sel, k); const cx = 195 - PITCH / 2 + PITCH * (k + SPAN) + PITCH / 2; const items = App.day(iso).items;
      const isToday = iso === today; const isSel = iso === sel;
      let d = '';
      if (isToday) d += `<img class="abs" src="${A}today-circle.svg" alt="" style="left:${cx - 19}px;top:21px;width:38px;height:38px">`;
      else if (isSel) d += `<img class="abs" data-glide="calsel" src="${A}selected-day.svg" alt="" style="left:${cx - 19}px;top:21px;width:38px;height:38px">`;
      d += `<p class="abs" style="left:${cx - 15}px;top:6px;width:30px;height:13px;text-align:center;font-weight:500;font-size:11px;color:#55524c">${F.wd(iso)[0]}</p>
        <p class="abs" style="left:${cx - 20}px;top:30px;width:40px;height:20px;text-align:center;font-size:17px;font-weight:${isToday || isSel ? 500 : 400};color:${isToday ? '#fff' : '#161616'}">${F.dayNum(iso)}</p>`;
      const lifts = items.filter((x) => x.kind === 'workout'); const sports = items.filter((x) => x.kind === 'sport');
      const dots = []; if (lifts.length) dots.push(lifts.every((w) => w.status === 'skipped') ? 'ring' : '#161616'); if (sports.length) dots.push('#A9A6A0');
      const x0 = dots.length === 2 ? cx - 7 : cx - 2.5;
      dots.forEach((c, j) => { d += `<div class="abs" style="left:${x0 + 9 * j}px;top:65px;width:5px;height:5px;border-radius:50%;${c === 'ring' ? 'border:1px solid #161616' : 'background:' + c}"></div>`; });
      d += `<button class="tap reset abs" data-act="cal-select" data-arg="${iso}" aria-label="${F.wdLong(iso)}, ${F.month(iso)} ${F.dayNum(iso)}"${isSel ? ' aria-current="date"' : ''} style="left:${cx - 22}px;top:0;width:44px;height:76px;border-radius:22px"></button>`;
      days += d;
    }
    const stripW = 390 - PITCH + PITCH * (2 * SPAN + 1);
    const snaps = Array.from({ length: 2 * SPAN + 1 }, (_, i) => `<span style="position:absolute;left:${195 - PITCH / 2 + PITCH * i}px;top:0;width:${PITCH}px;height:1px;scroll-snap-align:center"></span>`).join('');
    const strip = `<div class="abs cal-strip" data-strip="${sel}" data-pitch="${PITCH}" data-span="${SPAN}" style="left:0;top:106px;width:390px;height:76px;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none">
        <div style="position:relative;width:${stripW}px;height:76px">${snaps}${days}</div></div>`;
    const pw = phaseWeek(sel);
    let y = 196;
    let weekCard = '';
    if (pw) { weekCard = programWeekCard(mon, pw, y); y += 142; } else { y += 0; }
    const day = App.day(sel);
    let cards = `<p class="abs nowrap" style="left:24px;top:${y}px;font-weight:600;font-size:20px;color:#161616">${F.wdNum(sel)}</p>`;
    y += 42;
    if (!day.items.length) cards += `<p class="abs nowrap" style="left:24px;top:${y}px;font-size:15px;color:#55524c">Rest</p>`;
    day.items.forEach((it) => {
      if (it.kind === 'workout') { const r = workoutCard(it, sel, y); cards += r.html; y += r.h + 14; } else { cards += sportCard(it, sel, y); y += 64 + 14; }
    });
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="week" style="top:0;bottom:0"><div style="position:relative;height:${Math.max(844, y + 140)}px">
        <p class="abs cal-wk-head" style="left:0;top:52px;width:390px;height:20px;text-align:center;font-weight:600;font-size:17px;color:#161616">Week ${F.weekNo(sel)}</p>
        <p class="abs cal-wk-head" style="left:0;top:75px;width:390px;height:15px;text-align:center;font-size:13px;color:#55524c">${weekRangeLabel(mon)}</p>
        <button class="tap reset abs cal-wk-head" data-act="cal-to-month" aria-label="Back to month" style="left:7.5px;top:47px;width:44px;height:44px"><img class="abs" src="${A}back.svg" alt="" style="left:17.4px;top:13.9px;width:9.2px;height:16.2px"></button>
        ${strip}<div class="abs cal-body" data-sel="${sel}" style="left:0;top:0;width:390px;height:100%;pointer-events:none">${weekCard}${cards}</div>
      </div></div>
      ${UI.scrollFade()}${UI.tabBar('program')}${UI.homeIndicator()}</div>`;
  }

  function programWeekCard(mon, pw, top) {
    const s = App.s; const today = App.todayIso; const ph = s.phase;
    let lifts = 0, liftsDone = 0, minDone = 0, minAll = 0; const efforts = [];
    for (let d = 0; d < 7; d++) {
      App.day(App.addDays(mon, d)).items.forEach((it) => {
        minAll += it.kind === 'workout' ? it.minutes : it.minutes || 0;
        if (it.status === 'done') minDone += itemMin(it);
        if (it.kind === 'workout') { lifts++; if (it.status === 'done') { liftsDone++; const e = effortOf(it); if (e != null) efforts.push(e); } }
      });
    }
    const past = App.addDays(mon, 6) < today;
    const segs = Array.from({ length: ph.weeks }, (_, i) => {
      const w = (322 - 4.5 * (ph.weeks - 1)) / ph.weeks;
      const bg = i + 1 <= pw ? '#fff' : i === ph.weeks - 1 ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.35)';
      return `<div class="abs" style="left:${17 + i * (w + 4)}px;top:45px;width:${w}px;height:5px;border-radius:3px;background:${bg}"></div>`;
    }).join('');
    return `<div class="abs" role="group" aria-label="${esc(ph.name)}, week ${pw} of ${ph.weeks}" style="left:16px;top:${top}px;width:358px;height:122px;border-radius:20px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);${CARD_DARK(161.18)};color:#fff">
      <p class="abs nowrap" style="left:17px;top:15px;font-weight:600;font-size:16px">${esc(ph.name)}</p>
      <p class="abs nowrap" style="right:17px;top:17px;font-weight:500;font-size:14px;color:rgba(255,255,255,0.6)">Week ${pw} of ${ph.weeks}</p>
      ${segs}
      <p class="abs nowrap" style="left:17px;top:75px;font-weight:500;font-size:17px">${liftsDone} of ${lifts}</p>
      <p class="abs nowrap" style="left:17px;top:97px;font-size:12px;color:rgba(255,255,255,0.6)">Lifts done</p>
      <p class="abs nowrap" style="left:127px;top:75px;font-weight:500;font-size:17px">${hours(past ? minDone : minAll)} h</p>
      <p class="abs nowrap" style="left:127px;top:97px;font-size:12px;color:rgba(255,255,255,0.6)">${past ? 'Trained' : 'Planned'}</p>
      <p class="abs nowrap" style="left:237px;top:75px;font-weight:500;font-size:17px">${r1(avg(efforts))}</p>
      <p class="abs nowrap" style="left:237px;top:97px;font-size:12px;color:rgba(255,255,255,0.6)">Avg RPE</p>
      <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
    </div>`;
  }

  function workoutCard(w, iso, top) {
    const today = App.todayIso; const st = App.stats(w);
    const historic = iso < today || w.status === 'done' || w.status === 'skipped';
    const rows = w.exercises.map((e, i) => {
      const t = historic && w.status === 'done' ? topSet(e) : { weight: e.target.weight, reps: e.target.reps };
      const n = historic && w.status === 'done' ? e.sets.filter((x) => x.done).length || e.sets.length : e.sets.length;
      return `<img class="abs" src="${A}card-line.svg" alt="" style="left:19px;top:${61 + 44 * i - 0.5}px;width:318px;height:1px">
        <p class="abs nowrap" style="left:19px;top:${74 + 44 * i}px;font-size:15px;color:#fff">${esc(e.name)}</p>
        <p class="abs nowrap" style="right:19px;top:${75 + 44 * i}px;font-size:14px;color:rgba(255,255,255,0.75)">${n} × ${App.repsOf(e.name, t.reps)} · ${kg(t.weight)}</p>`;
    }).join('');
    const listEnd = 61 + 44 * w.exercises.length;
    const footer = historic ? `<img class="abs" src="${A}card-line.svg" alt="" style="left:19px;top:${listEnd - 0.5}px;width:318px;height:1px">
        <p class="abs nowrap" style="left:19px;top:${listEnd + 16}px;font-size:14px;color:#fff;opacity:0.7">${w.status === 'done' ? `${durMin(w)} min · ${st.setsDone} of ${st.setsTotal} sets` : w.status === 'skipped' ? 'Skipped' : 'Not logged'}</p>
        <p class="abs nowrap" style="right:19px;top:${listEnd + 16}px;font-weight:500;font-size:15px;color:#fff">View workout ›</p>` : '';
    const h = historic ? listEnd + 55 : listEnd + 11;
    const act = historic ? 'cal-past' : 'cal-open-workout';
    return { h, html: `<button class="tap reset abs" data-act="${act}" data-arg="${iso}" aria-label="${esc(w.title)}${w.status === 'done' ? ', completed' : ''}"
      style="left:16px;top:${top}px;width:358px;height:${h}px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);text-align:left">
      <img src="${A}card-strength.png" alt="" class="abs" style="inset:0;width:100%;height:100%;object-fit:cover;border-radius:24px">
      <div class="abs" style="inset:0;background:rgba(0,0,0,0.35);border-radius:24px"></div>
      <p class="abs nowrap" style="left:19px;top:17px;font-weight:600;font-size:18px;color:#fff">${esc(w.title)}</p>
      ${w.status === 'done' ? `<img class="abs" src="${A}done-check.svg" alt="Done" style="left:325.9px;top:22.9px;width:12.2px;height:9.2px">` : ''}
      ${rows}${footer}
      <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
    </button>` };
  }

  function sportCard(sp, iso, top) {
    const future = iso > App.todayIso; // a practice can only be logged once its day has come
    return `<${future ? 'div role="group"' : 'button'} class="${future ? '' : 'tap reset '}abs"${future ? '' : ` data-act="cal-sport" data-arg="${iso}|${esc(sp.id)}"`} aria-label="${esc(sp.name)} at ${esc(sp.time)}${sp.status === 'done' ? ', logged' : ''}"
      style="left:16px;top:${top}px;width:358px;height:64px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);text-align:left">
      <img src="${A}card-soccer.png" alt="" class="abs" style="inset:0;width:100%;height:100%;object-fit:cover;border-radius:24px">
      <p class="abs nowrap" style="left:19px;top:20px;font-weight:600;font-size:18px;color:#161616">${esc(sp.name)}</p>
      ${sp.status === 'done' ? `<img class="abs" src="${A}done-check.svg" alt="Logged" style="left:270px;top:27px;width:12.2px;height:9.2px">` : ''}
      <p class="abs nowrap" style="right:19px;top:22px;font-size:14px;color:rgba(22,22,22,0.8)">${esc(sp.time)}</p>
      <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
    </${future ? 'div' : 'button'}>`;
  }

  let lastSel = null; // the day shown last time the week view mounted
  let enterFrom = null; // { y, col } of the tapped date in the month, set when the day view opens from it
  const EASE = 'cubic-bezier(.32,.72,0,1)', WEEK_MS = 520;
  /** Moves every date in the strip between its strip slot and its month-grid spot (col, dy away).
   *  out=false plays grid → strip; out=true plays strip → grid. Days outside the tapped week fade. */
  function stripMotion(el, pitch, span, col0, dy, out, inner) {
    const host = inner || el.firstElementChild;
    const anims = [];
    [...host.children].forEach((n) => {
      if (n.tagName === 'SPAN') return;
      const k = Math.round((n.offsetLeft + n.offsetWidth / 2 - 195) / pitch) - span;
      const col = col0 + k, inWeek = col >= 0 && col <= 6;
      const dx = inWeek ? COLX(col) - (195 + pitch * k) : 0;
      const head = n.style.top === '6px'; // weekday letters live only in the strip
      const grid = { transform: `translateX(${dx.toFixed(1)}px)`, opacity: inWeek && !head ? 1 : 0 };
      const strip = { transform: 'none', opacity: 1 };
      anims.push(n.animate(out ? [strip, grid] : [grid, strip], { duration: WEEK_MS, easing: EASE, fill: out ? 'forwards' : 'backwards' }));
    });
    // the row moves vertically as one piece (the strip clips its children, so the lift is on the strip itself)
    const lift = [{ transform: 'none' }, { transform: `translateY(${dy.toFixed(1)}px)` }];
    anims.push(el.animate(out ? lift : lift.reverse(), { duration: WEEK_MS, easing: EASE, fill: out ? 'forwards' : 'backwards' }));
    return anims;
  }
  App.screen('calendar', {
    render(p, s) { return (p.view === 'week' || (!p.view && p.iso)) ? weekView(p, s) : monthView(p, s); },
    onMount(root) {
      const el = root.querySelector('[data-strip]'); if (!el) return;
      const pitch = +el.dataset.pitch, span = +el.dataset.span;
      el.scrollLeft = span * pitch; // selected day in the centre
      const body = root.querySelector('.cal-body');
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (enterFrom && !still) {
        // coming in from the month: the tapped week lifts out of the grid as one row and floats up into the strip,
        // each date sliding from its month column into its strip slot; then the header and the day's cards fade in
        const R = root.getBoundingClientRect(), sr = el.getBoundingClientRect();
        const dy = enterFrom.y - ((sr.top - R.top) / App.SCALE + 30);
        stripMotion(el, pitch, span, enterFrom.col, dy, false);
        root.querySelectorAll('.cal-wk-head').forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 160, easing: 'ease-out', fill: 'backwards' }));
        if (body) [...body.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 300 + i * 70, easing: EASE, fill: 'backwards' }));
      } else if (body && lastSel && lastSel !== body.dataset.sel && !still) {
        // the day below slides in from the side the new day came from
        const dir = body.dataset.sel > lastSel ? 1 : -1;
        body.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: 'translateX(0)' }], { duration: 320, easing: EASE });
      }
      if (body) lastSel = body.dataset.sel;
      enterFrom = null;
      // mouse wheel / trackpad: one day per notch
      let wheelAt = 0;
      el.addEventListener('wheel', (e) => {
        const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 4) return;
        e.preventDefault(); const now = Date.now(); if (now - wheelAt < 140) return; wheelAt = now;
        const cur = Math.round(el.scrollLeft / pitch); el.scrollTo({ left: (cur + Math.sign(d)) * pitch, behavior: 'smooth' });
      }, { passive: false });
      let t = null;
      el.addEventListener('scroll', () => {
        clearTimeout(t);
        t = setTimeout(() => { // when the strip settles, the centred day becomes the selected day
          const k = Math.round(el.scrollLeft / pitch) - span; if (!k) return;
          App.setParams({ iso: App.addDays(el.dataset.strip, k) });
        }, 140);
      }, { passive: true });
      // mouse: drag the strip sideways (touch and trackpads scroll natively)
      let drag = null, draggedAt = 0;
      el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') return; drag = { x: e.clientX, left: el.scrollLeft, moved: false, id: e.pointerId }; });
      el.addEventListener('pointermove', (e) => {
        if (!drag) return; const dx = (e.clientX - drag.x) / App.SCALE;
        if (Math.abs(dx) > 5 && !drag.moved) { drag.moved = true; el.style.scrollSnapType = 'none'; el.setPointerCapture(drag.id); }
        if (drag.moved) el.scrollLeft = drag.left - dx;
      });
      const end = () => {
        if (!drag) return; const moved = drag.moved; drag = null; if (!moved) return;
        draggedAt = Date.now(); el.style.scrollSnapType = 'x mandatory';
        el.scrollTo({ left: Math.round(el.scrollLeft / pitch) * pitch, behavior: 'smooth' });
      };
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
      el.addEventListener('click', (e) => { if (Date.now() - draggedAt < 300) { e.stopPropagation(); e.preventDefault(); } }, true);
    },
  });

  // the day opens under the month, no week view; the grey pill glides from the old day to the new one
  App.act('cal-day', (iso) => {
    const pos = (el) => el && { x: parseFloat(el.style.left), y: parseFloat(el.style.top) };
    const from = pos(document.querySelector('#screen #cal-sel'));
    App.setParams({ view: 'month', iso });
    const pill = document.querySelector('#screen #cal-sel'); const to = pos(pill);
    if (!from || !to || (from.x === to.x && from.y === to.y) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dx = from.x - to.x, dy = from.y - to.y;
    pill.animate([
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5}px) scale(1.08, 0.94)`, offset: 0.5 },
      { transform: 'none' },
    ], { duration: 340, easing: 'cubic-bezier(.32,.72,0,1)' });
  });
  // tapping a day glides the strip until that day is in the centre; when it settles the day is selected
  App.act('cal-select', (iso) => {
    const el = document.querySelector('#screen [data-strip]');
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) { App.setParams({ iso }); return; }
    const k = Math.round((App.parse(iso) - App.parse(el.dataset.strip)) / 86400000);
    el.scrollTo({ left: (+el.dataset.span + k) * +el.dataset.pitch, behavior: 'smooth' });
  });
  // back to the month plays the way in backwards: the cards and header fade, the week sinks back into its grid row
  App.act('cal-to-month', () => {
    const p = App.current().params; const iso = p.iso || App.todayIso;
    const scr = document.getElementById('screen'); const strip = scr.querySelector('[data-strip]');
    const go = () => App.setParams({ view: 'month', month: monthStart(iso) });
    if (!strip || matchMedia('(prefers-reduced-motion: reduce)').matches) return go();
    document.querySelectorAll('.cal-ghost').forEach((g) => g.remove());
    const R = scr.getBoundingClientRect(), sr = strip.getBoundingClientRect();
    const scroll = scr.querySelector('[data-scroll="week"]');
    // ghost of the page around the strip (header + cards) to fade out, and of the strip itself to sink
    const page = scroll.firstElementChild.cloneNode(true); page.querySelector('.cal-strip').remove();
    const pageGhost = document.createElement('div'); pageGhost.className = 'abs cal-ghost';
    pageGhost.style.cssText = `left:0;top:${-scroll.scrollTop}px;width:390px;pointer-events:none;z-index:5`; pageGhost.appendChild(page);
    const stripGhost = document.createElement('div'); stripGhost.className = 'abs cal-ghost';
    stripGhost.style.cssText = `left:0;top:${((sr.top - R.top) / App.SCALE).toFixed(1)}px;width:390px;height:76px;pointer-events:none;z-index:6`;
    const inner = strip.firstElementChild.cloneNode(true); inner.style.position = 'absolute'; inner.style.left = `${-strip.scrollLeft}px`; inner.style.top = '0';
    stripGhost.appendChild(inner);
    go();
    scr.append(pageGhost, stripGhost);
    // the month's row for this week stays hidden until the strip lands on it; everything else fades in
    const b = scr.querySelector(`[data-act="cal-day"][data-arg="${iso}"]`);
    const content = scr.querySelector('[data-scroll="month"] > div');
    if (!b || !content) { pageGhost.remove(); stripGhost.remove(); return; }
    const rowTop = b.offsetTop; const r = b.getBoundingClientRect();
    const row = [], rest = [];
    [...content.children].forEach((n) => ((n.offsetTop >= rowTop - 1 && n.offsetTop <= rowTop + 50) ? row : rest).push(n));
    row.forEach((n) => { n.style.visibility = 'hidden'; });
    const dy = ((r.top - R.top) / App.SCALE + 13.5) - ((sr.top - R.top) / App.SCALE + 30);
    const pitch = +strip.dataset.pitch, span = +strip.dataset.span;
    const anims = stripMotion(stripGhost, pitch, span, (App.parse(iso).getUTCDay() + 6) % 7, dy, true, inner);
    page.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(16px)' }], { duration: 220, easing: 'ease-in', fill: 'forwards' });
    rest.forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 200, easing: 'ease-out', fill: 'backwards' }));
    scr.querySelectorAll('.top-title, [class*="top-title"]').forEach((n) => n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, delay: 200, easing: 'ease-out', fill: 'backwards' }));
    let ended = false;
    const done = () => { if (ended) return; ended = true; row.forEach((n) => { n.style.visibility = ''; }); pageGhost.remove(); stripGhost.remove(); };
    Promise.all(anims.map((a) => a.finished)).then(done, done);
    setTimeout(done, WEEK_MS + 120); // never leave the row hidden, even if the animations are throttled
  });
  App.act('cal-month', (d) => { const p = App.current().params; App.setParams({ month: addMonths(p.month || monthStart(p.iso || App.todayIso), +d) }); });
  App.act('cal-past', (iso) => { const w = App.workoutOf(iso); if (w && w.status === 'done') App.go('workout-saved', { iso, review: true }); else App.go('past-workout', { iso }); });
  App.act('cal-open-workout', (iso) => { const w = App.workoutOf(iso); App.go(w && w.status === 'done' ? 'workout-saved' : 'workout-overview', w && w.status === 'done' ? { iso, review: true } : { iso }); });
  App.act('cal-sport', (arg) => {
    const [iso, id] = arg.split('|'); const it = App.day(iso).items.find((i) => i.id === id);
    if (it && it.status === 'done') App.go('sport-summary', { iso, itemId: id }); else App.go('sport-log', { iso, itemId: id });
  });

  // ---------- past workout (frames 72–75) ----------
  const pwOf = (iso) => App.workoutOf(iso);
  const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

  function header(p, w, sticky) {
    return `<div class="abs" data-pw-bg style="left:0;top:0;width:390px;height:100px;background:#fff;box-shadow:0 1px 0 rgba(0,0,0,0.06);z-index:10;opacity:${sticky ? 1 : 0}"></div>
      <div class="abs" style="left:0;top:0;width:390px;height:100px;z-index:11;pointer-events:none">
        <img class="abs" src="${A}back-small.svg" alt="" style="left:22.9px;top:58.9px;width:9.2px;height:16.2px">
        <p class="abs nowrap" style="left:40px;top:57px;font-weight:500;font-size:16px;color:#161616">Week ${F.weekNo(p.iso)}</p>
        ${sticky ? `<p class="abs nowrap" style="right:24px;top:57px;font-weight:500;font-size:15px;color:#55524c">${esc(w.exercises[p.edit.ex].name)} · ${F.wdMonDay(p.iso)}</p>` : ''}
        <button class="tap reset abs" data-act="back" aria-label="Back to week ${F.weekNo(p.iso)}" style="left:5.5px;top:45px;width:120px;height:44px;pointer-events:auto"></button>
      </div>`;
  }

  function editor(w, p, top) {
    const e = w.exercises[p.edit.ex]; const orig = e.sets[p.edit.set]; const d = p.edit;
    const changed = d.weight !== orig.weight || d.reps !== orig.reps || d.rpe !== orig.rpe;
    const i = Math.max(0, RPES.indexOf(d.rpe == null ? 8 : d.rpe));
    const rpes = [-2, -1, 0, 1, 2].map((o) => {
      const v = RPES[i + o]; if (v == null) return '';
      const cx = 16 + 163 + o * 50;
      if (o === 0) return `<p class="abs nowrap" style="left:${cx - 20}px;width:40px;text-align:center;top:${234 + 6}px;font-weight:600;font-size:24px;color:#fff">${F.num(v)}</p>`;
      return `<button class="tap reset abs" data-act="pw-rpe" data-arg="${v}" aria-label="RPE ${F.num(v)}" style="left:${cx - 22}px;width:44px;height:44px;top:234px;text-align:center;font-size:15px;color:rgba(255,255,255,${Math.abs(o) === 1 ? 0.55 : 0.25})">${F.num(v)}</button>`;
    }).join('');
    const body = d.weight == null;
    return `<div class="abs" role="group" aria-label="Set ${d.set + 1}" style="left:16px;top:${top}px;width:358px;height:370px;border-radius:30px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.08);background-image:linear-gradient(134.06deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%);color:#fff">
      <span class="abs nowrap" style="left:22px;top:20px;display:flex;align-items:center;gap:7px;font-size:15px;font-weight:500;color:#22a447">Set ${d.set + 1}${orig.done ? '<img src="assets/workout/done-check-green.svg" alt="Logged" width="12.2" height="9.2">' : ''}</span>
      <button class="tap reset abs" data-act="pw-cancel" style="left:278px;top:8px;width:72px;height:40px;text-align:center;font-weight:500;font-size:14px;color:rgba(255,255,255,0.7)">Cancel</button>
      <p class="abs" style="left:26px;top:58px;width:140px;text-align:center;font-size:13px;color:rgba(255,255,255,0.7)">Weight${d.weight !== orig.weight ? ' · was ' + F.num(orig.weight) : ''}</p>
      <div class="abs" style="left:26px;top:76px;width:140px;display:flex;justify-content:center;align-items:baseline;gap:4px;white-space:nowrap"><span style="font-weight:300;font-size:64px;line-height:76px">${body ? 'Body' : F.num(d.weight)}</span>${body ? '' : '<span style="font-size:18px;color:rgba(255,255,255,0.8)">kg</span>'}</div>
      <button class="tap reset abs" data-act="pw-step" data-arg="weight|-1" ${body || d.weight <= 0 ? 'disabled' : ''} aria-label="Weight minus 2.5" style="left:34px;top:162px;width:56px;height:56px;border-radius:28px;background:rgba(255,255,255,0.14);text-align:center;font-size:28px;color:#fff">−</button>
      <button class="tap reset abs" data-act="pw-step" data-arg="weight|1" ${body ? 'disabled' : ''} aria-label="Weight plus 2.5" style="left:102px;top:162px;width:56px;height:56px;border-radius:28px;background:rgba(255,255,255,0.14);text-align:center;font-size:28px;color:#fff">+</button>
      <p class="abs" style="left:192px;top:58px;width:140px;text-align:center;font-size:13px;color:rgba(255,255,255,0.7)">${App.timed(e.name) ? 'Seconds' : 'Reps'}${d.reps !== orig.reps ? ' · was ' + orig.reps : ''}</p>
      <p class="abs" style="left:192px;top:76px;width:140px;text-align:center;font-weight:300;font-size:64px;line-height:76px">${d.reps}</p>
      <button class="tap reset abs" data-act="pw-step" data-arg="reps|-1" ${d.reps <= 1 ? 'disabled' : ''} aria-label="Reps minus 1" style="left:200px;top:162px;width:56px;height:56px;border-radius:28px;background:rgba(255,255,255,0.14);text-align:center;font-size:28px;color:#fff">−</button>
      <button class="tap reset abs" data-act="pw-step" data-arg="reps|1" aria-label="Reps plus 1" style="left:268px;top:162px;width:56px;height:56px;border-radius:28px;background:rgba(255,255,255,0.14);text-align:center;font-size:28px;color:#fff">+</button>
      <div class="abs" style="left:64px;top:275.5px;width:230px;height:1px;background:rgba(255,255,255,0.15)"></div>
      <p class="abs nowrap" style="left:32px;top:247.5px;font-weight:500;font-size:14px">RPE</p>
      ${rpes}
      <img class="abs" src="${A}rpe-indicator.svg" alt="" style="left:177px;top:274px;width:4px;height:4px">
      <button class="tap reset abs" data-act="pw-update" ${changed ? '' : 'disabled'} style="left:16px;top:294px;width:326px;height:56px;border-radius:28px;background:#fff;text-align:center;font-weight:500;font-size:17px;color:#161616">Update</button>
    </div>`;
  }

  function pastWorkout(p, s) {
    const w = pwOf(p.iso);
    if (!w) return `<div class="screen">${UI.statusBar()}${header(p, null, false)}<p class="abs" style="left:24px;top:110px;font-size:17px;color:#55524c">No workout</p>${UI.tabBar(tabOf('program'))}${UI.homeIndicator()}</div>`;
    const st = App.stats(w); const editing = p.edit && w.exercises[p.edit.ex];
    const statusLine = w.status === 'done'
      ? `<img class="abs" src="${A}completed-check.svg" alt="" style="left:23px;top:175px;width:14px;height:11px"><p class="abs nowrap" style="left:44px;top:172px;font-weight:500;font-size:15px;color:#22a447">Completed · ${st.setsDone} of ${st.setsTotal} sets</p>`
      : `<p class="abs nowrap" style="left:24px;top:172px;font-weight:500;font-size:15px;color:#ed7d21">${w.status === 'skipped' ? 'Skipped' : 'Not logged'} · ${st.setsDone} of ${st.setsTotal} sets</p>`;
    const tip = w.tip ? `<div class="abs" style="left:14px;top:206px;width:358px;height:69px;border-radius:20px;background:#d4dce0;border:1px solid #aebfc6;box-shadow:0 8px 30px rgba(0,0,0,0.08);overflow:hidden">
        <img class="abs" src="${A}sparkle.svg" alt="" style="left:15px;top:13px;width:12px;height:12px">
        <p class="abs" style="left:39px;top:11px;width:305px;font-size:14px;line-height:18px;color:#162d41">${esc(w.tip)}</p></div>` : '';
    let y = w.tip ? 290 : 206;
    let list = '';
    const open = p.open == null ? null : +p.open;
    const line = (yy) => `<img class="abs" src="${A}list-line.svg" alt="" style="left:24px;top:${yy - 0.5}px;width:342px;height:1px">`;
    const note = (e, yy, size) => (e.note ? `<div class="abs" style="left:24px;top:${yy}px;width:342px;height:24px;overflow:hidden"><div class="abs" style="left:24px;top:2px;width:3px;height:20px;border-radius:2px;background:rgba(85,82,76,0.4)"></div><p class="abs nowrap" style="left:36px;top:2px;font-size:${size}px;color:#55524c">${esc(e.note)}</p></div>` : '');
    let editTop = null;
    if (open == null) {
      // Frame 72: every exercise collapsed, weight on the right.
      w.exercises.forEach((e, i) => {
        const t = topSet(e); const n = e.sets.filter((x) => x.done).length || e.sets.length;
        if (i) list += line(y + 4);
        list += `<button class="tap reset abs" data-act="pw-open" data-arg="${i}" aria-label="${esc(e.name)}, ${n} sets of ${App.repsOf(e.name, t.reps)}, ${kg(t.weight)}" aria-expanded="false" style="left:16px;top:${y + 4}px;width:358px;height:70px"></button>
          <p class="abs nowrap" style="left:24px;top:${y + 22}px;font-weight:500;font-size:14px;color:#55524c;pointer-events:none">${i + 1}</p>
          <p class="abs nowrap" style="left:48px;top:${y + 20}px;font-weight:500;font-size:17px;color:#161616;pointer-events:none">${esc(e.name)}</p>
          <p class="abs nowrap" style="right:24px;top:${y + 20}px;font-weight:600;font-size:17px;color:#161616;pointer-events:none">${t.weight == null ? 'Body' : F.num(t.weight) + ' kg'}</p>
          <p class="abs nowrap" style="right:24px;top:${y + 46}px;font-size:14px;color:#55524c;pointer-events:none">${n} × ${App.repsOf(e.name, t.reps)}</p>
          <div style="pointer-events:none">${note(e, y + 46, 14)}</div>`;
        y += 70;
      });

    } else {
      // Frames 73–75: the opened exercise lists its logged sets; the rest are compact rows.
      w.exercises.forEach((e, i) => {
        if (i === open) {
          if (i) y += 10;
          list += `<button class="tap reset abs" data-act="pw-open" data-arg="${i}" aria-label="${esc(e.name)}, close" aria-expanded="true" style="left:16px;top:${y}px;width:300px;height:44px"></button>
            <p class="abs nowrap" style="left:24px;top:${y + 16}px;font-weight:500;font-size:14px;color:#55524c;pointer-events:none">${i + 1}</p>
            <p class="abs nowrap" style="left:48px;top:${y + 10}px;font-weight:600;font-size:22px;color:#161616;pointer-events:none">${esc(e.name)}</p>
            ${e.note ? `<img class="abs" src="${A}note-has.svg" alt="Note" style="left:330px;top:${y + 5}px;width:36px;height:36px">` : ''}
            ${note(e, y + 44, 15)}`;
          let sy = y + (e.note ? 85 : 60);
          e.sets.forEach((x, k) => {
            if (editing && p.edit.ex === i && p.edit.set === k) {
              editTop = sy - 7; list += editor(w, p, editTop); sy = editTop + 370 + 17; return;
            }
            // same row as the workout log: green check for a logged set, and only the Edit pill opens the editor
            list += `<p class="abs nowrap" style="left:24px;top:${sy + 1}px;font-size:15px;color:#55524c">Set ${k + 1}</p>
              <div class="abs nowrap" style="left:110px;top:${sy + 1}px;display:flex;align-items:baseline;gap:12px">${x.skipped && !x.done ? '<span style="font-size:15px;color:#73706b">Skipped</span>' : `<span style="font-weight:500;font-size:15px;color:#161616">${x.weight == null ? 'Body' : F.num(x.weight) + ' kg'} × ${App.repsOf(e.name, x.reps)}</span>`}${x.edited ? '<span style="font-size:13px;color:#55524c">Edited</span>' : ''}</div>
              ${x.done ? `<img class="abs" src="assets/workout/done-check-green.svg" alt="Logged" style="left:292.9px;top:${sy + 4.9}px">` : ''}
              <button class="tap reset abs" data-act="pw-edit" data-arg="${i}|${k}" aria-label="Edit set ${k + 1}, ${x.weight == null ? 'body weight' : F.num(x.weight) + ' kilograms'} for ${App.repsOf(e.name, x.reps)}${x.rpe != null ? ', RPE ' + F.num(x.rpe) : ''}" style="left:308px;top:${sy - 9}px;width:66px;height:40px">
                <span class="wk-pill" style="left:8px;top:4px;width:50px;height:28px;border-radius:14px;background:#e6e4e0;font-size:13px;color:#161616">Edit</span></button>`;
            if (k < e.sets.length - 1 && !(editing && p.edit.ex === i && p.edit.set === k + 1)) list += line(sy + 31);
            sy += 40;
          });
          y = editing && p.edit.ex === i && p.edit.set === e.sets.length - 1 ? sy + 3 : sy + 5;
          list += line(y); y += 0;
          if (i === w.exercises.length - 1) y += 20;
        } else {
          const t = topSet(e); const n = e.sets.filter((x) => x.done).length || e.sets.length;
          const top = y;
          list += `<button class="tap reset abs" data-act="pw-open" data-arg="${i}" aria-label="${esc(e.name)}" aria-expanded="false" style="left:16px;top:${top}px;width:358px;height:${e.note ? 80 : 64}px"></button>
            <p class="abs nowrap" style="left:24px;top:${top + 26}px;font-weight:500;font-size:14px;color:#55524c;pointer-events:none">${i + 1}</p>
            <p class="abs nowrap" style="left:48px;top:${top + 24}px;font-weight:500;font-size:17px;color:#161616;pointer-events:none">${esc(e.name)}</p>
            <p class="abs nowrap" style="right:24px;top:${top + 26}px;font-size:14px;color:#55524c;pointer-events:none">${n} × ${App.repsOf(e.name, t.reps)} · ${kg(t.weight)}</p>
            <div style="pointer-events:none">${note(e, top + 50, 14)}</div>`;
          y = top + (e.note ? 80 : 64);
          if (i < w.exercises.length - 1) list += line(y);
        }
      });

    }
    // the session's summary sits right under its lifts, on the same page (no separate Summary page to open)
    if (st.setsDone) { const sm = summaryCards(p, s, y + 70); list += `<p class="abs nowrap" style="left:24px;top:${y + 30}px;font-weight:600;font-size:22px;color:#161616">Summary</p>${sm.html}`; y += 70 + sm.h; }
    const content = `
      <p class="abs nowrap" style="left:24px;top:104px;font-weight:600;font-size:30px;color:#161616">${esc(w.title)}</p>
      <p class="abs nowrap" style="left:24px;top:144px;font-size:15px;color:#55524c">${F.wdMonDay(p.iso)} · ${durMin(w)} min · ${esc(w.phase || s.phase.name)}</p>
      ${statusLine}${tip}${list}`;
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="past" style="top:0;bottom:0"><div style="position:relative;height:${Math.max(844, y + 160)}px">${content}</div></div>
      ${header(p, w, !!editing)}
      ${UI.scrollFade()}${UI.tabBar(tabOf('program'))}${UI.homeIndicator()}</div>`;
  }

  let scrollToEditor = false;
  let pwMem = { id: null, top: 0 };
  const keepPw = () => { const el = document.querySelector('[data-scroll="past"]'); if (el) pwMem.top = el.scrollTop; };
  App.screen('past-workout', {
    render: pastWorkout,
    onMount(root, p) {
      // core keys scroll memory by params, so keep it across param-only changes (edit, open) ourselves
      const sc0 = root.querySelector('[data-scroll="past"]');
      const id = App.routes.length + '|' + p.iso;
      if (sc0) {
        if (pwMem.id === id) sc0.scrollTop = pwMem.top; else pwMem = { id, top: 0 };
        const bg = root.querySelector('[data-pw-bg]');
        const shade = () => { if (bg && !p.edit) bg.style.opacity = sc0.scrollTop > 4 ? 1 : 0; };
        sc0.addEventListener('scroll', () => { pwMem.top = sc0.scrollTop; shade(); });
        shade();
      }
      if (scrollToEditor && p.edit) {
        scrollToEditor = false;
        const sc = root.querySelector('[data-scroll="past"]'); const ed = root.querySelector('[role="group"][aria-label^="Set "]');
        if (sc && ed) sc.scrollTop = Math.max(0, ed.offsetTop - 238);
      }
    },
  });

  App.act('pw-open', (i) => { keepPw(); const p = App.current().params; App.setParams({ open: p.open != null && +p.open === +i ? null : +i, edit: null }); });
  App.act('pw-edit', (arg) => { keepPw();
    const [ex, set] = arg.split('|').map(Number); const p = App.current().params; const x = pwOf(p.iso).exercises[ex].sets[set];
    scrollToEditor = true;
    App.setParams({ edit: { ex, set, weight: x.weight, reps: x.reps, rpe: x.rpe == null ? 8 : x.rpe } });
  });
  App.act('pw-cancel', () => { keepPw(); App.setParams({ edit: null }); });
  App.act('pw-step', (arg) => { keepPw();
    const [k, d] = arg.split('|'); const e = App.current().params.edit;
    if (k === 'weight') e.weight = Math.max(0, Math.round((e.weight + 2.5 * +d) * 10) / 10); else e.reps = Math.max(1, e.reps + (App.timed(App.workoutOf(App.current().params.iso).exercises[e.ex].name) ? 5 : 1) * +d);
    App.setParams({ edit: e });
  });
  App.act('pw-rpe', (v) => { keepPw(); const e = App.current().params.edit; e.rpe = +v; App.setParams({ edit: e }); });
  App.act('pw-update', () => { keepPw();
    const p = App.current().params; const e = p.edit; const iso = p.iso;
    const w = pwOf(iso); const set = w.exercises[e.ex].sets[e.set]; const before = App.clone(set);
    App.update((s) => {
      const target = App.workoutOf(iso).exercises[e.ex].sets[e.set];
      target.weight = e.weight; target.reps = e.reps; target.rpe = e.rpe; target.edited = true;
      App.current().params.edit = null;
    });
    App.toast(`Set ${e.set + 1} updated to ${set.weight == null ? 'Body' : F.num(set.weight) + ' kg'} × ${set.reps}${before.rpe !== e.rpe ? ` · RPE ${F.num(e.rpe)}` : ''}`, {
      undo: () => App.update(() => { const t = App.workoutOf(iso).exercises[e.ex].sets[e.set]; Object.keys(t).forEach((k) => delete t[k]); Object.assign(t, before); }),
    });
  });
  App.act('pw-summary', () => App.go('workout-summary', { iso: App.current().params.iso }));

  // ---------- workout summary (frame 76) ----------
  function trendSvg(points, w, h) {
    if (points.length < 2) return '';
    const vals = points.map((p) => p.v); const lo = Math.min(...vals), hi = Math.max(...vals);
    const xs = (i) => (w * i) / (points.length - 1); const ys = (v) => (hi === lo ? h / 2 : h - ((v - lo) / (hi - lo)) * h);
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(p.v).toFixed(1)}`).join(' ');
    return { d, x: xs(points.length - 1), y: ys(vals[vals.length - 1]) };
  }

  /** The summary cards (top lift trend + four tiles), laid out from y = top. Returns { html, h }. */
  function summaryCards(p, s, top0) {
    const w = pwOf(p.iso);
    const st = App.stats(w);
    const main = w.exercises.find((e) => e.target.weight != null) || w.exercises[0];
    const top = topSet(main);
    const hist = App.doneWorkouts('0000', App.addDays(p.iso, 1)).map(({ iso, w: ww }) => { const e = ww.exercises.find((x) => x.name === main.name); return e && e.sets.some((x) => x.done) ? { iso, v: topSet(e).weight || 0 } : null; }).filter(Boolean);
    const prev = hist.length > 1 ? hist[hist.length - 2].v : null;
    const diff = prev == null || top.weight == null ? null : Math.round((top.weight - prev) * 10) / 10;
    const sub = diff == null ? `${hist.length} sessions logged` : diff > 0 ? `+${F.num(diff)} kg since last session` : diff < 0 ? `${F.num(diff)} kg since last session` : 'Same as last session';
    const tr = trendSvg(hist, 254, 60);
    const vals = hist.map((h) => h.v); const lo = vals.length ? Math.min(...vals) : 0, hi = vals.length ? Math.max(...vals) : 0;
    const months = []; hist.forEach((h, i) => { const m = F.monthShort(h.iso); if (!months.length || months[months.length - 1].m !== m) months.push({ m, i }); });
    const monthLbl = months.map(({ m, i }, k) => {
      let x = 56 + (hist.length > 1 ? (254 * i) / (hist.length - 1) : 0);
      if (k === months.length - 1 && months.length > 1) x = Math.max(x, 288); x = Math.min(x, 300);
      return `<p class="abs nowrap" style="left:${x}px;top:176px;font-size:12px;color:rgba(255,255,255,0.5)">${m}</p>`;
    }).join('');
    const rpes = main.sets.filter((x) => x.done && x.rpe != null).map((x) => +x.rpe);
    const vol = w.exercises.flatMap((e) => e.sets).filter((x) => x.done && x.weight != null).reduce((a, x) => a + x.weight * x.reps, 0);
    const frac = st.setsTotal ? st.setsDone / st.setsTotal : 0; const C = 2 * Math.PI * 22;
    const tile = (left, top2, inner, title, sub2) => `<div class="abs" style="left:${left}px;top:${top0 + top2}px;width:165px;height:172px;border-radius:24px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.08);background-image:linear-gradient(133.81deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%);color:#fff">
        ${inner}<p class="abs nowrap" style="left:18px;top:118px;font-weight:600;font-size:17px">${title}</p><p class="abs nowrap" style="left:18px;top:141px;font-size:14px;color:rgba(255,255,255,0.6)">${sub2}</p></div>`;
    const big = (n, u) => `<div class="abs" style="left:16px;top:12px;display:flex;align-items:baseline;gap:6px;white-space:nowrap"><span style="font-weight:300;font-size:40px">${n}</span><span style="font-size:16px;color:rgba(255,255,255,0.6)">${u}</span></div>`;
    const html = `
      <div class="abs" style="left:24px;top:${top0}px;width:342px;height:200px;border-radius:26px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,0.08);background-image:linear-gradient(149.68deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%);color:#fff">
        <p class="abs nowrap" style="left:20px;top:18px;font-size:14px;color:rgba(255,255,255,0.7)">${esc(main.name)}</p>
        <p class="abs nowrap" style="left:20px;top:40px;font-weight:600;font-size:30px">${top.weight == null ? 'Body' : F.num(top.weight) + ' kg'}</p>
        <p class="abs nowrap" style="left:20px;top:80px;font-size:13px;color:rgba(255,255,255,0.75)">${sub}</p>
        ${tr ? `<svg class="abs" style="left:56px;top:108px;overflow:visible" width="254" height="60" viewBox="0 0 254 60" fill="none" aria-label="${esc(main.name)} top weight over time"><path d="${tr.d}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <img class="abs" src="${A}trend-dot.svg" alt="" style="left:${56 + tr.x - 6}px;top:${108 + tr.y - 6}px;width:12px;height:12px">
          <p class="abs nowrap" style="right:${342 - 48}px;top:102px;font-size:12px;color:rgba(255,255,255,0.5)">${F.num(hi)}</p>
          <p class="abs nowrap" style="right:${342 - 48}px;top:156px;font-size:12px;color:rgba(255,255,255,0.5)">${F.num(lo)}</p>${monthLbl}` : ''}
      </div>
      ${tile(24, 212, `<svg class="abs" style="left:18px;top:16px" width="48" height="48" viewBox="0 0 48 48" fill="none"><circle cx="24" cy="24" r="22" stroke="#fff" stroke-opacity="0.2" stroke-width="4"/><circle cx="24" cy="24" r="22" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 24 24)"/></svg>
        <p class="abs" style="left:18px;top:30px;width:48px;text-align:center;font-weight:500;font-size:17px">${st.setsDone}</p>`, 'Sets complete', `${st.setsDone} of ${st.setsTotal} planned`)}
      ${tile(201, 212, big(durMin(w), 'min'), 'Duration', `Planned ${w.minutes} min`)}
      ${tile(24, 396, big(F.num(Math.round(vol / 100) / 10), 't'), 'Volume', 'kg × reps, all sets')}
      ${tile(201, 396, big(r1(avg(rpes)), 'RPE'), 'Effort', `Avg. of ${esc(main.name.split(' ')[0].toLowerCase())} sets`)}`;
    return { html, h: 568 };
  }

  // kept for old links: the summary on its own page
  function summary(p, s) {
    const w = pwOf(p.iso); if (!w) return pastWorkout(p, s);
    const pw = phaseWeek(p.iso);
    const body = `
      <p class="abs nowrap" style="left:24px;top:92px;font-weight:600;font-size:28px;color:#161616">Summary</p>
      <p class="abs nowrap" style="left:24px;top:130px;font-size:15px;color:#55524c">${F.wdMonDay(p.iso)} · ${esc(w.phase || s.phase.name)}${pw ? ` · Week ${pw} of ${s.phase.weeks}` : ''}</p>
      ${summaryCards(p, s, 164).html}`;
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="sum" style="top:0;bottom:0"><div style="position:relative;height:${732 + 130}px">
        <button class="tap reset abs" data-act="back" aria-label="Back to ${esc(w.title)}" style="left:5.5px;top:45px;width:240px;height:44px">
          <img class="abs" src="${A}back-small.svg" alt="" style="left:17.4px;top:13.9px;width:9.2px;height:16.2px">
          <span class="abs nowrap" style="left:34.5px;top:12px;font-weight:500;font-size:16px;color:#161616">${esc(w.title)}</span></button>
        ${body}
      </div></div>
      ${UI.scrollFade()}${UI.tabBar(tabOf('program'))}${UI.homeIndicator()}</div>`;
  }
  App.screen('workout-summary', { render: summary });
})();
