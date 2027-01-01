import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, plain, deferred, jsx, nodes, type TestValue, type TestModule, type Stubs } from './helpers.ts';
import type { CalendarResponse, CalendarWorkout, SportsWorkout } from '../../mobile/src/services/backend';
const calendar = load<typeof import('../../mobile/src/lib/calendar')>('lib/calendar.ts');
const { createCalendarCache } = load<typeof import('../../mobile/src/state/calendar-cache')>('state/calendar-cache.ts', {
  '../lib/calendar': calendar, './memory-cache': load('state/memory-cache.ts'),
});
const { createBackend } = load<typeof import('../../mobile/src/services/backend')>('services/backend.ts');
const empty = (): CalendarResponse => ({ workouts: [], sports_workouts: [], revision: null });
const workout = (id: string, date: string, fields: Partial<CalendarWorkout> = {}): CalendarWorkout => ({ id, scheduled_date: date, name: id, status: 'planned', notes: null, superseded_at: null, exercises: [], ...fields });
const sports = (id: string, date: string, fields: Partial<SportsWorkout> = {}): SportsWorkout => ({ id, user_id: 'owner', scheduled_date: date, sport: 'boxing', status: 'planned', notes: null,
  start_time: null, planned_duration_minutes: null, intensity: null, ...fields });

test('month grid uses only the four, five, or six weeks containing that month', () => {
  for (const [date, length, first, last, days] of [
    ['2026-02-15', 28, '2026-02-01', '2026-02-28', 28],
    ['2026-09-19', 35, '2026-08-30', '2026-10-03', 30],
    ['2026-05-15', 42, '2026-04-26', '2026-06-06', 31],
    ['2028-02-29', 35, '2028-01-30', '2028-03-04', 29],
    ['2100-02-15', 35, '2100-01-31', '2100-03-06', 28],
    ['2026-01-01', 35, '2025-12-28', '2026-01-31', 31],
    ['2026-12-31', 35, '2026-11-29', '2027-01-02', 31],
  ] as const) {
    const cells = calendar.monthDates(date);
    assert.equal(cells.length, length, date);
    assert.equal(cells[0].date, first, date);
    assert.equal(cells.at(-1)!.date, last, date);
    assert.equal(cells.filter(cell => cell.inMonth).length, days, date);
    assert.equal(new Set(cells.map(cell => cell.date)).size, length, date);
    assert.ok(cells.slice(0, 7).some(cell => cell.inMonth), `no empty leading week: ${date}`);
    assert.ok(cells.slice(-7).some(cell => cell.inMonth), `no empty trailing week: ${date}`);
    for (let i = 1; i < cells.length; i++) assert.equal(cells[i].date, calendar.shiftDays(cells[i - 1].date, 1));
  }
});

test('week and month navigation handle year boundaries and clamp short months', () => {
  assert.equal(calendar.shiftMonth('2026-01-31', 1), '2026-02-28');
  assert.equal(calendar.shiftMonth('2028-01-31', 1), '2028-02-29');
  assert.equal(calendar.shiftMonth('2026-12-15', 1), '2027-01-15');
  assert.equal(calendar.shiftMonth('2026-01-15', -1), '2025-12-15');
  assert.deepEqual(plain(calendar.weekDates('2027-01-01')), [
    '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
  ]);
});

