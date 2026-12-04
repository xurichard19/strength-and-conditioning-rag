import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Circle, Clock3, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card, ChoiceChip, PrimaryButton, SecondaryButton } from '@/components/ui';
import { eyebrow, radius, space, touch, typography, weights } from '@/design/tokens';
import { announce, useAnnouncement } from '@/lib/a11y';
import { errorMessage } from '@/lib/errors';
import {
  applyDraft, currentExercise, draftOf, logFromWorkout, parseNumber, resultsPayload, setCounts,
  type Field, type LogExercise, type LogSet,
} from '@/lib/workout-log';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';

const draftKey = (userId: string, workoutId: string) => `arcel.log.${userId}.${workoutId}`;
const rpeOptions = [6, 7, 8, 9, 10];

type Loaded = { title: string; date: string; log: LogExercise[] };
type Confirm = null | 'finish' | 'leave';

/** Log a real workout set by set. Sets arrive pre-filled from their targets; ticking one is the whole job when it went to plan. */
export default function LogWorkoutScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, authSession, invalidateCalendar } = useApp();
  const userId = authSession?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  useAnnouncement(saveError);
  const pending = useRef(false);

  useEffect(() => {
    if (!userId || !id) return;
    let current = true;
    const api = backendFor(userId);
    void Promise.all([api.getWorkout(id), AsyncStorage.getItem(draftKey(userId, id)).catch(() => null)]).then(([response, draft]) => {
      if (!current) return;
      let saved: Record<string, LogSet> | null = null;
      try { saved = draft ? JSON.parse(draft) as Record<string, LogSet> : null; } catch { saved = null; }
      const log = applyDraft(logFromWorkout(response.workout), saved);
      setLoaded({ title: response.workout.name, date: response.workout.scheduled_date, log });
      setOpen(currentExercise(log) ?? log[0]?.id ?? null);
      setTouched(Boolean(saved));
    }).catch(failure => { if (current) setLoadError(errorMessage(failure, 'Could not load this workout.')); });
    return () => { current = false; };
  }, [userId, id, attempt]);

  // Every change is kept on this phone first, so a dead zone in the gym never loses a set.
  function update(next: LogExercise[]) {
    if (!loaded || !userId) return;
    setLoaded({ ...loaded, log: next }); setTouched(true);
    void AsyncStorage.setItem(draftKey(userId, id), JSON.stringify(draftOf(next))).catch(() => undefined);
  }
  function changeSet(exerciseId: string, setId: string, change: Partial<LogSet>) {
    if (!loaded) return;
    const next = loaded.log.map(exercise => exercise.id !== exerciseId ? exercise
      : { ...exercise, sets: exercise.sets.map(set => set.id === setId ? { ...set, ...change } : set) });
    update(next);
    // Finishing an exercise's last set moves straight on to the next one.
    if (change.done) {
      void Haptics.selectionAsync().catch(() => undefined);
      const finished = next.find(exercise => exercise.id === exerciseId)?.sets.every(set => set.done);
      if (finished) setOpen(currentExercise(next) ?? exerciseId);
    }
  }
  function setEffort(exerciseId: string, rpe: number) {
    if (!loaded) return;
    // Effort describes the hardest, final set of the exercise.
    update(loaded.log.map(exercise => {
      if (exercise.id !== exerciseId) return exercise;
      const last = exercise.sets.findLastIndex(set => set.done);
      return { ...exercise, sets: exercise.sets.map((set, index) => index === last ? { ...set, rpe: set.rpe === rpe ? null : rpe } : set) };
    }));
  }

  async function save(finishing: boolean) {
    if (!loaded || !userId || pending.current) return;
    pending.current = true; setSaving(true); setSaveError(null);
    try {
      const api = backendFor(userId);
      const { revision } = await api.getWorkout(id);
      await api.saveWorkoutResults(id, revision ?? 0, finishing ? 'completed' : 'in_progress', resultsPayload(loaded.log, finishing));
      await AsyncStorage.removeItem(draftKey(userId, id)).catch(() => undefined);
      if (finishing) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      announce(finishing ? 'Workout saved. Nice work.' : 'Progress saved. Pick up where you left off from Today.');
      router.back();
    } catch (failure) {
      pending.current = false; setSaving(false); setConfirm(null);
      setSaveError(`${errorMessage(failure, 'Could not save this workout.')} Your sets are kept on this phone; try again when you have signal.`);
    } finally {
      invalidateCalendar(userId, loaded.date, loaded.date);
    }
  }

  const counts = loaded ? setCounts(loaded.log) : { done: 0, total: 0 };
  const leave = () => { if (saving) return; if (touched && counts.done) setConfirm('leave'); else router.back(); };
  const leaveRef = useRef(leave);
  useEffect(() => { leaveRef.current = leave; });
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => { leaveRef.current(); return true; });
    return () => listener.remove();
  }, []);
  const finish = () => { if (counts.done < counts.total) setConfirm('finish'); else void save(true); };

  return <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
    <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { borderBottomColor: colors.separator }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close workout" onPress={leave} style={styles.close}><X color={colors.text} size={23} /></Pressable>
        <View style={styles.grow}>
          <AppText weight="medium" numberOfLines={1} style={styles.headerTitle}>{loaded?.title ?? 'Workout'}</AppText>
          <AppText tone="secondary" style={styles.headerSub}>{`${counts.done} of ${counts.total} sets done`}</AppText>
        </View>
        <Timer />
      </View>
      <View style={[styles.progress, { backgroundColor: colors.fillStrong }]}>
        <View style={[styles.progressFill, { backgroundColor: colors.success, width: `${counts.total ? (counts.done / counts.total) * 100 : 0}%` }]} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {loadError ? <Card style={styles.gap}>
          <AppText style={{ color: colors.danger }}>{loadError}</AppText>
          <SecondaryButton onPress={() => { setLoadError(null); setAttempt(value => value + 1); }}>Retry</SecondaryButton>
        </Card> : null}
        {!loaded && !loadError ? <AppText tone="secondary">Loading your workout…</AppText> : null}
        {loaded?.log.map((exercise, index) => <ExerciseCard key={exercise.id} exercise={exercise} index={index}
          expanded={open === exercise.id} onToggle={() => setOpen(current => current === exercise.id ? null : exercise.id)}
          onChange={(setId, change) => changeSet(exercise.id, setId, change)} onEffort={rpe => setEffort(exercise.id, rpe)} />)}
        {loaded && !loaded.log.length ? <AppText tone="secondary">This workout has no exercises to log.</AppText> : null}
        {saveError ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</AppText> : null}
        {loaded ? confirm === 'finish' ? <Card style={styles.gap}>
          <AppText weight="medium">{`Finish with ${counts.total - counts.done} ${counts.total - counts.done === 1 ? 'set' : 'sets'} not done?`}</AppText>
          <AppText tone="secondary" style={styles.body}>They’ll be saved as skipped, so Arcel can plan around them.</AppText>
          <PrimaryButton loading={saving} disabled={saving} onPress={() => void save(true)}>Finish workout</PrimaryButton>
          <SecondaryButton disabled={saving} onPress={() => setConfirm(null)}>Keep going</SecondaryButton>
        </Card> : confirm === 'leave' ? <Card style={styles.gap}>
          <AppText weight="medium">Leave this workout?</AppText>
          <AppText tone="secondary" style={styles.body}>Save what you’ve done and finish it later, or discard today’s sets.</AppText>
          <PrimaryButton loading={saving} disabled={saving} onPress={() => void save(false)}>Save and finish later</PrimaryButton>
          <SecondaryButton disabled={saving} onPress={() => setConfirm(null)}>Keep logging</SecondaryButton>
          <SecondaryButton destructive disabled={saving} onPress={() => {
            if (userId) void AsyncStorage.removeItem(draftKey(userId, id)).catch(() => undefined);
            router.back();
          }}>Discard sets</SecondaryButton>
        </Card> : <PrimaryButton loading={saving} disabled={saving || !counts.total} onPress={finish}>
          {`Finish workout (${counts.done}/${counts.total})`}
        </PrimaryButton> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function Timer() {
  const { colors } = useApp();
  const [started] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = () => setSeconds(Math.floor((Date.now() - started) / 1000));
    const timer = setInterval(tick, 1000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') tick(); });
    return () => { clearInterval(timer); listener.remove(); };
  }, [started]);
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return <View accessibilityLabel={`Elapsed ${Math.floor(seconds / 60)} minutes`} style={[styles.timer, { borderColor: colors.separator }]}>
    <Clock3 color={colors.textSecondary} size={14} /><AppText weight="medium" style={styles.timerText}>{time}</AppText>
  </View>;
}

