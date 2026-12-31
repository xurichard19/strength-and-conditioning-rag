import { ArrowLeft, ChevronRight, Clock3 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ActionSheet } from '@/components/action-sheet';
import { InitialPlanStatus } from '@/components/initial-plan-status';
import { AppText, Card, Screen, SecondaryButton, SegmentIndicator } from '@/components/ui';
import { calendarLabel, calendarSnapshot, shiftDays, type CalendarEntry, type CalendarSnapshot } from '@/lib/calendar';
import { backendFor } from '@/services/api';
import type { CalendarWorkout, PlanningChange, PlanningChangePreview, PlanningJob, PlanningSchedule } from '@/services/backend';
import { useApp } from '@/state/app-context';
import { usePlanningManager } from '@/state/use-planning-manager';

const day = (date: string) => calendarLabel(date, { month: 'short', day: 'numeric' });
const timestamp = (date: string) => new Date(date).toLocaleString('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const reasons: Record<string, string> = {
  'scheduled refresh': 'Scheduled plan refresh',
  'sport schedule changed': 'Your sports schedule changed',
  'onboarding answers changed': 'Your training preferences changed',
};
const changeLabels = { applied: 'Applied', undone: 'Undone', discarded: 'Discarded' };
const changeKind = (change: PlanningChange) => change.kind === 'adjustment' ? 'Plan adjustment'
  : change.horizon_end_before ? 'Plan refresh' : 'First plan';

function JobCard({ job }: { job: PlanningJob }) {
  const { colors } = useApp();
  const running = job.status === 'running';
  return <Card style={styles.stack}>
    <View style={styles.row}>
      {running ? <ActivityIndicator color={colors.tintText} /> : <Clock3 size={19} color={colors.tintText} />}
      <AppText weight="medium" style={styles.grow}>{reasons[job.reason] ?? job.reason}</AppText>
      <AppText tone="tint" style={styles.caption}>{running ? 'In progress' : 'Queued'}</AppText>
    </View>
    {job.scheduled_for && !running ? <AppText tone="secondary" style={styles.caption}>
      Scheduled for {timestamp(job.scheduled_for)}
    </AppText> : null}
  </Card>;
}

function WeekSummary({ from, through, entries }: { from: string; through: string; entries: CalendarEntry[] }) {
  const { colors } = useApp();
  const sports = entries.filter(entry => entry.kind === 'sport');
  const workouts = entries.length - sports.length;
  const sportNames = [...new Set(sports.map(entry => entry.title))].join(', ');
  const dates = Array.from({ length: 7 }, (_, i) => shiftDays(from, i)).filter(date => date <= through);
  return <>
    <AppText tone="secondary" style={styles.caption}>
      <AppText weight="medium" style={[styles.caption, { color: colors.strength }]}>{workouts} training {workouts === 1 ? 'session' : 'sessions'}</AppText>
      {' · '}
      <AppText weight="medium" style={[styles.caption, { color: colors.endurance }]}>{sports.length} sports {sports.length === 1 ? 'session' : 'sessions'}</AppText>
    </AppText>
    <View style={styles.chart}>
      {dates.map(date => {
        const sessions = entries.filter(entry => entry.date === date);
        const labels = sessions.map(entry => entry.title).join(', ') || 'No sessions';
        return <View key={date} accessible accessibilityLabel={`${calendarLabel(date, { dateStyle: 'full' })}. ${labels}`} style={styles.chartDay}>
          <View style={[styles.chartTrack, { backgroundColor: colors.fillStrong }]}>
            {sessions.map(session => <View key={`${session.kind}:${session.id}`}
              style={[styles.grow, { backgroundColor: session.kind === 'sport' ? colors.endurance : colors.strength }]} />)}
          </View>
          <AppText maxFontSizeMultiplier={1.25} tone="secondary" style={styles.dayLabel}>{calendarLabel(date, { weekday: 'short' })}</AppText>
        </View>;
      })}
    </View>
    {sportNames ? <AppText tone="secondary" style={styles.body}>{sportNames} on your schedule.</AppText> : null}
  </>;
}

function planSubtitle(schedule: PlanningSchedule) {
  const cadence = schedule.refresh_interval_days === 7 ? 'refreshes weekly'
    : schedule.refresh_interval_days === 1 ? 'refreshes daily' : `refreshes every ${schedule.refresh_interval_days} days`;
  const duration = schedule.horizon_days % 7 === 0
    ? `${schedule.horizon_days / 7} ${schedule.horizon_days === 7 ? 'week' : 'weeks'}`
    : `${schedule.horizon_days} ${schedule.horizon_days === 1 ? 'day' : 'days'}`;
  return `${duration} · ${cadence}`;
}

