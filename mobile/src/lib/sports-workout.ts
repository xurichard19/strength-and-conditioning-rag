import type { SportsWorkoutInput } from '@/services/backend';

export const sportOptions = [
  { label: 'Boxing', value: 'boxing' }, { label: 'Running', value: 'running' }, { label: 'Swimming', value: 'swimming' },
  { label: 'Tennis', value: 'tennis' }, { label: 'Basketball', value: 'basketball' },
  // "Football" alone means soccer in most places and American football in the US; the saved value stays `football`.
  { label: 'Football (soccer)', value: 'football' }, { label: 'American football', value: 'american football' },
];

/** The built-in sports plus the person's own (from onboarding or a saved session), so theirs can always be chosen. */
export function sportChoices(...own: unknown[]) {
  const choices = [...sportOptions];
  for (const sport of own) {
    if (typeof sport !== 'string' || !sport.trim()) continue;
    const name = sport.trim();
    const value = name.toLowerCase();
    if (choices.some(choice => choice.value === value || choice.label.toLowerCase() === value)) continue;
    choices.push({ label: name.charAt(0).toUpperCase() + name.slice(1), value });
  }
  return choices;
}
export const intensityOptions = ['Easy', 'Moderate', 'Hard', 'Variable']
  .map(label => ({ label, value: label.toLowerCase() }));
const timeLabel = (value: string) => {
  const hour = Number(value.slice(0, 2));
  return `${hour % 12 || 12}:${value.slice(3, 5)} ${hour < 12 ? 'AM' : 'PM'}`;
};
// Quarter-hour start times: sessions often begin at :15 or :45.
export const startTimeOptions = Array.from({ length: 96 }, (_, index) => {
  const value = `${String(Math.floor(index / 4)).padStart(2, '0')}:${String(index % 4 * 15).padStart(2, '0')}`;
  return { value, label: timeLabel(value) };
});
const durationLabel = (minutes: number) => {
  const hours = Math.floor(minutes / 60); const rest = minutes % 60;
  return hours ? `${hours} hr${rest ? ` ${rest} min` : ''}` : `${minutes} min`;
};
// 5-minute steps up to 3 hours (every value saved before stays valid), then quarter hours up to 8 hours
// for tournaments, long rides and match days.
export const durationOptions = [
  ...Array.from({ length: 36 }, (_, index) => (index + 1) * 5),
  ...Array.from({ length: 20 }, (_, index) => 180 + (index + 1) * 15),
].map(minutes => ({ value: String(minutes), label: durationLabel(minutes) }));

export const repeatOptions = [
  { value: '1', label: 'Doesn’t repeat' },
  { value: '4', label: 'Weekly for 4 weeks' },
  { value: '8', label: 'Weekly for 8 weeks' },
  { value: '12', label: 'Weekly for 12 weeks' },
];
/**
 * The time and duration choices for a form, keeping a saved value that isn't on the usual steps (such as 6:10,
 * set elsewhere) so editing shows it rather than the first option, and saving unchanged still works.
 */
export function timeAndDurationOptions(savedTime?: string | null, savedMinutes?: number | null) {
  const time = savedTime?.slice(0, 5);
  const times = time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) && !startTimeOptions.some(option => option.value === time)
    ? [...startTimeOptions, { value: time, label: timeLabel(time) }].sort((a, b) => a.value.localeCompare(b.value)) : startTimeOptions;
  const durations = savedMinutes && Number.isInteger(savedMinutes) && savedMinutes > 0
    && !durationOptions.some(option => option.value === String(savedMinutes))
    ? [...durationOptions, { value: String(savedMinutes), label: durationLabel(savedMinutes) }].sort((a, b) => Number(a.value) - Number(b.value))
    : durationOptions;
  return { times, durations };
}

/** The same weekday for `weeks` weeks from `date`, using local noon so daylight saving never shifts a day. */
export function weeklyDates(date: string, weeks: number): string[] {
  return Array.from({ length: weeks }, (_, index) => {
    const day = new Date(`${date}T12:00:00`);
    day.setDate(day.getDate() + index * 7);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  });
}

/** Reject missing/invalid route dates instead of silently saving a workout on another day. */
export function validScheduledDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00`);
  return date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
}

/** Keep date/time local and send only editable fields; the backend supplies ownership/status. */
export function sportsWorkoutInput(date: string, sport: string, startTime: string, duration: string, intensity: string, notes: string,
  sports: readonly { value: string }[] = sportOptions, times: readonly { value: string }[] = startTimeOptions,
  durations: readonly { value: string }[] = durationOptions): Omit<SportsWorkoutInput, 'id'> {
  if (!validScheduledDate(date)) throw new Error('Select a valid day from the calendar.');
  for (const [value, options] of [[sport, sports], [startTime, times], [duration, durations], [intensity, intensityOptions]] as const) {
    if (!options.some(option => option.value === value)) throw new Error('Choose a valid value for each workout field.');
  }
  return { sport, scheduled_date: date, start_time: `${startTime}:00`, planned_duration_minutes: Number(duration),
    intensity: intensity as SportsWorkoutInput['intensity'], notes: notes.trim() || null };
}

/** Sunday-first weekday of a local date (0 = Sunday). */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay();

/**
 * Every date of a weekly series that repeats on several weekdays, e.g. Tue + Thu for 8 weeks:
 * each chosen weekday's first occurrence on or after `date`, then weekly. Sorted and unique.
 */
export function seriesDates(date: string, weeks: number, weekdays: readonly number[]): string[] {
  const start = weekdayOf(date);
  const days = [...new Set([start, ...weekdays])];
  return days.flatMap(weekday => weeklyDates(shiftLocal(date, (weekday - start + 7) % 7), weeks)).sort();
}

function shiftLocal(date: string, days: number) {
  const day = new Date(`${date}T12:00:00`);
  day.setDate(day.getDate() + days);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
}

/** For "Log a session you did": the latest quarter hour at which a session of this length would have ended by now. */
export function loggedStartTime(now: Date, minutes: number): string {
  const start = new Date(now.getTime() - minutes * 60_000);
  if (start.toDateString() !== now.toDateString()) return '00:00';
  const quarter = Math.floor(start.getMinutes() / 15) * 15;
  return `${String(start.getHours()).padStart(2, '0')}:${String(quarter).padStart(2, '0')}`;
}

/**
 * Days around new or changed sports sessions that Arcel may rearrange: two days either side,
 * starting no earlier than tomorrow and ending no later than the plan's horizon.
 */
export function sportAdjustWindow(today: string, dates: readonly string[], horizonEnd: string | null | undefined) {
  if (!horizonEnd || !dates.length) return null;
  const sorted = [...dates].sort();
  const tomorrow = shiftLocal(today, 1);
  const from = [shiftLocal(sorted[0], -2), tomorrow].sort().at(-1)!;
  const through = [shiftLocal(sorted.at(-1)!, 2), horizonEnd].sort()[0];
  return from <= through ? { from, through } : null;
}
