import type { CalendarWorkout } from '@/services/backend';

/** A set as GET /workouts/{id} returns it: targets plus any saved results, always with its id. */
export type ServerSet = NonNullable<CalendarWorkout['exercises'][number]['sets']>[number] & { id: string };
export type ServerExercise = Omit<CalendarWorkout['exercises'][number], 'sets'> & { sets?: ServerSet[] };
export type ServerWorkout = Omit<CalendarWorkout, 'exercises'> & { exercises: ServerExercise[] };

/** Which numbers a set asks for; reps is the default when a target says nothing. */
export type Field = 'weight' | 'reps' | 'seconds' | 'distance';
export type LogSet = {
  id: string; fields: Field[]; done: boolean;
  weight: number | null; reps: number | null; seconds: number | null; distance: number | null; rpe: number | null;
};
export type LogExercise = { id: string; name: string; weightUnit: string; distanceUnit: string; perSide: boolean; sets: LogSet[] };

function fieldsOf(set: ServerSet): Field[] {
  const fields: Field[] = [];
  if (set.planned_weight != null || set.actual_weight != null) fields.push('weight');
  if (set.planned_reps != null || set.actual_reps != null) fields.push('reps');
  if (set.planned_duration_seconds != null || set.actual_duration_seconds != null) fields.push('seconds');
  if (set.planned_distance != null || set.actual_distance != null) fields.push('distance');
  return fields.length ? fields : ['reps'];
}

/** Pre-fill every set from what was already logged, or else from its target, so a set on target is one tap. */
export function logFromWorkout(workout: ServerWorkout): LogExercise[] {
  return workout.exercises.map(exercise => ({
    id: exercise.id, name: exercise.name, weightUnit: exercise.weight_unit ?? 'kg', distanceUnit: exercise.distance_unit ?? 'm',
    perSide: Boolean(exercise.reps_per_side),
    sets: (exercise.sets ?? []).map(set => ({
      id: set.id, fields: fieldsOf(set), done: set.result_status === 'completed',
      weight: set.actual_weight ?? set.planned_weight ?? null, reps: set.actual_reps ?? set.planned_reps ?? null,
      seconds: set.actual_duration_seconds ?? set.planned_duration_seconds ?? null,
      distance: set.actual_distance ?? set.planned_distance ?? null, rpe: set.actual_rpe ?? null,
    })),
  }));
}

/** Overlay a draft kept on this phone onto the server's sets; drafts for sets that no longer exist are ignored. */
export function applyDraft(log: LogExercise[], draft: Record<string, LogSet> | null): LogExercise[] {
  if (!draft) return log;
  return log.map(exercise => ({ ...exercise, sets: exercise.sets.map(set => draft[set.id] ? { ...draft[set.id], fields: set.fields } : set) }));
}

export const draftOf = (log: LogExercise[]) => Object.fromEntries(log.flatMap(exercise => exercise.sets.map(set => [set.id, set])));

export function setCounts(log: LogExercise[]) {
  const sets = log.flatMap(exercise => exercise.sets);
  return { done: sets.filter(set => set.done).length, total: sets.length };
}

/** The first exercise that still has an unticked set; the logger keeps it open so the current target stays on screen. */
export const currentExercise = (log: LogExercise[]) => log.find(exercise => exercise.sets.some(set => !set.done))?.id ?? null;

/**
 * Full results for every set, as the results endpoint replaces each submitted set.
 * Ticked sets are completed with their numbers; on finishing, unticked sets become skipped.
 */
export function resultsPayload(log: LogExercise[], finishing: boolean) {
  return log.flatMap(exercise => exercise.sets.map(set => set.done ? {
    id: set.id, result_status: 'completed' as const,
    actual_weight: set.fields.includes('weight') ? set.weight : null, actual_reps: set.fields.includes('reps') ? set.reps : null,
    actual_duration_seconds: set.fields.includes('seconds') ? set.seconds : null,
    actual_distance: set.fields.includes('distance') ? set.distance : null, actual_rpe: set.rpe,
  } : { id: set.id, result_status: finishing ? 'skipped' as const : 'pending' as const }));
}

/** Parse a typed number; blank or invalid input clears the value rather than saving NaN. */
export function parseNumber(text: string, integer = false): number | null {
  const value = Number(text.replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(value) || value < 0) return null;
  return integer ? Math.round(value) : value;
}
