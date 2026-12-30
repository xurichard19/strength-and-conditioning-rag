/* You tab — page 07 frames 95–112.
 * Routes: 'you' (95/96/110) · 'you-edit' {field} (99–105) · 'you-notifications' (97) · overlay 'you-add-note' (98)
 *         'you-sports' (106) · 'you-sport' {id} (107) · 'you-sport-edit' {id?} (108 add / 109 edit)
 *         'you-about' (111) · 'you-account' (112) */
(function () {
  const { esc } = UI;
  const A = 'assets/you/';
  const SA = 'assets/sport/';
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAY_LONG = { Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday' };
  const SPORTS = [
    { key: 'Soccer', label: 'Football (soccer)' }, { key: 'Basketball', label: 'Basketball' }, { key: 'Volleyball', label: 'Volleyball' },
    { key: 'Baseball', label: 'Baseball' }, { key: 'Tennis', label: 'Tennis' }, { key: 'Rugby', label: 'Rugby' },
    { key: 'Hockey', label: 'Hockey' }, { key: 'Running', label: 'Running' }, { key: 'Swimming', label: 'Swimming' },
  ];
  const INTENSITY = { Easy: { label: 'Easy', dot: 'band-dot-easy.svg' }, Medium: { label: 'Moderate', dot: 'band-dot-moderate.svg' }, Hard: { label: 'Hard', dot: 'band-dot-hard.svg' } };

  // Option lists for the edit screens (frames 101–105)
  const FIELDS = {
    goal: { title: 'Goal', group: 'Training' },
    days: { title: 'Days', group: 'Training' },
    minutes: { title: 'Session', group: 'Training', options: [30, 45, 60, 75, 90].map((v) => ({ v, label: `${v} min` })) },
    equipment: { title: 'Equipment', group: 'Training', options: [
      { v: 'Full gym', label: 'A full gym' }, { v: 'Home setup', label: 'A setup at home' },
      { v: 'Dumbbells', label: 'A couple of dumbbells' }, { v: 'Bodyweight', label: 'Nothing but me' }] },
    experience: { title: 'Gym experience', group: 'Training', options: [
      { v: 'Beginner', label: 'Beginner', sub: 'Less than 1 year' }, { v: 'Intermediate', label: 'Intermediate', sub: '1–3 years' },
      { v: 'Advanced', label: 'Advanced', sub: '3–5 years' }] },
    priority: { title: 'Priority', group: 'Sports', options: [
      { v: 'Sport', label: 'Sport first' }, { v: 'Balanced', label: 'Balanced' }, { v: 'Lifting', label: 'Lifting first' }] },
    units: { title: 'Units', group: 'Settings', options: [{ v: 'kg', label: 'Kilograms (kg)' }, { v: 'lb', label: 'Pounds (lb)' }] },
    theme: { title: 'Theme', group: 'Settings', options: [{ v: 'System', label: 'Match my phone' }, { v: 'Light', label: 'Light' }, { v: 'Dark', label: 'Dark' }] },
  };
  const NOTIFS = {
    training: [
      { key: 'workoutReminder', label: 'Workout reminders', icon: 'icon-bell.svg', w: 16.8, h: 19.3, x: 3.6, y: 3.85 },
      { key: 'nightBefore', label: 'Night-before preview', icon: 'icon-calendar.svg', w: 18.8, h: 19.3, x: 2.6, y: 2.1 },
      { key: 'logPractice', label: 'Log practice after sport', icon: 'icon-ball.svg', w: 19.8, h: 19.8, x: 2.1, y: 2.1 }],
    arcel: [
      { key: 'planChanges', label: 'Plan changes', icon: 'icon-swap.svg', w: 17.8, h: 13.8, x: 3.1, y: 5.1 },
      { key: 'weeklySummary', label: 'Weekly summary', icon: 'icon-summary.svg', w: 17.8, h: 14.8, x: 3.1, y: 6.1 }],
  };
  const NOTIF_DEFAULTS = { workoutReminder: true, nightBefore: false, logPractice: true, planChanges: true, weeklySummary: false };
  const notif = (s) => ({ ...NOTIF_DEFAULTS, ...(s.notifications || {}) });

  // ---------- helpers ----------
  const P = () => App.current().params;
  const sportLabel = (key) => (SPORTS.find((x) => x.key === key) || { label: key }).label;
  const daysText = (days) => DAYS.filter((d) => days.includes(d)).join(' ');
  const untilText = (iso) => App.fmt.monDay(iso);
  const sportLine = (sp) => `${daysText(sp.days)} ${sp.time} · ${sp.minutes} min · until ${untilText(sp.until)}`;

  /** Days already planned in App.s.days don't follow profile/sport changes; drop future, untouched ones so App.day rebuilds them. */
  App.replanFuture = function () {
    const s = App.s;
    Object.keys(s.days).forEach((iso) => {
      if (iso <= s.todayIso) return;
      const d = s.days[iso];
      if (d.adjustment || d.rest) return;
      const touched = d.items.some((it) => (it.status && it.status !== 'planned') || it.log || it.startedAt || it.movedFrom || it.savedFor);
      if (!touched) delete s.days[iso];
    });
  };

  const backBar = (label) => `
    <img class="abs" src="${A}back-small.svg" alt="" style="left:22.9px;top:38.9px;width:9.2px;height:16.2px">
    <p class="abs nowrap" style="left:40px;top:37px;font-weight:500;font-size:16px;color:#161616">${esc(label)}</p>
    <button class="tap reset abs" data-act="back" aria-label="Back to ${esc(label)}" style="left:5.5px;top:25px;width:${Math.max(44, 46 + label.length * 9)}px;height:44px"></button>`;
  const bigTitle = (t) => `<p class="abs nowrap" style="left:24px;top:64px;font-weight:600;font-size:36px;color:#161616">${esc(t)}</p>`;
  const chev = (left, top) => `<img class="abs" src="${A}chevron-right.svg" alt="" style="left:${left - 1.05}px;top:${top - 1.05}px;width:9.85px;height:17.5px">`;
  const saveBtn = (enabled) => `<button class="tap reset abs" data-act="you-save" ${enabled ? '' : 'disabled'} style="left:84px;top:754px;width:222px;height:56px;border-radius:26px;background:#161616;color:#fff;font-weight:500;font-size:17px;text-align:center">Save</button>`;
  const homeDark = '<div class="home-indicator" style="background:#161616"></div>';
  const chrome = () => `${UI.scrollFade()}${UI.tabBar('you')}${UI.homeIndicator()}`;
  const toggle = (on) => `<img src="${A}${on ? 'toggle-on' : 'toggle-off'}.svg" alt="" width="52" height="30">`;
  const radio = (on) => on
    ? `<span style="position:relative;display:block;width:24px;height:24px"><img src="${A}radio-selected.svg" alt="" width="24" height="24" style="position:absolute;inset:0"><img src="${A}radio-dot.svg" alt="" width="10" height="10" style="position:absolute;left:7px;top:7px"></span>`
    : `<img src="${A}radio.svg" alt="" width="24" height="24">`;
  const card = (inner, extra = '') => `<div style="position:relative;width:358px;margin-left:16px;background:#fff;border:1px solid rgba(255,255,255,0.95);border-radius:24px;box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden;${extra}">${inner}</div>`;
  const sectionLabel = (t) => `<p style="height:24px;padding-left:24px;font-weight:500;font-size:15px;line-height:18px;color:#55524c">${t}</p>`;
  // Row inside a card: 48 tall (frame 95). Label left 19, value right-aligned before chevron at 319.
  const cardRow = (label, value, act, arg, last) => `<button class="tap reset" data-act="${act}" data-arg="${arg || ''}" style="position:relative;display:block;width:100%;height:48px">
      <span class="abs nowrap" style="left:18px;top:13px;font-size:16px;color:#161616">${esc(label)}</span>
      ${value != null ? `<span class="abs nowrap" style="right:49px;top:13px;max-width:${255 - label.length * 9}px;overflow:hidden;text-overflow:ellipsis;font-size:16px;color:#55524c">${esc(value)}</span>` : ''}
      ${chev(318, 15)}
      ${last ? '' : '<span class="abs" style="left:18px;bottom:0;width:318px;height:1px;background:#e6e4e0"></span>'}</button>`;

  // ---------- You (95 / 96 / 110) ----------
  App.screen('you', {
    render(params, s) {
      const p = s.profile; const n = notif(s);
      const onCount = Object.values(n).filter((v) => v === true).length;
      const training = card([
        cardRow('Goal', (p.goals && p.goals[0]) || 'Get stronger', 'you-edit', 'goal'),
        cardRow('Days', daysText(p.days), 'you-edit', 'days'),
        cardRow('Session', `${p.minutes} min`, 'you-edit', 'minutes'),
        cardRow('Equipment', p.equipment, 'you-edit', 'equipment'),
        cardRow('Gym experience', p.experience, 'you-edit', 'experience', true),
      ].join(''));
      const sports = card(s.sports.map((sp) => `<button class="tap reset" data-act="you-open-sport" data-arg="${esc(sp.id)}" aria-label="${esc(sp.name)}" style="position:relative;display:block;width:100%;height:72px">
          <img class="abs" src="${A}sport-thumb.png" alt="" style="left:14px;top:12px;width:44px;height:44px;border-radius:12px;object-fit:cover">
          <span class="abs nowrap" style="left:70px;top:12px;font-weight:500;font-size:16px;color:#161616">${esc(sp.name)}</span>
          <span class="abs nowrap" style="left:70px;top:36px;font-size:13px;color:#55524c">${esc(sportLine(sp))}</span>
          ${chev(318, 20)}
          <span class="abs" style="left:18px;bottom:0;width:318px;height:1px;background:#e6e4e0"></span></button>`).join('')
        + `<button class="tap reset" data-act="you-add-sport" style="position:relative;display:block;width:100%;height:44px"><span class="abs nowrap" style="left:18px;top:12px;font-weight:500;font-size:16px;color:#161616">+ Add a sport</span></button>`);
      const notes = card(s.notes.map((t, i) => `<div data-note="${i}" style="position:relative;padding:13px 60px 15px 18px">
          <p style="font-size:15px;line-height:20px;color:#161616;width:260px;overflow-wrap:break-word">${esc(t)}</p>
          <button class="tap reset abs" data-act="you-remove-note" data-arg="${i}" aria-label="Remove note: ${esc(t)}" style="left:298px;top:0;width:46px;height:46px">
            <img src="${A}remove-note.svg" alt="" class="abs" style="left:10px;top:10px;width:24px;height:24px">
            <img src="${A}remove-x.svg" alt="" class="abs" style="left:17.2px;top:17.2px;width:9.6px;height:9.6px"></button>
            <span class="abs" style="left:18px;bottom:0;width:318px;height:1px;background:#e6e4e0"></span></div>`).join('')
        + `<button class="tap reset" data-act="you-add-note" style="display:block;width:100%;height:48px;text-align:left;padding:0 0 0 18px;font-weight:500;font-size:16px;color:#161616">+ Add a note</button>`);
      const settings = card([
        cardRow('Units', p.units, 'you-edit', 'units'),
        cardRow('Notifications', `${onCount} on`, 'go', 'you-notifications'),
        cardRow('Account & sync', 'Synced', 'go', 'you-account'),
        cardRow('About', null, 'go', 'you-about', true),
      ].join(''));
      return `<div class="screen">
        ${UI.statusBar()}
        <div class="scroll" data-scroll="main" style="top:0;bottom:0">
          <div style="position:relative;height:152px">
            <img class="abs" src="${A}avatar.svg" alt="" style="left:24px;top:64px;width:48px;height:48px">
            <p class="abs" style="left:24px;top:77.5px;width:48px;text-align:center;font-weight:600;font-size:18px;color:#fff">${esc((p.name || '?')[0].toUpperCase())}</p>
            <p class="abs nowrap" style="left:84px;top:60px;font-weight:600;font-size:36px;color:#161616">${esc(p.name)}</p>
            <p class="abs nowrap" style="left:84px;top:104px;font-size:15px;color:#55524c">${esc(s.phase.name)} · Week ${s.phase.week} of ${s.phase.weeks}</p>
          </div>
          ${sectionLabel('Sport')}${sports}<div style="height:14px"></div>
          ${sectionLabel('Settings')}${settings}<div style="height:14px"></div>
          ${card('<button class="tap reset" data-act="you-sign-out" style="display:block;width:100%;height:48px;text-align:center;font-weight:500;font-size:16px;color:#db332e">Sign out</button>')}
          <div style="height:230px"></div>
        </div>
        <div class="abs you-compact" style="left:0;top:0;width:390px;height:80px;background:linear-gradient(to bottom,#fff 75%,rgba(255,255,255,0));z-index:10;pointer-events:none;opacity:0">
          <p class="abs nowrap" style="left:0;width:390px;text-align:center;top:48px;font-weight:600;font-size:17px;color:#161616">${esc(p.name)}</p></div>
        ${chrome()}
      </div>`;
    },
    onMount(root) {
      const sc = root.querySelector('[data-scroll="main"]'); const bar = root.querySelector('.you-compact');
      const upd = () => { bar.style.opacity = sc.scrollTop > 96 ? 1 : 0; };
      sc.addEventListener('scroll', upd); upd();
      // a note just added slides up into its row; nothing else on the page moves
      if (newNote != null) {
        const row = root.querySelector(`[data-note="${newNote}"]`); newNote = null;
        if (row && !matchMedia('(prefers-reduced-motion: reduce)').matches) row.animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' });
      }
    },
  });

  App.act('you-edit', (field) => App.go('you-edit', { field }));
  App.act('you-open-sport', (id) => App.goUp('you-sport', { id }));
  App.act('you-add-sport', () => App.goUp('you-sport-edit', {}));
  App.act('you-add-note', () => App.open('you-add-note'));
  App.act('you-remove-note', (i) => {
    i = +i; const text = App.s.notes[i];
    App.update((s) => { s.notes.splice(i, 1); });
    App.toast('Note removed', { undo: () => App.update((s) => { s.notes.splice(Math.min(i, s.notes.length), 0, text); }) });
  });
  App.act('you-sign-out', () => { App.update((s) => { s.auth.signedIn = false; }); App.tab('signin'); });

  // ---------- Add a note pop-up (98) ----------
  App.overlay('you-add-note', {
    render() {
      return `<button class="tap reset abs" data-act="close" aria-label="Close" style="left:0;top:0;width:390px;height:844px;background:rgba(0,0,0,0.32);cursor:default;z-index:100"></button>
        <div class="abs" role="dialog" aria-label="New note" style="z-index:101;left:0;top:544px;width:390px;height:300px;border-radius:32px;background:#fff;box-shadow:0 -8px 30px rgba(0,0,0,0.12);overflow:hidden">
          <div class="abs" style="left:175px;top:10px;width:40px;height:5px;border-radius:3px;background:#ccc9c4"></div>
          <p class="abs nowrap" style="left:0;width:390px;text-align:center;top:32px;font-weight:600;font-size:22px;color:#161616">New note</p>
          <div class="abs" style="left:24px;top:80px;width:342px;height:128px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
            <textarea data-input="you-note-text" placeholder="Add a note…" aria-label="Note" maxlength="140"
              style="position:absolute;left:18px;top:16px;width:262px;height:96px;border:0;outline:0;resize:none;background:transparent;padding:0;font-size:17px;line-height:normal;color:#161616"></textarea>
            <button class="tap reset abs" data-act="you-note-save" disabled aria-label="Save note" style="left:285px;top:71px;width:40px;height:40px">
              <img src="${A}send-ellipse.svg" alt="" width="40" height="40"></button>
            <div class="abs" style="left:298.95px;top:88.11px;width:12.1px;height:5.775px;display:flex;align-items:center;justify-content:center;pointer-events:none">
              <div style="transform:rotate(-90deg);flex:none;position:relative;width:5.775px;height:12.1px"><img src="${A}send-chevron.svg" alt="" style="position:absolute;left:-0.825px;top:-0.825px;width:7.74px;height:13.75px;display:block"></div></div>
          </div>
        </div>
        <div class="home-indicator" style="background:#161616;z-index:102"></div>`;
    },
    onMount(root) { const t = root.querySelector('[data-input="you-note-text"]'); if (t && document.activeElement !== t) t.focus({ preventScroll: true }); },
  });
  let noteDraft = '';
  let newNote = null; // index of the note just added, for its slide-up
  App.input('you-note-text', (v) => {
    noteDraft = v; const b = document.querySelector('[data-act="you-note-save"]'); if (b) b.toggleAttribute('disabled', !v.trim());
  });
  App.act('you-note-save', () => {
    const t = noteDraft.trim(); if (!t) return; noteDraft = '';
    App.closeAll(() => { App.update((s) => { s.notes.push(t); newNote = s.notes.length - 1; }); App.toast('Note added'); });
  });

  // ---------- Edit a profile field (99–105) ----------
  App.screen('you-edit', {
    render(params, s) {
      const f = FIELDS[params.field]; if (!f) return '<div class="screen"></div>';
      const cur = s.profile;
      if (params.value === undefined) {
        params.value = params.field === 'goal' ? ((cur.goals && cur.goals[0]) || '') : params.field === 'days' ? cur.days.slice() : cur[params.field];
      }
      const v = params.value; let body = ''; let ok = true;
      if (params.field === 'goal') {
        ok = !!String(v).trim();
        body = `<div class="abs" style="left:24px;top:124px;width:342px;height:128px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
          <textarea data-input="you-goal" aria-label="Goal" maxlength="120" style="position:absolute;left:18px;top:16px;width:262px;height:96px;border:0;outline:0;resize:none;background:transparent;padding:0;font-size:17px;line-height:normal;color:#161616">${esc(v)}</textarea>
          <button class="tap reset abs" data-act="you-save" aria-label="Save goal" style="left:285px;top:71px;width:40px;height:40px"><img src="${A}send-ellipse.svg" alt="" width="40" height="40"></button>
          <div class="abs" style="left:298.95px;top:88.11px;width:12.1px;height:5.775px;display:flex;align-items:center;justify-content:center;pointer-events:none">
            <div style="transform:rotate(-90deg);flex:none;position:relative;width:5.775px;height:12.1px"><img src="${A}send-chevron.svg" alt="" style="position:absolute;left:-0.825px;top:-0.825px;width:7.74px;height:13.75px;display:block"></div></div></div>`;
      } else if (params.field === 'days') {
        ok = v.length > 0;
        const sportOn = (d) => s.sports.filter((sp) => sp.days.includes(d)).map((sp) => sp.sport || sp.name);
        body = `<p class="abs nowrap" style="left:24px;top:110px;font-size:15px;color:#73706b">${v.length} ${v.length === 1 ? 'day' : 'days'}</p>`
          + DAYS.map((d, i) => `<button class="tap reset abs" data-act="you-day" data-arg="${d}" role="switch" aria-checked="${v.includes(d)}" style="left:0;top:${152 + i * 56}px;width:390px;height:48px">
              <span class="abs nowrap" style="left:24px;top:14px;display:flex;align-items:baseline;gap:10px;font-size:17px;color:#161616">${DAY_LONG[d]}${sportOn(d).map((n) => `<span style="font-weight:500;font-size:14px;color:#2e6bff">${esc(n)}</span>`).join('')}</span>
              <span class="abs" style="left:314px;top:9px">${toggle(v.includes(d))}</span></button>`).join('');
      } else {
        const top0 = params.field === 'experience' ? 128 : 128;
        const rowH = params.field === 'experience' ? 68 : 56;
        body = f.options.map((o, i) => `<button class="tap reset abs" data-act="you-pick" data-arg="${esc(o.v)}" role="radio" aria-checked="${String(o.v) === String(v)}" style="left:0;top:${top0 + i * rowH}px;width:390px;height:${rowH - 4}px">
            <span class="abs nowrap" style="left:24px;top:${o.sub ? 9 : 14}px;font-size:17px;color:#161616">${esc(o.label)}</span>
            ${o.sub ? `<span class="abs nowrap" style="left:24px;top:33px;font-size:14px;color:#73706b">${esc(o.sub)}</span>` : ''}
            <span class="abs" style="left:342px;top:${o.sub ? 18 : 12}px">${radio(String(o.v) === String(v))}</span></button>`).join('');
      }
      return `<div class="screen">${UI.statusBar()}${backBar(params.from || 'You')}${bigTitle(f.title)}${body}${saveBtn(ok)}${homeDark}</div>`;
    },
  });
  App.input('you-goal', (v) => {
    P().value = v; App.save();
    document.querySelectorAll('[data-act="you-save"]').forEach((b) => b.toggleAttribute('disabled', !v.trim()));
  });
  App.act('you-day', (d) => {
    const p = P(); const set = new Set(p.value); set.has(d) ? set.delete(d) : set.add(d);
    App.setParams({ value: DAYS.filter((x) => set.has(x)) });
  });
  App.act('you-pick', (v) => { const p = P(); App.setParams({ value: p.field === 'minutes' ? +v : v }); });
  const PLAN_FIELDS = ['days', 'minutes', 'equipment', 'experience', 'priority']; // these change what Arcel plans
  App.act('you-save', () => {
    const p = P();
    if (App.current().name === 'you-sport-edit') return saveSport();
    const field = p.field; const v = p.value;
    if (field === 'goal' && !String(v).trim()) return;
    if (field === 'days' && !v.length) return;
    App.update((s) => {
      if (field === 'goal') s.profile.goals = [String(v).trim()];
      else s.profile[field] = v;
      if (PLAN_FIELDS.includes(field)) App.replanFuture();
    });
    App.back();
    App.toast(PLAN_FIELDS.includes(field) ? 'Future workouts updated' : field === 'units' ? `Weights in ${v}` : 'Saved');
  });

  // ---------- Notifications (97) ----------
  App.screen('you-notifications', {
    render(params, s) {
      const n = notif(s);
      const row = (it, top) => `<button class="tap reset abs" data-act="you-notif" data-arg="${it.key}" role="switch" aria-checked="${n[it.key]}" style="left:0;top:${top}px;width:390px;height:48px">
          <span class="abs" style="left:24px;top:12px;width:24px;height:24px"><img src="${A}${it.icon}" alt="" style="position:absolute;left:${it.x}px;top:${it.y}px;width:${it.w}px;height:${it.h}px"></span>
          <span class="abs nowrap" style="left:64px;top:14px;font-size:17px;color:#161616">${it.label}</span>
          <span class="abs" style="left:314px;top:9px">${toggle(n[it.key])}</span></button>`;
      return `<div class="screen">${UI.statusBar()}${backBar('You')}${bigTitle('Notifications')}
        <p class="abs nowrap" style="left:24px;top:126px;font-weight:500;font-size:15px;color:#73706b">Your training</p>
        ${NOTIFS.training.map((it, i) => row(it, 160 + i * 56)).join('')}
        <div class="abs" style="left:0;top:332px;width:390px;height:8px;background:#f1f0ef"></div>
        <p class="abs nowrap" style="left:24px;top:358px;font-weight:500;font-size:15px;color:#73706b">From Arcel</p>
        ${NOTIFS.arcel.map((it, i) => row(it, 392 + i * 56)).join('')}
        ${chrome()}</div>`;
    },
  });
  App.act('you-notif', (key) => App.update((s) => { const n = notif(s); n[key] = !n[key]; s.notifications = n; }));

  // ---------- Sports (106) ----------
  App.screen('you-sports', {
    render(params, s) {
      const rows = s.sports.map((sp, i) => `<button class="tap reset abs" data-act="you-sport-detail" data-arg="${esc(sp.id)}" aria-label="${esc(sp.name)}" style="left:0;top:${142 + i * 78}px;width:390px;height:78px">
          <span class="abs nowrap" style="left:24px;top:18px;font-weight:500;font-size:17px;color:#161616">${esc(sp.name)}</span>
          <span class="abs nowrap" style="left:24px;top:42px;font-size:15px;color:#55524c">${esc(sportLine(sp))}</span>
          ${chev(359, 34)}
          <span class="abs" style="left:24px;top:77px;width:342px;height:1px;background:#e6e4e0"></span></button>`).join('');
      const y = 142 + s.sports.length * 78;
      return `<div class="screen">${UI.statusBar()}${backBar('You')}${bigTitle('Sports')}
        <p class="abs nowrap" style="left:24px;top:110px;font-size:15px;color:#55524c">${s.sports.length} ${s.sports.length === 1 ? 'sport' : 'sports'}</p>
        ${rows}
        <button class="tap reset abs" data-act="you-add-sport" style="left:0;top:${y}px;width:390px;height:56px;text-align:left;padding-left:24px;font-weight:500;font-size:17px;color:#161616">+ Add a sport</button>
        ${chrome()}</div>`;
    },
  });
  App.act('you-sport-detail', (id) => App.go('you-sport', { id }));

  // ---------- Sport detail (107) ----------
  App.screen('you-sport', {
    render(params, s) {
      const sp = s.sports.find((x) => x.id === params.id);
      if (!sp) return `<div class="screen">${UI.statusBar()}${backBar('Sports')}${chrome()}</div>`;
      const intens = INTENSITY[sp.intensity || 'Medium'];
      const prev = App.routes[App.routes.length - 2]; const backLbl = prev && prev.name === 'you-sports' ? 'Sports' : 'You';
      const days = DAYS.filter((d) => sp.days.includes(d));
      const rows = [
        ['Day' + (days.length > 1 ? 's' : ''), days.length === 1 ? DAY_LONG[days[0]] : daysText(days)],
        ['Time', sp.time], ['Length', `${sp.minutes} min`],
        ['Intensity', `<img src="${SA}${intens.dot}" alt="" width="8" height="8" style="margin-right:6px;vertical-align:1px">${intens.label}`, true],
        ['Repeats', `Until ${untilText(sp.until)}`],
      ].map(([l, v, html], i) => `<button class="tap reset abs" data-act="you-sport-edit" data-arg="${esc(sp.id)}" style="left:0;top:${148 + i * 56}px;width:390px;height:56px">
          <span class="abs nowrap" style="left:24px;top:18px;font-size:17px;color:#161616">${l}</span>
          <span class="abs nowrap" style="right:44px;top:18px;font-size:17px;color:#55524c">${html ? v : esc(v)}</span>
          ${chev(359, 20)}
          ${i < 4 ? '<span class="abs" style="left:24px;top:55px;width:342px;height:1px;background:#e6e4e0"></span>' : ''}</button>`).join('');
      return `<div class="screen">${UI.statusBar()}${backBar(backLbl)}${bigTitle(sp.name)}
        <p class="abs nowrap" style="left:24px;top:110px;font-size:15px;color:#55524c">Sport · ${esc(sp.context || 'with team')}</p>
        ${rows}
        <button class="tap reset abs" data-act="you-remove-sport" data-arg="${esc(sp.id)}" style="left:12px;top:456px;width:160px;height:44px;text-align:left;padding-left:12px;font-weight:500;font-size:17px;color:#db332e">Remove sport</button>
        ${chrome()}</div>`;
    },
  });
  App.act('you-sport-edit', (id) => App.go('you-sport-edit', { id }));

  function removeSport(id) {
    const idx = App.s.sports.findIndex((x) => x.id === id); if (idx < 0) return;
    const sp = App.s.sports[idx];
    App.update((s) => { s.sports.splice(idx, 1); App.replanFuture(); });
    while (App.routes.length > 1 && ['you-sport', 'you-sport-edit'].includes(App.current().name)) App.routes.pop();
    App.render(true);
    App.toast(`${sp.name} removed`, { undo: () => App.update((s) => { s.sports.splice(idx, 0, sp); App.replanFuture(); }) });
  }
  App.act('you-remove-sport', (id) => removeSport(id));

  // ---------- Add / edit a sport (108 / 109) ----------
  const MINUTES = [30, 45, 60, 75, 90, 105, 120, 150];
  App.screen('you-sport-edit', {
    render(params, s) {
      const existing = params.id ? s.sports.find((x) => x.id === params.id) : null;
      if (!params.draft) {
        params.draft = existing ? { sport: existing.sport || 'Soccer', days: existing.days.slice(), time: existing.time, minutes: existing.minutes, intensity: existing.intensity || 'Medium', until: existing.until }
          : { sport: (SPORTS.find((x) => !s.sports.some((sp) => sp.sport === x.key)) || SPORTS[0]).key, days: [], time: '19:00', minutes: 60, intensity: 'Medium', until: s.sports[0] ? s.sports[0].until : App.addDays(s.todayIso, 61) };
      }
      const d = params.draft;
      const prev = App.routes[App.routes.length - 2];
      const backLabel = prev && prev.name === 'you-sport' ? ((s.sports.find((x) => x.id === prev.params.id) || {}).name || 'Sports') : prev && prev.name === 'you-sports' ? 'Sports' : 'You';
      const valueRow = (label, value, top, control) => `<div class="abs" style="left:0;top:${top - 14}px;width:390px;height:48px">
          <span class="abs nowrap" style="left:24px;top:14px;font-size:17px;color:#161616">${label}</span>
          <span class="abs nowrap" style="right:44px;top:14px;font-size:17px;color:#73706b">${esc(value)}</span>
          ${chev(356, 17)}${control}</div>`;
      const overlayCtl = (html) => `<span class="tap abs" style="left:0;top:0;width:390px;height:48px;overflow:hidden">${html}</span>`;
      const ctlStyle = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:17px';
      const dayX = [24, 74.3, 124.6, 174.9, 225.2, 275.5, 325.8];
      const days = DAYS.map((k, i) => {
        const on = d.days.includes(k);
        return `<button class="tap reset abs" data-act="you-sp-day" data-arg="${k}" aria-pressed="${on}" aria-label="${DAY_LONG[k]}" style="left:${dayX[i]}px;top:224px;width:40px;height:40px">
          <img src="${A}${on ? 'day-on' : 'day-off'}.svg" alt="" width="40" height="40" class="abs" style="left:0;top:0">
          <span class="abs" style="left:0;top:11px;width:40px;text-align:center;font-weight:500;font-size:15px;color:${on ? '#fff' : '#161616'}">${k[0]}</span></button>`;
      }).join('');
      const segX = { Easy: 3, Medium: 115, Hard: 227 };
      const seg = `<div class="abs" role="radiogroup" aria-label="Intensity" style="left:24px;top:442px;width:342px;height:40px;border-radius:20px;background:#e6e4e0;overflow:hidden">
          <div class="abs" style="left:${segX[d.intensity]}px;top:3px;width:112px;height:34px;border-radius:17px;background:#161616"></div>
          ${['Easy', 'Medium', 'Hard'].map((k, i) => `<button class="tap reset abs" data-act="you-sp-int" data-arg="${k}" role="radio" aria-checked="${d.intensity === k}" style="left:${3 + i * 112}px;top:0;width:112px;height:40px;text-align:center;font-weight:500;font-size:14px;color:${d.intensity === k ? '#fff' : '#161616'}">${k}</button>`).join('')}</div>`;
      return `<div class="screen">${UI.statusBar()}${backBar(backLabel)}${bigTitle(existing ? existing.name : 'Add a sport')}
        ${valueRow('Sport', sportLabel(d.sport), 134, overlayCtl(`<select data-input="you-sp-sport" aria-label="Sport" style="${ctlStyle}">${SPORTS.map((o) => `<option value="${o.key}"${o.key === d.sport ? ' selected' : ''}>${o.label}</option>`).join('')}</select>`))}
        <p class="abs nowrap" style="left:24px;top:190px;font-size:17px;color:#161616">Days</p>
        ${days}
        ${valueRow('Time', d.time, 296, overlayCtl(`<input type="time" data-input="you-sp-time" value="${esc(d.time)}" aria-label="Time" style="${ctlStyle}">`))}
        ${valueRow('Length', `${d.minutes} min`, 352, overlayCtl(`<select data-input="you-sp-min" aria-label="Length" style="${ctlStyle}">${MINUTES.map((m) => `<option value="${m}"${m === d.minutes ? ' selected' : ''}>${m} min</option>`).join('')}</select>`))}
        <p class="abs nowrap" style="left:24px;top:408px;font-size:17px;color:#161616">Intensity</p>
        ${seg}
        ${valueRow('Until', untilText(d.until), 514, overlayCtl(`<input type="date" data-input="you-sp-until" value="${esc(d.until)}" min="${App.addDays(s.todayIso, 1)}" aria-label="Until" style="${ctlStyle}">`))}
        ${existing ? `<button class="tap reset abs" data-act="you-remove-sport" data-arg="${esc(existing.id)}" style="left:12px;top:566px;width:160px;height:44px;text-align:left;padding-left:12px;font-size:17px;color:#db332e">Remove sport</button>` : ''}
        ${saveBtn(d.days.length > 0)}${homeDark}</div>`;
    },
  });
  const spDraft = () => P().draft;
  App.act('you-sp-day', (k) => { const d = spDraft(); d.days = d.days.includes(k) ? d.days.filter((x) => x !== k) : DAYS.filter((x) => x === k || d.days.includes(x)); App.setParams({}); });
  App.act('you-sp-int', (k) => { spDraft().intensity = k; App.setParams({}); });
  App.input('you-sp-sport', (v) => { spDraft().sport = v; App.setParams({}); });
  App.input('you-sp-min', (v) => { spDraft().minutes = +v; App.setParams({}); });
  App.input('you-sp-time', (v) => { if (v) { spDraft().time = v; App.save(); } });
  App.input('you-sp-until', (v) => { if (v) { spDraft().until = v; App.save(); } });
  // time/date pickers commit on blur so the native picker isn't torn down mid-edit
  document.addEventListener('focusout', (e) => { if (e.target.matches && e.target.matches('[data-input="you-sp-time"],[data-input="you-sp-until"]')) App.render(); });

  function saveSport() {
    const p = P(); const d = p.draft; if (!d || !d.days.length) return;
    if (p.id) {
      App.update((s) => {
        const sp = s.sports.find((x) => x.id === p.id);
        const renamed = sp.sport !== d.sport;
        Object.assign(sp, { sport: d.sport, days: d.days, time: d.time, minutes: d.minutes, intensity: d.intensity, until: d.until });
        if (renamed) sp.name = d.sport === 'Soccer' ? 'Soccer practice' : d.sport;
        App.replanFuture();
      });
      App.back(); App.toast(`${App.s.sports.find((x) => x.id === p.id).name} updated`);
    } else {
      const sp = { id: App.newId('sp'), name: d.sport === 'Soccer' ? 'Soccer practice' : d.sport, sport: d.sport, days: d.days, time: d.time, minutes: d.minutes, intensity: d.intensity, until: d.until, context: 'with team' };
      App.update((s) => { s.sports.push(sp); App.replanFuture(); });
      App.back();
      App.toast(`${sp.name} added`, { undo: () => App.update((s) => { s.sports = s.sports.filter((x) => x.id !== sp.id); App.replanFuture(); }) });
    }
  }

  // ---------- About (111) ----------
  App.screen('you-about', {
    render() {
      const rows = ['How Arcel works', 'Where advice comes from', 'Privacy', 'Terms'].map((t, i) => `<div class="abs" style="left:0;top:${128 + i * 56}px;width:390px;height:52px">
          <span class="abs nowrap" style="left:24px;top:14px;font-size:17px;color:#161616">${t}</span>${chev(359, 16)}
          ${i < 3 ? '<span class="abs" style="left:24px;top:52px;width:342px;height:1px;background:#e6e4e0"></span>' : ''}</div>`).join('');
      return `<div class="screen">${UI.statusBar()}${backBar('You')}${bigTitle('About')}${rows}
        <p class="abs nowrap" style="left:24px;top:380px;font-size:15px;color:#55524c">Version 1.0</p>${chrome()}</div>`;
    },
  });

  // ---------- Account & sync (112) ----------
  App.screen('you-account', {
    render(params, s) {
      const row = (label, value, top, chevron, act) => `<${act ? `button class="tap reset abs" data-act="${act}"` : 'div class="abs"'} style="left:0;top:${top - 14}px;width:390px;height:52px">
          <span class="abs nowrap" style="left:24px;top:14px;font-size:17px;color:#161616">${label}</span>
          <span class="abs nowrap" style="right:${chevron ? 44 : 24}px;top:14px;font-size:17px;color:#55524c">${esc(value)}</span>
          ${chevron ? chev(359, 16) : ''}</${act ? 'button' : 'div'}>`;
      const div = (y) => `<div class="abs" style="left:24px;top:${y}px;width:342px;height:1px;background:#e6e4e0"></div>`;
      return `<div class="screen">${UI.statusBar()}${backBar('You')}${bigTitle('Account & sync')}
        ${row('Email', s.auth.email, 142, true)}${div(180)}
        ${row('Signed in with', s.auth.provider || 'Apple', 198, false)}${div(236)}
        ${row('Last synced', 'Just now', 254, false)}${div(292)}
        ${row('Export my data', 'CSV', 310, true, 'you-export')}
        <button class="tap reset abs" data-act="you-delete-account" style="left:12px;top:376px;width:170px;height:44px;text-align:left;padding-left:12px;font-weight:500;font-size:17px;color:#db332e">Delete account</button>
        ${chrome()}</div>`;
    },
  });
  App.act('you-delete-account', () => {
    if (!window.confirm('Delete your account and all training data? This cannot be undone.')) return;
    App.reset('signedOut'); App.tab('signin');
  });
  App.act('you-export', () => {
    const rows = [['date', 'type', 'name', 'exercise', 'set', 'weight', 'reps', 'effort']];
    Object.keys(App.s.days).sort().forEach((iso) => App.s.days[iso].items.forEach((it) => {
      if (it.kind === 'workout' && it.status === 'done') it.exercises.forEach((e) => e.sets.forEach((st, i) => { if (st.done) rows.push([iso, 'workout', it.title, e.name, i + 1, st.weight == null ? '' : st.weight, st.reps, it.effort || '']); }));
      if (it.kind === 'sport' && it.status === 'done' && it.log) rows.push([iso, 'sport', it.name, it.log.type, '', '', '', it.log.effort]);
    }));
    const csv = rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'arcel-training.csv';
    document.body.appendChild(a); a.click(); a.remove();
    App.toast('Data exported');
  });
})();
