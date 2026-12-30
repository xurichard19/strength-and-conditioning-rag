/* Arcel functional prototype — core: state store, demo data, router, actions.
 *
 * CONTRACT FOR SCREEN MODULES (screens/*.js):
 *   App.screen(name, { render(params, s) -> html string, live?: bool, onMount?(root, params) })
 *     - render returns the full 390x844 screen markup, wrapped in <div class="screen">…</div>.
 *       Use Figma coordinates (absolute positioning) from the frame's design context.
 *     - live:true re-renders every second (timers).
 *   App.overlay(name, { render(params, s) -> html })   sheets / dialogs / pop-ups drawn over the screen.
 *   App.act(name, (arg, el, ev) => {})                  click handler for any element with data-act="name" data-arg="…"
 *   App.input(name, (value, el, ev) => {})              input/change handler for data-input="name" (does NOT re-render)
 *   Navigation: App.go(name, params) push · App.back() · App.replace(name, params) · App.tab(name) resets stack
 *               App.open(overlayName, params) · App.close()
 *   State: App.s (read) · App.update(fn) mutates + persists + re-renders · App.save() persist without render
 *   Data helpers: App.day(iso), App.todayIso, App.addDays, App.fmt.*, App.workoutOf(iso), App.stats(workout) …
 *   Toast: App.toast(text, { undo: () => {} })
 */
