import { router, useLocalSearchParams } from 'expo-router';
import { Activity, Check, ChevronRight, Clock3, Dumbbell, Moon, Plus, SkipForward } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { CheckInCard } from '@/components/check-in-card';
import { SportsWorkoutDetails } from '@/components/sports-workout-details';
import { WorkoutDetails } from '@/components/workout-details';
import { AppText, Card, LoadingCard, PrimaryButton, Screen, SecondaryButton, SectionTitle } from '@/components/ui';
import { calendarLabel, calendarTime, shiftDays, type CalendarEntry } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';
import { useCalendarRange } from '@/state/use-calendar-range';

/** Feature planned workouts; other sessions stay compact and open their saved details. */
function DailyWorkout({ session, onOpen }: { session: CalendarEntry; onOpen: () => void }) {
  const { colors } = useApp();
  // Planned and started workouts are featured, so starting or continuing is one tap from Today.
  const planned = session.kind === 'workout' && (session.status === 'planned' || session.status === 'in_progress');
  const started = session.status === 'in_progress';
  const exercises = session.exercises ?? [];
  const Icon = session.status === 'completed' ? Check : session.status === 'skipped' ? SkipForward : session.kind === 'sport' ? Activity : Dumbbell;
  const color = session.status === 'completed' ? colors.success : session.status === 'skipped' ? colors.textSecondary
    : session.kind === 'sport' ? colors.endurance : colors.strength;
  const status = session.status.replaceAll('_', ' ');
  const detail = session.kind === 'workout' ? `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`
    : [calendarTime(session.startTime), session.minutes ? `${session.minutes} min` : null].filter(Boolean).join(' · ');
  const badge = <View style={[styles.badge, { backgroundColor: colors.fill }]}><Icon size={20} color={color} strokeWidth={1.6} /></View>;

  if (!planned) return <Pressable accessibilityRole="button" accessibilityLabel={`View ${session.title} ${session.kind === 'sport' ? 'sports session' : 'workout'}`}
    accessibilityHint="Opens its details" onPress={onOpen} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={styles.compact}>
      {badge}
      <View style={styles.copy}>
        <AppText weight="medium" style={[styles.compactTitle, session.status === 'skipped' && styles.skipped]}>{session.title}</AppText>
        <AppText tone="secondary" style={styles.caption}>{session.kind === 'sport' ? 'Sports session · ' : ''}
          {status.charAt(0).toUpperCase() + status.slice(1)}{detail ? ` · ${detail}` : ''}</AppText>
      </View>
      <ChevronRight color={colors.textTertiary} size={18} />
    </Card>
  </Pressable>;

  return <Card style={styles.session}>
    <View style={styles.row}>
      <View style={styles.copy}>
        <AppText tone="secondary" weight="medium" style={styles.eyebrow}>{started ? 'Workout in progress' : 'Planned workout'}</AppText>
        <AppText style={styles.title}>{session.title}</AppText>
      </View>
      {badge}
    </View>
    <AppText tone="secondary" style={styles.caption}>{detail}</AppText>
    {session.notes ? <AppText tone="secondary" numberOfLines={3} style={styles.body}>{session.notes}</AppText> : null}
    {exercises.length ? <View style={[styles.exercises, { borderTopColor: colors.separator }]}>
      {exercises.map((exercise, index) => <View key={exercise.id} style={styles.row}>
        <AppText tone="secondary" style={styles.number}>{String(index + 1).padStart(2, '0')}</AppText>
        <AppText style={[styles.body, styles.copy]}>{exercise.name}</AppText>
      </View>)}
    </View> : null}
    <PrimaryButton accessibilityLabel={`${started ? 'Continue' : 'Start'} workout, ${session.title}`} accessibilityHint="Opens the set-by-set log, pre-filled with your targets"
      onPress={() => router.push({ pathname: '/log/[id]', params: { id: session.id } })}>
      {started ? 'Continue workout' : 'Start workout'}
    </PrimaryButton>
    <SecondaryButton accessibilityLabel={`Details, done or skip, ${session.title}`} accessibilityHint="Opens set targets and the options to mark it done or skip it" onPress={onOpen}>
      Details, done or skip
    </SecondaryButton>
  </Card>;
}

