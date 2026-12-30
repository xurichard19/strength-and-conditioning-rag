/* Adjust today — page 07 frames 47–67.
 *   'adjust'       47 What's changed? (reasons + "Something else…" chat box)
 *   'adjust-flow'  params { reason: time|fatigue|sore|injury|equipment, step: input|loading|review, value, text }
 *                  48/52/56/60/64 input → 49/53/57/61/65 loading (auto-advance) → 50/54/58/62/66 review
 *                  "Use this version" replaces today's workout (original kept in days[iso].adjustment) → Today + Undo toast (51/55/59/63/67).
 */
(function () {
  const { esc } = UI;
  const F = App.fmt;
  const r25 = (w) => Math.round(w / 2.5) * 2.5;
  const r2 = (w) => Math.max(2, Math.round(w / 2) * 2);
  const round5 = (m) => Math.max(10, Math.round(m / 5) * 5);

  // ---------- shared pieces ----------
  /** Back chevron (Figma "Chevron right" rotated 180°, 8.4x17.6 at x24 y58) + 44px hotspot at 6.2,44.8 */
  const backBtn = (act = 'back', arg = '') => `
    <div class="abs" style="left:24px;top:58px;width:8.4px;height:17.6px;transform:rotate(180deg);pointer-events:none">
      <img src="assets/adjust/chevron-back.svg" alt="" style="position:absolute;left:-1.2px;top:-1.2px;width:11.26px;height:20px"></div>
    <button class="tap reset abs" data-act="${act}" data-arg="${arg}" aria-label="Back" style="left:6.2px;top:44.8px;width:44px;height:44px"></button>`;

  const STYLE = `<style>
    @keyframes adjSpin{to{transform:rotate(360deg)}}
    .adj-spin{animation:adjSpin 0.9s linear infinite}
    .adj-input{position:absolute;left:19px;top:15px;width:304px;height:24px;border:0;outline:0;background:transparent;font-size:17px;color:#161616;padding:0}
    .adj-input::placeholder{color:#8a867f}
    button.tap.adj-chip{height:32px;padding:0 12px;border-radius:16px;background:#f3f3f3;font-weight:500;font-size:13px;color:#161616;white-space:nowrap;display:flex;align-items:center}
    button.tap.adj-chip.on{background:#161616;color:#fff}
    .adj-something{position:absolute;left:19px;top:17px;width:320px;height:48px;border:0;outline:0;resize:none;background:transparent;font-size:17px;color:#161616;padding:0;line-height:21px}
    .adj-something::placeholder{color:#55524c}
  </style>`;

  const primaryBtn = (label, act, top, left = 84, width = 222, disabled = false, arg = '') =>
    `<button class="tap reset abs" data-act="${act}" data-arg="${esc(arg)}" style="left:${left}px;top:${top}px;width:${width}px;height:56px;border-radius:26px;background:#161616;color:#fff;font-weight:500;font-size:17px;text-align:center"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;

  // ---------- workout helpers ----------
  function mkEx(name, muscle, sets, reps, weight, extra = {}) {
    return Object.assign({
      id: App.newId('e'), name, muscle, note: '', swappedFrom: null,
      target: { sets, reps, weight }, last: null,
      sets: Array.from({ length: sets }, () => ({ weight, reps, rpe: null, done: false })),
    }, extra);
  }
  /** Copy of an exercise with a new prescription (sets rebuilt, not done). */
  function represcribe(e, sets, reps, weight, extra = {}) {
    const n = App.clone(e);
    n.target = { sets, reps, weight };
    n.sets = Array.from({ length: sets }, () => ({ weight, reps, rpe: null, done: false }));
    n.last = null;
    return Object.assign(n, extra);
  }
  const kgText = (w, pair) => (w == null ? '' : ` · ${pair ? '2 × ' : ''}${F.num(w)} kg`);
  const presc = (e) => (e.minutesOnly ? `${e.minutesOnly} min` : `${e.target.sets} × ${App.repsOf(e.name, e.target.reps)}${kgText(e.target.weight, e.pair)}`);
  const totalSets = (w) => w.exercises.reduce((n, e) => n + (e.minutesOnly ? 0 : e.target.sets), 0);
  function recomputeMinutes(orig, next) {
    const extra = next.exercises.reduce((n, e) => n + (e.minutesOnly || 0), 0);
    return round5(orig.minutes * totalSets(next) / Math.max(1, totalSets(orig)) + extra);
  }
  const has = (w, name) => w.exercises.some((e) => e.name === name);
  const lcName = (n) => (/^Romanian/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1));

  // ---------- transformations: each returns { workout, rows, summary, copy } ----------
  // rows: { name, value, note, kind: kept|changed|removed|added }

  function lessTime(w, minutes) {
    const perSet = w.minutes / Math.max(1, totalSets(w));
    let budget = Math.max(2, Math.floor(minutes / perSet) - 2); // ~2 sets' worth of time goes to warming up
    const out = App.clone(w); out.exercises = []; const rows = [];
    w.exercises.forEach((e, i) => {
      const orig = e.target.sets;
      let sets;
      if (i === 0) sets = Math.max(2, Math.min(orig, budget));
      else sets = budget >= 2 ? Math.min(orig, budget) : 0;
      budget -= sets;
      if (!sets) { rows.push({ name: e.name, value: presc(e), note: 'Removed', kind: 'removed' }); return; }
      const n = sets === orig ? App.clone(e) : represcribe(e, sets, e.target.reps, e.target.weight);
      out.exercises.push(n);
      rows.push({ name: e.name, value: presc(n), note: sets === orig ? 'Kept' : `Was ${orig} sets`, kind: sets === orig ? 'kept' : 'changed' });
    });
    out.minutes = minutes;
    const cut = rows.some((r) => r.kind !== 'kept');
    return {
      workout: out, rows,
      summary: { type: 'range', from: w.minutes, to: minutes, unit: 'min', right: 'Today only' },
      copy: {
        loading: [`Building your ${minutes}-min version…`, 'Keeping your main lift, trimming the rest.'],
        title: `Your ${minutes}-min version`,
        sub: cut ? 'We kept your main lift and cut the accessories.' : 'Everything still fits.',
        keep: `Keep the ${w.minutes}-min plan`,
        toast: `Today shortened to ${minutes} min`,
      },
    };
  }

  const TIRED = ['A little tired', 'Somewhat tired', 'Pretty tired', 'Very tired', 'Exhausted'];
  const TIRED_PCT = [5, 5, 10, 15, 20];
  function fatigue(w, level) {
    const pct = TIRED_PCT[level - 1];
    const out = App.clone(w); const rows = [];
    out.exercises = w.exercises.map((e, i) => {
      const wt = e.target.weight;
      if (wt == null) { rows.push({ name: e.name, value: presc(e), note: 'No change', kind: 'kept' }); return App.clone(e); }
      const nw = r25(wt * (1 - (i < 2 ? pct : pct / 2) / 100));
      const n = nw === wt ? App.clone(e) : represcribe(e, e.target.sets, e.target.reps, nw);
      rows.push({ name: e.name, value: presc(n), note: nw === wt ? 'No change' : `Was ${F.num(wt)} kg`, kind: nw === wt ? 'kept' : 'changed' });
      return n;
    });
    const first = w.exercises.find((e) => e.target.weight != null);
    const firstNew = first && out.exercises[w.exercises.indexOf(first)];
    return {
      workout: out, rows,
      summary: first ? { type: 'range', from: F.num(first.target.weight), to: F.num(firstNew.target.weight), unit: 'kg', right: 'Main lifts' }
        : { type: 'count', n: 0, unit: 'changes', right: 'Today only' },
      copy: {
        loading: ['Lowering today’s weights…', 'Same lifts, same sets, less load.'],
        title: 'A lighter session',
        sub: `Main lifts ${pct}% lighter, accessories a bit.`,
        keep: 'Keep the original plan',
        toast: 'Today’s weights lowered',
      },
    };
  }

  // Areas parsed from free text (sore + injury)
  function area(text, kind) {
    const t = (text || '').toLowerCase();
    if (/knee/.test(t)) return kind === 'sore' ? 'legs' : 'knee';
    if (/back|spine|lumbar/.test(t)) return 'back';
    if (/shoulder|chest|arm|elbow|neck/.test(t)) return 'shoulder';
    if (/leg|quad|hamstring|calf|calves|glute|hip|thigh/.test(t)) return kind === 'sore' ? 'legs' : 'knee';
    return 'general';
  }
  const SQUATS = ['Back squat', 'Front squat', 'Goblet squat', 'Hack squat', 'Leg press'];
  const LUNGES = ['Split squat', 'Walking lunge', 'Box jump'];
  const HINGES = ['Deadlift', 'Romanian deadlift'];

  const SORE = {
    legs: { hit: (e) => e.muscle === 'Legs', remove: LUNGES, mob: 'Hip mobility',
      loading: ['Working around sore legs…', 'Lighter legs, mobility added.'], title: 'Easier on your legs',
      sub: (w) => (w.exercises.some((e) => SQUATS.includes(e.name)) ? 'Lighter squats, no lunges, mobility added.' : 'Lighter legs, mobility added.'), toast: 'Adjusted for sore legs' },
    back: { hit: (e) => [...HINGES, ...SQUATS, 'Barbell row'].includes(e.name), remove: ['Box jump'], mob: 'Back mobility',
      loading: ['Working around a sore back…', 'Lighter hinges, mobility added.'], title: 'Easier on your back',
      sub: () => 'Lighter hinges and squats, mobility added.', toast: 'Adjusted for a sore back' },
    shoulder: { hit: (e) => ['Shoulders', 'Chest'].includes(e.muscle) || e.name === 'Pull-up', remove: ['Push press'], mob: 'Shoulder mobility',
      loading: ['Working around sore shoulders…', 'Lighter pressing, mobility added.'], title: 'Easier on your shoulders',
      sub: () => 'Lighter presses, mobility added.', toast: 'Adjusted for sore shoulders' },
    general: { hit: () => true, remove: ['Box jump'], mob: 'Mobility flow',
      loading: ['Working around the soreness…', 'Lighter lifts, mobility added.'], title: 'An easier session',
      sub: () => 'Lighter lifts, mobility added.', toast: 'Adjusted for soreness' },
  };
  function sore(w, text) {
    const cfg = SORE[area(text, 'sore')];
    const out = App.clone(w); out.exercises = []; const rows = [];
    let firstHit = true;
    w.exercises.forEach((e) => {
      if (cfg.remove.includes(e.name)) { rows.push({ name: e.name, value: presc(e), note: 'Removed', kind: 'removed' }); return; }
      if (!cfg.hit(e)) { out.exercises.push(App.clone(e)); rows.push({ name: e.name, value: presc(e), note: 'Kept', kind: 'kept' }); return; }
      const sets = firstHit ? Math.max(2, e.target.sets - 1) : e.target.sets;
      const wt = e.target.weight == null ? null : r25(e.target.weight * (firstHit ? 0.8 : 0.75));
      firstHit = false;
      const n = represcribe(e, sets, e.target.reps, wt);
      out.exercises.push(n);
      rows.push({ name: e.name, value: presc(n), note: wt == null ? `Was ${e.target.sets} sets` : `Lighter · was ${F.num(e.target.weight)} kg`, kind: 'changed' });
    });
    const mob = mkEx(cfg.mob, 'Mobility', 1, 10, null, { minutesOnly: 10 });
    out.exercises.push(mob);
    rows.push({ name: mob.name, value: '10 min', note: 'Added', kind: 'added' });
    out.minutes = recomputeMinutes(w, out);
    return {
      workout: out, rows,
      summary: { type: 'range', from: w.minutes, to: out.minutes, unit: 'min', right: 'Today only' },
      copy: { loading: cfg.loading, title: cfg.title, sub: cfg.sub(w), keep: 'Keep the original plan', toast: cfg.toast },
    };
  }

  const INJURY = {
    knee: { replace: Object.fromEntries(SQUATS.map((n) => [n, ['Hip thrust', 'Romanian deadlift', 'Leg curl']])), remove: LUNGES,
      loading: ['Working around your knee…', 'Swapping moves that load it.'], title: 'Knee-friendly version', sub: 'Moves that load a bent knee are swapped.', toast: 'Adjusted for your knee' },
    back: { replace: { 'Deadlift': ['Hip thrust', 'Leg curl'], 'Romanian deadlift': ['Leg curl', 'Hip thrust'], 'Back squat': ['Leg press'], 'Front squat': ['Leg press'], 'Barbell row': ['Pull-up'] }, remove: ['Box jump'],
      loading: ['Working around your back…', 'Swapping moves that load it.'], title: 'Back-friendly version', sub: 'Moves that load your lower back are swapped.', toast: 'Adjusted for your back' },
    shoulder: { replace: { 'Bench press': ['Dumbbell press'] }, remove: ['Overhead press', 'Push press', 'Pull-up'],
      loading: ['Working around your shoulder…', 'Swapping moves that load it.'], title: 'Shoulder-friendly version', sub: 'Overhead and hanging moves are swapped.', toast: 'Adjusted for your shoulder' },
    general: { replace: {}, remove: ['Box jump', 'Push press'], lighten: true,
      loading: ['Working around the injury…', 'Lighter loads, no jumping.'], title: 'A gentler version', sub: 'Loads lowered and impact moves removed.', toast: 'Adjusted for your injury' },
  };
  function injury(w, text) {
    const key = area(text, 'injury');
    const cfg = INJURY[key];
    const out = App.clone(w); out.exercises = []; const rows = [];
    let swaps = 0;
    w.exercises.forEach((e) => {
      if (cfg.remove.includes(e.name)) { swaps++; rows.push({ name: e.name, value: presc(e), note: 'Removed', kind: 'removed' }); return; }
      const cands = cfg.replace[e.name];
      if (cands) {
        const pick = cands.find((c) => !has(w, c) && !out.exercises.some((x) => x.name === c));
        if (!pick) { swaps++; rows.push({ name: e.name, value: presc(e), note: 'Removed', kind: 'removed' }); return; }
        const lib = App.library.find((l) => l.name === pick) || { muscle: e.muscle, reps: e.target.reps, weight: null };
        const wt = lib.weight == null ? null : r25(lib.weight * 0.9);
        const n = mkEx(pick, lib.muscle, e.target.sets, lib.reps, wt, { swappedFrom: e.name });
        out.exercises.push(n); swaps++;
        rows.push({ name: pick, value: presc(n), note: `Replaces ${lcName(e.name)}`, kind: 'changed' });
        return;
      }
      if (cfg.lighten && e.target.weight != null) {
        const n = represcribe(e, e.target.sets, e.target.reps, r25(e.target.weight * 0.8));
        out.exercises.push(n);
        rows.push({ name: e.name, value: presc(n), note: `Lighter · was ${F.num(e.target.weight)} kg`, kind: 'changed' });
        return;
      }
      out.exercises.push(App.clone(e));
      rows.push({ name: e.name, value: presc(e), note: 'Kept', kind: 'kept' });
    });
    out.minutes = recomputeMinutes(w, out);
    return {
      workout: out, rows, injury: { area: key, text },
      summary: { type: 'count', n: swaps, unit: swaps === 1 ? 'swap' : 'swaps', right: 'Until you say it’s better' },
      copy: { loading: cfg.loading, title: cfg.title, sub: cfg.sub, keep: 'Keep the original plan', toast: cfg.toast },
    };
  }

  // Equipment alternatives: [name, muscle, reps, weight(cap, w) | null, pair]
  const DB_ALT = {
    'Back squat': ['Goblet squat', 'Legs', 8, (c) => Math.min(c, 32)], 'Front squat': ['Goblet squat', 'Legs', 8, (c) => Math.min(c, 32)],
    'Hack squat': ['Goblet squat', 'Legs', 8, (c) => Math.min(c, 32)], 'Leg press': ['Goblet squat', 'Legs', 8, (c) => Math.min(c, 32)],
    'Romanian deadlift': ['Dumbbell RDL', 'Legs', 10, (c) => Math.min(c, 24), true], 'Deadlift': ['Dumbbell RDL', 'Legs', 10, (c) => Math.min(c, 24), true],
    'Leg curl': ['Single-leg hip bridge', 'Legs', 12, null], 'Hip thrust': ['Dumbbell hip thrust', 'Legs', 10, (c) => c],
    'Calf raise': ['Single-leg calf raise', 'Legs', 12, (c) => Math.min(c, 20)],
    'Bench press': ['Dumbbell press', 'Chest', 8, (c) => Math.min(c, 26), true], 'Barbell row': ['Dumbbell row', 'Back', 10, (c) => Math.min(c, 30)],
    'Overhead press': ['Dumbbell shoulder press', 'Shoulders', 8, (c) => Math.min(c, 16), true], 'Push press': ['Dumbbell push press', 'Shoulders', 6, (c) => Math.min(c, 18), true],
  };
  const DB_KEEP = { 'Split squat': (c, w) => Math.min(c, r2(w * 0.6)), 'Walking lunge': (c, w) => Math.min(c, r2(w)) }; // kept, dumbbell in each hand
  const BW_ALT = {
    'Back squat': ['Jump squat', 'Legs', 10], 'Front squat': ['Jump squat', 'Legs', 10], 'Goblet squat': ['Jump squat', 'Legs', 10], 'Hack squat': ['Jump squat', 'Legs', 10], 'Leg press': ['Jump squat', 'Legs', 10],
    'Romanian deadlift': ['Single-leg RDL', 'Legs', 10], 'Deadlift': ['Single-leg RDL', 'Legs', 10],
    'Leg curl': ['Single-leg hip bridge', 'Legs', 12], 'Hip thrust': ['Single-leg hip bridge', 'Legs', 12], 'Calf raise': ['Single-leg calf raise', 'Legs', 15],
    'Bench press': ['Push-up', 'Chest', 12], 'Dumbbell press': ['Push-up', 'Chest', 12], 'Barbell row': ['Inverted row', 'Back', 10],
    'Overhead press': ['Pike push-up', 'Shoulders', 8], 'Push press': ['Pike push-up', 'Shoulders', 8],
  };
  function equipment(w, text) {
    const t = (text || '').toLowerCase();
    const bodyweight = /body ?weight|no equipment|nothing|no gym/.test(t);
    const num = t.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo)/) || t.match(/(\d+(?:\.\d+)?)/);
    const cap = num ? +num[1] : (/hotel/.test(t) ? 30 : 24);
    const out = App.clone(w); out.exercises = []; const rows = [];
    let swaps = 0;
    w.exercises.forEach((e) => {
      const alt = bodyweight ? BW_ALT[e.name] : DB_ALT[e.name];
      if (alt && !(alt[0] === e.name)) {
        const wt = bodyweight || !alt[3] ? null : alt[3](cap);
        const n = mkEx(alt[0], alt[1], e.target.sets, alt[2], wt, { swappedFrom: e.name, pair: !!alt[4] });
        out.exercises.push(n); swaps++;
        rows.push({ name: n.name, value: presc(n), note: `Replaces ${lcName(e.name)}`, kind: 'changed' });
        return;
      }
      if (e.target.weight != null && (bodyweight || DB_KEEP[e.name])) {
        const n = bodyweight ? represcribe(e, e.target.sets, e.target.reps, null) : represcribe(e, e.target.sets, e.target.reps, DB_KEEP[e.name](cap, e.target.weight), { pair: true });
        out.exercises.push(n);
        rows.push({ name: e.name, value: presc(n), note: 'Kept', kind: 'kept' });
        return;
      }
      out.exercises.push(App.clone(e));
      rows.push({ name: e.name, value: presc(e), note: 'Kept', kind: 'kept' });
    });
    const word = bodyweight ? 'bodyweight' : 'dumbbell';
    return {
      workout: out, rows,
      summary: { type: 'count', n: swaps, unit: swaps === 1 ? 'swap' : 'swaps', right: 'Today only' },
      copy: {
        loading: [`Swapping in ${word} moves…`, 'Same muscles, different tools.'],
        title: bodyweight ? 'Bodyweight version' : 'Dumbbell version',
        sub: bodyweight ? 'Same muscles, no equipment.' : `Same muscles, dumbbells up to ${F.num(cap)} kg.`,
        keep: 'Keep the original plan',
        toast: bodyweight ? 'Swapped for bodyweight' : 'Swapped for dumbbells',
      },
    };
  }

  // ---------- reason config ----------
  const REASONS = [
    { key: 'time', label: 'I have less time' },
    { key: 'fatigue', label: 'I’m feeling fatigued' },
    { key: 'sore', label: 'I’m sore' },
    { key: 'injury', label: 'I’m injured' },
    { key: 'equipment', label: 'My equipment changed' },
  ];
  const TEXT_FLOWS = {
    sore: { q: 'Where are you sore?', top: 302, box: 366, btn: 506, placeholder: 'Legs are sore after the match', chips: ['Sore legs', 'Lower back', 'Shoulders'] },
    injury: { q: 'Where is the injury?', top: 255, box: 319, btn: 554, placeholder: 'Knee hurts going down on squats', chips: ['Knee on squats', 'Lower back', 'Shoulder'],
      note: 'Sharp pain, swelling or numbness? Stop and see a doctor or physio. Arcel gives training guidance, not medical care.' },
    equipment: { q: 'What do you have today?', top: 266, box: 366, btn: 506, placeholder: 'Only dumbbells, up to 24 kg', chips: ['Dumbbells only', 'Bodyweight', 'Hotel gym'] },
  };

  function todaysWorkout() {
    const w = App.workoutOf(App.todayIso);
    return w && w.status !== 'skipped' && w.status !== 'done' ? w : null;
  }
  function timeOptions(w) {
    const opts = [];
    for (let m = 15; m < w.minutes; m += 5) opts.push(m);
    return opts.length ? opts : [Math.max(10, w.minutes - 5)];
  }
  function defaultValue(reason, w) {
    if (reason === 'time') { const o = timeOptions(w); return o.includes(30) ? 30 : o[Math.floor(o.length / 2)]; }
    if (reason === 'fatigue') return 3;
    return '';
  }
  function plan(p, w) {
    switch (p.reason) {
      case 'time': return lessTime(w, +p.value);
      case 'fatigue': return fatigue(w, +p.value);
      case 'sore': return sore(w, p.text);
      case 'injury': return injury(w, p.text);
      case 'equipment': return equipment(w, p.text);
      default: return null;
    }
  }

  // ---------- 47 What's changed? ----------
  App.screen('adjust', {
    render() {
      const rows = REASONS.map((r, i) => {
        const y = 190 + i * 68;
        return `<p class="abs nowrap" style="left:24px;top:${y}px;font-size:19px;color:#161616">${esc(r.label)}</p>
          <img src="assets/adjust/chevron-row.svg" alt="" class="abs" style="left:350.95px;top:${189.95 + i * 68}px;width:9.85px;height:17.5px">
          <div class="abs" style="left:24px;top:${y + 46}px;width:342px;height:1px;background:#e3e0db"></div>
          <button class="tap reset abs" data-act="adjust-reason" data-arg="${r.key}" aria-label="${esc(r.label)}" style="left:16px;top:${175.5 + i * 68}px;width:358px;height:52px"></button>`;
      }).join('');
      return `<div class="screen">${STYLE}
        ${UI.statusBar()}
        ${backBtn()}
        <p class="abs nowrap" style="left:24px;top:96px;font-weight:600;font-size:36px;color:#161616">What’s changed?</p>
        <div class="abs" style="left:24px;top:168px;width:342px;height:1px;background:#e3e0db"></div>
        ${rows}
        <div class="abs" style="left:16px;top:540px;width:358px;height:128px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
          <textarea class="adj-something" data-input="adjust-something" aria-label="Something else" placeholder="Something else…"></textarea>
          <button class="tap reset abs" data-act="adjust-something-send" aria-label="Send" style="left:300px;top:70px;width:40px;height:40px">
            <img src="assets/adjust/send-circle.svg" alt="" style="position:absolute;left:0;top:0;width:40px;height:40px">
            <span style="position:absolute;left:14px;top:17px;width:12.1px;height:5.775px;display:block">
              <span style="position:absolute;left:3.16px;top:-3.16px;width:5.775px;height:12.1px;transform:rotate(-90deg);display:block">
                <img src="assets/adjust/send-chevron.svg" alt="" style="position:absolute;left:-0.825px;top:-0.825px;width:7.74px;height:13.75px"></span></span>
          </button>
        </div>
        ${UI.homeIndicator()}
      </div>`;
    },
  });

  let somethingText = '';
  App.input('adjust-something', (v) => { somethingText = v; });
  App.act('adjust-something-send', (a, el) => {
    const text = somethingText.trim();
    const ta = el.closest('.screen').querySelector('.adj-something');
    if (!text) { if (ta) ta.focus(); return; }
    somethingText = '';
    App.go('chat', { prompt: text });
  });

  App.act('adjust-reason', (key) => {
    const w = todaysWorkout();
    if (!w) {
      const any = App.workoutOf(App.todayIso);
      App.toast(any && any.status === 'done' ? 'Today’s workout is already done' : 'No workout to adjust today');
      return;
    }
    App.go('adjust-flow', { reason: key, step: 'input', value: defaultValue(key, w), text: '' });
  });

  // ---------- flow screens ----------
  /** Sideways picker (frames 48, 52): centre value 56px semibold, neighbours 24px at 50% / 25%. */
  function picker(values, idx, deltas, label) {
    const cx = 195;
    const items = [];
    for (let k = -2; k <= 2; k++) {
      const i = idx + k; if (i < 0 || i >= values.length) continue;
      const v = values[i];
      if (k === 0) items.push(`<p class="abs nowrap" data-glide="adj:${esc(v)}" style="left:${cx - 60}px;width:120px;top:372px;text-align:center;font-weight:600;font-size:56px;color:#161616" aria-hidden="true">${esc(v)}</p>`);
      else items.push(`<button class="tap reset abs nowrap" data-act="adjust-pick" data-arg="${i}" data-glide="adj:${esc(v)}" aria-label="${esc(v)}" style="left:${cx + deltas[Math.abs(k) - 1] * Math.sign(k) - 25}px;width:50px;top:382px;height:48px;padding-top:10px;text-align:center;font-size:24px;color:rgba(22,22,22,${Math.abs(k) === 1 ? 0.5 : 0.25})">${esc(v)}</button>`);
    }
    return `<div data-wheel="adj" style="display:contents"><div class="adj-picker" role="slider" tabindex="0" aria-valuenow="${esc(values[idx])}" aria-valuetext="${esc(label)}" aria-valuemin="${esc(values[0])}" aria-valuemax="${esc(values[values.length - 1])}"
        style="position:absolute;left:24px;top:372px;width:342px;height:120px;touch-action:pan-y"></div>
      ${items.join('')}</div>
      <p class="abs nowrap" data-glide="adjw:${esc(label)}" style="left:0;width:390px;top:442px;text-align:center;font-size:15px;color:#55524c">${esc(label)}</p>
      <img src="assets/adjust/dot.svg" alt="" class="abs" style="left:192px;top:473.5px;width:6px;height:6px">`;
  }

  function inputStep(p, w) {
    if (p.reason === 'time' || p.reason === 'fatigue') {
      const isTime = p.reason === 'time';
      const values = isTime ? timeOptions(w) : [1, 2, 3, 4, 5];
      const idx = Math.max(0, values.indexOf(+p.value));
      const title = isTime
        ? '<p class="abs" style="left:24px;top:96px;width:342px;font-weight:600;font-size:30px;color:#161616">How much time do you have?</p>'
        : '<p class="abs" style="left:24px;top:308px;width:342px;text-align:center;font-weight:600;font-size:30px;color:#161616">How tired are you?</p>';
      return `${title}
        ${picker(values, idx, isTime ? [68.5, 125.5] : [44, 85], isTime ? 'min' : TIRED[idx])}
        ${primaryBtn('Confirm', 'adjust-confirm', 501)}`;
    }
    const cfg = TEXT_FLOWS[p.reason];
    const chips = cfg.chips.map((c) => `<button class="tap reset adj-chip${p.text === c ? ' on' : ''}" data-act="adjust-chip" data-arg="${esc(c)}">${esc(c)}</button>`).join('');
    return `<p class="abs" style="left:24px;top:${cfg.top}px;width:342px;text-align:center;font-weight:600;font-size:30px;color:#161616">${esc(cfg.q)}</p>
      <div class="abs" style="left:24px;top:${cfg.box}px;width:342px;height:112px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 8px 30px rgba(0,0,0,0.12);overflow:hidden">
        <input class="adj-input" data-input="adjust-text" value="${esc(p.text)}" placeholder="${esc(cfg.placeholder)}" aria-label="${esc(cfg.q)}" autocomplete="off">
        <div class="abs" style="left:15px;top:60px;display:flex;gap:8px">${chips}</div>
      </div>
      ${cfg.note ? `<div class="abs" style="left:24px;top:447px;width:342px;padding:14px 16px;border-radius:16px;background:rgba(230,228,224,0.7);font-size:14px;color:#161616">${esc(cfg.note)}</div>` : ''}
      ${primaryBtn('Confirm', 'adjust-confirm', cfg.btn, 84, 222, !p.text.trim())}`;
  }

  function loadingStep(copy) {
    return `<span class="abs" role="status" aria-label="${esc(copy.loading[0])}" style="left:171px;top:300px;width:48px;height:48px">
        <img src="assets/adjust/spinner-track.svg" alt="" style="position:absolute;left:0;top:0;width:48px;height:48px">
        <span class="adj-spin" style="position:absolute;left:0;top:0;width:48px;height:48px;display:block">
          <img src="assets/adjust/spinner-arc.svg" alt="" style="position:absolute;left:24px;top:0;width:24px;height:38.11px"></span></span>
      <p class="abs nowrap" style="left:0;width:390px;top:372px;text-align:center;font-weight:600;font-size:22px;color:#161616">${esc(copy.loading[0])}</p>
      <p class="abs nowrap" style="left:0;width:390px;top:406px;text-align:center;font-size:15px;color:#55524c">${esc(copy.loading[1])}</p>
      <div class="abs" style="left:24px;top:470px;width:342px;height:52px;border-radius:14px;background:rgba(230,228,224,0.7)"></div>
      <div class="abs" style="left:24px;top:534px;width:342px;height:52px;border-radius:14px;background:rgba(230,228,224,0.5)"></div>
      <div class="abs" style="left:24px;top:598px;width:342px;height:52px;border-radius:14px;background:rgba(230,228,224,0.3)"></div>
      <button class="tap reset abs" data-act="adjust-step" data-arg="input" style="left:160.5px;top:747.5px;width:69px;height:44px;font-weight:500;font-size:16px;color:#161616;text-align:center">Cancel</button>`;
  }

  function summaryCard(sm, top = 184) {
    const grad = 'linear-gradient(164.99deg, rgb(51,51,51) 14.286%, rgb(8,8,8) 85.714%)';
    const body = sm.type === 'range'
      ? `<span style="font-weight:300;font-size:44px;color:rgba(255,255,255,0.45)">${esc(sm.from)}</span>
         <span style="font-size:24px;color:rgba(255,255,255,0.6);margin:12px 0 0 8px">→</span>
         <span style="font-weight:300;font-size:44px;color:#fff;margin-left:8px">${esc(sm.to)}</span>
         <span style="font-size:16px;color:#fff;margin:22px 0 0 6px">${esc(sm.unit)}</span>`
      : `<span style="font-weight:300;font-size:44px;color:#fff">${sm.n}</span>
         <span style="font-size:16px;color:#fff;margin:22px 0 0 ${sm.n >= 10 ? 8 : 9}px">${esc(sm.unit)}</span>`;
    return `<div class="abs nowrap" style="left:16px;top:${top}px;width:358px;height:96px;border-radius:24px;overflow:hidden;background-image:${grad}">
        <div class="abs" style="left:20px;top:18px;display:flex;align-items:flex-start;line-height:normal">${body}</div>
        <p class="abs" style="right:20px;top:40px;font-size:14px;color:rgba(255,255,255,0.6)">${esc(sm.right)}</p>
      </div>`;
  }

  function reviewRows(pl) {
    return pl.rows.map((r, i) => {
      const y = i * 70;
      const gone = r.kind === 'removed';
      const strike = gone ? 'text-decoration:line-through;color:rgba(85,82,76,0.5)' : 'color:#161616';
      const noteColor = r.kind === 'kept' && r.note === 'Kept' ? '#22a447' : '#55524c';
      return `<p class="abs nowrap" style="left:24px;top:${y + 12}px;max-width:220px;overflow:hidden;text-overflow:ellipsis;font-weight:500;font-size:17px;${strike}">${esc(r.name)}</p>
        <p class="abs nowrap" style="right:24px;top:${y + 14}px;font-size:15px;${strike}">${esc(r.value)}</p>
        <p class="abs nowrap" style="left:24px;top:${y + 38}px;font-size:13px;color:${noteColor}">${esc(r.note)}</p>
        <div class="abs" style="left:24px;top:${y + 68}px;width:342px;height:1px;background:#e3e0db"></div>`;
    }).join('');
  }
  function reviewStep(pl) {
    const rows = reviewRows(pl);
    return `<p class="abs nowrap" style="left:24px;top:96px;font-weight:600;font-size:30px;color:#161616">${esc(pl.copy.title)}</p>
      <p class="abs nowrap" style="left:24px;top:138px;font-size:16px;color:#55524c">${esc(pl.copy.sub)}</p>
      ${summaryCard(pl.summary)}
      <div class="scroll" data-scroll="review" style="top:296px;height:356px">
        <div style="position:relative;height:${pl.rows.length * 70 + 8}px">${rows}</div>
      </div>
      ${primaryBtn('Use this version', 'adjust-apply', 668, 24, 342)}
      <button class="tap reset abs nowrap" data-act="adjust-keep" style="left:24px;top:727.5px;width:342px;height:44px;font-weight:500;font-size:16px;color:#161616;text-align:center">${esc(pl.copy.keep)}</button>`;
  }

  let loadTimer = null;
  App.screen('adjust-flow', {
    render(p) {
      const w = todaysWorkout();
      if (!w) return `<div class="screen">${UI.statusBar()}${backBtn('adjust-exit')}<p class="abs" style="left:24px;top:96px;font-weight:600;font-size:30px">No workout today</p>${UI.homeIndicator()}</div>`;
      let body;
      if (p.step === 'input') body = inputStep(p, w);
      else {
        const pl = plan(p, w);
        body = p.step === 'loading' ? loadingStep(pl.copy) : reviewStep(pl);
        if (p.from === 'readiness') body = body.replace('data-act="adjust-step" data-arg="input"', 'data-act="back"'); // came from the readiness check: Cancel returns to Today
      }
      const back = p.step === 'input' || p.from === 'readiness' ? backBtn() : p.step === 'review' ? backBtn('adjust-step', 'input') : '';
      return `<div class="screen">${STYLE}${UI.statusBar()}${p.step === 'loading' && p.from !== 'readiness' ? backBtn('adjust-step', 'input') : back}${body}${UI.homeIndicator()}</div>`;
    },
    onMount(root, p) {
      if (p.step === 'loading') {
        clearTimeout(loadTimer);
        const token = p.token;
        loadTimer = setTimeout(() => {
          const cur = App.current();
          if (cur.name === 'adjust-flow' && cur.params.step === 'loading' && cur.params.token === token) App.setParams({ step: 'review' });
        }, 1200);
      }
      // Swipe the picker sideways
      const pk = root.querySelector('.adj-picker');
      if (pk) {
        let x0 = null;
        pk.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') { stepPicker(1); e.preventDefault(); } if (e.key === 'ArrowLeft') { stepPicker(-1); e.preventDefault(); } });
      }
      const inp = root.querySelector('.adj-input');
      if (inp && document.activeElement === document.body) { /* keep focus behaviour default */ }
    },
  });

  function pickerValues() {
    const p = App.current().params; const w = todaysWorkout();
    return p.reason === 'time' ? timeOptions(w) : [1, 2, 3, 4, 5];
  }
  function stepPicker(d) {
    const vals = pickerValues(); const p = App.current().params;
    const cur = vals.indexOf(+p.value); const i = Math.min(vals.length - 1, Math.max(0, cur + d)); if (i === cur) return false;
    App.setParams({ value: vals[i] });
    const pk = document.querySelector('.adj-picker'); if (pk) pk.focus({ preventScroll: true });
    return true;
  }
  App.wheel('adj', { axis: 'x', step: 48, move: stepPicker });
  App.act('adjust-pick', (i) => { App.setParams({ value: pickerValues()[+i] }); });
  App.act('adjust-chip', (c) => { App.setParams({ text: c }); });
  App.input('adjust-text', (v, el) => {
    App.current().params.text = v; App.save();
    const btn = el.closest('.screen').querySelector('[data-act="adjust-confirm"]');
    if (btn) { if (v.trim()) btn.removeAttribute('disabled'); else btn.setAttribute('disabled', ''); }
  });
  App.act('adjust-confirm', () => {
    const p = App.current().params;
    if (TEXT_FLOWS[p.reason] && !String(p.text || '').trim()) return;
    App.setParams({ step: 'loading', token: Date.now() });
  });
  App.act('adjust-step', (step) => { clearTimeout(loadTimer); App.setParams({ step }); });
  App.act('adjust-exit', () => App.tab('today'));
  App.act('adjust-keep', () => App.tab('today'));

  /** Swap today's workout for the adjusted version. Returns { pl, undo } (null when there's nothing to change). */
  function applyAdjust(p) {
    const iso = App.todayIso;
    const w = todaysWorkout(); if (!w) return null;
    const pl = plan(p, w);
    let original = null;
    App.s.days[iso].items.forEach((it, i, arr) => {
      if (it === w) {
        original = App.clone(w);
        const next = pl.workout;
        next.id = w.id; next.status = w.status;
        next.adjusted = p.reason;
        arr[i] = next;
      }
    });
    if (!original) return null;
    const prevAdj = App.s.days[iso].adjustment || null;
    App.s.days[iso].adjustment = { reason: p.reason, value: p.value, text: p.text, label: pl.copy.toast, original, previous: prevAdj, at: Date.now() };
    const prevInjury = App.s.injury;
    if (pl.injury) App.s.injury = Object.assign({ since: iso }, pl.injury);
    const undo = (s) => {
      const d = s.days[iso]; const adj = d.adjustment; if (!adj) return;
      d.items = d.items.map((it) => (it.kind === 'workout' && it.id === adj.original.id ? adj.original : it));
      if (adj.previous) d.adjustment = adj.previous; else delete d.adjustment;
      if (pl.injury) { if (prevInjury) s.injury = prevInjury; else delete s.injury; }
    };
    return { pl, undo };
  }
  App.act('adjust-apply', () => {
    const r = applyAdjust(App.current().params); if (!r) return;
    App.tab('today'); // persists + renders
    App.toast(r.pl.copy.toast, { undo: () => App.update(r.undo) });
  });
  // used by the readiness check, which shows the proposed changes on its own result page
  App.adjust = {
    plan: (p) => { const w = todaysWorkout(); return w ? plan(p, w) : null; },
    rows: reviewRows, summaryCard, primaryBtn, apply: applyAdjust,
  };
})();
