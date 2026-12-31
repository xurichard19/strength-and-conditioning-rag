import { router } from 'expo-router';
import { Activity, ArrowRight, Check, ChevronRight, Dumbbell, Moon, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';

import { SportsWorkoutDetails } from '@/components/sports-workout-details';
import { InitialPlanStatus } from '@/components/initial-plan-status';
import { WorkoutDetails } from '@/components/workout-details';
import { AppText, Card, PrimaryButton, Screen, SecondaryButton, SectionTitle } from '@/components/ui';
import { calendarLabel, calendarTime, shiftDays, type CalendarEntry } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { useApp } from '@/state/app-context';
import { useCalendarRange } from '@/state/use-calendar-range';
import { useInitialPlan } from '@/state/use-initial-plan';

function sessionDetail(session: CalendarEntry) {
  if (session.kind === 'sport') {
    return [calendarTime(session.startTime), session.minutes ? `${session.minutes} min` : null].filter(Boolean).join(' · ');
  }
  const count = session.exercises?.length ?? 0;
  return count ? `${count} ${count === 1 ? 'exercise' : 'exercises'}` : '';
}

function DailyWorkout({ session, onOpen }: { session: CalendarEntry; onOpen: () => void }) {
  const { colors } = useApp();
  const exercises = session.exercises ?? [];
  const detail = sessionDetail(session);
  const label = `View ${session.title} workout`;

  if (session.kind !== 'workout' || session.status !== 'planned') {
    const Icon = session.status === 'completed' ? Check : session.kind === 'sport' ? Activity : Dumbbell;
    const color = session.status === 'completed' ? colors.success : session.kind === 'sport' ? colors.endurance : colors.strength;
    const status = session.status.replaceAll('_', ' ');
    const caption = [status.charAt(0).toUpperCase() + status.slice(1), detail].filter(Boolean).join(' · ');
    return <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={caption} onPress={onOpen} style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.row}>
        <View style={[styles.badge, { backgroundColor: `${color}16` }]}><Icon size={20} color={color} strokeWidth={1.8} /></View>
        <View style={styles.copy}>
          <AppText weight="medium" style={styles.compactTitle}>{session.title}</AppText>
          <AppText tone="secondary" style={styles.caption}>{caption}</AppText>
        </View>
        <ChevronRight color={colors.textTertiary} size={18} />
      </Card>
    </Pressable>;
  }

  const visible = exercises.slice(0, 4);
  return <Card style={styles.session}>
    <View style={styles.row}>
      <View style={[styles.plannedIcon, { backgroundColor: `${colors.strength}1A` }]}>
        <Dumbbell color={colors.strength} size={18} strokeWidth={1.9} />
      </View>
      <AppText weight="medium" style={[styles.caption, styles.grow, { color: colors.strength }]}>Planned workout</AppText>
      {detail ? <AppText tone="tertiary" style={styles.caption}>{detail}</AppText> : null}
    </View>
    <View style={styles.intro}>
      <AppText accessibilityRole="header" weight="semibold" style={styles.title}>{session.title}</AppText>
      {session.notes ? <AppText tone="secondary" numberOfLines={3} style={styles.body}>{session.notes}</AppText> : null}
    </View>
    {visible.length ? <View style={[styles.exercises, { borderTopColor: colors.separator }]}>
      {visible.map((exercise, index) => <View key={exercise.id} style={styles.exerciseRow}>
        <AppText tone="tertiary" weight="medium" style={styles.number}>{String(index + 1).padStart(2, '0')}</AppText>
        <View style={styles.exerciseCopy}>
          <AppText style={styles.name}>{exercise.name}</AppText>
          {exercise.targetSummary ? <AppText weight="medium" style={styles.target}>{exercise.targetSummary}</AppText> : null}
        </View>
      </View>)}
      {exercises.length > visible.length ? <AppText tone="tertiary" style={styles.more}>
        + {exercises.length - visible.length} more
      </AppText> : null}
    </View> : null}
    <PrimaryButton accessibilityLabel={label} accessibilityHint="Opens the saved exercises and set targets"
      style={{ backgroundColor: colors.tint }} trailingIcon={ArrowRight} onPress={onOpen}>View workout</PrimaryButton>
  </Card>;
}

