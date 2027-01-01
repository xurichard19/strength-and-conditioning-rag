import { router, useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { ArrowLeft, CalendarDays, CheckCircle2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SelectionField } from '@/components/selection-field';
import { AppText, Card, PrimaryButton } from '@/components/ui';
import { fonts } from '@/design/tokens';
import { calendarLabel, calendarTime } from '@/lib/calendar';
import { errorMessage } from '@/lib/errors';
import { durationOptions, intensityOptions, sportsWorkoutInput, sportOptions, startTimeOptions, validScheduledDate } from '@/lib/sports-workout';
import { backendFor } from '@/services/api';
import type { SportsWorkout } from '@/services/backend';
import { useApp } from '@/state/app-context';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/week');
}

/** Keep one ID per form so retrying an uncertain save cannot create a duplicate workout. */
function SportsWorkoutForm({ date, userId }: { date: string; userId: string }) {
  const { colors, invalidateCalendar } = useApp();
  const [sport, setSport] = useState('boxing');
  const [startTime, setStartTime] = useState('09:00');
  const [duration, setDuration] = useState('60');
  const [intensity, setIntensity] = useState('moderate');
  const [notes, setNotes] = useState('');
  const [editingNotes, setEditingNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SportsWorkout | null>(null);
  const submitting = useRef(false);
  const submissionId = useRef<string | null>(null);

  const save = async () => {
    if (submitting.current || saved) return;
    submitting.current = true;
    setBusy(true); setError(null); Keyboard.dismiss();
    try {
      const input = sportsWorkoutInput(date, sport, startTime, duration, intensity, notes);
      submissionId.current ??= randomUUID();
      const result = await backendFor(userId).createSportsWorkout({ id: submissionId.current, ...input });
      setSaved(result);
    } catch (failure) {
      submitting.current = false;
      setError(errorMessage(failure, 'Could not save the sports workout.'));
    } finally {
      // A lost response may still mean a committed write; always refresh the calendar.
      invalidateCalendar(userId, date, date);
      setBusy(false);
    }
  };

  if (saved) {
    const time = [calendarTime(saved.start_time), saved.planned_duration_minutes != null ? `${saved.planned_duration_minutes} min` : null]
      .filter(Boolean).join(' · ');
    return <View style={styles.success} accessibilityLiveRegion="polite">
      <CheckCircle2 color={colors.success} size={36} strokeWidth={1.8} />
      <AppText accessibilityRole="header" weight="medium" style={styles.title}>Sports workout saved</AppText>
      <Card style={styles.receipt}>
        <AppText weight="medium" style={styles.sport}>{sportOptions.find(option => option.value === saved.sport)?.label ?? saved.sport}</AppText>
        <AppText tone="secondary" style={styles.detail}>{calendarLabel(saved.scheduled_date, { dateStyle: 'full' })}</AppText>
        {time ? <AppText tone="secondary" style={styles.detail}>{time}</AppText> : null}
      </Card>
      <PrimaryButton onPress={close}>Done</PrimaryButton>
    </View>;
  }

  return <>
    <View style={styles.intro}>
      <AppText accessibilityRole="header" weight="medium" style={styles.title}>Add sports workout</AppText>
      <View style={styles.date}>
        <CalendarDays color={colors.tintText} size={16} strokeWidth={1.8} />
        <AppText tone="secondary" style={styles.detail}>{calendarLabel(date, { dateStyle: 'full' })}</AppText>
      </View>
    </View>
    <Card style={styles.fields}>
      <SelectionField label="Sport" value={sport} options={sportOptions} onChange={setSport} disabled={busy} />
      <SelectionField label="Start time" value={startTime} options={startTimeOptions} onChange={setStartTime} wheel disabled={busy} />
      <SelectionField label="Duration" value={duration} options={durationOptions} onChange={setDuration} wheel disabled={busy} />
      <SelectionField label="Intensity" value={intensity} options={intensityOptions} onChange={setIntensity} disabled={busy} last />
    </Card>
    <AppText tone="secondary" style={styles.caption}>Times are local.</AppText>
    <View style={styles.notesGroup}>
      <AppText weight="medium">Notes <AppText tone="secondary" style={styles.detail}>(optional)</AppText></AppText>
      <TextInput accessibilityLabel="Workout notes" placeholder="Practice focus, drills or reminders" placeholderTextColor={colors.textTertiary}
        value={notes} onChangeText={setNotes} editable={!busy} multiline maxLength={4000} textAlignVertical="top"
        onFocus={() => setEditingNotes(true)} onBlur={() => setEditingNotes(false)}
        style={[styles.notes, { backgroundColor: colors.card, color: colors.text, borderColor: editingNotes ? colors.tint : colors.separator }]} />
    </View>
    {error ? <View accessibilityLiveRegion="polite" style={styles.error}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      <AppText tone="secondary" style={styles.caption}>Try again with the same details. If you changed them, check your calendar first.</AppText>
    </View> : null}
    <PrimaryButton loading={busy} onPress={() => void save()} style={styles.save}>Save sports workout</PrimaryButton>
  </>;
}

export default function SportsWorkoutScreen() {
  const { date } = useLocalSearchParams<{ date?: string | string[] }>();
  const { colors, authSession } = useApp();
  const validDate = validScheduledDate(date);
  const userId = authSession?.user.id;
  return <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={close} style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}>
          <ArrowLeft color={colors.textSecondary} size={19} strokeWidth={1.8} /><AppText tone="secondary" weight="medium" style={styles.detail}>Back</AppText>
        </Pressable>
        {!validDate || !userId ? <>
          <AppText accessibilityRole="header" weight="medium" style={styles.title}>Add sports workout</AppText>
          <Card><AppText>{!validDate ? 'Select a day from the calendar to add a workout.' : 'Sign in to save a sports workout.'}</AppText></Card>
        </> : <SportsWorkoutForm key={`${userId}:${date}`} date={date} userId={userId} />}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 88, gap: 12, width: '100%', maxWidth: 680, alignSelf: 'center' },
  back: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  intro: { gap: 8, marginBottom: 8 },
  title: { fontSize: 32, lineHeight: 38, letterSpacing: -1.1 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detail: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  fields: { paddingVertical: 0 },
  caption: { fontSize: 13, lineHeight: 18 },
  notesGroup: { gap: 8, marginTop: 4 },
  notes: { minHeight: 96, padding: 16, borderRadius: 16, borderWidth: 1, fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  save: { marginTop: 8 },
  error: { gap: 6 },
  success: { gap: 16, marginTop: 12 },
  receipt: { gap: 4 },
  sport: { fontSize: 19, lineHeight: 25, letterSpacing: -0.4 },
});
