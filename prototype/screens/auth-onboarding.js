/* Auth + onboarding — page 07 frames 1–14 (310:3 … 310:283).
 * Routes: 'signin' (1, 2 error state) · 'create-account' (3) · 'welcome' (4)
 *         'onboarding' {step: 5..13, edit?: true} (5–12 questions, 13 summary) · 'building-plan' (14)
 * Answers live in App.s.onboardingDraft until "Build my plan", then move into App.s.profile.
 * Local mock only: no network auth. */
(function () {
  const { esc } = UI;

  // Demo account (fake local test values for the prototype).
  const DEMO_EMAIL = 'alex@example.com';
  const DEMO_PASSWORD = 'arcel-demo';
  const MIN_PW = 8;

  const INK = '#161616', INK2 = '#55524c', MUTED = '#73706b', FIELD = '#e6e4e0', RED = '#db332e';
  const SHADOW = '0 12px 30px rgba(0,0,0,0.08)';

  // ---------- form state (kept outside App.s: the password is never persisted) ----------
  const form = { email: '', password: '', showPw: false, error: null, errorField: null };
  let formRoute = null;
  function resetForm(route, s) {
    if (formRoute === route) return;
    formRoute = route;
    form.email = route === 'signin' && s.scenario === 'signedOut' ? (s.auth.email || '') : form.email;
    form.password = ''; form.showPw = false; form.error = null; form.errorField = null;
  }
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const accounts = (s) => [{ email: DEMO_EMAIL, password: DEMO_PASSWORD }, ...(s.localAccounts || [])];

  // ---------- shared pieces ----------
  const txt = (style, text, extra = '') => `<p class="abs${extra}" style="${style}">${text}</p>`;
  // logo lockup: the ribbon mark beside the wordmark
  const brand = () => `<div class="abs" style="left:24px;top:112px;width:342px;height:28px;display:flex;align-items:center;justify-content:center;gap:9px">
      <img src="assets/brand/logo-mark-ink.png" alt="" width="41" height="24" style="display:block">
      <span style="font-weight:600;font-size:19px;letter-spacing:-0.2px;color:${INK}">Arcel</span></div>`;
  const pillBtn = (act, label, top, opts = {}) => `<button class="tap reset abs" data-act="${act}"${opts.arg != null ? ` data-arg="${esc(opts.arg)}"` : ''}${opts.disabled ? ' disabled' : ''}${opts.id ? ` id="${opts.id}"` : ''}
    style="left:84px;top:${top}px;width:222px;height:56px;border-radius:26px;background:${INK};color:#fff;font-weight:500;font-size:17px;text-align:center">${esc(label)}</button>`;
  const wideBtn = (act, label, top, dark, id) => `<button class="tap reset abs" data-act="${act}"${id ? ` id="${id}"` : ''}
    style="left:24px;top:${top}px;width:342px;height:56px;border-radius:28px;font-weight:500;font-size:16px;text-align:center;${dark ? `background:${INK};color:#fff` : `background:#fff;border:1.5px solid ${FIELD};color:${INK}`}">${esc(label)}</button>`;
  const PROGRESS = Array.from({ length: 13 }, (_, i) => Math.round((342 * (i + 1)) / 13));
  const progress = (n, showCount = true) => `
    <div class="abs step-fixed" style="left:24px;top:92px;width:342px;height:4px;border-radius:2px;background:${FIELD}"></div>
    <div class="abs step-fixed step-progress" style="left:24px;top:92px;width:${PROGRESS[n - 1]}px;height:4px;border-radius:2px;background:${INK}"></div>
    ${showCount ? `<p class="abs nowrap step-fixed" style="right:24px;top:58px;font-weight:500;font-size:15px;color:${MUTED}">${n}/${PROGRESS.length}</p>` : ''}`;
  const title = (text, top) => `<h1 class="abs" style="margin:0;left:24px;top:${top}px;width:342px;text-align:center;font-weight:600;font-size:30px;line-height:normal;color:${INK}">${esc(text)}</h1>`;
  const screen = (inner) => `<div class="screen">${UI.statusBar()}${inner}${UI.homeIndicator()}</div>`;

  // ---------- 1 / 2 Sign in · 3 Create account ----------
  function field(name, label, top, value, opts = {}) {
    const err = opts.error;
    const isPw = name === 'password';
    return `
      <label class="abs nowrap" for="auth-${name}" style="left:24px;top:${top - 22}px;font-weight:500;font-size:13px;color:${MUTED}">${label}</label>
      <div class="abs" style="left:24px;top:${top}px;width:342px;height:52px;border-radius:14px;background:${FIELD};overflow:hidden;${err ? `box-shadow:inset 0 0 0 1.5px ${RED}` : ''}">
        <input id="auth-${name}" data-input="auth-${name}" type="${isPw ? (form.showPw ? 'text' : 'password') : 'email'}" value="${esc(value)}"
          autocomplete="${isPw ? (opts.newPw ? 'new-password' : 'current-password') : 'email'}" spellcheck="false" autocapitalize="off"
          ${err ? 'aria-invalid="true"' : ''}
          style="position:absolute;left:0;top:0;height:52px;width:${isPw ? 270 : 342}px;padding:0 0 0 16px;border:0;outline:0;background:transparent;font-size:16px;color:${INK}">
        ${isPw ? `<button class="tap reset abs" data-act="auth-toggle-pw" id="auth-showpw" aria-label="${form.showPw ? 'Hide password' : 'Show password'}"
            style="left:272px;top:0;width:70px;height:52px;padding-left:16px;text-align:left;font-weight:500;font-size:14px;color:${INK}">${form.showPw ? 'Hide' : 'Show'}</button>` : ''}
      </div>`;
  }
  const social = (top) => `
    ${txt(`left:24px;top:${top}px;width:342px;text-align:center;font-size:13px;color:${MUTED}`, 'or')}
    ${wideBtn('auth-social', 'Continue with Apple', top + 28)}
    ${wideBtn('auth-social', 'Continue with Google', top + 94)}`;
  const errorText = (top, text) => `<p class="abs nowrap" role="alert" style="left:24px;top:${top}px;font-size:14px;color:${RED}">${esc(text)}</p>`;

  App.screen('signin', {
    render(params, s) {
      resetForm('signin', s);
      const e = form.error; const d = e ? 18 : 0;
      return screen(`
        ${brand()}
        ${txt(`left:24px;top:176px;font-weight:600;font-size:30px;color:${INK}`, 'Sign in', ' nowrap')}
        ${field('email', 'Email', 258, form.email, { error: form.errorField === 'email' })}
        ${field('password', 'Password', 348, form.password, { error: form.errorField === 'password' })}
        ${e ? errorText(404, e) : ''}
        <button class="tap reset abs nowrap" data-act="auth-forgot" style="left:232px;top:${402 + d}px;height:40px;padding:0 0 0 12px;font-weight:500;font-size:14px;color:${INK}">Forgot password?</button>
        ${wideBtn('auth-signin', 'Sign in', 452 + d, true, 'auth-submit')}
        ${social(528 + d)}
        <button class="tap reset abs" data-act="auth-to" data-arg="create-account" style="left:95px;top:748px;width:200px;height:44px;text-align:center;font-weight:500;font-size:15px;color:${INK}">Create account</button>`);
    },
    onMount: mountForm,
  });

  App.screen('create-account', {
    render(params, s) {
      resetForm('create-account', s);
      const e = form.error;
      const emailErr = form.errorField === 'email';
      const pwErr = form.errorField === 'password';
      const d = emailErr ? 22 : 0; // room for the email error line
      const met = form.password.length >= MIN_PW;
      const ruleColor = pwErr ? RED : met ? INK : MUTED;
      return screen(`
        ${brand()}
        ${txt(`left:24px;top:176px;font-weight:600;font-size:30px;color:${INK}`, 'Create account', ' nowrap')}
        ${field('email', 'Email', 258, form.email, { error: emailErr })}
        ${emailErr ? errorText(316, e) : ''}
        ${field('password', 'Password', 348 + d, form.password, { error: pwErr, newPw: true })}
        <div id="auth-rule" class="abs nowrap" style="left:24px;top:${404 + d}px;height:17px;font-size:14px;color:${ruleColor}">
          <span id="auth-rule-check" class="abs" style="left:2px;top:6px;width:10px;height:7.5px;opacity:${met && !pwErr ? 1 : 0}">
            <img src="assets/auth/check.svg" width="11.8" height="9.71988" alt="" class="abs" style="left:-0.9px;top:-0.9px"></span>
          <span class="abs" style="left:18px;top:0">${MIN_PW}+ characters</span></div>
        ${wideBtn('auth-create', 'Create account', 452 + d, true, 'auth-submit')}
        ${social(528 + d)}
        <button class="tap reset abs" data-act="auth-to" data-arg="signin" style="left:95px;top:748px;width:200px;height:44px;text-align:center;font-weight:500;font-size:15px;color:${INK}">Sign in</button>`);
    },
    onMount: mountForm,
  });

  function mountForm(root) {
    const submit = root.querySelector('#auth-submit');
    root.querySelectorAll('input[data-input^="auth-"]').forEach((el) => {
      el.onkeydown = (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); submit && submit.click(); } };
    });
  }

  App.input('auth-email', (v) => { form.email = v; });
  App.input('auth-password', (v) => {
    form.password = v;
    const ok = v.length >= MIN_PW; // live "8+ characters" check on Create account
    const rule = document.getElementById('auth-rule');
    if (rule && ok && form.errorField === 'password') { // rule now met: clear the error in place
      form.error = null; form.errorField = null;
      const input = document.getElementById('auth-password'); input.removeAttribute('aria-invalid'); input.parentElement.style.boxShadow = '';
    }
    if (rule && form.errorField !== 'password') {
      rule.style.color = ok ? INK : MUTED;
      document.getElementById('auth-rule-check').style.opacity = ok ? 1 : 0;
    }
  });
  App.act('auth-toggle-pw', (arg, el) => {
    form.showPw = !form.showPw;
    const input = document.getElementById('auth-password');
    if (input) input.type = form.showPw ? 'text' : 'password';
    el.textContent = form.showPw ? 'Hide' : 'Show';
    el.setAttribute('aria-label', form.showPw ? 'Hide password' : 'Show password');
  });
  App.act('auth-to', (route) => { formRoute = null; form.error = null; form.errorField = null; form.password = ''; App.tab(route); });

  function fail(fieldName, msg) {
    form.error = msg; form.errorField = fieldName; App.render();
    const el = document.getElementById(`auth-${fieldName}`); if (el) { el.focus(); if (fieldName === 'password') el.select(); }
  }
  function enter(email, onboarded) {
    formRoute = null; form.password = ''; form.error = null; form.errorField = null;
    App.s.auth.signedIn = true; App.s.auth.email = email;
    if (onboarded === false) App.s.onboarded = false;
    App.tab(App.s.onboarded ? 'today' : 'welcome');
  }

  App.act('auth-signin', () => {
    const email = form.email.trim().toLowerCase();
    if (!emailOk(email)) return fail('email', 'Enter a valid email.');
    if (!form.password) return fail('password', 'Enter your password.');
    const acct = accounts(App.s).find((a) => a.email === email);
    if (!acct) return fail('email', 'No account with this email.');
    if (acct.password !== form.password) return fail('password', 'Wrong password. Try again or reset it.');
    enter(email);
  });

  App.act('auth-create', () => {
    const email = form.email.trim().toLowerCase();
    if (!emailOk(email)) return fail('email', 'Enter a valid email.');
    if (accounts(App.s).some((a) => a.email === email)) return fail('email', 'This email already has an account.');
    if (form.password.length < MIN_PW) return fail('password', '');
    App.s.localAccounts = [...(App.s.localAccounts || []), { email, password: form.password }];
    enter(email, false);
  });

  App.act('auth-forgot', () => {
    const email = form.email.trim();
    if (!emailOk(email)) return fail('email', 'Enter your email first.');
    App.toast(`Reset link sent to ${email}`);
  });
  // Social sign-in: mocked as an instant sign-in to the demo account.
  App.act('auth-social', () => enter(DEMO_EMAIL));

  // ---------- 4 Welcome ----------
  App.screen('welcome', {
    render() {
      return screen(`
        <img class="abs" src="assets/brand/logo-mark-ink.png" alt="Arcel" width="120" height="70" style="left:135px;top:200px">
        <h1 class="abs" style="margin:0;left:24px;top:330px;width:342px;text-align:center;font-weight:600;font-size:40px;line-height:normal;color:${INK}">Your sport.<br>Your week.</h1>
        ${pillBtn('ob-start', 'Let’s get started', 670)}`);
    },
  });

  // ---------- onboarding data ----------
  const SPORTS = ['Baseball', 'Basketball', 'Climbing', 'Cycling', 'Football (soccer)', 'Golf', 'Hockey', 'Lacrosse', 'Rowing', 'Rugby', 'Running', 'Swimming', 'Tennis', 'Track and field', 'Volleyball'];
  const LEVELS = ['Recreational', 'School or club team', 'Competitive', 'Professional'];
  const EQUIPMENT = ['A full gym', 'A setup at home', 'A couple of dumbbells', 'Nothing but me'];
  const MINUTES = [20, 30, 40, 45, 50, 60, 75, 90];
  const DAYS = [['Sun', 'S'], ['Mon', 'M'], ['Tue', 'T'], ['Wed', 'W'], ['Thu', 'T'], ['Fri', 'F'], ['Sat', 'S']];
  const DAY_LONG = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
  const DAY_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DAY_WORDS = { Mon: /\bmon(day)?s?\b/i, Tue: /\btue(s|sday)?s?\b/i, Wed: /\bwed(nesday)?s?\b/i, Thu: /\bthu(r|rs|rsday)?s?\b/i, Fri: /\bfri(day)?s?\b/i, Sat: /\bsat(urday)?s?\b/i, Sun: /\bsun(day)?s?\b/i };

  const draft = () => {
    const s = App.s;
    if (!s.onboardingDraft) s.onboardingDraft = { sport: 'Football (soccer)', customSports: [], level: null, about: '', days: [], minutes: 45, equipment: null, experience: null, goals: '' };
    return s.onboardingDraft;
  };
  const sportWord = (sport) => sport.replace(/\s*\(.*\)$/, '');                  // "Football (soccer)" → "Football"
  const sportList = () => [...SPORTS, ...draft().customSports].sort((a, b) => a.localeCompare(b));
  const sortDays = (days) => DAY_ORDER.filter((d) => days.includes(d));
  const answered = (step, d) => ({
    16: !!d.sex, 5: !!d.sport, 6: !!d.level, 7: true, 8: d.days.length > 0, 9: !!d.minutes, 10: !!d.equipment, 12: true, 15: true, 17: !!d.priority, 18: true, 19: true, 13: d.goals.trim().length > 0,
  }[step] !== false);

  // bottom bar: "‹ Back" and the black "Next ›" pill (no caret at the top)
  const next = (step, p) => p.other
    ? UI.stepBar({ act: 'ob-other-cancel' }, { act: 'ob-other-done', id: 'ob-next', disabled: !(p.otherText || '').trim() })
    : UI.stepBar({ act: 'back' }, { act: 'ob-next', arg: step, label: step === 13 ? 'Review' : 'Next', id: 'ob-next', disabled: !answered(step, draft()) });
  // step order: sex, sport, sport days, level, about, priority, events, lifting days, length, equipment, strength, injuries, goals → 14 summary
  // (the Preferences questions are all asked here: priority, events and injuries too)
  const ORDER = [16, 5, 15, 6, 7, 17, 19, 8, 9, 10, 12, 18, 13];
  const nextStep = (step) => { const i = ORDER.indexOf(step); return i < 0 || i === ORDER.length - 1 ? 14 : ORDER[i + 1]; };
  const chrome = (step) => progress(ORDER.indexOf(step) + 1);

  // Option pills (frames 6, 10, 11): single select, selected = ink fill.
  function options(list, value, top, left, width, act) {
    return list.map((label, i) => {
      const on = label === value;
      return `<button class="tap reset abs" data-act="${act}" data-arg="${esc(label)}" aria-pressed="${on}"
        style="left:${left}px;top:${top + i * 56}px;width:${width}px;height:48px;border-radius:24px;box-shadow:${SHADOW};background:${on ? INK : '#fff'};color:${on ? '#fff' : INK};font-weight:500;font-size:17px;text-align:center">${esc(label)}</button>`;
    }).join('');
  }

  // A row of seven day dots (multi-select)
  function dayRow(sel, act) {
    const xs = [24, 73.67, 123.33, 173, 222.67, 272.33, 322];
    return DAYS.map(([key, letter], i) => {
      const on = sel.includes(key);
      return `<button class="tap reset abs" data-act="${act}" data-arg="${key}" aria-pressed="${on}" aria-label="${DAY_LONG[key]}" style="left:${xs[i]}px;top:358px;width:44px;height:44px">
        ${on ? '<img src="assets/auth/day-on.svg" width="104" height="104" alt="" class="abs" style="left:-30px;top:-18px;pointer-events:none">'
             : '<img src="assets/auth/day-off.svg" width="44" height="44" alt="" class="abs" style="left:0;top:0">'}
        <span class="abs" style="left:0;top:12px;width:44px;text-align:center;font-weight:500;font-size:16px;color:${on ? '#fff' : INK}">${letter}</span></button>`;
    }).join('');
  }

  // Chat box (frames 7, 12): free text; Next (or Enter) carries it forward
  function chatBox(key, value) {
    return `<div class="abs" style="left:24px;top:342px;width:342px;height:128px;border-radius:24px;background:#fff;border:1px solid rgba(255,255,255,0.95);box-shadow:${SHADOW};overflow:hidden">
        <textarea id="ob-text" data-input="ob-text" data-key="${key}" rows="3" aria-label="${({ goals: 'Training goals', injuries: 'Injuries' })[key] || 'About your sport'}"
          style="position:absolute;left:18px;top:16px;width:304px;height:56px;padding:0;border:0;outline:0;resize:none;background:transparent;font-size:17px;line-height:20px;color:${INK}">${esc(value)}</textarea>
      </div>`;
  }

  // ---------- steps ----------
  const STEPS = {
    5(d, p) {
      if (p.other) {
        return `<button class="tap reset abs" data-act="ob-other-cancel" aria-label="Back to the sport list" style="left:12px;top:44px;width:44px;height:44px;display:grid;place-items:center">
            <svg width="10" height="17" viewBox="0 0 10 17" fill="none" aria-hidden="true"><path d="M8.5 1.5L1.5 8.5L8.5 15.5" stroke="#161616" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          ${title('What sport do you play?', 218)}${chatBox('sport', p.otherText || '')}`;
      }
      const list = sportList();
      const i = Math.max(0, list.indexOf(d.sport));
      const rows = [
        { k: -2, top: 19, size: 17, color: 'rgba(22,22,22,0.25)', w: 400 },
        { k: -1, top: 65, size: 21, color: 'rgba(22,22,22,0.45)', w: 400 },
        { k: 0, top: 107, size: 30, color: INK, w: 600 },
        { k: 1, top: 161, size: 21, color: 'rgba(22,22,22,0.45)', w: 400 },
        { k: 2, top: 211, size: 17, color: 'rgba(22,22,22,0.25)', w: 400 },
      ];
      const items = rows.map((r) => {
        const name = list[i + r.k]; if (!name) return '';
        const h = r.k === 0 ? 36 : 44;
        return `<button class="tap reset abs nowrap" data-act="ob-sport" data-arg="${esc(name)}" data-glide="sport:${esc(name)}" role="option" aria-selected="${r.k === 0}"
          style="left:0;top:${r.top - (h - r.size * 1.2) / 2}px;width:342px;height:${h}px;text-align:center;font-weight:${r.w};font-size:${r.size}px;color:${r.color}">${esc(name)}</button>`;
      }).join('');
      return `${title('What sport do you play?', 218)}
        <div id="ob-wheel" data-wheel="sport" class="abs" role="listbox" tabindex="0" aria-label="Sport" style="left:24px;top:322px;width:342px;height:250px;outline:0">${items}</div>
        <button class="tap reset abs" data-act="ob-other" style="left:125px;top:586px;width:140px;height:48px;border-radius:24px;background:#fff;box-shadow:${SHADOW};font-weight:500;font-size:17px;color:${INK};text-align:center">Other</button>`;
    },
    16: (d) => `${title('What is your biological sex?', 226)}${options(['Male', 'Female'], d.sex, 342, 75, 240, 'ob-sex')}`,
    6: (d) => `${title('What level do you play at?', 226)}${options(LEVELS, d.level, 342, 75, 240, 'ob-level')}`,
    7: (d) => `${title(`Anything else about your ${sportWord(d.sport).toLowerCase()}?`, 226)}${chatBox('about', d.about)}`,
    15(d) {
      if (!d.sportDays) d.sportDays = sportDays(d); // start from any days named in "About"
      const n = d.sportDays.length;
      return `${title(`Which days do you play ${sportWord(d.sport).toLowerCase()}?`, 226)}${dayRow(d.sportDays, 'ob-sday')}
        ${n ? txt(`left:24px;top:422px;width:342px;text-align:center;font-size:15px;color:${INK2}`, `${n} day${n === 1 ? '' : 's'}`) : ''}`;
    },
    8(d) {
      const dots = dayRow(d.days, 'ob-day');
      const n = d.days.length;
      return `${title('Which days can you lift?', 226)}${dots}
        ${n ? txt(`left:24px;top:422px;width:342px;text-align:center;font-size:15px;color:${INK2}`, `${n} day${n === 1 ? '' : 's'}`) : ''}`;
    },
    9(d) {
      const i = Math.max(0, MINUTES.indexOf(d.minutes));
      const slots = [{ k: -2, dx: -110, o: 0.3 }, { k: -1, dx: -60, o: 0.6 }, { k: 1, dx: 60, o: 0.6 }, { k: 2, dx: 110, o: 0.3 }];
      const side = slots.map((sl) => {
        const v = MINUTES[i + sl.k]; if (v == null) return '';
        return `<button class="tap reset abs nowrap" data-act="ob-minutes" data-arg="${v}" data-glide="min:${v}" aria-label="${v} minutes"
          style="left:${171 + sl.dx - 24}px;top:8px;width:48px;height:44px;text-align:center;font-size:24px;color:${INK};opacity:${sl.o}">${v}</button>`;
      }).join('');
      return `${title('How long per workout?', 226)}
        <div id="ob-picker" data-wheel="minutes" class="abs" role="slider" tabindex="0" aria-label="Minutes per workout" aria-valuenow="${MINUTES[i]}" aria-valuemin="${MINUTES[0]}" aria-valuemax="${MINUTES[MINUTES.length - 1]}"
          style="left:24px;top:352px;width:342px;height:120px;overflow:hidden;outline:0;touch-action:pan-y">
          ${side}
          <p class="abs nowrap" data-glide="min:${MINUTES[i]}" style="pointer-events:none;left:71px;top:0;width:200px;text-align:center;font-weight:600;font-size:56px;color:${INK}">${MINUTES[i]}</p>
          <p class="abs nowrap" style="pointer-events:none;left:71px;top:70px;width:200px;text-align:center;font-size:15px;color:${INK2}">min</p>
          <img src="assets/auth/dot.svg" width="6" height="6" alt="" class="abs" style="left:168px;top:102px">
        </div>`;
    },
    10: (d) => `${title('What equipment do you have?', 226)}${options(EQUIPMENT, d.equipment, 342, 75, 240, 'ob-equipment')}`,
    12(d) {
      // an estimate per lift: the number with − and + always beside it, nothing to open first
      const st = strengthOf(d);
      const rows = liftsFor(d).map((l, i) => {
        const v = st[l.key]; const unsure = v == null; const top = i * 72;
        return `${i ? `<div class="abs" style="left:24px;top:${top}px;width:342px;height:1px;background:${FIELD}"></div>` : ''}
          <span class="abs nowrap" style="left:24px;top:${top + 16}px;font-weight:500;font-size:17px;color:${INK}">${esc(l.name)}</span>
          <span class="abs nowrap" style="left:24px;top:${top + 40}px;font-size:13px;color:${INK2}">${l.kg ? '1 rep max' : 'Max reps'}</span>
          <button class="tap reset abs ob-step" data-act="ob-str" data-arg="${l.key}|-1" aria-label="Less ${esc(l.name)}"${unsure ? ' disabled' : ''} style="left:190px;top:${top + 14}px">−</button>
          <span class="abs nowrap" data-glide="str-${l.key}w:${unsure ? 'x' : v}" aria-live="polite" style="left:234px;top:${top + 18}px;width:84px;text-align:center;line-height:36px;font-size:${unsure ? 14 : 20}px;font-weight:${unsure ? 400 : 600};color:${unsure ? INK2 : INK}">${unsure ? 'Not sure' : `${v}${l.kg ? `<span style="font-size:13px;font-weight:400;color:${INK2}"> kg</span>` : ''}`}</span>
          <button class="tap reset abs ob-step" data-act="ob-str" data-arg="${l.key}|1" aria-label="More ${esc(l.name)}" style="left:322px;top:${top + 14}px">+</button>`;
      }).join('');
      return `${title('Estimate your current strength', 150)}
        <div class="abs" role="group" aria-label="Strength estimates" style="left:0;top:262px;width:390px;height:${liftsFor(d).length * 72}px">${rows}</div>`;
    },
    13: (d) => `${title('What are your training goals?', 226)}${chatBox('goals', d.goals)}`,
    17: (d) => `${title('What comes first?', 226)}${options(PRIORITY, d.priority, 342, 75, 240, 'ob-priority')}`,
    18: (d) => `${title('Any injuries?', 226)}${chatBox('injuries', d.injuries || '')}`,
    19(d) {
      // the same event sheet as Preferences; events are saved straight to the account
      const evs = (App.s.competitions || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      const rows = evs.map((c, i) => `${i ? `<div class="abs" style="left:20px;top:${i * 56}px;width:302px;height:1px;background:${FIELD}"></div>` : ''}
        <button class="tap reset abs" data-act="pg-comp-edit" data-arg="${esc(c.id)}" aria-label="Edit ${esc(c.name)}" style="left:0;top:${i * 56}px;width:342px;height:56px">
          <span class="abs nowrap" style="left:20px;top:18px;width:200px;overflow:hidden;text-overflow:ellipsis;font-weight:500;font-size:16px;color:${INK}">${esc(c.name)}</span>
          <span class="abs nowrap" style="right:20px;top:19px;font-size:15px;color:${INK2}">${App.fmt.monDay(c.date)}</span></button>`).join('');
      const h = evs.length * 56;
      return `${title('Any events coming up?', 196)}
        ${evs.length ? `<div class="abs" style="left:24px;top:300px;width:342px;height:${h}px;border-radius:24px;background:#fff;box-shadow:${SHADOW};overflow:hidden">${rows}</div>` : ''}
        <button class="tap reset abs" data-act="pg-comp-add" style="left:75px;top:${300 + h + (evs.length ? 20 : 40)}px;width:240px;height:48px;border-radius:24px;background:#fff;box-shadow:${SHADOW};font-weight:500;font-size:17px;color:${INK};text-align:center">+ Add event</button>`;
    },
  };

  // ---------- strength estimates (step 12) ----------
  // Push-ups and pull-ups as max reps, squat, bench and deadlift as 1 rep max estimates. Below the lowest value = "Not sure".
  const PRIORITY = ['Sport first', 'Balanced', 'Lifting first'];
  const LIFTS = [
    { key: 'pushups', name: 'Push-ups', step: 1, min: 0 },
    { key: 'pullups', name: 'Pull-ups', step: 1, min: 0 },
    { key: 'squat', name: 'Back squat', step: 5, min: 20, kg: true },
    { key: 'bench', name: 'Bench press', step: 5, min: 20, kg: true },
    { key: 'deadlift', name: 'Deadlift', step: 5, min: 20, kg: true },
  ];
  const START = { pushups: 20, pullups: 6, squat: 80, bench: 60, deadlift: 100 }; // where + starts from Not sure
  const liftsFor = () => LIFTS; // 1 rep max estimates are asked whatever the equipment
  function strengthOf(d) { if (!d.strength) d.strength = {}; return d.strength; }
  // gym experience is read from the estimates instead of asked
  function experienceFrom(st) {
    const known = Object.values(st).filter((v) => v != null); if (!known.length) return 'Intermediate';
    if ((st.squat || 0) >= 140 || (st.deadlift || 0) >= 180 || (st.pullups || 0) >= 14) return 'Advanced';
    if ((st.squat || 0) >= 80 || (st.deadlift || 0) >= 110 || (st.pullups || 0) >= 6 || (st.pushups || 0) >= 25) return 'Intermediate';
    return 'Beginner';
  }
  App.act('ob-str', (arg) => {
    const [key, dir] = arg.split('|'); const d = draft(); const st = strengthOf(d); const l = LIFTS.find((x) => x.key === key);
    const v = st[key];
    if (v == null) st[key] = dir > 0 ? START[key] : null;
    else { const n = v + l.step * dir; st[key] = n < l.min ? null : n; }
    App.update();
  });
  const strengthLine = (d) => liftsFor(d).map((l) => { const v = strengthOf(d)[l.key]; return v == null ? null : `${l.name} ${v}${l.kg ? ' kg' : ''}`; }).filter(Boolean).join(' · ') || 'Not sure';

  function summary(d) {
    // card list from the last iteration: label above, answer under it, Edit on the right. Strength gets two lines:
    // bodyweight reps, then the 1 rep max estimates.
    const st = strengthOf(d);
    const reps = ['pushups', 'pullups'].map((k) => st[k] == null ? null : `${LIFTS.find((l) => l.key === k).name} ${st[k]}`).filter(Boolean).join(' · ');
    const rmList = ['squat', 'bench', 'deadlift'].map((k) => st[k] == null ? null : `${{ squat: 'Squat', bench: 'Bench', deadlift: 'Deadlift' }[k]} ${st[k]}`).filter(Boolean);
    const rm = rmList.length ? `${rmList.join(' · ')} kg` : '';
    const rows = [
      ['Biological sex', [d.sex || '—'], 16], ['Sport', [d.sport], 5], ['Game & practice days', [sortDays(d.sportDays || []).join(' ') || '—'], 15], ['Level', [d.level], 6], ['About your sport', [d.about.trim() || '—'], 7],
      ['What comes first', [d.priority || '—'], 17], ['Events', [(App.s.competitions || []).map((c) => `${c.name} · ${App.fmt.monDay(c.date)}`).join(', ') || '—'], 19],
      ['Lifting days', [sortDays(d.days).join(' ')], 8], ['Length', [`${d.minutes} min`], 9], ['Equipment', [d.equipment], 10],
      ['Strength', [reps, rm].filter(Boolean).length ? [reps, rm].filter(Boolean) : ['Not sure'], 12], ['Injuries', [(d.injuries || '').trim() || 'None'], 18], ['Goals', [d.goals.trim()], 13],
    ];
    let y = 0;
    const body = rows.map(([label, lines, step], i) => {
      const h = 50 + (lines.length - 1) * 20; const top = y; y += h;
      return `${i ? `<div class="abs" style="left:20px;top:${top}px;width:302px;height:1px;background:${FIELD}"></div>` : ''}
        <button class="tap reset abs" data-act="ob-edit" data-arg="${step}" aria-label="Edit ${label}" style="left:0;top:${top}px;width:342px;height:${h}px">
          <span class="abs nowrap" style="left:20px;top:8px;font-weight:500;font-size:12px;color:${INK2}">${esc(label)}</span>
          ${lines.map((t, j) => `<span class="abs nowrap" style="left:20px;top:${24 + j * 20}px;width:270px;overflow:hidden;text-overflow:ellipsis;font-size:15px;color:${INK}">${esc(t || '')}</span>`).join('')}
          <span class="abs nowrap" style="left:293px;top:${h / 2 - 9}px;font-weight:500;font-size:15px;color:${INK}">Edit</span></button>`;
    }).join('');
    return `${progress(PROGRESS.length, false)}
      <div class="scroll" data-scroll="ob-summary" style="top:100px;bottom:0"><div style="position:relative;height:${90 + y + 140}px">
        ${title('Summary', 28)}
        <div class="abs" style="left:24px;top:90px;width:342px;height:${y}px;border-radius:24px;background:#fff;box-shadow:${SHADOW};overflow:hidden">${body}</div></div></div>
      ${UI.scrollFade()}
      ${UI.stepBar({ act: 'back' }, { act: 'ob-build', label: 'Build my plan' })}`;
  }

  App.screen('onboarding', {
    render(params) {
      const d = draft();
      const step = +params.step || 5;
      const stepScreen = (inner) => `<div class="screen swipe-steps">${UI.statusBar()}${inner}${UI.homeIndicator()}</div>`;
      if (step === 14) return stepScreen(summary(d));
      return stepScreen(`${chrome(step)}${STEPS[step](d, params)}${next(step, params)}`);
    },
    onMount(root, params) {
      const step = +params.step || 5;
      const ta = root.querySelector('#ob-text');
      if (ta) {
        ta.onkeydown = (ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); const b = root.querySelector('#ob-next'); if (b && !b.disabled) b.click(); } };
        if (params.other) ta.focus();
      }
      const wheel = root.querySelector('#ob-wheel');
      if (wheel) stepper(wheel, sportList, () => draft().sport, (v) => { draft().sport = v; }, 'y', ['ArrowUp', 'ArrowDown']);
      const picker = root.querySelector('#ob-picker');
      if (picker) stepper(picker, () => MINUTES, () => draft().minutes, (v) => { draft().minutes = v; }, 'x', ['ArrowLeft', 'ArrowRight']);
    },
  });

  // Wheel / picker: mouse wheel, drag/swipe and arrow keys step through a list.
  function stepper(el, list, get, set, axis, keys) {
    const move = (n) => {
      const l = list(); const i = Math.max(0, l.indexOf(get())); const j = Math.min(l.length - 1, Math.max(0, i + n));
      if (j === i) return false;
      set(l[j]); App.save(); App.render(); const again = document.getElementById(el.id); if (again) again.focus({ preventScroll: true });
      return true;
    };
    // drag and mouse wheel go through App.wheel: the list follows the finger and rolls one item per slot
    App.wheel(el.dataset.wheel, { axis, step: axis === 'y' ? 46 : 50, move });
    el.onkeydown = (ev) => { if (ev.key === keys[0]) { ev.preventDefault(); move(-1); } else if (ev.key === keys[1]) { ev.preventDefault(); move(1); } };
  }

  // ---------- onboarding actions ----------
  App.act('ob-start', () => { if (!App.s.onboardingDraft) App.s.competitions = []; draft(); App.save(); App.go('onboarding', { step: 16 }); });

  App.act('ob-next', (arg) => {
    const step = +arg; const d = draft();
    if (!answered(step, d)) return;
    const p = App.current().params;
    if (step === 7 || step === 13 || step === 18) { const ta = document.getElementById('ob-text'); if (ta) d[({ 7: 'about', 13: 'goals', 18: 'injuries' })[step]] = ta.value.trim(); }
    App.save();
    if (p.edit) App.back();                       // edited from the summary → straight back to it
    else App.goStep('onboarding', { step: nextStep(step) }); // goals → 14 summary
  });
  App.act('ob-send', () => {
    const p = App.current().params;
    if (p.other) return App.actions['ob-other-done']();
    const b = document.getElementById('ob-next'); if (b && !b.disabled) b.click();
  });

  const pick = (key) => (v) => { draft()[key] = v; App.update(); };
  App.act('ob-level', pick('level'));
  App.act('ob-sex', pick('sex'));
  App.act('ob-priority', pick('priority'));
  App.act('ob-equipment', pick('equipment'));
  App.act('ob-minutes', (v) => { draft().minutes = +v; App.update(); });
  App.act('ob-sport', (v) => { const w = document.getElementById('ob-wheel'); if (w && w.dataset.dragged) return; draft().sport = v; App.update(); });
  App.act('ob-sday', (key) => {
    const d = draft(); const cur = d.sportDays || [];
    d.sportDays = cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key];
    App.update();
  });
  App.act('ob-day', (key) => {
    const d = draft();
    d.days = d.days.includes(key) ? d.days.filter((x) => x !== key) : [...d.days, key];
    App.update();
  });

  // "Other" swaps the wheel for a chat box; the typed sport joins the wheel and is selected.
  App.act('ob-other', () => App.setParams({ other: true, otherText: '' }));
  App.act('ob-other-cancel', () => { const p = App.current().params; delete p.other; delete p.otherText; App.update(); });
  App.act('ob-other-done', () => {
    const p = App.current().params; const v = (p.otherText || '').trim(); if (!v) return;
    const d = draft();
    const match = sportList().find((x) => x.toLowerCase() === v.toLowerCase());
    if (!match) d.customSports.push(v);
    d.sport = match || v;
    delete p.other; delete p.otherText;
    App.update();
  });

  App.input('ob-text', (value, el) => {
    const key = el.dataset.key;
    const has = value.trim().length > 0;
    if (key === 'sport') { App.current().params.otherText = value; }
    else { draft()[key] = value; }
    App.save();
    const send = document.getElementById('ob-send'); if (send) send.toggleAttribute('disabled', !has);
    const nextBtn = document.getElementById('ob-next');
    if (nextBtn && key !== 'about' && key !== 'injuries') nextBtn.toggleAttribute('disabled', !has);
  });

  App.act('ob-edit', (step) => App.goStep('onboarding', { step: +step, edit: true }, -1));
  App.act('ob-build', () => App.go('building-plan'));

  // ---------- 14 Building your plan ----------
  let buildTimer = null;
  function sportDays(d) { return DAY_ORDER.filter((k) => DAY_WORDS[k].test(d.about)); }
  App.screen('building-plan', {
    render() {
      const d = draft();
      const sd = sortDays(d.sportDays || sportDays(d));
      const n = d.days.length;
      const sub = `${sportWord(d.sport)}${sd.length ? ` on ${sd.join(', ')}` : ''} · ${n} lifting day${n === 1 ? '' : 's'}`;
      return screen(UI.buildLoader(330, sub));
    },
    onMount() {
      clearTimeout(buildTimer);
      buildTimer = setTimeout(finishOnboarding, 1500);
    },
  });

  const EQUIP_SHORT = { 'A full gym': 'Full gym', 'A setup at home': 'Home setup', 'A couple of dumbbells': 'Dumbbells', 'Nothing but me': 'Bodyweight' };
  function finishOnboarding() {
    buildTimer = null;
    const cur = App.current(); if (!cur || cur.name !== 'building-plan') return;
    const s = App.s;
    {
      const d = draft();
      Object.assign(s.profile, {
        sport: d.sport === 'Football (soccer)' ? 'Soccer' : d.sport,
        level: d.level,
        about: d.about.trim(),
        days: sortDays(d.days),
        minutes: d.minutes,
        equipment: EQUIP_SHORT[d.equipment] || d.equipment,
        sex: d.sex,
        experience: experienceFrom(strengthOf(d)),
        goals: [d.goals.trim()],
        strength: { ...strengthOf(d) },
        priority: ({ 'Sport first': 'Sport', Balanced: 'Balanced', 'Lifting first': 'Lifting' })[d.priority] || 'Sport',
      });
      s.injuries = (d.injuries || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
      (s.competitions || []).forEach((c) => { c.sport = 'sp1'; });
      // A new account starts clean: no demo history, notes or chat, week 1 of a phase that starts this week.
      const em = (s.auth.email || '').split('@')[0].replace(/[._-]+/g, ' ').trim();
      s.profile.name = em ? em.split(' ')[0].replace(/^./, (c) => c.toUpperCase()) : 'Athlete';
      s.days = {}; s.notes = []; s.sportLogs = []; s.session = null; s.chat = { messages: [] }; s.readiness = null; s.freshStart = true;
      const mon = App.mondayOf(s.todayIso);
      s.phase = { name: 'Base phase', title: 'Building the base', start: mon, end: App.addDays(mon, 27), week: 1, weeks: 4 };
      // their sport, on the days they named in "About" (nothing assumed when they named none)
      const sd = sortDays(d.sportDays || sportDays(d)); const word = sportWord(d.sport);
      s.sports = sd.length ? [{ id: 'sp1', name: `${word} practice`, sport: s.profile.sport, days: sd, time: '18:00', minutes: 90, until: App.addDays(s.todayIso, 63) }] : [];
      s.onboarded = true;
      s.firstWeek = true;
      delete s.onboardingDraft;
    }
    App.save(); App.replace('program-intro', { intro: true }); // the plan explained once, then "Start training" opens Today
  }
})();
