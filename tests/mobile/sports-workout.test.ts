import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { load, plain, jsx, type TestValue, type TestModule, type TestNode } from './helpers.ts';
import type { SportsWorkoutInput, SportsWorkout } from '../../mobile/src/services/backend';
const options = load<typeof import('../../mobile/src/lib/sports-workout')>('lib/sports-workout.ts');
const calendar = load<typeof import('../../mobile/src/lib/calendar')>('lib/calendar.ts');
const { createBackend } = load<typeof import('../../mobile/src/services/backend')>('services/backend.ts');
const children = (node: TestValue): TestNode[] => {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(children);
  return [node, ...children(node.props.children)];
};

test('sports choices follow the requested order, times include midnight, durations reach eight hours', () => {
  assert.deepEqual(plain(options.sportOptions.map(item => item.value)),
    ['boxing', 'running', 'swimming', 'tennis', 'basketball', 'football', 'american football']);
  assert.equal(options.sportOptions.find(item => item.value === 'football')?.label, 'Football (soccer)');
  assert.deepEqual(plain(options.intensityOptions.map(item => item.value)), ['easy', 'moderate', 'hard', 'variable']);
  assert.equal(options.startTimeOptions.length, 96, 'every quarter hour');
  assert.deepEqual(plain(options.startTimeOptions[0]), { label: '12:00 AM', value: '00:00' });
  assert.deepEqual(plain(options.startTimeOptions[1]), { label: '12:15 AM', value: '00:15' });
  assert.deepEqual(plain(options.startTimeOptions[48]), { label: '12:00 PM', value: '12:00' });
  assert.equal(options.startTimeOptions.at(-1)!.value, '23:45');
  assert.equal(options.durationOptions[0].value, '5');
  assert.ok(options.durationOptions.some((option: { value: string }) => option.value === '125'), 'older 5-minute values stay valid');
  assert.deepEqual(plain(options.durationOptions.find((option: { value: string }) => option.value === '90')), { value: '90', label: '1 hr 30 min' });
  assert.deepEqual(plain(options.durationOptions.at(-1)), { value: '480', label: '8 hr' });
  assert.equal(options.durationOptions.find((option: { value: string }) => option.value === '195')?.label, '3 hr 15 min');
});

test('form serialization preserves local dates/times, trims notes, and rejects malformed inputs', () => {
  assert.deepEqual(plain(options.sportsWorkoutInput('2028-02-29', 'swimming', '00:00', '180', 'variable', '  Pool session  ')), {
    sport: 'swimming', scheduled_date: '2028-02-29', start_time: '00:00:00', planned_duration_minutes: 180,
    intensity: 'variable', notes: 'Pool session',
  });
  assert.equal(options.sportsWorkoutInput('2026-12-31', 'boxing', '23:30', '5', 'easy', ' ').notes, null);
  for (const date of [undefined, ['2026-09-15'], '2026-02-29', '2026-13-01', '2026-09-15T00:00Z', 'bad']) {
    assert.equal(options.validScheduledDate(date), false);
  }
  const good: Parameters<typeof options.sportsWorkoutInput> = ['2026-09-15', 'boxing', '09:00', '60', 'moderate', ''];
  for (const [index, bad] of [[0, 'bad'], [1, 'golf'], [2, '24:00'], [3, '181'], [4, 'max']] as const) {
    const input: typeof good = [...good]; input[index] = bad;
    assert.throws(() => options.sportsWorkoutInput(...input));
  }
});

test('sports writes use the existing POST endpoint and never make calendar/planning calls or retry automatically', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const input = { id: randomUUID(), ...options.sportsWorkoutInput('2026-09-20', 'tennis', '18:30', '90', 'hard', 'Practice') };
  const api = createBackend(async (path, config) => {
    calls.push({ path, config });
    return new Response(JSON.stringify({ ...input, user_id: 'owner', status: 'planned' }), { status: 201 });
  });
  assert.equal((await api.createSportsWorkout(input)).id, input.id);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/sports-workouts');
  assert.equal(calls[0].config?.method, 'POST');
  const body = calls[0].config?.body;
  assert.ok(typeof body === 'string');
  assert.deepEqual(JSON.parse(body), plain(input));
  assert.equal('user_id' in JSON.parse(body), false);
  let attempts = 0;
  const failed = createBackend(async () => { attempts++; return new Response('{"detail":"unavailable"}', { status: 503 }); });
  await assert.rejects(failed.createSportsWorkout(input), { status: 503, detail: 'unavailable' });
  assert.equal(attempts, 1);
});

