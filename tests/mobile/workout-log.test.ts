import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule, type TestValue } from './helpers.ts';

const log = load<typeof import('../../mobile/src/lib/workout-log')>('lib/workout-log.ts');
const calendar = load<typeof import('../../mobile/src/lib/calendar')>('lib/calendar.ts');

const workout = () => ({
  id: 'w1', scheduled_date: '2026-01-31', name: 'Lower body', notes: null, status: 'planned', superseded_at: null, exercises: [
    { id: 'squat', name: 'Back squat', weight_unit: 'kg', sets: [
      { id: 's1', planned_reps: 5, planned_weight: 80 }, { id: 's2', planned_reps: 5, planned_weight: 80 }] },
    { id: 'plank', name: 'Side plank', reps_per_side: false, sets: [{ id: 'p1', planned_duration_seconds: 30 }] },
    { id: 'row', name: 'Row', distance_unit: 'm', sets: [{ id: 'r1', planned_distance: 500, actual_distance: 480, result_status: 'completed' }] },
    { id: 'misc', name: 'Mobility', sets: [{ id: 'm1' }] },
  ],
});

test('sets are pre-filled from what was logged, else from the target, so an on-target set is one tap', () => {
  const result = plain(log.logFromWorkout(workout() as TestValue));
  assert.deepEqual(result[0].sets[0], { id: 's1', fields: ['weight', 'reps'], done: false, weight: 80, reps: 5, seconds: null, distance: null, rpe: null });
  assert.deepEqual(result[1].sets[0].fields, ['seconds']); assert.equal(result[1].sets[0].seconds, 30);
  assert.deepEqual(result[2].sets[0], { id: 'r1', fields: ['distance'], done: true, weight: null, reps: null, seconds: null, distance: 480, rpe: null });
  assert.deepEqual(result[3].sets[0].fields, ['reps'], 'a set with no target asks for reps');
  assert.equal(log.currentExercise(result), 'squat');
  assert.deepEqual(plain(log.setCounts(result)), { done: 1, total: 5 });
});

test('a draft kept on the phone wins over the server for sets that still exist', () => {
  const base = log.logFromWorkout(workout() as TestValue);
  const draft = { s1: { ...base[0].sets[0], done: true, reps: 4 }, gone: { ...base[0].sets[0], id: 'gone' } };
  const merged = plain(log.applyDraft(base, draft));
  assert.equal(merged[0].sets[0].done, true); assert.equal(merged[0].sets[0].reps, 4);
  assert.equal(merged[0].sets[1].done, false);
  assert.deepEqual(plain(log.applyDraft(base, null)), plain(base));
  assert.deepEqual(Object.keys(log.draftOf(base)), ['s1', 's2', 'p1', 'r1', 'm1']);
});

test('results send every set: ticked ones completed with their own fields, the rest pending or skipped on finish', () => {
  const base = log.logFromWorkout(workout() as TestValue);
  base[0].sets[0] = { ...base[0].sets[0], done: true, reps: 4, rpe: 9 };
  const saving = plain(log.resultsPayload(base, false));
  assert.deepEqual(saving[0], { id: 's1', result_status: 'completed', actual_weight: 80, actual_reps: 4,
    actual_duration_seconds: null, actual_distance: null, actual_rpe: 9 });
  assert.deepEqual(saving[1], { id: 's2', result_status: 'pending' });
  assert.equal(saving.length, 5);
  assert.deepEqual(plain(log.resultsPayload(base, true))[1], { id: 's2', result_status: 'skipped' });
});

test('typed numbers: blanks, junk and negatives clear the value; commas work as decimals', () => {
  assert.equal(log.parseNumber('62,5'), 62.5);
  assert.equal(log.parseNumber('8.6', true), 9);
  for (const text of ['', ' ', 'abc', '-3']) assert.equal(log.parseNumber(text), null, text);
});

test('completed workouts show a one-line logged summary per exercise in the calendar', () => {
  const done = (reps: number, weight: number, rpe?: number) => ({ id: `x${reps}${weight}`, actual_reps: reps, actual_weight: weight, actual_rpe: rpe ?? null, result_status: 'completed' });
  assert.equal(calendar.loggedSummary({ id: 'e', name: 'Squat', weight_unit: 'kg', sets: [done(5, 80), done(5, 80, 8)] } as TestValue), '2 × 5 @ 80 kg · RPE 8');
  assert.equal(calendar.loggedSummary({ id: 'e', name: 'Squat', sets: [done(5, 80), done(4, 82.5)] } as TestValue), '5 @ 80 kg, 4 @ 82.5 kg');
  assert.equal(calendar.loggedSummary({ id: 'e', name: 'Hold', sets: [{ id: 'h', actual_duration_seconds: 40, result_status: 'completed' }] } as TestValue), '1 × 40s');
  assert.equal(calendar.loggedSummary({ id: 'e', name: 'Squat', sets: [{ id: 's', planned_reps: 5 }] } as TestValue), null);
});

