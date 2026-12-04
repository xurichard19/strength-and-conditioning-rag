import { router } from 'expo-router';
import { ArrowLeft, ChevronRight, Clock3, History, Layers3 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ActionSheet } from '@/components/action-sheet';
import { AppText, Card, PrimaryButton, Screen, SecondaryButton } from '@/components/ui';
import { announce } from '@/lib/a11y';
import { calendarLabel, calendarSnapshot, shiftDays, type CalendarEntry, type CalendarSnapshot } from '@/lib/calendar';
import { errorMessage } from '@/lib/errors';
import { backendFor } from '@/services/api';
import type { CalendarWorkout, PlanningChange, PlanningChangePreview, PlanningJob, PlanningSchedule } from '@/services/backend';
import { useApp } from '@/state/app-context';
import { usePlanningManager } from '@/state/use-planning-manager';

const day = (date: string) => calendarLabel(date, { month: 'short', day: 'numeric' });
const timestamp = (date: string) => new Date(date).toLocaleString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const reasons: Record<string, string> = {
  'scheduled refresh': 'Your regular plan update',
  'sport schedule changed': 'Your sports schedule changed',
  'onboarding answers changed': 'Your training preferences changed',
};
const changeLabels = { applied: 'Applied', undone: 'Undone', discarded: 'Discarded' };
const changeKind = (change: PlanningChange) => change.kind === 'adjustment' ? 'Plan adjustment'
  : change.horizon_end_before ? 'New weeks added' : 'First plan';
const changeTitle = (change: PlanningChange) => change.kind === 'adjustment' ? 'Your plan, adjusted.'
  : change.horizon_end_before ? 'More training, planned.' : 'Your starting point.';

function JobCard({ job }: { job: PlanningJob }) {
  const { colors } = useApp();
  const running = job.status === 'running';
  return <Card style={styles.stack}>
    <View style={styles.row}>
      {running ? <ActivityIndicator color={colors.tintText} /> : <Clock3 size={19} color={colors.tintText} />}
      <AppText weight="medium" style={styles.grow}>{running ? 'Updating your plan' : 'Update queued'}</AppText>
      <AppText tone="tint" style={styles.caption}>{running ? 'In progress' : 'Queued'}</AppText>
    </View>
    <AppText tone="secondary" style={styles.body}>{reasons[job.reason] ?? job.reason}</AppText>
    {job.scheduled_for && !running ? <AppText tone="secondary" style={styles.caption}>
      Scheduled for {timestamp(job.scheduled_for)}
    </AppText> : null}
  </Card>;
}