function Upcoming({ sessions, onOpen }: { sessions: CalendarEntry[]; onOpen: (session: CalendarEntry) => void }) {
  const { colors } = useApp();
  return <>
    <SectionTitle>Up next</SectionTitle>
    <Card style={styles.upcoming}>
      {sessions.map((session, index) => {
        const when = calendarLabel(session.date, { weekday: 'short', month: 'short', day: 'numeric' });
        const detail = sessionDetail(session);
        const type = session.kind === 'sport' ? 'Sport' : 'Workout';
        return <Pressable key={`${session.kind}:${session.id}`} accessibilityRole="button"
          accessibilityLabel={`View ${session.title} on ${when}`} accessibilityHint={detail} onPress={() => onOpen(session)}
          style={({ pressed }) => [styles.row, styles.nextRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator }, pressed && styles.pressed]}>
          <View style={[styles.date, { borderRightColor: colors.separator }]}>
            <AppText tone="tertiary" style={styles.caption}>{calendarLabel(session.date, { weekday: 'short' })}</AppText>
            <AppText weight="medium" style={styles.day}>{Number(session.date.slice(-2))}</AppText>
          </View>
          <View style={styles.copy}>
            <AppText weight="medium" numberOfLines={2}>{session.title}</AppText>
            <AppText tone="secondary" style={styles.caption}>{[type, detail].filter(Boolean).join(' · ')}</AppText>
          </View>
          <ChevronRight color={colors.textTertiary} size={17} strokeWidth={1.8} />
        </Pressable>;
      })}
    </Card>
  </>;
}