function formFixture(write: (input: SportsWorkoutInput) => Promise<unknown>, date = '2026-09-20', userId: string | null = 'owner',
  edit?: { id: string; load: () => Promise<unknown> }, extra: { log?: boolean; today?: string; horizon?: string | null } = {}) {
  const statuses: [string, string][] = []; const adjustments: TestValue[] = []; const spoken: string[] = [];
  const slots: TestValue[] = []; let cursor = 0; const calls: { owner: string; input: SportsWorkoutInput }[] = []; const invalidations: string[][] = [];
  const loads: string[] = []; let onboardingAnswers: TestModule = {}; let backs = 0; let hardwareBack: () => boolean = () => false;
  const screen = load('screens/sports-workout-screen.tsx', {
    react: {
      useState: initial => {
        const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (value: TestValue) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
      },
      useRef: initial => { const index = cursor++; return slots[index] ??= { current: initial }; },
      useEffect: (effect, deps: unknown[]) => {
        const index = cursor++; const previous = slots[index];
        if (!previous || deps.some((value, i) => value !== previous[i])) { slots[index] = deps; effect(); }
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { View: 'view', TextInput: 'input', ScrollView: 'scroll', Pressable: 'button', KeyboardAvoidingView: 'keyboard', Keyboard: { dismiss() {} },
      BackHandler: { addEventListener: (_: string, handler: () => boolean) => { hardwareBack = handler; return { remove() {} }; } }, Platform: { OS: 'ios' }, StyleSheet: { create: value => value }, ActivityIndicator: 'spinner' },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    'expo-crypto': { randomUUID },
    'expo-router': { router: { canGoBack: () => true, back() { backs++; } }, useLocalSearchParams: () => (edit ? { date, id: edit.id } : extra.log ? { date, log: '1' } : { date }) },
    'lucide-react-native': {}, '@/design/tokens': { fonts: {} },
    '@/components/ui': { AppText: 'text', Card: 'card', PrimaryButton: 'save', SecondaryButton: 'retry', ChoiceChip: 'chip' },
    '@/lib/dates': { todayIso: () => extra.today ?? '2026-09-15' },
    '@/components/selection-field': { SelectionField: 'field' },
    '@/lib/a11y': { useAnnouncement: () => {}, announce: (message: string) => spoken.push(message) },
    '@/lib/calendar': calendar, '@/lib/sports-workout': options,
    '@/lib/errors': { errorMessage: (error, fallback) => error.message || fallback },
    '@/services/api': { backendFor: owner => ({
      createSportsWorkout: async (input: SportsWorkoutInput) => { calls.push({ owner, input }); return write(input); },
      getSportsWorkout: async (id: string) => { loads.push(id); return edit!.load(); },
      setSportsWorkoutStatus: async (id: string, status: string) => { statuses.push([id, status]); return {}; },
      getPlanningSchedule: async () => (extra.horizon === null ? null : { horizon_end: extra.horizon ?? '2026-10-31' }),
      requestPlanningAdjustment: async (request: TestModule) => { adjustments.push(plain(request)); return { id: 'job' }; },
      updateSportsWorkout: async (id: string, changes: Omit<SportsWorkoutInput, 'id'>) => {
        const input = { id, ...changes }; calls.push({ owner, input }); return write(input);
      },
    }) },
    '@/state/app-context': { useApp: () => ({ colors: {}, authSession: userId ? { user: { id: userId } } : null, onboardingAnswers,
      invalidateCalendar: (...args: string[]) => invalidations.push(args) }) },
  });
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const render = () => { cursor = 0; return expand(screen.default()); };
  return { calls, render, invalidations, loads, statuses, adjustments, spoken,
    chip: (label: string) => children(render()).find(node => node.type === 'chip' && node.props.label === label)!.props,
    text: () => JSON.stringify(render()), get backs() { return backs; }, hardwareBack: () => { render(); return hardwareBack(); },
    back: () => children(render()).find(node => node.props?.accessibilityLabel === 'Back to calendar')!.props.onPress(),
    setOnboarding: (answers: TestModule) => { onboardingAnswers = answers; },
    button: (label: string) => children(render()).find(node => ['save', 'retry'].includes(node.type) && node.props.children === label)?.props,
    field: (label: string) => children(render()).find(node => node.type === 'field' && node.props.label === label)!.props,
    notes: () => children(render()).find(node => node.type === 'input')!.props,
    save: () => children(render()).find(node => node.type === 'save' && node.props.children === 'Save sports session')?.props,
  };
}

test('form saves for the signed-in owner, blocks repeated taps, and confirms only after persistence', async () => {
  let finish!: () => void;
  const form = formFixture(input => new Promise(resolve => { finish = () => resolve({ ...input, id: 'saved' }); }));
  form.field('Sport').onChange('basketball');
  form.field('Duration').onChange('180');
  form.notes().onChangeText('  Game  ');
  const submit = form.save()!.onPress;
  submit(); submit();
  assert.equal(form.calls.length, 1);
  assert.equal(form.calls[0].owner, 'owner');
  assert.equal(form.calls[0].input.scheduled_date, '2026-09-20');
  assert.equal(form.calls[0].input.notes, 'Game');
  assert.equal(form.calls[0].input.planned_duration_minutes, 180);
  assert.equal(form.save()!.loading, true);
  assert.equal(form.field('Sport').disabled, true);
  finish(); await new Promise(resolve => setImmediate(resolve));
  submit(); // Even an old callback cannot write again after success.
  assert.equal(form.calls.length, 1);
  assert.equal(form.save(), undefined);
  assert.match(JSON.stringify(form.render()), /Sports session saved/);
  assert.deepEqual(form.invalidations, [['owner', '2026-09-20', '2026-09-20']]);
  assert.doesNotMatch(JSON.stringify(form.render()), /preview calendar/);
});

test('failed saves keep field values, show an error, and do not claim success', async () => {
  const form = formFixture(async () => { throw new Error('offline'); });
  form.field('Sport').onChange('football');
  form.notes().onChangeText('Keep this draft');
  form.save()!.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.save()!.loading, false);
  assert.equal(form.field('Sport').value, 'football');
  assert.equal(form.notes().value, 'Keep this draft');
  assert.match(JSON.stringify(form.render()), /offline/);
  assert.doesNotMatch(JSON.stringify(form.render()), /Sports session saved/);
  assert.deepEqual(form.invalidations, [['owner', '2026-09-20', '2026-09-20']]);
  assert.equal(formFixture(async () => {}, '2026-02-30').save(), undefined);
  assert.equal(formFixture(async () => {}, '2026-09-20', null).save(), undefined);
});

test('retrying a lost save response reuses the exact ID and normalized payload', async () => {
  const stored = new Map<string, SportsWorkoutInput>();
  const form = formFixture(async input => {
    if (stored.has(input.id)) return { ...stored.get(input.id), user_id: 'owner', status: 'planned' };
    stored.set(input.id, input);
    throw new Error('Connection dropped after saving.');
  });
  form.notes().onChangeText('  Practice  ');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.save()!.loading, false);
  assert.match(form.calls[0].input.id, /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/);
  form.notes().onChangeText('Practice');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(plain(form.calls[1].input), plain(form.calls[0].input));
  assert.equal(stored.size, 1); assert.equal(form.save(), undefined);
  assert.match(JSON.stringify(form.render()), /Sports session saved/);
});

