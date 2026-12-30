/* Ask Arcel chat — page 07 frames 117 (310:5272, empty state) and 118 (310:5294, answer with sources).
 * Route 'chat'. Messages live in App.s.chat.messages: { role: 'user'|'assistant', text, sources?, action?, applied?, open? }.
 * Answers are generated locally from real state (today's plan, history, notes, sports). */
(function () {
  const { esc } = UI;
  const A = 'assets/chat/';
  let typing = false;
  let draft = '';
  let lastCount = -1;
  let keepFocus = false;

  const today = () => App.todayIso;
  const todayWorkout = () => App.workoutOf(today());
  const fmtDay = (iso) => App.fmt.wdMonDay(iso);
  const kg = (w) => App.fmt.kg(w);

  function nextSport() {
    for (let i = 0; i < 14; i++) {
      const iso = App.addDays(today(), i);
      const sp = App.sportsOf(iso).find((x) => x.status === 'planned');
      if (sp) return { iso, sp };
    }
    return null;
  }

  function suggestions() {
    const w = todayWorkout(); const out = [];
    const main = w && w.exercises.find((e) => e.target.weight != null);
    out.push(main ? `Why is my ${main.name.toLowerCase().replace(/^back /, '')} ${App.fmt.num(main.target.weight)} kg today?` : "What's my next workout?");
    const knee = App.s.notes.find((n) => /knee/i.test(n));
    out.push(knee ? 'Can I train with a tight knee?' : 'Can I train when I\'m sore?');
    const ns = nextSport();
    out.push(ns ? `What should I eat before ${(ns.sp.sport || ns.sp.name).toLowerCase().replace(/ practice$/, '')}?` : 'How should I warm up?');
    return out;
  }

  // ---------- local answer rules ----------
  function findExercise(q) {
    const w = todayWorkout(); const ql = q.toLowerCase();
    const pool = (w ? w.exercises.map((e) => e.name) : []).concat(App.library.map((l) => l.name));
    return pool.find((n) => ql.includes(n.toLowerCase())) || pool.find((n) => n.toLowerCase().split(' ').some((p) => p.length > 4 && ql.includes(p))) || null;
  }

  function answer(q) {
    const s = App.s; const w = todayWorkout(); const ql = q.toLowerCase();
    const planSrc = w ? `Today's plan · ${w.title}` : `Plan · ${s.phase.name}`;
    // 1) Why is a lift heavier / this weight
    if (/\bwhy\b/.test(ql) && (/heav|kg|lb|weight|light/.test(ql) || findExercise(q))) {
      const name = findExercise(q) || (w && w.exercises[0] && w.exercises[0].name);
      const ex = w && w.exercises.find((e) => e.name === name);
      const last = name ? App.lastPerformance(name, today()) : null;
      if (ex && last) {
        const diff = ex.target.weight - last.weight;
        const key = name.toLowerCase().split(' ').pop();
        const tipFits = w.tip && w.tip.toLowerCase().includes(key) && ((diff > 0 && / up /i.test(w.tip)) || (diff < 0 && /lower|down/i.test(w.tip)));
        const change = diff > 0 ? `went up ${App.fmt.num(diff)} kg` : diff < 0 ? `came down ${App.fmt.num(-diff)} kg` : 'stays the same';
        return {
          text: `Last time (${fmtDay(last.iso)}) you did ${kg(last.weight)} × ${App.repsOf(name, last.reps)} on ${name.toLowerCase()}${last.rpe ? ` at effort ${App.fmt.num(last.rpe)}` : ''} and finished every set, so today it ${change} to ${kg(ex.target.weight)}.${tipFits ? ' ' + w.tip : ''}`,
          sources: [`Your last session · ${name}, ${fmtDay(last.iso)}`, planSrc, 'Progression rule · +2.5 kg after a session you finish'],
        };
      }
      if (name) return { text: `${name} isn't in today's plan, so there's no target weight for it today. Your plan today is ${w ? w.title.toLowerCase() : 'a rest day'}.`, sources: [planSrc] };
    }
    // 2) Knee / pain / soreness
    if (/knee|pain|tight|sore|hurt|injur|ache/.test(ql)) {
      const note = s.notes.find((n) => /knee|pain|sore|injur/i.test(n));
      const sq = w && w.status !== 'done' && w.exercises.find((e) => /squat/i.test(e.name) && e.target.weight != null);
      const split = w && w.exercises.find((e) => /split squat|lunge/i.test(e.name));
      if (sq) {
        const lighter = Math.max(20, sq.target.weight - 10);
        return {
          text: `Usually yes, if it's tightness and not pain. Warm up with 2 light ${sq.name.toLowerCase()} sets and stop if it turns sharp. Today I'd keep ${sq.name.toLowerCase()} at ${kg(lighter)}${split ? ` and skip ${split.name.toLowerCase()}s` : ''}.`,
          sources: [note ? `Your notes · ${note}` : 'Your notes', planSrc, 'Coaching guide · Training around tightness'],
          action: { kind: 'ease-knee', squat: sq.name, weight: lighter, skip: split ? split.name : null },
        };
      }
      return { text: "Usually yes, if it's tightness and not pain. Keep the first sets light, avoid deep knee bends, and stop if it turns sharp.", sources: [note ? `Your notes · ${note}` : 'Your notes', 'Coaching guide · Training around tightness'] };
    }
    // 3) Food / fuel
    if (/eat|food|meal|snack|fuel|nutrition|drink/.test(ql)) {
      const ns = nextSport();
      const when = ns ? `${ns.sp.name} ${ns.iso === today() ? 'today' : 'on ' + fmtDay(ns.iso)} at ${ns.sp.time}` : 'your next session';
      return {
        text: `For ${when}: a normal meal with carbs 3–4 hours before (rice, pasta or a sandwich with lean protein), then a light snack like a banana 30–60 minutes before. Drink water through the afternoon.`,
        sources: ns ? [`Your sports · ${ns.sp.name}, ${ns.sp.time}`, 'Coaching guide · Fuelling for practice'] : ['Coaching guide · Fuelling for practice'],
      };
    }
    // 4) Today's / next workout
    if (/workout|today|session|lift|train|plan|next/.test(ql)) {
      let iso = today(); let wk = w;
      if (!wk || wk.status === 'done') { for (let i = 1; i < 8; i++) { const d = App.addDays(today(), i); const x = App.workoutOf(d); if (x) { iso = d; wk = x; break; } } }
      if (wk) {
        const list = wk.exercises.map((e) => `${e.name} ${e.target.sets}×${App.repsOf(e.name, e.target.reps)}${e.target.weight != null ? ' at ' + kg(e.target.weight) : ''}`).join(', ');
        return { text: `${iso === today() ? 'Today' : fmtDay(iso)}: ${wk.title.toLowerCase()}, about ${wk.minutes} min. ${list}.`, sources: [`${iso === today() ? "Today's plan" : 'Plan'} · ${wk.title}`, `${s.phase.name} · Week ${s.phase.week} of ${s.phase.weeks}`] };
      }
    }
    // 5) Sport
    if (/sport|practice|soccer|game|match|basketball/.test(ql)) {
      const ns = nextSport();
      if (ns) return { text: `Next up: ${ns.sp.name} ${ns.iso === today() ? 'today' : 'on ' + fmtDay(ns.iso)} at ${ns.sp.time}, ${ns.sp.minutes} min. Arcel keeps heavy leg work away from the day before.`, sources: [`Your sports · ${ns.sp.name}`, planSrc] };
    }
    // 6) Generic
    return {
      text: `You're in week ${s.phase.week} of ${s.phase.weeks} of the ${s.phase.name.toLowerCase()}, lifting ${s.profile.days.join(', ')} for about ${s.profile.minutes} min. ${w ? `Today is ${w.title.toLowerCase()}.` : 'Today is a rest day.'} Ask me about a lift, your schedule, soreness or food.`,
      sources: [`${s.phase.name} · Week ${s.phase.week} of ${s.phase.weeks}`, planSrc],
    };
  }

  function send(text) {
    text = String(text || '').trim(); if (!text || typing) return;
    keepFocus = !!(document.activeElement && document.activeElement.matches('[data-input="chat-text"]'));
    draft = '';
    App.update((s) => { s.chat.messages.push({ role: 'user', text }); });
    typing = true; App.render();
    setTimeout(() => {
      typing = false;
      const a = answer(text);
      App.update((s) => { s.chat.messages.push({ role: 'assistant', text: a.text, sources: a.sources || [], action: a.action || null }); });
      keepFocus = false;
    }, 700);
  }

  // ---------- render ----------
  function messageHtml(m, i) {
    if (m.role === 'user') {
      return `<div style="display:flex;justify-content:flex-end;padding:0 24px;margin-bottom:22px">
        <p style="max-width:280px;background:#161616;color:#fff;border-radius:20px;padding:12px 16px;font-size:16px;line-height:19px;overflow-wrap:break-word">${esc(m.text)}</p></div>`;
    }
    const n = (m.sources || []).length;
    const act = m.action && !m.applied ? `<button class="tap reset" data-act="chat-apply" data-arg="${i}" style="background:#161616;color:#fff;border-radius:18px;padding:10px 16px;font-weight:500;font-size:14px;line-height:17px">Apply to today</button>`
      : m.action && m.applied ? `<span style="padding:10px 4px;font-size:14px;line-height:17px;color:#55524c">Applied</span>` : '';
    const list = m.open && n ? `<ul style="list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:6px">${m.sources.map((x) => `<li style="font-size:14px;line-height:18px;color:#55524c">${esc(x)}</li>`).join('')}</ul>` : '';
    return `<div style="position:relative;padding:0 24px 0 44px;margin-bottom:22px">
      <img src="${A}summary-label.svg" alt="" width="12" height="12" style="position:absolute;left:24px;top:6px">
      <p style="font-size:16px;line-height:19px;color:#161616;overflow-wrap:break-word">${esc(m.text)}</p>
      ${n || act ? `<div style="display:flex;gap:8px;align-items:center;margin-top:12px">
        ${n ? `<button class="tap reset" data-act="chat-sources" data-arg="${i}" aria-expanded="${!!m.open}" style="background:#e6e4e0;border-radius:16px;padding:8px 14px;font-weight:500;font-size:14px;line-height:17px;color:#161616">${n} ${n === 1 ? 'source' : 'sources'} ${m.open ? '‹' : '›'}</button>` : ''}${act}</div>` : ''}
      ${list}</div>`;
  }

  const upChevron = `<div class="abs" style="left:315px;top:68px;width:12.1px;height:5.775px;display:flex;align-items:center;justify-content:center;pointer-events:none">
      <div style="transform:rotate(-90deg);flex:none;position:relative;width:5.775px;height:12.1px"><img src="${A}send-chevron.svg" alt="" style="position:absolute;left:-0.825px;top:-0.825px;width:7.74px;height:13.75px;display:block"></div></div>`;

  App.screen('chat', {
    render(params, s) {
      const w = todayWorkout();
      const msgs = s.chat.messages;
      const sub = `Today · ${w ? w.title : 'Rest day'} · Week ${s.phase.week} of ${s.phase.weeks}`;
      const body = msgs.length || typing
        ? `<div class="scroll" data-scroll="chat" style="top:150px;bottom:150px;padding-bottom:8px">${msgs.map(messageHtml).join('')}
            ${typing ? `<div style="position:relative;padding:0 24px 0 44px;margin-bottom:22px" aria-label="Arcel is typing"><img src="${A}summary-label.svg" alt="" width="12" height="12" style="position:absolute;left:24px;top:6px"><p class="chat-dots" style="font-size:16px;line-height:19px;color:#55524c;letter-spacing:2px">•••</p></div>` : ''}</div>`
        : `<p class="abs nowrap" style="left:24px;top:190px;font-weight:600;font-size:26px;color:#161616">What do you want to know?</p>
           ${suggestions().map((q, i) => `<button class="tap reset abs" data-act="chat-suggest" data-arg="${esc(q)}" style="left:24px;top:${248 + i * 68}px;width:342px;height:56px;border-radius:18px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,0.14);overflow:hidden">
              <span class="abs nowrap" style="left:18px;top:18.5px;max-width:290px;overflow:hidden;text-overflow:ellipsis;font-size:16px;color:#161616">${esc(q)}</span>
              <span class="abs" style="left:316px;top:20px;font-size:20px;line-height:normal;color:#55524c">›</span></button>`).join('')}`;
      return `<div class="screen">
        ${UI.statusBar()}
        <p class="abs nowrap" style="left:24px;top:60px;font-weight:600;font-size:30px;color:#161616">Ask Arcel</p>
        <p class="abs nowrap" style="left:24px;top:100px;max-width:290px;overflow:hidden;text-overflow:ellipsis;font-size:14px;color:#55524c">${esc(sub)}</p>
        <button class="tap reset abs" data-act="chat-close" aria-label="Close" style="left:322px;top:60px;width:44px;height:44px;border-radius:22px">
          <img src="${A}close.svg" alt="" width="104" height="104" style="position:absolute;left:-30px;top:-18px;max-width:none"></button>
        ${body}
        <div class="abs" style="left:16px;top:700px;width:358px;height:108px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:0 12px 30px rgba(0,0,0,0.08);overflow:hidden">
          <textarea data-input="chat-text" placeholder="Ask about your training…" aria-label="Message" rows="2"
            style="position:absolute;left:18px;top:16px;width:270px;height:80px;border:0;outline:0;resize:none;background:transparent;padding:0;font-size:17px;line-height:normal;color:#161616">${esc(draft)}</textarea>
          <button class="tap reset abs" data-act="chat-send" aria-label="Send" ${draft.trim() && !typing ? '' : 'disabled'} style="left:300px;top:50px;width:40px;height:40px">
            <img src="${A}send-ellipse.svg" alt="" width="40" height="40"></button>
          ${upChevron.replace('left:315px;top:68px', 'left:314px;top:67px')}
        </div>
        <div class="home-indicator" style="background:#161616"></div>
      </div>`;
    },
    onMount(root) {
      const cur = App.current();
      if (cur && cur.name === 'chat' && cur.params && cur.params.prompt) {
        const q = cur.params.prompt; delete cur.params.prompt; App.save();
        setTimeout(() => send(q), 0);
      }
      const sc = root.querySelector('[data-scroll="chat"]');
      const count = App.s.chat.messages.length + (typing ? 1 : 0);
      if (sc && count !== lastCount) sc.scrollTop = sc.scrollHeight;
      lastCount = count;
      const ta = root.querySelector('[data-input="chat-text"]');
      if (ta && !ta.dataset.bound) {
        ta.dataset.bound = '1';
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(ta.value); } });
      }
      if (ta && keepFocus) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    },
  });

  App.input('chat-text', (v) => {
    draft = v; const b = document.querySelector('[data-act="chat-send"]'); if (b) b.toggleAttribute('disabled', !v.trim() || typing);
  });
  App.act('chat-send', () => send(draft));
  App.act('chat-suggest', (q) => send(q));
  App.act('chat-close', () => (App.routes.length > 1 ? App.back() : App.tab('today')));
  App.act('chat-sources', (i) => App.update((s) => { const m = s.chat.messages[+i]; if (m) m.open = !m.open; }));
  App.act('chat-apply', (i) => {
    const m = App.s.chat.messages[+i]; if (!m || !m.action || m.applied) return;
    const w = todayWorkout(); if (!w) return;
    const before = App.clone(w.exercises);
    App.update((s) => {
      const a = m.action;
      const sq = w.exercises.find((e) => e.name === a.squat);
      if (sq) { sq.target.weight = a.weight; sq.sets.forEach((st) => { if (!st.done) st.weight = a.weight; }); }
      if (a.skip) w.exercises = w.exercises.filter((e) => e.name !== a.skip || e.sets.some((st) => st.done));
      m.applied = true;
    });
    App.toast("Today's workout updated", { undo: () => App.update(() => { w.exercises = before; m.applied = false; }) });
  });
})();