/** Read counts from saved calendar entries, never the illustrative copy in the mockup. */
function PlanOverview({ schedule, calendar, checkedAt, compact = false }: {
  schedule: PlanningSchedule; calendar: CalendarSnapshot | null; checkedAt: number; compact?: boolean;
}) {
  const { colors } = useApp();
  const [week, setWeek] = useState(0);
  const end = schedule.horizon_end;
  const days = Math.min(schedule.horizon_days, 31);
  const start = end ? shiftDays(end, 1 - days) : null;
  const weeks = Math.ceil(days / 7);
  const selected = Math.min(week, weeks - 1);
  const from = start ? shiftDays(start, selected * 7) : null;
  const through = from && end ? [shiftDays(from, 6), end].sort()[0] : null;
  const entries = calendar?.entries.filter(entry => from && through && entry.date >= from && entry.date <= through) ?? [];
  const workouts = entries.filter(entry => entry.kind === 'workout');
  const sports = entries.filter(entry => entry.kind === 'sport');
  const sportNames = [...new Set(sports.map(entry => entry.title))].join(', ');
  const today = new Date(checkedAt - new Date(checkedAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const expired = Boolean(end && end < today);
  const due = Date.parse(schedule.next_refresh_at) <= checkedAt;
  const cadence = schedule.refresh_interval_days === 7 ? 'new weeks added weekly' : `new weeks added every ${schedule.refresh_interval_days} days`;
  return <Card style={[styles.hero, { backgroundColor: colors.tintSoft, borderColor: colors.tintSoft }]}>
    <View style={styles.between}>
      <AppText tone="tint" weight="medium" style={styles.eyebrow}>{expired ? 'PLAN FINISHED' : 'YOUR TRAINING PLAN'}</AppText>
      <Layers3 size={19} color={colors.tintText} strokeWidth={1.5} />
    </View>
    <AppText style={compact ? styles.heading : styles.heroTitle}>{expired ? 'Your next weeks are on the way.' : 'Training, with room to adapt.'}</AppText>
    <AppText>{end ? `Planned through ${calendarLabel(end, { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Your first plan has not been published yet.'}</AppText>
    <AppText tone="secondary" style={styles.caption}>{schedule.horizon_days % 7 === 0 ? `${schedule.horizon_days / 7} weeks` : `${schedule.horizon_days} days`} · {cadence}</AppText>
    {!compact && from && through ? <>
      <View style={[styles.weekPicker, { backgroundColor: colors.card }]}>
        {Array.from({ length: weeks }, (_, index) => <Pressable key={index} accessibilityRole="button"
          accessibilityLabel={`Plan week ${index + 1}`} accessibilityState={{ selected: index === selected }}
          onPress={() => setWeek(index)} style={[styles.week, index === selected && { backgroundColor: colors.tintSoft }]}>
          <AppText tone={index === selected ? 'tint' : 'secondary'} weight="medium" style={styles.caption}>Week {index + 1}</AppText>
        </Pressable>)}
      </View>
      <View accessibilityLiveRegion="polite" style={styles.stack}>
        <AppText weight="medium" style={styles.body}>{day(from)} – {day(through)}</AppText>
        {calendar ? <>
          <AppText style={styles.body}>{workouts.length} {workouts.length === 1 ? 'workout' : 'workouts'} · {sports.length} sports {sports.length === 1 ? 'session' : 'sessions'}</AppText>
          {sportNames ? <AppText tone="secondary" style={styles.body}>{sportNames} on your schedule.</AppText> : null}
        </> : <AppText tone="secondary" style={styles.body}>Week summary unavailable.</AppText>}
      </View>
    </> : null}
    {/* Arcel adds weeks on its own, so an overdue update says it's coming rather than naming a chore. */}
    {!compact ? <View style={[styles.footer, { borderTopColor: colors.controlBorder }]}>
      {due ? <AppText tone="secondary" style={styles.caption}>Your next weeks are on the way. Pull down to check for them.</AppText> : <>
        <AppText tone="secondary" style={styles.caption}>Next weeks added</AppText>
        <AppText weight="medium" style={styles.caption}>{new Date(schedule.next_refresh_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</AppText>
      </>}
    </View> : null}
  </Card>;
}

function ChangeCard({ change, onPress }: { change: PlanningChange; onPress: () => void }) {
  const { colors } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={`View plan update ${change.revision}. ${changeKind(change)}. ${changeLabels[change.status]}. ${reasons[change.reason] ?? change.reason}. ${calendarLabel(change.effective_from, { dateStyle: 'long' })} to ${calendarLabel(change.effective_through, { dateStyle: 'long' })}.`}
    onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={styles.stack}>
      <View style={styles.between}>
        <AppText tone="tint" weight="medium" style={styles.eyebrow}>{changeKind(change).toUpperCase()}</AppText>
        <AppText tone="secondary" style={styles.caption}>{changeLabels[change.status]}</AppText>
      </View>
      <AppText weight="medium" style={styles.heading}>{changeTitle(change)}</AppText>
      <AppText tone="secondary" style={styles.body}>{reasons[change.reason] ?? change.reason}</AppText>
      <AppText style={styles.body}>{day(change.effective_from)} – {day(change.effective_through)}</AppText>
      <View style={[styles.footer, { borderTopColor: colors.separator }]}>
        <AppText tone="tint" weight="medium" style={styles.caption}>See what changed</AppText>
        <ChevronRight size={17} color={colors.textSecondary} />
      </View>
    </Card>
  </Pressable>;
}

type PlanEdit = { kind: 'added' | 'removed' | 'changed'; before?: CalendarEntry; after?: CalendarEntry };
const editLabels = { added: 'Added', removed: 'Removed', changed: 'Changed' };

/** Pair the before and after workouts into one list of edits: same day first, then any left over in date order (a move). */
export function planEdits(before: CalendarWorkout[], after: CalendarWorkout[]): PlanEdit[] {
  // Preserve historical prescriptions even when a workout is now superseded.
  const entries = (workouts: CalendarWorkout[]) => calendarSnapshot({
    workouts: workouts.map(workout => ({ ...workout, superseded_at: null })), sports_workouts: [], revision: null }).entries;
  const old = entries(before); const next = entries(after);
  const edits: PlanEdit[] = [];
  for (const entry of next) {
    const index = old.findIndex(previous => previous.date === entry.date);
    if (index >= 0) edits.push({ kind: 'changed', before: old.splice(index, 1)[0], after: entry });
    else edits.push({ kind: 'added', after: entry });
  }
  const added = edits.filter(edit => edit.kind === 'added');
  if (added.length && added.length === old.length) {
    added.forEach((edit, index) => Object.assign(edit, { kind: 'changed', before: old[index] }));
    old.length = 0;
  }
  edits.push(...old.map(entry => ({ kind: 'removed' as const, before: entry })));
  return edits.sort((a, b) => (a.after ?? a.before)!.date.localeCompare((b.after ?? b.before)!.date));
}

/** One list of what this update changed, rather than two lists to compare by eye. */
function PlanEdits({ before, after }: { before: CalendarWorkout[]; after: CalendarWorkout[] }) {
  const { colors } = useApp();
  const edits = planEdits(before, after);
  if (!edits.length) return <AppText tone="secondary" style={styles.body}>No workouts changed in this update.</AppText>;
  return <View style={styles.stack}>{edits.map(edit => {
    const shown = (edit.after ?? edit.before)!;
    const previous = edit.kind === 'changed' ? edit.before! : undefined;
    const was = (name: string) => previous?.exercises?.find(exercise => exercise.name === name)?.prescriptions;
    const dropped = previous?.exercises?.filter(exercise => !shown.exercises?.some(current => current.name === exercise.name)) ?? [];
    return <View key={`${edit.kind}:${shown.id}`} style={[styles.detailWorkout, { borderColor: colors.separator }]}>
      <AppText tone={edit.kind === 'removed' ? 'secondary' : 'tint'} weight="medium" style={styles.eyebrow}>
        {editLabels[edit.kind].toUpperCase()} · {calendarLabel(shown.date, { weekday: 'short', month: 'short', day: 'numeric' })}
      </AppText>
      <AppText weight="medium" style={edit.kind === 'removed' && styles.removed}>{shown.title}</AppText>
      {previous && previous.date !== shown.date ? <AppText tone="secondary" style={styles.caption}>Moved from {calendarLabel(previous.date, { weekday: 'short', month: 'short', day: 'numeric' })}</AppText> : null}
      {previous && previous.title !== shown.title ? <AppText tone="secondary" style={styles.caption}>Was {previous.title}</AppText> : null}
      {edit.kind !== 'removed' && shown.notes ? <AppText tone="secondary" style={styles.body}>{shown.notes}</AppText> : null}
      {edit.kind !== 'removed' ? shown.exercises?.map(exercise => {
        const earlier = was(exercise.name);
        const same = earlier && earlier.join('|') === exercise.prescriptions.join('|');
        return <View key={exercise.id} style={styles.exercise}>
          <AppText weight="medium" style={styles.body}>{exercise.name}{previous && !earlier ? ' (new)' : ''}</AppText>
          {exercise.prescriptions.map((target, index) => <AppText key={index} tone="secondary" style={styles.caption}>{target}</AppText>)}
          {earlier && !same ? <AppText tone="secondary" style={styles.caption}>Was {earlier.join('; ')}</AppText> : null}
          {exercise.notes ? <AppText tone="secondary" style={styles.caption}>{exercise.notes}</AppText> : null}
        </View>;
      }) : null}
      {dropped.map(exercise => <AppText key={exercise.id} tone="secondary" style={[styles.caption, styles.removed]}>{exercise.name}</AppText>)}
    </View>;
  })}</View>;
}

/** Keep one preview cached; ignore requests after closing, switching accounts, or unmounting. */
function ChangeDetails({ change, userId, visible, canUndo, onClose, onUndone }: {
  change: PlanningChange; userId: string; visible: boolean; canUndo: boolean; onClose: () => void; onUndone: (revision: number) => void;
}) {
  const { colors, invalidateCalendar } = useApp();
  const [preview, setPreview] = useState<PlanningChangePreview | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undo = async () => {
    if (!preview || undoing) return;
    setUndoing(true); setUndoError(null);
    try {
      const { revision } = await backendFor(userId).undoPlanningChange(change.id, preview.revision ?? 0);
      announce('Update undone. Your plan is back to how it was.');
      onUndone(revision);
    } catch (failure) {
      setUndoError(errorMessage(failure, 'Could not undo this update.'));
    } finally {
      setUndoing(false);
      invalidateCalendar(userId, change.effective_from, change.effective_through);
    }
  };
  useEffect(() => {
    if (!visible || preview) return;
    let current = true;
    void backendFor(userId).getPlanningChange(change.id).then(value => {
      if (current) setPreview(value);
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [change.id, userId, visible, attempt, preview]);
  if (!visible) return null;
  return <ActionSheet title={changeKind(change)} onClose={() => { setError(false); onClose(); }}>
    <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent}>
      <AppText tone="secondary" style={styles.caption}>{changeLabels[change.status]} · {timestamp(change.created_at)}</AppText>
      <AppText>{reasons[change.reason] ?? change.reason}</AppText>
      <AppText tone="secondary" style={styles.body}>Only workouts affected by this update are shown. This is a historical record, not the full current plan.</AppText>
      {error ? <>
        <AppText tone="secondary">Could not load this update.</AppText>
        <SecondaryButton onPress={() => { setError(false); setAttempt(value => value + 1); }}>Retry details</SecondaryButton>
      </> : !preview ? <ActivityIndicator accessibilityLabel="Loading plan details" color={colors.tintText} /> : <>
        <PlanEdits before={preview.before} after={preview.after} />
        {canUndo && change.status === 'applied' ? confirming ? <View accessibilityRole="alert" style={styles.stack}>
          <AppText weight="medium">Undo this update?</AppText>
          <AppText tone="secondary" style={styles.body}>Your plan goes back to how it was before it.</AppText>
          {undoError ? <AppText accessibilityRole="alert" style={[styles.body, { color: colors.danger }]}>{undoError}</AppText> : null}
          <PrimaryButton destructive loading={undoing} onPress={() => void undo()}>Undo update</PrimaryButton>
          <SecondaryButton disabled={undoing} onPress={() => { setConfirming(false); setUndoError(null); }}>Keep it</SecondaryButton>
        </View> : <SecondaryButton onPress={() => setConfirming(true)}>Undo this update</SecondaryButton> : null}
      </>}
    </ScrollView>
  </ActionSheet>;
}

/**
 * After an undo, offer Redo. It stays until dismissed rather than vanishing after a few seconds,
 * so nobody has to read and act within a time limit (WCAG 2.2.1).
 */
function RedoCard({ change, revision, userId, onDone }: { change: PlanningChange; revision: number; userId: string; onDone: (redone: boolean) => void }) {
  const { colors, invalidateCalendar } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const redo = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      await backendFor(userId).redoPlanningChange(change.id, revision);
      announce('Update redone.');
      onDone(true);
    } catch (failure) {
      setBusy(false);
      setError(errorMessage(failure, 'Could not redo this update.'));
    } finally {
      invalidateCalendar(userId, change.effective_from, change.effective_through);
    }
  };
  return <Card style={styles.stack}>
    <AppText weight="medium">Update undone.</AppText>
    <AppText tone="secondary" style={styles.body}>Your plan is back to how it was before it.</AppText>
    {error ? <AppText accessibilityRole="alert" style={[styles.body, { color: colors.danger }]}>{error}</AppText> : null}
    <View style={styles.row}>
      <SecondaryButton loading={busy} style={styles.grow} onPress={() => void redo()}>Redo</SecondaryButton>
      <SecondaryButton disabled={busy} style={styles.grow} onPress={() => onDone(false)}>Dismiss</SecondaryButton>
    </View>
  </Card>;
}

function PlansContent({ userId }: { userId: string }) {
  const { colors } = useApp();
  const [undone, setUndone] = useState<{ change: PlanningChange; revision: number } | null>(null);
  const { jobs, changes, schedule, calendar, overviewLoaded, overviewError, checkedAt,
    loading, loadingMore, hasMore, jobsLoaded, loaded, error, refresh, loadMore } = usePlanningManager();
  const [timeline, setTimeline] = useState(false);
  const [adjustmentsOnly, setAdjustmentsOnly] = useState(false);
  const [detail, setDetail] = useState<{ change: PlanningChange; visible: boolean } | null>(null);
  const open = (change: PlanningChange) => setDetail({ change, visible: true });
  const latest = changes[0];
  const filtered = changes.filter(change => !adjustmentsOnly || change.kind === 'adjustment');
  return <>
    <Screen key={String(timeline)} title={timeline ? 'Plan history' : 'Your plan'} subtitle={timeline ? 'Every adjustment, in one place.' : 'Built around the way you train.'}
      preview={false} onRefresh={refresh} refreshing={loading}>
      {/* Plans opens from Calendar, so its way back names Calendar; history steps back to the overview first. */}
      {timeline ? <Pressable accessibilityRole="button" accessibilityLabel="Back to plan overview" onPress={() => setTimeline(false)} style={styles.back}>
        <ArrowLeft size={17} color={colors.tintText} /><AppText tone="tint" weight="medium" style={styles.body}>Your plan</AppText>
      </Pressable> : <Pressable accessibilityRole="button" accessibilityLabel="Back to calendar"
        onPress={() => { if (router.canGoBack?.()) router.back(); else router.navigate('/(tabs)/week'); }} style={styles.back}>
        <ArrowLeft size={17} color={colors.tintText} /><AppText tone="tint" weight="medium" style={styles.body}>Calendar</AppText>
      </Pressable>}
      {undone ? <RedoCard key={undone.change.id} change={undone.change} revision={undone.revision} userId={userId}
        onDone={redone => { setUndone(null); if (redone) void refresh(); }} /> : null}
      {error || overviewError ? <Card style={styles.stack}>
        <AppText tone="secondary">{error || overviewError}</AppText>
        {loaded || overviewLoaded ? <AppText tone="secondary" style={styles.caption}>Showing the last loaded data. It may be out of date.</AppText> : null}
        <SecondaryButton onPress={() => void refresh()} disabled={loading}>Retry</SecondaryButton>
      </Card> : null}
      {schedule ? <PlanOverview schedule={schedule} calendar={calendar} checkedAt={checkedAt} compact={timeline} /> : overviewLoaded ? <Card style={styles.stack}>
        {/* Everyone here has finished onboarding; a missing plan means it's being built or not published yet. */}
        <AppText style={styles.heading}>{jobs.length ? 'Your first plan is being built.' : 'Your plan isn’t ready yet.'}</AppText>
        <AppText tone="secondary">{jobs.length
          ? 'Arcel is turning your onboarding answers into your first weeks of training.'
          : 'Pull down to refresh. If it still doesn’t appear, ask Arcel in chat.'}</AppText>
      </Card> : null}
      {jobs.map(job => <JobCard key={job.id} job={job} />)}
      {jobsLoaded && !jobs.length ? <AppText tone="secondary" style={[styles.caption, { textAlign: 'center' }]}>
        No plan updates in progress.
      </AppText> : null}
      {timeline ? <>
        <View style={styles.row}>
          {['All updates', 'Adjustments'].map((label, index) => <Pressable key={label} accessibilityRole="button"
            accessibilityLabel={label} accessibilityState={{ selected: adjustmentsOnly === Boolean(index) }}
            onPress={() => setAdjustmentsOnly(Boolean(index))}
            style={[styles.filter, { backgroundColor: adjustmentsOnly === Boolean(index) ? colors.tintSoft : colors.card }]}>
            <AppText tone={adjustmentsOnly === Boolean(index) ? 'tint' : 'secondary'} weight="medium" style={styles.caption}>{label}</AppText>
          </Pressable>)}
        </View>
        {filtered.map(change => <View key={change.id} style={styles.timelineRow}>
          <View style={styles.rail}><View style={[styles.timelineDot, { backgroundColor: change.status === 'applied' ? colors.tintText : colors.textSecondary }]} />
            <View style={[styles.line, { backgroundColor: colors.separator }]} />
          </View>
          <View style={[styles.grow, styles.stack]}>
            <AppText tone="secondary" style={styles.caption}>{timestamp(change.created_at)}</AppText>
            <ChangeCard change={change} onPress={() => open(change)} />
          </View>
        </View>)}
        {loaded && !filtered.length ? <AppText tone="secondary">{changes.length ? 'No adjustments in the loaded history.' : 'No plan history yet. Your first plan will appear here once it is ready.'}</AppText> : null}
        {hasMore ? <SecondaryButton onPress={() => void loadMore()} loading={loadingMore} disabled={loading}>Load older updates</SecondaryButton> : null}
      </> : <>
        <View style={styles.between}><AppText weight="medium" style={styles.sectionTitle}>Latest update</AppText><History size={18} color={colors.textSecondary} /></View>
        {latest ? <ChangeCard change={latest} onPress={() => open(latest)} /> : loaded ? <Card>
          <AppText tone="secondary">No plan history yet. Your first plan will appear here once it is ready.</AppText>
        </Card> : null}
        <View style={styles.between}>
          <AppText weight="medium" style={styles.sectionTitle}>Plan history</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="View all plan history" onPress={() => setTimeline(true)} style={styles.textAction}>
            <AppText tone="tint" weight="medium" style={styles.body}>View all</AppText><ChevronRight size={16} color={colors.tintText} />
          </Pressable>
        </View>
        {changes.slice(1, 3).map(change => <Pressable key={change.id} accessibilityRole="button" accessibilityLabel={`View plan update ${change.revision}`}
          onPress={() => open(change)} style={[styles.historyRow, { borderBottomColor: colors.separator }]}>
          <View style={[styles.grow, styles.stack]}><AppText weight="medium" style={styles.body}>{changeKind(change)}</AppText>
            <AppText tone="secondary" style={styles.caption}>{timestamp(change.created_at)} · {changeLabels[change.status]}</AppText>
          </View><ChevronRight size={18} color={colors.textSecondary} />
        </Pressable>)}
        <Pressable accessibilityRole="link" accessibilityLabel="How Arcel builds and updates your plan"
          onPress={() => router.push('/help')} style={styles.textAction}>
          <AppText tone="tint" weight="medium" style={styles.body}>How Arcel builds and updates your plan</AppText>
          <ChevronRight size={16} color={colors.tintText} />
        </Pressable>
      </>}
    </Screen>
    {detail ? <ChangeDetails key={`${detail.change.id}:${detail.change.status}`} change={detail.change} userId={userId} visible={detail.visible}
      canUndo={changes.find(change => change.status === 'applied')?.id === detail.change.id}
      onClose={() => setDetail(current => current && { ...current, visible: false })}
      onUndone={revision => { setUndone({ change: detail.change, revision }); setDetail(null); void refresh(); }} /> : null}
  </>;
}

export default function PlansScreen() {
  const { authSession } = useApp();
  const userId = authSession?.user.id;
  return userId ? <PlansContent key={userId} userId={userId} /> : <Screen title="Your plan" preview={false}>
    <Card><AppText tone="secondary">Sign in to view your plans.</AppText></Card>
  </Screen>;
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  hero: { padding: 24, borderRadius: 24, gap: 12 },
  heroTitle: { fontSize: 30, lineHeight: 36, letterSpacing: -1 },
  heading: { fontSize: 21, lineHeight: 28, letterSpacing: -0.5 },
  sectionTitle: { fontSize: 18, lineHeight: 25, letterSpacing: -0.3 },
  body: { fontSize: 14, lineHeight: 22 },
  caption: { fontSize: 12, lineHeight: 18 },
  eyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 1.1 },
  weekPicker: { flexDirection: 'row', borderRadius: 13, padding: 4, marginVertical: 6, flexWrap: 'wrap' },
  week: { flex: 1, minWidth: 65, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, padding: 6 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14, marginTop: 6 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 18 },
  filter: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 22 },
  timelineRow: { flexDirection: 'row', gap: 14 },
  rail: { width: 10, alignItems: 'center' },
  timelineDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  line: { width: StyleSheet.hairlineWidth, flex: 1, marginTop: 8 },
  detailScroll: { flexShrink: 1 },
  detailContent: { gap: 20, paddingVertical: 16, paddingBottom: 28 },
  detailWorkout: { gap: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 },
  exercise: { gap: 4, paddingTop: 6 },
  removed: { textDecorationLine: 'line-through' },
  pressed: { opacity: 0.7 },
});
