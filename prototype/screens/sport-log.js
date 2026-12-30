/* Sport log — page 07 frames 89–93 (310:4245, 310:4268, 310:4290, 310:4324, 310:4345).
 * Route 'sport-log' { iso, itemId, draft }: everything on one screen. Focus comes from the last log of this sport and length from
 * the schedule; effort is left for the athlete, since only they know it.
 * Saving marks App.day(iso).items[itemId] done with item.log and returns to Today (frame 94). */
(function () {
  const { esc } = UI;
  const A = 'assets/sport/';
  const TYPES = ['Skill', 'Conditioning', 'Power training'];
  const MIN = 10, MAX = 180, STEP = 5;
  /** Several focus areas can be picked; a typed one is added to them. */
  const typeLabel = (d) => [...d.types, ...(d.custom.trim() ? [d.custom.trim()] : [])].join(' · ');
  const fmtMin = (n) => (n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`);
  const files = {}; // itemId -> { url } object URLs for attached photos (not persisted)

  /** Effort bands used by the effort picker, summary and Today card. */
  const band = (n) => (n <= 4 ? { label: 'Easy', dot: 'band-dot-easy.svg' } : n <= 7 ? { label: 'Moderate', dot: 'band-dot-moderate.svg' } : { label: 'Hard', dot: 'band-dot-hard.svg' });
  App.effortBand = band;

  const findItem = (p) => App.day(p.iso).items.find((i) => i.id === p.itemId) || null;
  const params = () => App.current().params;
  /** The last logged practice of the same sport before this one. */
  const lastLog = (p, it) => {
    for (const k of Object.keys(App.s.days).filter((x) => x < p.iso).sort().reverse()) {
      const hit = App.s.days[k].items.find((x) => x.kind === 'sport' && x.status === 'done' && x.log && it && x.sportId === it.sportId); if (hit) return hit.log;
    }
    return {};
  };
  const draftOf = (p) => {
    if (!p.draft) {
      const it = findItem(p); const log = (it && it.log) || {};
      const from = log.type ? log : lastLog(p, it); const prevTypes = from.types || (from.type ? from.type.split(' · ') : []);
      const types = prevTypes.filter((t) => TYPES.includes(t)); const custom = prevTypes.filter((t) => !TYPES.includes(t)).join(', ');
      p.draft = { types, custom, minutes: log.minutes || (it && it.minutes) || 90, effort: log.effort || null, notes: log.notes || '', photo: log.photo || null, seen: log.type ? ORDER.length : 0 };
    }
    return p.draft;
  };

  // the caret at the top leaves the log and returns to the page it was opened from (Today); Back / Next at the bottom move between steps
  const fromLabel = () => { const prev = App.routes[App.routes.length - 2]; return ({ today: 'Today', calendar: 'Calendar', program: 'Program', 'sport-summary': 'Summary' })[prev ? prev.name : 'today'] || 'Back'; };
  const header = (name, sub) => `
    ${UI.statusBar()}
    <button class="tap reset abs" data-act="sl-exit" aria-label="Back to ${fromLabel()}" style="left:5.8px;top:34px;height:44px;padding:0 12px 0 14px;display:flex;align-items:center;gap:8px;font-weight:500;font-size:16px;color:#161616">
      <svg width="9.2" height="16.2" viewBox="0 0 9.2 16.2" fill="none" aria-hidden="true"><path d="M8.1 1.1L1.1 8.1L8.1 15.1" stroke="#161616" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>${fromLabel()}</button>
    <h1 class="abs nowrap" style="margin:0;left:24px;top:84px;width:342px;overflow:hidden;text-overflow:ellipsis;font-weight:600;font-size:28px;line-height:34px;color:#161616">${esc(name)}</h1>
    <p class="abs nowrap" style="left:24px;top:120px;font-size:15px;line-height:20px;color:#55524c">${sub}</p>`;

  const ORDER = ['type', 'duration', 'effort', 'notes'];
  const answered = (d) => (k) => (k === 'type' ? !!typeLabel(d) : k === 'effort' ? !!d.effort : true);
  const complete = (d) => ORDER.every(answered(d));

  const typeBody = (d) => `<div class="fs-opts two">
      ${TYPES.map((x) => `<button class="tap reset fs-pill" data-act="sl-type" data-arg="${x}" aria-pressed="${d.types.includes(x)}">${x}</button>`).join('')}
      <input data-input="sl-custom" value="${esc(d.custom)}" placeholder="Something else…" aria-label="Something else" class="fs-pill"
        style="width:100%;border:1.5px solid ${d.custom.trim() ? '#161616' : 'transparent'};box-sizing:border-box"></div>`;
  const MINUTES = Array.from({ length: (MAX - MIN) / STEP + 1 }, (_, i) => [MIN + i * STEP, String(MIN + i * STEP)]);
  const durationBody = (d) => UI.formWheel({ key: 'f-min', options: MINUTES, value: d.minutes, word: d.minutes >= 60 ? `min · ${fmtMin(d.minutes)}` : 'min', label: 'Minutes', gap: 74, on: (v) => { d.minutes = v; } });
  const effortBody = (d) => UI.formWheel({ key: 'f-eff', options: Array.from({ length: 10 }, (_, i) => [i + 1, String(i + 1)]), value: d.effort, start: 5, word: d.effort ? band(d.effort).label : '', label: 'Effort, 1 to 10', gap: 58,
    on: (v) => { d.effort = v; } });

  function attachThumb(d, size, radius) {
    const f = files[params().itemId];
    if (d.photo && d.photo.kind === 'photo' && f && f.url) return `<img src="${f.url}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`;
    const s = size / 48; // placeholder lines from the frame (document thumbnail)
    return `<div class="abs" style="left:${8 * s}px;top:${12 * s}px;width:${28 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.5)"></div>
      <div class="abs" style="left:${8 * s}px;top:${20 * s}px;width:${22 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></div>
      <div class="abs" style="left:${8 * s}px;top:${28 * s}px;width:${30 * s}px;height:4px;border-radius:2px;background:rgba(85,82,76,0.35)"></div>`;
  }

  const clip = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 3.5v13M3.5 10h13" stroke="#161616" stroke-width="1.9" stroke-linecap="round"/></svg>';
  const notesBody = (d) => `<div class="fs-box" style="height:92px;overflow:hidden">
      <textarea data-input="sl-notes" aria-label="Notes" style="position:absolute;left:18px;top:14px;width:${d.photo ? 200 : 222}px;height:64px;border:0;outline:0;resize:none;background:transparent;padding:0;font-size:16px;line-height:21px;color:#161616">${esc(d.notes)}</textarea>
      ${d.photo ? `<div class="abs" style="right:16px;top:22px;width:48px;height:48px;border-radius:12px;background:#fff;overflow:hidden" title="${esc(d.photo.name)}">${attachThumb(d, 48)}</div>
        <button class="tap reset abs" data-act="sl-remove-photo" aria-label="Remove ${esc(d.photo.name)}" style="right:0;top:0;width:44px;height:44px">
          <img src="${A}remove-photo.svg" alt="" class="abs" style="left:18px;top:13px;width:18px;height:18px"><img src="${A}remove-x.svg" alt="" class="abs" style="left:23.25px;top:18.25px;width:7.5px;height:7.5px"></button>`
      : `<button class="tap reset abs" data-act="sl-attach-menu" aria-label="Attach photo or file" style="right:10px;top:24px;width:44px;height:44px;border-radius:22px;background:#fff;display:grid;place-items:center">${clip}</button>`}</div>`;

  function attachMenu() {
    const t = 730; // just above Save
    return `<button class="tap reset abs" data-act="sl-attach-close" aria-label="Close" style="left:0;top:0;width:390px;height:844px;background:rgba(0,0,0,0.25);z-index:40;cursor:default"></button>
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
      const d = draftOf(p); const lock = UI.formLocks(ORDER, answered(d));
      const sec = (id, title, value, body) => UI.formSection({ id, title, value, locked: lock[id], body });
      return `<div class="screen">${header(item.name, App.fmt.wdMonDay(p.iso))}
        <div class="scroll" data-scroll="sl" style="top:148px;bottom:0"><div class="fs-list">
          ${sec('type', 'What did you work on?', '', typeBody(d))}
          ${sec('duration', 'How long?', '', durationBody(d))}
          ${sec('effort', 'How hard was it?', '', effortBody(d))}
          ${sec('notes', 'Notes', '', notesBody(d))}
        </div></div>
        ${UI.stepBar(null, { act: 'sl-save', label: 'Save practice', id: 'sl-save', disabled: !complete(d) })}${p.menu ? attachMenu() : ''}
        <div class="home-indicator" style="background:#161616"></div></div>`;
    },
    onMount(root, p) { if (p.draft) UI.formMount(root, { box: p.draft, ids: ORDER, answered: (k) => answered(p.draft)(k) }); },
  });

  App.act('sl-type', (t) => {
    const d = params().draft; d.types = d.types.includes(t) ? d.types.filter((x) => x !== t) : TYPES.filter((x) => x === t || d.types.includes(x));
    App.setParams({});
  });
  App.input('sl-custom', (v, el) => {
    const p = params(); p.draft.custom = v;
    // typing unlocks what's below without a redraw, so the keyboard stays up
    const lock = UI.formLocks(ORDER, answered(p.draft));
    document.querySelectorAll('#screen .fs').forEach((s) => { const on = !!lock[s.dataset.fs]; s.toggleAttribute('data-locked', on); s.inert = on; }); UI.formPaint();
    const save = document.getElementById('sl-save'); if (save) save.disabled = !complete(p.draft);
    el.style.borderColor = v.trim() ? '#161616' : 'transparent';
    App.save();
  });
  App.input('sl-notes', (v) => { params().draft.notes = v; App.save(); });

  App.act('sl-exit', () => (App.routes.length > 1 ? App.back() : App.tab('today')));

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
    const item = findItem(p); if (!item || !complete(d)) return;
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
