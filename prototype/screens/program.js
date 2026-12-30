/* Your program — shown once after onboarding ({ intro: true }) and from the (i) button on Today.
 * Same look as the rest day: a full-bleed photo, a big serif title, the facts laid on frosted glass.
 * Every line comes from the athlete's own plan (phase, days, sport, session length). */
(function () {
  const { esc } = UI;
  const SERIF = "ui-serif, 'New York', Georgia, 'Times New Roman', serif";
  const BLUE = '#7fa6ff';
  const DAYS = [['Mon', 'M'], ['Tue', 'T'], ['Wed', 'W'], ['Thu', 'T'], ['Fri', 'F'], ['Sat', 'S'], ['Sun', 'S']];
  const glass = (top, h, inner, aria) => `<div class="abs"${aria ? ` role="group" aria-label="${esc(aria)}"` : ''} style="left:16px;top:${top}px;width:358px;height:${h}px;border-radius:24px;overflow:hidden;background:rgba(255,255,255,0.13);border:1px solid rgba(255,255,255,0.22);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px)">${inner}</div>`;

  App.screen('program-intro', {
    render(p, s) {
      const lift = s.profile.days || [];
      const sp = s.sports[0]; const spDays = sp ? sp.days : [];
      const spName = sp ? (sp.sport || s.profile.sport || 'Sport') : null;
      const ph = s.phase;
      // the week: filled = lifting, blue ring = sport, both can share a day
      const cols = DAYS.map(([k, l], i) => {
        const x = 20 + i * 47; const L = lift.includes(k), S = spDays.includes(k);
        return `<div class="abs" style="left:${x}px;top:18px;width:38px;height:38px;border-radius:19px;display:grid;place-items:center;font-weight:500;font-size:15px;
            ${L ? 'background:#fff;color:#161616;' : 'background:rgba(255,255,255,0.12);color:rgba(255,255,255,0.75);'}${S ? `box-shadow:0 0 0 2.5px ${BLUE};` : ''}" aria-hidden="true">${l}</div>`;
      }).join('');
      const legend = `<div class="abs nowrap" style="left:20px;top:72px;display:flex;gap:18px;font-size:13px;color:rgba(255,255,255,0.85)">
          <span style="display:flex;align-items:center;gap:7px"><span style="width:10px;height:10px;border-radius:5px;background:#fff"></span>Lift ${lift.length}×</span>
          ${sp ? `<span style="display:flex;align-items:center;gap:7px"><span style="width:8px;height:8px;border-radius:5px;box-shadow:0 0 0 2px ${BLUE}"></span>${esc(spName)} ${spDays.length}×</span>` : ''}</div>`;
      const weekAria = `Lifting on ${lift.join(', ') || 'no days'}${sp ? `; ${spName} on ${spDays.join(', ')}` : ''}`;
      const row = (i, big, small) => `${i ? '<div class="abs" style="left:20px;top:' + i * 64 + 'px;width:318px;height:1px;background:rgba(255,255,255,0.16)"></div>' : ''}
          <p class="abs nowrap" style="left:20px;top:${i * 64 + 13}px;font-weight:600;font-size:16px;color:#fff">${big}</p>
          <p class="abs nowrap" style="left:20px;top:${i * 64 + 35}px;font-size:13px;color:rgba(255,255,255,0.72)">${small}</p>`;
      const facts = [
        [`${s.profile.minutes} min sessions`, sp ? `Lifting fits around ${esc(spName.toLowerCase())}` : 'On the days you chose'],
        ['Weights rise as you log', 'Each set sets your next target'],
        ['Daily check-in', 'A low score makes the day lighter'],
        [`${ph.weeks}-week ${esc(ph.name.toLowerCase())}`, `${esc(ph.title)} · ${App.fmt.monDay(ph.start)} – ${App.fmt.monDay(ph.end)}`],
      ];
      const intro = !!p.intro;
      return `<div class="screen" style="background:#2a2622">
        <img src="assets/today/rest-dunes.png" alt="" class="abs" style="left:0;top:0;width:390px;height:844px;object-fit:cover;pointer-events:none">
        <div class="abs" style="left:0;top:0;width:390px;height:844px;background:linear-gradient(180deg,rgba(0,0,0,0.42) 0%,rgba(0,0,0,0.12) 34%,rgba(0,0,0,0.5) 70%,rgba(0,0,0,0.72) 100%)"></div>
        ${UI.statusBar(true)}
        ${intro ? '' : `<button class="tap reset abs" data-act="back" aria-label="Back to Today" style="left:5.5px;top:45px;width:100px;height:44px;display:flex;align-items:center;gap:8px;padding-left:14px;color:#fff;font-weight:500;font-size:16px">
            <svg width="10" height="17" viewBox="0 0 10 17" fill="none" aria-hidden="true"><path d="M8.5 1.5L1.5 8.5L8.5 15.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Today</button>`}
        <h1 class="abs" style="margin:0;left:24px;top:104px;font-family:${SERIF};font-weight:400;color:#fff;line-height:64px;text-shadow:0 0 28px rgba(0,0,0,0.35)">
          <span style="display:block;font-size:66px">Your</span><span style="display:block;font-size:66px;font-style:italic">program</span></h1>
        <p class="abs nowrap" style="left:24px;top:252px;font-size:15px;color:rgba(255,255,255,0.85)">${esc(ph.name)} · Week ${ph.week} of ${ph.weeks}</p>
        ${glass(292, 104, cols + legend, weekAria)}
        ${glass(410, 256, facts.map((f, i) => row(i, f[0], f[1])).join(''))}
        ${intro ? `<button class="tap reset abs" data-act="prog-start" style="left:77px;top:700px;width:236px;height:56px;border-radius:28px;background:#fff;color:#161616;font-weight:500;font-size:17px">Start training</button>` : ''}
        <div class="home-indicator" style="background:#fff"></div>
      </div>`;
    },
  });
  App.act('open-program', () => App.go('program-intro'));
  App.act('prog-start', () => App.tab('today'));
})();
