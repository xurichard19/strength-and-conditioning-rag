import { router } from 'expo-router';
import { Activity, Check, ChevronLeft, ChevronRight, Clock3, Dumbbell, Ellipsis, Layers3, Plus, SkipForward } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Card, EmptyState, LoadingCard, Screen, SecondaryButton, SectionTitle } from '@/components/ui';
import { CalendarDayActions } from '@/components/calendar-day-actions';
import { SportsWorkoutDetails } from '@/components/sports-workout-details';
import { WorkoutDetails } from '@/components/workout-details';
import { eyebrow, radius, space, touch, typography, type Palette } from '@/design/tokens';
import { calendarLabel, calendarRange, calendarTime, monthDates, shiftDays, shiftMonth, weekDates, type CalendarEntry } from '@/lib/calendar';
import { formatDay, isToday, todayIso } from '@/lib/dates';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';
import { useCalendarRange } from '@/state/use-calendar-range';

const statusLabels = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', skipped: 'Skipped', cancelled: 'Cancelled' };
const entryColor = (entry: CalendarEntry, colors: Palette) => entry.kind === 'sport' ? colors.endurance : colors.strength;

function selectedDayLabel(date: string) {
  if (isToday(date)) return 'Today';
  return calendarLabel(date, { weekday: 'long', month: 'short', day: 'numeric' });
}

function entryDetails(entry: CalendarEntry) {
  if (entry.kind === 'workout') return `${entry.exercises?.length ?? 0} ${entry.exercises?.length === 1 ? 'exercise' : 'exercises'}`;
  return [calendarTime(entry.startTime), entry.minutes ? `${entry.minutes} min` : null,
    entry.intensity ? entry.intensity.charAt(0).toUpperCase() + entry.intensity.slice(1) : null].filter(Boolean).join(' · ');
}

function dayAppearance(colors: Palette, selected: boolean, today: boolean, compact: boolean) {
  // The selected day takes the accent fill (it's the control you set); today gets a 2px ink ring, visible either way.
  const highlight = { backgroundColor: selected ? colors.accent : 'transparent', borderColor: today ? colors.textPrimary : 'transparent',
    borderWidth: today ? 2 : StyleSheet.hairlineWidth };
  if (compact) return { container: styles.monthDay, disc: [styles.dayDisc, highlight] };
  return { container: [styles.day, highlight], disc: styles.dayDisc };
}

function daySummary(sessions: CalendarEntry[], loaded: boolean) {
  if (!loaded) return 'Workouts not loaded';
  if (!sessions.length) return 'No workouts planned';
  return sessions.map((session) => `${session.title}, ${session.status}`).join('; ');
}

function CalendarDay({ date, sessions, selected, loaded, compact = false, inMonth = true, onSelect, onHold }: {
  date: string; sessions: CalendarEntry[]; selected: boolean; loaded: boolean;
  compact?: boolean; inMonth?: boolean; onSelect: () => void; onHold: () => void;
}) {
  const { colors } = useApp();
  const today = isToday(date);
  const tone = selected ? 'inverse' : 'secondary';
  // Workouts are filled dots and sports sessions rings: the two colours differ by hue alone.
  const kinds = [...new Set(sessions.map((session) => session.kind))];
  const appearance = dayAppearance(colors, selected, today, compact);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }}
      accessibilityLabel={`${calendarLabel(date, { dateStyle: 'full' })}${today ? ', today' : ''}. ${daySummary(sessions, loaded)}`}
      accessibilityHint="Hold for day options" accessibilityActions={[{ name: 'longpress', label: 'Day options' }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'longpress') onHold(); }}
      onLongPress={onHold} delayLongPress={450}
      onPress={onSelect} style={appearance.container}>
      {!compact ? <AppText tone={tone} weight="medium" style={styles.dayLabel}>{formatDay(date)}</AppText> : null}
      <View style={appearance.disc}>
        {/* Other-month days stay tappable, so they're quieter by colour (7.7:1), not faded below 4.5:1. */}
        <AppText tone={selected ? 'inverse' : 'default'} weight={selected || today ? 'medium' : 'regular'}
          style={[styles.dayNumber, !inMonth && !selected && { color: colors.textTertiary }]}>{Number(date.slice(-2))}</AppText>
      </View>
      <View style={styles.dayDots}>
        {kinds.map((kind) => {
          const color = selected && !compact ? colors.onAccent : kind === 'sport' ? colors.endurance : colors.strength;
          return <View key={kind} style={[styles.dayDot, kind === 'sport' ? { borderColor: color, borderWidth: 1.5 } : { backgroundColor: color }]} />;
        })}
      </View>
    </Pressable>
  );
}

