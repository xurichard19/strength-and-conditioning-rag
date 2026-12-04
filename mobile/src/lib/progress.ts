import { shiftDays, weekDates } from './calendar';
import type { CalendarResponse, CalendarWorkout } from '../services/backend';

export const PROGRESS_WEEKS = 12;

/** The 12 Sunday-first weeks ending with this one, fetched in chunks the calendar endpoint accepts (≤ 31 days). */
export function progressRanges(today: string): [string, string][] {
  const end = weekDates(today)[6];
  const start = shiftDays(weekDates(today)[0], -7 * (PROGRESS_WEEKS - 1));
  const ranges: [string, string][] = [];
  for (let from = start; from <= end; from = shiftDays(from, 28)) {
    const through = shiftDays(from, 27);
    ranges.push([from, through < end ? through : end]);
  }
  return ranges;
}

export function mergeResponses(responses: CalendarResponse[]): CalendarResponse {
  const workouts = new Map<string, CalendarWorkout>(); const sports = new Map<string, CalendarResponse['sports_workouts'][number]>();
  for (const response of responses) {
    response.workouts.forEach(row => workouts.set(row.id, row));
    response.sports_workouts.forEach(row => sports.set(row.id, row));
  }
  return { workouts: [...workouts.values()], sports_workouts: [...sports.values()], revision: null };
}

export type WeekSummary = { start: string; planned: number; done: number; skipped: number; sports: number; sportMinutes: number };
export type Best = { name: string; label: string; unit: string; series: number[]; latest: number; first: number; sessions: number };
export type Progress = { weeks: WeekSummary[]; thisWeek: WeekSummary; streak: number; bests: Best[]; logged: boolean };

const current = (row: CalendarWorkout) => !row.superseded_at;

/** Consistency counts only days up to today, so this week's later workouts don't look missed. */
export function summarize(data: CalendarResponse, today: string): Progress {
  const starts = Array.from({ length: PROGRESS_WEEKS }, (_, index) => shiftDays(weekDates(today)[0], -7 * (PROGRESS_WEEKS - 1 - index)));
  const weekOf = (date: string) => starts.findLast(start => date >= start) ?? null;
  const weeks: WeekSummary[] = starts.map(start => ({ start, planned: 0, done: 0, skipped: 0, sports: 0, sportMinutes: 0 }));
  const byStart = new Map(weeks.map(week => [week.start, week]));
  for (const row of data.workouts.filter(current)) {
    const week = byStart.get(weekOf(row.scheduled_date) ?? '');
    if (!week || row.scheduled_date > today) continue;
    week.planned++;
    if (row.status === 'completed') week.done++;
    if (row.status === 'skipped') week.skipped++;
  }
  for (const row of data.sports_workouts) {
    const week = byStart.get(weekOf(row.scheduled_date) ?? '');
    if (!week || row.status !== 'completed') continue;
    week.sports++; week.sportMinutes += row.planned_duration_minutes ?? 0;
  }
  // Weeks in a row, counting back from the latest, with at least one workout or sports session done.
  // This week only counts once something is done in it, so a fresh Monday doesn't break the streak.
  let streak = 0;
  for (const [index, week] of [...weeks].reverse().entries()) {
    const active = week.done + week.sports > 0;
    if (active) streak++;
    else if (index > 0) break;
  }

  // Best logged set per exercise per week: heaviest weight, else longest hold, else farthest, else most reps.
  const exercises = new Map<string, { label: string; unit: string; perWeek: Map<string, number>; sessions: number }>();
  for (const row of data.workouts.filter(current).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))) {
    const start = weekOf(row.scheduled_date);
    if (!start) continue;
    for (const exercise of row.exercises) {
      const sets = (exercise.sets ?? []).filter(set => set.result_status === 'completed');
      if (!sets.length) continue;
      const pick = sets.some(set => set.actual_weight != null) ? { label: 'Heaviest set', unit: exercise.weight_unit ?? 'kg', value: (set: typeof sets[number]) => set.actual_weight }
        : sets.some(set => set.actual_duration_seconds != null) ? { label: 'Longest hold', unit: 's', value: (set: typeof sets[number]) => set.actual_duration_seconds }
        : sets.some(set => set.actual_distance != null) ? { label: 'Farthest', unit: exercise.distance_unit ?? 'm', value: (set: typeof sets[number]) => set.actual_distance }
        : { label: 'Most reps', unit: 'reps', value: (set: typeof sets[number]) => set.actual_reps };
      const best = Math.max(...sets.map(set => pick.value(set) ?? 0));
      const key = exercise.name.trim().toLowerCase();
      const entry = exercises.get(key) ?? { label: `${exercise.name} · ${pick.label}`, unit: pick.unit, perWeek: new Map(), sessions: 0 };
      entry.perWeek.set(start, Math.max(entry.perWeek.get(start) ?? 0, best)); entry.sessions++;
      exercises.set(key, entry);
    }
  }
  const bests = [...exercises.values()]
    .sort((a, b) => b.sessions - a.sessions || a.label.localeCompare(b.label)).slice(0, 4)
    .map(entry => {
      const series = starts.filter(start => entry.perWeek.has(start)).map(start => entry.perWeek.get(start)!);
      return { name: entry.label.split(' · ')[0], label: entry.label, unit: entry.unit, series, latest: series.at(-1)!, first: series[0], sessions: entry.sessions };
    });
  return { weeks, thisWeek: weeks.at(-1)!, streak, bests, logged: exercises.size > 0 };
}

const cell = (value: unknown) => {
  const text = value == null ? '' : String(value);
  // Quote fields with separators and neutralize spreadsheet formulas.
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** Every logged set and sports session as CSV, for a coach or a spreadsheet. */
export function progressCsv(data: CalendarResponse): string {
  const rows: unknown[][] = [['date', 'type', 'name', 'status', 'exercise', 'set', 'reps', 'weight', 'weight_unit', 'seconds', 'distance', 'distance_unit', 'rpe', 'minutes', 'intensity']];
  for (const row of data.workouts.filter(current).sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))) {
    for (const exercise of row.exercises) {
      (exercise.sets ?? []).forEach((set, index) => {
        if (set.result_status !== 'completed') return;
        rows.push([row.scheduled_date, 'workout', row.name, row.status, exercise.name, index + 1, set.actual_reps, set.actual_weight,
          set.actual_weight != null ? exercise.weight_unit ?? 'kg' : null, set.actual_duration_seconds, set.actual_distance,
          set.actual_distance != null ? exercise.distance_unit ?? 'm' : null, set.actual_rpe, null, null]);
      });
    }
    if (row.status === 'completed' && !row.exercises.some(exercise => exercise.sets?.some(set => set.result_status === 'completed'))) {
      rows.push([row.scheduled_date, 'workout', row.name, row.status, null, null, null, null, null, null, null, null, null, null, null]);
    }
  }
  for (const row of [...data.sports_workouts].filter(item => item.status === 'completed').sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date))) {
    rows.push([row.scheduled_date, 'sport', row.sport, row.status, null, null, null, null, null, null, null, null, null, row.planned_duration_minutes, row.intensity]);
  }
  return rows.map(row => row.map(cell).join(',')).join('\n');
}