const fieldLabel = (field: Field, exercise: LogExercise) => ({
  weight: exercise.weightUnit, reps: exercise.perSide ? 'reps / side' : 'reps', seconds: 'seconds', distance: exercise.distanceUnit,
})[field];

function ExerciseCard({ exercise, index, expanded, onToggle, onChange, onEffort }: {
  exercise: LogExercise; index: number; expanded: boolean; onToggle: () => void;
  onChange: (setId: string, change: Partial<LogSet>) => void; onEffort: (rpe: number) => void;
}) {
  const { colors } = useApp();
  const done = exercise.sets.filter(set => set.done).length;
  const allDone = exercise.sets.length > 0 && done === exercise.sets.length;
  const fields = exercise.sets[0]?.fields ?? ['reps'];
  const lastRpe = exercise.sets.filter(set => set.done).at(-1)?.rpe ?? null;
  return <Card>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${exercise.name}, ${done} of ${exercise.sets.length} sets done`}
      onPress={onToggle} style={styles.exerciseHeader}>
      <View style={[styles.number, { backgroundColor: colors.fill }]}>
        {allDone ? <Check color={colors.success} size={16} /> : <AppText tone="secondary" style={styles.numberText}>{String(index + 1).padStart(2, '0')}</AppText>}
      </View>
      <View style={styles.grow}>
        <AppText weight="medium" style={styles.exerciseTitle}>{exercise.name}</AppText>
        <AppText tone="secondary" style={styles.caption}>{`${done} of ${exercise.sets.length} sets`}</AppText>
      </View>
      {expanded ? <ChevronUp color={colors.textTertiary} size={20} /> : <ChevronDown color={colors.textTertiary} size={20} />}
    </Pressable>
    {expanded ? <View style={styles.expanded}>
      <View style={styles.setRow}>
        <AppText tone="secondary" style={styles.setNumber}>Set</AppText>
        {fields.map(field => <AppText key={field} tone="secondary" style={styles.heading}>{fieldLabel(field, exercise)}</AppText>)}
        <View style={styles.tickSpace} />
      </View>
      {exercise.sets.map((set, setIndex) => <View key={set.id} style={styles.setRow}>
        <AppText weight="medium" style={styles.setNumber}>{setIndex + 1}</AppText>
        {set.fields.map(field => <NumberInput key={field} integer={field === 'reps' || field === 'seconds'} value={set[field]}
          label={`${exercise.name}, set ${setIndex + 1}, ${fieldLabel(field, exercise)}`} onChange={value => onChange(set.id, { [field]: value })} />)}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: set.done }}
          accessibilityLabel={`Set ${setIndex + 1} done`} onPress={() => onChange(set.id, { done: !set.done })}
          style={[styles.tick, { backgroundColor: set.done ? colors.tintSoft : colors.fill }]}>
          {set.done ? <Check color={colors.success} size={21} /> : <Circle color={colors.textTertiary} size={18} />}
        </Pressable>
      </View>)}
      {done ? <View style={styles.effort}>
        <AppText weight="medium" style={styles.caption}>How hard was the last set? (RPE, optional)</AppText>
        <View style={styles.chips}>{rpeOptions.map(value => <ChoiceChip key={value} label={String(value)} selected={lastRpe === value}
          onPress={() => onEffort(value)} style={styles.chip} />)}</View>
        <AppText tone="secondary" style={styles.caption}>10 = nothing left · 8 = two reps left · 6 = four or more left</AppText>
      </View> : null}
    </View> : null}
  </Card>;
}

function NumberInput({ label, value, integer, onChange }: { label: string; value: number | null; integer: boolean; onChange: (value: number | null) => void }) {
  const { colors } = useApp();
  const [text, setText] = useState(value == null ? '' : String(value));
  return <TextInput accessibilityLabel={label} keyboardType={integer ? 'number-pad' : 'decimal-pad'} selectTextOnFocus value={text}
    onChangeText={next => { setText(next); onChange(parseNumber(next, integer)); }}
    style={[styles.input, { color: colors.text, backgroundColor: colors.background, borderColor: colors.controlBorder }]} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { minHeight: 72, paddingHorizontal: space.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  close: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  headerTitle: typography.heading,
  headerSub: { ...typography.caption, marginTop: 2 },
  timer: { minHeight: 32, borderRadius: radius.capsule, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md },
  timerText: { ...typography.caption, fontVariant: ['tabular-nums'] },
  progress: { height: 3 },
  progressFill: { height: 3 },
  content: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md, width: '100%', maxWidth: 680, alignSelf: 'center' },
  gap: { gap: space.md },
  body: typography.body,
  expanded: { paddingTop: space.md },
  exerciseHeader: { minHeight: touch.control, flexDirection: 'row', alignItems: 'center', gap: space.md },
  number: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  numberText: { ...typography.caption, fontVariant: ['tabular-nums'] },
  exerciseTitle: typography.body,
  caption: typography.caption,
  setRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  setNumber: { ...typography.caption, width: space.xl, textAlign: 'center' },
  heading: { ...eyebrow, flex: 1, textAlign: 'center' },
  tickSpace: { width: 52 },
  input: { ...typography.heading, flex: 1, minWidth: 0, height: touch.control, borderRadius: radius.segment, borderWidth: StyleSheet.hairlineWidth,
    textAlign: 'center', fontFamily: weights.medium, fontVariant: ['tabular-nums'] },
  tick: { width: 52, height: touch.control, borderRadius: radius.segment, alignItems: 'center', justifyContent: 'center' },
  effort: { gap: space.sm, marginTop: space.sm },
  chips: { flexDirection: 'row', gap: space.sm },
  chip: { flex: 1, minHeight: touch.min },
});