function CalendarGrid({ view, selectedDate, byDate, loaded, onSelect, onHold }: {
  view: 'week' | 'month'; selectedDate: string; byDate: Map<string, CalendarEntry[]>; loaded: boolean;
  onSelect: (date: string) => void; onHold: (date: string) => void;
}) {
  if (view === 'week') return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dayStrip}>
    {weekDates(selectedDate).map((date) => <CalendarDay key={date} date={date} sessions={byDate.get(date) ?? []}
      loaded={loaded} selected={date === selectedDate} onSelect={() => onSelect(date)} onHold={() => onHold(date)} />)}
  </ScrollView>;

  const cells = monthDates(selectedDate);
  return <Card style={styles.monthCard}>
    <View style={styles.calendarRow}>
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <View key={day} style={styles.weekday}>
        <AppText tone="secondary" weight="medium" style={styles.dayLabel}>{day}</AppText>
      </View>)}
    </View>
    {Array.from({ length: cells.length / 7 }, (_, row) => <View key={row} style={styles.calendarRow}>
      {cells.slice(row * 7, row * 7 + 7).map(({ date, inMonth }) => <CalendarDay key={date} date={date}
        sessions={byDate.get(date) ?? []} loaded={loaded && inMonth} selected={date === selectedDate}
        compact inMonth={inMonth} onSelect={() => onSelect(date)} onHold={() => onHold(date)} />)}
    </View>)}
  </Card>;
}

function CalendarFeedback({ error, hasData, onRetry }: {
  error: string | null; hasData: boolean; onRetry: () => void;
}) {
  const { colors } = useApp();
  return error ? <Card style={styles.selectedCard}>
    <AppText style={{ color: colors.danger }}>{error}</AppText>
    {hasData ? <AppText tone="secondary">Showing the last loaded calendar. It may be out of date.</AppText> : null}
    <SecondaryButton onPress={onRetry}>Retry calendar</SecondaryButton>
  </Card> : null;
}

function EntryBadge({ entry, size = 40 }: { entry: CalendarEntry; size?: number }) {
  const { colors } = useApp();
  const Icon = entry.status === 'completed' ? Check : entry.status === 'skipped' ? SkipForward : entry.kind === 'sport' ? Activity : Dumbbell;
  return <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.fill }}>
    <Icon size={size / 2} strokeWidth={1.6} color={entry.status === 'completed' ? colors.success : entry.status === 'skipped' ? colors.textSecondary : entryColor(entry, colors)} />
  </View>;
}

/** The plan lives with the calendar: how far it reaches, whether Arcel is changing it, and its history one tap away. */
function PlanLink() {
  const { colors, authSession } = useApp();
  const userId = authSession?.user.id ?? null;
  const [plan, setPlan] = useState<{ through: string | null; adjusting: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let current = true;
    const api = backendFor(userId);
    void Promise.all([api.getPlanningSchedule(), api.getPlanningJobs()]).then(([schedule, jobs]) => {
      if (current) setPlan({ through: schedule?.horizon_end ?? null, adjusting: jobs.some(job => job.status === 'pending' || job.status === 'running') });
    }).catch(() => { if (current) setPlan(null); });
    return () => { current = false; };
  }, [userId]);
  const status = plan?.adjusting ? 'Arcel is adjusting your plan…'
    : plan?.through ? `Planned through ${calendarLabel(plan.through, { month: 'short', day: 'numeric' })}` : 'Your plan, updates and history';
  return <Pressable accessibilityRole="button" accessibilityLabel={`Your plan. ${status}`} accessibilityHint="Opens your plan, what changed and undo"
    onPress={() => router.push('/plan')} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={styles.planLink}>
      {plan?.adjusting ? <Clock3 color={colors.textSecondary} size={20} strokeWidth={1.6} /> : <Layers3 color={colors.tintText} size={20} strokeWidth={1.6} />}
      <View style={styles.copy}>
        <AppText weight="medium">Your plan</AppText>
        <AppText tone="secondary" style={styles.meta}>{status}</AppText>
      </View>
      <AppText tone="tint" weight="medium" style={styles.meta}>Plan & history</AppText>
      <ChevronRight color={colors.tintText} size={17} strokeWidth={1.6} />
    </Card>
  </Pressable>;
}