test('editing after an uncertain save retains its ID so a conflict cannot create a duplicate', async () => {
  let calls = 0;
  const form = formFixture(async () => {
    throw new Error(++calls === 1 ? 'Connection dropped.' : 'This workout was already saved with different details.');
  });
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  form.field('Duration').onChange('90');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.calls[1].input.id, form.calls[0].input.id);
  assert.equal(form.calls[1].input.planned_duration_minutes, 90);
  assert.match(JSON.stringify(form.render()), /already saved with different details/);
  assert.match(JSON.stringify(form.render()), /check your calendar first/);
  assert.equal(form.save()!.loading, false);
});

test('a fresh form represents a new workout even when all fields are identical', async () => {
  const first = formFixture(async input => input); const next = formFixture(async input => input);
  assert.equal(first.calls.length, 0); assert.equal(next.calls.length, 0);
  first.save()!.onPress(); next.save()!.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.notEqual(first.calls[0].input.id, next.calls[0].input.id);
  const { id: firstId, ...firstFields } = first.calls[0].input;
  const { id: nextId, ...nextFields } = next.calls[0].input;
  assert.ok(firstId && nextId); assert.deepEqual(plain(firstFields), plain(nextFields));
});

test('a sport typed under Other is offered, preselected and accepted when saving', async () => {
  assert.deepEqual(plain(options.sportChoices('Volleyball', 'Tennis', '', null).slice(-1)), [{ label: 'Volleyball', value: 'volleyball' }]);
  assert.equal(options.sportChoices('Tennis', 'Football').length, options.sportOptions.length, 'listed sports are not duplicated');
  const form = formFixture(async input => input); form.setOnboarding({ sport: 'Volleyball' });
  assert.equal(form.field('Sport').value, 'volleyball');
  assert.ok(form.field('Sport').options.some((option: TestModule) => option.label === 'Volleyball'));
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.calls[0].input.sport, 'volleyball');
});