export default function TodayScreen() {
  const { colors, authSession } = useApp();
  const [today, setToday] = useState(todayIso);
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const welcoming = welcome === '1' && !welcomeDismissed;
  const [opened, setOpened] = useState<{ id: string; kind: CalendarEntry['kind']; userId: string } | null>(null);
  const { data, loading, error, refresh } = useCalendarRange(today, today);
  const sessions = data?.entries.filter(session => session.date === today && session.status !== 'cancelled') ?? [];
  const selected = opened?.userId === authSession?.user.id
    ? sessions.find(session => session.id === opened?.id && session.kind === opened?.kind) : undefined;
  const open = (session: CalendarEntry) => {
    if (authSession) setOpened({ id: session.id, kind: session.kind, userId: authSession.user.id });
  };
  // While Arcel is building or adjusting the plan, Today says so: instead of "No workout today" on an empty day,
  // or above the workouts after a skip asked it to rebalance the week.
  const loaded = Boolean(data) && !loading && !error;
  const empty = loaded && !sessions.length;
  // Re-check jobs when what's shown changes, such as a workout becoming skipped, not on every render.
  const shown = loaded ? sessions.map(session => `${session.kind}:${session.id}:${session.status}`).join('|') : null;
  const ownerId = authSession?.user.id;
  const [planBuilding, setPlanBuilding] = useState<'first' | 'update' | null>(null);
  // Bumped after a check-in so the "adjusting" card appears without waiting for a refresh.
  const [jobCheck, setJobCheck] = useState(0);
  useEffect(() => {
    if (shown === null || !ownerId) return;
    let current = true;
    const api = backendFor(ownerId);
    void Promise.all([api.getPlanningJobs(), api.getPlanningSchedule()]).then(([jobs, schedule]) => {
      if (!current) return;
      const active = jobs.some(job => job.status === 'pending' || job.status === 'running');
      setPlanBuilding(active ? schedule?.horizon_end ? 'update' : 'first' : null);
    }).catch(() => { if (current) setPlanBuilding(null); });
    return () => { current = false; };
  }, [shown, ownerId, today, jobCheck]);
  // One midnight timer and a resume check keep Today on the current local date.
  useEffect(() => {
    const timer = setTimeout(() => setToday(todayIso()), Math.max(0, new Date(`${shiftDays(today, 1)}T00:00:00`).getTime() - Date.now()) + 100);
    const listener = AppState.addEventListener('change', status => { if (status === 'active') setToday(todayIso()); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [today]);

  return <Screen title="Today" subtitle={calendarLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}
    // The first load shows a placeholder card instead; the dimming shade is only for refreshing what's already shown.
    onRefresh={refresh} refreshing={loading && Boolean(data)} preview={false}>
    {welcoming ? <Card style={styles.rest}>
      <Check size={26} color={colors.success} strokeWidth={1.8} />
      <AppText accessibilityRole="header" style={styles.restTitle}>You’re all set.</AppText>
      <AppText tone="secondary" style={[styles.body, styles.restCopy]}>Arcel is building your first three weeks of training from your answers. They’ll appear here and in Calendar when they’re ready.</AppText>
      <SecondaryButton onPress={() => setWelcomeDismissed(true)} style={styles.restAction}>Got it</SecondaryButton>
    </Card> : null}
    <SectionTitle>Today’s training</SectionTitle>
    {error ? <Card style={styles.session}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {data ? <AppText tone="secondary">Showing your last loaded workouts. They may be out of date.</AppText> : null}
      <SecondaryButton onPress={() => void refresh()}>Retry workouts</SecondaryButton>
    </Card> : null}
    {!data && !error ? <LoadingCard label="Loading today’s workout" /> : null}
    {!empty && planBuilding && !welcoming ? <Card style={styles.adjusting}>
      <Clock3 size={20} color={colors.textSecondary} strokeWidth={1.6} />
      <View style={styles.copy}>
        <AppText weight="medium" style={styles.compactTitle}>Arcel is adjusting your plan.</AppText>
        <AppText tone="secondary" style={styles.caption}>Changes will show here when they’re ready. Pull down to check.</AppText>
      </View>
    </Card> : null}
    {sessions.map(session => <DailyWorkout key={`${session.kind}:${session.id}`} session={session} onOpen={() => open(session)} />)}
    {empty && planBuilding && !welcoming ? <Card style={styles.rest}>
      <Clock3 size={26} color={colors.textSecondary} strokeWidth={1.5} />
      <AppText style={styles.restTitle}>{planBuilding === 'first' ? 'Your plan is being built.' : 'Arcel is updating your plan.'}</AppText>
      <AppText tone="secondary" style={[styles.body, styles.restCopy]}>Workouts will appear here when it’s ready. Pull down to check.</AppText>
    </Card> : null}
    {empty && !planBuilding && !welcoming ? <Card style={styles.rest}>
      <Moon size={26} color={colors.textSecondary} strokeWidth={1.5} />
      <AppText style={styles.restTitle}>No workout today.</AppText>
      <AppText tone="secondary" style={[styles.body, styles.restCopy]}>Take it easy, or ask Arcel how to make the most of the day.</AppText>
      <SecondaryButton onPress={() => router.push('/chat')} style={styles.restAction}>Ask Arcel</SecondaryButton>
    </Card> : null}
    {loaded && ownerId && !welcoming ? <CheckInCard key={`${ownerId}:${today}`} userId={ownerId} today={today} onRequested={() => setJobCheck(value => value + 1)} /> : null}
    {data && !welcoming ? <SecondaryButton icon={Plus} accessibilityHint="Records a game, practice or session you've already done today"
      onPress={() => router.push({ pathname: '/sports-workout', params: { date: today, log: '1' } })}>Log a session you did</SecondaryButton> : null}
    {selected && opened ? selected.kind === 'sport'
      ? <SportsWorkoutDetails key={`${opened.userId}:${opened.id}`} session={selected} userId={opened.userId} onClose={() => setOpened(null)} />
      : <WorkoutDetails session={selected} userId={opened.userId} onClose={() => setOpened(null)} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  session: { gap: 16, padding: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 11, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { fontSize: 27, lineHeight: 34, letterSpacing: -0.7 },
  body: { fontSize: 14, lineHeight: 22 },
  caption: { fontSize: 12, lineHeight: 18 },
  exercises: { gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  number: { width: 22, fontSize: 11, fontVariant: ['tabular-nums'] },
  adjusting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  compactTitle: { fontSize: 16, lineHeight: 22 },
  rest: { alignItems: 'center', gap: 12, paddingVertical: 30 },
  restTitle: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  restCopy: { textAlign: 'center' },
  restAction: { alignSelf: 'stretch', marginTop: 4 },
  pressed: { opacity: 0.7 },
  skipped: { textDecorationLine: 'line-through' },
});