function SelectedSession({ session, onOpen }: { session: CalendarEntry; onOpen: () => void }) {
  const { colors } = useApp();
  const detail = entryDetails(session);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${session.title} ${session.kind === 'sport' ? 'sports session' : 'workout'}`}
    accessibilityHint={session.kind === 'sport' ? 'Opens its details' : 'Opens exercises, set targets, and notes'}
    onPress={onOpen} style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.selectedCard}>
        <View style={styles.sessionEyebrowRow}>
          <AppText tone="secondary" weight="medium" style={styles.sessionEyebrow}>{session.kind === 'sport' ? 'Sports session' : 'Workout'}</AppText>
          <View style={[styles.statusDot, { backgroundColor: session.status === 'completed' ? colors.success : colors.textTertiary }]} />
          <AppText tone="secondary" style={styles.meta}>{statusLabels[session.status]}</AppText>
        </View>
        <View style={styles.selectedHeader}>
          <View style={styles.copy}>
            <AppText numberOfLines={2} weight="medium" style={[styles.sessionTitle, session.status === 'skipped' && styles.skipped]}>{session.title}</AppText>
          </View>
          <EntryBadge entry={session} />
        </View>
        {detail ? <AppText tone="secondary" style={styles.detail}>{detail}</AppText> : null}
        {session.notes ? <AppText numberOfLines={2} tone="secondary" style={styles.detail}>{session.notes}</AppText> : null}
        <View style={[styles.detailsLink, { borderTopColor: colors.separator }]}>
          <AppText tone="tint" weight="medium" style={styles.meta}>{session.kind === 'sport' ? 'Sports session details' : 'Workout details'}</AppText>
          <ChevronRight color={colors.tintText} size={17} strokeWidth={1.6} />
        </View>
      </Card>
    </Pressable>;
}

function DayAgenda({ sessions, ready, pending, onOpen }: {
  sessions: CalendarEntry[]; ready: boolean; pending: boolean; onOpen: (session: CalendarEntry) => void;
}) {
  if (pending) return <LoadingCard label="Loading this day’s workouts" />;
  if (sessions.length) return <>{sessions.map((session) => <SelectedSession key={`${session.kind}:${session.id}`}
    session={session} onOpen={() => onOpen(session)} />)}</>;
  if (!ready) return null;
  return <EmptyState title="Nothing planned for this day." style={styles.emptyDay}>Add a sports session below, or pick another day.</EmptyState>;
}

function SessionRow({ session, last, onSelect }: { session: CalendarEntry; last: boolean; onSelect: () => void }) {
  const { colors } = useApp();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${formatDay(session.date)}: ${session.title}`} onPress={onSelect} style={({ pressed }) => [styles.listRow, !last && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && styles.pressed]}>
      <AppText tone="secondary" weight="medium" style={styles.listDay}>{isToday(session.date) ? 'Today' : formatDay(session.date)}</AppText>
      <EntryBadge entry={session} size={32} />
      <View style={styles.copy}>
        <AppText weight="medium" numberOfLines={1} style={session.status === 'skipped' && styles.skipped}>{session.title}</AppText>
        <AppText tone="secondary" style={styles.meta}>{statusLabels[session.status]}</AppText>
      </View>
      {session.minutes ? <AppText tone="secondary" style={styles.meta}>{session.minutes}m</AppText> : null}
      <ChevronRight color={colors.textTertiary} size={16} strokeWidth={1.6} />
    </Pressable>
  );
}