test('a new workout starts on the sport chosen during onboarding', () => {
  const tennis = formFixture(async input => input); tennis.setOnboarding({ sport: 'Tennis' });
  assert.equal(tennis.field('Sport').value, 'tennis');
  const unknown = formFixture(async input => input); unknown.setOnboarding({ sport: 'Cycling' });
  assert.equal(unknown.field('Sport').value, 'cycling', 'a sport typed under Other is offered as their own');
  assert.equal(formFixture(async input => input).field('Sport').value, 'boxing');
});

test('sports edits read the saved row and PATCH only editable fields', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const api = createBackend(async (path, config) => { calls.push({ path, config }); return new Response(JSON.stringify({ id: 'a/b' })); });
  await api.getSportsWorkout('a/b');
  const changes = options.sportsWorkoutInput('2026-09-20', 'tennis', '18:30', '60', 'easy', 'Light hit');
  await api.updateSportsWorkout('a/b', changes);
  assert.equal(calls[0].path, '/sports-workouts/a%2Fb'); assert.equal(calls[0].config?.method, undefined);
  assert.equal(calls[1].path, '/sports-workouts/a%2Fb'); assert.equal(calls[1].config?.method, 'PATCH');
  const body = JSON.parse(String(calls[1].config?.body));
  assert.deepEqual(body, plain(changes));
  for (const key of ['id', 'user_id', 'status']) assert.equal(key in body, false, key);
});

const savedTennis = { id: 'sport-1', user_id: 'owner', status: 'planned', sport: 'tennis', scheduled_date: '2026-09-20',
  start_time: '18:30:00', planned_duration_minutes: 90, intensity: 'hard', notes: 'Bring rackets' };

test('editing starts from the saved workout and saves changes to that same workout', async () => {
  const form = formFixture(async input => ({ ...savedTennis, ...input }), '2026-09-20', 'owner',
    { id: 'sport-1', load: async () => savedTennis });
  form.render(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([form.field('Sport').value, form.field('Start time').value, form.field('Duration').value, form.field('Intensity').value],
    ['tennis', '18:30', '90', 'hard']);
  assert.equal(form.notes().value, 'Bring rackets');
  assert.match(JSON.stringify(form.render()), /Edit sports session/);
  assert.equal(form.save(), undefined, 'not the create button');
  form.field('Duration').onChange('60');
  form.button('Save changes')!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.calls.length, 1);
  assert.deepEqual(plain(form.calls[0].input), plain({ id: 'sport-1',
    ...options.sportsWorkoutInput('2026-09-20', 'tennis', '18:30', '60', 'hard', 'Bring rackets') }));
  assert.match(JSON.stringify(form.render()), /Sports session updated/);
  assert.deepEqual(form.invalidations, [['owner', '2026-09-20', '2026-09-20']]);
  assert.deepEqual(form.loads, ['sport-1']);
});

test('a workout that fails to load offers a retry instead of an empty form', async () => {
  let attempts = 0;
  const form = formFixture(async input => input, '2026-09-20', 'owner', { id: 'sport-1', load: async () => {
    if (++attempts === 1) throw new Error('offline'); return savedTennis;
  } });
  form.render(); await new Promise(resolve => setImmediate(resolve));
  assert.match(JSON.stringify(form.render()), /offline/);
  assert.equal(form.button('Save changes'), undefined);
  form.button('Try again')!.onPress(); form.render(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.field('Sport').value, 'tennis');
  assert.equal(attempts, 2);
});

test('day menu suggests a question about that day and carries the chosen date into the sports screen', () => {
  const routes: TestValue[] = []; let closes = 0;
  const { CalendarDayActions } = load('components/calendar-day-actions.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { push: (target: TestValue) => routes.push(target) } },
    'lucide-react-native': {}, 'react-native': { Pressable: 'button', View: 'view', StyleSheet: { create: value => value } },
    './action-sheet': { ActionSheet: 'sheet' }, './ui': { AppText: 'text' }, '@/lib/calendar': calendar,
    '@/lib/dates': { todayIso: () => '2026-12-31' }, '@/state/app-context': { useApp: () => ({ colors: {} }) },
  });
  const menu = CalendarDayActions({ date: '2027-01-02', onClose: () => closes++ });
  assert.equal(menu.props.glass, true);
  const buttons = children(menu).filter(node => node.type === 'button');
  assert.equal(buttons.length, 2, 'a future day can be planned, not logged');
  buttons[0].props.onPress(); buttons[1].props.onPress();
  assert.deepEqual(plain(routes), [
    { pathname: '/chat', params: { draft: 'What should I focus on in my training on Saturday, January 2?' } },
    { pathname: '/sports-workout', params: { date: '2027-01-02' } },
  ]);
  assert.equal(closes, 2);
  routes.length = 0;
  const labels = (date: string) => children(CalendarDayActions({ date, onClose() {} })).filter(node => node.type === 'button').map(node => node.props.accessibilityLabel);
  assert.deepEqual(labels('2026-12-30'), ['Chat about this day', 'Log a session you did'], 'a past day can only be logged');
  assert.deepEqual(labels('2026-12-31'), ['Chat about this day', 'Add sports session', 'Log a session you did'], 'today can be either');
  children(CalendarDayActions({ date: '2026-12-30', onClose() {} })).filter(node => node.type === 'button')[1].props.onPress();
  assert.deepEqual(plain(routes), [{ pathname: '/sports-workout', params: { date: '2026-12-30', log: '1' } }]);
});

