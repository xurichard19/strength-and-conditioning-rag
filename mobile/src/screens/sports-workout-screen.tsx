import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SelectionField } from '@/components/selection-field';
import { AppText, Card, ChoiceChip, PrimaryButton, SecondaryButton } from '@/components/ui';
import { fonts } from '@/design/tokens';
import { announce, useAnnouncement } from '@/lib/a11y';
import { calendarLabel } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import {
  intensityOptions, loggedStartTime, repeatOptions, seriesDates, sportAdjustWindow, sportChoices, sportsWorkoutInput,
  timeAndDurationOptions, validScheduledDate, weekdayOf,
} from '@/lib/sports-workout';
import { backendFor } from '@/services/api';
import type { SportsWorkout } from '@/services/backend';
import { useApp } from '@/state/app-context';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/week');
}

/**
 * Keep one ID per new session so retrying an uncertain save cannot create a duplicate. A weekly series
 * gets one ID per week and a retry sends only the weeks not yet saved.
 * With `existing`, the same form edits that session instead; a repeated PATCH is harmless.
 */
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const listJoin = (items: string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

function SportsWorkoutForm({ date, userId, existing, log = false, onDirtyChange }: {
  date: string; userId: string; existing?: SportsWorkout; log?: boolean; onDirtyChange: (dirty: boolean) => void;
}) {
  const { colors, invalidateCalendar, onboardingAnswers } = useApp();
  // The person's own sport (typed under Other, or already saved) is always offered; new workouts start on it.
  const choices = sportChoices(onboardingAnswers.sport, existing?.sport);
  const own = typeof onboardingAnswers.sport === 'string' ? onboardingAnswers.sport.trim().toLowerCase() : '';
  const usualSport = choices.find(option => option.value === own || option.label.toLowerCase() === own)?.value ?? 'boxing';
  const { times, durations } = timeAndDurationOptions(existing?.start_time, existing?.planned_duration_minutes);
  const [sport, setSport] = useState(existing?.sport ?? usualSport);
  // Logging something already done starts at the latest time it could have ended by now, on today's date.
  const [startTime, setStartTime] = useState(() => existing?.start_time?.slice(0, 5)
    ?? (log && date === todayIso() ? loggedStartTime(new Date(), 60) : '09:00'));
  const [duration, setDuration] = useState(existing?.planned_duration_minutes ? String(existing.planned_duration_minutes) : '60');
  const [intensity, setIntensity] = useState<string>(existing?.intensity ?? 'moderate');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState('1');
  // Extra weekdays for a weekly series (the chosen day's own weekday is always included).
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [adjust, setAdjust] = useState<'idle' | 'busy' | 'queued' | 'none' | 'failed'>('idle');
  const adjustKey = useRef<string | null>(null);
  const [seriesStarted, setSeriesStarted] = useState(false);
  // Going back asks first once anything differs from how the form opened, until it's saved.
  const fields = JSON.stringify([sport, startTime, duration, intensity, notes.trim(), repeat, weekdays]);
  const [openedWith, setOpenedWith] = useState(fields);
  const [saved, setSaved] = useState<{ first: SportsWorkout; dates: string[] } | null>(null);
  const submitting = useRef(false);
  const submissionIds = useRef<string[] | null>(null);
  const firstSaved = useRef<SportsWorkout | null>(null);
  const committed = useRef(0);
  const markedDone = useRef(false);
  const dirty = !saved && fields !== openedWith;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const savedLabel = existing ? 'Sports session updated' : log ? 'Session logged as done'
    : saved && saved.dates.length > 1 ? `${saved.dates.length} sports sessions saved` : 'Sports session saved';
  // The error already has an Android live region; the saved card replaces the form silently.
  useAnnouncement(error, true);
  useAnnouncement(saved ? `${savedLabel}.` : null);

  const save = async () => {
    if (submitting.current || saved) return;
    submitting.current = true;
    setBusy(true); setError(null); Keyboard.dismiss();
    const weeks = existing || log || !repeatOptions.some(option => option.value === repeat) ? 1 : Number(repeat);
    let dates = [date];
    try {
      const input = sportsWorkoutInput(date, sport, startTime, duration, intensity, notes, choices, times, durations);
      const api = backendFor(userId);
      if (existing) setSaved({ first: await api.updateSportsWorkout(existing.id, input), dates: [date] });
      else {
        dates = weeks > 1 ? seriesDates(date, weeks, weekdays) : [date];
        submissionIds.current ??= dates.map(() => randomUUID());
        for (let index = committed.current; index < dates.length; index++) {
          const row = await api.createSportsWorkout({ id: submissionIds.current[index], ...input, scheduled_date: dates[index] });
          firstSaved.current ??= row; committed.current = index + 1;
        }
        // A logged session is recorded as done; a retry after a lost reply only repeats this step.
        if (log && !markedDone.current) { await api.setSportsWorkoutStatus(firstSaved.current!.id, 'completed'); markedDone.current = true; }
        setSaved({ first: firstSaved.current!, dates });
      }
    } catch (failure) {
      submitting.current = false;
      const message = errorMessage(failure, 'Could not save the sports session.');
      setError(committed.current ? `Saved ${committed.current} of ${dates.length}. ${message}` : message);
      setSeriesStarted(committed.current > 0);
    } finally {
      // A lost response may still mean a committed write; always refresh the calendar.
      invalidateCalendar(userId, date, dates.at(-1) ?? date);
      setBusy(false);
    }
  };
  // Start a fresh session on the same form, keeping sport, time and length as a head start.
  const addAnother = () => {
    submitting.current = false; submissionIds.current = null; firstSaved.current = null; committed.current = 0; markedDone.current = false;
    adjustKey.current = null; setAdjust('idle');
    setSaved(null); setError(null); setNotes(''); setRepeat('1'); setWeekdays([]); setSeriesStarted(false);
    setOpenedWith(JSON.stringify([sport, startTime, duration, intensity, '', '1', []]));
  };
  const day = (value: string) => calendarLabel(value, { month: 'short', day: 'numeric' });

  // Offer, never force, a re-plan around the new or changed session; one request per saved result.
  async function adjustPlan() {
    if (!saved || adjust === 'busy' || adjust === 'queued') return;
    setAdjust('busy');
    try {
      const api = backendFor(userId);
      const window = sportAdjustWindow(todayIso(), saved.dates, (await api.getPlanningSchedule())?.horizon_end);
      if (!window) { setAdjust('none'); return; }
      adjustKey.current ??= `sport:${saved.first.id}:${randomUUID()}`;
      const what = `${saved.first.sport} (${saved.first.intensity ?? 'unspecified'} intensity, ${saved.first.planned_duration_minutes ?? '?'} min)`;
      await api.requestPlanningAdjustment({ deduplication_key: adjustKey.current,
        reason: `The athlete ${existing ? 'changed' : log ? 'logged a completed' : 'added'} ${what} on ${saved.dates.join(', ')}. Rearrange nearby workouts so they don't clash, if needed.`,
        effective_from: window.from, effective_through: window.through });
      announce('Arcel is adjusting your training around it.');
      setAdjust('queued');
    } catch {
      setAdjust('failed');
    }
  }

  if (saved) {
    const extra = [...new Set(saved.dates.map(weekdayOf))].map(index => WEEKDAY_NAMES[index]);
    return <Card style={styles.success}>
      <CheckCircle2 color={colors.success} size={32} />
      <AppText style={styles.successTitle}>{savedLabel}</AppText>
      <AppText tone="secondary">{saved.dates.length > 1
        ? `Saved to your calendar every ${listJoin(extra)} from ${day(saved.dates[0])} to ${day(saved.dates.at(-1)!)}.`
        : `${existing ? 'Updated on' : 'Saved to'} your calendar for ${day(saved.first.scheduled_date)}.`}</AppText>
      <View style={[styles.adjust, { borderColor: colors.separator }]}>
        <AppText weight="medium">Adjust your training around it?</AppText>
        <AppText tone="secondary" style={styles.caption}>{adjust === 'queued' ? 'Arcel is rearranging nearby workouts. Changes show in Calendar when ready, and you can undo them from Plan & history.'
          : adjust === 'none' ? 'Nothing to adjust: this falls outside your planned weeks.'
          : adjust === 'failed' ? 'Arcel couldn’t start adjusting your plan. Try again.'
          : 'Arcel can move or lighten workouts in the two days either side so they don’t clash.'}</AppText>
        {adjust === 'queued' || adjust === 'none' ? null
          : <SecondaryButton loading={adjust === 'busy'} disabled={adjust === 'busy'} onPress={() => void adjustPlan()}>Adjust my training</SecondaryButton>}
      </View>
      <PrimaryButton onPress={close}>Back to calendar</PrimaryButton>
      {existing ? null : <SecondaryButton onPress={addAnother}>{log ? 'Log another' : 'Add another'}</SecondaryButton>}
    </Card>;
  }

  return <>
    {existing ? null : <AppText tone="secondary" style={styles.description}>{log ? 'Record a game, practice or session you’ve already done.' : 'Add a practice, game, or session you already have planned.'}</AppText>}
    <Card style={styles.fields}>
      <SelectionField label="Sport" value={sport} options={choices} onChange={setSport} disabled={busy} />
      <SelectionField label="Start time" value={startTime} options={times} onChange={setStartTime} wheel disabled={busy} />
      <SelectionField label="Duration" value={duration} options={durations} onChange={setDuration} wheel disabled={busy} />
      <SelectionField label="Intensity" value={intensity} options={intensityOptions} onChange={setIntensity} disabled={busy} last={Boolean(existing) || log} />
      {/* Once part of a series is saved, the length is fixed so a retry adds exactly the missing weeks. */}
      {existing || log ? null : <SelectionField label="Repeat" value={repeat} options={repeatOptions} onChange={setRepeat} disabled={busy || seriesStarted} last />}
    </Card>
    {!existing && !log && repeat !== '1' ? <View style={styles.weekdays}>
      <AppText weight="medium">Repeat on</AppText>
      <View style={styles.chips}>{WEEKDAYS.map((name, index) => {
        const own = index === weekdayOf(date);
        const selected = own || weekdays.includes(index);
        return <ChoiceChip key={name} label={name} selected={selected} style={styles.chip}
          onPress={() => { if (!own && !busy && !seriesStarted) setWeekdays(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index]); }} />;
      })}</View>
      <AppText tone="secondary" style={styles.caption}>{`${WEEKDAY_NAMES[weekdayOf(date)]} is always included. Add other days you train every week, like pool slots or team practices.`}</AppText>
    </View> : null}
    <AppText tone="secondary" style={styles.caption}>Start time uses your local timezone.</AppText>
    <AppText weight="medium" style={styles.notesTitle}>Notes <AppText tone="secondary">(optional)</AppText></AppText>
    <TextInput accessibilityLabel="Workout notes" placeholder="Anything useful to know about this session…" placeholderTextColor={colors.textTertiary}
      value={notes} onChangeText={setNotes} editable={!busy} multiline maxLength={4000} textAlignVertical="top"
      style={[styles.notes, { backgroundColor: colors.card, color: colors.text, borderColor: colors.controlBorder }]} />
    {error ? <View accessibilityLiveRegion="polite" style={styles.error}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {existing ? null : <AppText tone="secondary" style={styles.caption}>Try again with the same details. If you changed them, check your calendar first.</AppText>}
    </View> : null}
    <PrimaryButton loading={busy} onPress={() => void save()} style={styles.save}>{existing ? 'Save changes' : log ? 'Save as done' : 'Save sports session'}</PrimaryButton>
  </>;
}