export default function WeekScreen() {
  const { colors, authSession } = useApp();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [heldDate, setHeldDate] = useState<string | null>(null);
  const [openedSession, setOpenedSession] = useState<{ id: string; kind: CalendarEntry['kind']; userId: string } | null>(null);
  const [start, end] = calendarRange(selectedDate, view);
  const { data, loading, error, refresh } = useCalendarRange(start, end);
  const selectedSession = openedSession?.userId === authSession?.user.id
    ? data?.entries.find(entry => entry.kind === openedSession?.kind && entry.id === openedSession?.id) : undefined;
  const openSession = (session: CalendarEntry) => {
    if (authSession) setOpenedSession({ id: session.id, kind: session.kind, userId: authSession.user.id });
  };
  const hold = (date: string) => { setSelectedDate(date); setHeldDate(date); };
  const byDate = useMemo(() => {
    const days = new Map<string, CalendarEntry[]>();
    for (const session of data?.entries ?? []) {
      if (!days.has(session.date)) days.set(session.date, []);
      days.get(session.date)!.push(session);
    }
    return days;
  }, [data]);
  const week = weekDates(selectedDate);
  const selected = byDate.get(selectedDate) ?? [];
  const weekSessions = week.flatMap((date) => byDate.get(date) ?? []);
  const periodTitle = view === 'month'
    ? calendarLabel(selectedDate, { month: 'long', year: 'numeric' })
    : `${calendarLabel(week[0], { month: 'short', day: 'numeric' })} – ${calendarLabel(week[6], { month: 'short', day: 'numeric' })}`;
  const step = (direction: number) => setSelectedDate(view === 'month' ? shiftMonth(selectedDate, direction) : shiftDays(selectedDate, direction * 7));

  return (
    <Screen title="Calendar" subtitle="Your training, in view." onRefresh={refresh} refreshing={loading && Boolean(data)} preview={false}>
      <PlanLink />
      <View style={styles.toolbar}>
        <View accessibilityRole="tablist" accessibilityLabel="Calendar view" style={[styles.viewSwitch, { borderColor: colors.separator }]}>
          {(['week', 'month'] as const).map((option) => <Pressable key={option} accessibilityRole="tab"
            accessibilityLabel={option === 'week' ? 'Week view' : 'Month view'} aria-selected={view === option}
            onPress={() => setView(option)} style={[styles.viewOption, view === option && { backgroundColor: colors.fill }]}>
            <AppText weight="medium" tone={view === option ? 'default' : 'secondary'} style={styles.controlText}>{option === 'week' ? 'Week' : 'Month'}</AppText>
          </Pressable>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={() => setSelectedDate(todayIso())} style={styles.todayButton}>
          <AppText tone="tint" weight="medium" style={styles.controlText}>Today</AppText>
        </Pressable>
      </View>
      <View style={styles.periodHeader}>
        <AppText weight="medium" style={styles.periodTitle}>{periodTitle}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${view}`} onPress={() => step(-1)} style={styles.stepButton}>
          <ChevronLeft color={colors.textSecondary} size={21} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Next ${view}`} onPress={() => step(1)} style={styles.stepButton}>
          <ChevronRight color={colors.textSecondary} size={21} />
        </Pressable>
      </View>
      <CalendarGrid view={view} selectedDate={selectedDate} byDate={byDate} loaded={Boolean(data)} onSelect={setSelectedDate} onHold={hold} />
      <CalendarFeedback error={error} hasData={Boolean(data)} onRetry={() => void refresh()} />

      <View style={styles.agendaHeading}>
        <View style={styles.copy}><SectionTitle>{selectedDayLabel(selectedDate)}</SectionTitle></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Options for selected day" onPress={() => setHeldDate(selectedDate)} style={styles.stepButton}>
          <Ellipsis color={colors.textSecondary} size={22} />
        </Pressable>
      </View>
      <DayAgenda sessions={selected} ready={Boolean(data) && !loading && !error} pending={!data && !error} onOpen={openSession} />
      {/* A past day can only be logged; today and later days are planned (today's log lives in the day's options and on Today). */}
      {selectedDate < todayIso()
        ? <SecondaryButton icon={Plus} onPress={() => router.push({ pathname: '/sports-workout', params: { date: selectedDate, log: '1' } })}>Log a session you did</SecondaryButton>
        : <SecondaryButton icon={Plus} onPress={() => router.push({ pathname: '/sports-workout', params: { date: selectedDate } })}>Add sports session</SecondaryButton>}

      {view === 'week' && weekSessions.length > 0 ? <>
        <SectionTitle>At a glance</SectionTitle>
        <View style={[styles.listCard, { borderTopColor: colors.separator }]}>
          {weekSessions.map((session, index) => <SessionRow key={`${session.kind}:${session.id}`} session={session} last={index === weekSessions.length - 1}
            onSelect={() => { setSelectedDate(session.date); openSession(session); }} />)}
        </View>
      </> : null}
      {heldDate ? <CalendarDayActions date={heldDate} onClose={() => setHeldDate(null)} /> : null}
      {selectedSession && openedSession ? selectedSession.kind === 'sport'
        ? <SportsWorkoutDetails key={`${openedSession.userId}:${openedSession.id}`} session={selectedSession}
          userId={openedSession.userId} onClose={() => setOpenedSession(null)} />
        : <WorkoutDetails session={selectedSession} userId={openedSession.userId} onClose={() => setOpenedSession(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  planLink: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: touch.min },
  // Skipped stays visible, struck through, so the week still shows what was planned.
  skipped: { textDecorationLine: 'line-through' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xs, marginBottom: space.xs },
  agendaHeading: { flexDirection: 'row', alignItems: 'center' },
  viewSwitch: { flexDirection: 'row', borderRadius: radius.capsule, padding: space.xs, borderWidth: StyleSheet.hairlineWidth },
  viewOption: { minWidth: 76, minHeight: touch.min, borderRadius: radius.capsule, justifyContent: 'center', alignItems: 'center' },
  controlText: typography.caption,
  todayButton: { minHeight: touch.min, paddingHorizontal: space.md, justifyContent: 'center' },
  periodHeader: { flexDirection: 'row', alignItems: 'center' },
  periodTitle: { ...typography.heading, flex: 1 },
  stepButton: { width: touch.min, height: touch.min, alignItems: 'center', justifyContent: 'center' },
  monthCard: { paddingHorizontal: space.xs, paddingVertical: space.sm },
  calendarRow: { flexDirection: 'row' },
  weekday: { flex: 1, alignItems: 'center', paddingVertical: space.sm },
  monthDay: { flex: 1, minHeight: touch.min, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  dayStrip: { flexGrow: 1, gap: space.xs, paddingBottom: space.xs },
  day: { flex: 1, minWidth: touch.min, minHeight: 80, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayLabel: typography.caption,
  dayDisc: { minWidth: 36, minHeight: 36, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dayNumber: typography.heading,
  dayDots: { flexDirection: 'row', gap: 3, height: 6 },
  dayDot: { width: 6, height: 6, borderRadius: 3 },
  selectedCard: { gap: space.md, padding: space.xl },
  sessionEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  sessionEyebrow: { ...eyebrow, flex: 1 },
  statusDot: { width: 4, height: 4, borderRadius: 2 },
  selectedHeader: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  copy: { flex: 1 },
  sessionTitle: typography.heading,
  detailsLink: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, minHeight: touch.min },
  meta: typography.caption,
  detail: typography.body,
  listCard: { borderTopWidth: StyleSheet.hairlineWidth },
  listRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space.md },
  listDay: { ...typography.caption, width: 40 },
  emptyDay: { paddingVertical: space.xl },
  pressed: { opacity: 0.7 },
});
