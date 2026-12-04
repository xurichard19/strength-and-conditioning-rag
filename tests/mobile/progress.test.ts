import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, plain, type TestValue } from './helpers.ts';

const calendar = load('lib/calendar.ts');
const progress = load<typeof import('../../mobile/src/lib/progress')>('lib/progress.ts', { './calendar': calendar });

const lift = (id: string, date: string, status: string, sets: TestValue[] = [], extra: TestValue = {}) => ({
  id, scheduled_date: date, name: 'Lower body', notes: null, status, superseded_at: null,
  exercises: [{ id: `${id}-sq`, name: 'Back squat', weight_unit: 'kg', sets }], ...extra,
});
const set = (weight: number, reps: number, extra: TestValue = {}) => ({ id: `${weight}-${reps}`, actual_weight: weight, actual_reps: reps, result_status: 'completed', ...extra });
const sport = (id: string, date: string, status = 'completed', minutes = 60) => ({ id, user_id: 'u', scheduled_date: date, sport: 'swimming', status,
  notes: null, start_time: '07:00:00', planned_duration_minutes: minutes, intensity: 'moderate' });

test('12 weeks are fetched in chunks the calendar accepts, ending with this week', () => {
  const ranges = progress.progressRanges('2026-03-18');
  assert.equal(ranges[0][0], '2025-12-28'); assert.equal(ranges.at(-1)![1], '2026-03-21');
  for (const [from, through] of ranges) assert.ok(calendar.shiftDays(from, 30) >= through, `${from}–${through} is at most 31 days`);
  for (let i = 1; i < ranges.length; i++) assert.equal(ranges[i][0], calendar.shiftDays(ranges[i - 1][1], 1), 'no gaps or overlaps');
});

test('consistency counts done, planned-so-far and skipped per week; later workouts this week are not "missed"', () => {
  const data = progress.mergeResponses([{ revision: 1, workouts: [
    lift('a', '2026-03-15', 'completed'), lift('b', '2026-03-17', 'skipped'), lift('c', '2026-03-20', 'planned'),
    lift('old', '2026-03-16', 'planned', [], { superseded_at: '2026-03-10' }), lift('d', '2026-03-10', 'completed'),
  ], sports_workouts: [sport('s1', '2026-03-16'), sport('s2', '2026-03-18', 'planned'), sport('s3', '2026-03-16', 'cancelled')] } as TestValue]);
  const result = progress.summarize(data, '2026-03-18');
  assert.equal(result.weeks.length, 12);
  assert.deepEqual(plain(result.thisWeek), { start: '2026-03-15', planned: 2, done: 1, skipped: 1, sports: 1, sportMinutes: 60 });
  assert.equal(result.weeks.at(-2)!.done, 1);
  assert.equal(result.streak, 2);
});

test('the streak ignores an empty current week but breaks on an empty past week', () => {
  const data = { revision: null, workouts: [lift('a', '2026-03-10', 'completed'), lift('b', '2026-02-24', 'completed')], sports_workouts: [] };
  assert.equal(progress.summarize(data as TestValue, '2026-03-16').streak, 1, 'this week empty, last week done, the week before empty');
});

test('lift trends use the best logged set per week, most-logged exercises first', () => {
  const data = { revision: null, sports_workouts: [], workouts: [
    lift('a', '2026-03-03', 'completed', [set(80, 5), set(85, 3)]),
    lift('b', '2026-03-10', 'completed', [set(87.5, 3)]),
    lift('c', '2026-03-17', 'in_progress', [set(90, 2), { id: 'x', actual_weight: 120, result_status: 'pending' }]),
  ] };
  const [best] = progress.summarize(data as TestValue, '2026-03-18').bests;
  assert.deepEqual(plain(best), { name: 'Back squat', label: 'Back squat · Heaviest set', unit: 'kg', series: [85, 87.5, 90], latest: 90, first: 85, sessions: 3 });
  const holds = progress.summarize({ revision: null, sports_workouts: [], workouts: [{ ...lift('h', '2026-03-17', 'completed'),
    exercises: [{ id: 'p', name: 'Handstand hold', sets: [{ id: 'h1', actual_duration_seconds: 25, result_status: 'completed' }] }] }] } as TestValue, '2026-03-18');
  assert.equal(holds.bests[0].label, 'Handstand hold · Longest hold'); assert.equal(holds.bests[0].unit, 's');
  assert.equal(progress.summarize({ revision: null, workouts: [], sports_workouts: [] }, '2026-03-18').logged, false);
});

test('the CSV export lists each logged set and done sports session, quoting and defusing spreadsheet formulas', () => {
  const csv = progress.progressCsv({ revision: null, workouts: [
    lift('a', '2026-03-03', 'completed', [set(80, 5, { actual_rpe: 8 }), { id: 'p', planned_reps: 5, result_status: 'pending' }]),
    { ...lift('b', '2026-03-04', 'completed'), name: '=HYPERLINK("x")', exercises: [] },
  ], sports_workouts: [sport('s', '2026-03-05'), sport('t', '2026-03-06', 'planned')] } as TestValue).split('\n');
  assert.equal(csv[0], 'date,type,name,status,exercise,set,reps,weight,weight_unit,seconds,distance,distance_unit,rpe,minutes,intensity');
  assert.equal(csv[1], '2026-03-03,workout,Lower body,completed,Back squat,1,5,80,kg,,,,8,,');
  assert.equal(csv[2], `2026-03-04,workout,"'=HYPERLINK(""x"")",completed,,,,,,,,,,,`);
  assert.equal(csv[3], '2026-03-05,sport,swimming,completed,,,,,,,,,,60,moderate');
  assert.equal(csv.length, 4);
});