test('sports deletion uses the owner-authenticated DELETE endpoint and never retries writes', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const api = createBackend(async (path, config) => {
    calls.push({ path, config });
    return new Response(JSON.stringify({ id: 'a/b', scheduled_date: '2026-09-20' }));
  });
  assert.equal((await api.deleteSportsWorkout('a/b')).id, 'a/b');
  assert.deepEqual(plain(calls), [{ path: '/sports-workouts/a%2Fb', config: { method: 'DELETE' } }]);
  let attempts = 0;
  const failed = createBackend(async () => { attempts++; return new Response('{"detail":"offline"}', { status: 503 }); });
  await assert.rejects(failed.deleteSportsWorkout('sport'), { status: 503, detail: 'offline' });
  assert.equal(attempts, 1);
});

function detailFixture(write: () => Promise<unknown>, fields: TestModule = {}, setStatus: () => Promise<unknown> = async () => ({})) {
  const slots: TestValue[] = []; let cursor = 0; let closes = 0; const cleanups: (() => void)[] = [];
  const calls: { owner: string; id: string }[] = []; const invalidations: string[][] = []; const routes: TestValue[] = [];
  const statuses: string[] = []; const spoken: string[] = [];
  const session = { id: 'sport', kind: 'sport', date: '2026-09-20', title: 'Boxing', status: 'planned',
    startTime: '18:30:00', minutes: 60, intensity: 'moderate', notes: 'Technique\nBring wraps', ...fields };
  const { SportsWorkoutDetails } = load('components/sports-workout-details.tsx', {
    react: {
      useState: initial => {
        const i = cursor++; if (!(i in slots)) slots[i] = initial;
        return [slots[i], (value: TestValue) => { slots[i] = value; }];
      },
      useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
      useEffect: fn => { const i = cursor++; if (!(i in slots)) { slots[i] = true; cleanups.push(fn()); } },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'lucide-react-native': { Ellipsis: 'icon' },
    'expo-router': { router: { push: (target: TestValue) => routes.push(target) } },
    'expo-linear-gradient': { LinearGradient: 'gradient' },
    'react-native': { View: 'view', Pressable: 'button', ScrollView: 'scroll', StyleSheet: { create: value => value } },
    './action-sheet': { ActionSheet: 'sheet' }, './ui': { AppText: 'text', PrimaryButton: 'button', SecondaryButton: 'button' },
    '@/lib/calendar': calendar, '@/lib/errors': { errorMessage: error => error.message }, '@/lib/a11y': { announce: (message: string) => { spoken.push(message); }, useAnnouncement: () => {} },
    '@/services/api': { backendFor: owner => ({ deleteSportsWorkout: async (id: string) => { calls.push({ owner, id }); return write(); },
      setSportsWorkoutStatus: async (id: string, status: string) => { statuses.push(`${owner}:${id}:${status}`); return setStatus(); } }) },
    '@/state/app-context': { useApp: () => ({ colors: { endurance: '#63E6E2' }, invalidateCalendar: (...args: string[]) => invalidations.push(args) }) },
  });
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const render = () => { cursor = 0; return expand(SportsWorkoutDetails({ session, userId: 'owner', onClose: () => closes++ })); };
  const button = (label: string) => children(render()).find(node => node.type === 'button' && node.props.children === label)?.props;
  const options = () => render().props.headerAction.props.onPress();
  return { render, button, options, calls, invalidations, routes, statuses, spoken, unmount: () => cleanups.forEach(fn => fn?.()), get closes() { return closes; } };
}

test('details show all cached sports fields and full notes without requests, including empty optionals', () => {
  const f = detailFixture(async () => {});
  const text = JSON.stringify(f.render());
  for (const value of ['Boxing', 'Sunday, September 20, 2026', '6:30 PM', '60 minutes', 'Moderate', 'Planned', 'Bring wraps']) assert.ok(text.includes(value), value);
  assert.equal(f.calls.length, 0);
  const empty = JSON.stringify(detailFixture(async () => {}, { notes: null, startTime: null, minutes: null, intensity: null }).render());
  assert.match(empty, /Not set/); assert.match(empty, /No notes added/);
  assert.doesNotMatch(empty, /undefined|NaN/);
});

test('delete requires confirmation, blocks duplicate taps/dismissal, and invalidates only after the write settles', async () => {
  let finish!: (row: Pick<SportsWorkout, 'scheduled_date'>) => void;
  const f = detailFixture(() => new Promise(resolve => { finish = resolve; }));
  f.options(); f.button('Delete sports session')!.onPress();
  assert.equal(f.render().props.title, 'Delete sports session?'); assert.equal(f.calls.length, 0);
  f.button('Cancel')!.onPress(); assert.ok(f.render().props.headerAction);
  f.options(); f.button('Delete sports session')!.onPress();
  const confirm = f.button('Delete')!.onPress;
  confirm(); confirm(); f.render().props.onClose();
  assert.equal(f.button('Deleting…')!.disabled, true);
  assert.equal(f.closes, 0); assert.deepEqual(f.invalidations, []);
  assert.deepEqual(f.calls, [{ owner: 'owner', id: 'sport' }]);
  finish({ scheduled_date: '2026-09-20' }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.closes, 1);
  assert.deepEqual(f.invalidations, [['owner', '2026-09-20', '2026-09-20']]);
  confirm(); assert.equal(f.calls.length, 1);
});

test('the options menu can edit a sports session as well as delete it', () => {
  const f = detailFixture(async () => {});
  f.options(); f.button('Edit sports session')!.onPress();
  assert.equal(f.closes, 1, 'the sheet closes before the form opens');
  assert.deepEqual(plain(f.routes), [{ pathname: '/sports-workout', params: { date: '2026-09-20', id: 'sport' } }]);
  assert.equal(f.calls.length, 0);
});

test('failed deletion keeps a retryable confirmation and invalidates an uncertain result', async () => {
  const f = detailFixture(async () => { throw new Error('offline'); });
  f.options(); f.button('Delete sports session')!.onPress(); f.button('Delete')!.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(JSON.stringify(f.render()), /offline/);
  assert.equal(f.closes, 0); assert.equal(f.button('Delete')!.disabled, false);
  assert.deepEqual(f.invalidations, [['owner', '2026-09-20', '2026-09-20']]);
});

test('late deletion cannot dismiss a replacement screen and revalidates both dates if a workout moved', async () => {
  let finish!: (row: Pick<SportsWorkout, 'scheduled_date'>) => void;
  const f = detailFixture(() => new Promise(resolve => { finish = resolve; }));
  f.options(); f.button('Delete sports session')!.onPress(); f.button('Delete')!.onPress();
  f.unmount(); finish({ scheduled_date: '2026-09-21' }); await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.closes, 0);
  assert.deepEqual(f.invalidations, [['owner', '2026-09-21', '2026-09-21'], ['owner', '2026-09-20', '2026-09-20']]);
});

