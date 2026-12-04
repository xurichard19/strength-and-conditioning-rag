import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule, type TestValue } from './helpers.ts';

const calendar = load<typeof import('../../mobile/src/lib/calendar')>('lib/calendar.ts');
const skip = load<typeof import('../../mobile/src/lib/skip-workout')>('lib/skip-workout.ts', { './calendar': calendar });

test('a skip may rebalance the next seven days, never past the planned horizon', () => {
  assert.deepEqual(plain(skip.rebalanceWindow('2026-01-31', '2026-02-20')), { from: '2026-02-01', through: '2026-02-07' });
  assert.deepEqual(plain(skip.rebalanceWindow('2026-01-31', '2026-02-03')), { from: '2026-02-01', through: '2026-02-03' });
  assert.equal(skip.rebalanceWindow('2026-01-31', '2026-01-31'), null, 'no later planned days');
  assert.equal(skip.rebalanceWindow('2026-01-31', null), null, 'no plan yet');
  assert.equal(skip.skipRequestKey('w1', 7), 'skip:w1:7');
  assert.match(skip.skipReason('Lower body', '2026-01-31'), /skipped the "Lower body" workout planned for 2026-01-31/);
});

function sheet({ status = 'planned', horizon = '2026-02-20' as string | null, failAdjust = 0 } = {}) {
  const slots: TestValue[] = []; let cursor = 0;
  const calls: TestValue[] = []; const announced: string[] = []; let closes = 0; let failures = failAdjust; const pushed: TestValue[] = [];
  const api = {
    getWorkoutRevision: async () => 4,
    saveWorkoutStatus: async (id: string, revision: number, next: string) => { calls.push(['status', id, revision, next]); return { revision: 5 }; },
    getPlanningSchedule: async () => (horizon ? { horizon_end: horizon } : null),
    requestPlanningAdjustment: async (request: TestModule) => {
      calls.push(['adjust', plain(request)]);
      if (failures-- > 0) throw new Error('offline');
      return { id: 'job' };
    },
  };
  const { WorkoutDetails } = load('components/workout-details.tsx', {
    react: {
      useState: (initial: TestValue) => {
        const index = cursor++; if (!(index in slots)) slots[index] = initial;
        return [slots[index], (value: TestValue) => { slots[index] = value; }];
      },
      useRef: (initial: TestValue) => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'expo-router': { router: { push: (route: TestValue) => pushed.push(route) } }, 'lucide-react-native': {},
    'react-native': { View: 'view', ScrollView: 'scroll', StyleSheet: { create: (value: TestValue) => value } },
    './action-sheet': { ActionSheet: 'sheet' }, './ui': { AppText: 'text', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
    '@/lib/a11y': { announce: (message: string) => announced.push(message), useAnnouncement() {} },
    '@/lib/errors': { errorMessage: (_: unknown, fallback: string) => fallback },
    '@/services/api': { backendFor: () => api }, '@/lib/calendar': calendar,
    '@/lib/dates': { todayIso: () => '2026-01-31' }, '@/lib/skip-workout': skip,
    '@/state/app-context': { useApp: () => ({ colors: load('design/tokens.ts').palettes.dark, invalidateCalendar: () => calls.push('invalidate') }) },
  });
  const session = { id: 'w1', kind: 'workout', title: 'Lower body', date: '2026-01-31', status, notes: null, exercises: [] };
  const render = () => { cursor = 0; return WorkoutDetails({ session, userId: 'owner', onClose: () => closes++ }); };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const buttons = () => nodes(render()).filter(node => node.type === 'primary' || node.type === 'secondary');
  const press = async (label: string) => {
    const button = buttons().find(node => node.props.children === label);
    assert.ok(button, `missing ${label}; have ${buttons().map(node => node.props.children).join(', ')}`);
    button.props.onPress(); await settle();
  };
  return { render, press, buttons, calls, announced, pushed, closes: () => closes, title: () => render().props.title,
    labels: () => buttons().map(node => node.props.children) };
}

test('skipping asks first, then marks the workout skipped and asks Arcel to rebalance the next seven days', async () => {
  const s = sheet();
  assert.deepEqual(s.labels(), ['Start workout', 'Mark as done', 'Skip this workout']);
  await s.press('Skip this workout');
  assert.equal(s.title(), 'Skip this workout?');
  assert.deepEqual(s.calls, [], 'nothing is saved before choosing');
  await s.press('Cancel');
  assert.equal(s.title(), 'Lower body');
  await s.press('Skip this workout');
  await s.press('Skip and rebalance my week');
  assert.deepEqual(s.calls, [['status', 'w1', 4, 'skipped'], ['adjust', {
    deduplication_key: 'skip:w1:5', reason: skip.skipReason('Lower body', '2026-01-31'),
    effective_from: '2026-02-01', effective_through: '2026-02-07' }], 'invalidate']);
  assert.deepEqual(s.announced, ['Workout skipped. Arcel is rebalancing your week.']);
  assert.equal(s.closes(), 1);
});

test('"Just skip it" leaves the rest of the plan alone; a plan with no later days says so', async () => {
  const just = sheet();
  await just.press('Skip this workout'); await just.press('Just skip it');
  assert.deepEqual(just.calls, [['status', 'w1', 4, 'skipped'], 'invalidate']);
  assert.deepEqual(just.announced, ['Workout skipped.']);
  const last = sheet({ horizon: '2026-01-31' });
  await last.press('Skip this workout'); await last.press('Skip and rebalance my week');
  assert.ok(!last.calls.some((call: TestValue) => call[0] === 'adjust'));
  assert.deepEqual(last.announced, ['Workout skipped. There are no later planned days to rebalance yet.']);
});

test('if the rebalance request fails, the skip stands and a retry reuses the same request', async () => {
  const s = sheet({ failAdjust: 1 });
  await s.press('Skip this workout'); await s.press('Skip and rebalance my week');
  assert.equal(s.closes(), 0);
  assert.equal(s.title(), 'Workout skipped');
  assert.match(JSON.stringify(s.render()), /Arcel couldn’t start rebalancing your week\./);
  await s.press('Try rebalancing again');
  const adjustments = s.calls.filter((call: TestValue) => call[0] === 'adjust');
  assert.equal(adjustments.length, 2);
  assert.deepEqual(adjustments[0], adjustments[1], 'same key, reason and window');
  assert.equal(s.calls.filter((call: TestValue) => call[0] === 'status').length, 1, 'the skip is not saved twice');
  assert.equal(s.closes(), 1);
});

test('a skipped workout offers Undo skip, which puts it back as planned', async () => {
  const s = sheet({ status: 'skipped' });
  assert.deepEqual(s.labels(), ['Undo skip']);
  await s.press('Undo skip');
  assert.deepEqual(s.calls, [['status', 'w1', 4, 'planned'], 'invalidate']);
  assert.deepEqual(s.announced, ['Skip undone. The workout is back on your plan.']);
});

test('Start workout closes the sheet and opens the set logger; a done workout offers to edit its logged sets', async () => {
  const s = sheet();
  await s.press('Start workout');
  assert.deepEqual(plain(s.pushed), [{ pathname: '/log/[id]', params: { id: 'w1' } }]);
  assert.equal(s.closes(), 1);
  assert.deepEqual(s.calls, [], 'starting saves nothing until sets are logged');
  const started = sheet({ status: 'in_progress' });
  assert.deepEqual(started.labels(), ['Continue workout', 'Mark as done', 'Skip this workout']);
  const done = sheet({ status: 'completed' });
  assert.deepEqual(done.labels(), ['Edit logged sets', 'Mark as not done']);
  await done.press('Edit logged sets');
  assert.deepEqual(plain(done.pushed), [{ pathname: '/log/[id]', params: { id: 'w1' } }]);
});