test('local date arithmetic stays on the intended days across DST and extreme timezones', () => {
  const original = process.env.TZ;
  try {
    for (const zone of ['America/New_York', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      process.env.TZ = zone;
      assert.equal(calendar.shiftDays('2026-03-07', 1), '2026-03-08', zone);
      assert.equal(calendar.shiftDays('2026-03-08', 1), '2026-03-09', zone);
      assert.equal(calendar.shiftDays('2026-11-01', -1), '2026-10-31', zone);
      assert.equal(calendar.monthDates('2026-03-15')[0].date, '2026-03-01', zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

function fixture(sessions: TestModule[] = [], state: TestModule = {}, today = '2026-01-31', page = 'week') {
  const slots: TestValue[] = []; let cursor = 0; const routes: TestValue[] = []; const ranges: [string, string][] = [];
  const timers = new Map<number, () => void>(); let timerId = 0;
  const events = new Set<(state: string) => void>();
  let owner: string | null = 'owner';
  let refreshes = 0;
  const refresh = async () => { refreshes++; };
  const colors = load('design/tokens.ts').palettes.dark;
  const { default: Screen } = load(`screens/${page}-screen.tsx`, {
    react: {
      useState: initial => {
        const index = cursor++;
        if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (value: TestValue) => { slots[index] = value; }];
      },
      useMemo: fn => fn(),
      useEffect: (fn, deps) => {
        const index = cursor++; const previous = slots[index];
        if (!previous || deps.some((value: unknown, i: number) => previous.deps[i] !== value)) {
          previous?.cleanup?.(); slots[index] = { deps, cleanup: fn() };
        }
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { View: 'view', Pressable: 'button', ScrollView: 'scroll', ActivityIndicator: 'spinner', StyleSheet: { create: value => value },
      AppState: { addEventListener: (_, fn) => { events.add(fn); return { remove: () => events.delete(fn) }; } } },
    'expo-router': { router: { push: (path: TestValue) => routes.push(path) } },
    'lucide-react-native': { Check: 'check', ChevronLeft: 'left', ChevronRight: 'right', Clock3: 'clock' },
    '@/components/ui': { AppText: 'text', Card: 'card', Screen: 'screen', SectionTitle: 'heading', SecondaryButton: 'retry', PrimaryButton: 'primary' },
    '@/components/initial-plan-status': load('components/initial-plan-status.tsx', {
      'react/jsx-runtime': { jsx, jsxs: jsx }, 'react-native': { StyleSheet: { create: value => value } },
      '@/components/ui': { AppText: 'text', Card: 'card', SecondaryButton: 'retry' },
    }),
    '@/state/use-initial-plan': { useInitialPlan: () => ({ schedule: { initial_plan_status: 'ready', horizon_end: today },
      loading: false, retrying: false, error: null, retry: refresh, refresh, ...state.initialPlan }) },
    '@/components/calendar-day-actions': { CalendarDayActions: 'day-actions' },
    '@/components/sports-workout-details': { SportsWorkoutDetails: 'sport-details' },
    '@/components/workout-details': { WorkoutDetails: 'workout-details' },
    '@/lib/calendar': calendar,
    '@/lib/dates': { todayIso: () => today, isToday: date => date === today, formatDay: date => calendar.calendarLabel(date, { weekday: 'short' }) },
    '@/state/app-context': { useApp: () => ({ sessions, colors, authSession: owner ? { user: { id: owner } } : null, block: { week: 3, of: 8, name: 'Strength' }, refreshPreview: refresh }) },
    '@/state/use-calendar-range': { useCalendarRange: (start, end) => {
      ranges.push([start, end]);
      return { data: { entries: sessions.filter(row => row.date >= start && row.date <= end), revision: null }, loading: false, error: null, refresh, ...state };
    } },
  }, { Date: class extends Date { static now() { return new Date(`${today}T12:00:00`).getTime(); } },
    setTimeout: (fn: () => void, delay: number) => { assert.ok(delay > 0 && delay <= 25 * 60 * 60 * 1000); timers.set(++timerId, fn); return timerId; },
    clearTimeout: (id: number) => timers.delete(id) });
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const render = () => { cursor = 0; return expand(Screen()); };
  const find = (label: string) => nodes(render()).find(node => node.props.accessibilityLabel === label);
  return { render, refresh, routes, ranges, find, get refreshes() { return refreshes; },
    midnight: (date: string) => { today = date; const work = [...timers.values()]; timers.clear(); work.forEach(fn => fn()); },
    resume: (date: string) => { today = date; events.forEach(fn => fn('active')); },
    unmount: () => slots.forEach(slot => slot?.cleanup?.()),
    get timerCount() { return timers.size; }, get listenerCount() { return events.size; },
    menu: () => nodes(render()).find(node => node.type === 'day-actions'),
    details: () => nodes(render()).find(node => node.type === 'sport-details' || node.type === 'workout-details'),
    setOwner: (value: string | null) => { owner = value; },
    setEntries: (value: TestModule[]) => { sessions = value; },
    click: (label: string) => { const node = find(label); assert.ok(node, `missing control: ${label}`); node.props.onPress(); },
    text: () => JSON.stringify(render()),
    days: () => nodes(render()).filter(node => /^\w+, \w+ \d+, \d{4}(?:, today)?\./.test(node.props.accessibilityLabel ?? '')),
  };
}

test('Today never labels initial generation or a failed status read as a rest day', () => {
  const state: TestModule = { initialPlan: { schedule: null, loading: true } };
  const f = fixture([], state, '2026-01-31', 'today');
  assert.match(f.text(), /Checking your plan/); assert.doesNotMatch(f.text(), /No workout today/);
  state.initialPlan = { schedule: null, loading: false, error: 'Could not check your plan.' };
  assert.match(f.text(), /Could not check your plan/); assert.doesNotMatch(f.text(), /No workout today/);
  assert.doesNotMatch(f.text(), /No training plan yet/);
  state.initialPlan = { schedule: null, loading: false };
  assert.match(f.text(), /No training plan yet/); assert.doesNotMatch(f.text(), /No workout today/);
  nodes(f.render()).find(node => node.props.children === 'Review training preferences')!.props.onPress();
  assert.deepEqual(f.routes, ['/onboarding?edit=1']);
  for (const status of ['queued', 'running', 'deferred', 'failed']) {
    state.initialPlan = { schedule: { initial_plan_status: status, initial_plan_job: { id: 'job' } } };
    assert.doesNotMatch(f.text(), /No workout today/);
  }
  assert.match(f.text(), /Retry plan/);
  state.initialPlan = { schedule: { initial_plan_status: 'ready', horizon_end: '2026-01-30' } };
  assert.match(f.text(), /does not cover today/); assert.doesNotMatch(f.text(), /No workout today/);
  state.initialPlan = { schedule: { initial_plan_status: 'ready', horizon_end: '2026-01-31' }, error: 'Offline' };
  assert.match(f.text(), /Offline/); assert.doesNotMatch(f.text(), /No workout today/);
  state.initialPlan.error = null;
  assert.match(f.text(), /No workout today/); f.unmount();
});

test('Today features only planned workouts and opens real details for every workout type without demo navigation', () => {
  const entries = calendar.calendarSnapshot({ revision: 1, workouts: [
    workout('Strength', '2026-01-31', { exercises: [{ id: 'squat', name: 'Squat', sets: [{ planned_reps: 8 }] }] }),
    workout('Done', '2026-01-31', { status: 'completed' }), workout('Skipped', '2026-01-31', { status: 'skipped' }),
    workout('Active', '2026-01-31', { status: 'in_progress' }), workout('Tomorrow', '2026-02-01'),
    workout('Old plan', '2026-01-31', { superseded_at: '2026-01-30' }),
  ], sports_workouts: [sports('boxing', '2026-01-31'), sports('deleted', '2026-01-31', { status: 'cancelled' })] }).entries;
  const screen = fixture(entries, {}, '2026-01-31', 'today');
  assert.equal(screen.render().props.preview, false);
  assert.deepEqual(screen.ranges.at(-1), ['2026-01-31', '2026-02-06']);
  assert.equal(nodes(screen.render()).filter(node => node.type === 'primary').length, 1);
  assert.match(screen.text(), /Squat/);
  assert.doesNotMatch(screen.text(), /Old plan|deleted|Move|No workout today|training preview|Ease this week|First time squatting/);
  assert.match(screen.text(), /1 × 8/);
  assert.match(screen.text(), /Up next.*Tomorrow/);
  assert.equal(screen.find('View Tomorrow workout'), undefined);
  screen.click('View Tomorrow on Sun, Feb 1');
  assert.equal(screen.details()?.props.session.title, 'Tomorrow');
  screen.details()!.props.onClose();
  screen.click('View Strength workout');
  assert.equal(screen.details()?.type, 'workout-details');
  assert.equal(screen.details()?.props.session.exercises[0].prescriptions[0], 'Set 1 · 8 reps');
  screen.details()!.props.onClose(); assert.equal(screen.details(), undefined);
  for (const name of ['Done', 'Skipped', 'Active', 'Boxing']) {
    screen.click(`View ${name} workout`);
    assert.equal(screen.details()?.type, name === 'Boxing' ? 'sport-details' : 'workout-details');
    assert.equal(screen.details()?.props.session.title, name);
  }
  assert.deepEqual(screen.routes, []);
  screen.unmount();
});

test('Today distinguishes rest days from loading and failed reads and keeps pull-to-refresh', async () => {
  for (const [state, expected, rest] of [
    [{}, /Take it easy/, true],
    [{ data: undefined, loading: true }, /Your session/, false],
    [{ data: undefined, error: 'offline' }, /offline/, false],
    [{ error: 'offline' }, /last loaded workouts/, false],
  ] as const) {
    const screen = fixture([], state, '2026-01-31', 'today');
    assert.match(screen.text(), expected);
    assert.equal(screen.text().includes('No workout today.'), rest);
    await screen.render().props.onRefresh();
    assert.equal(screen.refreshes, 2, 'pull-to-refresh checks both workouts and initial plan status');
    assert.equal(screen.render().props.refreshing, 'loading' in state && state.loading);
    assert.doesNotMatch(screen.text(), /Loading today's workouts/);
    assert.equal(nodes(screen.render()).some(node => node.type === 'primary'), false);
    screen.unmount();
  }
});

test('Today shows two upcoming sessions on rest days and adds sports on the current local date', () => {
  const entries = calendar.calendarSnapshot({ revision: 2, workouts: [
    workout('Strength', '2026-02-02'), workout('Recovery', '2026-02-03'),
    workout('Past', '2026-01-30'), workout('Skipped', '2026-02-01', { status: 'skipped' }),
  ], sports_workouts: [sports('boxing', '2026-02-01')] }).entries;
  const screen = fixture(entries, {}, '2026-01-31', 'today');
  assert.match(screen.text(), /No workout today.*Up next.*Boxing.*Strength/);
  assert.doesNotMatch(screen.text(), /Recovery|Past|Skipped/);
  screen.click('View Boxing on Sun, Feb 1');
  assert.equal(screen.details()?.type, 'sport-details');
  screen.midnight('2026-02-01');
  assert.equal(screen.details(), undefined, 'a future session becoming today must not leave the previous sheet open');
  screen.render().props.headerAction.props.onPress();
  assert.deepEqual(plain(screen.routes), [{ pathname: '/sports-workout', params: { date: '2026-02-01' } }]);
  screen.unmount();
});

test('Today limits the exercise preview and opens all targets in the workout sheet', () => {
  const exercises = Array.from({ length: 6 }, (_, index) => ({
    id: String(index), name: `Exercise ${index + 1}`, reps_per_side: true, sets: [{ planned_reps: 6 }, { planned_reps: 6 }],
  }));
  const entries = calendar.calendarSnapshot({ ...empty(), workouts: [workout('Strength', '2026-01-31', { exercises })] }).entries;
  const screen = fixture(entries, {}, '2026-01-31', 'today');
  assert.match(screen.text(), /Exercise 4.*2 × 6 \/ side/);
  assert.doesNotMatch(screen.text(), /Exercise 5/);
  screen.click('View Strength workout');
  assert.equal(screen.details()?.props.session.exercises.length, 6);
  screen.unmount();
});

test('Today updates at midnight/resume and open details track saved changes, deletions and account switches', () => {
  const entries = calendar.calendarSnapshot({ ...empty(), workouts: [workout('Today', '2026-01-31'), workout('Next day', '2026-02-01')] }).entries;
  const screen = fixture(entries, {}, '2026-01-31', 'today');
  screen.click('View Today workout');
  screen.setEntries([{ ...entries[0], title: 'Updated' }, entries[1]]);
  assert.equal(screen.details()?.props.session.title, 'Updated');
  screen.midnight('2026-02-01');
  assert.match(screen.text(), /Next day/); assert.equal(screen.details(), undefined);
  assert.deepEqual(screen.ranges.at(-1), ['2026-02-01', '2026-02-07']);
  screen.click('View Next day workout'); screen.setOwner('other'); assert.equal(screen.details(), undefined);
  screen.setOwner('owner'); screen.setEntries([]); assert.equal(screen.details(), undefined);
  screen.resume('2026-02-03'); screen.render();
  assert.deepEqual(screen.ranges.at(-1), ['2026-02-03', '2026-02-09']);
  assert.equal(screen.timerCount, 1); assert.equal(screen.listenerCount, 1);
  screen.unmount(); assert.equal(screen.timerCount, 0); assert.equal(screen.listenerCount, 0);
});

test('month screen renders the computed number of date cells without empty rows', () => {
  for (const [date, count] of [['2026-02-15', 28], ['2026-09-19', 35], ['2026-05-15', 42]] as const) {
    const screen = fixture([], {}, date);
    screen.click('Month view');
    assert.equal(screen.days().length, count, date);
  }
});

test('week/month switching preserves selection, month navigation and Today work with no workouts', () => {
  const screen = fixture();
  assert.equal(screen.render().props.onRefresh, screen.refresh);
  assert.equal(screen.find('Week view')!.props['aria-selected'], true);
  screen.click('Month view');
  assert.match(screen.text(), /January 2026/);
  assert.match(screen.text(), /No workouts planned for this day/);
  screen.click('Next month');
  assert.match(screen.text(), /February 2026/);
  assert.equal(screen.find('Saturday, February 28, 2026. No workouts planned')!.props.accessibilityState.selected, true);
  screen.click('Week view');
  assert.equal(screen.find('Saturday, February 28, 2026. No workouts planned')!.props.accessibilityState.selected, true);
  screen.click('Next week');
  assert.equal(screen.find('Saturday, March 7, 2026. No workouts planned')!.props.accessibilityState.selected, true);
  screen.click('Month view');
  assert.match(screen.text(), /March 2026/);
  screen.click('Go to today');
  assert.match(screen.text(), /January 2026/);
  screen.click('Previous month');
  assert.match(screen.text(), /December 2025/);
});

test('both workout kinds open cached details from week/month cards and the overview', () => {
  const sport = { id: 'shared-id', kind: 'sport', date: '2026-01-31', title: 'Boxing', status: 'planned', notes: 'All notes' };
  const sessions = [sport, { ...sport, kind: 'workout', title: 'Strength', exercises: [] }];
  const screen = fixture(sessions);
  assert.equal(screen.details(), undefined);
  for (const view of ['Week view', 'Month view']) {
    screen.click(view);
    for (const session of sessions) {
      screen.click(`View ${session.title} workout`);
      assert.equal(screen.details()!.props.session, session);
      assert.equal(screen.details()!.type, session.kind === 'sport' ? 'sport-details' : 'workout-details');
      if (session.kind === 'sport') assert.equal(screen.details()!.props.userId, 'owner');
      screen.details()!.props.onClose();
      assert.equal(screen.details(), undefined);
    }
  }
  screen.click('Week view');
  for (const session of sessions) {
    screen.click(`Sat: ${session.title}`);
    assert.equal(screen.details()!.props.session, session);
    screen.details()!.props.onClose();
  }
  assert.equal(screen.routes.length, 0);
});

test('open details use current cached data and disappear on account, range, or entry changes', () => {
  const session = { id: 'lift', kind: 'workout', date: '2026-01-31', title: 'Strength', status: 'planned', notes: null, exercises: [] };
  const screen = fixture([session]);
  screen.click('View Strength workout');
  const updated = { ...session, notes: 'Updated plan' };
  screen.setEntries([updated]);
  assert.equal(screen.details()!.props.session, updated);
  screen.setOwner('another-owner');
  assert.equal(screen.details(), undefined);
  screen.setOwner(null);
  assert.equal(screen.details(), undefined);
  screen.setOwner('owner'); screen.click('View Strength workout'); screen.click('Next week');
  assert.equal(screen.details(), undefined);
  screen.click('Previous week'); screen.click('View Strength workout'); screen.setEntries([]);
  assert.equal(screen.details(), undefined);
});

test('sports start times display midnight/noon and saved minutes without timezone conversion', () => {
  assert.equal(calendar.calendarTime('00:00:00'), '12:00 AM');
  assert.equal(calendar.calendarTime('12:00:00'), '12:00 PM');
  assert.equal(calendar.calendarTime('23:45:00'), '11:45 PM');
  assert.equal(calendar.calendarTime(null), null);
});

test('holding a date opens that day’s actions in week and month views, with an accessible alternative', () => {
  const screen = fixture();
  const day = screen.find('Friday, January 30, 2026. No workouts planned')!;
  assert.equal(day.props.delayLongPress, 450);
  day.props.onLongPress();
  assert.equal(screen.menu()!.props.date, '2026-01-30');
  screen.menu()!.props.onClose();
  assert.equal(screen.menu(), undefined);
  screen.click('Month view');
  screen.find('Wednesday, December 31, 2025. Workouts not loaded')!.props.onAccessibilityAction({ nativeEvent: { actionName: 'longpress' } });
  assert.equal(screen.menu()!.props.date, '2025-12-31');
  screen.menu()!.props.onClose();
  screen.click('Options for selected day');
  assert.equal(screen.menu()!.props.date, '2025-12-31');
  assert.equal(screen.routes.length, 0);
});

test('multiple same-day sessions appear in the agenda and adjacent-month selection follows the date', () => {
  const sessions = ['Strength session', 'Evening run'].map((title, index) => ({
    id: `session-${index}`, title, date: '2026-01-31', kind: index ? 'sport' : 'workout',
    minutes: index ? 30 : null, startTime: index ? '18:30:00' : null, intensity: index ? 'easy' : null,
    status: 'planned', notes: null, exercises: [],
  }));
  const screen = fixture(sessions);
  screen.click('Month view');
  const day = screen.find('Saturday, January 31, 2026, today. Strength session, planned; Evening run, planned')!;
  assert.equal(day.props.accessibilityState.selected, true);
  assert.match(screen.text(), /Strength session/);
  assert.match(screen.text(), /Evening run/);
  assert.match(screen.text(), /6:30 PM · 30 min · Easy/);
  screen.click('Wednesday, December 31, 2025. Workouts not loaded');
  assert.match(screen.text(), /December 2025/);
  assert.equal(screen.find('Wednesday, December 31, 2025. No workouts planned')!.props.accessibilityState.selected, true);
  assert.match(screen.text(), /No workouts planned for this day/);
  assert.equal(screen.routes.length, 0); // Selecting a date never starts a workout or a plan.
  screen.click('Go to today');
  screen.click('Week view');
  screen.click('Sat: Evening run');
  assert.deepEqual(screen.routes, []); // Saved rows must never open the mock session tracker.
});

test('screen requests only its week/month and distinguishes loading, errors, and actual empty results', () => {
  const screen = fixture();
  assert.equal(screen.render().props.preview, false);
  assert.deepEqual(screen.ranges.at(-1), ['2026-01-25', '2026-01-31']);
  screen.click('Month view'); screen.render();
  assert.deepEqual(screen.ranges.at(-1), ['2026-01-01', '2026-01-31']);
  const loading = fixture([], { data: undefined, loading: true });
  assert.doesNotMatch(loading.text(), /Loading calendar/);
  assert.doesNotMatch(loading.text(), /No workouts planned/);
  assert.equal(loading.render().props.refreshing, true);
  const refreshing = fixture([{ id: 's', kind: 'sport', date: '2026-01-31', title: 'Boxing', status: 'planned' }], { loading: true });
  assert.equal(refreshing.render().props.refreshing, true);
  assert.match(refreshing.text(), /Boxing/);
  assert.doesNotMatch(refreshing.text(), /Updating calendar/);
  assert.equal(fixture().render().props.refreshing, false);
  const failed = fixture([], { data: undefined, error: 'offline' });
  assert.match(failed.text(), /offline/);
  assert.match(failed.text(), /Retry calendar/);
  assert.doesNotMatch(failed.text(), /No workouts planned/);
  assert.match(fixture([], { error: 'offline' }).text(), /Showing the last loaded calendar/);
});

test('range helper requests local calendar months within the backend limit, including leap years and DST', () => {
  for (const [date, start, end] of [
    ['2028-02-29', '2028-02-01', '2028-02-29'], ['2100-02-15', '2100-02-01', '2100-02-28'],
    ['2026-03-15', '2026-03-01', '2026-03-31'], ['2026-12-31', '2026-12-01', '2026-12-31'],
  ]) assert.deepEqual(plain(calendar.calendarRange(date, 'month')), [start, end]);
  assert.deepEqual(plain(calendar.calendarRange('2027-01-01', 'week')), ['2026-12-27', '2027-01-02']);
});

test('calendar GET uses inclusive range parameters, preserves empty responses, and retries only one 409', async () => {
  const paths: string[] = [];
  const api = createBackend(async (path, config) => {
    assert.equal(config?.signal?.aborted, false);
    paths.push(path);
    return new Response(JSON.stringify(paths.length === 1 ? { detail: 'changed' } : empty()), { status: paths.length === 1 ? 409 : 200 });
  });
  assert.deepEqual(await api.getCalendarRange('2026-12-27', '2027-01-02'), empty());
  assert.deepEqual(paths, Array(2).fill('/calendar?start_date=2026-12-27&end_date=2027-01-02'));
  for (const status of [401, 409, 500]) {
    let calls = 0;
    const failing = createBackend(async () => { calls++; return new Response('{"detail":"failed"}', { status }); });
    await assert.rejects(failing.getCalendarRange('2026-01-01', '2026-01-31'), /failed/);
    assert.equal(calls, status === 409 ? 2 : 1);
  }
});

test('calendar combines both types and retains prescriptions without set results or metadata', () => {
  const exercise = { id: 'exercise', name: 'Squat', sets: [{ planned_reps: 5, actual_reps: 4, result_notes: 'Private result', id: 'set' }] };
  const result = calendar.calendarSnapshot({ revision: 3,
    workouts: [workout('lift', '2026-01-02', { exercises: [exercise] }),
      workout('old', '2026-01-02', { superseded_at: '2026-01-01T00:00:00Z' })],
    sports_workouts: [sports('late', '2026-01-02', { start_time: '18:30:00' }), sports('early', '2026-01-01'),
      sports('cancelled', '2026-01-01', { status: 'cancelled' })],
  });
  assert.equal(result.revision, 3);
  assert.deepEqual(plain(result.entries.map(row => row.id)), ['early', 'lift', 'late']);
  assert.deepEqual(plain(result.entries[1].exercises), [
    { id: 'exercise', name: 'Squat', notes: null, prescriptions: ['Set 1 · 5 reps'], targetSummary: '1 × 5' },
  ]);
  assert.doesNotMatch(JSON.stringify(result), /actual_reps|Private result|result_notes/);
  assert.equal('minutes' in result.entries[1], false);
  assert.equal(result.entries[0].startTime, null);
});

test('calendar prescriptions preserve units, per-side reps, variable sets and exact time targets', () => {
  const standard = { planned_reps: 8, planned_weight: 20, planned_rpe: 6.5, planned_rest_seconds: 90, planned_notes: 'Controlled lowering' };
  const result = calendar.calendarSnapshot({ ...empty(), workouts: [workout('lift', '2026-01-31', { exercises: [
    { id: 'split', name: 'Split squat', reps_per_side: true, weight_unit: 'lb', notes: 'Hold one dumbbell', sets: [standard, standard,
      { planned_reps: 6, planned_weight: 25, planned_rest_seconds: 0 }, standard] },
    { id: 'carry', name: 'Farmer carry', weight_unit: 'kg', distance_unit: 'm', sets: [{ planned_distance: 30, planned_weight: 24 }] },
    { id: 'run', name: 'Easy run', distance_unit: 'km', sets: [{ planned_distance: 2, planned_duration_seconds: 605 }] },
    { id: 'plank', name: 'Plank', sets: [{ planned_duration_seconds: 45 }, { planned_duration_seconds: 60 }] },
    { id: 'unassigned', name: 'Mobility', sets: [] },
  ] })] }).entries[0].exercises!;
  assert.deepEqual(plain(result[0].prescriptions), [
    'Sets 1–2 · 8 reps / side · 20 lb · RPE 6.5 · 1 min 30s rest · Controlled lowering',
    'Set 3 · 6 reps / side · 25 lb · 0s rest',
    'Set 4 · 8 reps / side · 20 lb · RPE 6.5 · 1 min 30s rest · Controlled lowering',
  ]);
  assert.equal(result[0].notes, 'Hold one dumbbell');
  assert.deepEqual(plain(result[1].prescriptions), ['Set 1 · 24 kg · 30 m']);
  assert.deepEqual(plain(result[2].prescriptions), ['Set 1 · 2 km · 10 min 5s']);
  assert.deepEqual(plain(result[3].prescriptions), ['Set 1 · 45s', 'Set 2 · 1 min']);
  assert.deepEqual(plain(result[4].prescriptions), []);
  assert.deepEqual(Array.from(result, item => item.targetSummary), ['4 sets', '1 set', '1 × 10 min 5s', '2 sets', undefined]);
});

test('workout cards stay compact while details retain every cached exercise and prescription', () => {
  const response = { ...empty(), workouts: [workout('lift', '2026-01-31', { notes: 'Warm up first', exercises: [
    { id: 'squat', name: 'Goblet squat', sets: [{ planned_reps: 8 }, { planned_reps: 8 }] },
    { id: 'row', name: 'Dumbbell row', notes: 'Keep torso still', sets: [{ planned_reps: 10 }] },
    { id: 'plank', name: 'Side plank', sets: [{ planned_duration_seconds: 30 }] },
    { id: 'mobility', name: 'Mobility', sets: [] },
  ] })] };
  const session = calendar.calendarSnapshot(response).entries[0];
  const screen = fixture([session]);
  for (const view of ['Week view', 'Month view']) {
    screen.click(view);
    assert.match(screen.text(), /4 exercises/);
    assert.doesNotMatch(screen.text(), /Goblet squat|Keep torso still|Sets 1–2/);
    screen.click('View lift workout');
    assert.equal(screen.details()!.props.session, session);
    screen.details()!.props.onClose();
  }
  assert.deepEqual(screen.routes, []);

  const { WorkoutDetails } = load('components/workout-details.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react-native': {},
    'react-native': { View: 'view', ScrollView: 'scroll', StyleSheet: { create: value => value } },
    './action-sheet': { ActionSheet: 'sheet' }, './ui': { AppText: 'text' },
    '@/lib/calendar': calendar, '@/state/app-context': { useApp: () => ({ colors: load('design/tokens.ts').palettes.dark }) },
  });
  let closes = 0;
  const details = WorkoutDetails({ session, onClose: () => closes++ });
  const text = JSON.stringify(details);
  for (const value of ['lift', 'Saturday, January 31, 2026', 'Planned', 'Goblet squat', 'Dumbbell row', 'Side plank', 'Mobility',
    'Warm up first', 'Keep torso still', 'Sets 1–2 · 8 reps', 'Set 1 · 10 reps', 'Set 1 · 30s', 'No set targets provided.']) {
    assert.ok(text.includes(value), `missing ${value} in details`);
  }
  details.props.onClose(); assert.equal(closes, 1);
  const emptyDetails = JSON.stringify(WorkoutDetails({ session: { ...session, notes: null, exercises: [] }, onClose() {} }));
  assert.match(emptyDetails, /No exercises provided/); assert.doesNotMatch(emptyDetails, /undefined|NaN/);
});

test('calendar caches empty ranges until TTL, and containing months satisfy weeks without new calls', async () => {
  let clock = 0; let calls = 0;
  const cache = createCalendarCache({ now: () => clock });
  const api = { getCalendarRange: async () => { calls++; return empty(); } };
  await cache.load(api, '2026-01-01', '2026-01-31');
  await cache.load(api, '2026-01-04', '2026-01-10');
  clock = 59_999;
  await cache.load(api, '2026-01-01', '2026-01-31');
  assert.equal(calls, 1);
  assert.equal(cache.peek('2026-01-04', '2026-01-10')?.data.entries.length, 0);
  clock = 60_000;
  assert.equal(cache.peek('2026-01-01', '2026-01-31')?.fresh, false);
  await cache.load(api, '2026-01-04', '2026-01-10');
  assert.equal(calls, 2);
});

test('overlapping concurrent calendar reads share a covering request and filter rows to their own dates', async () => {
  let calls = 0; const request = deferred<CalendarResponse>(); const cache = createCalendarCache();
  const api = { getCalendarRange: () => { calls++; return request.promise; } };
  const month = cache.load(api, '2026-01-01', '2026-01-31');
  const week = cache.load(api, '2026-01-04', '2026-01-10');
  request.resolve({ ...empty(), workouts: [workout('first', '2026-01-01'), workout('second', '2026-01-05')] });
  assert.equal((await month)!.entries.length, 2);
  assert.deepEqual(plain((await week)!.entries.map(row => row.id)), ['second']);
  assert.equal(calls, 1);
});

test('overlapping reads keep unchanged ranges fresh but invalidate changed workouts and sports at the same revision', async () => {
  for (const kind of ['workouts', 'sports_workouts'] as const) {
    let clock = 0; const cache = createCalendarCache({ now: () => clock });
    const original = { ...empty(), workouts: [workout('lift', '2026-01-20')], sports_workouts: [sports('boxing', '2026-01-21')] };
    await cache.load({ getCalendarRange: async () => original }, '2026-01-01', '2026-01-31');
    clock = 30_000;
    await cache.load({ getCalendarRange: async () => original }, '2026-01-18', '2026-02-07');
    assert.equal(cache.peek('2026-01-01', '2026-01-31')?.fresh, true);
    clock = 60_000;
    assert.equal(cache.peek('2026-01-01', '2026-01-31')?.fresh, false, 'overlap does not extend the original TTL');
    assert.equal(cache.peek('2026-01-18', '2026-02-07')?.fresh, true);
    await cache.load({ getCalendarRange: async () => ({ ...original, [kind]: [] }) }, '2026-01-01', '2026-01-31');
    assert.equal(cache.peek('2026-01-18', '2026-02-07')?.fresh, false, 'deleting an entry invalidates overlapping coverage');
  }
});

test('sports invalidation fences old reads, invalidates overlapping months and weeks, and preserves unrelated ranges', async () => {
  const cache = createCalendarCache();
  const api = { getCalendarRange: async () => empty() };
  await cache.load(api, '2026-01-01', '2026-01-31');
  await cache.load(api, '2026-02-01', '2026-02-28');
  const old = deferred<CalendarResponse>();
  const stale = cache.load({ getCalendarRange: () => old.promise }, '2026-01-04', '2026-01-10', true);
  const events: ({ start: string; end: string } | undefined)[] = []; const unsubscribe = cache.subscribe(range => events.push(plain(range)));
  cache.invalidate('2026-01-05', '2026-01-05');
  assert.equal(cache.peek('2026-01-01', '2026-01-31')?.fresh, false);
  assert.equal(cache.peek('2026-02-01', '2026-02-28')?.fresh, true);
  const latest = cache.load({ getCalendarRange: async () => ({ ...empty(), sports_workouts: [sports('new', '2026-01-05')] }) }, '2026-01-04', '2026-01-10');
  await latest;
  old.resolve(empty()); assert.equal(await stale, undefined);
  assert.equal(cache.peek('2026-01-04', '2026-01-10')?.data.entries[0].id, 'new');
  assert.deepEqual(events, [{ start: '2026-01-05', end: '2026-01-05' }]);
  unsubscribe(); cache.invalidate(); assert.equal(events.length, 1);
});

test('calendar clear fences account reads, failed refresh retains stale data, and force refresh bypasses a fresh hit', async () => {
  const cache = createCalendarCache(); const request = deferred<CalendarResponse>(); let calls = 0;
  const api = { getCalendarRange: async () => { calls++; return { ...empty(), workouts: [workout('one', '2026-01-01')] }; } };
  await cache.load(api, '2026-01-01', '2026-01-31');
  await cache.load(api, '2026-01-01', '2026-01-31', true);
  assert.equal(calls, 2);
  await assert.rejects(cache.load({ getCalendarRange: async () => { throw new Error('offline'); } }, '2026-01-01', '2026-01-31', true), /offline/);
  assert.equal(cache.peek('2026-01-01', '2026-01-31')?.data.entries[0].id, 'one');
  assert.equal(cache.peek('2026-01-01', '2026-01-31')?.fresh, false);
  const pending = cache.load({ getCalendarRange: () => request.promise }, '2026-01-01', '2026-01-31');
  cache.clear(); request.resolve({ ...empty(), workouts: [workout('private', '2026-01-01')] });
  assert.equal(await pending, undefined);
  assert.equal(cache.peek('2026-01-01', '2026-01-31'), undefined);
});

test('calendar LRU and content budgets bound memory without truncating displayed results', async () => {
  const cache = createCalendarCache({ maxRanges: 2, maxBytes: 1500 });
  const api = { getCalendarRange: async () => empty() };
  await cache.load(api, '2026-01-01', '2026-01-31');
  await cache.load(api, '2026-02-01', '2026-02-28');
  cache.peek('2026-01-01', '2026-01-31');
  await cache.load(api, '2026-03-01', '2026-03-31');
  assert.equal(cache.peek('2026-02-01', '2026-02-28'), undefined);
  assert.ok(cache.peek('2026-01-01', '2026-01-31'));
  const huge = await cache.load({ getCalendarRange: async () => ({ ...empty(), workouts: [workout('large', '2026-04-01', { notes: 'x'.repeat(2000) })] }) }, '2026-04-01', '2026-04-30');
  assert.equal(huge?.entries[0].notes?.length, 2000);
  assert.equal(cache.peek('2026-04-01', '2026-04-30'), undefined);
});

// Run the actual focus hook with deterministic React/native lifecycle boundaries.
function rangeFixture(api: Pick<ReturnType<typeof createBackend>, 'getCalendarRange'>, cache = createCalendarCache()) {
  const slots: TestValue[] = []; let cursor = 0; let dirty = true; let effects: (() => void)[] = []; let value!: ReturnType<typeof import('../../mobile/src/state/use-calendar-range').useCalendarRange>;
  let dates: [string, string] = ['2026-01-01', '2026-01-31']; let owner: string | null = 'a'; let focused = true;
  const events = new Set<(status: string) => void>();
  const changed = (a: unknown[] | undefined, b: unknown[]) => !a || a.some((v, i) => v !== b[i]);
  const hooks = {
    useRef: initial => { const i = cursor++; return slots[i] ??= { current: initial }; },
    useState: initial => {
      const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], (update: TestValue) => { slots[i] = typeof update === 'function' ? update(slots[i]) : update; dirty = true; }];
    },
    useCallback: (fn, deps) => {
      const i = cursor++; if (changed(slots[i]?.deps, deps)) slots[i] = { fn, deps }; return slots[i].fn;
    },
  } satisfies Stubs;
  const { useCalendarRange } = load('state/use-calendar-range.ts', {
    react: hooks,
    'expo-router': { useFocusEffect: fn => {
      const i = cursor++; const prev = slots[i];
      if (prev?.fn !== fn || prev?.focused !== focused) {
        slots[i] = { fn, focused };
        effects.push(() => { prev?.cleanup?.(); if (slots[i].focused) slots[i].cleanup = fn(); });
      }
    } },
    'react-native': { AppState: { addEventListener: (_, fn) => { events.add(fn); return { remove: () => events.delete(fn) }; } } },
    '@/lib/errors': { errorMessage: error => error.message },
    '@/services/api': { backendFor: userId => { assert.equal(userId, owner); return api; } },
    '@/state/app-context': { useApp: () => ({ authSession: owner ? { user: { id: owner } } : null, calendarCache: cache }) },
  });
  // eslint-disable-next-line react-hooks/rules-of-hooks -- this harness drives the hook with mocked React lifecycle methods.
  function render() { cursor = 0; dirty = false; value = useCalendarRange(...dates); return value; }
  async function flush() {
    for (let i = 0; i < 8; i++) {
      if (dirty) render();
      const work = effects; effects = []; work.forEach(fn => fn());
      await new Promise(resolve => setImmediate(resolve));
    }
  }
  return { flush, cache, render, get value() { return value; },
    range: (...next: [string, string]) => { dates = next; dirty = true; },
    focus: (status: boolean) => { focused = status; dirty = true; },
    owner: (next: string | null) => { cache.clear(); owner = next; dirty = true; },
    active: () => events.forEach(fn => fn('active')),
  };
}

test('focused calendar reuses TTL on tab return, refreshes on app resume/expiration and active invalidation', async () => {
  let clock = 0; let calls = 0;
  const f = rangeFixture({ getCalendarRange: async () => { calls++; return empty(); } }, createCalendarCache({ now: () => clock }));
  await f.flush(); assert.equal(calls, 1); assert.equal(f.value.loading, false);
  f.focus(false); await f.flush(); f.focus(true); await f.flush(); assert.equal(calls, 1);
  f.active(); await f.flush(); assert.equal(calls, 1);
  clock = 60_000; f.active(); await f.flush(); assert.equal(calls, 2);
  f.cache.invalidate('2026-01-20', '2026-01-20'); await f.flush(); assert.equal(calls, 3);
  f.cache.invalidate('2026-02-01', '2026-02-01'); await f.flush(); assert.equal(calls, 3);
  await f.value.refresh(); await f.flush(); assert.equal(calls, 4);
  f.focus(false); await f.flush(); clock += 60_000; f.active(); await f.flush(); assert.equal(calls, 4);
});

test('range switches never show the previous dates and late results cannot replace the visible range', async () => {
  const january = deferred<CalendarResponse>(); const february = deferred<CalendarResponse>();
  const f = rangeFixture({ getCalendarRange: start => start === '2026-01-01' ? january.promise : february.promise });
  await f.flush(); assert.equal(f.value.loading, true);
  f.range('2026-02-01', '2026-02-28');
  assert.equal(f.render().data, undefined); await f.flush();
  february.resolve({ ...empty(), workouts: [workout('february', '2026-02-01')] }); await f.flush();
  january.resolve({ ...empty(), workouts: [workout('january', '2026-01-01')] }); await f.flush();
  assert.equal(f.value.data?.entries[0].id, 'february');
  assert.equal(f.value.loading, false);
  f.owner(null); assert.equal(f.render().data, undefined); await f.flush();
  assert.match(f.value.error ?? '', /Sign in/);
});

test('failed revalidation shows stale results with an error and a successful retry clears it', async () => {
  let fail = false;
  const f = rangeFixture({ getCalendarRange: async () => {
    if (fail) throw new Error('offline');
    return { ...empty(), workouts: [workout('saved', '2026-01-02')] };
  } });
  await f.flush(); fail = true;
  await f.value.refresh(); await f.flush();
  assert.equal(f.value.error, 'offline'); assert.equal(f.value.data?.entries[0].id, 'saved');
  assert.equal(f.value.loading, false);
  fail = false; await f.value.refresh(); await f.flush(); assert.equal(f.value.error, null);
});

test('late calendar failures cannot replace another account or the signed-out state', async () => {
  const old = deferred<CalendarResponse>(); let reads = 0;
  const f = rangeFixture({ getCalendarRange: () => ++reads === 1 ? old.promise
    : Promise.resolve({ ...empty(), workouts: [workout('new-owner', '2026-01-02')] }) });
  await f.flush(); f.owner('b'); await f.flush();
  old.reject(new Error('old account failure')); await f.flush();
  assert.equal(f.value.data?.entries[0].id, 'new-owner');
  assert.equal(f.value.error, null);
  assert.equal(f.value.loading, false);
  f.owner(null); await f.flush();
  await f.value.refresh(); await f.flush();
  assert.equal(reads, 2);
  assert.equal(f.value.data, undefined);
  assert.equal(f.value.loading, false);
  assert.match(f.value.error ?? '', /Sign in/);
});
