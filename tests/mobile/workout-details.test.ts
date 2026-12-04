import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule, type TestValue } from './helpers.ts';

const calendar = load('lib/calendar.ts');
const { createBackend } = load<typeof import('../../mobile/src/services/backend')>('services/backend.ts');

test('marking a workout reads its current revision, then saves only the status', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const api = createBackend(async (path, config) => {
    calls.push({ path, config });
    return new Response(JSON.stringify(path.endsWith('/results') ? { revision: 8 } : { workout: {}, revision: null }));
  });
  assert.equal(await api.getWorkoutRevision('a/b'), 0, 'a missing revision is the first one');
  await api.saveWorkoutStatus('a/b', 7, 'completed');
  assert.deepEqual(calls.map(call => [call.path, call.config?.method]), [['/workouts/a%2Fb', undefined], ['/workouts/a%2Fb/results', 'PUT']]);
  assert.deepEqual(JSON.parse(String(calls[1].config?.body)), { expected_revision: 7, status: 'completed', sets: [] });
});

function sheet(status: string, save: (status: string) => Promise<unknown>) {
  const slots: TestValue[] = []; let cursor = 0; let closes = 0;
  const spoken: string[] = []; const saves: [string, number, string][] = []; const invalidations: string[][] = [];
  let revisions = 0; const pushed: TestValue[] = [];
  const { WorkoutDetails } = load('components/workout-details.tsx', {
    react: { useState: initial => {
      const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: TestValue) => { slots[index] = value; }];
    }, useRef: (current: TestValue) => { const index = cursor++; if (!(index in slots)) slots[index] = { current }; return slots[index]; } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'expo-router': { router: { push: (route: TestValue) => pushed.push(route) } },
    '@/lib/dates': { todayIso: () => '2026-09-20' },
    '@/lib/skip-workout': load('lib/skip-workout.ts', { './calendar': calendar }),
    'lucide-react-native': {},
    'react-native': { ScrollView: 'scroll', View: 'view', StyleSheet: { create: (styles: TestModule) => styles, hairlineWidth: 1 } },
    '@/lib/a11y': { announce: (message: string) => { spoken.push(message); }, useAnnouncement: () => {} },
    '@/lib/calendar': calendar,
    '@/lib/errors': { errorMessage: (error: Error, fallback: string) => error.message || fallback },
    '@/services/api': { backendFor: () => ({
      getWorkoutRevision: async () => ++revisions,
      saveWorkoutStatus: async (id: string, revision: number, next: string) => { saves.push([id, revision, next]); return save(next); },
    }) },
    '@/state/app-context': { useApp: () => ({ colors: {}, invalidateCalendar: (...args: string[]) => invalidations.push(args) }) },
    './action-sheet': { ActionSheet: 'sheet' },
    './ui': { AppText: 'text', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
  });
  const session = { id: 'lift', kind: 'workout', date: '2026-09-20', title: 'Lower body', status, notes: null, exercises: [] };
  const tree = () => { cursor = 0; return nodes(WorkoutDetails({ session, userId: 'owner', onClose: () => { closes++; } })); };
  return {
    tree, saves, spoken, invalidations, get closes() { return closes; },
    press: async (label: string) => {
      const button = tree().find(node => ['primary', 'secondary'].includes(node.type) && node.props.children === label);
      assert.ok(button, `missing ${label}`);
      button.props.onPress(); await new Promise(resolve => setImmediate(resolve));
    },
  };
}

test('"Mark as done" records the workout, confirms it and closes the sheet', async () => {
  const f = sheet('planned', async () => ({ revision: 2 }));
  await f.press('Mark as done');
  assert.deepEqual(plain(f.saves), [['lift', 1, 'completed']]);
  assert.deepEqual(f.spoken, ['Workout marked as done.']);
  assert.equal(f.closes, 1);
  assert.deepEqual(f.invalidations, [['owner', '2026-09-20', '2026-09-20']], 'Today and Calendar show it as completed');
});

test('a completed workout can be marked as not done again', async () => {
  const f = sheet('completed', async () => ({ revision: 2 }));
  assert.equal(f.tree().some(node => node.props.children === 'Mark as done'), false);
  await f.press('Mark as not done');
  assert.deepEqual(plain(f.saves), [['lift', 1, 'planned']]);
});

test('a failed save keeps the sheet open, explains, and retries with a fresh revision', async () => {
  let attempt = 0;
  const f = sheet('planned', async () => {
    if (++attempt === 1) throw new Error('That changed somewhere else. Refresh and try again.');
    return { revision: 3 };
  });
  await f.press('Mark as done');
  assert.equal(f.closes, 0);
  assert.ok(f.tree().some(node => node.props.children === 'That changed somewhere else. Refresh and try again.'));
  await f.press('Mark as done');
  assert.deepEqual(plain(f.saves).map(save => save[1]), [1, 2], 'each attempt reads the revision again');
  assert.equal(f.closes, 1);
});