(function () {
  const QS = new URLSearchParams(location.search);
  const STORE_KEY = 'arcel-proto-v1' + (QS.get('k') ? '-' + QS.get('k') : ''); // ?k=name gives a tab its own saved state
  const TODAY = '2026-12-07'; // Monday, Dec 7 2026 (matches the Calendar frames on page 07)

  // ---------- dates ----------
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const toIso = (dt) => dt.toISOString().slice(0, 10);
  const addDays = (iso, n) => { const d = parse(iso); d.setUTCDate(d.getUTCDate() + n); return toIso(d); };
  const weekday = (iso) => WD[parse(iso).getUTCDay()];
  const mondayOf = (iso) => { const d = parse(iso); const k = (d.getUTCDay() + 6) % 7; return addDays(iso, -k); };
  const fmt = {
    wd: weekday,                                                    // "Mon"
    wdLong: (iso) => WD_LONG[parse(iso).getUTCDay()],               // "Monday"
    dayNum: (iso) => parse(iso).getUTCDate(),                       // 7
    wdNum: (iso) => `${weekday(iso)} ${parse(iso).getUTCDate()}`,   // "Mon 7"
    monDay: (iso) => `${MON[parse(iso).getUTCMonth()]} ${parse(iso).getUTCDate()}`, // "Dec 7"
    wdMonDay: (iso) => `${weekday(iso)}, ${MON[parse(iso).getUTCMonth()]} ${parse(iso).getUTCDate()}`, // "Mon, Dec 7"
    month: (iso) => MON_LONG[parse(iso).getUTCMonth()],
    monthShort: (iso) => MON[parse(iso).getUTCMonth()],
    weekNo: (iso) => { const d = parse(iso); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const dn = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dn + 3); const fy = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - fy) / 86400000 - 3 + ((fy.getUTCDay() + 6) % 7)) / 7); },
    kg: (w) => (w == null ? 'Body' : `${+w % 1 ? (+w).toFixed(1) : +w} kg`),
    num: (w) => (+w % 1 ? (+w).toFixed(1) : String(+w)),
    clock: (sec) => { sec = Math.max(0, Math.floor(sec)); const m = Math.floor(sec / 60), s = sec % 60; return `${m}:${String(s).padStart(2, '0')}`; },
  };

  // ---------- workout templates (content taken from page 07 frames 27, 33, 72) ----------
  const TEMPLATES = {
    'lower-a': {
      title: 'Lower-body strength', minutes: 45,
      tip: 'Your knee felt tight on squats last time: add a light warm-up set. Squat goes up 2.5 kg today.',
      exercises: [
        { name: 'Back squat', muscle: 'Legs', sets: 4, reps: 5, weight: 100 },
        { name: 'Romanian deadlift', muscle: 'Legs', sets: 3, reps: 8, weight: 80 },
        { name: 'Split squat', muscle: 'Legs', sets: 3, reps: 10, weight: 20 },
        { name: 'Leg curl', muscle: 'Legs', sets: 3, reps: 12, weight: 35 },
      ],
    },
    'upper-a': {
      title: 'Upper-body strength', minutes: 48,
      tip: 'Bench press stays at 67.5 kg, the same as last time.',
      exercises: [
        { name: 'Bench press', muscle: 'Chest', sets: 4, reps: 5, weight: 67.5 },
        { name: 'Barbell row', muscle: 'Back', sets: 4, reps: 8, weight: 57.5 },
        { name: 'Overhead press', muscle: 'Shoulders', sets: 3, reps: 8, weight: 37.5 },
        { name: 'Pull-up', muscle: 'Back', sets: 3, reps: 6, weight: null },
      ],
    },
    'full-a': {
      title: 'Full-body power', minutes: 40,
      tip: '',
      exercises: [
        { name: 'Deadlift', muscle: 'Legs', sets: 3, reps: 5, weight: 130 },
        { name: 'Push press', muscle: 'Shoulders', sets: 3, reps: 5, weight: 45 },
        { name: 'Box jump', muscle: 'Legs', sets: 3, reps: 5, weight: null },
        { name: 'Plank', muscle: 'Core', sets: 3, reps: 45, weight: null },
      ],
    },
    'lower-b': {
      title: 'Lower-body strength', minutes: 45,
      tip: '',
      exercises: [
        { name: 'Front squat', muscle: 'Legs', sets: 4, reps: 5, weight: 80 },
        { name: 'Hip thrust', muscle: 'Legs', sets: 3, reps: 8, weight: 90 },
        { name: 'Walking lunge', muscle: 'Legs', sets: 3, reps: 10, weight: 16 },
        { name: 'Calf raise', muscle: 'Legs', sets: 3, reps: 12, weight: 40 },
      ],
    },
  };
  // Alternatives offered by "Swap" and "Add exercise" (frames 29, 40)
  const LIBRARY = [
    { name: 'Back squat', muscle: 'Legs', reps: 5, weight: 100 },
    { name: 'Front squat', muscle: 'Legs', reps: 5, weight: 80 },
    { name: 'Goblet squat', muscle: 'Legs', reps: 8, weight: 32 },
    { name: 'Leg press', muscle: 'Legs', reps: 8, weight: 160 },
    { name: 'Hack squat', muscle: 'Legs', reps: 8, weight: 90 },
    { name: 'Romanian deadlift', muscle: 'Legs', reps: 8, weight: 80 },
    { name: 'Split squat', muscle: 'Legs', reps: 10, weight: 20 },
    { name: 'Leg curl', muscle: 'Legs', reps: 12, weight: 35 },
    { name: 'Hip thrust', muscle: 'Legs', reps: 8, weight: 90 },
    { name: 'Calf raise', muscle: 'Legs', reps: 12, weight: 40 },
    { name: 'Bench press', muscle: 'Chest', reps: 5, weight: 67.5 },
    { name: 'Dumbbell press', muscle: 'Chest', reps: 8, weight: 26 },
    { name: 'Barbell row', muscle: 'Back', reps: 8, weight: 57.5 },
    { name: 'Pull-up', muscle: 'Back', reps: 6, weight: null },
    { name: 'Overhead press', muscle: 'Shoulders', reps: 8, weight: 37.5 },
    { name: 'Plank', muscle: 'Core', reps: 45, weight: null },
  ];
  const WEEK_PLAN = { Mon: 'lower-a', Wed: 'full-a', Thu: 'upper-a', Sat: 'lower-b' };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  let uid = 1;
  const newId = (p) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;

  function makeWorkout(templateId, iso) {
    const t = TEMPLATES[templateId];
    return {
      kind: 'workout', id: `w-${iso}`, template: templateId, title: t.title, minutes: t.minutes,
      phase: 'Strength phase', tip: t.tip,
      status: 'planned', // planned | in_progress | done | skipped
      startedAt: null, finishedAt: null, effort: null, savedFor: null,
      exercises: t.exercises.map((e, i) => ({
        id: `e${i}`, name: e.name, muscle: e.muscle, note: '', swappedFrom: null,
        target: { sets: e.sets, reps: e.reps, weight: e.weight },
        last: null, // filled from history: { weight, reps }
        sets: Array.from({ length: e.sets }, () => ({ weight: e.weight, reps: e.reps, rpe: null, done: false })),
      })),
    };
  }

  // ---------- the plan follows the profile: equipment, experience, session length ----------
  // [new name, reps, weight] — weight null = bodyweight
  const SUBS = {
    Bodyweight: {
      'Back squat': ['Bodyweight squat', 15, null], 'Front squat': ['Bodyweight squat', 15, null], 'Romanian deadlift': ['Single-leg RDL', 10, null],
      'Split squat': ['Split squat', 12, null], 'Leg curl': ['Glute bridge', 15, null], 'Hip thrust': ['Single-leg glute bridge', 12, null],
      'Walking lunge': ['Walking lunge', 12, null], 'Calf raise': ['Single-leg calf raise', 15, null], 'Bench press': ['Push-up', 12, null],
      'Barbell row': ['Prone Y-raise', 12, null], 'Overhead press': ['Pike push-up', 8, null], 'Pull-up': ['Superman hold', 30, null],
      Deadlift: ['Single-leg RDL', 10, null], 'Push press': ['Pike push-up', 8, null], 'Box jump': ['Squat jump', 6, null],
    },
    Dumbbells: {
      'Back squat': ['Goblet squat', 8, 24], 'Front squat': ['Goblet squat', 8, 24], 'Romanian deadlift': ['Dumbbell RDL', 10, 22],
      'Split squat': ['Split squat', 10, 12], 'Leg curl': ['Single-leg RDL', 10, 12], 'Hip thrust': ['Dumbbell hip thrust', 10, 24],
      'Walking lunge': ['Walking lunge', 10, 12], 'Calf raise': ['Calf raise', 15, 16], 'Bench press': ['Dumbbell press', 8, 22],
      'Barbell row': ['Dumbbell row', 10, 22], 'Overhead press': ['Dumbbell shoulder press', 10, 14], Deadlift: ['Dumbbell RDL', 8, 24],
      'Push press': ['Dumbbell push press', 8, 14],
    },
  };
  const LOAD = { Beginner: 0.6, Intermediate: 1, Advanced: 1.1 };
  // Lifts whose load comes from the athlete's own 1RM estimate: [which estimate, share of it]
  const FROM_1RM = {
    'Back squat': ['squat', 1], 'Front squat': ['squat', 0.8], 'Bench press': ['bench', 1], 'Overhead press': ['bench', 0.6],
    'Push press': ['bench', 0.7], 'Barbell row': ['bench', 0.75], Deadlift: ['deadlift', 1], 'Romanian deadlift': ['deadlift', 0.65],
  };
  const pctFor = (reps) => (reps <= 5 ? 0.8 : reps <= 8 ? 0.72 : reps <= 10 ? 0.67 : 0.6); // working weight for that many reps
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Fits a planned workout to the athlete: swaps lifts for their equipment, scales loads to experience, trims to session length. */
  function fitToProfile(w, p) {
    if (!p) return w;
    const subs = SUBS[p.equipment]; const k = LOAD[p.experience] || 1;
    const est = p.strength || {};
    w.exercises.forEach((e) => {
      const sub = subs && subs[e.name];
      if (sub) { e.name = sub[0]; e.target.reps = sub[1]; e.target.weight = sub[2]; }
      // the athlete's own estimates beat the experience guess
      const from = FROM_1RM[e.name];
      if (from && est[from[0]] != null) {
        const wgt = est[from[0]] * from[1] * pctFor(e.target.reps); e.target.weight = Math.max(20, Math.round(wgt / 2.5) * 2.5);
        e.sets.forEach((st) => { st.weight = e.target.weight; st.reps = e.target.reps; }); return;
      }
      if (e.name === 'Push-up' && est.pushups != null) e.target.reps = clamp(Math.round(est.pushups * 0.6), 3, 30);
      if (e.name === 'Pull-up' && est.pullups != null) {
        if (est.pullups < 3) { e.name = 'Lat pulldown'; e.target.reps = 10; e.target.weight = 35; } // not yet: build up to them
        else e.target.reps = clamp(Math.round(est.pullups * 0.6), 2, 15);
      }
      if (e.target.weight != null && k !== 1) { const step = e.target.weight >= 40 ? 2.5 : 2; e.target.weight = Math.max(step, Math.round((e.target.weight * k) / step) * step); }
      e.sets.forEach((st) => { st.weight = e.target.weight; st.reps = e.target.reps; });
    });
    if (p.minutes && p.minutes < w.minutes - 5) { // shorter sessions keep the main lifts and drop from the end
      const keep = Math.max(2, Math.min(w.exercises.length, Math.round(p.minutes / 11)));
      w.exercises = w.exercises.slice(0, keep); w.minutes = p.minutes;
    }
    return w;
  }

  // Past progression: weights climb toward the template weight over ~9 weeks.
  function historicWorkout(templateId, iso, weeksAgo, rnd) {
    const w = makeWorkout(templateId, iso);
    w.status = 'done'; w.startedAt = `${iso}T07:30`; w.finishedAt = `${iso}T08:${String(15 + Math.floor(rnd() * 20)).padStart(2, '0')}`;
    w.effort = [7, 7.5, 8, 8.5][Math.floor(rnd() * 4)];
    w.exercises.forEach((e) => {
      const base = e.target.weight;
      const wgt = base == null ? null : Math.max(base * 0.6, Math.round((base - weeksAgo * 2.5) * 2) / 2);
      e.sets.forEach((st) => { st.weight = wgt; st.reps = e.target.reps; st.done = true; st.rpe = [7, 7.5, 8][Math.floor(rnd() * 3)]; });
    });
    if (iso === '2026-12-03') { w.exercises[0].note = 'Shoulder felt fine'; w.exercises[1].note = 'Grip slipped on the last set'; }
    return w;
  }

  function seed(scenario) {
    let r = 7; const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    let r2 = 11; const rnd2 = () => ((r2 = (r2 * 9301 + 49297) % 233280) / 233280); // readiness history
    const s = {
      scenario,
      todayIso: TODAY,
      auth: { signedIn: scenario !== 'signedOut' && scenario !== 'newUser', email: 'alex@example.com' },
      onboarded: scenario !== 'newUser', // signedOut = returning user
      profile: {
        name: 'Alex', sport: 'Soccer', level: 'High school', position: 'Midfielder', season: 'In season',
        days: ['Mon', 'Wed', 'Thu', 'Sat'], minutes: 45, equipment: 'Full gym', experience: 'Intermediate',
        goals: ['Get stronger'], units: 'kg', theme: 'Light',
      },
      phase: { name: 'Strength phase', title: 'Getting Stronger', start: '2026-11-30', end: '2026-12-27', week: 2, weeks: 4 },
      sports: [{ id: 'sp1', name: 'Soccer practice', sport: 'Soccer', days: ['Mon'], time: '18:00', minutes: 90, until: '2027-02-06' }],
      notes: ['Left knee: go easy on deep lunges', 'Prefers morning sessions'],
      notifications: { workoutReminder: true, reminderTime: '07:00', weeklySummary: true, planChanges: true, nightBefore: false, logPractice: true },
      days: {},        // iso -> { items: [workout|sport], adjustment?: {...}, rest?: bool }
      session: null,   // { iso, exIndex, startedAt, restUntil }
      sportLogs: [],   // logged sport sessions
      chat: { messages: [] },
      lastRoute: null,
    };
    // History: Oct 5 → yesterday, following the weekly plan. Sports on their days.
    const start = '2026-10-05';
    for (let iso = start; iso < TODAY; iso = addDays(iso, 1)) {
      const wd = weekday(iso); const items = [];
      const weeksAgo = Math.floor((parse(TODAY) - parse(iso)) / (7 * 86400000));
      if (WEEK_PLAN[wd]) items.push(historicWorkout(WEEK_PLAN[wd], iso, weeksAgo, rnd));
      for (const sp of s.sports) if (sp.days.includes(wd)) items.push({ kind: 'sport', id: `s-${iso}-${sp.id}`, sportId: sp.id, name: sp.name, time: sp.time, minutes: sp.minutes, status: 'done', log: { type: 'Skill', effort: 6, notes: '' } });
      if (items.length) s.days[iso] = { items };
      // most mornings had a readiness check (same 0–100 score as the check on Today)
      if (rnd2() < 0.72) {
        const lift = items.some((x) => x.kind === 'workout'); const sore = Math.max(1, Math.min(10, Math.round(8 - rnd2() * 4 - (lift ? 0 : 0))));
        const sleep = Math.max(2, Math.min(10, Math.round(5 + rnd2() * 5))), energy = Math.max(2, Math.min(10, Math.round(4 + rnd2() * 6)));
        const score = Math.round((((sleep - 1) * 0.35 + (energy - 1) * 0.35 + (sore - 1) * 0.3) / 9) * 100);
        (s.days[iso] = s.days[iso] || { items: [] }).readiness = { sleep, energy, body: sore, part: null, score, status: 'none' };
      }
    }
    if (scenario === 'missedYesterday') {
      // Yesterday (Sun 6) had a moved workout that never got logged.
      const y = addDays(TODAY, -1);
      const w = makeWorkout('lower-b', y); s.days[y] = { items: [w] };
    }
    if (scenario === 'restDay') {
      s.days[TODAY] = { items: [], rest: true };
    }
    if (scenario === 'firstWeek') {
      s.firstWeek = true;
    }
    if (scenario === 'regular' || scenario === 'missedYesterday') {
      // Today: workout + sport (frame 15 shows Lower-body strength + Soccer practice 18:00)
      s.days[TODAY] = { items: [makeWorkout('lower-a', TODAY), { kind: 'sport', id: `s-${TODAY}-sp1`, sportId: 'sp1', name: 'Soccer practice', time: '18:00', minutes: 90, status: 'planned', log: null }] };
    }
    return s;
  }

  // ---------- store ----------
  const App = {
    s: null, routes: [], overlays: [], screens: {}, overlaysDef: {}, actions: {}, inputs: {},
    templates: TEMPLATES, library: LIBRARY, weekPlan: WEEK_PLAN,
    fmt, fitToProfile, addDays, weekday, mondayOf, parse, toIso, clone, newId, makeWorkout,
    get todayIso() { return App.s.todayIso; },
  };

  App.load = function () {
    try { const raw = localStorage.getItem(STORE_KEY); if (raw) { const d = JSON.parse(raw); if (d && d.v === 1) { App.s = d.s; App.routes = d.routes || []; return; } } } catch (e) { /* ignore */ }
    App.reset('regular');
  };
  App.save = function () { try { localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, s: App.s, routes: App.routes })); } catch (e) { /* ignore */ } };
  App.reset = function (scenario) {
    App.s = seed(scenario); App.overlays = [];
    App.routes = [{ name: App.s.auth.signedIn ? 'today' : 'signin', params: {} }];
    App.save();
  };
  App.update = function (fn) { if (fn) fn(App.s); App.save(); App.render(); };

  // ---------- data helpers ----------
  /** The day record for an ISO date; future days are planned lazily from the weekly plan + sports. */
  App.day = function (iso) {
    const s = App.s;
    if (!s.days[iso]) {
      const items = [];
      if (iso >= s.todayIso && !(s.firstWeek && iso === s.todayIso)) {
        // Rotate the plan's templates across whichever weekdays the user trains on.
        const order = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        // a program that covers this date (e.g. one built with New program) brings its own lifting days
        const prog = (s.programs || []).find((p) => p.days && iso >= p.start && iso <= p.end);
        const chosen = order.filter((d) => (prog ? prog.days : s.profile.days).includes(d));
        const k = chosen.indexOf(weekday(iso));
        const rot = ['lower-a', 'full-a', 'upper-a', 'lower-b'];
        const t = k < 0 ? null : (chosen.length === 4 && WEEK_PLAN[weekday(iso)]) || rot[k % rot.length];
        if (t) { const w = fitToProfile(makeWorkout(t, iso), s.profile); if (s.freshStart) w.tip = ''; if (prog && prog.status !== 'current') { w.phase = prog.name; w.tip = ''; } items.push(w); }
        for (const sp of s.sports) if (sp.days.includes(weekday(iso)) && iso <= sp.until) items.push({ kind: 'sport', id: `s-${iso}-${sp.id}`, sportId: sp.id, name: sp.name, time: sp.time, minutes: sp.minutes, status: 'planned', log: null });
      }
      s.days[iso] = { items };
    }
    const d = s.days[iso];
    d.items.forEach((it) => { if (it.kind === 'workout') App.fillLast(it, iso); });
    return d;
  };
  /** First workout item of a day (or null). */
  App.workoutOf = (iso) => App.day(iso).items.find((i) => i.kind === 'workout') || null;
  App.sportsOf = (iso) => App.day(iso).items.filter((i) => i.kind === 'sport');
  /** Fill exercise.last = most recent logged set for that lift before iso. */
  App.fillLast = function (w, iso) {
    w.exercises.forEach((e) => {
      if (e.last) return;
      const prev = App.lastPerformance(e.name, iso);
      e.last = prev ? { weight: prev.weight, reps: prev.reps } : null;
    });
  };
  App.lastPerformance = function (name, beforeIso) {
    const keys = Object.keys(App.s.days).filter((k) => k < beforeIso).sort().reverse();
    for (const k of keys) for (const it of App.s.days[k].items) if (it.kind === 'workout' && it.status === 'done') {
      const e = it.exercises.find((x) => x.name === name); if (e) { const d = e.sets.filter((x) => x.done); if (d.length) return { ...d[d.length - 1], iso: k }; }
    }
    return null;
  };
  App.stats = function (w) {
    const all = w.exercises.flatMap((e) => e.sets); const done = all.filter((x) => x.done || x.skipped);
    return { setsDone: done.length, setsTotal: all.length, left: all.length - done.length, exDone: w.exercises.filter((e) => e.sets.every((x) => x.done || x.skipped)).length };
  };
  /** Holds are counted in seconds: their `reps` value is a time. */
  App.timed = (name) => name === 'Plank' || name === 'Superman hold';
  App.repsOf = (name, n) => (App.timed(name) ? `${n} s` : `${n}`);
  App.e1rm = (weight, reps) => (weight == null ? null : Math.round(weight * (1 + reps / 30)));
  /** Completed workouts in [fromIso, toIso). */
  App.doneWorkouts = function (fromIso, toIso) {
    const out = [];
    Object.keys(App.s.days).sort().forEach((k) => { if (k >= fromIso && k < toIso) App.s.days[k].items.forEach((it) => { if (it.kind === 'workout' && it.status === 'done') out.push({ iso: k, w: it }); }); });
    return out;
  };

  // ---------- registration ----------
  App.screen = (name, def) => { App.screens[name] = def; };
  App.overlay = (name, def) => { App.overlaysDef[name] = def; };
  App.act = (name, fn) => { App.actions[name] = fn; };
  App.input = (name, fn) => { App.inputs[name] = fn; };

  // ---------- navigation ----------
  const top = () => App.routes[App.routes.length - 1];
  App.current = () => top();
  App.SCALE = 440 / 390; // device px per layout px (iPhone 16 Pro Max frame)
  const TAB_ORDER = ['today', 'program', 'progress', 'you'];
  // Program tab stack: the programs list sits under the current program, so Back from the program goes up to the list
  const progStack = (extra) => [{ name: 'program', params: { view: 'list' } }, { name: 'program', params: {} }, ...(extra ? [extra] : [])];
  App.go = (name, params = {}) => {
    const card = cardFrom(App._tap);
    App._nav = { type: 'push', morph: card };
    App.overlays = []; App.routes.push(card ? { name, params, morphKey: card.key } : { name, params }); App.save(); App.render(true);
  };
  /** A page that rises from the bottom (and sinks back down on Back), like an iOS modal page. */
  App.goUp = (name, params = {}) => { App._nav = { type: 'up' }; App.overlays = []; App.routes.push({ name, params, up: true }); App.save(); App.render(true); };
  /** Step pages (onboarding, sport log): the whole page slides across to the next step, both pages moving together. */
  App.step = (patch, dir) => { App._nav = { type: 'step', dir }; Object.assign(top().params, patch); App.save(); App.render(true); };
  App.goStep = (name, params, dir = 1) => { App._nav = { type: 'step', dir }; App.overlays = []; App.routes.push({ name, params }); App.save(); App.render(true); };
  App.replace = (name, params = {}, opts = {}) => {
    const mk = top().morphKey; // a replaced page still closes back into the card that opened it
    const card = opts.morph ? cardFrom(App._tap) : null; // e.g. Start workout: the button grows into the next page
    App._nav = card ? { type: 'push', morph: card } : { type: 'fade' }; App.overlays = []; App.routes[App.routes.length - 1] = mk ? { name, params, morphKey: mk } : { name, params }; App.save(); App.render(true);
  };
  App.back = () => {
    const mk = App.routes.length > 1 ? top().morphKey : null; const cur = top(), prev = App.routes[App.routes.length - 2];
    const stepPair = prev && prev.name === cur.name && (cur.name === 'onboarding' || cur.name === 'np');
    App._nav = App.routes.length > 1 ? (cur.up ? { type: 'down' } : stepPair ? { type: 'step', dir: cur.params.edit ? 1 : -1 } : { type: 'pop', morph: mk ? { key: mk } : null }) : null;
    App.overlays = []; if (App.routes.length > 1) App.routes.pop(); App.save(); App.render(true);
  };
  const tabStacks = {};
  App.tab = (name, params = {}) => {
    let forced = null;
    if (name === 'calendar') { forced = progStack({ name: 'calendar', params }); name = 'program'; } // the calendar lives inside Program
    const from = App.routes[0].name; const a = TAB_ORDER.indexOf(from), b = TAB_ORDER.indexOf(name);
    const mk = App.routes.length > 1 ? App.routes[1].morphKey : null; // the page right above the tab root was opened from its card
    if (from === name) App._nav = App.routes.length > 1 ? { type: 'pop', morph: mk ? { key: mk } : null } : null;
    else App._nav = a < 0 || b < 0 ? { type: 'fade' } : { type: 'tab', dir: b > a ? 1 : -1 };
    // each tab keeps the page you last saw on it: leaving a tab remembers its stack, coming back restores it.
    // Tapping the tab you're already on still goes back to its first page.
    if (from !== name && a >= 0) tabStacks[from] = App.routes.map((r) => ({ ...r, params: { ...r.params } }));
    const saved = from !== name && tabStacks[name];
    App.overlays = []; App.routes = forced || saved || (name === 'program' ? progStack() : [{ name, params }]); App.save(); App.render(true); };
  App.open = (name, params = {}) => { App.overlays.push({ name, params }); App.render(); };
  App.close = () => sheetOut([document.querySelector('#overlay > .sheet-wrap:last-child')], () => { App.overlays.pop(); App.render(); });
  App.setParams = (patch) => { Object.assign(top().params, patch); App.save(); App.render(); };

  // ---------- motion ----------
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.32,.72,0,1)'; // decelerating, iOS-like
  const CHROME = '.tabbar,.chat-btn,.home-indicator,.status-time,.scroll-fade,.top-title,.top-fade';
  App._sliding = false;
  /** Page transition. Between two tab-bar pages only the content slides and the bar stays put;
   *  otherwise the whole page slides (push from the right, pop back to the right). */
  function slide(ghost, fresh, nav) {
    const oldS = ghost.firstElementChild, newS = fresh.firstElementChild; if (!oldS || !newS) { ghost.remove(); return; }
    const W = 390; const done = [];
    const run = (el, kf, o) => done.push(el.animate(kf, { duration: 380, easing: EASE, fill: 'both', ...o }).finished);
    if (nav.type === 'fade') {
      run(newS, [{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    } else if (nav.type === 'up') {
      run(oldS, [{ filter: 'brightness(1)' }, { filter: 'brightness(.9)' }], { duration: 420 });
      run(newS, [{ transform: 'translateY(844px)', boxShadow: '0 -8px 30px rgba(0,0,0,.14)' }, { transform: 'translateY(0)', boxShadow: '0 -8px 30px rgba(0,0,0,0)' }], { duration: 420 });
    } else if (nav.type === 'down') {
      run(oldS, [{ transform: 'translateY(0)', boxShadow: '0 -8px 30px rgba(0,0,0,.14)' }, { transform: 'translateY(844px)', boxShadow: '0 -8px 30px rgba(0,0,0,0)' }], { duration: 380, easing: 'cubic-bezier(.4,0,.6,1)' });
      run(newS, [{ filter: 'brightness(.9)' }, { filter: 'brightness(1)' }], { duration: 380 });
    } else if (nav.type === 'step') {
      // both pages move together, like turning to the next card; the bottom Back / Next bar and the status bar stay put
      const dir = nav.dir || 1;
      ghost.querySelectorAll('.step-fixed').forEach((c) => { c.style.visibility = 'hidden'; });
      const op = oldS.querySelector('.step-progress'), np = newS.querySelector('.step-progress');
      if (op && np && op.offsetWidth !== np.offsetWidth) run(np, [{ width: `${op.offsetWidth}px` }, { width: `${np.offsetWidth}px` }], { duration: 420 });
      newS.style.background = 'transparent';
      const moving = (sc) => [...sc.children].filter((c) => !c.matches('.step-fixed,.status-time,.home-indicator'));
      moving(oldS).forEach((c) => run(c, [{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * W}px)` }], { duration: 420 }));
      moving(newS).forEach((c) => run(c, [{ transform: `translateX(${dir * W}px)` }, { transform: 'translateX(0)' }], { duration: 420 }));
    } else {
      const dir = nav.type === 'tab' ? nav.dir : nav.type === 'pop' ? -1 : 1;
      const tabbed = (s) => s.querySelector('.tabbar') && !s.classList.contains('dark');
      if (tabbed(oldS) && tabbed(newS)) {
        ghost.querySelectorAll(CHROME).forEach((c) => { c.style.visibility = 'hidden'; });
        // pinned titles cross-fade in place while the content slides
        const ot = oldS.querySelector('.top-title'), nt = newS.querySelector('.top-title');
        if (ot && nt && ot.textContent !== nt.textContent) { ot.style.visibility = ''; run(ot, [{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }); run(nt, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 80, easing: 'ease-out' }); }
        newS.style.background = 'transparent';
        const moving = (s) => [...s.children].filter((c) => !c.matches(CHROME));
        moving(oldS).forEach((c) => run(c, [{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * W}px)` }]));
        moving(newS).forEach((c) => run(c, [{ transform: `translateX(${dir * W}px)` }, { transform: 'translateX(0)' }]));
      } else if (dir > 0) {
        run(oldS, [{ transform: 'translateX(0)', filter: 'brightness(1)' }, { transform: `translateX(${-W * 0.3}px)`, filter: 'brightness(.92)' }]);
        run(newS, [{ transform: `translateX(${W}px)`, boxShadow: '-8px 0 24px rgba(0,0,0,.12)' }, { transform: 'translateX(0)', boxShadow: '-8px 0 24px rgba(0,0,0,0)' }]);
      } else {
        run(oldS, [{ transform: 'translateX(0)', boxShadow: '-8px 0 24px rgba(0,0,0,.12)' }, { transform: `translateX(${W}px)`, boxShadow: '-8px 0 24px rgba(0,0,0,0)' }]);
        run(newS, [{ transform: `translateX(${-W * 0.3}px)`, filter: 'brightness(.92)' }, { transform: 'translateX(0)', filter: 'brightness(1)' }]);
      }
    }
    App._sliding = true;
    Promise.all(done).catch(() => {}).then(() => {
      ghost.remove(); App._sliding = !!document.querySelector('.screen-ghost');
      if (newS.isConnected) { newS.style.background = ''; newS.getAnimations({ subtree: true }).forEach((a) => a.cancel()); }
    });
  }
  /** Tab bar: the black circle travels to the tapped tab, stretching like a blob on the way. */
  function blob(root) {
    const c = root.querySelector('.tab-blob[data-dx]'); if (!c) return;
    const dx = +c.dataset.dx; c.removeAttribute('data-dx'); if (!dx || REDUCE.matches) return;
    c.animate([
      { transform: `translateX(${dx}px) scale(1,1)` },
      { transform: `translateX(${dx * 0.5}px) scale(1.5,0.8)`, offset: 0.4 },
      { transform: `translateX(${-dx * 0.06}px) scale(0.92,1.07)`, offset: 0.78 },
      { transform: 'translateX(0) scale(1,1)' },
    ], { duration: 480, easing: 'cubic-bezier(.3,.6,.3,1)' });
    const icon = root.querySelector('.tab-on');
    if (icon) icon.animate([{ opacity: 0 }, { opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
  }

  /** Segmented controls (4 weeks · 12 weeks · All): the selected pill travels to the new choice the same way. */
  function segBlob(root, was) {
    if (REDUCE.matches) return;
    root.querySelectorAll('.seg-blob[data-seg]').forEach((c) => {
      const from = was[c.dataset.seg]; if (from == null) return; const dx = from - c.offsetLeft; if (Math.abs(dx) < 1) return;
      c.animate([
        { transform: `translateX(${dx}px) scale(1,1)` },
        { transform: `translateX(${dx * 0.5}px) scale(1.35,0.82)`, offset: 0.4 },
        { transform: `translateX(${-dx * 0.04}px) scale(0.95,1.05)`, offset: 0.78 },
        { transform: 'translateX(0) scale(1,1)' },
      ], { duration: 440, easing: 'cubic-bezier(.3,.6,.3,1)' });
      c.parentElement.querySelectorAll('[aria-pressed]').forEach((b) => b.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }));
    });
  }

  /** Sliders and pickers (minutes, effort, sport wheel, the calendar's selected day): when the value changes,
   *  each number glides from where it was to its new place and size instead of jumping. Items carry data-glide="key". */
  function glideSnap() {
    const m = {}; document.querySelectorAll('#screen [data-glide]').forEach((el) => {
      const r = el.getBoundingClientRect();
      m[el.dataset.glide] = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, fs: parseFloat(getComputedStyle(el).fontSize) || 0, op: getComputedStyle(el).opacity, html: el.outerHTML };
    }); return m;
  }
  const groupOf = (key) => key.split(':')[0];
  function glide(root, was) {
    if (REDUCE.matches) return; const k = App.SCALE || 1;
    const now = new Set(); const shift = {}; // average travel per group, so new and leaving items move the same way
    const els = [...root.querySelectorAll('[data-glide]')];
    const moves = els.map((el) => {
      now.add(el.dataset.glide); const o = was[el.dataset.glide]; if (!o) return null;
      const r = el.getBoundingClientRect(); const m = { dx: (o.cx - (r.left + r.width / 2)) / k, dy: (o.cy - (r.top + r.height / 2)) / k };
      const g = groupOf(el.dataset.glide); const sft = shift[g] || (shift[g] = { dx: 0, dy: 0, n: 0 }); sft.dx += m.dx; sft.dy += m.dy; sft.n++;
      return m;
    });
    const avg = (g) => { const t = shift[g]; return t && t.n ? { dx: t.dx / t.n, dy: t.dy / t.n } : { dx: 0, dy: 0 }; };
    els.forEach((el, i) => {
      const op = getComputedStyle(el).opacity; const m = moves[i];
      const word = /w$/.test(groupOf(el.dataset.glide)); // labels under a wheel swap: old out, then new in
      if (!m && word) { el.animate([{ opacity: 0 }, { opacity: op }], { duration: 200, delay: 110, easing: 'ease-out', fill: 'backwards' }); return; }
      if (!m) { // arriving: slide in from the side the others are coming from, small and faded
        const a = avg(groupOf(el.dataset.glide));
        el.animate([{ translate: `${a.dx}px ${a.dy}px`, scale: '0.7' }, { translate: '0 0', scale: '1' }], { duration: 360, easing: EASE, composite: 'add' });
        el.animate([{ opacity: 0 }, { opacity: op }], { duration: 300, easing: 'ease-out' });
        return;
      }
      const o = was[el.dataset.glide]; const fs = parseFloat(getComputedStyle(el).fontSize) || 0; const sc = fs && o.fs ? o.fs / fs : 1;
      if (Math.abs(m.dx) < 0.5 && Math.abs(m.dy) < 0.5 && Math.abs(sc - 1) < 0.01 && o.op === op) return;
      el.animate([{ translate: `${m.dx}px ${m.dy}px`, scale: `${sc}` }, { translate: '0 0', scale: '1' }], { duration: 360, easing: EASE, composite: 'add' });
      if (o.op !== op) el.animate([{ opacity: o.op }, { opacity: op }], { duration: 300, easing: 'ease-out' });
    });
    // leaving: a copy keeps going the same way and fades out
    Object.keys(was).forEach((key) => {
      if (now.has(key)) return; const g = groupOf(key);
      const host = els.find((el) => groupOf(el.dataset.glide) === g); if (!host) return;
      const tmp = document.createElement('div'); tmp.innerHTML = was[key].html; const gh = tmp.firstElementChild; if (!gh) return;
      gh.removeAttribute('data-glide'); gh.removeAttribute('data-act'); gh.removeAttribute('id'); gh.setAttribute('aria-hidden', 'true'); gh.style.pointerEvents = 'none';
      host.parentElement.appendChild(gh);
      const a = avg(g);
      if (/w$/.test(g)) { const fa = gh.animate([{ opacity: was[key].op }, { opacity: 0 }], { duration: 110, easing: 'ease-in', fill: 'forwards' }); fa.onfinish = () => gh.remove(); return; }
      const an = gh.animate([{ translate: '0 0', scale: '1', opacity: was[key].op }, { translate: `${-a.dx}px ${-a.dy}px`, scale: '0.7', opacity: 0 }], { duration: 320, easing: EASE, fill: 'forwards', composite: 'add' });
      an.onfinish = () => gh.remove();
    });
  }

  /** Number wheels (readiness, effort, minutes, sport, adjust): the numbers follow the finger while dragging and
   *  step each time they pass one slot, so values roll by instead of jumping on release. Mouse wheel and trackpad
   *  step at a steady pace. Register with App.wheel(key, { axis, step, move(n) → changed? }) and mark the area data-wheel="key". */
  const WHEELS = {}; let wd = null, wheelSuppress = 0, wheelAcc = 0, wheelAt = 0;
  App.wheel = (key, opts) => { WHEELS[key] = opts; };
  const wheelEl = (key) => document.querySelector(`#screen [data-wheel="${key}"]`);
  const setOffset = (key, off, axis) => { const el = wheelEl(key); if (el) el.querySelectorAll('[data-glide]').forEach((g) => { if (/w:/.test(g.dataset.glide)) return; g.style.translate = axis === 'y' ? `0 ${off}px` : `${off}px 0`; }); };
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest && e.target.closest('#screen [data-wheel]'); if (!el || !WHEELS[el.dataset.wheel]) return;
    const o = WHEELS[el.dataset.wheel]; wd = { key: el.dataset.wheel, o, p0: o.axis === 'y' ? e.clientY : e.clientX, id: e.pointerId, moved: false, off: 0 };
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!wd || e.pointerId !== wd.id) return;
    const k = App.SCALE || 1; let d = ((wd.o.axis === 'y' ? e.clientY : e.clientX) - wd.p0) / k;
    if (Math.abs(d) > 4) wd.moved = true; if (!wd.moved) return;
    const step = wd.o.step || 44;
    while (Math.abs(d) >= step) {
      const n = d < 0 ? 1 : -1; if (!wd.o.move(n)) break; // at either end: stop stepping, keep the rubber band
      wd.p0 += -n * step * k; d += n * step;
    }
    const edge = Math.abs(d) >= step; wd.off = edge ? Math.sign(d) * (step * 0.6 + (Math.abs(d) - step) * 0.2) : d;
    setOffset(wd.key, wd.off, wd.o.axis);
  }, true);
  const wheelEnd = (e) => {
    if (!wd || (e && e.pointerId !== wd.id)) return; const w = wd; wd = null;
    if (w.moved) wheelSuppress = Date.now();
    const el = wheelEl(w.key); if (!el) return;
    el.querySelectorAll('[data-glide]').forEach((g) => {
      const from = g.style.translate; g.style.translate = '';
      if (from && !REDUCE.matches) g.animate([{ translate: from }, { translate: '0 0' }], { duration: 300, easing: EASE, composite: 'add' });
    });
  };
  document.addEventListener('pointerup', wheelEnd, true); document.addEventListener('pointercancel', wheelEnd, true);
  document.addEventListener('click', (e) => { if (Date.now() - wheelSuppress < 300 && e.target.closest('[data-wheel]')) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.addEventListener('wheel', (e) => {
    const el = e.target.closest && e.target.closest('#screen [data-wheel]'); if (!el || !WHEELS[el.dataset.wheel]) return;
    if (WHEELS[el.dataset.wheel].scrolls && Math.abs(e.deltaY) > Math.abs(e.deltaX)) return; // on a scrolling form, up and down moves the page
    e.preventDefault(); e.stopPropagation(); const o = WHEELS[el.dataset.wheel];
    wheelAcc += Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(wheelAcc) < 40 || Date.now() - wheelAt < 110) return; // one step per notch, at a readable pace
    o.move(wheelAcc > 0 ? 1 : -1); wheelAcc = 0; wheelAt = Date.now();
  }, { passive: false, capture: true });

  /** Smooth scrolling on every page: the mouse wheel eases toward where it's heading instead of jumping, and pages
   *  can be dragged with the mouse like a finger, carrying on with momentum after release. */
  const NO_DRAG = '[data-wheel],[data-chart],[data-grab],[data-hold],input,textarea,select,[contenteditable],.cal-strip,[data-swipe],.adj-picker,#ob-picker,#ob-wheel';
  const glideScroll = new WeakMap();
  const scrollState = (sc) => { let st = glideScroll.get(sc); if (!st) { st = { target: sc.scrollTop, raf: 0 }; glideScroll.set(sc, st); } return st; };
  const stopGlide = (sc) => { const st = glideScroll.get(sc); if (st && st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; } }; App.stopScroll = stopGlide;
  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey || REDUCE.matches || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const sc = e.target.closest && e.target.closest('#screen .scroll'); if (!sc || e.target.closest('#ob-wheel,#ob-picker')) return;
    const max = sc.scrollHeight - sc.clientHeight; if (max <= 0) return;
    e.preventDefault();
    const st = scrollState(sc); if (!st.raf) st.target = sc.scrollTop;
    st.target = Math.max(0, Math.min(max, st.target + (e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY)));
    if (st.raf) return;
    const tick = () => {
      const d = st.target - sc.scrollTop;
      if (!sc.isConnected || Math.abs(d) < 0.6) { if (sc.isConnected) sc.scrollTop = st.target; st.raf = 0; return; }
      sc.scrollTop += d * 0.18; st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
  }, { passive: false, capture: true });
  let mDrag = null, mDraggedAt = 0;
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || REDUCE.matches) return;
    const sc = e.target.closest && e.target.closest('#screen .scroll'); if (!sc || e.target.closest(NO_DRAG)) return;
    if (sc.scrollHeight - sc.clientHeight <= 0) return;
    stopGlide(sc); if (mDrag && mDrag.raf) cancelAnimationFrame(mDrag.raf);
    mDrag = { sc, y: e.clientY, top: sc.scrollTop, moved: false, id: e.pointerId, v: 0, lastY: e.clientY, lastT: performance.now() };
  }, true);
  document.addEventListener('pointermove', (e) => {
    if (!mDrag || mDrag.up || e.pointerId !== mDrag.id) return; const k = App.SCALE || 1; const dy = (e.clientY - mDrag.y) / k;
    if (!mDrag.moved && Math.abs(dy) > 6) { mDrag.moved = true; try { mDrag.sc.setPointerCapture(e.pointerId); } catch (_) {} }
    if (!mDrag.moved) return;
    mDrag.sc.scrollTop = mDrag.top - dy;
    const now = performance.now(), dt = Math.max(1, now - mDrag.lastT);
    mDrag.v = 0.7 * mDrag.v + 0.3 * (-(e.clientY - mDrag.lastY) / k / dt); mDrag.lastY = e.clientY; mDrag.lastT = now;
  }, true);
  const endDrag = () => {
    if (!mDrag || mDrag.up) return; const d = mDrag; if (!d.moved) { mDrag = null; return; } d.up = true;
    mDraggedAt = Date.now(); if (performance.now() - d.lastT > 80) d.v = 0;
    let v = d.v * 16, last = performance.now(); // px per frame, decaying like a flick on a phone
    const coast = (now) => { const f = (now - last) / 16; last = now; v *= Math.pow(0.95, f); d.sc.scrollTop += v * f; if (Math.abs(v) > 0.2 && d.sc.isConnected && mDrag === d) d.raf = requestAnimationFrame(coast); else if (mDrag === d) mDrag = null; };
    d.raf = requestAnimationFrame(coast);
  };
  document.addEventListener('pointerup', endDrag, true); document.addEventListener('pointercancel', endDrag, true);
  document.addEventListener('click', (e) => { if (Date.now() - mDraggedAt < 250) { e.stopPropagation(); e.preventDefault(); } }, true);

  // ---------- card → page morph ----------
  // Tapping a card opens it into its page like an iOS app opening from its icon (see morph() below).
  let stopMorph = null; // finishes a morph still running when another navigation starts
  const lerp = (a, b, p) => a + (b - a) * p;
  const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const deviceBox = () => document.querySelector('.device').getBoundingClientRect();
  function layoutRect(r) { const d = deviceBox(), k = App.SCALE; return { x: (r.left - d.left) / k, y: (r.top - d.top) / k, w: r.width / k, h: r.height / k }; }
  /** A tapped element counts as a card when it's large and rounded but not pill-shaped (the whole-card buttons). */
  function cardFrom(el) {
    if (!el || REDUCE.matches || !el.isConnected) return null;
    const r = layoutRect(el.getBoundingClientRect());
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const opted = el.dataset.morphColor || el.dataset.morphStyle; // round buttons that open a page (Adjust today, chat) opt in
    if (!opted && (r.w < 150 || r.h < 56 || radius < 14 || radius >= r.h / 2 - 2)) return null; // big, rounded, but not a pill button
    let container = el; // an empty full-size button sits on top of the card's visible content
    if (!el.textContent.trim() && el.parentElement) { const pr = layoutRect(el.parentElement.getBoundingClientRect()); if (Math.abs(pr.w - r.w) < 2 && Math.abs(pr.h - r.h) < 2) container = el.parentElement; }
    return { container, rect: r, radius, key: { act: el.dataset.act, arg: el.dataset.arg == null ? null : el.dataset.arg } };
  }
  function findCard(root, key) {
    const el = [...root.querySelectorAll(`[data-act="${CSS.escape(key.act)}"]`)].find((b) => (b.dataset.arg == null ? null : b.dataset.arg) === key.arg);
    return el ? cardFrom(el) : null;
  }
  const isLeaf = (n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
  function textBox(n) { const rg = document.createRange(); rg.selectNodeContents(n); return layoutRect(rg.getBoundingClientRect()); }
  function leaves(root, within) {
    return [...root.querySelectorAll('*')].filter((n) => isLeaf(n) && !n.closest(CHROME) && getComputedStyle(n).visibility !== 'hidden')
      .map((n) => ({ n, text: n.textContent.trim(), box: textBox(n), cs: getComputedStyle(n) }))
      .filter((l) => l.box.w > 0 && (!within || (l.box.y < 844 && l.box.y + l.box.h > 0)));
  }
  function floatText(l, layer) {
    const t = document.createElement('div'); t.textContent = l.text;
    Object.assign(t.style, { position: 'absolute', left: `${l.box.x}px`, top: `${l.box.y}px`, whiteSpace: 'nowrap', margin: 0, fontFamily: l.cs.fontFamily, fontSize: l.cs.fontSize, fontWeight: l.cs.fontWeight, color: l.cs.color, letterSpacing: l.cs.letterSpacing, lineHeight: `${l.box.h}px` });
    layer.appendChild(t); return t;
  }
  // Liquid outline (same model as lab/blob.html): points on rays from the card's centre start on the card's
  // own rounded outline and grow straight out, right side first, left following. A few round bulges swell
  // out of the edge mid-way and merge again as the page fills. Each point is a heavily damped spring with
  // surface tension to its neighbours, so the edge stays smooth and never bounces.
  const LIQ = { N: 120, SPREAD: 260, LAG: 40, K: 900, ZETA: 0.95, TENSION: 90 };
  const easeIO = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }; // slow in, fast middle, slow out
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  function rectRay(a, w, h, rad) { // distance from a rounded rect's centre to its edge along angle a
    const c = Math.cos(a), s = Math.sin(a), hw = w / 2, hh = h / 2, kx = hw - rad, ky = hh - rad;
    let lo = 0, hi = Math.hypot(hw, hh) + 1;
    for (let i = 0; i < 26; i++) {
      const m = (lo + hi) / 2, x = Math.abs(c * m), y = Math.abs(s * m);
      const inside = x <= hw && y <= hh && Math.hypot(Math.max(x - kx, 0), Math.max(y - ky, 0)) <= rad;
      inside ? lo = m : hi = m;
    }
    return lo;
  }
  function liquid(r0, radius, keyStr, reverse, delay = 0) {
    const cx = r0.x + r0.w / 2, cy = r0.y + r0.h / 2;
    const far = Math.max(...[[0, 0], [390, 0], [0, 844], [390, 844]].map(([x, y]) => Math.hypot(x - cx, y - cy))) + 24;
    let seed = [...keyStr].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 2147483647, 7) || 7;
    const rng = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const off = rng() * Math.PI * 2;
    const lobes = Array.from({ length: 5 }, (_, i) => {
      const c = off + (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.5, facing = (1 + Math.cos(c)) / 2;
      return { c, w: 0.42 + rng() * 0.2, amp: 0.12 + 0.16 * facing + rng() * 0.05 };
    });
    const pts = Array.from({ length: LIQ.N }, (_, i) => {
      const a = (i / LIQ.N) * Math.PI * 2, rc = rectRay(a, r0.w, r0.h, radius);
      return { a, rc, r: reverse ? far : rc, v: 0, facing: (1 + Math.cos(a)) / 2 };
    });
    const target = (p, t) => {
      const local = (t - delay - LIQ.LAG * (reverse ? p.facing : 1 - p.facing)) / LIQ.SPREAD; // open: right leads · close: left leads back
      const g = reverse ? 1 - easeIO(local) : easeIO(local);
      const env = Math.sin(Math.PI * Math.min(1, Math.max(0, local * 1.15)));
      let bump = 0; for (const l of lobes) { const x = angDiff(p.a, l.c) / l.w; bump += l.amp * Math.exp(-x * x); }
      const base = p.rc + (far - p.rc) * g;
      return base * (1 + bump * env * Math.min(1, 220 / base)); // bulges stay circle-sized, not screen-sized
    };
    let clock = 0;
    const step = (dt) => {
      const acc = new Array(LIQ.N), c = 2 * LIQ.ZETA * Math.sqrt(LIQ.K);
      for (let i = 0; i < LIQ.N; i++) {
        const p = pts[i], pr = pts[(i + LIQ.N - 1) % LIQ.N], nx = pts[(i + 1) % LIQ.N];
        acc[i] = LIQ.TENSION * (pr.r + nx.r - 2 * p.r) - LIQ.K * (p.r - target(p, clock * 1000)) - c * p.v;
      }
      for (let i = 0; i < LIQ.N; i++) { pts[i].v += acc[i] * dt; pts[i].r += pts[i].v * dt; }
      clock += dt;
    };
    return {
      advance(ms) { const n = Math.max(1, Math.ceil(ms / 2)); for (let i = 0; i < n; i++) step(ms / 1000 / n); },
      path() {
        const xy = pts.map((p) => [cx + Math.cos(p.a) * p.r, cy + Math.sin(p.a) * p.r]); const f = (v) => v.toFixed(1); const N = LIQ.N;
        let d = `M${f(xy[0][0])} ${f(xy[0][1])}`;
        for (let i = 0; i < N; i++) {
          const p0 = xy[(i + N - 1) % N], p1 = xy[i], p2 = xy[(i + 1) % N], p3 = xy[(i + 2) % N];
          d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
        }
        return `path('${d}Z')`;
      },
    };
  }
  /** Card → page, in four quick beats (≈0.47 s), each slow-fast-slow:
   *  1. everything on the card (words, chips, picture) fades away, leaving the card solid black (0–80 ms);
   *  2. the black card expands as the liquid outline until it fills the screen (60–360 ms);
   *  3. the black turns to the page's white (310–390 ms);
   *  4. the page's content fades in (370–460 ms).
   *  Back, page → card, mirrors that order:
   *  1. the page's content fades out, leaving it plain white (0–80 ms);
   *  2. the white page collapses as the liquid outline into the card's shape (60–360 ms);
   *  3. the white card turns black (340–420 ms);
   *  4. the card's own content fades back in (400–490 ms). */
  const OPEN = { TEXT: 50, GROW: 40, WHITE: 300, WHITE_D: 70, CONTENT: 350, CONTENT_D: 50, END: 420 };
  const CLOSE = { CONTENT: 50, SHRINK: 40, BLACK: 320, BLACK_D: 70, CARD: 380, CARD_D: 50, END: 440 };
  /*  Progress cards (data-morph-style="slide") open differently: the page is already inside the growing outline,
   *  the card's name and big number travel to their places on the page, the rest of the top of the page slides
   *  up into place with them, and only the detail card at the bottom fades in. */
  const SLIDE = { TEXT: 50, MOVE: 30, SEL: 300, SEL_D: 100, END: 420, RISE: 28 };
  function morph(ghost, fresh, nav) {
    const reverse = nav.type === 'pop';
    const oldS = ghost.firstElementChild, newS = fresh.firstElementChild;
    const card = reverse ? findCard(newS, nav.morph.key) : nav.morph;
    if (!oldS || !newS || !card || card.rect.y > 844 || card.rect.y + card.rect.h < 0) { slide(ghost, fresh, nav); return; }
    const page = reverse ? oldS : newS, pageWrap = reverse ? ghost : fresh; const W = 390, H = 844; const r0 = card.rect;
    const slideMode = card.container.dataset.morphStyle === 'slide';
    pageWrap.style.background = getComputedStyle(page).background; // the white the card fades to
    const layer = document.createElement('div'); layer.className = 'morph-layer';
    document.querySelector('.device').appendChild(layer);
    const box = (el) => Object.assign(el.style, { position: 'absolute', left: `${r0.x}px`, top: `${r0.y}px`, width: `${r0.w}px`, height: `${r0.h}px`, transformOrigin: '50% 50%' });
    // the card as a solid colour: black for dark cards, the card's own light tone for light ones
    const ink = leaves(card.container, false).map((l) => l.cs.color.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number))[0] || [255, 255, 255];
    const darkCard = ink[0] * 0.299 + ink[1] * 0.587 + ink[2] * 0.114 > 140; // light words → dark card
    const bg = getComputedStyle(card.container).backgroundColor; const solidBg = bg && !/rgba\(.*,\s*0\)$|transparent/.test(bg);
    const surf = document.createElement('div');
    surf.style.cssText = `position:absolute;left:0;top:0;width:390px;height:844px;background:${card.container.dataset.morphColor || (solidBg ? bg : darkCard ? '#161616' : '#ebe7e1')}`;
    if (!slideMode) layer.appendChild(surf); // slide style: the page itself (its own gradient) grows out of the card
    // slide style: words on both the card and the page (name, big number) travel between their two places
    const travel = []; const hidden = [];
    if (slideMode) {
      const pageLeaves = leaves(page, true); const used = new Set();
      leaves(card.container, false).forEach((c) => {
        const m = pageLeaves.find((q) => !used.has(q) && q.text === c.text); if (!m) return; used.add(m);
        hidden.push(c.n, m.n); c.n.style.visibility = 'hidden'; m.n.style.visibility = 'hidden';
        travel.push({ c, m });
      });
    }
    // the card as it looks (picture, words, chips), laid on top so it can fade away to the solid card first
    const words = card.container.cloneNode(true); words.removeAttribute('data-act'); words.setAttribute('aria-hidden', 'true'); box(words);
    Object.assign(words.style, { margin: 0, boxShadow: 'none', border: 'none', borderRadius: `${card.radius}px`, overflow: 'hidden', visibility: 'visible' });
    layer.appendChild(words);
    card.container.style.visibility = 'hidden';
    const floats = travel.map(({ c, m }) => { const el = floatText(c, layer); el.style.zIndex = 2; return { el, c, m, fc: parseFloat(c.cs.fontSize), fm: parseFloat(m.cs.fontSize) }; });
    const CHROME_ISH = `${CHROME},.pg-bg,.pg-sel,style,.status-bar,.statusbar`;
    const risers = slideMode ? [...page.children].filter((n) => !n.matches(CHROME_ISH) && !/status/.test(n.className)) : [];
    const sels = slideMode ? [...page.querySelectorAll('.pg-sel')] : [];
    const anims = [];
    const under = reverse ? newS : oldS; // the page behind dims a touch while the card is open
    anims.push(under.animate(reverse ? [{ filter: 'brightness(.94)' }, { filter: 'brightness(1)' }] : [{ filter: 'brightness(1)' }, { filter: 'brightness(.94)' }], { duration: slideMode ? SLIDE.END : reverse ? CLOSE.END : OPEN.END, easing: 'ease-out', fill: 'both' }));
    if (App.MOTION_SLOW) layer.parentElement.getAnimations({ subtree: true }).forEach((x) => { x.playbackRate = 1 / App.MOTION_SLOW; });
    App._sliding = true;
    const shape = liquid(r0, card.radius, `${card.key.act}|${card.key.arg}`, reverse, slideMode ? SLIDE.MOVE : reverse ? CLOSE.SHRINK : OPEN.GROW);
    let t = 0, last = performance.now(), raf = 0, done = false;
    const moveSpan = LIQ.LAG + LIQ.SPREAD;
    const paintSlide = () => {
      const f = reverse ? null : t;
      // 0 → 1 as the card becomes the page (forward), 1 → 0 as it closes (back)
      const k = reverse ? 1 - easeIO((t - SLIDE.MOVE) / moveSpan) : easeIO((t - SLIDE.MOVE) / moveSpan);
      floats.forEach(({ el, c, m, fc, fm }) => {
        el.style.left = `${lerp(c.box.x, m.box.x, k).toFixed(2)}px`; el.style.top = `${lerp(c.box.y, m.box.y, k).toFixed(2)}px`;
        el.style.fontSize = `${lerp(fc, fm, k).toFixed(2)}px`; el.style.lineHeight = `${lerp(c.box.h, m.box.h, k).toFixed(2)}px`;
        el.style.color = `color-mix(in srgb, ${m.cs.color} ${(k * 100).toFixed(1)}%, ${c.cs.color})`;
      });
      const rise = `translateY(${(SLIDE.RISE * (1 - k)).toFixed(2)}px)`, ro = (reverse ? 1 - smooth(t / 90) : smooth((k - 0.35) / 0.55)).toFixed(3);
      risers.forEach((n) => { n.style.transform = rise; n.style.opacity = ro; });
      if (reverse) {
        sels.forEach((n) => { n.style.opacity = (1 - smooth(t / SLIDE.TEXT)).toFixed(3); });
        words.style.opacity = smooth((t - (SLIDE.END - 70)) / 60).toFixed(3);
        return;
      }
      words.style.opacity = (1 - smooth(f / SLIDE.TEXT)).toFixed(3);
      sels.forEach((n) => { n.style.opacity = smooth((f - SLIDE.SEL) / SLIDE.SEL_D).toFixed(3); });
    };
    const paint = () => {
      const clip = shape.path(); pageWrap.style.clipPath = clip; surf.style.clipPath = clip;
      if (slideMode) { paintSlide(); return; }
      if (reverse) {
        page.style.opacity = (1 - smooth(t / CLOSE.CONTENT)).toFixed(3);
        surf.style.opacity = smooth((t - CLOSE.BLACK) / CLOSE.BLACK_D).toFixed(3);
        words.style.opacity = smooth((t - CLOSE.CARD) / CLOSE.CARD_D).toFixed(3);
        return;
      }
      words.style.opacity = (1 - smooth(t / OPEN.TEXT)).toFixed(3);
      surf.style.opacity = (1 - smooth((t - OPEN.WHITE) / OPEN.WHITE_D)).toFixed(3);
      page.style.opacity = smooth((t - OPEN.CONTENT) / OPEN.CONTENT_D).toFixed(3);
    };
    const frame = (now) => {
      if (done) return;
      const dt = Math.min(34, now - last) / (App.MOTION_SLOW || 1); last = now; // MOTION_SLOW: dev-only slow motion
      t += dt; shape.advance(dt); paint();
      if (t < (slideMode ? SLIDE.END : reverse ? CLOSE.END : OPEN.END)) { raf = requestAnimationFrame(frame); return; }
      finish();
    };
    const finish = () => {
      if (done) return; done = true; cancelAnimationFrame(raf); if (stopMorph === finish) stopMorph = null;
      pageWrap.style.clipPath = ''; pageWrap.style.background = ''; page.style.opacity = ''; card.container.style.visibility = '';
      hidden.forEach((n) => { n.style.visibility = ''; }); risers.forEach((n) => { n.style.transform = ''; n.style.opacity = ''; }); sels.forEach((n) => { n.style.opacity = ''; });
      layer.remove(); ghost.remove();
      anims.forEach((a) => a.cancel());
      App._sliding = !!document.querySelector('.screen-ghost');
    };
    stopMorph = finish;
    App._morphAt = (ms) => { cancelAnimationFrame(raf); document.querySelector('.device').getAnimations({ subtree: true }).forEach((x) => { x.pause(); x.currentTime = ms; }); while (t < ms) { const d = Math.min(8, ms - t); t += d; shape.advance(d); } paint(); }; // dev: freeze at a time
    paint(); raf = requestAnimationFrame(frame); // first frame right away, so the card answers the tap immediately
  }

  // ---------- sheets ----------
  // Pop-up sheets rise from the bottom while the dim behind them fades in, and sink back down when closed.
  let overlayCount = 0, closing = false;
  const sheetParts = (wrap) => [...wrap.children].map((el) => {
    const full = el.offsetWidth >= 389 && el.offsetHeight >= 843 && el.offsetTop <= 0;
    return { el, kind: full ? 'dim' : el.offsetTop + el.offsetHeight >= 800 ? 'bottom' : 'float' };
  });
  function sheetIn(wrap) {
    if (!wrap || REDUCE.matches) return;
    sheetParts(wrap).forEach(({ el, kind }) => {
      if (kind === 'dim') el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
      else if (kind === 'bottom') el.animate([{ transform: `translateY(${844 - el.offsetTop}px)` }, { transform: 'translateY(0)' }], { duration: 420, easing: EASE });
      else el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 260, easing: EASE });
    });
  }
  function sheetOut(wraps, then) {
    wraps = wraps.filter(Boolean); if (closing) return; if (!wraps.length || REDUCE.matches) { then(); return; }
    closing = true; const all = [];
    wraps.forEach((w) => { w.style.pointerEvents = 'none'; sheetParts(w).forEach(({ el, kind }) => {
      const o = { duration: 260, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' };
      all.push((kind === 'dim' ? el.animate([{ opacity: 1 }, { opacity: 0 }], o) : kind === 'bottom' ? el.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${844 - el.offsetTop}px)` }], o) : el.animate([{ opacity: 1 }, { opacity: 0 }], o)).finished);
    }); });
    Promise.all(all).catch(() => {}).then(() => { closing = false; overlayCount = Math.max(0, overlayCount - wraps.length); then(); });
  }
  App.closeAll = (then) => sheetOut([...document.querySelectorAll('#overlay > .sheet-wrap')], () => { App.overlays = []; if (then) then(); else App.render(); });

  /** Swipe between steps: on a page marked .swipe-steps, a sideways swipe presses Back or Next. */
  const NO_SWIPE = 'input,textarea,select,[data-wheel],.cal-strip,[data-swipe],#ob-picker,.adj-picker,[data-chart]';
  let sw = null, swipedAt = 0;
  document.addEventListener('pointerdown', (e) => {
    const pg = e.target.closest && e.target.closest('#screen .swipe-steps'); if (!pg || e.target.closest(NO_SWIPE)) { sw = null; return; }
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }, true);
  document.addEventListener('pointerup', (e) => {
    if (!sw || e.pointerId !== sw.id) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y; sw = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy) || App._sliding) return;
    const btn = document.querySelector(dx < 0 ? '#screen [data-step-next]' : '#screen [data-step-back]');
    if (!btn || btn.disabled) return;
    swipedAt = Date.now(); btn.click();
  }, true);
  document.addEventListener('click', (e) => { if (Date.now() - swipedAt < 250 && !e.target.closest('[data-step-next],[data-step-back]')) { e.stopPropagation(); e.preventDefault(); } }, true);

  // ---------- render ----------
  const scrollMemo = {};
  // Units: plans are stored in kg; with "lb" chosen, every weight on screen is shown in pounds (rounded to 5 lb like plates).
  const lb = (kg) => { const v = kg * 2.20462; return v >= 4 ? Math.round(v / 5) * 5 : Math.round(v); };
  const NUM_KG = /(\d+(?:\.\d+)?)(\s*)kg\b/g;
  App.lb = lb;
  function toLb(root) {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const nodes = []; while (tw.nextNode()) nodes.push(tw.currentNode);
    nodes.forEach((n) => {
      const t = n.nodeValue; if (!/kg/.test(t)) return;
      if (/^\s*kg\s*$/.test(t)) { // a unit set apart from its number ("100" "kg")
        const host = n.parentElement; const num = (el) => el && /^\s*\d+(\.\d+)?\s*$/.test(el.textContent);
        let prev = host && host.previousElementSibling; // the number sits just before the unit, or before the unit's wrapper
        if (!num(prev) && host && host.parentElement && !host.previousElementSibling) prev = host.parentElement.previousElementSibling;
        if (prev && /^\s*\d+(\.\d+)?\s*$/.test(prev.textContent) && !prev.dataset.lb) { prev.textContent = String(lb(+prev.textContent)); prev.dataset.lb = '1'; }
        n.nodeValue = t.replace('kg', 'lb'); return;
      }
      n.nodeValue = t.replace(NUM_KG, (m, num, sp) => `${lb(+num)}${sp}lb`).replace(/\(kg\)/g, '(lb)').replace(/\bkg\b/g, 'lb');
    });
  }
  // the loader's status line steps through the work being done (system status, not instructions)
  const BUILD_LINES = ['Reading your answers…', 'Placing your game days…', 'Choosing your lifts…', 'Setting your weights…', 'Building your first week…'];
  let blTimer = null;
  function buildLines(root) {
    const el = root.querySelector('.bl-line'); if (!el) return;
    if (blTimer) return; let i = App._blIndex || 0;
    const tick = () => {
      const cur = document.querySelector('#screen .bl-line'); if (!cur) { clearInterval(blTimer); blTimer = null; App._blIndex = 0; return; }
      i = (i + 1) % BUILD_LINES.length; App._blIndex = i; cur.textContent = BUILD_LINES[i];
      cur.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
    };
    el.textContent = BUILD_LINES[i]; blTimer = setInterval(tick, 900);
  }
  App.render = function (navigated) {
    let screenEl = document.getElementById('screen');
    const nav = navigated ? App._nav : null; App._nav = null;
    // remember scroll positions of named scroll areas (before the page becomes the outgoing ghost)
    document.querySelectorAll('[data-scroll]').forEach((el) => { if (el.closest('.screen-ghost')) return; scrollMemo[el.dataset.scrollKey || el.dataset.scroll] = el.scrollTop; });
    const segWas = {}; document.querySelectorAll('#screen .seg-blob[data-seg]').forEach((el) => { segWas[el.dataset.seg] = el.offsetLeft; });
    const glideWas = nav ? null : glideSnap();
    let ghost = null;
    if (nav && !REDUCE.matches && screenEl.firstElementChild) {
      // keep the outgoing page on screen (scroll intact) while the new one slides in
      if (stopMorph) stopMorph();
      document.querySelectorAll('.screen-ghost').forEach((g) => g.remove());
      ghost = screenEl; ghost.removeAttribute('id'); ghost.classList.add('screen-ghost'); ghost.setAttribute('aria-hidden', 'true'); ghost.inert = true;
      const fresh = document.createElement('div'); fresh.className = 'layer'; fresh.id = 'screen';
      if (nav.type === 'pop' || nav.type === 'down') ghost.before(fresh); else ghost.after(fresh);
      screenEl = fresh;
    }
    const overlayEl = document.getElementById('overlay');
    const r = top();
    const key = `${App.routes.length}:${r.name}:`; // scroll memory per stack position, survives param changes
    const def = App.screens[r.name];
    screenEl.innerHTML = def ? def.render(r.params, App.s) : missing(r.name);
    if (navigated) Object.keys(scrollMemo).forEach((k) => { if (parseInt(k, 10) >= App.routes.length && !k.startsWith(key)) delete scrollMemo[k]; });
    screenEl.querySelectorAll('[data-scroll]').forEach((el) => { const k = key + el.dataset.scroll; el.dataset.scrollKey = k; if (scrollMemo[k] != null) el.scrollTop = scrollMemo[k]; });
    overlayEl.innerHTML = App.overlays.map((o) => { const d = App.overlaysDef[o.name]; return `<div class="sheet-wrap">${d ? d.render(o.params, App.s) : missing(o.name)}</div>`; }).join('');
    overlayEl.classList.toggle('open', App.overlays.length > 0);
    if (App.overlays.length > overlayCount) sheetIn(overlayEl.lastElementChild); overlayCount = App.overlays.length;
    if (def && def.onMount) def.onMount(screenEl, r.params);
    if (ghost) (nav.morph ? morph : slide)(ghost, screenEl, nav);
    blob(screenEl); if (!ghost) segBlob(screenEl, segWas); if (glideWas) glide(screenEl, glideWas);
    App.overlays.forEach((o) => { const d = App.overlaysDef[o.name]; if (d && d.onMount) d.onMount(overlayEl, o.params); });
    buildLines(screenEl);
    if (App.s.profile && App.s.profile.units === 'lb') { toLb(screenEl); toLb(overlayEl); }
    const dev = document.getElementById('dev-route');
    if (dev) dev.textContent = App.routes.map((x) => x.name).join(' › ') + (App.overlays.length ? ' + ' + App.overlays.map((o) => o.name).join(' + ') : '');
  };
  function missing(name) {
    return `<div class="screen"><p class="abs" style="left:24px;top:120px;font-size:17px;color:#55524c">Screen “${name}” not built</p>
      <button class="tap abs" data-act="back" style="left:24px;top:160px;font-size:17px;text-decoration:underline">Back</button></div>`;
  }

  // ---------- toast ----------
  let toastTimer = null;
  App.toast = function (text, opts = {}) {
    App._toast = { text, undo: opts.undo || null, id: Date.now() };
    clearTimeout(toastTimer);
    App.renderToast();
    toastTimer = setTimeout(() => { App._toast = null; App.renderToast(); }, opts.duration || 5000);
  };
  App.renderToast = function () {
    const host = document.getElementById('toast-host');
    host.innerHTML = App._toast && window.UI ? UI.toast(App._toast.text, !!App._toast.undo) : '';
  };
  App.act('toast-undo', () => { const t = App._toast; App._toast = null; App.renderToast(); if (t && t.undo) t.undo(); });

  // ---------- events ----------
  let pointerDown = false;
  function bind() {
    const phone = document.getElementById('phone');
    // Don't re-render live screens mid-tap, or the press lands on a replaced node and the click is lost.
    phone.addEventListener('pointerdown', () => { pointerDown = true; }, true);
    window.addEventListener('pointerup', () => setTimeout(() => { pointerDown = false; }, 0), true);
    window.addEventListener('pointercancel', () => { pointerDown = false; }, true);
    phone.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-act]');
      if (!el || !phone.contains(el) || el.hasAttribute('disabled')) return;
      const fn = App.actions[el.dataset.act];
      if (!fn) { console.warn('No action', el.dataset.act); return; }
      ev.preventDefault(); ev.stopPropagation();
      App._tap = el; // lets App.go see which card was opened
      try { fn(el.dataset.arg, el, ev); } finally { App._tap = null; }
    });
    const onInput = (ev) => {
      const el = ev.target.closest('[data-input]'); if (!el) return;
      const fn = App.inputs[el.dataset.input]; if (fn) fn(el.type === 'checkbox' ? el.checked : el.value, el, ev);
    };
    phone.addEventListener('input', onInput);
    phone.addEventListener('change', (ev) => { if (ev.target.matches('select,input[type=checkbox],input[type=radio]')) onInput(ev); });
    document.querySelectorAll('[data-scenario]').forEach((b) => b.addEventListener('click', () => { App.reset(b.dataset.scenario); App.render(true); }));
    setInterval(() => { const d = App.screens[top().name]; const live = (d && d.live) || App.overlays.some((o) => (App.overlaysDef[o.name] || {}).live); if (live && !pointerDown && !App._sliding && !(App._holdUntil > Date.now()) && !document.activeElement.matches('input,textarea')) App.render(); }, 1000);
  }

  // Generic actions usable from any screen
  App.act('back', () => App.back());
  App.act('close', () => App.close());
  App.act('go', (arg) => App.go(arg));
  App.act('tab', (arg) => App.tab(arg));
  App.act('open', (arg) => App.open(arg));
  App.act('noop', () => {});

  App.start = function () {
    App.load();
    if (QS.get('s')) App.reset(QS.get('s'));                 // ?s=scenario starts fresh in that scenario
    if (QS.get('r')) App.routes = [{ name: QS.get('r'), params: JSON.parse(QS.get('p') || '{}') }]; // ?r=route&p={json} jumps to a screen
    bind(); App.render(true);
  };
  window.App = App;
})();
