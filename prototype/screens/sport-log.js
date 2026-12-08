/* Sport log — page 07 frames 89–93 (310:4245, 310:4268, 310:4290, 310:4324, 310:4345).
 * Route 'sport-log' { iso, itemId, step?: 'type'|'effort'|'notes'|'summary', back?: step, draft }
 * Saving marks App.day(iso).items[itemId] done with item.log and returns to Today (frame 94). */
(function () {
  const { esc } = UI;
  const A = 'assets/sport/';
  const TYPES = ['Skill', 'Conditioning', 'Power training'];
  const STEPS = ['type', 'duration', 'effort', 'notes', 'summary'];
  const PROGRESS = { type: 86, duration: 171, effort: 257, notes: 342, summary: 342 };
  const MIN = 10, MAX = 180, STEP = 5;
  /** Several focus areas can be picked; a typed one is added to them. */
  const typeLabel = (d) => [...d.types, ...(d.custom.trim() ? [d.custom.trim()] : [])].join(' · ');
  const files = {}; // itemId -> { url } object URLs for attached photos (not persisted)

  /** Effort bands used by the effort picker, summary and Today card. */
  const band = (n) => (n <= 4 ? { label: 'Easy', dot: 'band-dot-easy.svg' } : n <= 7 ? { label: 'Moderate', dot: 'band-dot-moderate.svg' } : { label: 'Hard', dot: 'band-dot-hard.svg' });
  App.effortBand = band;

  const findItem = (p) => App.day(p.iso).items.find((i) => i.id === p.itemId) || null;
  const params = () => App.current().params;
  const draftOf = (p) => {
    if (!p.draft) {
      const it = findItem(p); const log = (it && it.log) || {};
      const prevTypes = log.types || (log.type ? [log.type] : []);
      const types = prevTypes.filter((t) => TYPES.includes(t)); const custom = prevTypes.filter((t) => !TYPES.includes(t)).join(', ');
      p.draft = { types, custom, minutes: log.minutes || (it && it.minutes) || 90, effort: log.effort || 4, notes: log.notes || '', photo: log.photo || null };
    }
    return p.draft;
  };

  // the caret at the top leaves the log and returns to the page it was opened from (Today); Back / Next at the bottom move between steps
  const fromLabel = () => { const prev = App.routes[App.routes.length - 2]; return ({ today: 'Today', calendar: 'Calendar', 'sport-summary': 'Summary' })[prev ? prev.name : 'today'] || 'Back'; };
  const header = (step) => `
    ${UI.statusBar()}
    <button class="tap reset abs step-fixed" data-act="sl-exit" aria-label="Back to ${fromLabel()}" style="left:5.8px;top:34px;height:44px;padding:0 12px 0 14px;display:flex;align-items:center;gap:8px;font-weight:500;font-size:16px;color:#161616">
      <svg width="9.2" height="16.2" viewBox="0 0 9.2 16.2" fill="none" aria-hidden="true"><path d="M8.1 1.1L1.1 8.1L8.1 15.1" stroke="#161616" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${fromLabel()}</button>
    <div class="abs step-fixed" style="left:24px;top:92px;width:342px;height:4px;border-radius:2px;background:#e6e4e0"></div>
    <div class="abs step-fixed step-progress" style="left:24px;top:92px;width:${PROGRESS[step]}px;height:4px;border-radius:2px;background:#161616"></div>`;

  const title = (text) => `<p class="abs nowrap" style="left:0;width:390px;text-align:center;top:226px;font-weight:600;font-size:30px;color:#161616">${text}</p>`;

  // the + sits centred right under the step's choices; its menu opens just above it
  // step-fixed: it stays still while the steps slide past underneath it, from the first step to Notes
  const ATTACH_TOP = { type: 574, duration: 574, effort: 574, notes: 574 }; // one spot on every step
  const plusAttach = (step) => `<button class="tap reset abs step-fixed" data-act="sl-attach-menu" aria-label="Attach photo or file" style="left:167px;top:${ATTACH_TOP[step]}px;width:56px;height:56px;border-radius:28px">
      <img src="${A}plus-attach.svg" alt="" width="116" height="116" style="position:absolute;left:-30px;top:-18px;max-width:none"></button>`;

  const bar = (step, d) => step === 'summary'
    ? UI.stepBar({ act: 'sl-back' }, { act: 'sl-save', label: 'Save practice' })
    : UI.stepBar({ act: 'sl-back' }, { act: 'sl-next', disabled: step === 'type' && !typeLabel(d) });

  function stepType(d) {
    const opts = TYPES.map((t, i) => {
      const on = d.types.includes(t);
      return `<button class="tap reset abs" data-act="sl-type" data-arg="${t}" aria-pressed="${on}" style="left:85px;top:${326 + i * 56}px;width:220px;height:48px;border-radius:24px;background:${on ? '#161616' : '#fff'};color:${on ? '#fff' : '#161616'};box-shadow:0 12px 30px rgba(0,0,0,0.08);font-weight:500;font-size:17px;text-align:center">${t}</button>`;
    }).join('');
    const customOn = !!d.custom.trim();
    return `${title('What did you work on?')}${opts}
      <div class="abs" style="left:87px;top:499px;width:218px;height:51px;border-radius:24px;background:#fff;border:1px solid ${customOn ? '#161616' : 'rgba(255,255,255,0.95)'};box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
        <input data-input="sl-custom" value="${esc(d.custom)}" placeholder="Something else…" aria-label="Something else"
          style="position:absolute;left:0;top:0;width:100%;height:100%;border:0;outline:0;background:transparent;padding:0 18px;font-size:17px;color:#161616">
      </div>
      ${plusAttach('type')}`;
  }

  function stepDuration(d) {
    const pct = (d.minutes - MIN) / (MAX - MIN);
    const h = Math.floor(d.minutes / 60), m = d.minutes % 60;
    const big = h ? `${h}<span style="font-size:24px;font-weight:500;margin:0 6px 0 3px">h</span>${m ? `${m}<span style="font-size:24px;font-weight:500;margin-left:3px">min</span>` : ''}` : `${m}<span style="font-size:24px;font-weight:500;margin-left:4px">min</span>`;
    return `${title('How long?')}
      <p class="abs nowrap sl-dur-val" style="left:0;width:390px;text-align:center;top:372px;font-size:56px;font-weight:600;color:#161616;line-height:normal">${big}</p>
      <div class="abs" style="left:40px;top:478px;width:310px;height:44px">
        <div class="abs" style="left:0;top:20px;width:310px;height:4px;border-radius:2px;background:#e6e4e0"></div>
        <div class="abs sl-dur-fill" style="left:0;top:20px;width:${(pct * 310).toFixed(1)}px;height:4px;border-radius:2px;background:#161616"></div>
        <div class="abs sl-dur-knob" style="left:${(pct * 310 - 14).toFixed(1)}px;top:8px;width:28px;height:28px;border-radius:14px;background:#fff;box-shadow:0 2px 10px rgba(0,0,0,0.18),0 0 0 1px rgba(0,0,0,0.04);pointer-events:none"></div>
        <input type="range" data-input="sl-minutes" min="${MIN}" max="${MAX}" step="${STEP}" value="${d.minutes}" aria-label="Duration in minutes"
          style="position:absolute;left:-14px;top:0;width:338px;height:44px;opacity:0;margin:0;cursor:pointer;touch-action:pan-y">
      </div>
      <p class="abs nowrap" style="left:40px;top:526px;font-size:13px;color:#73706b">${MIN} min</p>
      <p class="abs nowrap" style="right:40px;top:526px;font-size:13px;color:#73706b">${MAX / 60} h</p>
      ${plusAttach('duration')}`;
  }

  function stepEffort(d) {
    const centers = [81, 123, 171, 219, 261]; const n = d.effort;
    const nums = [-2, -1, 0, 1, 2].map((o, i) => {
      const v = n + o; if (v < 1 || v > 10) return '';
      const sel = o === 0;
      return `<button class="tap reset abs nowrap" data-act="sl-effort" data-arg="${v}" data-glide="eff:${v}" aria-label="Effort ${v}"${sel ? ' aria-current="true"' : ''}
        style="left:${centers[i]}px;top:${sel ? 0 : 20}px;transform:translateX(-50%);font-size:${sel ? 56 : 24}px;font-weight:${sel ? 600 : 400};color:#161616;opacity:${sel ? 1 : Math.abs(o) === 1 ? 0.6 : 0.3};line-height:normal;min-width:36px;text-align:center">${v}</button>`;
    }).join('');
    const b = band(n);
    return `${title('How hard was it?')}
      <div class="abs" data-wheel="effort" style="left:24px;top:400px;width:342px;height:120px;overflow:hidden;touch-action:pan-y">
        ${nums}
        <div class="abs nowrap" data-glide="effw:${b.label}" style="left:147px;top:70px;display:flex;align-items:center;gap:6px;font-size:15px;color:#55524c;pointer-events:none">
          <img src="${A}${b.dot}" alt="" width="8" height="8">${b.label}</div>
        <img class="abs" src="${A}selected-indicator.svg" alt="" style="left:168px;top:102px;width:6px;height:6px">
      </div>
      ${plusAttach('effort')}`;
  }

  function attachThumb(d, size, radius) {
    const f = files[params().itemId];
    if (d.photo && d.photo.kind === 'photo' && f && f.url) return `<img src="${f.url}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`;
    const s = size / 48; // placeholder lines from the frame (document thumbnail)
    return `<div class="abs" style="left:${8 * s}px;top:${12 * s}px;width:${28 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.5)"></div>
      <div class="abs" style="left:${8 * s}px;top:${20 * s}px;width:${22 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></div>
      <div class="abs" style="left:${8 * s}px;top:${28 * s}px;width:${30 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></div>`;
  }

  function stepNotes(d) {
    const hasPhoto = !!d.photo;
    return `${title('Anything else?')}
      <div class="abs" style="left:24px;top:326px;width:342px;height:176px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
        <textarea data-input="sl-notes" placeholder="Anything else…" aria-label="Notes"
          style="position:absolute;left:18px;top:16px;width:304px;height:${hasPhoto ? 84 : 144}px;border:0;outline:0;resize:none;background:transparent;padding:0;font-size:17px;line-height:normal;color:#161616">${esc(d.notes)}</textarea>
        ${hasPhoto ? `<div class="abs" style="left:19px;top:111px;width:48px;height:48px;border-radius:12px;background:#f0f2f5;overflow:hidden" title="${esc(d.photo.name)}">${attachThumb(d, 48)}</div>
          <button class="tap reset abs" data-act="sl-remove-photo" aria-label="Remove ${esc(d.photo.name)}" style="left:51px;top:99px;width:30px;height:30px">
            <img src="${A}remove-photo.svg" alt="" class="abs" style="left:6px;top:6px;width:18px;height:18px">
            <img src="${A}remove-x.svg" alt="" class="abs" style="left:11.25px;top:11.25px;width:7.5px;height:7.5px"></button>` : ''}
      </div>
      ${plusAttach('notes')}`;
  }

  const fmtMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);

  function stepSummary(d) {
    const b = band(d.effort);
    const row = (label, value, step, last) => `<div style="position:relative;padding:16px 20px 16px">
        <p style="font-weight:500;font-size:13px;line-height:15px;color:#55524c;margin-bottom:7px">${label}</p>
        ${value}
        <button class="tap reset abs" data-act="sl-edit" data-arg="${step}" aria-label="Edit ${label.toLowerCase()}" style="right:0;top:0;width:90px;height:48px">
          <span class="abs nowrap" style="left:41px;top:15px;font-weight:500;font-size:15px;color:#161616">Edit</span></button>
        ${last ? '' : '<span class="abs" style="left:20px;bottom:0;width:302px;height:1px;background:#e6e4e0"></span>'}
      </div>`;
    const val = (t, muted) => `<p style="font-size:16px;line-height:19px;color:${muted ? '#73706b' : '#161616'};width:236px;overflow-wrap:break-word">${t}</p>`;
    const notes = d.notes.trim() ? `<p style="font-size:16px;line-height:19px;color:#161616;width:236px;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden">${esc(d.notes.trim())}</p>` : val('—', true);
    const photo = d.photo ? `<div style="display:flex;align-items:center;gap:12px"><div style="position:relative;width:40px;height:40px;border-radius:10px;background:#f0f2f5;overflow:hidden;flex:none">${attachThumb(d, 40)}</div>
        <p style="font-size:16px;line-height:19px;color:#161616;width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(d.photo.name)}</p></div>` : val('—', true);
    return `${title('Summary')}
      <div class="abs" style="left:24px;top:286px;width:342px;display:flex;flex-direction:column;align-items:center">
        <div style="width:342px;background:#fff;border-radius:24px;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
          ${row('What you worked on', val(esc(typeLabel(d))), 'type')}
          ${row('Duration', val(fmtMin(d.minutes)), 'duration')}
          ${row('How hard', `<p style="display:flex;align-items:center;gap:6px;font-size:16px;line-height:19px;color:#161616"><img src="${A}${b.dot}" alt="" width="8" height="8">${d.effort} · ${b.label}</p>`, 'effort')}
          ${row('Notes', notes, 'notes')}
          ${row(d.photo && d.photo.kind === 'file' ? 'File' : 'Photo', photo, 'notes', true)}
        </div>
      </div>`;
  }

  function attachMenu(step) {
    const t = ATTACH_TOP[step] || 574;
    return `<button class="tap reset abs" data-act="sl-attach-close" aria-label="Close" style="left:0;top:0;width:390px;height:844px;background:rgba(0,0,0,0.25);z-index:40;cursor:default"></button>
      <button class="tap reset abs" data-act="sl-attach-close" aria-label="Close attach menu" style="left:167px;top:${t}px;width:56px;height:56px;border-radius:28px;z-index:41">
        <img src="${A}plus-open.svg" alt="" width="116" height="116" style="position:absolute;left:-30px;top:-18px;max-width:none"></button>
      <div class="abs" style="left:90px;top:${t - 130}px;width:210px;height:116px;border-radius:20px;background:#fff;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden;z-index:41">
        <label class="tap abs" style="left:0;top:0;width:210px;height:57px;display:block">
          <input type="file" accept="image/*" data-input="sl-file" data-kind="photo" class="hidden">
          <img src="${A}camera.svg" alt="" class="abs" style="left:19.2px;top:18.2px;width:19.6px;height:15.6px">
          <img src="${A}lens.svg" alt="" class="abs" style="left:26.5px;top:25px;width:7px;height:7px">
          <span class="abs nowrap" style="left:54px;top:12px;font-weight:500;font-size:17px;color:#161616">Photo</span>
          <span class="abs nowrap" style="left:54px;top:33px;font-size:12px;color:#55524c">Camera or library</span></label>
        <div class="abs" style="left:16px;top:57px;width:178px;height:1px;background:#e6e4e0"></div>
        <label class="tap abs" style="left:0;top:58px;width:210px;height:58px;display:block">
          <input type="file" accept=".csv,.pdf,.xlsx,.xls,.numbers,text/csv,application/pdf" data-input="sl-file" data-kind="file" class="hidden">
          <img src="${A}file.svg" alt="" class="abs" style="left:21.2px;top:17.2px;width:15.6px;height:19.6px">
          <span class="abs nowrap" style="left:54px;top:12px;font-weight:500;font-size:17px;color:#161616">File</span>
          <span class="abs nowrap" style="left:54px;top:33px;font-size:12px;color:#55524c">Sheet, CSV, PDF</span></label>
      </div>`;
  }

  App.screen('sport-log', {
    render(p) {
      const item = findItem(p);
      if (!item) return `<div class="screen">${UI.statusBar()}<button class="tap reset abs" data-act="back" style="left:24px;top:60px;font-size:17px;text-decoration:underline">Back</button>${UI.homeIndicator()}</div>`;
      if (!p.step) p.step = item.status === 'done' && item.log ? 'summary' : 'type';
      const d = draftOf(p);
      const body = { type: stepType, duration: stepDuration, effort: stepEffort, notes: stepNotes, summary: stepSummary }[p.step](d);
      const leaving = p.step === 'summary' && plusLeaving; plusLeaving = false;
      const plusOut = leaving ? `<div class="abs step-fixed sl-plus-out" aria-hidden="true" style="left:167px;top:574px;width:56px;height:56px;pointer-events:none;opacity:0"><img src="${A}plus-attach.svg" alt="" width="116" height="116" style="position:absolute;left:-30px;top:-18px;max-width:none"></div>` : '';
      return `<div class="screen swipe-steps">${header(p.step)}${body}${plusOut}${bar(p.step, d)}${p.menu ? attachMenu(p.step) : ''}
        <div class="home-indicator" style="background:#161616"></div></div>`;
    },
    onMount(root, p) {
      // back from the Summary to a step: the + comes back in the same spot
      const plus = root.querySelector('[data-act="sl-attach-menu"].step-fixed');
      if (plus && prevStep === 'summary' && !p.menu) plus.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.32,.72,0,1)' });
      prevStep = p.step;
      const out = root.querySelector('.sl-plus-out');
      if (out) out.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.6)' }], { duration: 240, easing: 'ease-in' });
      if (out) setTimeout(() => out.remove(), 260);
    },
  });

  function setEffort(v) { const p = params(); const n = Math.max(1, Math.min(10, v)); if (n === p.draft.effort) return false; p.draft.effort = n; App.setParams({}); return true; }
  App.wheel('effort', { axis: 'x', step: 46, move: (n) => setEffort(params().draft.effort + n) });
  let prevStep = null; // the step shown at the last mount
  let plusLeaving = false; // set when a step hands over to the Summary, so the pinned + fades out there
  function goStep(step, dir) {
    if (step === 'summary' && params().step !== 'summary') plusLeaving = true; const p = params(); App.step({ step, menu: false, back: undefined }, dir || (STEPS.indexOf(step) >= STEPS.indexOf(p.step) ? 1 : -1)); }

  App.act('sl-type', (t) => {
    const d = params().draft; d.types = d.types.includes(t) ? d.types.filter((x) => x !== t) : TYPES.filter((x) => x === t || d.types.includes(x));
    App.setParams({});
  });
  App.input('sl-minutes', (v) => {
    const d = params().draft; d.minutes = +v; const pct = (d.minutes - MIN) / (MAX - MIN);
    const root = document.querySelector('#screen');
    const knob = root.querySelector('.sl-dur-knob'), fill = root.querySelector('.sl-dur-fill'), val = root.querySelector('.sl-dur-val');
    if (knob) knob.style.left = (pct * 310 - 14).toFixed(1) + 'px'; if (fill) fill.style.width = (pct * 310).toFixed(1) + 'px';
    if (val) { const h = Math.floor(d.minutes / 60), m = d.minutes % 60;
      val.innerHTML = h ? `${h}<span style="font-size:24px;font-weight:500;margin:0 6px 0 3px">h</span>${m ? `${m}<span style="font-size:24px;font-weight:500;margin-left:3px">min</span>` : ''}` : `${m}<span style="font-size:24px;font-weight:500;margin-left:4px">min</span>`; }
    App.save();
  });
  App.input('sl-custom', (v, el) => {
    const p = params(); p.draft.custom = v;
    const next = document.querySelector('[data-act="sl-next"]'); if (next) next.toggleAttribute('disabled', !typeLabel(p.draft));
    el.parentElement.style.borderColor = v.trim() ? '#161616' : 'rgba(255,255,255,0.95)';
    App.save();
  });
  App.act('sl-effort', (v) => setEffort(+v));
  App.input('sl-notes', (v) => { params().draft.notes = v; App.save(); });

  App.act('sl-next', () => {
    const p = params(); if (p.step === 'type' && !typeLabel(p.draft)) return;
    if (p.back === 'summary') return goStep('summary');
    goStep(STEPS[STEPS.indexOf(p.step) + 1]);
  });
  App.act('sl-back', () => {
    const p = params();
    if (p.menu) return App.setParams({ menu: false });
    if (p.back === 'summary') return goStep('summary', -1);
    const i = STEPS.indexOf(p.step);
    if (i <= 0) return App.actions['sl-exit']();
    goStep(STEPS[i - 1], -1);
  });
  App.act('sl-exit', () => (App.routes.length > 1 ? App.back() : App.tab('today')));
  App.act('sl-edit', (step) => App.step({ step, back: 'summary', menu: false }, -1));

  App.act('sl-attach-menu', () => App.setParams({ menu: true }));
  App.act('sl-attach-close', () => App.setParams({ menu: false }));
  App.input('sl-file', (v, el) => {
    const f = el.files && el.files[0]; if (!f) return;
    const p = params(); const kind = el.dataset.kind;
    if (files[p.itemId] && files[p.itemId].url) URL.revokeObjectURL(files[p.itemId].url);
    files[p.itemId] = kind === 'photo' ? { url: URL.createObjectURL(f) } : {};
    p.draft.photo = { name: f.name, kind };
    App.setParams({ menu: false });
  });
  App.act('sl-remove-photo', () => {
    const p = params(); const prev = p.draft.photo; p.draft.photo = null; App.setParams({});
    App.toast(`${prev.kind === 'file' ? 'File' : 'Photo'} removed`, { undo: () => { const q = App.current().params; if (q.draft) { q.draft.photo = prev; App.setParams({}); } } });
  });

  App.act('sl-save', () => {
    const p = params(); const d = p.draft; const iso = p.iso, itemId = p.itemId;
    const item = findItem(p); if (!item || !typeLabel(d)) return;
    const before = { status: item.status, minutes: item.minutes, log: item.log ? App.clone(item.log) : null };
    const types = [...d.types, ...(d.custom.trim() ? [d.custom.trim()] : [])];
    const log = { type: typeLabel(d), types, minutes: d.minutes, effort: d.effort, notes: d.notes.trim(), photo: d.photo ? { name: d.photo.name, kind: d.photo.kind } : null };
    App.update((s) => {
      item.status = 'done'; item.log = log; item.minutes = d.minutes;
      s.sportLogs = (s.sportLogs || []).filter((x) => !(x.iso === iso && x.itemId === itemId));
      s.sportLogs.push({ iso, itemId, sportId: item.sportId, name: item.name, minutes: item.minutes, ...log, savedAt: new Date().toISOString() });
    });
    App.tab('today');
    App.toast('Practice saved', { undo: () => App.update((s) => {
      const it = App.day(iso).items.find((i) => i.id === itemId); if (it) { it.status = before.status; it.log = before.log; it.minutes = before.minutes; }
      s.sportLogs = s.sportLogs.filter((x) => !(x.iso === iso && x.itemId === itemId));
      if (it && before.status === 'done' && before.log) s.sportLogs.push({ iso, itemId, sportId: it.sportId, name: it.name, minutes: it.minutes, ...before.log });
    }) });
  });
})();
