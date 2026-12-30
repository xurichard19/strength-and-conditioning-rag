/* Today's two square cards (built like the Progress cards) and the pages they open.
 *   'readiness'       { step: sleep|energy|body|result } 1–10 sliders (10 = best) for sleep, energy and how the muscles feel, with where it's sore; the result shows the score and any proposed plan change
 *   'today-overview'  plain-text summary: progression, today's goal, what past sessions say
 * Readiness answers are kept per day in App.s.days[iso].readiness = { sleep, energy, body, part, score, status }
 *   status: pending (change proposed, not decided) | confirmed | kept (original plan) | none (nothing to change). */
(function () {
  const { esc } = UI;
  const F = App.fmt;
  const GREEN = '#22a447', AMBER = '#f5ba21', RED = '#db332e';

  // 1–10 scales, 10 is always the best answer. Sleep and energy start at 5 (average); muscles start at 10 (fresh).
  const SCALES = {
    sleep: { q: 'How well did you sleep?', start: 5, word: (n) => (n <= 2 ? 'Very poorly' : n <= 4 ? 'Poorly' : n <= 6 ? 'OK' : n <= 8 ? 'Well' : 'Great') },
    energy: { q: 'How is your energy?', start: 5, word: (n) => (n <= 2 ? 'Drained' : n <= 4 ? 'Low' : n <= 6 ? 'Average' : n <= 8 ? 'Good' : 'Full of energy') },
    body: { q: 'How do your muscles feel?', start: 10, word: (n) => (n <= 2 ? 'Very sore' : n <= 4 ? 'Sore' : n <= 6 ? 'A bit sore' : n <= 9 ? 'Mostly fresh' : 'Fresh') },
  };
  const PARTS = ['Legs', 'Lower back', 'Shoulders', 'Arms', 'All over'];
  const PART_TEXT = { Legs: 'Sore legs', 'Lower back': 'Lower back', Shoulders: 'Shoulders', Arms: 'Shoulders', 'All over': '' };
  const STEPS = ['sleep', 'energy', 'body', 'result'];
  const stepsFor = () => STEPS;

  const today = () => App.todayIso;
  const rec = () => App.s.days[today()] || App.day(today());
  const readinessOf = () => { const r = (App.s.days[today()] || {}).readiness; return r && r.energy != null ? r : null; };
  const draft = () => { const p = App.current().params; if (p.d && (p.d.energy == null || p.d.body == null)) p.d = null; // drop drafts saved in the old format
    p.d = p.d || Object.assign({ sleep: 5, energy: 5, body: 10, part: null }, readinessOf() || {}); return p.d; };
  // higher is better on every scale
  const scoreOf = (d) => Math.round(((d.sleep - 1) * 0.35 + (d.energy - 1) * 0.35 + (d.body - 1) * 0.3) / 9 * 100);
  const bandOf = (n) => (n >= 70 ? { label: 'Ready to train', color: GREEN } : n >= 50 ? { label: 'Take it a bit easier', color: AMBER } : { label: 'Go lighter today', color: RED });
  const plannedWorkout = () => { const w = App.workoutOf(today()); return w && w.status !== 'done' && w.status !== 'skipped' ? w : null; };

  /** What the check suggests: real soreness (muscles 6 or lower) wins, then low energy with poor sleep, else train as planned. */
  function suggestion(d) {
    if (d.body <= 6) {
      const part = d.part || 'All over';
      return { reason: 'sore', text: PART_TEXT[part] || 'General soreness', label: part === 'All over' ? 'An easier session' : `Easier on your ${part === 'Legs' ? 'legs' : part === 'Lower back' ? 'back' : 'shoulders'}` };
    }
    const tired = ((11 - d.energy) + (11 - d.sleep)) / 2; // 1 fresh … 10 wrecked
    if (tired >= 6) return { reason: 'fatigue', value: Math.min(5, Math.max(1, Math.round(tired) - 5)), label: 'Lighter weights today' };
    return null;
  }
  const adjustParams = (sg) => ({ reason: sg.reason, value: sg.value, text: sg.text || '' });
  const pendingChange = (r) => (r && r.status === 'pending' && plannedWorkout() ? suggestion(r) : null);

  // ---------- the two square cards on Today ----------
  const sq = (act, left, top, inner, aria, extra = '') => `<button class="tap reset abs" data-act="${act}" ${extra} aria-label="${esc(aria)}" style="left:${left}px;top:${top}px;width:172px;height:172px;border-radius:24px;overflow:hidden;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.14);text-align:left">
      ${inner}<p class="abs nowrap" style="left:148px;top:12px;font-size:20px;color:rgba(22,22,22,0.45)">›</p></button>`;

  let drawnRing = null; // the score last drawn on Today's card, so the ring animates only when a new score first appears
  function readinessCard(top) {
    const r = readinessOf();
    if (!r) {
      // not checked in yet: a dotted ring that turns with an ease-in-out (speeds up, slows, repeats), and the one thing to do
      return sq('open-readiness', 16, top, `
        <style>@keyframes rdSpin{to{transform:rotate(360deg)}}.rd-spin{transform-origin:42px 42px;animation:rdSpin 2.8s cubic-bezier(.65,0,.35,1) infinite}@media (prefers-reduced-motion: reduce){.rd-spin{animation:none}}</style>
        <svg class="abs" style="left:16px;top:14px" width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true"><g class="rd-spin"><circle cx="42" cy="42" r="36" stroke="#d9d6d1" stroke-width="6" stroke-linecap="round" stroke-dasharray="0.1 11.2"/></g></svg>
        <p class="abs" style="left:16px;top:116px;width:140px;margin:0;font-weight:600;font-size:16px;line-height:20px;color:#161616">Complete daily check-in</p>`, 'Complete daily check-in', 'data-morph-color="#fff"');
    }
    // a bigger ring with a thicker stroke; the first time a score shows on the card it draws in from 0
    const b = bandOf(r.score); const R = 36, SW = 8, C = 2 * Math.PI * R; const len = (C * r.score / 100).toFixed(1);
    const key = `${today()}|${r.score}`; const anim = drawnRing !== key; drawnRing = key;
    return sq('open-readiness', 16, top, `
      ${anim ? `<style>@keyframes rdRing{from{stroke-dasharray:0 ${C.toFixed(1)}}}@keyframes rdNum{from{opacity:0;transform:scale(.7)}}@media (prefers-reduced-motion: reduce){[style*=rdRing],[style*=rdNum]{animation:none!important}}</style>` : ''}
      <svg class="abs" style="left:16px;top:14px" width="84" height="84" viewBox="0 0 84 84" fill="none"><circle cx="42" cy="42" r="${R}" stroke="#e6e4e0" stroke-width="${SW}"/><circle cx="42" cy="42" r="${R}" stroke="${b.color}" stroke-width="${SW}" stroke-linecap="round" stroke-dasharray="${len} ${C.toFixed(1)}" transform="rotate(-90 42 42)"${anim ? ' style="animation:rdRing 900ms cubic-bezier(.22,1,.36,1) 120ms both"' : ''}/></svg>
      <p class="abs" style="left:16px;top:41px;width:84px;text-align:center;font-weight:600;font-size:26px;line-height:30px;color:#161616${anim ? ';animation:rdNum 500ms cubic-bezier(.22,1,.36,1) 250ms both' : ''}">${r.score}</p>
      <p class="abs nowrap" style="left:16px;top:118px;font-weight:600;font-size:16px;color:#161616">Readiness</p>
      <p class="abs nowrap" style="left:16px;top:140px;font-size:13px;color:${pendingChange(r) ? '#161616' : b.color === GREEN ? GREEN : '#55524c'};font-weight:${pendingChange(r) ? 500 : 400}">${pendingChange(r) ? 'Changes to review' : esc(b.label)}</p>`,
    `Readiness ${r.score} of 100, ${b.label}`, 'data-morph-color="#fff"');
  }

  /** Plain-text "keep in mind" summary: progression, today's goal, what past sessions say. */
  const kgs = (w) => F.kg(w);
  const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  function firstPerformance(name) {
    const keys = Object.keys(App.s.days).filter((k) => k < today()).sort();
    for (const k of keys) for (const it of App.s.days[k].items) if (it.kind === 'workout' && it.status === 'done') {
      const e = it.exercises.find((x) => x.name === name); if (e) { const d = e.sets.filter((x) => x.done); if (d.length) return { ...d[0], iso: k }; }
    }
    return null;
  }
  function lastSameSession(w) {
    const keys = Object.keys(App.s.days).filter((k) => k < today()).sort().reverse();
    for (const k of keys) { const it = App.s.days[k].items.find((x) => x.kind === 'workout' && x.status === 'done' && x.template === w.template); if (it) return { w: it, iso: k }; }
    return null;
  }
  function summary() {
    const iso = today(); const items = App.day(iso).items; const ph = App.s.phase; const r = readinessOf();
    const w = App.workoutOf(iso); const live = w && w.status !== 'skipped' && w.status !== 'done' ? w : null;
    const sp = items.find((i) => i.kind === 'sport' && i.status !== 'done');
    const out = { progression: [], goal: [], past: [], short: [] };

    // Progression: where you are in the phase, what goes up today, how far the main lift has come
    if (ph) out.progression.push(`Week ${ph.week} of ${ph.weeks} of the ${lower(ph.name)}.`);
    if (live) {
      const ups = live.exercises.filter((e) => e.last && e.target.weight != null && e.last.weight != null && e.target.weight !== e.last.weight);
      ups.slice(0, 2).forEach((e) => {
        const d = e.target.weight - e.last.weight;
        out.progression.push(`${e.name} ${d > 0 ? 'goes up' : 'comes down'} to ${kgs(e.target.weight)}, ${d > 0 ? '+' : '−'}${F.num(Math.abs(d))} kg from last time.`);
      });
      if (ups[0]) out.short.push(`${ups[0].name.split(' ').pop().replace(/^./, (c) => c.toUpperCase())} ${ups[0].target.weight > ups[0].last.weight ? 'up' : 'down'} to ${kgs(ups[0].target.weight)}`);
      const main = live.exercises.find((e) => e.target.weight != null);
      const first = main && firstPerformance(main.name);
      if (first && main.target.weight > first.weight) out.progression.push(`${main.name} is up ${F.num(main.target.weight - first.weight)} kg since ${F.monthShort(first.iso)}.`);
    } else if (w && w.status === 'done') out.progression.push(`${w.title} is done for today.`);

    // Today's goal
    if (live) {
      const main = live.exercises[0];
      out.goal.push(`${live.title}, ${live.minutes} min. The main work is ${lower(main.name)}, ${main.target.sets} × ${App.repsOf(main.name, main.target.reps)}${main.target.weight != null ? ` at ${kgs(main.target.weight)}` : ''}.`);
    } else if (!w) out.goal.push('No lifting today. Rest and recover.');
    if (sp) {
      out.goal.push(`${sp.name} at ${sp.time}. Eat a main meal by ${shift(sp.time, -210)} and a snack around ${shift(sp.time, -60)}.`);
      out.short.push(`Eat by ${shift(sp.time, -210)}`);
    }
    if (r) {
      out.goal.push(`Readiness ${r.score}: ${lower(bandOf(r.score).label)}.${r.status === 'confirmed' ? ' Today’s plan is adjusted to match.' : ''}`);
    }

    // From past sessions: today's tip, notes on today's lifts, how the same session felt, your own notes
    if (live && live.tip) {
      const t = live.tip.split(':'); out.past.push(t.length > 1 ? `${t[0]}: ${t.slice(1).join(':').trim().split('.')[0]}.` : live.tip);
      out.short.unshift(/warm-up/i.test(live.tip) ? 'Light warm-up set for your knee' : live.tip.split(':')[0]);
    }
    const prev = live && lastSameSession(live);
    if (prev) {
      prev.w.exercises.filter((e) => e.note && live.exercises.some((x) => x.name === e.name)).forEach((e) => out.past.push(`${e.name}: ${lower(e.note)}.`));
      if (prev.w.effort) out.past.push(`Last ${lower(prev.w.title)} on ${F.wd(prev.iso)} ${+prev.iso.slice(8)} ${F.monthShort(prev.iso)} felt ${F.num(prev.w.effort)}/10 effort.`);
    }
    if (App.s.injury) out.past.push(`Go easy on your ${App.s.injury.area}.`);
    (App.s.notes || []).filter((n) => n.includes(':')).forEach((n) => out.past.push(/[.!?]$/.test(n) ? n : `${n}.`));
    return out;
  }
  function overviewCard(top) {
    const sm = summary(); const ph = App.s.phase;
    const text = sm.short.slice(0, 3).map((t) => `${esc(t)}.`).join(' ');
    return sq('open-overview', 202, top, `
      <p class="abs" style="left:16px;top:14px;width:132px;height:96px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;font-weight:500;font-size:14px;line-height:19px;color:#161616">${text}</p>
      <p class="abs nowrap" style="left:16px;top:118px;font-weight:600;font-size:16px;color:#161616">Keep in mind</p>
      <p class="abs nowrap" style="left:16px;top:140px;font-size:13px;color:#55524c">${ph ? `Week ${ph.week} of ${ph.weeks}` : 'Today'}</p>`,
    `Keep in mind: ${sm.short.join(', ')}`, 'data-morph-style="slide"');
  }
  // ---------- weekly load: minutes trained (lifting + sport) in the last 7 days vs the 7 before ----------
  const mins = (it) => {
    if (it.kind === 'workout' && it.startedAt && it.finishedAt) {
      const [a, b] = [it.startedAt.slice(11), it.finishedAt.slice(11)].map((t) => t.split(':').map(Number));
      const m = (b[0] * 60 + b[1]) - (a[0] * 60 + a[1]); if (m > 0) return m;
    }
    return it.minutes || 0;
  };
  const doneItems = (iso) => ((App.s.days[iso] || {}).items || []).filter((it) => it.status === 'done');
  function weekLoad() {
    const iso = today(); const days = [];
    // full days only (yesterday back 7 days), so a half-finished today never skews the comparison
    for (let k = 7; k >= 1; k--) { const d = App.addDays(iso, -k); days.push({ iso: d, items: doneItems(d) }); }
    const sum = (from, to) => { let t = 0; for (let k = from; k <= to; k++) doneItems(App.addDays(iso, -k)).forEach((it) => { t += mins(it); }); return t; };
    const now = sum(1, 7), prev = sum(8, 14);
    const pct = prev ? Math.round((now - prev) / prev * 100) : null;
    return { now, prev, pct, days };
  }
  const deltaText = (pct) => (pct == null ? 'No last week yet' : pct === 0 ? 'Same as last week' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs last week`);
  function loadCard(top, left = 202) {
    const L = weekLoad(); const spike = L.pct != null && L.pct > 30;
    // read-only for now: no chevron, not tappable
    return `<div class="abs" role="group" aria-label="Weekly load ${L.now} minutes, ${deltaText(L.pct)}" style="left:${left}px;top:${top}px;width:172px;height:172px;border-radius:24px;overflow:hidden;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.14)">
      <p class="abs nowrap" style="left:16px;top:10px;display:flex;align-items:baseline;gap:5px;color:#161616"><span style="font-weight:300;font-size:44px;line-height:52px">${L.now}</span><span style="font-size:15px">min</span></p>
      <p class="abs nowrap" style="left:16px;top:118px;font-weight:600;font-size:16px;color:#161616">Weekly load</p>
      <p class="abs nowrap" style="left:16px;top:140px;font-size:13px;color:${spike ? '#b7791f' : '#55524c'};font-weight:${spike ? 500 : 400}">${deltaText(L.pct)}</p></div>`;
  }
  App.todayCards = (top) => readinessCard(top) + loadCard(top);
  App.loadCard = loadCard;
  App.TODAY_CARDS_H = 172;

  // ---------- time helpers ----------
  function shift(hhmm, min) {
    const [h, m] = hhmm.split(':').map(Number); let t = h * 60 + m + min; t = ((t % 1440) + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  }

  // ---------- readiness check ----------
  const title = (t, top = 226) => `<h1 class="abs" style="margin:0;left:24px;top:${top}px;width:342px;text-align:center;font-weight:600;font-size:30px;color:#161616">${esc(t)}</h1>`;
  const caret = `<svg width="9.2" height="16.2" viewBox="0 0 9.2 16.2" fill="none" aria-hidden="true"><path d="M8.1 1.1L1.1 8.1L8.1 15.1" stroke="#161616" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  /** 1–10 slider, same as the sport log's effort picker: the chosen number big in the middle, neighbours either side.
   *  Swipe or drag sideways, tap a neighbour, or use the arrow keys; numbers glide to their new places. */
  function slider(key, n) {
    const sc = SCALES[key]; const centers = [81, 123, 171, 219, 261];
    const nums = [-2, -1, 0, 1, 2].map((o, i) => {
      const v = n + o; if (v < 1 || v > 10) return ''; const sel = o === 0;
      return `<button class="tap reset abs nowrap" data-act="rd-set" data-arg="${v}" data-glide="rd:${v}" aria-label="${v}"${sel ? ' aria-current="true"' : ''}
        style="left:${centers[i]}px;top:${sel ? 0 : 20}px;transform:translateX(-50%);font-size:${sel ? 56 : 24}px;font-weight:${sel ? 600 : 400};color:#161616;opacity:${sel ? 1 : Math.abs(o) === 1 ? 0.6 : 0.3};line-height:normal;min-width:36px;text-align:center">${v}</button>`;
    }).join('');
    return `${title(sc.q)}
      <div class="abs rd-slider" data-wheel="rd" role="slider" tabindex="0" aria-label="${esc(sc.q)}" aria-valuemin="1" aria-valuemax="10" aria-valuenow="${n}" aria-valuetext="${n}, ${esc(sc.word(n))}"
        style="left:24px;top:400px;width:342px;height:120px;overflow:hidden;touch-action:pan-y;outline:0">${nums}
        <p class="abs nowrap" data-glide="rdw:${esc(sc.word(n))}" style="left:0;top:70px;width:342px;text-align:center;font-size:15px;color:#55524c;pointer-events:none">${esc(sc.word(n))}</p>
        <img class="abs" src="assets/sport/selected-indicator.svg" alt="" style="left:168px;top:102px;width:6px;height:6px">
      </div>`;
  }
  // Body-part chips sit under the soreness slider and appear once soreness is above 1
  let partsShown = false;
  function partChips(d) {
    const show = d.body < 10; const fresh = show && !partsShown; partsShown = show;
    if (!show) return '';
    return `<div class="abs" role="radiogroup" aria-label="Where is it sore?" style="left:24px;top:548px;width:342px;display:flex;flex-wrap:wrap;justify-content:center;gap:10px;${fresh ? 'animation:rdChips .32s cubic-bezier(.32,.72,0,1) both' : ''}">` + PARTS.map((label) => {
      const on = d.part === label;
      return `<button class="tap reset" data-act="rd-part" data-arg="${esc(label)}" role="radio" aria-checked="${on}" style="height:40px;padding:0 18px;border-radius:20px;background:${on ? '#161616' : '#fff'};color:${on ? '#fff' : '#161616'};box-shadow:0 8px 20px rgba(0,0,0,0.08);font-weight:500;font-size:16px">${esc(label)}</button>`;
    }).join('') + '</div><style>@keyframes rdChips{from{opacity:0;transform:translateY(12px)}}</style>';
  }

  const scoreRing = (n, b, size, top) => {
    const r = size / 2 - 4; const C = 2 * Math.PI * r; const sw = size > 100 ? 7 : 6;
    return `<svg class="abs" style="left:${195 - size / 2}px;top:${top}px" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="#e6e4e0" stroke-width="${sw}"/><circle class="rd-ring" data-c="${C.toFixed(1)}" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${b.color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${(C * n / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
      <p class="abs" style="left:${195 - size / 2}px;top:${top + size / 2 - 28}px;width:${size}px;text-align:center;font-weight:300;font-size:${size > 100 ? 48 : 40}px;line-height:56px;color:#161616">${n}</p>`;
  };

  /** Score + the proposed plan change, until the athlete confirms it or keeps the original plan. */
  function proposalStep(d, sg) {
    const n = d.score != null ? d.score : scoreOf(d); const b = bandOf(n); const A = App.adjust; const pl = A.plan(adjustParams(sg));
    return `${scoreRing(n, b, 96, 96)}
      <p class="abs nowrap" style="left:0;top:204px;width:390px;text-align:center;font-weight:600;font-size:22px;color:#161616">${esc(b.label)}</p>
      ${A.summaryCard(pl.summary, 252)}
      <div class="scroll" data-scroll="rd-review" style="top:364px;height:288px">
        <div style="position:relative;height:${pl.rows.length * 70 + 8}px">${A.rows(pl)}</div>
      </div>
      ${A.primaryBtn('Confirm changes', 'rd-confirm', 668, 24, 342)}
      <button class="tap reset abs nowrap" data-act="rd-keep" style="left:24px;top:727.5px;width:342px;height:44px;font-weight:500;font-size:16px;color:#161616;text-align:center">Keep original plan</button>`;
  }

  /** Settled: the score and the answers, with a way to redo the check. */
  function answersStep(d) {
    const n = d.score != null ? d.score : scoreOf(d); const b = bandOf(n);
    const row = (k, v, warn) => `<div style="display:flex;justify-content:space-between;padding:14px 20px;border-top:1px solid #e6e4e0"><span style="font-size:15px;color:#55524c">${k}</span><span style="font-weight:500;font-size:15px;color:${warn ? AMBER : '#161616'}">${esc(v)}</span></div>`;
    const status = d.status === 'confirmed' ? 'Plan adjusted' : d.status === 'kept' ? 'Original plan kept' : '';
    return `${scoreRing(n, b, 128, 150)}
      <p class="abs nowrap" style="left:0;top:300px;width:390px;text-align:center;font-weight:600;font-size:24px;color:#161616">${esc(b.label)}</p>
      <div class="abs" style="left:24px;top:350px;width:342px;border-radius:24px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
        <div style="margin-top:-1px">${row('Sleep', `${d.sleep}/10 · ${SCALES.sleep.word(d.sleep)}`, d.sleep <= 4)}${row('Energy', `${d.energy}/10 · ${SCALES.energy.word(d.energy)}`, d.energy <= 4)}${row('Muscles', `${d.body}/10 · ${d.body < 10 && d.part ? d.part : SCALES.body.word(d.body)}`, d.body <= 6)}</div></div>
      ${status ? `<p class="abs nowrap" style="left:0;top:530px;width:390px;text-align:center;font-size:15px;color:#55524c">${status}</p>` : ''}
      <button class="tap reset abs nowrap" data-act="rd-redo" style="left:120px;top:688px;width:150px;height:56px;border-radius:28px;background:#fff;box-shadow:0 8px 20px rgba(0,0,0,0.1);font-weight:500;font-size:17px;color:#161616;text-align:center">Redo check</button>`;
  }

  const stepOf = (p, d) => (stepsFor(d).includes(p.step) ? p.step : 'sleep');
  App.screen('readiness', {
    render(p) {
      const d = draft(); const steps = stepsFor(d); const step = stepOf(p, d);
      const exit = `<button class="tap reset abs step-fixed" data-act="rd-exit" aria-label="Back to Today" style="left:5.8px;top:34px;height:44px;padding:0 12px 0 14px;display:flex;align-items:center;gap:8px;font-weight:500;font-size:16px;color:#161616">${caret}Today</button>`;
      if (step === 'result') {
        const r = readinessOf() || d; const sg = pendingChange(r);
        return `<div class="screen">${UI.statusBar()}${exit}${sg ? proposalStep(r, sg) : answersStep(r)}${UI.homeIndicator()}</div>`;
      }
      if (step !== 'body') partsShown = d.body < 10;
      const body = slider(step, d[step]) + (step === 'body' ? partChips(d) : '');
      const next = { act: 'rd-next', disabled: step === 'body' && d.body < 10 && !d.part };
      const prog = Math.round(342 * (steps.indexOf(step) + 1) / (steps.length - 1));
      return `<div class="screen swipe-steps">${UI.statusBar()}${exit}
        <div class="abs step-fixed" style="left:24px;top:92px;width:342px;height:4px;border-radius:2px;background:#e6e4e0"></div>
        <div class="abs step-fixed step-progress" style="left:24px;top:92px;width:${prog}px;height:4px;border-radius:2px;background:#161616"></div>
        ${body}
        ${UI.stepBar({ act: 'rd-back' }, next)}${UI.homeIndicator()}</div>`;
    },
    onMount(root, p) {
      const ring = root.querySelector('.rd-ring');
      if (ring && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const C = +ring.dataset.c; ring.animate([{ strokeDasharray: `0 ${C}` }, { strokeDasharray: ring.getAttribute('stroke-dasharray') }], { duration: 700, delay: 200, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'backwards' });
      }
      const sl = root.querySelector('.rd-slider'); if (!sl) return;
      // dragging and the mouse wheel go through App.wheel (registered below); arrow keys step by one
      sl.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { setValue(1, true); e.preventDefault(); } if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { setValue(-1, true); e.preventDefault(); } });
    },
  });
  function setValue(v, relative) {
    const p = App.current().params; const d = draft(); const key = stepOf(p, d); if (!SCALES[key]) return false;
    const n = Math.max(1, Math.min(10, relative ? d[key] + v : v)); if (n === d[key]) return false;
    d[key] = n; if (key === 'body' && n === 10) d.part = null;
    App.save(); App.render(); const sl = document.querySelector('#screen .rd-slider'); if (sl) sl.focus({ preventScroll: true });
    return true;
  }
  App.wheel('rd', { axis: 'x', step: 44, move: (n) => setValue(n, true) });
  App.act('rd-set', (v) => setValue(+v));
  App.act('rd-part', (v) => { draft().part = v; App.save(); App.render(); });
  App.act('rd-next', () => {
    const p = App.current().params; const d = draft(); const step = stepOf(p, d);
    if (step === 'body' && d.body < 10 && !d.part) return;
    const nx = STEPS[STEPS.indexOf(step) + 1];
    if (nx === 'result') {
      const r = { sleep: d.sleep, energy: d.energy, body: d.body, part: d.body < 10 ? d.part : null, score: scoreOf(d) };
      r.status = plannedWorkout() && suggestion(r) ? 'pending' : 'none';
      App.update(() => { rec().readiness = r; });
    }
    App.step({ step: nx }, 1);
  });
  App.act('rd-back', () => {
    const p = App.current().params; const d = draft(); const steps = stepsFor(d); const i = steps.indexOf(stepOf(p, d));
    if (i <= 0) return App.actions['rd-exit']();
    App.step({ step: steps[i - 1] }, -1);
  });
  App.act('rd-exit', () => (App.routes.length > 1 ? App.back() : App.tab('today')));
  App.act('rd-confirm', () => {
    const r = readinessOf(); const sg = pendingChange(r); if (!sg) return;
    const res = App.adjust.apply(adjustParams(sg)); if (!res) return;
    r.status = 'confirmed';
    App.tab('today'); // persists + renders
    App.toast(res.pl.copy.toast, { undo: () => App.update((s) => { res.undo(s); const x = (s.days[today()] || {}).readiness; if (x) x.status = 'pending'; }) });
  });
  App.act('rd-keep', () => {
    const r = readinessOf(); if (!r) return;
    App.update(() => { r.status = 'kept'; });
    App.actions['rd-exit']();
  });
  App.act('rd-redo', () => {
    const r = readinessOf();
    App.step({ step: 'sleep', d: { sleep: r.sleep, energy: r.energy, body: r.body, part: r.part } }, 1);
  });

  // ---------- the day at a glance ----------
  App.screen('today-overview', {
    render() {
      const sm = summary();
      const sec = (label, lines) => lines.length ? `<p style="margin:26px 0 8px;font-weight:600;font-size:18px;color:#161616">${label}</p>
        <p style="margin:0;font-size:17px;line-height:26px;color:#33312d">${lines.map(esc).join(' ')}</p>` : '';
      return `<div class="screen">${UI.statusBar()}
        <div class="scroll" data-scroll="ov" style="top:0;bottom:0"><div style="position:relative;padding:118px 24px 160px">
          <p class="abs nowrap" style="left:24px;top:64px;font-weight:600;font-size:36px;color:#161616" role="heading" aria-level="1">Keep in mind</p>
          ${sec('Progression', sm.progression)}${sec('Today', sm.goal)}${sec('From past sessions', sm.past)}
        </div></div>
        <div class="top-fade"></div>
        <button class="tap reset abs" data-act="back" aria-label="Back to Today" style="left:5.5px;top:25px;z-index:45;height:44px;padding:0 12px 0 14px;display:flex;align-items:center;gap:8px;font-weight:500;font-size:16px;color:#161616">${caret}Today</button>
        ${UI.scrollFade()}${UI.tabBar('today')}${UI.homeIndicator()}</div>`;
    },
  });

  App.act('open-readiness', () => App.go('readiness', { step: readinessOf() ? 'result' : 'sleep' }));
  App.act('open-overview', () => App.go('today-overview'));
  App.act('open-load', () => App.go('week-load'));

  // ---------- weekly load page: the number, the comparison, and what each day held (no chart) ----------
  App.screen('week-load', {
    render() {
      const L = weekLoad();
      const rows = L.days.slice().reverse().map((d, i) => {
        const total = d.items.reduce((t, it) => t + mins(it), 0);
        const what = d.items.length ? d.items.map((it) => `${it.kind === 'workout' ? it.title : it.name} · ${mins(it)} min`).join('<br>') : 'Rest';
        const label = `${F.wd(d.iso)} ${+d.iso.slice(8)} ${F.monthShort(d.iso)}`;
        return `<div style="display:flex;justify-content:space-between;gap:12px;padding:14px 18px;${i ? 'border-top:1px solid #e6e4e0' : ''}">
          <div><p style="margin:0;font-weight:500;font-size:16px;color:#161616">${label}</p><p style="margin:4px 0 0;font-size:14px;line-height:20px;color:#55524c">${what}</p></div>
          <p style="margin:0;font-size:16px;color:${total ? '#161616' : '#a9a6a0'};white-space:nowrap">${total ? `${total} min` : '–'}</p></div>`;
      }).join('');
      const spike = L.pct != null && L.pct > 30;
      return `<div class="screen">${UI.statusBar()}
        <div class="scroll" data-scroll="load" style="top:0;bottom:0"><div style="position:relative;padding:118px 24px 160px">
          <p class="abs nowrap" style="left:24px;top:64px;font-weight:600;font-size:36px;color:#161616" role="heading" aria-level="1">Weekly load</p>
          <p style="margin:16px 0 0;display:flex;align-items:baseline;gap:6px;color:#161616"><span style="font-weight:300;font-size:56px;line-height:64px">${L.now}</span><span style="font-size:18px">min</span></p>
          <p style="margin:2px 0 0;font-size:16px;color:${spike ? '#b7791f' : '#55524c'}">Last 7 days · ${deltaText(L.pct)}${L.prev ? ` (${L.prev} min)` : ''}</p>
          <div style="margin-top:24px;background:#fff;border-radius:24px;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">${rows}</div>
        </div></div>
        <div class="top-fade"></div>
        <button class="tap reset abs" data-act="back" aria-label="Back to Today" style="left:5.5px;top:25px;z-index:45;height:44px;padding:0 12px 0 14px;display:flex;align-items:center;gap:8px;font-weight:500;font-size:16px;color:#161616">${caret}Today</button>
        ${UI.scrollFade()}${UI.tabBar('today')}${UI.homeIndicator()}</div>`;
    },
  });
})();