function logger({ draft = null as string | null, failSave = 0 } = {}) {
  const slots: TestValue[] = []; let cursor = 0; const effects: (() => TestValue)[] = [];
  const storage = new Map<string, string>(draft ? [['arcel.log.owner.w1', draft]] : []);
  const saves: TestValue[] = []; const spoken: string[] = []; let backs = 0; let failures = failSave;
  const { default: Screen } = load('screens/log-workout-screen.tsx', {
    react: {
      useState: (initial: TestValue) => {
        const index = cursor++; if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial;
        return [slots[index], (value: TestValue) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
      },
      useRef: (initial: TestValue) => { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index]; },
      useEffect: (effect: () => TestValue, deps?: unknown[]) => {
        const index = cursor++; const previous = slots[index];
        if (!previous || !deps || deps.some((value, i) => previous.deps?.[i] !== value)) { slots[index] = { deps }; effects.push(effect); }
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@react-native-async-storage/async-storage': { default: {
      getItem: async (key: string) => storage.get(key) ?? null,
      setItem: async (key: string, value: string) => { storage.set(key, value); },
      removeItem: async (key: string) => { storage.delete(key); },
    }, __esModule: true },
    'expo-haptics': { selectionAsync: async () => {}, notificationAsync: async () => {}, NotificationFeedbackType: { Success: 'success' } },
    'expo-router': { router: { back: () => backs++ }, useLocalSearchParams: () => ({ id: 'w1' }) },
    'lucide-react-native': {},
    'react-native': { View: 'view', Pressable: 'button', ScrollView: 'scroll', TextInput: 'input', KeyboardAvoidingView: 'kav',
      Platform: { OS: 'ios' }, StyleSheet: { create: (value: TestValue) => value, hairlineWidth: 1 },
      AppState: { addEventListener: () => ({ remove() {} }) }, BackHandler: { addEventListener: () => ({ remove() {} }) } },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    '@/components/ui': { AppText: 'text', Card: 'card', ChoiceChip: 'chip', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
    '@/design/tokens': { fonts: {} },
    '@/lib/a11y': { announce: (message: string) => spoken.push(message), useAnnouncement() {} },
    '@/lib/errors': { errorMessage: (_: unknown, fallback: string) => fallback },
    '@/lib/workout-log': log,
    '@/services/api': { backendFor: () => ({
      getWorkout: async () => ({ workout: workout(), revision: 7 }),
      saveWorkoutResults: async (...args: TestValue[]) => { saves.push(plain(args)); if (failures-- > 0) throw new Error('offline'); return { revision: 8 }; },
    }) },
    '@/state/app-context': { useApp: () => ({ colors: {}, authSession: { user: { id: 'owner' } }, invalidateCalendar() {} }) },
  }, { setInterval: () => 0, clearInterval() {} });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const render = () => { cursor = 0; const tree = expand(Screen()); return tree; };
  const run = async () => { render(); while (effects.length) effects.shift()!(); await settle(); render(); };
  const all = () => nodes(render());
  const press = async (match: (node: TestValue) => boolean, what: string) => {
    const node = all().find(match); assert.ok(node, `missing ${what}`); node.props.onPress(); await settle();
  };
  return { run, all, storage, saves, spoken, get backs() { return backs; },
    text: () => JSON.stringify(render()),
    tick: (label: string) => press(node => node.props.accessibilityLabel === label, label),
    button: (label: string) => press(node => ['primary', 'secondary'].includes(node.type) && node.props.children === label, label) };
}

test('the logger opens on the first unfinished exercise, keeps each tick on the phone, and moves on when an exercise is done', async () => {
  const screen = logger(); await screen.run();
  assert.match(screen.text(), /1 of 5 sets done/);
  assert.ok(screen.all().some(node => node.props.accessibilityLabel === 'Back squat, set 1, kg'), 'squat is open');
  await screen.tick('Set 1 done');
  assert.ok(screen.storage.has('arcel.log.owner.w1'), 'draft saved on the phone');
  await screen.tick('Set 2 done');
  assert.ok(screen.all().some(node => node.props.accessibilityLabel === 'Side plank, set 1, seconds'), 'moved on to the plank');
  assert.match(screen.text(), /3 of 5 sets done/);
});

test('finishing early asks first, saves unticked sets as skipped, clears the draft and goes back', async () => {
  const screen = logger(); await screen.run();
  await screen.tick('Set 1 done');
  await screen.button('Finish workout (2/5)');
  assert.equal(screen.saves.length, 0, 'asks before saving');
  assert.match(screen.text(), /Finish with 3 sets not done\?/);
  await screen.button('Finish workout');
  assert.equal(screen.saves.length, 1);
  const [id, revision, status, sets] = screen.saves[0];
  assert.deepEqual([id, revision, status], ['w1', 7, 'completed']);
  assert.deepEqual(sets.map((set: TestModule) => set.result_status), ['completed', 'skipped', 'skipped', 'completed', 'skipped']);
  assert.equal(screen.storage.size, 0); assert.equal(screen.backs, 1);
  assert.deepEqual(screen.spoken, ['Workout saved. Nice work.']);
});

test('a failed save keeps the sets on the phone and says so; leaving can save for later', async () => {
  const screen = logger({ failSave: 1 }); await screen.run();
  await screen.tick('Set 1 done');
  await screen.tick('Close workout');
  assert.match(screen.text(), /Leave this workout\?/);
  await screen.button('Save and finish later');
  assert.equal(screen.saves[0][2], 'in_progress');
  assert.match(screen.text(), /Your sets are kept on this phone/);
  assert.ok(screen.storage.has('arcel.log.owner.w1'));
  assert.equal(screen.backs, 0);
});

test('reopening restores a draft that was never sent', async () => {
  const base = log.logFromWorkout(workout() as TestValue);
  const draft = JSON.stringify(log.draftOf([{ ...base[0], sets: [{ ...base[0].sets[0], done: true, reps: 3 }, base[0].sets[1]] }]));
  const screen = logger({ draft }); await screen.run();
  assert.match(screen.text(), /2 of 5 sets done/);
});