test('a sports session can be marked done, undone again, or skipped from its sheet', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const planned = detailFixture(async () => {});
  planned.button('Mark as done')!.onPress(); await settle();
  assert.deepEqual(planned.statuses, ['owner:sport:completed']);
  assert.deepEqual(planned.spoken, ['Sports session marked as done.']);
  assert.equal(planned.closes, 1); assert.deepEqual(planned.invalidations, [['owner', '2026-09-20', '2026-09-20']]);

  const done = detailFixture(async () => {}, { status: 'completed' });
  assert.equal(done.button('Mark as done'), undefined);
  done.button('Mark as not done')!.onPress(); await settle();
  assert.deepEqual(done.statuses, ['owner:sport:planned']);
  done.options(); assert.equal(done.button('Mark as skipped'), undefined, 'only planned sessions can be skipped');

  const cancelled = detailFixture(async () => {});
  cancelled.options(); cancelled.button('Mark as skipped')!.onPress(); await settle();
  assert.deepEqual(cancelled.statuses, ['owner:sport:cancelled']); assert.deepEqual(cancelled.spoken, ['Sports session marked as skipped.']);
});

test('a failed status change explains and stays open for another try', async () => {
  const f = detailFixture(async () => {}, {}, async () => { throw new Error('offline'); });
  f.button('Mark as done')!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.closes, 0); assert.match(JSON.stringify(f.render()), /offline/);
  assert.equal(f.button('Mark as done')!.disabled, false);
  assert.deepEqual(f.invalidations, [['owner', '2026-09-20', '2026-09-20']], 'an uncertain write still refreshes the day');
});