/** Edit from the saved row, not the calendar's cached copy, so another device's change isn't overwritten blindly. */
function SportsWorkoutEditor({ id, userId, onDirtyChange }: { id: string; userId: string; onDirtyChange: (dirty: boolean) => void }) {
  const { colors } = useApp();
  const [existing, setExisting] = useState<SportsWorkout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    backendFor(userId).getSportsWorkout(id).then(row => { if (current) setExisting(row); })
      .catch(failure => { if (current) setError(errorMessage(failure, 'Could not load this workout.')); });
    return () => { current = false; };
  }, [attempt, id, userId]);
  useAnnouncement(error);
  if (error) return <Card style={styles.loadError}>
    <AppText>{error}</AppText>
    <SecondaryButton onPress={() => { setError(null); setAttempt(value => value + 1); }}>Try again</SecondaryButton>
  </Card>;
  if (!existing) return <ActivityIndicator accessibilityLabel="Loading workout" color={colors.tint} style={styles.loading} />;
  return <SportsWorkoutForm date={existing.scheduled_date} userId={userId} existing={existing} onDirtyChange={onDirtyChange} />;
}

export default function SportsWorkoutScreen() {
  const { date, id, log: logParam } = useLocalSearchParams<{ date?: string | string[]; id?: string | string[]; log?: string | string[] }>();
  const { colors, authSession } = useApp();
  const validDate = validScheduledDate(date);
  const editId = typeof id === 'string' && id ? id : null;
  // Logging is only for days that have happened.
  const log = !editId && logParam === '1' && validDate && date <= todayIso();
  const userId = authSession?.user.id;
  const [dirty, setDirty] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const back = () => { if (dirty) setConfirmLeave(true); else close(); };
  // Android's back button asks the same question; pressing it again keeps editing.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (confirmLeave) { setConfirmLeave(false); return true; }
      if (dirty) { setConfirmLeave(true); return true; }
      return false;
    });
    return () => subscription.remove();
  });
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Pressable accessibilityRole="button" accessibilityLabel="Back to calendar" onPress={back} style={styles.back}>
          <ArrowLeft color={colors.text} size={22} /><AppText weight="medium">Calendar</AppText>
        </Pressable>
        <AppText tone="secondary" weight="medium" style={styles.eyebrow}>Your training</AppText>
        <AppText style={styles.title}>{editId ? 'Edit sports session' : log ? 'Log a session' : 'Add sports session'}</AppText>
        {validDate ? <AppText tone="secondary" style={styles.date}>{calendarLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</AppText> : null}
        {confirmLeave ? <Card style={styles.leave}>
          <AppText accessibilityRole="alert" weight="medium">{editId ? 'Discard your changes?' : 'Discard this sports session?'}</AppText>
          <AppText tone="secondary" style={styles.caption}>{editId ? 'The saved session stays as it was.' : 'What you entered won’t be saved.'}</AppText>
          <SecondaryButton onPress={() => setConfirmLeave(false)}>Keep editing</SecondaryButton>
          <PrimaryButton destructive onPress={close}>Discard</PrimaryButton>
        </Card> : null}
        {!validDate || !userId ? <Card><AppText>{!validDate ? 'Select a day from the calendar to add a sports session.' : 'Sign in to save a sports session.'}</AppText></Card>
          : editId ? <SportsWorkoutEditor key={`${userId}:${editId}`} id={editId} userId={userId} onDirtyChange={setDirty} />
          : <SportsWorkoutForm key={`${userId}:${date}:${log}`} date={date} userId={userId} log={log} onDirtyChange={setDirty} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  leave: { gap: 10 },
  screen: { flex: 1 },
  content: { paddingHorizontal: 22, paddingBottom: 40, gap: 14, width: '100%', maxWidth: 680, alignSelf: 'center' },
  back: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginBottom: 8 },
  eyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase' },
  title: { fontSize: 36, lineHeight: 42, letterSpacing: -1.1 },
  date: { fontSize: 14, lineHeight: 20 },
  description: { fontSize: 15, lineHeight: 23, marginTop: 4, marginBottom: 12 },
  fields: { paddingVertical: 0 },
  caption: { fontSize: 12, lineHeight: 18 },
  notesTitle: { marginTop: 16 },
  notes: { minHeight: 140, padding: 18, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, fontFamily: fonts.regular, fontSize: 15, lineHeight: 23 },
  save: { marginTop: 8 },
  error: { gap: 6 },
  loadError: { gap: 14 },
  loading: { marginTop: 24 },
  success: { gap: 20, marginTop: 20, padding: 22 },
  adjust: { gap: 10, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  weekdays: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minWidth: 44, minHeight: 44, flexGrow: 1 },
  successTitle: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
});
