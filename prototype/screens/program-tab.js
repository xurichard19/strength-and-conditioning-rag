/* Program tab.
 * Routes
 *   'program'        {}                    the current program's week (tab root sits on top of the list)
 *                    { view: 'list' }       all programs + New program
 *                    { id, week }           any program, any week
 *                    { draft: true }        review of a program being built (Save at the bottom)
 *   'program-prefs'  { draft }             preferences + competitions
 *   'np'             { edit?, at? }       New program, every question on one screen
 *   'np-building'    {}                    loader between "Build program" and the review
 * Overlay 'comp-sheet' adds a competition.
 * State: s.programs [{ id, name, start, end, weeks, goals, days?, adapt?, notes?, status: current|next|done|draft }],
 *        s.competitions [{ id, name, date, lift: rest|lighter|none }], s.npDraft (the New program answers). */
(function () {
  const { esc } = UI;
  const F = App.fmt;
  const INK = '#161616', INK2 = '#55524c', MUTED = '#73706b', FIELD = '#e6e4e0';
  const SHADOW = '0 12px 30px rgba(0,0,0,0.08)';
  const CA = 'assets/calendar/', WA = 'assets/workout/';
  const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAY_LONG = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  const GOALS = ['Strength', 'Hypertrophy', 'Endurance', 'Peaking'];
  const GOAL_MEANS = { Strength: 'Lift heavier for fewer reps.', Hypertrophy: 'Build muscle with more sets.', Endurance: 'Lighter weights, more reps, less rest.', Peaking: 'Hit your best lifts before a competition.' };
  const LIFT_CHOICES = [['rest', 'Rest up'], ['lighter', 'Lighter'], ['none', 'No change']];
  const EQUIPMENT = ['Full gym', 'Home setup', 'Dumbbells', 'No equipment'];

  const css = `
  .pg-card{position:absolute;left:16px;width:358px;border-radius:24px;background:#fff;box-shadow:${SHADOW};overflow:hidden}
  .pg-chip{position:absolute;height:36px;border-radius:18px;font-size:15px;font-weight:500;display:flex;align-items:center;justify-content:center}
  button.pg-chip{background:#fff;box-shadow:0 0 0 1.5px ${FIELD} inset;color:${INK}}
  button.pg-chip[aria-pressed="true"]{background:${INK};color:#fff;box-shadow:none}
  .pg-input{border:0;outline:0;background:transparent;font-size:17px;color:${INK};padding:0}
  .pg-input::placeholder{color:${MUTED}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // ---------- data ----------
  App.programs = function () {
    const s = App.s;
    if (!s.programs) {
      const ph = s.phase;
      s.programs = [
        { id: 'p0', name: 'Base block', start: '2026-10-05', end: '2026-11-01', weeks: 4, goals: ['Endurance'], status: 'done' },
        { id: 'p1', name: 'Hypertrophy block', start: '2026-11-02', end: '2026-11-29', weeks: 4, goals: ['Hypertrophy'], status: 'done' },
        { id: 'p2', name: ph.name, start: ph.start, end: ph.end, weeks: ph.weeks, goals: ['Strength'], status: 'current' },
      ];
    }
    if (!s.competitions) s.competitions = [{ id: 'c1', name: 'Cup quarterfinal', date: '2027-01-16', lift: 'rest' }];
    return s.programs;
  };
  // what each kind of block is for, in a line or two
  const ABOUT = {
    Strength: 'Heavy compound lifts at 3–6 reps to raise your top-end strength.',
    Hypertrophy: 'Moderate weights at 8–12 reps to build muscle.',
    Endurance: 'Lighter weights, more reps and shorter rest to build work capacity.',
    Peaking: 'Less volume and heavier singles so you arrive fresh and strong.',
  };
  const aboutOf = (p) => p.about || ((p.goals || []).length === 1 ? ABOUT[p.goals[0]] : (p.goals || []).map((g) => ABOUT[g].split(' to ')[0]).join('. ') + '.');
  const visible = () => App.programs().filter((p) => p.status !== 'draft');
  const current = () => App.programs().find((p) => p.status === 'current');
  const byId = (id) => App.programs().find((p) => p.id === id);
  const draftProg = () => App.programs().find((p) => p.status === 'draft');
  const weeksOf = (p) => p.weeks || Math.round((App.parse(p.end) - App.parse(p.start)) / (7 * 86400000)) + 1;
  const range = (a, b) => (F.monthShort(a) === F.monthShort(b) && a.slice(0, 4) === b.slice(0, 4) ? `${F.monDay(a)} – ${F.dayNum(b)}` : `${F.monDay(a)} – ${F.monDay(b)}`);
  const weekIndex = (p, mon) => Math.floor((App.parse(mon) - App.parse(App.mondayOf(p.start))) / (7 * 86400000)) + 1;
  const sortDays = (d) => DAY_ORDER.filter((x) => d.includes(x));
  const compsOn = (iso) => (App.s.competitions || []).filter((c) => c.date === iso);
  const liftWord = (k) => (LIFT_CHOICES.find((x) => x[0] === k) || LIFT_CHOICES[2])[1];

  // ---------- shared pieces ----------
  const P = (x, y, size, weight, color, text, extra = '') => `<p class="abs nowrap" style="left:${x}px;top:${y}px;font-size:${size}px;font-weight:${weight};color:${color};${extra}">${text}</p>`;
  function backBtn(label, act = 'back') {
    return `<img class="abs" src="${WA}back.svg" alt="" style="left:22.9px;top:58.9px">${P(40, 57, 16, 500, INK, esc(label))}
      <button class="tap reset abs" data-act="${act}" aria-label="Back to ${esc(label)}" style="left:5.5px;top:45px;width:${Math.max(88, 44 + label.length * 9)}px;height:44px"></button>`;
  }
  const ICONS = {
    cal: '<svg width="22" height="22" viewBox="0 0 20 20" fill="none" aria-hidden="true"><rect x="2.5" y="3.8" width="15" height="13.7" rx="2.6" stroke="#161616" stroke-width="1.7"/><path d="M2.5 8.2h15M6.6 2v3.4M13.4 2v3.4" stroke="#161616" stroke-width="1.7" stroke-linecap="round"/></svg>',
    prefs: '<svg width="22" height="20" viewBox="0 0 20 18" fill="none" aria-hidden="true"><path d="M1.5 4h17M1.5 14h17" stroke="#161616" stroke-width="1.7" stroke-linecap="round"/><circle cx="6.5" cy="4" r="2.6" fill="#fff" stroke="#161616" stroke-width="1.7"/><circle cx="13.5" cy="14" r="2.6" fill="#fff" stroke="#161616" stroke-width="1.7"/></svg>',
  };
  const iconBtn = (x, act, icon, label) => `<button class="tap reset abs" data-act="${act}" data-morph-color="#ffffff" aria-label="${label}" style="left:${x}px;top:45px;width:44px;height:44px;border-radius:22px;background:#fff;box-shadow:0 6px 18px rgba(0,0,0,0.14);display:grid;place-items:center">${ICONS[icon]}</button>`;
  const primary = (act, label, top, opts = {}) => `<button class="tap reset abs" data-act="${act}"${opts.id ? ` id="${opts.id}"` : ''}${opts.disabled ? ' disabled' : ''} style="left:84px;top:${top}px;width:222px;height:56px;border-radius:28px;z-index:25;background:${INK};color:#fff;font-weight:500;font-size:17px;text-align:center">${esc(label)}</button>`;

  // =====================================================================
  // Program: a week of one program, day by day
  // =====================================================================
  function weekPage(p, s) {
    const prog = p.draft ? draftProg() : p.id ? byId(p.id) : current();
    if (!prog) return `<div class="screen">${UI.statusBar()}${backBtn('Programs')}${UI.tabBar('program')}${UI.homeIndicator()}</div>`;
    const today = App.todayIso;
    const first = App.mondayOf(prog.start), last = App.mondayOf(prog.end);
    const draft = !!p.draft;
    let html = '';
    // dates (bold), then what the block is for, both left-aligned
    // phase name as the heading (icons on its line), then its dates
    html += P(24, 104, 28, 600, INK, esc(prog.name), `max-width:${draft ? 342 : 226}px;overflow:hidden;text-overflow:ellipsis`);
    if (!draft) html += iconBtn(266, 'pg-cal', 'cal', 'Calendar').replace('top:45px', 'top:99px') + iconBtn(322, 'pg-prefs', 'prefs', 'Preferences').replace('top:45px', 'top:99px');
    html += P(24, 146, 15, 500, INK2, range(prog.start, prog.end));
    const about = aboutOf(prog);
    html += `<p class="abs" style="left:24px;top:172px;width:342px;font-size:15px;line-height:20px;color:${INK2}">${esc(about)}</p>`;
    let y = 172 + Math.max(1, Math.ceil(about.length / 46)) * 20 + 20;
    if (draft) {
      // the review: every answer from New program, each row opens its question again (like onboarding's summary)
      const d = nd() || {};
      const rows = [
        ['How', d.how === 'self' ? 'Manually create program' : 'Help me build it', 1],
        ['Dates', `${range(prog.start, prog.end)} · ${weeksOf(prog)} weeks`, 2],
        ['Goals', (prog.goals || []).join(', '), 3],
        ['Sport', prog.adapt ? 'Plan around it' : 'Don’t change lifting', 4],
        ...(prog.adapt ? [['Sport intensity', (INTENSITY.find((x) => x[0] === prog.intensity) || [, '—'])[1], 7]] : []),
        ['Lifting days', sortDays(prog.days || []).join(' '), 5],
        ['Notes', (prog.notes || '').trim() || '—', 6],
      ];
      const body = rows.map(([label, value, step], i) => `${i ? `<div class="abs" style="left:20px;top:${i * 50}px;width:302px;height:1px;background:${FIELD}"></div>` : ''}
        <button class="tap reset abs" data-act="np-edit" data-arg="${step}" aria-label="Edit ${esc(label)}" style="left:0;top:${i * 50}px;width:342px;height:50px">
          <span class="abs nowrap" style="left:20px;top:8px;font-weight:500;font-size:12px;color:${INK2}">${esc(label)}</span>
          <span class="abs nowrap" style="left:20px;top:24px;width:302px;overflow:hidden;text-overflow:ellipsis;font-size:15px;color:${INK}">${esc(value)}</span>
          </button>`).join('');
      html += `<div class="abs" style="left:24px;top:${y}px;width:342px;height:${rows.length * 50}px;border-radius:24px;background:#fff;box-shadow:${SHADOW};overflow:hidden">${body}</div>`;
      y += rows.length * 50 + 24;
      const head = backBtn('Back');
      return `<div class="screen">${UI.statusBar()}
        <div class="scroll" data-scroll="pg-draft" style="top:0;bottom:0"><div style="position:relative;min-height:844px;height:${y + 170}px">${html}</div></div>
        ${UI.topTitle('Program').replace('class="top-fade"', 'class="top-fade" style="height:104px;background:linear-gradient(to bottom,var(--bg-top) 0%,var(--bg-top) 86%,rgba(255,255,255,0) 100%)"').replace('class="top-title"', 'class="top-title" style="top:57px;left:100px;width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"')}<div class="abs" style="left:0;top:0;width:390px;height:0;z-index:46">${head}</div>
        ${UI.scrollFade()}${primary('np-save', 'Save program', 754)}${UI.homeIndicator()}</div>`;
    }
    // the program by workout (V2-1): one card per session, its lifts with sets · reps,
    // and a row per week only where the sets or reps change from week to week
    const byTitle = new Map(); const sports = new Map(); let next = null;
    for (let iso = prog.start; iso <= prog.end; iso = App.addDays(iso, 1)) {
      const wk = weekIndex(prog, App.mondayOf(iso));
      App.day(iso).items.forEach((it) => {
        if (it.kind !== 'workout') { if (!sports.has(it.name)) sports.set(it.name, { sp: it, days: new Set() }); sports.get(it.name).days.add(F.wd(iso)); return; }
        const gk = `${it.title}|${F.wd(iso)}`; // same name on two days can be two different sessions
        if (!byTitle.has(gk)) byTitle.set(gk, { key: gk, title: it.title, days: new Set(), weeks: new Map(), lifts: [], open: null, first: iso });
        const g = byTitle.get(gk); g.days.add(F.wd(iso));
        if (!g.open && iso >= today && it.status !== 'done') g.open = iso;
        if (!next && iso >= today && it.status !== 'done') next = gk;
        it.exercises.forEach((e) => {
          if (!g.lifts.includes(e.name)) g.lifts.push(e.name);
          const key = `${e.name}|${wk}`; if (!g.weeks.has(key)) g.weeks.set(key, { sets: e.sets.length || e.target.sets, reps: e.target.reps, min: e.minutesOnly });
        });
      });
    }
    const N = weeksOf(prog);
    // a workout: the dark card, its lifts with sets · reps (a row per week only where they change)
    const card = (g) => {
      const lifts = g.lifts.map((name, i) => {
        const per = []; for (let k = 1; k <= N; k++) { const v = g.weeks.get(`${name}|${k}`); if (v) per.push([k, v]); }
        const str = (v) => (v.min ? `${v.min} min` : `${v.sets} sets · ${App.timed(name) ? App.repsOf(name, v.reps) : `${v.reps} reps`}`);
        const same = per.every(([, v]) => str(v) === str(per[0][1]));
        const detail = same ? `<p style="margin:2px 0 0;font-size:14px;color:rgba(255,255,255,0.72)">${str(per[0][1])}</p>`
          : per.map(([k, v]) => `<p style="margin:2px 0 0;font-size:14px;color:rgba(255,255,255,0.72)"><span style="color:#fff;font-weight:500;display:inline-block;width:62px">Week ${k}</span>${str(v)}</p>`).join('');
        return `<div style="padding:8px 0"><p style="margin:0;font-size:16px;font-weight:500;color:#fff">${esc(name)}</p>${detail}</div>`;
      }).join('');
      const isNext = g.key === next;
      return `<div role="group" aria-label="${esc(g.title)}${isNext ? ', next' : ''}"
        style="display:block;position:relative;width:358px;margin:0 16px 10px;padding:16px 19px 6px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:${SHADOW};text-align:left">
        <img src="${CA}card-strength.png" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
        <div style="position:absolute;inset:0;background:rgba(0,0,0,0.35)"></div>
        <div style="position:relative">
          <div style="display:flex;align-items:center;gap:10px;padding:0 64px 6px 0;min-height:30px">
            <p style="margin:0;font-size:18px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(g.title)}</p>
            ${isNext ? `<span style="flex:none;height:24px;padding:0 10px;border-radius:12px;box-shadow:inset 0 0 0 1.5px #fff;font-size:13px;font-weight:500;color:#fff;display:flex;align-items:center">Next</span>` : ''}
          </div>${lifts}
        </div>
        <button class="tap reset" data-act="pg-workout" data-arg="${g.open || ''}" aria-label="Edit ${esc(g.title)}"${g.open ? '' : ' disabled'}
          style="position:absolute;inset:0;width:100%;height:100%;border-radius:24px"></button></div>`;
    };
    // a sport session: the same light card the calendar uses
    const sportCard = (sp) => `<div role="group" aria-label="${esc(sp.name)} at ${esc(sp.time)}" style="position:relative;width:358px;height:64px;margin:0 16px 10px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:${SHADOW}">
        <img src="${CA}card-soccer.png" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
        <p class="abs nowrap" style="left:19px;top:20px;font-weight:600;font-size:18px;color:${INK}">${esc(sp.name)}</p>
        <p class="abs nowrap" style="right:19px;top:22px;font-size:14px;color:rgba(22,22,22,0.8)">${esc(sp.time)} · ${sp.minutes} min</p></div>`;
    // the week, Monday to Sunday: day name outside, then its cards, or Rest
    const groups = [...byTitle.values()];
    let list = '';
    DAY_ORDER.forEach((d) => {
      const ws = groups.filter((g) => g.days.has(d));
      const sps = [...sports.values()].filter((x) => x.days.has(d));
      const rest = !ws.length && !sps.length;
      list += `<div style="display:flex;justify-content:space-between;padding:${list ? 14 : 0}px 24px 8px"><span style="font-size:15px;font-weight:600;color:${rest ? INK2 : INK}">${DAY_LONG[d]}</span>${rest ? `<span style="font-size:15px;color:${MUTED}">Rest</span>` : ''}</div>`;
      list += ws.map(card).join('') + sps.map((x) => sportCard(x.sp)).join('');
    });
    (App.s.competitions || []).filter((c) => c.date >= prog.start && c.date <= prog.end).forEach((c) => {
      list += `<div role="group" aria-label="${esc(c.name)}, ${liftWord(c.lift)}" style="width:358px;margin:0 16px 12px;padding:15px 18px;border-radius:20px;background:#fff;box-shadow:inset 0 0 0 1.5px ${INK};display:flex;align-items:center;gap:10px">
        <span style="width:10px;height:10px;border-radius:5px;background:${INK}"></span>
        <span style="flex:1;font-size:16px;font-weight:600;color:${INK}">${esc(c.name)}</span>
        <span style="font-size:14px;color:${INK2}">${F.monDay(c.date)} · ${liftWord(c.lift)}</span></div>`;
    });
    const head = draft ? backBtn('Back') : `<img class="abs" src="${WA}back.svg" alt="" style="left:22.9px;top:58.9px"><button class="tap reset abs" data-act="back" aria-label="Back to Training blocks" style="left:5.5px;top:45px;width:44px;height:44px"></button>`;
    const bottom = draft ? `${UI.scrollFade()}${primary('np-save', 'Save program', 754)}${UI.homeIndicator()}` : `${UI.scrollFade()}${UI.tabBar('program')}${UI.homeIndicator()}`;
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="pg-${prog.id}" style="top:0;bottom:0"><div style="position:relative;min-height:844px;padding:${y}px 0 ${draft ? 170 : 150}px">${html}${list}</div></div>
      ${UI.topTitle(draft ? prog.name : 'Program').replace('class="top-fade"', 'class="top-fade" style="height:104px;background:linear-gradient(to bottom,var(--bg-top) 0%,var(--bg-top) 86%,rgba(255,255,255,0) 100%)"').replace('class="top-title"', 'class="top-title" style="top:57px;left:100px;width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"')}<div class="abs" style="left:0;top:0;width:390px;height:0;z-index:46">${head}</div>
      ${bottom}</div>`;
  }

  // =====================================================================
  // Programs: every program, newest on top, then New program
  // =====================================================================
  function listPage(p, s) {
    const all = visible();
    const cur = all.find((x) => x.status === 'current');
    const next = all.filter((x) => x.status === 'next').sort((a, b) => (a.start < b.start ? -1 : 1));
    const done = all.filter((x) => x.status === 'done').sort((a, b) => (a.start > b.start ? -1 : 1));
    let y = 196; let html = '';
    // heading + what a block is, with + on the right for a new one
    html += P(24, 100, 30, 600, INK, 'Training blocks');
    html += `<button class="tap reset abs" data-act="pg-new" data-morph-color="#ffffff" aria-label="New training block" style="left:322px;top:96px;width:44px;height:44px;border-radius:22px;background:#fff;box-shadow:0 6px 18px rgba(0,0,0,0.14);display:grid;place-items:center">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3.5v13M3.5 10h13" stroke="${INK}" stroke-width="1.9" stroke-linecap="round"/></svg></button>`;
    html += `<p class="abs" style="left:24px;top:144px;width:330px;font-size:15px;line-height:20px;color:${INK2}">A few weeks of training built around one goal, one block after another.</p>`;
    if (cur) {
      const today = App.todayIso; const N = weeksOf(cur);
      const wk = Math.min(N, Math.max(1, weekIndex(cur, App.mondayOf(today))));
      const segW = (322 - 4.5 * (N - 1)) / N;
      const segs = Array.from({ length: N }, (_, i) => `<div class="abs" style="left:${18 + i * (segW + 4.5)}px;top:104px;width:${segW}px;height:5px;border-radius:3px;background:${i < wk ? '#fff' : 'rgba(255,255,255,0.3)'}"></div>`).join('');
      html += `<button class="tap reset abs" data-act="pg-open" data-arg="${cur.id}" aria-label="${esc(cur.name)}, current, week ${wk} of ${N}" style="left:16px;top:${y}px;width:358px;height:136px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.95);box-shadow:${SHADOW};background-image:linear-gradient(150deg,#333 14%,#080808 86%);color:#fff;text-align:left">
        <span class="abs nowrap" style="left:18px;top:18px;display:flex;align-items:center;gap:7px;font-size:13px;color:rgba(255,255,255,0.75)"><span style="width:8px;height:8px;border-radius:4px;background:#86b893"></span>Current</span>
        <span class="abs nowrap" style="left:18px;top:42px;font-weight:600;font-size:22px">${esc(cur.name)}</span>
        <span class="abs nowrap" style="left:18px;top:74px;font-size:14px;color:rgba(255,255,255,0.72)">${range(cur.start, cur.end)} · Week ${wk} of ${N}</span>
        ${segs}
        <div class="abs" style="inset:0;pointer-events:none;border-radius:inherit;box-shadow:inset 0 1.5px 0 rgba(255,255,255,0.95)"></div></button>`;
      y += 136 + 28;
    }
    // every block is its own card
    const row = (prog, i, n, top, word, dot) => `<button class="tap reset abs" data-act="pg-open" data-arg="${prog.id}" aria-label="${esc(prog.name)}, ${word}" style="left:16px;top:${top}px;width:358px;height:72px;border-radius:24px;background:#fff;box-shadow:${SHADOW};text-align:left">
        <span class="abs nowrap" style="left:18px;top:15px;font-weight:500;font-size:17px;color:${INK}">${esc(prog.name)}</span>
        <span class="abs nowrap" style="left:18px;top:40px;font-size:13px;color:${INK2}">${range(prog.start, prog.end)} · ${weeksOf(prog)} weeks</span>
        <span class="abs nowrap" style="right:38px;top:26px;display:flex;align-items:center;gap:6px;font-size:13px;color:${INK2}"><span style="width:8px;height:8px;border-radius:4px;${dot}"></span>${word}</span>
        <img class="abs" src="${WA}chevron-right.svg" alt="" style="left:330px;top:28px;height:15px"></button>`;
    const section = (label, list, word, dot) => {
      if (!list.length) return;
      html += P(24, y, 13, 500, MUTED, label); y += 26;
      html += list.map((x, i) => row(x, i, list.length, y + i * 84, word, dot)).join('');
      y += list.length * 84 + 16;
    };
    section('Up next', next, 'Up next', `box-shadow:inset 0 0 0 1.5px ${INK}`);
    section('Past', done, 'Done', 'background:#a9a6a0');
    return `<div class="screen">${UI.statusBar()}
      <div class="scroll" data-scroll="pg-list" style="top:0;bottom:0"><div style="position:relative;height:${Math.max(844, y + 150)}px">${html}</div></div>
      ${UI.topTitle('Program')}${UI.scrollFade()}${UI.tabBar('program')}${UI.homeIndicator()}</div>`;
  }

  App.screen('program', {
    render(p, s) { App.programs(); return p.view === 'list' ? listPage(p, s) : weekPage(p, s); },
  });
  App.act('pg-open', (id) => {
    // the current program is already the page above the list: Back there rather than stacking another copy
    const prev = App.routes[App.routes.length - 2];
    if (App.routes.length === 1) App.go('program', { id });
    else if (prev && prev.name === 'program' && !prev.params.view && !prev.params.id && byId(id) === current()) App.back();
    else App.go('program', { id });
  });
  App.act('pg-week', (d) => {
    const p = App.current().params; const prog = p.draft ? draftProg() : p.id ? byId(p.id) : current();
    const inProg = App.todayIso >= prog.start && App.todayIso <= prog.end;
    const mon = p.week || (inProg ? App.mondayOf(App.todayIso) : App.mondayOf(prog.start));
    App.step({ week: App.addDays(mon, 7 * +d) }, +d);
  });
  App.act('pg-workout', (iso) => { if (!iso) return; const w = App.workoutOf(iso); App.go(w && w.status === 'done' ? 'workout-saved' : 'workout-overview', w && w.status === 'done' ? { iso, review: true } : { iso }); });
  App.act('pg-cal', () => App.go('calendar', { view: 'month' }));
  App.act('pg-prefs', () => App.go('program-prefs', {}));
  App.act('pg-new', () => {
    const s = App.s; const progs = visible();
    const lastEnd = progs.reduce((m, x) => (x.end > m ? x.end : m), App.todayIso);
    const sp = s.sports[0];
    s.npDraft = { how: null, start: App.addDays(lastEnd, 1), weeks: 4, goals: [], adapt: sp ? true : null, days: sortDays(s.profile.days || []), notes: '', month: App.addDays(lastEnd, 1).slice(0, 8) + '01' };
    App.save(); App.goUp('np', {});
  });

  // =====================================================================
  // Preferences + competitions
  // =====================================================================
  // Preferences: a hub with two cards, Lifting and Sports, each opening its own page
  const injuriesOf = (s) => { if (!s.injuries) s.injuries = (s.notes || []).filter((t) => /knee|ankle|back|shoulder|hip|wrist|hamstring|injur/i.test(t)); return s.injuries; };
  const plus = `<span style="position:relative;width:12px;height:12px;flex:none"><span class="abs" style="left:0;top:5px;width:12px;height:2px;border-radius:1px;background:${INK}"></span><span class="abs" style="left:5px;top:0;width:2px;height:12px;border-radius:1px;background:${INK}"></span></span>`;
  const addRow = (act, label, top) => `<button class="tap reset abs" data-act="${act}" style="left:0;top:${top}px;width:358px;height:56px;display:flex;align-items:center;gap:10px;padding-left:18px;font-weight:500;font-size:17px;color:${INK}">${plus}${label}</button>`;
  const divider = (top) => `<div class="abs" style="left:18px;top:${top}px;width:322px;height:1px;background:${FIELD}"></div>`;
  const pageShell = (title, back, html, y, bottom = '') => `<div class="screen">${UI.statusBar()}<div class="top-fade short"></div>
      <div class="scroll" data-scroll="pg-prefs-${title}" style="top:0;bottom:0"><div style="position:relative;height:${Math.max(844, y + 140)}px">
        ${backBtn(back)}${P(24, 100, 30, 600, INK, title)}${html}</div></div>
      ${UI.scrollFade()}${bottom}${UI.homeIndicator()}</div>`;

  // Preferences: one page. Lifting and Sports are section titles; every row opens its own edit page (like Units in You)
  const prefRow = (act, arg, label, value, top, last) => `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg)}" aria-label="${esc(label)}${value ? `: ${esc(value)}` : ''}" style="left:0;top:${top}px;width:358px;height:56px;text-align:left">
      <span class="abs nowrap" style="left:18px;top:17px;font-size:16px;color:${INK}">${esc(label)}</span>
      ${value != null ? `<span class="abs nowrap" style="right:40px;top:17px;max-width:${250 - label.length * 8}px;overflow:hidden;text-overflow:ellipsis;font-size:16px;color:${INK2}">${esc(value)}</span>` : ''}
      <img class="abs" src="${WA}chevron-right.svg" alt="" style="left:330px;top:21px;height:15px">
      ${last ? '' : divider(55)}</button>`;
  function prefsHub(s) {
    const p = s.profile;
    let y = 156; let html = '';
    const label = (t) => { html += P(24, y, 15, 600, INK, t); y += 30; };
    const card = (rows, extra = '') => { const h = rows.length * 56 + (extra ? 56 : 0); html += `<div class="pg-card" style="top:${y}px;height:${h}px">${rows.map((r, i) => r(i * 56, i === rows.length - 1 && !extra)).join('')}${extra ? extra(rows.length * 56) : ''}</div>`; y += h + 28; };
    // lifting
    label('Lifting');
    const inj = injuriesOf(s);
    card([
      (t, l) => prefRow('pp-edit', 'goal', 'Goal', (p.goals && p.goals[0]) || 'Get stronger', t, l),
      (t, l) => prefRow('pp-edit', 'days', 'Days', sortDays(p.days).join(' '), t, l),
      (t, l) => prefRow('pp-edit', 'minutes', 'Session length', `${p.minutes} min`, t, l),
      (t, l) => prefRow('pp-edit', 'equipment', 'Equipment', p.equipment, t, l),
      (t, l) => prefRow('pp-edit', 'experience', 'Gym experience', p.experience, t, l),
      (t, l) => prefRow('pp-injuries', '', 'Injuries', inj.length ? `${inj.length}` : 'None', t, l),
    ]);
    // sports
    label('Sports');
    const PRI = { Sport: 'Sport first', Balanced: 'Balanced', Lifting: 'Lifting first' };
    card([(t) => prefRow('pp-edit', 'priority', 'Priority', PRI[p.priority || 'Sport'], t, false),
      ...s.sports.map((sp) => (t) => prefRow('pg-sport', sp.id, sp.name, `${sortDays(sp.days).join(' ')} · ${sp.time}`, t, false))], (t) => addRow('pg-sport', 'Add sport', t));
    // events
    label('Upcoming events');
    const comps = (s.competitions || []).filter((c) => c.date >= App.todayIso).sort((a, b) => (a.date < b.date ? -1 : 1));
    const sportOf = (c) => (s.sports.find((x) => x.id === c.sport) || s.sports[0] || {}).sport;
    card(comps.map((c) => (t) => prefRow('pg-comp-edit', c.id, c.name, [F.monDay(c.date), sportOf(c)].filter(Boolean).join(' · '), t, false)), (t) => addRow('pg-comp-add', 'Add event', t));
    return pageShell('Preferences', 'Program', html, y);
  }

  function prefsInjuries(s) {
    const inj = injuriesOf(s);
    const y0 = 156; const ih = inj.length * 60 + 56;
    const html = `<div class="pg-card" style="top:${y0}px;height:${ih}px">${inj.map((t, i) => `${i ? divider(i * 60 - 1) : ''}
        <p class="abs" style="left:18px;top:${i * 60 + 19}px;width:270px;font-size:16px;color:${INK};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t)}</p>
        <button class="tap reset abs" data-act="pp-inj-del" data-arg="${i}" aria-label="Remove ${esc(t)}" style="left:302px;top:${i * 60 + 8}px;width:44px;height:44px;font-size:22px;color:${MUTED}">×</button>`).join('')}
        ${inj.length ? divider(inj.length * 60 - 1) : ''}${addRow('pp-inj-add', 'Add injury', inj.length * 60)}</div>`;
    return pageShell('Injuries', 'Preferences', html, y0 + ih + 40);
  }

  App.screen('program-prefs', {
    render(p, s) { App.programs(); return p.tab === 'injuries' ? prefsInjuries(s) : prefsHub(s); },
  });
  App.act('pp-edit', (field) => App.go('you-edit', { field, from: 'Preferences' }));
  App.act('pp-injuries', () => App.go('program-prefs', { tab: 'injuries' }));
  App.act('pp-inj-del', (i) => {
    const list = injuriesOf(App.s); const t = list[+i]; if (t == null) return;
    App.update((s) => { injuriesOf(s).splice(+i, 1); });
    App.toast('Injury removed', { undo: () => App.update((s) => { injuriesOf(s).splice(+i, 0, t); }) });
  });
  App.act('pp-inj-add', () => App.open('injury-sheet', { text: '' }));
  App.overlay('injury-sheet', {
    render(p) {
      const h = 250;
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="close"></div>
        <div class="wk-sheet" style="top:${844 - h}px;height:${h}px" role="dialog" aria-label="Add injury">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:${FIELD}"></div>
          ${P(24, 36, 22, 600, INK, 'Add injury')}
          <button class="tap reset abs" data-act="close" style="left:300px;top:28px;width:76px;height:40px;font-size:15px;font-weight:500;color:${MUTED};text-align:right;padding-right:6px">Cancel</button>
          <div class="abs" style="left:24px;top:86px;width:342px;height:52px;border-radius:14px;background:${FIELD}"></div>
          <input class="abs pg-input" id="inj-text" data-input="inj-text" placeholder="e.g. Left knee, sore on deep squats" aria-label="Injury" value="${esc(p.text || '')}" style="left:40px;top:86px;width:310px;height:52px">
          <button class="tap reset abs" id="inj-save" data-act="inj-save"${(p.text || '').trim() ? '' : ' disabled'} style="left:84px;top:162px;width:222px;height:56px;border-radius:28px;background:${INK};color:#fff;font-weight:500;font-size:17px;text-align:center">Add</button>
        </div>`;
    },
  });
  App.input('inj-text', (v) => { App.overlays[App.overlays.length - 1].params.text = v; const b = document.getElementById('inj-save'); if (b) b.toggleAttribute('disabled', !v.trim()); });
  App.act('inj-save', () => {
    const t = (App.overlays[App.overlays.length - 1].params.text || '').trim(); if (!t) return;
    App.closeAll(() => { App.update((s) => { injuriesOf(s).push(t); }); App.toast('Injury added'); });
  });
  App.act('pg-sport', (id) => App.go('you-sport-edit', id ? { id } : {}));

  // ---------- Add / edit competition sheet ----------
  App.overlay('comp-sheet', {
    render(p) {
      const c = p.c; const month = p.month || (c.date || App.todayIso).slice(0, 8) + '01';
      const first = App.mondayOf(month);
      const nm = App.addDays(month, 32).slice(0, 8) + '01';
      let cells = ''; let r = 0;
      for (let m = first; m < nm; m = App.addDays(m, 7), r++) {
        for (let k = 0; k < 7; k++) {
          const iso = App.addDays(m, k); const inM = iso.slice(0, 7) === month.slice(0, 7); const past = iso < App.todayIso; const on = iso === c.date;
          if (!inM) continue;
          const cx = 24 + 24 + k * 49; const top = 236 + r * 42;
          cells += `<button class="tap reset abs" data-act="cs-date" data-arg="${iso}"${past ? ' disabled' : ''} aria-pressed="${on}" aria-label="${F.wdLong(iso)}, ${F.month(iso)} ${F.dayNum(iso)}" style="left:${cx - 19}px;top:${top}px;width:38px;height:38px;border-radius:19px;${on ? `background:${INK};color:#fff;font-weight:600` : `color:${INK}`};font-size:16px;text-align:center">${F.dayNum(iso)}</button>`;
        }
      }
      const gridEnd = 236 + r * 42;
      const heads = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, k) => `<p class="abs" style="left:${24 + 24 + k * 49 - 15}px;top:210px;width:30px;text-align:center;font-weight:500;font-size:12px;color:${INK2}">${l}</p>`).join('');
      const ly = gridEnd + 14;
      const choices = LIFT_CHOICES.map(([k, l], i) => `<button class="tap reset pg-chip" data-act="cs-lift" data-arg="${k}" aria-pressed="${c.lift === k}" style="left:${24 + i * 118}px;top:${ly + 28}px;width:106px;height:44px;border-radius:22px">${l}</button>`).join('');
      const sps = App.s.sports; const many = sps.length > 1;
      const sy = ly + 28 + 44 + 20;
      const sportChips = many ? P(24, sy, 13, 500, MUTED, 'Sport') + sps.map((x, i) => `<button class="tap reset pg-chip" data-act="cs-sport" data-arg="${esc(x.id)}" aria-pressed="${(c.sport || sps[0].id) === x.id}" style="left:${24 + i * 118}px;top:${sy + 28}px;width:110px;height:44px;border-radius:22px">${esc(x.sport || x.name)}</button>`).join('') : '';
      const extra = many ? 92 : 0;
      const ok = (c.name || '').trim() && c.date;
      const h = ly + 28 + 44 + 24 + 56 + 40 + extra;
      return `<div class="wk-dim" style="background:rgba(0,0,0,.35)" data-act="close"></div>
        <div class="wk-sheet" style="top:${844 - h}px;height:${h}px" role="dialog" aria-label="${p.editId ? 'Edit event' : 'Add event'}">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:${FIELD}"></div>
          ${P(24, 36, 22, 600, INK, p.editId ? 'Edit event' : 'Add event')}
          <button class="tap reset abs" data-act="close" style="left:300px;top:28px;width:76px;height:40px;font-size:15px;font-weight:500;color:${MUTED};text-align:right;padding-right:6px">Cancel</button>
          <div class="abs" style="left:24px;top:86px;width:342px;height:52px;border-radius:14px;background:${FIELD}"></div>
          <input class="abs pg-input" id="cs-name" data-input="cs-name" placeholder="Name" aria-label="Event name" value="${esc(c.name || '')}" style="left:40px;top:86px;width:310px;height:52px">
          ${P(24, 164, 17, 600, INK, F.month(month) + (month.slice(0, 4) !== App.todayIso.slice(0, 4) ? ' ' + month.slice(0, 4) : ''))}
          <button class="tap reset abs" data-act="cs-month" data-arg="-1" aria-label="Previous month"${month <= App.todayIso.slice(0, 8) + '01' ? ' disabled' : ''} style="left:296px;top:158px;width:32px;height:32px"><img src="${CA}prev.svg" width="32" height="32" alt=""></button>
          <button class="tap reset abs" data-act="cs-month" data-arg="1" aria-label="Next month" style="left:334px;top:158px;width:32px;height:32px"><img src="${CA}next.svg" width="32" height="32" alt=""></button>
          ${heads}${cells}
          ${P(24, ly, 13, 500, MUTED, 'Change lifting for it?')}${choices}
          ${sportChips}
          ${p.editId ? `<button class="tap reset abs" data-act="cs-del" style="left:12px;top:${ly + 96 + extra}px;width:100px;height:56px;font-weight:500;font-size:17px;color:#db332e">Remove</button>` : ''}
          <button class="tap reset abs" id="cs-save" data-act="cs-save"${ok ? '' : ' disabled'} style="left:${p.editId ? 144 : 84}px;top:${ly + 96 + extra}px;width:222px;height:56px;border-radius:28px;background:${INK};color:#fff;font-weight:500;font-size:17px;text-align:center">${p.editId ? 'Save' : 'Add'}</button>
        </div>`;
    },
  });
  const sheet = () => App.overlays[App.overlays.length - 1].params;
  App.act('pg-comp-add', () => App.open('comp-sheet', { c: { name: '', date: null, lift: 'rest', sport: (App.s.sports[0] || {}).id } }));
  App.act('pg-comp-edit', (id) => { const c = (App.s.competitions || []).find((x) => x.id === id); if (c) App.open('comp-sheet', { c: { ...c }, editId: id }); });
  App.input('cs-name', (v) => { sheet().c.name = v; const b = document.getElementById('cs-save'); if (b) b.toggleAttribute('disabled', !(v.trim() && sheet().c.date)); });
  App.act('cs-date', (iso) => { sheet().c.date = iso; App.render(); });
  App.act('cs-lift', (k) => { sheet().c.lift = k; App.render(); });
  App.act('cs-sport', (id) => { sheet().c.sport = id; App.render(); });
  App.act('cs-month', (d) => { const p = sheet(); const m = p.month || (p.c.date || App.todayIso).slice(0, 8) + '01'; const dt = App.parse(m); dt.setUTCMonth(dt.getUTCMonth() + +d); p.month = App.toIso(dt); App.render(); });
  App.act('cs-save', () => {
    const p = sheet(); const c = { ...p.c, name: p.c.name.trim() }; if (!c.name || !c.date) return;
    App.closeAll(() => {
      App.update((s) => { if (p.editId) { const i = s.competitions.findIndex((x) => x.id === p.editId); s.competitions[i] = c; } else s.competitions.push({ ...c, id: App.newId('c') }); });
      App.toast(p.editId ? 'Event saved' : `${c.name} added · ${F.monDay(c.date)}`);
    });
  });
  App.act('cs-del', () => {
    const p = sheet(); const i = App.s.competitions.findIndex((x) => x.id === p.editId); const c = App.s.competitions[i];
    App.closeAll(() => { App.update((s) => { s.competitions.splice(i, 1); }); App.toast(`${c.name} removed`, { undo: () => App.update((s) => { s.competitions.splice(i, 0, c); }) }); });
  });

  // =====================================================================
  // New program: every question on one screen, the later ones faded until the ones above are answered
  // =====================================================================
  // question 7 (sport intensity) only appears when the athlete chose to plan around their sport
  const ORDER = (d) => (d && d.adapt ? [1, 2, 8, 3, 4, 7, 5, 6] : [1, 2, 8, 3, 4, 5, 6]);
  const nd = () => App.s.npDraft;
  const INTENSITY = [['light', 'Light'], ['moderate', 'Moderate'], ['hard', 'Hard']];
  const pills = (list, value, act) => `<div class="fs-opts">${list.map(([key, label]) => `<button class="tap reset fs-pill" data-act="${act}" data-arg="${key}" aria-pressed="${value === key}">${esc(label)}</button>`).join('')}</div>`;
  const endOf = (d) => App.addDays(d.start, d.weeks * 7 - 1);
  const answered = (n, d) => ({ 1: !!d.how, 2: !!d.start, 3: d.goals.length > 0, 4: d.adapt != null || !App.s.sports.length, 5: d.days.length > 0, 6: true, 7: !!d.intensity, 8: true })[n];

  /** Month grid with the program's run as one band; opens under the dates. */
  function monthGrid(d) {
    const month = d.month; const first = App.mondayOf(month); const nm = App.addDays(month, 32).slice(0, 8) + '01'; const end = endOf(d);
    const X = (k) => 24 + k * 43; let cells = ''; let r = 0;
    for (let m = first; m < nm; m = App.addDays(m, 7), r++) {
      const top = 72 + r * 44;
      const rowIn = DAY_ORDER.map((_, k) => App.addDays(m, k)).map((iso) => iso.slice(0, 7) === month.slice(0, 7) && iso >= d.start && iso <= end);
      const a = rowIn.indexOf(true), b = rowIn.lastIndexOf(true);
      if (a >= 0) cells += `<div class="abs" aria-hidden="true" style="left:${X(a) - 20}px;top:${top}px;width:${X(b) - X(a) + 40}px;height:40px;border-radius:20px;background:${FIELD}"></div>`;
      for (let k = 0; k < 7; k++) {
        const iso = App.addDays(m, k); if (iso.slice(0, 7) !== month.slice(0, 7)) continue;
        const edge = iso === d.start || iso === end; const past = iso <= App.todayIso;
        cells += `<button class="tap reset abs" data-act="np-start" data-arg="${iso}"${past ? ' disabled' : ''} aria-pressed="${iso === d.start}" aria-label="Start ${F.wdLong(iso)}, ${F.month(iso)} ${F.dayNum(iso)}" style="left:${X(k) - 20}px;top:${top}px;width:40px;height:40px;border-radius:20px;${edge ? `background:${INK};color:#fff;font-weight:600` : `color:${INK}${past ? ';opacity:.35' : ''}`};font-size:16px;text-align:center">${F.dayNum(iso)}</button>`;
      }
    }
    const nav = (dir, x, label, off) => `<button class="tap reset abs" data-act="np-month" data-arg="${dir}" aria-label="${label}"${off ? ' disabled' : ''} style="left:${x}px;top:0;width:44px;height:44px;display:grid;place-items:center"><img src="${CA}${dir < 0 ? 'prev' : 'next'}.svg" width="32" height="32" alt=""></button>`;
    return `<div style="position:relative;height:${72 + r * 44 + 6}px;margin-top:8px">
      ${P(4, 12, 15, 600, INK, F.month(month) + (month.slice(0, 4) !== App.todayIso.slice(0, 4) ? ' ' + month.slice(0, 4) : ''))}
      ${nav(-1, 218, 'Previous month', month <= App.todayIso.slice(0, 8) + '01')}${nav(1, 262, 'Next month')}
      ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, k) => `<p class="abs" style="left:${X(k) - 15}px;top:50px;width:30px;text-align:center;font-weight:500;font-size:12px;color:${INK2}">${l}</p>`).join('')}${cells}</div>`;
  }
  const QUESTIONS = {
    1: { title: 'How do you want to build it?', body: (d) => pills([['self', 'Manually create program'], ['ai', 'Help me build it']], d.how, 'np-how') },
    2: { title: 'When does it start?', body: (d, s, p) => `<button class="tap reset fs-pill" data-act="np-cal" aria-expanded="${!!p.cal}" style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:0 18px">
          <span>${F.wdMonDay(d.start)}</span><svg width="12" height="8" viewBox="0 0 12 8" fill="none" aria-hidden="true" style="transform:rotate(${p.cal ? 180 : 0}deg)"><path d="M1 1.2l5 5 5-5" stroke="${INK}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        ${p.cal ? monthGrid(d) : ''}` },
    8: { title: 'How long?', body: (d) => UI.formWheel({ key: 'f-len', options: Array.from({ length: 10 }, (_, i) => [i + 3, String(i + 3)]), value: d.weeks, word: `weeks · ends ${F.monDay(endOf(d))}`, label: 'Program length in weeks', gap: 62, on: (v) => { d.weeks = v; } }) },
    3: { title: 'Goals for this program', body: (d) => `<div class="fs-opts two">${GOALS.map((g) => { const on = d.goals.includes(g);
        return `<button class="tap reset fs-pill" data-act="np-goal" data-arg="${g}" aria-pressed="${on}" style="height:108px;padding:12px 14px;border-radius:20px;text-align:left;display:flex;flex-direction:column;justify-content:flex-start">
          <span style="font-weight:600;font-size:16px;line-height:20px">${g}</span><span style="margin-top:4px;font-weight:400;font-size:14px;line-height:18px;color:${on ? 'rgba(255,255,255,0.78)' : INK2}">${GOAL_MEANS[g]}</span></button>`; }).join('')}</div>` },
    4: { title: 'Adapt around your sport?', body: (d, s) => (s.sports.length
        ? `<div class="fs-box" style="margin-bottom:8px">${s.sports.map((sp, i) => `<button class="tap reset" data-act="pg-sport" data-arg="${esc(sp.id)}" aria-label="Edit ${esc(sp.name)}" style="display:flex;align-items:center;justify-content:space-between;width:100%;height:60px;padding:0 16px;text-align:left;color:${INK}${i ? `;border-top:1px solid ${FIELD}` : ''}">
            <span><span style="display:block;font-size:16px;line-height:20px;font-weight:500">${esc(sp.name)}</span><span style="display:block;margin-top:2px;font-size:14px;line-height:18px;color:${INK2}">${sortDays(sp.days).join(' ')} · ${sp.time} · ${sp.minutes} min</span></span>
            <span style="font-size:15px;font-weight:500">Edit</span></button>`).join('')}</div>${pills([['yes', 'Plan around it'], ['no', 'Don’t change lifting']], d.adapt === true ? 'yes' : d.adapt === false ? 'no' : null, 'np-adapt')}`
        : `<button class="tap reset fs-pill" data-act="pg-sport" data-arg="" style="width:100%">Add sport</button>`) },
    7: { title: 'How intense is your sport?', body: (d) => UI.formWheel({ key: 'f-int', options: INTENSITY, value: d.intensity, start: 'moderate', label: 'Sport intensity', gap: 116, size: 32, side: 18, on: (v) => { d.intensity = v; } }) },
    5: { title: 'Which days will you lift?', value: (d) => (d.days.length ? `${d.days.length} day${d.days.length === 1 ? '' : 's'}` : ''),
      body: (d) => `<div style="display:flex;justify-content:space-between">${DAY_ORDER.map((k) => `<button class="tap reset fs-pill" data-act="np-day" data-arg="${k}" aria-pressed="${d.days.includes(k)}" aria-label="${DAY_LONG[k]}" style="width:40px;height:44px;border-radius:20px;padding:0;font-size:16px">${k[0]}</button>`).join('')}</div>` },
    6: { title: 'Notes', body: (d) => `<div class="fs-box" style="height:100px;overflow:hidden"><textarea id="np-notes" data-input="np-notes" aria-label="Notes for this program" style="position:absolute;left:18px;top:14px;width:270px;height:72px;padding:0;border:0;outline:0;resize:none;background:transparent;font-size:16px;line-height:21px;color:${INK}">${esc(d.notes)}</textarea></div>` },
  };
  const npReady = (d) => ORDER(d).every((k) => answered(k, d));

  App.screen('np', {
    render(p, s) {
      const d = nd(); if (!d) return `<div class="screen">${UI.statusBar()}${UI.homeIndicator()}</div>`;
      const o = ORDER(d); const lock = UI.formLocks(o, (k) => answered(k, d));
      const list = o.map((k) => { const q = QUESTIONS[k]; return UI.formSection({ id: k, title: q.title, value: q.value ? q.value(d) : '', locked: lock[k], body: q.body(d, s, p) }); }).join('');
      const top = p.edit ? backBtn('Back') : `<button class="tap reset abs" data-act="np-cancel" aria-label="Close" style="left:12px;top:44px;width:44px;height:44px;display:grid;place-items:center">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M1.5 1.5l11 11M12.5 1.5l-11 11" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></svg></button>`;
      return `<div class="screen">${UI.statusBar()}${top}
        <h1 class="abs nowrap" style="margin:0;left:100px;top:55px;width:190px;text-align:center;font-weight:600;font-size:17px;line-height:22px;color:${INK}">New program</h1>
        <div class="scroll" data-scroll="np" style="top:96px;bottom:0"><div class="fs-list">${list}</div></div>
        ${UI.stepBar(null, { act: p.edit ? 'np-redo' : 'np-build', label: p.edit ? 'Done' : 'Build program', id: 'np-build', disabled: !npReady(d) })}${UI.homeIndicator()}</div>`;
    },
    onMount(root, p) {
      const d = nd(); if (!d) return;
      const at = p.at; p.at = null; // opened from the review: start at that answer
      UI.formMount(root, { box: d, ids: ORDER(d), answered: (k) => answered(k, d), at });
    },
  });
  App.act('np-cal', () => App.setParams({ cal: !App.current().params.cal }));
  App.act('np-cancel', () => {
    App.s.npDraft = null; App.s.programs = App.programs().filter((x) => x.status !== 'draft');
    while (App.routes.length > 1 && ['np', 'np-building'].includes(App.current().name)) App.routes.pop();
    App.routes.push({ name: 'np', params: {}, up: true }); App.back(); // sinks back down like it rose
  });
  App.act('np-how', (v) => { nd().how = v; UI.formNext(1); App.update(); });
  App.act('np-start', (iso) => { nd().start = iso; App.update(); });
  App.act('np-month', (k) => { const d = nd(); const dt = App.parse(d.month); dt.setUTCMonth(dt.getUTCMonth() + +k); d.month = App.toIso(dt); App.update(); });
  App.act('np-goal', (g) => { const d = nd(); d.goals = d.goals.includes(g) ? d.goals.filter((x) => x !== g) : GOALS.filter((x) => x === g || d.goals.includes(x)); App.update(); });
  App.act('np-adapt', (v) => { nd().adapt = v === 'yes'; UI.formNext(4); App.update(); });
  App.act('np-day', (k) => { const d = nd(); d.days = d.days.includes(k) ? d.days.filter((x) => x !== k) : sortDays([...d.days, k]); App.update(); });
  App.input('np-notes', (v) => { nd().notes = v; App.save(); });

  const nameFor = (goals) => (goals.length === 1 ? `${goals[0]} block` : goals.length === 2 ? `${goals[0]} + ${goals[1]}` : 'Mixed block');
  App.act('np-build', () => {
    const ta = document.getElementById('np-notes'); const d = nd(); if (!npReady(d)) return; if (ta) d.notes = ta.value.trim();
    App.update((s) => {
      s.programs = App.programs().filter((x) => x.status !== 'draft');
      s.programs.push({ id: App.newId('p'), name: nameFor(d.goals), start: d.start, end: endOf(d), weeks: d.weeks, goals: d.goals.slice(), days: d.days.slice(), adapt: d.adapt, intensity: d.adapt ? d.intensity : null, notes: d.notes, how: d.how, status: 'draft' });
      App.replanFuture(); // future days rebuild from the new program's lifting days
    });
    App.go('np-building');
    setTimeout(() => { if (App.current().name === 'np-building') App.replace('program', { draft: true }); }, 1700);
  });
  App.screen('np-building', {
    render() { return `<div class="screen">${UI.statusBar()}${UI.buildLoader(330, '')}${UI.homeIndicator()}</div>`; },
    onMount(root) { const l = root.querySelector('.bl-line'); if (l) l.textContent = 'Building your program…'; const b = root.querySelector('.build-loader'); if (b) b.setAttribute('aria-label', 'Building your program'); },
  });
  // a row on the review opens the form at that answer
  App.act('np-edit', (k) => App.go('np', { edit: true, at: +k }));
  // Done on an edited answer: the draft is rebuilt from the answers and the review comes back
  App.act('np-redo', () => {
    const d = nd(); if (!npReady(d)) return;
    const ta = document.getElementById('np-notes'); if (ta) d.notes = ta.value.trim();
    App.update(() => { const prog = draftProg(); if (!prog) return;
      Object.assign(prog, { name: nameFor(d.goals), start: d.start, end: endOf(d), weeks: d.weeks, goals: d.goals.slice(), days: d.days.slice(), adapt: d.adapt, intensity: d.adapt ? d.intensity : null, notes: d.notes, how: d.how });
      App.replanFuture(); });
    App.back();
  });
  App.act('np-save', () => {
    const prog = draftProg(); if (!prog) return;
    App.update((s) => { prog.status = 'next'; s.npDraft = null; });
    App.routes = [{ name: 'program', params: { view: 'list' } }]; App._nav = { type: 'fade' }; App.save(); App.render(true);
    App.toast(`${prog.name} saved · starts ${F.monDay(prog.start)}`, { undo: () => App.update((s) => { s.programs = s.programs.filter((x) => x.id !== prog.id); App.replanFuture(); }) });
  });
})();