test('status changes go to the status endpoint, not the edit endpoint', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const api = createBackend(async (path, config) => { calls.push({ path, config }); return new Response('{}'); });
  await api.setSportsWorkoutStatus('a/b', 'completed');
  assert.deepEqual(calls.map(call => [call.path, call.config?.method, call.config?.body]), [['/sports-workouts/a%2Fb/status', 'PUT', '{"status":"completed"}']]);
});

test('weekly dates keep the weekday across months and daylight saving', () => {
  assert.deepEqual(plain(options.weeklyDates('2026-10-20', 4)), ['2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10']);
  assert.deepEqual(plain(options.weeklyDates('2026-09-20', 1)), ['2026-09-20']);
});

test('repeating weekly saves one session per week, each with its own ID, and says so', async () => {
  const form = formFixture(async input => ({ ...input, user_id: 'owner', status: 'planned' }));
  form.field('Repeat').onChange('4');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(form.calls.map(call => call.input.scheduled_date), ['2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11']);
  assert.equal(new Set(form.calls.map(call => call.input.id)).size, 4);
  const card = JSON.stringify(form.render());
  assert.match(card, /4 sports sessions saved/); assert.match(card, /every Sunday from Sep 20 to Oct 11/);
  assert.deepEqual(form.invalidations, [['owner', '2026-09-20', '2026-10-11']]);
});

test('a series that fails part-way says how many saved and a retry sends only the rest', async () => {
  let attempt = 0;
  const form = formFixture(async input => {
    if (++attempt === 3) throw new Error('offline');
    return { ...input, user_id: 'owner', status: 'planned' };
  });
  form.field('Repeat').onChange('4');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.match(JSON.stringify(form.render()), /Saved 2 of 4\. offline/);
  assert.equal(form.field('Repeat').disabled, true, 'the series length is fixed once part of it is saved');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  const dates = form.calls.map(call => call.input.scheduled_date);
  assert.deepEqual(dates, ['2026-09-20', '2026-09-27', '2026-10-04', '2026-10-04', '2026-10-11']);
  assert.equal(form.calls[2].input.id, form.calls[3].input.id, 'the failed week retries with the same ID');
  assert.match(JSON.stringify(form.render()), /4 sports sessions saved/);
});

test('Add another starts a fresh session after saving, keeping the sport and time', async () => {
  const form = formFixture(async input => ({ ...input, user_id: 'owner', status: 'planned' }));
  form.field('Sport').onChange('tennis'); form.notes().onChangeText('Ladder match');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  form.button('Add another')!.onPress();
  assert.equal(form.field('Sport').value, 'tennis'); assert.equal(form.notes().value, ''); assert.equal(form.field('Repeat').value, '1');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.calls.length, 2); assert.notEqual(form.calls[0].input.id, form.calls[1].input.id);
});

test('editing a session saved at an off-step time or length shows and keeps it', () => {
  const { times, durations } = options.timeAndDurationOptions('06:10:00', 47);
  assert.deepEqual(plain(times.find((option: { value: string }) => option.value === '06:10')), { value: '06:10', label: '6:10 AM' });
  assert.equal(times.findIndex((option: { value: string }) => option.value === '06:10'), 25, 'sorted between 6:00 and 6:15');
  assert.deepEqual(plain(durations.find((option: { value: string }) => option.value === '47')), { value: '47', label: '47 min' });
  assert.equal(options.sportsWorkoutInput('2026-09-20', 'boxing', '06:10', '47', 'easy', '', undefined, times, durations).start_time, '06:10:00');
  const plainOptions = options.timeAndDurationOptions('06:15:00', 60);
  assert.equal(plainOptions.times, options.startTimeOptions, 'no extra option when the saved value is already a step');
  assert.equal(plainOptions.durations, options.durationOptions);
  assert.equal(options.timeAndDurationOptions('nonsense', -5).times.length, 96);
});

test('leaving a filled-in sports form asks first; an untouched one just closes', () => {
  const untouched = formFixture(async input => input);
  untouched.render(); untouched.back();
  assert.equal(untouched.backs, 1);
  assert.equal(untouched.hardwareBack(), false, 'Android back leaves an untouched form as usual');

  const form = formFixture(async input => input);
  form.notes().onChangeText('Away game'); form.render();
  form.back();
  assert.equal(form.backs, 0); assert.match(JSON.stringify(form.render()), /Discard this sports session\?/);
  form.button('Keep editing')!.onPress();
  assert.doesNotMatch(JSON.stringify(form.render()), /Discard this sports session/);
  assert.equal(form.notes().value, 'Away game');
  assert.equal(form.hardwareBack(), true); assert.match(JSON.stringify(form.render()), /Discard this sports session/);
  assert.equal(form.hardwareBack(), true, 'back again keeps editing'); assert.doesNotMatch(JSON.stringify(form.render()), /Discard this/);
  form.back(); form.button('Discard')!.onPress();
  assert.equal(form.backs, 1);
});

