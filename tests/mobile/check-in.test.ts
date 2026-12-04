import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestValue } from './helpers.ts';

const calendar = load('lib/calendar.ts');
const checkIn = load<typeof import('../../mobile/src/lib/check-in')>('lib/check-in.ts', { './calendar': calendar });

test('check-in windows start today, run 3 or 7 days, and stop at the planned horizon', () => {
  assert.deepEqual(plain(checkIn.checkInWindow('sore', '2026-03-18', '2026-04-30')), { from: '2026-03-18', through: '2026-03-20' });
  assert.deepEqual(plain(checkIn.checkInWindow('busy', '2026-03-18', '2026-04-30')), { from: '2026-03-18', through: '2026-03-24' });
  assert.deepEqual(plain(checkIn.checkInWindow('busy', '2026-03-18', '2026-03-19')), { from: '2026-03-18', through: '2026-03-19' });
  assert.equal(checkIn.checkInWindow('sore', '2026-03-18', null), null);
  assert.equal(checkIn.checkInWindow('sore', '2026-03-18', '2026-03-17'), null, 'a horizon in the past has nothing to change');
  assert.equal(checkIn.checkInKey('sore', '2026-03-18'), 'checkin:sore:2026-03-18');
});

function card({ horizon = '2026-04-30' as string | null, fail = 0 } = {}) {
  const slots: TestValue[] = []; let cursor = 0;
  const requests: TestValue[] = []; const spoken: string[] = []; let requested = 0; let failures = fail;
  const { CheckInCard } = load('components/check-in-card.tsx', {
    react: { useState: (initial: TestValue) => {
      const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: TestValue) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { View: 'view', StyleSheet: { create: (value: TestValue) => value } },
    '@/components/ui': { AppText: 'text', Card: 'card', ChoiceChip: 'chip', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
    '@/lib/a11y': { announce: (message: string) => spoken.push(message) },
    '@/lib/check-in': checkIn,
    '@/lib/errors': { errorMessage: (_: unknown, fallback: string) => fallback },
    '@/services/api': { backendFor: () => ({
      getPlanningSchedule: async () => (horizon ? { horizon_end: horizon } : null),
      requestPlanningAdjustment: async (request: TestValue) => { requests.push(plain(request)); if (failures-- > 0) throw new Error('offline'); return {}; },
    }) },
    '@/state/app-context': { useApp: () => ({ colors: {} }) },
  });
  const render = () => { cursor = 0; return CheckInCard({ userId: 'u', today: '2026-03-18', onRequested: () => requested++ }); };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const press = async (type: string, match: (node: TestValue) => boolean, what: string) => {
    const node = nodes(render()).find(item => item.type === type && match(item)); assert.ok(node, `missing ${what}`);
    node.props.onPress(); await settle();
  };
  return { requests, spoken, get requested() { return requested; }, text: () => JSON.stringify(render()),
    chip: (label: string) => press('chip', node => node.props.label === label, label),
    button: (label: string) => press('primary', node => node.props.children === label, label)
      .catch(() => press('secondary', node => node.props.children === label, label)) };
}

test('a check-in asks first, then requests a 3-day adjustment once and says so', async () => {
  const screen = card();
  assert.match(screen.text(), /How’s your body today\?/);
  await screen.chip('Sore or tired');
  assert.equal(screen.requests.length, 0, 'a chip tap alone changes nothing');
  assert.match(screen.text(), /lighten the next 3 days/);
  await screen.button('Adjust my plan');
  assert.equal(screen.requests.length, 1);
  assert.equal(screen.requests[0].deduplication_key, 'checkin:sore:2026-03-18');
  assert.deepEqual([screen.requests[0].effective_from, screen.requests[0].effective_through], ['2026-03-18', '2026-03-20']);
  assert.equal(screen.requested, 1);
  assert.match(screen.text(), /Got it: sore or tired\./);
});

test('Cancel goes back without a request; a failure keeps the confirm open and says the plan is unchanged', async () => {
  const screen = card({ fail: 1 });
  await screen.chip('Short on time this week');
  await screen.button('Cancel');
  assert.match(screen.text(), /How’s your body today\?/);
  await screen.chip('Short on time this week');
  await screen.button('Adjust my plan');
  assert.match(screen.text(), /Your plan hasn’t changed/);
  assert.equal(screen.requested, 0);
  await screen.button('Adjust my plan');
  assert.equal(screen.requests.length, 2); assert.equal(screen.requests[1].deduplication_key, screen.requests[0].deduplication_key, 'a retry reuses the key');
  assert.equal(screen.requested, 1);
});

test('with nothing planned ahead, the check-in says so instead of sending a request', async () => {
  const screen = card({ horizon: null });
  await screen.chip('Sore or tired');
  await screen.button('Adjust my plan');
  assert.equal(screen.requests.length, 0);
  assert.match(screen.text(), /Nothing planned ahead to change yet/);
});
