import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SelectionField } from '@/components/selection-field';
import { AppText, Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import { fonts } from '@/design/tokens';
import { useAnnouncement } from '@/lib/a11y';
import { calendarLabel } from '@/lib/calendar';
import { errorMessage } from '@/lib/errors';
import { intensityOptions, repeatOptions, sportChoices, sportsWorkoutInput, timeAndDurationOptions, validScheduledDate, weeklyDates } from '@/lib/sports-workout';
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
function SportsWorkoutForm({ date, userId, existing, onDirtyChange }: {
  date: string; userId: string; existing?: SportsWorkout; onDirtyChange: (dirty: boolean) => void;
}) {
  const { colors, invalidateCalendar, onboardingAnswers } = useApp();
  // The person's own sport (typed under Other, or already saved) is always offered; new workouts start on it.
  const choices = sportChoices(onboardingAnswers.sport, existing?.sport);
  const own = typeof onboardingAnswers.sport === 'string' ? onboardingAnswers.sport.trim().toLowerCase() : '';
  const usualSport = choices.find(option => option.value === own || option.label.toLowerCase() === own)?.value ?? 'boxing';
  const { times, durations } = timeAndDurationOptions(existing?.start_time, existing?.planned_duration_minutes);
  const [sport, setSport] = useState(existing?.sport ?? usualSport);
  const [startTime, setStartTime] = useState(existing?.start_time?.slice(0, 5) ?? '09:00');
  const [duration, setDuration] = useState(existing?.planned_duration_minutes ? String(existing.planned_duration_minutes) : '60');
  const [intensity, setIntensity] = useState<string>(existing?.intensity ?? 'moderate');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeat, setRepeat] = useState('1');
  const [seriesStarted, setSeriesStarted] = useState(false);
  // Going back asks first once anything differs from how the form opened, until it's saved.
  const fields = JSON.stringify([sport, startTime, duration, intensity, notes.trim(), repeat]);
  const [openedWith, setOpenedWith] = useState(fields);
  const [saved, setSaved] = useState<{ first: SportsWorkout; count: number } | null>(null);
  const submitting = useRef(false);
  const submissionIds = useRef<string[] | null>(null);
  const firstSaved = useRef<SportsWorkout | null>(null);
  const committed = useRef(0);
  const dirty = !saved && fields !== openedWith;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  const savedLabel = existing ? 'Sports session updated' : saved && saved.count > 1 ? `${saved.count} sports sessions saved` : 'Sports session saved';
  // The error already has an Android live region; the saved card replaces the form silently.
  useAnnouncement(error, true);
  useAnnouncement(saved ? `${savedLabel}.` : null);

  const save = async () => {
    if (submitting.current || saved) return;
    submitting.current = true;
    setBusy(true); setError(null); Keyboard.dismiss();
    const weeks = existing || !repeatOptions.some(option => option.value === repeat) ? 1 : Number(repeat);
    let dates = [date];
    try {
      const input = sportsWorkoutInput(date, sport, startTime, duration, intensity, notes, choices, times, durations);
      const api = backendFor(userId);
      if (existing) setSaved({ first: await api.updateSportsWorkout(existing.id, input), count: 1 });
      else {
        dates = weeklyDates(date, weeks);
        submissionIds.current ??= dates.map(() => randomUUID());
        for (let index = committed.current; index < dates.length; index++) {
          const row = await api.createSportsWorkout({ id: submissionIds.current[index], ...input, scheduled_date: dates[index] });
          firstSaved.current ??= row; committed.current = index + 1;
        }
        setSaved({ first: firstSaved.current!, count: dates.length });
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
    submitting.current = false; submissionIds.current = null; firstSaved.current = null; committed.current = 0;
    setSaved(null); setError(null); setNotes(''); setRepeat('1'); setSeriesStarted(false);
    setOpenedWith(JSON.stringify([sport, startTime, duration, intensity, '', '1']));
  };
  const day = (value: string, weekday = false) => calendarLabel(value, weekday ? { weekday: 'long' } : { month: 'short', day: 'numeric' });

  if (saved) return <Card style={styles.success}>
    <CheckCircle2 color={colors.success} size={32} />
    <AppText style={styles.successTitle}>{savedLabel}</AppText>
    <AppText tone="secondary">{saved.count > 1
      ? `Saved to your calendar every ${day(saved.first.scheduled_date, true)} from ${day(saved.first.scheduled_date)} to ${day(weeklyDates(saved.first.scheduled_date, saved.count).at(-1)!)}.`
      : `${existing ? 'Updated on' : 'Saved to'} your calendar for ${day(saved.first.scheduled_date)}.`}</AppText>
    <PrimaryButton onPress={close}>Back to calendar</PrimaryButton>
    {existing ? null : <SecondaryButton onPress={addAnother}>Add another</SecondaryButton>}
  </Card>;

  return <>
    {existing ? null : <AppText tone="secondary" style={styles.description}>Add a practice, game, or session you already have planned.</AppText>}
    <Card style={styles.fields}>
      <SelectionField label="Sport" value={sport} options={choices} onChange={setSport} disabled={busy} />
      <SelectionField label="Start time" value={startTime} options={times} onChange={setStartTime} wheel disabled={busy} />
      <SelectionField label="Duration" value={duration} options={durations} onChange={setDuration} wheel disabled={busy} />
      <SelectionField label="Intensity" value={intensity} options={intensityOptions} onChange={setIntensity} disabled={busy} last={Boolean(existing)} />
      {/* Once part of a series is saved, the length is fixed so a retry adds exactly the missing weeks. */}
      {existing ? null : <SelectionField label="Repeat" value={repeat} options={repeatOptions} onChange={setRepeat} disabled={busy || seriesStarted} last />}
    </Card>
    <AppText tone="secondary" style={styles.caption}>Start time uses your local timezone.</AppText>
    <AppText weight="medium" style={styles.notesTitle}>Notes <AppText tone="secondary">(optional)</AppText></AppText>
    <TextInput accessibilityLabel="Workout notes" placeholder="Anything useful to know about this session…" placeholderTextColor={colors.textTertiary}
      value={notes} onChangeText={setNotes} editable={!busy} multiline maxLength={4000} textAlignVertical="top"
      style={[styles.notes, { backgroundColor: colors.card, color: colors.text, borderColor: colors.controlBorder }]} />
    {error ? <View accessibilityLiveRegion="polite" style={styles.error}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {existing ? null : <AppText tone="secondary" style={styles.caption}>Try again with the same details. If you changed them, check your calendar first.</AppText>}
    </View> : null}
    <PrimaryButton loading={busy} onPress={() => void save()} style={styles.save}>{existing ? 'Save changes' : 'Save sports session'}</PrimaryButton>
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
  const { date, id } = useLocalSearchParams<{ date?: string | string[]; id?: string | string[] }>();
  const { colors, authSession } = useApp();
  const validDate = validScheduledDate(date);
  const editId = typeof id === 'string' && id ? id : null;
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
        <AppText style={styles.title}>{editId ? 'Edit sports session' : 'Add sports session'}</AppText>
        {validDate ? <AppText tone="secondary" style={styles.date}>{calendarLabel(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</AppText> : null}
        {confirmLeave ? <Card style={styles.leave}>
          <AppText accessibilityRole="alert" weight="medium">{editId ? 'Discard your changes?' : 'Discard this sports session?'}</AppText>
          <AppText tone="secondary" style={styles.caption}>{editId ? 'The saved session stays as it was.' : 'What you entered won’t be saved.'}</AppText>
          <SecondaryButton onPress={() => setConfirmLeave(false)}>Keep editing</SecondaryButton>
          <PrimaryButton destructive onPress={close}>Discard</PrimaryButton>
        </Card> : null}
        {!validDate || !userId ? <Card><AppText>{!validDate ? 'Select a day from the calendar to add a sports session.' : 'Sign in to save a sports session.'}</AppText></Card>
          : editId ? <SportsWorkoutEditor key={`${userId}:${editId}`} id={editId} userId={userId} onDirtyChange={setDirty} />
          : <SportsWorkoutForm key={`${userId}:${date}`} date={date} userId={userId} onDirtyChange={setDirty} />}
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
  successTitle: { fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
});