test('a weekly series can repeat on several weekdays, e.g. Tuesday and Thursday pool slots', async () => {
  assert.deepEqual(plain(options.seriesDates('2026-09-15', 2, [4])), ['2026-09-15', '2026-09-17', '2026-09-22', '2026-09-24']);
  assert.deepEqual(plain(options.seriesDates('2026-09-17', 1, [2])), ['2026-09-17', '2026-09-22'], 'an earlier weekday starts next week');
  const form = formFixture(async input => ({ ...input, user_id: 'owner', status: 'planned' }), '2026-09-15');
  assert.equal(children(form.render()).some(node => node.type === 'chip'), false, 'weekdays appear only for a repeating series');
  form.field('Repeat').onChange('4');
  assert.equal(form.chip('Tue').selected, true, "the day's own weekday is always included");
  form.chip('Tue').onPress(); assert.equal(form.chip('Tue').selected, true);
  form.chip('Thu').onPress();
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(form.calls.map(call => call.input.scheduled_date), ['2026-09-15', '2026-09-17', '2026-09-22', '2026-09-24',
    '2026-09-29', '2026-10-01', '2026-10-06', '2026-10-08']);
  assert.match(form.text(), /8 sports sessions saved/);
  assert.match(form.text(), /every Tuesday and Thursday from Sep 15 to Oct 8/);
});

test('after saving, Arcel offers to adjust training two days either side, within the plan', async () => {
  const form = formFixture(async input => ({ ...input, user_id: 'owner', status: 'planned' }), '2026-09-20');
  form.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.match(form.text(), /Adjust your training around it\?/);
  assert.equal(form.adjustments.length, 0, 'nothing is re-planned without asking');
  form.button('Adjust my training')!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.adjustments.length, 1);
  assert.deepEqual([form.adjustments[0].effective_from, form.adjustments[0].effective_through], ['2026-09-18', '2026-09-22']);
  assert.match(form.adjustments[0].reason, /added boxing \(moderate intensity, 60 min\) on 2026-09-20/);
  assert.match(form.text(), /Arcel is rearranging nearby workouts/);
  assert.equal(form.button('Adjust my training'), undefined, 'one request per save');
  assert.deepEqual(plain(options.sportAdjustWindow('2026-09-15', ['2026-09-15'], '2026-10-31')), { from: '2026-09-16', through: '2026-09-17' }, 'never before tomorrow');
  assert.equal(options.sportAdjustWindow('2026-09-15', ['2026-11-20'], '2026-10-31'), null, 'outside the plan');
  const outside = formFixture(async input => ({ ...input, user_id: 'owner', status: 'planned' }), '2026-09-20', 'owner', undefined, { horizon: null });
  outside.save()!.onPress(); await new Promise(resolve => setImmediate(resolve));
  outside.button('Adjust my training')!.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.match(outside.text(), /Nothing to adjust/);
  assert.equal(outside.adjustments.length, 0);
});

test('logging a session you did saves it as done, with no repeat, and defaults its start to just before now', async () => {
  const form = formFixture(async input => ({ ...input, id: input.id, user_id: 'owner', status: 'planned' }), '2026-09-14', 'owner', undefined, { log: true, today: '2026-09-15' });
  assert.match(form.text(), /Log a session/);
  assert.equal(children(form.render()).some(node => node.type === 'field' && node.props.label === 'Repeat'), false);
  const save = children(form.render()).find(node => node.type === 'save' && node.props.children === 'Save as done')!;
  save.props.onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.calls.length, 1);
  assert.deepEqual(form.statuses, [[form.calls[0].input.id, 'completed']]);
  assert.match(form.text(), /Session logged as done/);
  assert.equal(options.loggedStartTime(new Date(2026, 8, 15, 19, 10), 60), '18:00');
  assert.equal(options.loggedStartTime(new Date(2026, 8, 15, 0, 20), 60), '00:00', 'never yesterday');
  const future = formFixture(async input => input, '2026-09-20', 'owner', undefined, { log: true, today: '2026-09-15' });
  assert.doesNotMatch(future.text(), /Log a session/, 'a future day cannot be logged');
});