export default function TodayScreen() {
  const { colors, authSession } = useApp();
  const [today, setToday] = useState(todayIso);
  const [opened, setOpened] = useState<{ id: string; kind: CalendarEntry['kind']; userId: string; day: string } | null>(null);
  const { data, loading, error, refresh } = useCalendarRange(today, shiftDays(today, 6));
  const initialPlan = useInitialPlan();
  const ready = initialPlan.schedule?.initial_plan_status === 'ready';
  const covered = initialPlan.schedule?.horizon_end && initialPlan.schedule.horizon_end >= today;
  const refreshToday = async () => { await Promise.all([refresh(), initialPlan.refresh()]); };
  const sessions = data?.entries.filter(session => session.date === today && session.status !== 'cancelled') ?? [];
  const upcoming = data?.entries.filter(entry => entry.date > today && entry.status === 'planned').slice(0, 2) ?? [];
  const selected = opened && opened.userId === authSession?.user.id && opened.day === today
    ? data?.entries.find(session => session.id === opened.id && session.kind === opened.kind) : undefined;
  const open = (session: CalendarEntry) => {
    if (authSession) setOpened({ id: session.id, kind: session.kind, userId: authSession.user.id, day: today });
  };
  useEffect(() => {
    const timer = setTimeout(() => setToday(todayIso()), Math.max(0, new Date(`${shiftDays(today, 1)}T00:00:00`).getTime() - Date.now()) + 100);
    const listener = AppState.addEventListener('change', status => { if (status === 'active') setToday(todayIso()); });
    return () => { clearTimeout(timer); listener.remove(); };
  }, [today]);

  return <Screen title="Today" subtitle={calendarLabel(today, { weekday: 'long', month: 'long', day: 'numeric' })}
    headerAction={<Pressable accessibilityRole="button" accessibilityLabel="Add sports workout for today"
      style={({ pressed }) => [styles.addSport, pressed && styles.pressed]}
      onPress={() => router.push({ pathname: '/sports-workout', params: { date: today } })}>
      <Plus color={colors.tintText} size={17} strokeWidth={2} />
      <AppText tone="tint" weight="medium" maxFontSizeMultiplier={1.4} style={styles.addLabel}>Add sport</AppText>
    </Pressable>}
    onRefresh={refreshToday} refreshing={loading || initialPlan.loading} preview={false}>
    <InitialPlanStatus schedule={initialPlan.schedule} loading={initialPlan.loading} error={initialPlan.error}
      retrying={initialPlan.retrying} onRetry={initialPlan.retry} onRefresh={initialPlan.refresh} />
    {loading && !data && !initialPlan.loading ? <ActivityIndicator accessibilityLabel="Your session" color={colors.tint} /> : null}
    {error ? <Card style={styles.session}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {data ? <AppText tone="secondary">Showing your last loaded workouts. They may be out of date.</AppText> : null}
      <SecondaryButton onPress={() => void refresh()}>Retry workouts</SecondaryButton>
    </Card> : null}
    {sessions.map(session => <DailyWorkout key={`${session.kind}:${session.id}`} session={session} onOpen={() => open(session)} />)}
    {!initialPlan.schedule && !initialPlan.loading && !initialPlan.error && data && !loading && !error && !sessions.length ? <Card style={styles.session}>
      <View style={styles.intro}>
        <AppText accessibilityRole="header" weight="medium" style={styles.title}>No training plan yet</AppText>
        <AppText tone="secondary" style={styles.body}>Your workouts will appear here once your plan is ready. You can add a sports session in the meantime.</AppText>
      </View>
      <SecondaryButton onPress={() => router.push('/onboarding?edit=1')}>Review training preferences</SecondaryButton>
    </Card> : null}
    {ready && (initialPlan.error || !covered) ? <Card style={styles.session}>
      <AppText tone="secondary">{initialPlan.error || 'Your current plan does not cover today yet.'}</AppText>
      <SecondaryButton onPress={() => void refreshToday()}>Check again</SecondaryButton>
    </Card> : null}
    {ready && covered && !initialPlan.error && data && !loading && !error && !sessions.length ? <Card style={styles.rest}>
      <View aria-hidden style={[styles.badge, { backgroundColor: colors.tintSoft }]}>
        <Moon size={20} color={colors.tintText} strokeWidth={1.5} />
      </View>
      <AppText weight="medium" style={styles.restTitle}>No workout today.</AppText>
      <AppText tone="secondary" style={[styles.body, styles.restSubtitle]}>Take it easy and enjoy a little recovery.</AppText>
    </Card> : null}
    {upcoming.length && !error ? <Upcoming sessions={upcoming} onOpen={open} /> : null}
    {selected && opened ? selected.kind === 'sport'
      ? <SportsWorkoutDetails key={`${opened.userId}:${opened.id}`} session={selected} userId={opened.userId} onClose={() => setOpened(null)} />
      : <WorkoutDetails session={selected} onClose={() => setOpened(null)} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  session: { gap: 16, padding: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  intro: { gap: 6 },
  title: { fontSize: 26, lineHeight: 32, letterSpacing: -0.8 },
  body: { fontSize: 14, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18 },
  exercises: { gap: 12, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  exerciseRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  number: { minWidth: 20, fontSize: 12, lineHeight: 21, fontVariant: ['tabular-nums'] },
  exerciseCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  name: { flexGrow: 1, flexShrink: 1 },
  target: { flexShrink: 1, fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] },
  more: { marginLeft: 30, fontSize: 13, lineHeight: 18 },
  badge: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  plannedIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  compactTitle: { fontSize: 17, lineHeight: 22, letterSpacing: -0.3 },
  upcoming: { paddingVertical: 0 },
  nextRow: { minHeight: 76, paddingVertical: 14, gap: 14 },
  date: { minWidth: 46, alignItems: 'center', borderRightWidth: StyleSheet.hairlineWidth, paddingRight: 14 },
  day: { fontSize: 19, lineHeight: 23, fontVariant: ['tabular-nums'] },
  rest: { alignItems: 'center', gap: 8, paddingVertical: 26 },
  restTitle: { marginTop: 4, fontSize: 22, lineHeight: 28, letterSpacing: -0.4, textAlign: 'center' },
  restSubtitle: { textAlign: 'center' },
  addSport: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  addLabel: { fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.7 },
});
