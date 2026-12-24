import { Activity, Check, ChevronRight, Dumbbell, Moon, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';

import { SportsWorkoutDetails } from '@/components/sports-workout-details';
import { InitialPlanStatus } from '@/components/initial-plan-status';
import { WorkoutDetails } from '@/components/workout-details';
import { AppText, Card, PrimaryButton, Screen, SecondaryButton, SectionTitle } from '@/components/ui';
import { milestones } from '@/data/mock';
import { calendarLabel, calendarTime, shiftDays, type CalendarEntry } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { useApp } from '@/state/app-context';
import { useCalendarRange } from '@/state/use-calendar-range';
import { useInitialPlan } from '@/state/use-initial-plan';

function DailyWorkout({ session, onOpen }: { session: CalendarEntry; onOpen: () => void }) {
  const { colors } = useApp();
  const planned = session.kind === 'workout' && session.status === 'planned';
  const exercises = session.exercises ?? [];
  const Icon = session.status === 'completed' ? Check : session.kind === 'sport' ? Activity : Dumbbell;
  const color = session.status === 'completed' ? colors.success : session.kind === 'sport' ? colors.endurance : colors.strength;
  const status = session.status.replaceAll('_', ' ');
  const detail = session.kind === 'workout' ? `${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`
    : [calendarTime(session.startTime), session.minutes ? `${session.minutes} min` : null].filter(Boolean).join(' · ');
  const badge = <View style={[styles.badge, { backgroundColor: colors.fill }]}><Icon size={20} color={color} strokeWidth={1.6} /></View>;

  if (!planned) return <Pressable accessibilityRole="button" accessibilityLabel={`View ${session.title} workout`}
    accessibilityHint="Opens saved session details" onPress={onOpen} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={styles.compact}>
      {badge}
      <View style={styles.copy}>
        <AppText weight="medium" style={styles.compactTitle}>{session.title}</AppText>
        <AppText tone="secondary" style={styles.caption}>{session.kind === 'sport' ? 'Sports · ' : ''}
          {status.charAt(0).toUpperCase() + status.slice(1)}{detail ? ` · ${detail}` : ''}</AppText>
      </View>
      <ChevronRight color={colors.textTertiary} size={18} />
    </Card>
  </Pressable>;

  return <Card style={styles.session}>
    <View style={styles.row}>
      <View style={styles.copy}>
        <AppText tone="secondary" weight="medium" style={styles.eyebrow}>Planned workout</AppText>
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
    <PrimaryButton accessibilityLabel={`View ${session.title} workout`} accessibilityHint="Opens the saved exercises and set targets" onPress={onOpen}>
      View workout
    </PrimaryButton>
  </Card>;
}

export default function TodayScreen() {
  const { colors, authSession } = useApp();
  const [today, setToday] = useState(todayIso);
  const [opened, setOpened] = useState<{ id: string; kind: CalendarEntry['kind']; userId: string } | null>(null);
  const { data, loading, error, refresh } = useCalendarRange(today, today);
  const initialPlan = useInitialPlan();
  const ready = initialPlan.schedule?.initial_plan_status === 'ready';
  const covered = initialPlan.schedule?.horizon_end && initialPlan.schedule.horizon_end >= today;
  const refreshToday = async () => { await Promise.all([refresh(), initialPlan.refresh()]); };
  const sessions = data?.entries.filter(session => session.date === today && session.status !== 'cancelled') ?? [];
  const selected = opened?.userId === authSession?.user.id
    ? sessions.find(session => session.id === opened?.id && session.kind === opened?.kind) : undefined;
  const open = (session: CalendarEntry) => {
    if (authSession) setOpened({ id: session.id, kind: session.kind, userId: authSession.user.id });
  };
  useEffect(() => {
    const timer = setTimeout(() => setToday(todayIso()), Math.max(0, new Date(`${shiftDays(today, 1)}T00:00:00`).getTime() - Date.now()) + 100);
    const listener = AppState.addEventListener('change', status => { if (status === 'active') setToday(todayIso()); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [today]);

  return <Screen title="Today" subtitle={calendarLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}
    onRefresh={refreshToday} refreshing={loading || initialPlan.loading} preview={false}>
    <InitialPlanStatus schedule={initialPlan.schedule} loading={initialPlan.loading} error={initialPlan.error}
      retrying={initialPlan.retrying} onRetry={initialPlan.retry} onRefresh={initialPlan.refresh} />
    <SectionTitle>Your session</SectionTitle>
    {error ? <Card style={styles.session}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {data ? <AppText tone="secondary">Showing your last loaded workouts. They may be out of date.</AppText> : null}
      <SecondaryButton onPress={() => void refresh()}>Retry workouts</SecondaryButton>
    </Card> : null}
    {sessions.map(session => <DailyWorkout key={`${session.kind}:${session.id}`} session={session} onOpen={() => open(session)} />)}
    {ready && (initialPlan.error || !covered) ? <Card style={styles.session}>
      <AppText tone="secondary">{initialPlan.error || 'Your current plan does not cover today yet.'}</AppText>
      <SecondaryButton onPress={() => void refreshToday()}>Check again</SecondaryButton>
    </Card> : null}
    {ready && covered && !initialPlan.error && data && !loading && !error && !sessions.length ? <Card style={styles.rest}>
      <View aria-hidden style={[styles.milestoneIcon, { backgroundColor: colors.tintSoft }]}>
        <Moon size={20} color={colors.tintText} strokeWidth={1.5} />
      </View>
      <AppText weight="medium" style={styles.restTitle}>No workout today.</AppText>
      <AppText tone="secondary" style={[styles.body, styles.restSubtitle]}>Take it easy and enjoy a little recovery.</AppText>
    </Card> : null}
    <SectionTitle>Recent progress</SectionTitle>
    <Card style={styles.row}>
      <View style={[styles.milestoneIcon, { backgroundColor: colors.tintSoft }]}><Sparkles color={colors.tintText} size={20} /></View>
      <View style={styles.copy}>
        <AppText weight="semibold">{milestones[0].text}</AppText>
        <AppText tone="secondary" style={styles.caption}>A milestone from {milestones[0].when}</AppText>
      </View>
    </Card>
    {selected && opened ? selected.kind === 'sport'
      ? <SportsWorkoutDetails key={`${opened.userId}:${opened.id}`} session={selected} userId={opened.userId} onClose={() => setOpened(null)} />
      : <WorkoutDetails session={selected} onClose={() => setOpened(null)} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  session: { gap: 16, padding: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 10, lineHeight: 16, letterSpacing: 1.1, textTransform: 'uppercase' },
  title: { fontSize: 27, lineHeight: 34, letterSpacing: -0.7 },
  body: { fontSize: 14, lineHeight: 22 },
  caption: { fontSize: 12, lineHeight: 18 },
  exercises: { gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  number: { width: 22, fontSize: 11, fontVariant: ['tabular-nums'] },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  compactTitle: { fontSize: 16, lineHeight: 22 },
  milestoneIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rest: { alignItems: 'center', gap: 8, paddingVertical: 26 },
  restTitle: { marginTop: 4, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, textAlign: 'center' },
  restSubtitle: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