function PlanOverview({ schedule, calendar, checkedAt }: {
  schedule: PlanningSchedule; calendar: CalendarSnapshot | null; checkedAt: number;
}) {
  const { colors } = useApp();
  const [week, setWeek] = useState<number | null>(null);
  const end = schedule.horizon_end;
  const days = Math.min(schedule.horizon_days, 31);
  const start = end ? shiftDays(end, 1 - days) : null;
  const weeks = start ? Array.from({ length: Math.ceil(days / 7) }, (_, i) => shiftDays(start, i * 7)) : [];
  const today = new Date(checkedAt - new Date(checkedAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const current = Math.max(0, weeks.filter(date => date <= today).length - 1);
  const selected = week ?? current;
  const singleRow = weeks.length <= 3;
  const from = weeks[selected];
  const through = from && end ? [shiftDays(from, 6), end].sort()[0] : null;
  const entries = calendar?.entries.filter(entry => from && through && entry.date >= from && entry.date <= through) ?? [];
  const expired = Boolean(end && end < today);
  const due = Date.parse(schedule.next_refresh_at) <= checkedAt;
  return <>
    {expired ? <AppText tone="tint" weight="medium" style={styles.eyebrow}>PAST COVERAGE</AppText> : null}
    {schedule.horizon_days > days ? <AppText tone="secondary" style={styles.caption}>Showing the last {days} days of the plan.</AppText> : null}
    <Card style={styles.hero}>
      {from && through ? <>
        {weeks.length > 1 ? <View accessibilityRole="tablist" accessibilityLabel="Plan weeks" style={[styles.switchGroup, { backgroundColor: colors.fill }]}>
          {singleRow ? <SegmentIndicator count={weeks.length} index={selected} /> : null}
          {weeks.map((date, index) => <Pressable key={date} accessibilityRole="tab"
            accessibilityLabel={`Plan week ${index + 1}`} aria-selected={index === selected}
            onPress={() => setWeek(index)} style={({ pressed }) => [styles.option, !singleRow && styles.wrappingOption,
              !singleRow && index === selected && { backgroundColor: colors.tintSoft }, pressed && styles.pressed]}>
            <AppText maxFontSizeMultiplier={1.25} tone={index === selected ? 'tint' : 'secondary'} weight="medium" style={styles.caption}>Week {index + 1}</AppText>
          </Pressable>)}
        </View> : null}
        <View accessibilityLiveRegion="polite" style={styles.stack}>
          <AppText accessibilityRole="header" weight="medium" style={styles.heroTitle} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>
            {from === through ? day(from) : `${day(from)} – ${day(through)}`}
          </AppText>
          {calendar ? <WeekSummary from={from} through={through} entries={entries} />
            : <AppText tone="secondary" style={styles.body}>Session summary unavailable.</AppText>}
        </View>
      </> : <AppText>Your first plan has not been published yet.</AppText>}
      <View style={[styles.footer, { borderTopColor: colors.separator }]}>
        {end ? <View style={styles.between}>
          <AppText tone="secondary" style={styles.caption}>Planned through</AppText>
          <AppText weight="medium" style={styles.caption}>{calendarLabel(end, { month: 'short', day: 'numeric', year: 'numeric' })}</AppText>
        </View> : null}
        <View style={styles.between}>
          <AppText tone="secondary" style={styles.caption}>{due ? 'Refresh due' : 'Next refresh'}</AppText>
          <AppText weight="medium" style={styles.caption}>{new Date(schedule.next_refresh_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</AppText>
        </View>
      </View>
    </Card>
  </>;
}

function ChangeCard({ change, onPress }: { change: PlanningChange; onPress: () => void }) {
  const { colors } = useApp();
  return <Pressable accessibilityRole="button" accessibilityLabel={`View plan update ${change.revision}. ${changeKind(change)}. ${changeLabels[change.status]}. ${reasons[change.reason] ?? change.reason}. ${calendarLabel(change.effective_from, { dateStyle: 'long' })} to ${calendarLabel(change.effective_through, { dateStyle: 'long' })}.`}
    onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={styles.stack}>
      <View style={styles.between}>
        <AppText tone="tint" weight="medium" style={styles.eyebrow}>{changeKind(change).toUpperCase()}</AppText>
        <AppText tone="secondary" style={styles.caption}>{changeLabels[change.status]} · v{change.revision}</AppText>
      </View>
      <View style={styles.row}>
        <View style={[styles.grow, styles.changeCopy]}>
          <AppText weight="medium" style={styles.changeTitle}>{reasons[change.reason] ?? change.reason}</AppText>
          <AppText tone="secondary" style={styles.caption}>Affects {day(change.effective_from)} – {day(change.effective_through)}</AppText>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} />
      </View>
    </Card>
  </Pressable>;
}

/** Preserve historical prescriptions even when a workout is now superseded. */
function WorkoutList({ title, workouts }: { title: string; workouts: CalendarWorkout[] }) {
  const { colors } = useApp();
  const entries = calendarSnapshot({ workouts: workouts.map(workout => ({ ...workout, superseded_at: null })), sports_workouts: [], revision: null }).entries;
  return <View style={styles.stack}>
    <AppText tone="tint" weight="medium" style={styles.eyebrow}>{title}</AppText>
    {entries.length ? entries.map(workout => <View key={workout.id} style={[styles.detailWorkout, { borderColor: colors.separator }]}>
      <AppText weight="medium">{workout.title}</AppText>
      <AppText tone="secondary" style={styles.caption}>{calendarLabel(workout.date, { dateStyle: 'full' })}</AppText>
      {workout.notes ? <AppText tone="secondary" style={styles.body}>{workout.notes}</AppText> : null}
      {workout.exercises?.map(exercise => <View key={exercise.id} style={styles.exercise}>
        <AppText weight="medium" style={styles.body}>{exercise.name}</AppText>
        {exercise.prescriptions.map((target, index) => <AppText key={index} tone="secondary" style={styles.caption}>{target}</AppText>)}
        {exercise.notes ? <AppText tone="secondary" style={styles.caption}>{exercise.notes}</AppText> : null}
      </View>)}
    </View>) : <AppText tone="secondary" style={styles.body}>No workouts in this part of the update.</AppText>}
  </View>;
}

function ChangeDetails({ change, userId, visible, onClose }: {
  change: PlanningChange; userId: string; visible: boolean; onClose: () => void;
}) {
  const { colors } = useApp();
  const [preview, setPreview] = useState<PlanningChangePreview | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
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
      <AppText tone="secondary" style={styles.caption}>Version {change.revision} · {changeLabels[change.status]} · {timestamp(change.created_at)}</AppText>
      <AppText>{reasons[change.reason] ?? change.reason}</AppText>
      <AppText tone="secondary" style={styles.body}>Only workouts affected by this update are shown. Your current plan may differ.</AppText>
      {error ? <>
        <AppText tone="secondary">Could not load this update.</AppText>
        <SecondaryButton onPress={() => { setError(false); setAttempt(value => value + 1); }}>Retry details</SecondaryButton>
      </> : !preview ? <ActivityIndicator accessibilityLabel="Loading plan details" color={colors.tintText} /> : <>
        <WorkoutList title="BEFORE" workouts={preview.before} />
        <WorkoutList title="AFTER" workouts={preview.after} />
      </>}
    </ScrollView>
  </ActionSheet>;
}

function PlansContent({ userId }: { userId: string }) {
  const { colors } = useApp();
  const { jobs, changes, schedule, calendar, overviewLoaded, overviewError, checkedAt,
    loading, loadingMore, retrying, hasMore, jobsLoaded, loaded, error, refresh, loadMore, retryInitialPlan } = usePlanningManager();
  const [timeline, setTimeline] = useState(false);
  const [adjustmentsOnly, setAdjustmentsOnly] = useState(false);
  const [detail, setDetail] = useState<{ change: PlanningChange; visible: boolean } | null>(null);
  const open = (change: PlanningChange) => setDetail({ change, visible: true });
  const latest = changes[0];
  const filtered = changes.filter(change => !adjustmentsOnly || change.kind === 'adjustment');
  return <>
    <Screen key={String(timeline)} title={timeline ? 'Plan history' : 'Your plan'}
      subtitle={!timeline && schedule?.initial_plan_status === 'ready' ? planSubtitle(schedule) : undefined}
      preview={false} onRefresh={refresh} refreshing={loading}>
      {timeline ? <Pressable accessibilityRole="button" accessibilityLabel="Back to plan overview" onPress={() => setTimeline(false)} style={styles.back}>
        <ArrowLeft size={17} color={colors.tintText} /><AppText tone="tint" weight="medium" style={styles.body}>Your plan</AppText>
      </Pressable> : null}
      {error || overviewError ? <Card style={styles.stack}>
        <AppText tone="secondary">{error || overviewError}</AppText>
        {loaded || overviewLoaded ? <AppText tone="secondary" style={styles.caption}>Showing the last loaded data. It may be out of date.</AppText> : null}
        <SecondaryButton onPress={() => void refresh()} disabled={loading}>Retry</SecondaryButton>
      </Card> : null}
      <InitialPlanStatus schedule={schedule} loading={!overviewLoaded && loading} retrying={retrying} onRetry={retryInitialPlan} onRefresh={refresh} />
      {!timeline && schedule?.initial_plan_status === 'ready' ? <PlanOverview key={`${schedule.horizon_end}:${schedule.horizon_days}`}
        schedule={schedule} calendar={calendar} checkedAt={checkedAt} /> : !schedule && overviewLoaded ? <Card style={styles.stack}>
        <AppText weight="medium" style={styles.sectionTitle}>Your plan starts here.</AppText>
        <AppText tone="secondary">Complete onboarding to set up your training plan.</AppText>
      </Card> : null}
      {jobs.filter(job => job.id !== schedule?.initial_plan_job?.id || schedule?.initial_plan_status === 'ready').map(job => <JobCard key={job.id} job={job} />)}
      {jobsLoaded && !jobs.length && !schedule && !overviewLoaded ? <AppText tone="secondary" style={styles.caption}>
        No plan updates in progress.
      </AppText> : null}
      {timeline ? <>
        <View style={[styles.switchGroup, { backgroundColor: colors.fill }]}>
          {['All updates', 'Adjustments'].map((label, index) => <Pressable key={label} accessibilityRole="button"
            accessibilityLabel={label} accessibilityState={{ selected: adjustmentsOnly === Boolean(index) }}
            onPress={() => setAdjustmentsOnly(Boolean(index))}
            style={({ pressed }) => [styles.option, adjustmentsOnly === Boolean(index) && { backgroundColor: colors.card }, pressed && styles.pressed]}>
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
        {loaded ? <View style={styles.between}>
          <AppText accessibilityRole="header" weight="medium" style={styles.sectionTitle}>Plan history</AppText>
          {latest ? <Pressable accessibilityRole="button" accessibilityLabel="View all plan history" onPress={() => setTimeline(true)}
            style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}>
            <AppText tone="tint" weight="medium" style={styles.body}>View all</AppText><ChevronRight size={16} color={colors.tintText} />
          </Pressable> : null}
        </View> : null}
        {latest ? <ChangeCard change={latest} onPress={() => open(latest)} /> : loaded ? <Card>
          <AppText tone="secondary">No plan history yet. Your first plan will appear here once it is ready.</AppText>
        </Card> : null}
        {changes.slice(1, 3).map(change => <Pressable key={change.id} accessibilityRole="button" accessibilityLabel={`View plan update ${change.revision}`}
          onPress={() => open(change)} style={({ pressed }) => [styles.historyRow, { borderBottomColor: colors.separator }, pressed && styles.pressed]}>
          <View style={[styles.grow, styles.changeCopy]}><AppText weight="medium" style={styles.body}>{changeKind(change)} · v{change.revision}</AppText>
            <AppText tone="secondary" style={styles.caption}>{timestamp(change.created_at)} · {changeLabels[change.status]}</AppText>
          </View><ChevronRight size={18} color={colors.textSecondary} />
        </Pressable>)}
      </>}
    </Screen>
    {detail ? <ChangeDetails key={`${detail.change.id}:${detail.change.status}`} change={detail.change} userId={userId} visible={detail.visible}
      onClose={() => setDetail(current => current && { ...current, visible: false })} /> : null}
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
  hero: { gap: 16 },
  heroTitle: { fontSize: 26, lineHeight: 32, letterSpacing: -0.8 },
  chart: { flexDirection: 'row', gap: 5, paddingVertical: 4 },
  chartDay: { flex: 1, alignItems: 'center', gap: 7 },
  chartTrack: { flexDirection: 'row', width: '100%', height: 5, gap: 2, borderRadius: 3, overflow: 'hidden' },
  dayLabel: { fontSize: 11, lineHeight: 16 },
  changeCopy: { gap: 4 },
  changeTitle: { fontSize: 16, lineHeight: 22, letterSpacing: -0.25 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.4 },
  body: { fontSize: 14, lineHeight: 20 },
  caption: { fontSize: 13, lineHeight: 18 },
  eyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 0.8 },
  switchGroup: { flexDirection: 'row', borderRadius: 14, padding: 4, flexWrap: 'wrap' },
  option: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, paddingHorizontal: 4, paddingVertical: 6 },
  wrappingOption: { minWidth: 68 },
  footer: { gap: 8, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  textAction: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 12 },
  timelineRow: { flexDirection: 'row', gap: 14 },
  rail: { width: 10, alignItems: 'center' },
  timelineDot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
  line: { width: StyleSheet.hairlineWidth, flex: 1, marginTop: 8 },
  detailScroll: { flexShrink: 1 },
  detailContent: { gap: 20, paddingVertical: 16, paddingBottom: 28 },
  detailWorkout: { gap: 10, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 },
  exercise: { gap: 4, paddingTop: 6 },
  pressed: { opacity: 0.7 },
});
