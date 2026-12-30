/* Today tab — page 07 frames 15–26 (310:292 … 310:760).
 * Renders from App.day(today): planned (15), AI skip suggestion (16) → rebalancing (17) → moved + Review/Undo (18),
 * first week building (19), in progress (20), done (21), missed yesterday pop-up (22) → marked skipped (23),
 * rest day backgrounds (24 misty / 25 dunes / 26 blue hour). */
(function () {
  const { esc } = UI;
  const F = App.fmt;

  // ---------- transient UI state (not persisted) ----------
  let rebalancing = null;   // { iso, target } while frame 17 shows
  let moveToast = null;     // { text, target, undo } frame 18 toast (Review / Undo)
  let moveToastTimer = null;
  let buildTimer = null;
  let popIn = false; // the first week just finished building: cards pop out of the loader
  let liftsOpen = false;    // R10-H2 (Figma 89:55): "4 lifts" chip opens the exercise list inside the card
  let liftsAnim = null;     // { from } card height before the toggle, for the open/close animation

  const workoutOf = (iso) => App.day(iso).items.find((i) => i.kind === 'workout') || null;

  // ---------- pieces ----------
  function statusLine(w) {
    const st = App.stats(w);
    if (w.status === 'in_progress') {
      return `<div class="abs nowrap" style="left:21px;top:149px;display:flex;gap:6px;align-items:center;font-size:16px">
        <span style="font-weight:500;color:#22a447">Ongoing</span><span style="color:rgba(255,255,255,0.7)">· ${st.setsDone} of ${st.setsTotal} sets</span></div>`;
    }
    if (w.status === 'done') {
      return `<div class="abs nowrap" style="left:21px;top:149px;display:flex;gap:6px;align-items:center;font-size:16px">
        <span style="position:relative;width:13px;height:9px;flex:none"><img src="assets/today/check-green.svg" alt="" style="position:absolute;left:-1.2px;top:-1.2px;width:15.4px;height:11.4px"></span>
        <span style="color:rgba(255,255,255,0.7)">${st.setsDone} of ${st.setsTotal} sets</span></div>`;
    }
    return '';
  }

  const CARD_H = 250;
  /** Open card height (Figma 89:77): first divider at 247, rows every 48, 22 below the last divider. */
  const openH = (w) => 247 + 48 * w.exercises.length + 22;
  const cardH = (w) => (liftsOpen && w.status !== 'skipped' ? openH(w) : CARD_H);
  const planOf = (e) => (e.minutesOnly ? `${e.minutesOnly} min` : `${e.sets.length} × ${App.repsOf(e.name, e.target ? e.target.reps : e.sets[0].reps)}`);

  function workoutCard(w, top) {
    const skipped = w.status === 'skipped';
    const open = liftsOpen && !skipped; const h = cardH(w);
    const n = w.exercises.length;
    const chip = skipped
      ? `<span class="abs nowrap" style="left:21px;top:195px;width:88px;display:flex;align-items:center;background:#fff;border-radius:18px;padding:8px 10px 8px 14px;font-size:16px;color:#181818;pointer-events:none">Skipped</span>`
      : `<button class="tap reset abs nowrap" data-act="today-lifts" aria-expanded="${open}" aria-label="${n} ${n === 1 ? 'lift' : 'lifts'}" style="left:21px;top:195px;display:flex;gap:4px;align-items:center;background:#fff;border-radius:18px;padding:8px 10px 8px 14px;font-size:16px;color:#181818;z-index:2">
          ${n} ${n === 1 ? 'lift' : 'lifts'}<img src="assets/today/chevron-down.svg" width="16" height="16" alt="" style="transition:transform .25s;transform:rotate(${open ? 180 : 0}deg)"></button>`;
    const rows = open ? w.exercises.map((e, k) => `
      <div class="abs" style="left:21px;top:${247 + 48 * k}px;width:260px;height:1px;background:rgba(255,255,255,0.3)"></div>
      <p class="abs nowrap today-row" style="left:21px;top:${261 + 48 * k}px;max-width:190px;overflow:hidden;text-overflow:ellipsis;font-size:17px;color:#fff">${esc(e.name)}</p>
      <p class="abs nowrap today-row" style="right:${358 - 281}px;top:${261 + 48 * k}px;font-weight:500;font-size:17px;color:rgba(255,255,255,0.78)">${esc(planOf(e))}</p>`).join('')
      + `<div class="abs" style="left:21px;top:${247 + 48 * n}px;width:260px;height:1px;background:rgba(255,255,255,0.3)"></div>` : '';
    const label = `${w.title}, ${w.minutes} minutes${skipped ? ', skipped' : w.status === 'done' ? ', done' : w.status === 'in_progress' ? ', ongoing' : ''}${open ? ', ' + w.exercises.map((e) => `${e.name} ${planOf(e)}`).join(', ') : ''}`;
    return `<div class="abs today-wcard" style="left:16px;top:${top}px;width:358px;height:${h}px;border-radius:30px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:var(--card-shadow)${skipped ? ';opacity:0.45' : ''}">
      <button class="tap reset abs" data-act="open-workout" data-arg="${App.todayIso}" aria-label="${esc(label)}" style="inset:0;width:100%;height:100%;border-radius:30px"></button>
      <div class="abs" style="inset:0;pointer-events:none">
        <img src="assets/today/card-strength.png" alt="" class="abs" style="inset:0;width:100%;height:100%;object-fit:cover;border-radius:30px">
        <div class="abs" style="inset:0;background:rgba(0,0,0,0.35);border-radius:30px"></div>
        <p class="abs" style="left:21px;top:26px;width:314px;font-weight:600;font-size:28px;color:#fff">${esc(w.title)}</p>
        <p class="abs nowrap" style="left:21px;top:70px;font-weight:300;font-size:56px;color:#fff">${w.minutes}</p>
        <p class="abs nowrap" style="left:${w.minutes >= 100 ? 125 : 95}px;top:98px;font-size:20px;color:#fff">min</p>
        ${statusLine(w)}
        ${rows}
        <img class="abs" src="assets/today/chevron-white.svg" alt="" style="left:312.5px;top:${open ? 247 + 48 * (n - 1) + 12.5 : 200.5}px;width:14.1px;height:25px">
        <div class="abs" style="inset:0;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
      </div>
      ${chip}
    </div>`;
  }

  function sportCard(sp, top) {
    return `<button class="tap reset abs" data-act="open-sport" data-arg="${esc(sp.id)}" aria-label="${esc(sp.name)}, ${sp.minutes} minutes at ${esc(sp.time)}"
      style="left:16px;top:${top}px;width:358px;height:210px;border-radius:30px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:var(--card-shadow)">
      <img src="assets/today/card-soccer.png" alt="" class="abs" style="inset:0;width:100%;height:100%;object-fit:cover;border-radius:30px">
      <p class="abs" style="left:21px;top:26px;width:314px;font-weight:600;font-size:28px;color:#161616">${esc(sp.name)}</p>
      <p class="abs nowrap" style="left:21px;top:70px;font-weight:300;font-size:56px;color:#161616">${sp.minutes}</p>
      <p class="abs nowrap" style="left:${sp.minutes >= 100 ? 126 : 96}px;top:98px;font-size:20px;color:#55524c">min</p>
      ${sp.status === 'done' && sp.log
        ? `<img class="abs" src="assets/today/check-green.svg" alt="" style="left:19.8px;top:168.8px;width:15.4px;height:11.4px">
           <p class="abs nowrap" style="left:42px;top:165px;font-size:16px;color:#55524c">${esc(sp.log.type || 'Practice')} · Effort ${esc(sp.log.effort)}</p>`
        : `<p class="abs nowrap" style="left:21px;top:165px;font-size:16px;color:#55524c">Sport · ${esc(sp.time)}</p>`}
      <img class="abs" src="assets/today/chevron-dark.svg" alt="" style="left:312.5px;top:160.5px;width:14.1px;height:25px">
      <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div>
    </button>`;
  }

  /** Blue AI card / pop-up (frames 16, 17, 22): 358x64 at x16 y662. */
  function aiCard({ text, button, act, arg, spinner, popup, label, top = 662 }) {
    const shadow = popup ? '0 8px 24px rgba(0,0,0,0.14)' : '0 8px 30px rgba(0,0,0,0.08)';
    const inner = `
      <img src="assets/today/sparkle.svg" alt="" class="abs" style="left:15px;top:13px;width:12px;height:12px">
      <p class="abs" style="left:39px;top:${spinner ? 22 : 13}px;width:${spinner ? 305 : 186}px;font-size:14px;line-height:18px;color:#162d41;text-align:left">${esc(text)}</p>
      ${button ? `<span class="abs nowrap" style="left:243px;top:13px;width:100px;height:36px;border-radius:18px;background:#161616;color:#fff;font-weight:600;font-size:14px;display:flex;align-items:center;justify-content:center">${esc(button)}</span>` : ''}
      ${spinner ? '<span class="abs" style="left:321px;top:21px;width:20px;height:20px"><img src="assets/today/spinner.svg" alt="" class="today-spin" style="position:absolute;left:0;top:0.22px;width:20px;height:19.78px"></span>' : ''}`;
    const style = `left:16px;top:${top}px;width:358px;height:64px;border-radius:20px;overflow:hidden;background:#d4dce0;border:1px solid #aebfc6;box-shadow:${shadow}`;
    if (popup) return `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg || '')}" aria-label="${esc(label || text)}" style="${style}">${inner}</button>`;
    // Card with its own button: only the button is tappable
    return `<div class="abs" role="${spinner ? 'status' : 'group'}" style="${style}">${inner}
      ${button ? `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg || '')}" aria-label="${esc(button)}" style="left:243px;top:13px;width:100px;height:36px;border-radius:18px"></button>` : ''}</div>`;
  }

  /** Toast with Review + Undo (frame 18, node 310:454). */
  function moveToastHtml(t) {
    return `<div role="status" class="abs" style="left:16px;top:674px;width:358px;height:52px;background:#161616;border-radius:26px;box-shadow:0 6px 18px rgba(0,0,0,0.18);color:#fff;font-size:15px;line-height:20px;white-space:nowrap;overflow:hidden;z-index:40">
      <p class="abs" style="left:20px;top:16px;width:190px;height:20px;overflow:hidden;text-overflow:ellipsis">${esc(t.text)}</p>
      <button class="tap reset abs" data-act="today-move-review" style="left:210px;top:0;width:82px;height:52px;padding-left:16px;font-weight:600;font-size:15px;color:#fff;text-align:left">Review</button>
      <button class="tap reset abs" data-act="today-move-undo" style="left:283px;top:0;width:75px;height:52px;padding-left:16px;font-weight:600;font-size:15px;color:#fff;text-align:left">Undo</button>
    </div>`;
  }

  function header(iso, s, light, adjustDisabled) {
    const c1 = light ? 'rgba(255,255,255,0.8)' : '#55524c';
    const c2 = light ? '#fff' : '#161616';
    // "Today" is the pinned title at the top; the date takes its place as the big heading
    return `<p class="abs nowrap" style="left:24px;top:88px;font-weight:600;font-size:36px;color:${c2}">${F.wdNum(iso)}</p>
      <p class="abs nowrap" style="left:24px;top:133px;font-size:15px;color:${c1}">${esc(s.phase.name)} · Week ${s.phase.week} of ${s.phase.weeks}</p>
      <button class="tap reset abs" data-act="open-program" data-morph-color="#2a2622" aria-label="Your program" style="left:322px;top:87.5px;width:44px;height:44px;border-radius:22px;background:#fff;box-shadow:0 6px 18px rgba(0,0,0,0.14);display:grid;place-items:center">
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="9.5" stroke="#161616" stroke-width="1.6"/><circle cx="11" cy="6.9" r="1.2" fill="#161616"/><path d="M11 10v6" stroke="#161616" stroke-width="1.8" stroke-linecap="round"/></svg></button>`;
  }

  const STYLE = `<style>@keyframes todaySpin{to{transform:rotate(360deg)}}.today-spin{animation:todaySpin 0.9s linear infinite;transform-origin:50% 50%}</style>`;

  // ---------- states ----------
  function firstWeekScreen(iso, s) {
    const sp = s.sports[0];
    const sub = `${sp ? `${sp.name.replace(/ practice$/, '')} on ${sp.days.join(', ')} · ` : ''}${s.profile.days.length} lifting days`;
    return `<div class="screen">${STYLE}
      ${UI.statusBar()}
      ${header(iso, s, false, true)}${UI.topTitle('Today')}
      ${UI.buildLoader(330, sub)}
      ${UI.scrollFade()}${UI.tabBar('today')}${UI.homeIndicator()}
    </div>`;
  }

  const REST = [
    { bg: 'assets/today/rest-misty.jpg', line: 'assets/today/rest-line-1.png', lw: 196.68, lh: 22.87, lx: 23.14, ly: 420.05, light: false,
      layers: '<div class="abs" style="left:0;top:0;width:390px;height:844px;background:linear-gradient(180deg,rgba(247,247,247,0.85) 0%,rgba(247,247,247,0.3) 38%,rgba(247,247,247,0) 62%,rgba(242,242,242,0.35) 82%,rgba(242,242,242,0.8) 100%)"></div><img src="assets/today/rest-scrim.svg" alt="" class="abs" style="left:-316px;top:58px;width:810px;height:530px">',
      label: 'Rest is part of the work.' },
    { bg: 'assets/today/rest-dunes.png', line: 'assets/today/rest-line-2.png', lw: 240.79, lh: 18.07, lx: 24.07, ly: 420.17, light: true,
      layers: '<div class="abs" style="left:0;top:0;width:390px;height:844px;background:linear-gradient(180deg,rgba(0,0,0,0.35) 0%,rgba(0,0,0,0) 50%,rgba(0,0,0,0.45) 100%)"></div>',
      label: 'Slow down. You’ve earned it.' },
    { bg: 'assets/today/rest-misty.jpg', line: 'assets/today/rest-line-3.png', lw: 297.39, lh: 23.02, lx: 23.14, ly: 420.17, light: true,
      layers: '<div class="abs" style="left:0;top:0;width:390px;height:844px;mix-blend-mode:multiply;background:linear-gradient(180deg,rgba(31,43,82,0.75) 0%,rgba(51,69,115,0.45) 55%,rgba(15,20,41,0.7) 100%)"></div><div class="abs" style="left:0;top:0;width:390px;height:844px;background:linear-gradient(180deg,rgba(13,18,38,0.3) 0%,rgba(0,0,0,0) 60%,rgba(13,18,38,0.4) 100%)"></div>',
      label: 'Recover today. Come back stronger.' },
  ];

  function restScreen(iso, s) {
    const v = REST[(F.dayNum(iso) + 2) % 3]; // Dec 7 → misty, Dec 8 → dunes, Dec 9 → blue hour
    return `<div class="screen">
      <img src="${v.bg}" alt="" class="abs" style="left:0;top:0;width:390px;height:844px;object-fit:cover;pointer-events:none">
      ${v.layers}
      ${UI.statusBar(v.light)}
      ${header(iso, s, v.light, false)}${UI.topTitle('Today', v.light, false)}
      <img src="assets/today/rest-title.png" alt="Rest day" class="abs" style="left:0;top:162.08px;width:226.75px;height:291.16px">
      <img src="${v.line}" alt="${esc(v.label)}" class="abs" style="left:${v.lx}px;top:${v.ly}px;width:${v.lw}px;height:${v.lh}px">
      ${App.loadCard(484, 24)}
      ${UI.tabBar('today')}
      <div class="home-indicator" style="${v.light ? 'background:#fff' : ''}"></div>
    </div>`;
  }

  // ---------- helpers for actions ----------
  /** Next day after iso (within 6 days) with no workout and no sport. */
  function nextFreeDay(iso) {
    for (let i = 1; i <= 6; i++) {
      const d = App.addDays(iso, i);
      const day = App.day(d);
      if (!day.rest && !day.items.some((it) => it.kind === 'workout' && it.status !== 'skipped') && !day.items.some((it) => it.kind === 'sport')) return d;
    }
    for (let i = 1; i <= 6; i++) { // fall back to any day without a workout
      const d = App.addDays(iso, i);
      if (!App.day(d).items.some((it) => it.kind === 'workout' && it.status !== 'skipped')) return d;
    }
    return App.addDays(iso, 1);
  }

  function yesterdayMissed(s) {
    const y = App.addDays(App.todayIso, -1);
    const rec = s.days[y];
    if (!rec) return null;
    const w = rec.items.find((it) => it.kind === 'workout');
    if (!w || w.status === 'done' || w.status === 'skipped') return null;
    return { iso: y, w };
  }

  function showMoveToast(t) {
    moveToast = t;
    clearTimeout(moveToastTimer);
    moveToastTimer = setTimeout(() => { moveToast = null; if (App.current().name === 'today') App.render(); }, 6000);
  }

  // ---------- screen ----------
  App.screen('today', {
    render(params, s) {
      const iso = App.todayIso;
      if (s.firstWeek) return firstWeekScreen(iso, s);
      const day = App.day(iso);
      const hasWorkout = day.items.some((it) => it.kind === 'workout');
      if (day.rest || !day.items.length) return restScreen(iso, s);

      // readiness check + keep-in-mind squares sit above the day's workouts
      let y = 176; const cards = [App.todayCards(y)]; y += App.TODAY_CARDS_H + 14;
      day.items.forEach((it) => {
        if (it.kind === 'workout') { cards.push(workoutCard(it, y)); y += cardH(it) + 14; }
        else { cards.push(sportCard(it, y)); y += 224; }
      });

      // Bottom slot: toast (18) > rebalancing (17) > missed yesterday (22) > skip suggestion (16)
      let slot = '';
      const w = hasWorkout ? workoutOf(iso) : null;
      const missed = yesterdayMissed(s);
      let inline = ''; // AI cards sit in the list under the day's cards and scroll with them
      if (moveToast) slot = moveToastHtml(moveToast);
      else if (rebalancing && rebalancing.iso === iso) inline = aiCard({ text: 'Rebalancing your week…', spinner: true, top: y });
      else if (missed) {
        inline = aiCard({ text: `${F.wdNum(missed.iso)} · ${missed.w.title} isn’t logged`, button: 'Log it', act: 'today-log-yesterday', arg: missed.iso, popup: true, top: y,
          label: `${F.wdLong(missed.iso)}: ${missed.w.title} isn't logged. Log it` });
      } else if (!App._toast && w && w.status === 'planned' && !day.adjustment && day.items.some((it) => it.kind === 'sport')) {
        inline = aiCard({ text: `Busy today? Skip and your lifts move to ${F.wd(nextFreeDay(iso))}.`, button: 'Skip today', act: 'today-skip', top: y });
      }

      return `<div class="screen">${STYLE}
        ${UI.statusBar()}
        <div class="scroll" data-scroll="main" style="top:0;bottom:0">
          <div style="position:relative;height:${Math.max(844, y + (inline ? 64 + 14 : 0) + (slot ? 220 : 140))}px">
            ${header(iso, s, false, false)}
            ${cards.join('')}${inline}
          </div>
        </div>
        ${UI.topTitle('Today')}${UI.scrollFade()}${slot}${UI.tabBar('today')}${UI.homeIndicator()}
      </div>`;
    },
    onMount(root) {
      // chip toggle: the card grows/shrinks in place and the cards below follow
      if (liftsAnim) {
        const { from } = liftsAnim; liftsAnim = null;
        const card = root.querySelector('.today-wcard'); if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const to = card.offsetHeight; const d = to - from; const opt = { duration: 320, easing: 'cubic-bezier(.32,.72,0,1)' };
        card.animate([{ height: `${from}px` }, { height: `${to}px` }], opt);
        root.querySelectorAll('[data-act="open-sport"]').forEach((c) => c.animate([{ transform: `translateY(${-d}px)` }, { transform: 'none' }], opt));
        if (d > 0) card.querySelectorAll('.today-row').forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 60 + i * 30, easing: 'ease-out', fill: 'backwards' }));
      }
      // The plan is ready: each card pops out of the loader as a dark blob that swells into the card (staggered)
      if (popIn) {
        popIn = false;
        const box = root.querySelector('[data-scroll="main"] > div');
        if (box && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          const cy = 330 + 26, cx = 195; // where the loader's mark was
          [...box.children].filter((el) => el.offsetTop >= 170 && el.offsetHeight > 60).forEach((el, i) => {
            const w = el.offsetWidth, h = el.offsetHeight; const dx = cx - (el.offsetLeft + w / 2), dy = cy - (el.offsetTop + h / 2);
            const r = Math.min(w, h) / 2;
            el.animate([
              // a small dark drop at the loader…
              { transform: `translate(${dx}px,${dy}px) scale(.16)`, clipPath: `inset(${(h / 2 - r).toFixed(0)}px ${(w / 2 - r).toFixed(0)}px round ${r}px)`, filter: 'brightness(0)', opacity: 0, easing: 'ease-out' },
              { transform: `translate(${dx}px,${dy}px) scale(.22)`, clipPath: `inset(${(h / 2 - r).toFixed(0)}px ${(w / 2 - r).toFixed(0)}px round ${r}px)`, filter: 'brightness(0)', opacity: 1, offset: 0.15, easing: 'cubic-bezier(.3,0,.2,1)' },
              // …travels to its slot, swelling into the card's shape, and overshoots a touch
              { transform: 'translate(0,0) scale(1.04)', clipPath: 'inset(0 0 round 28px)', filter: 'brightness(.25)', opacity: 1, offset: 0.7, easing: 'ease-in-out' },
              { transform: 'none', clipPath: 'inset(0 0 round 28px)', filter: 'brightness(1)', opacity: 1 },
            ], { duration: 760, delay: i * 120, easing: 'linear', fill: 'backwards' });
          });
        }
      }
      // First week: the plan "builds" for a moment, then the real week appears.
      if (App.s.firstWeek && !buildTimer) {
        buildTimer = setTimeout(() => {
          buildTimer = null;
          if (!App.s.firstWeek) return;
          popIn = true;
          App.update((s) => { s.firstWeek = false; if (s.days[s.todayIso] && !s.days[s.todayIso].items.length) delete s.days[s.todayIso]; });
        }, 2600);
      }
    },
  });

  // ---------- actions ----------
  App.act('open-workout', (iso) => {
    // an ongoing workout reopens straight onto the lift you're on
    const w = App.workoutOf(iso);
    if (w && w.status === 'done') { App.go('workout-saved', { iso, review: true }); return; }
    App.go(w && w.status === 'in_progress' ? 'workout-log' : 'workout-overview', { iso });
  });
  App.act('today-lifts', () => {
    const w = workoutOf(App.todayIso); if (!w) return;
    liftsAnim = { from: cardH(w) }; liftsOpen = !liftsOpen; App.render();
  });
  App.act('open-sport', (id) => App.go('sport-log', { iso: App.todayIso, itemId: id }));
  App.act('open-adjust', () => App.go('adjust'));

  // 16 → 17 → 18: skip today and move the lifts to the next free day
  App.act('today-skip', () => {
    const iso = App.todayIso;
    const w = workoutOf(iso);
    if (!w || w.status !== 'planned' || rebalancing) return;
    const target = nextFreeDay(iso);
    App.update(() => { w.status = 'skipped'; });
    rebalancing = { iso, target };
    App.render();
    setTimeout(() => {
      rebalancing = null;
      let moved = null;
      App.update((s) => {
        const tDay = App.day(target);
        moved = App.clone(w);
        moved.id = `w-${target}`; moved.status = 'planned'; moved.movedFrom = iso;
        moved.startedAt = null; moved.finishedAt = null;
        moved.exercises.forEach((e) => { e.last = null; e.sets.forEach((x) => { x.done = false; x.rpe = null; }); });
        tDay.items.unshift(moved);
        tDay.rest = false;
        w.movedTo = target;
      });
      showMoveToast({ text: `Lifts moved to ${F.wd(target)}`, target });
      App.render();
    }, 1500);
  });

  App.act('today-move-undo', () => {
    const t = moveToast; if (!t) return;
    moveToast = null; clearTimeout(moveToastTimer);
    App.update((s) => {
      const iso = s.todayIso;
      const w = workoutOf(iso);
      const tDay = s.days[t.target];
      if (tDay) tDay.items = tDay.items.filter((it) => !(it.kind === 'workout' && it.movedFrom === iso));
      if (w) { w.status = 'planned'; delete w.movedTo; }
    });
  });

  App.act('today-move-review', () => {
    const t = moveToast; moveToast = null; clearTimeout(moveToastTimer);
    App.tab('calendar', { iso: t ? t.target : App.todayIso });
  });

  // 22: log yesterday → "Already did it" screen (workout module)
  App.act('today-log-yesterday', (iso) => App.go('already-did', { iso }));

  /** 23: mark a day's workout skipped, back to Today with an Undo toast.
   *  Usable from any screen: data-act="mark-workout-skipped" data-arg="<iso>" (e.g. "Workout skipped" on already-did). */
  App.act('mark-workout-skipped', (iso) => {
    iso = iso || App.addDays(App.todayIso, -1);
    const rec = App.s.days[iso]; if (!rec) return;
    const w = rec.items.find((it) => it.kind === 'workout'); if (!w) return;
    const prev = w.status;
    w.status = 'skipped';
    App.toast(`${F.wdNum(iso)} marked skipped`, { undo: () => App.update(() => { w.status = prev; }) });
    App.tab('today');
  });

  // Keep the bottom slot clear while any toast shows (the AI card sits right behind the toast).
  const baseToast = App.toast;
  App.toast = function (text, opts) {
    baseToast.call(App, text, opts);
    if (App.current() && App.current().name === 'today') App.render();
  };
})();
