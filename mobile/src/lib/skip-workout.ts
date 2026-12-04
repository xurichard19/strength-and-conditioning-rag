import { shiftDays } from './calendar';

/** Days after a skip that Arcel may rearrange: the next seven, never past the planned horizon. */
export const REBALANCE_DAYS = 7;

export function rebalanceWindow(today: string, horizonEnd: string | null | undefined): { from: string; through: string } | null {
  if (!horizonEnd) return null;
  const from = shiftDays(today, 1);
  const through = [shiftDays(from, REBALANCE_DAYS - 1), horizonEnd].sort()[0];
  return from <= through ? { from, through } : null;
}

/** The planner reads this as the trigger, not as permission; keep it factual. */
export function skipReason(title: string, date: string) {
  return `The athlete skipped the "${title}" workout planned for ${date} and asked Arcel to rebalance the coming days `
    + 'around it where recovery allows, without simply adding volume.';
}

/** One key per skip, so a retry after a lost response reuses the same request. */
export const skipRequestKey = (workoutId: string, revision: number) => `skip:${workoutId}:${revision}`;
