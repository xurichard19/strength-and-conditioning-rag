import { shiftDays } from './calendar';

/** The two things athletes most often need Arcel to know mid-week, each with how far ahead it may change things. */
export type CheckInKind = 'sore' | 'busy';

export const CHECK_INS: Record<CheckInKind, { label: string; days: number; confirm: string; reason: string }> = {
  sore: {
    label: 'Sore or tired',
    days: 3,
    confirm: 'Arcel will lighten the next 3 days of training. Workouts you’ve already logged stay as they are.',
    reason: 'The athlete reported feeling sore or tired today and asked Arcel to lighten the next few days of training '
      + 'so they can recover, without moving volume onto later days.',
  },
  busy: {
    label: 'Short on time this week',
    days: 7,
    confirm: 'Arcel will shorten your workouts for the next 7 days and keep the most important work.',
    reason: 'The athlete said they are short on time this week and asked Arcel to shorten the coming week of training, '
      + 'keeping the highest-priority work and dropping lower-priority volume.',
  },
};

/** From today through the check-in's span, never past the planned horizon; null when nothing is planned ahead. */
export function checkInWindow(kind: CheckInKind, today: string, horizonEnd: string | null | undefined) {
  if (!horizonEnd || horizonEnd < today) return null;
  const through = [shiftDays(today, CHECK_INS[kind].days - 1), horizonEnd].sort()[0];
  return { from: today, through };
}

/** One request per kind per day, so tapping twice or retrying after a lost response doesn't queue two changes. */
export const checkInKey = (kind: CheckInKind, today: string) => `checkin:${kind}:${today}`;
