import { router } from 'expo-router';
import { CalendarDays, Dumbbell, NotebookPen, SkipForward } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { announce, useAnnouncement } from '@/lib/a11y';
import { calendarLabel, type CalendarEntry } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { REBALANCE_DAYS, rebalanceWindow, skipReason, skipRequestKey } from '@/lib/skip-workout';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';
import { ActionSheet } from './action-sheet';
import { AppText, PrimaryButton, SecondaryButton } from './ui';

type Step = 'details' | 'skip' | 'retry';
type Adjustment = { deduplication_key: string; reason: string; effective_from: string; effective_through: string };

/** Show the full prescription already loaded with the calendar; record it as done or skipped, and optionally ask Arcel to rebalance. */
export function WorkoutDetails({ session, userId, onClose }: { session: CalendarEntry; userId: string; onClose: () => void }) {
  const { colors, invalidateCalendar } = useApp();
  const [step, setStep] = useState<Step>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error);
  // A skip that saved but whose rebalance request failed is retried with the same request key.
  const pendingAdjustment = useRef<Adjustment | null>(null);
  const exercises = session.exercises ?? [];
  const status = session.status.replaceAll('_', ' ');
  const done = session.status === 'completed';
  const skipped = session.status === 'skipped';
  const started = session.status === 'in_progress';
  const openLogger = () => { onClose(); router.push({ pathname: '/log/[id]', params: { id: session.id } }); };

  async function requestAdjustment(adjustment: Adjustment) {
    pendingAdjustment.current = adjustment;
    await backendFor(userId).requestPlanningAdjustment(adjustment);
    pendingAdjustment.current = null;
  }

  // Results need the current revision, so read it fresh for every save; a stale one is a conflict.
  const setStatus = async (next: 'completed' | 'planned' | 'skipped', rebalance = false) => {
    if (busy) return;
    setBusy(true); setError(null);
    let saved = false;
    try {
      const api = backendFor(userId);
      const result = await api.saveWorkoutStatus(session.id, await api.getWorkoutRevision(session.id), next);
      saved = true;
      if (rebalance) {
        const window = rebalanceWindow(todayIso(), (await api.getPlanningSchedule())?.horizon_end);
        if (window) {
          await requestAdjustment({ deduplication_key: skipRequestKey(session.id, result.revision), reason: skipReason(session.title, session.date),
            effective_from: window.from, effective_through: window.through });
          announce('Workout skipped. Arcel is rebalancing your week.');
        } else announce('Workout skipped. There are no later planned days to rebalance yet.');
      } else announce(next === 'completed' ? 'Workout marked as done.' : next === 'skipped' ? 'Workout skipped.'
        : skipped ? 'Skip undone. The workout is back on your plan.' : 'Workout marked as not done.');
      onClose();
    } catch (failure) {
      if (saved) {
        // The skip itself stands; only the rebalance request needs another try.
        setStep('retry');
        setError(errorMessage(failure, 'Arcel couldn’t start rebalancing your week.'));
      } else setError(errorMessage(failure, 'Could not update this workout.'));
      setBusy(false);
    } finally {
      invalidateCalendar(userId, session.date, session.date);
    }
  };

  const retry = async () => {
    const adjustment = pendingAdjustment.current;
    if (busy || !adjustment) return;
    setBusy(true); setError(null);
    try {
      await requestAdjustment(adjustment);
      announce('Arcel is rebalancing your week.');
      onClose();
    } catch (failure) {
      setError(errorMessage(failure, 'Arcel couldn’t start rebalancing your week.'));
      setBusy(false);
    }
  };

  if (step === 'skip') return <ActionSheet title="Skip this workout?" onClose={() => { if (!busy) onClose(); }}>
    <View style={styles.actions}>
      <AppText tone="secondary" style={styles.detail}>
        Arcel can rearrange the next {REBALANCE_DAYS} days around the missed {session.title.toLowerCase()} workout, keeping your recovery in mind. Workouts you’ve already done stay as they are.
      </AppText>
      {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      <PrimaryButton loading={busy} disabled={busy} onPress={() => void setStatus('skipped', true)}>Skip and rebalance my week</PrimaryButton>
      <SecondaryButton disabled={busy} onPress={() => void setStatus('skipped')}>Just skip it</SecondaryButton>
      <SecondaryButton disabled={busy} onPress={() => { setError(null); setStep('details'); }}>Cancel</SecondaryButton>
    </View>
  </ActionSheet>;

  if (step === 'retry') return <ActionSheet title="Workout skipped" onClose={() => { if (!busy) onClose(); }}>
    <View style={styles.actions}>
      <AppText tone="secondary" style={styles.detail}>Your workout is marked as skipped. Arcel hasn’t rearranged the rest of your week yet.</AppText>
      {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      <PrimaryButton loading={busy} disabled={busy} onPress={() => void retry()}>Try rebalancing again</PrimaryButton>
      <SecondaryButton disabled={busy} onPress={onClose}>Leave my week as it is</SecondaryButton>
    </View>
  </ActionSheet>;

  return <ActionSheet title={session.title} onClose={onClose}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.summary}>
        <View style={styles.summaryRow}>
          <View style={[styles.icon, { backgroundColor: colors.fill }]}><Dumbbell color={colors.strength} size={20} strokeWidth={1.6} /></View>
          <AppText tone="secondary" weight="medium" style={styles.eyebrow}>WORKOUT</AppText>
          <View style={[styles.statusDot, { backgroundColor: done ? colors.success : colors.textSecondary }]} />
          <AppText tone="secondary" style={styles.status}>{status.charAt(0).toUpperCase() + status.slice(1)}</AppText>
        </View>
        <View style={styles.date}>
          <CalendarDays color={colors.textSecondary} size={15} strokeWidth={1.8} />
          <AppText selectable tone="secondary" style={styles.detail}>{calendarLabel(session.date, { dateStyle: 'full' })}</AppText>
        </View>
      </View>
      {session.notes ? <View style={[styles.notes, { backgroundColor: colors.fill }]}>
        <AppText tone="secondary" weight="medium" style={styles.eyebrow}>WORKOUT NOTES</AppText>
        <AppText selectable style={styles.noteText}>{session.notes}</AppText>
      </View> : null}
      <View style={styles.sectionHeading}>
        <AppText weight="medium" style={styles.sectionTitle}>Exercises</AppText>
        <AppText tone="secondary" style={styles.count}>{exercises.length}</AppText>
      </View>
      {exercises.length ? exercises.map((exercise, index) => <View key={exercise.id}
        style={[styles.exercise, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator, paddingTop: 22 }]}>
        <View style={[styles.number, { backgroundColor: colors.fill }]}>
          <AppText weight="medium" style={[styles.numberText, { color: colors.strength }]}>{String(index + 1).padStart(2, '0')}</AppText>
        </View>
        <View style={styles.exerciseBody}>
          <AppText selectable weight="medium" style={styles.exerciseTitle}>{exercise.name}</AppText>
          {exercise.prescriptions.length ? exercise.prescriptions.map((target, setIndex) =>
            <AppText selectable key={setIndex} tone="secondary" style={styles.detail}>{target}</AppText>)
            : <AppText tone="secondary" style={styles.detail}>No set targets provided.</AppText>}
          {exercise.logged ? <AppText selectable style={[styles.detail, { color: colors.success }]}>Logged: {exercise.logged}</AppText> : null}
          {exercise.notes ? <AppText selectable tone="secondary" style={styles.exerciseNote}>{exercise.notes}</AppText> : null}
        </View>
      </View>) : <AppText tone="secondary" style={styles.detail}>No exercises provided.</AppText>}
    </ScrollView>
    <View style={styles.actions}>
      {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      {done ? <>
          <SecondaryButton icon={NotebookPen} disabled={busy} onPress={openLogger}>Edit logged sets</SecondaryButton>
          <SecondaryButton loading={busy} onPress={() => void setStatus('planned')}>Mark as not done</SecondaryButton>
        </>
        : skipped ? <SecondaryButton loading={busy} accessibilityHint="Puts it back on your plan as planned" onPress={() => void setStatus('planned')}>Undo skip</SecondaryButton>
        : <>
          <PrimaryButton disabled={busy} accessibilityHint="Opens the set-by-set log, pre-filled with today’s targets" onPress={openLogger}>
            {started ? 'Continue workout' : 'Start workout'}
          </PrimaryButton>
          <SecondaryButton loading={busy} accessibilityHint="Records it as done without logging sets" onPress={() => void setStatus('completed')}>Mark as done</SecondaryButton>
          <SecondaryButton icon={SkipForward} disabled={busy} accessibilityHint="Asks whether Arcel should rebalance your week"
            onPress={() => { setError(null); setStep('skip'); }}>Skip this workout</SecondaryButton>
        </>}
    </View>
  </ActionSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  content: { gap: 22, paddingTop: 10, paddingBottom: 24 },
  summary: { gap: 14 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, fontSize: 11, lineHeight: 16, letterSpacing: 1.1 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  status: { fontSize: 12, lineHeight: 18 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  notes: { borderRadius: 14, padding: 16, gap: 8 },
  noteText: { fontSize: 14, lineHeight: 22 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sectionTitle: { flex: 1, fontSize: 18, lineHeight: 24, letterSpacing: -0.3 },
  count: { fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums'] },
  exercise: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  number: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },
  exerciseBody: { flex: 1, gap: 7 },
  exerciseTitle: { fontSize: 17, lineHeight: 24, letterSpacing: -0.2 },
  detail: { fontSize: 14, lineHeight: 22 },
  exerciseNote: { fontSize: 13, lineHeight: 21, marginTop: 2 },
  actions: { gap: 10, paddingTop: 12, paddingBottom: 8 },
});
