import { Activity, Check, ChevronLeft, ChevronRight, Dumbbell, Ellipsis } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Card, Screen, SecondaryButton, SectionTitle, SegmentIndicator } from '@/components/ui';
import { CalendarDayActions } from '@/components/calendar-day-actions';
import { SportsWorkoutDetails } from '@/components/sports-workout-details';
import { WorkoutDetails } from '@/components/workout-details';
import type { Palette } from '@/design/tokens';
import { calendarLabel, calendarRange, calendarTime, monthDates, shiftDays, shiftMonth, weekDates, type CalendarEntry } from '@/lib/calendar';
import { formatDay, isToday, todayIso } from '@/lib/dates';
import { useApp } from '@/state/app-context';
import { useCalendarRange } from '@/state/use-calendar-range';

const statusLabels = { planned: 'Planned', in_progress: 'In progress', completed: 'Completed', skipped: 'Skipped', cancelled: 'Cancelled' };
const entryColor = (entry: CalendarEntry, colors: Palette) => entry.kind === 'sport' ? colors.endurance : colors.strength;

function selectedDayLabel(date: string) {
  if (isToday(date)) return `Today, ${calendarLabel(date, { month: 'short', day: 'numeric' })}`;
  return calendarLabel(date, { weekday: 'long', month: 'short', day: 'numeric' });
}

function entryDetails(entry: CalendarEntry) {
  if (entry.kind === 'workout') return `${entry.exercises?.length ?? 0} ${entry.exercises?.length === 1 ? 'exercise' : 'exercises'}`;
  return [calendarTime(entry.startTime), entry.minutes ? `${entry.minutes} min` : null,
    entry.intensity ? entry.intensity.charAt(0).toUpperCase() + entry.intensity.slice(1) : null].filter(Boolean).join(' · ');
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
  const dots = [...new Set(sessions.map((session) => entryColor(session, colors)))];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }}
      accessibilityLabel={`${calendarLabel(date, { dateStyle: 'full' })}${today ? ', today' : ''}. ${daySummary(sessions, loaded)}`}
      accessibilityHint="Hold for day options" accessibilityActions={[{ name: 'longpress', label: 'Day options' }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'longpress') onHold(); }}
      onLongPress={onHold} delayLongPress={450}
      onPress={onSelect} style={({ pressed }) => [styles.day, !inMonth && styles.adjacent, pressed && styles.pressed]}>
      {!compact ? <AppText maxFontSizeMultiplier={1.25} tone={selected || today ? 'tint' : 'secondary'} weight="medium" style={styles.dayLabel}>{formatDay(date)}</AppText> : null}
      <View style={[styles.dayDisc, today && { borderColor: colors.tintText }, selected && { backgroundColor: colors.tintText }]}>
        <AppText maxFontSizeMultiplier={1.25} tone={selected ? 'inverse' : today ? 'tint' : 'default'} weight={selected || today ? 'semibold' : 'regular'}
          style={[styles.dayNumber, compact && styles.monthNumber]}>{Number(date.slice(-2))}</AppText>
      </View>
      <View style={styles.dayDots}>
        {dots.map((color) => <View key={color} style={[styles.dayDot, { backgroundColor: color }]} />)}
      </View>
    </Pressable>
  );
}

function CalendarGrid({ view, selectedDate, byDate, loaded, onSelect, onHold }: {
  view: 'week' | 'month'; selectedDate: string; byDate: Map<string, CalendarEntry[]>; loaded: boolean;
  onSelect: (date: string) => void; onHold: (date: string) => void;
}) {
  if (view === 'week') return <View style={styles.calendarRow}>
    {weekDates(selectedDate).map((date) => <CalendarDay key={date} date={date} sessions={byDate.get(date) ?? []}
      loaded={loaded} selected={date === selectedDate} onSelect={() => onSelect(date)} onHold={() => onHold(date)} />)}
  </View>;

  const cells = monthDates(selectedDate);
  return <View>
    <View style={styles.calendarRow}>
      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <View key={day} style={styles.weekday}>
        <AppText maxFontSizeMultiplier={1.25} tone="secondary" weight="medium" style={styles.dayLabel}>{day}</AppText>
      </View>)}
    </View>
    {Array.from({ length: cells.length / 7 }, (_, row) => <View key={row} style={styles.calendarRow}>
      {cells.slice(row * 7, row * 7 + 7).map(({ date, inMonth }) => <CalendarDay key={date} date={date}
        sessions={byDate.get(date) ?? []} loaded={loaded && inMonth} selected={date === selectedDate}
        compact inMonth={inMonth} onSelect={() => onSelect(date)} onHold={() => onHold(date)} />)}
    </View>)}
  </View>;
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
  const Icon = entry.status === 'completed' ? Check : entry.kind === 'sport' ? Activity : Dumbbell;
  const color = entry.status === 'completed' ? colors.success : entryColor(entry, colors);
  return <View style={[styles.badge, { width: size, height: size, borderRadius: size / 3, backgroundColor: `${color}16` }]}>
    <Icon size={size / 2} strokeWidth={1.8} color={color} />
  </View>;
}

function SelectedSession({ session, onOpen }: { session: CalendarEntry; onOpen: () => void }) {
  const { colors } = useApp();
  const detail = entryDetails(session);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${session.title} workout`}
    accessibilityHint={session.kind === 'sport' ? 'Opens session details' : 'Opens exercises, set targets, and notes'}
    onPress={onOpen} style={({ pressed }) => pressed && styles.pressed}>
      <Card style={styles.selectedCard}>
        <View style={styles.selectedHeader}>
          <EntryBadge entry={session} />
          <View style={styles.copy}>
            <AppText weight="semibold" numberOfLines={2} style={styles.sessionTitle}>{session.title}</AppText>
            <AppText tone="secondary" style={styles.meta}>
              {statusLabels[session.status]}{detail ? ` · ${detail}` : ''}
            </AppText>
          </View>
          <ChevronRight color={colors.textTertiary} size={18} strokeWidth={1.8} />
        </View>
        {session.notes ? <AppText numberOfLines={2} tone="secondary" style={styles.detail}>{session.notes}</AppText> : null}
      </Card>
    </Pressable>;
}

function DayAgenda({ sessions, ready, onOpen }: {
  sessions: CalendarEntry[]; ready: boolean; onOpen: (session: CalendarEntry) => void;
}) {
  if (sessions.length) return <>{sessions.map((session) => <SelectedSession key={`${session.kind}:${session.id}`}
    session={session} onOpen={() => onOpen(session)} />)}</>;
  if (!ready) return null;
  return <Card><AppText tone="secondary">No workouts planned for this day.</AppText></Card>;
}

function SessionRow({ session, last, onSelect }: { session: CalendarEntry; last: boolean; onSelect: () => void }) {
  const { colors } = useApp();
  const weekday = formatDay(session.date);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${weekday}: ${session.title}`} onPress={onSelect} style={({ pressed }) => [styles.listRow, !last && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }, pressed && styles.pressed]}>
      <AppText tone="secondary" weight="medium" style={styles.listDay}>{isToday(session.date) ? 'Today' : weekday}</AppText>
      <EntryBadge entry={session} size={32} />
      <View style={styles.copy}>
        <AppText weight="medium" numberOfLines={1}>{session.title}</AppText>
        <AppText tone="secondary" style={styles.meta}>{[statusLabels[session.status], calendarTime(session.startTime)].filter(Boolean).join(' · ')}</AppText>
      </View>
      {session.minutes ? <AppText tone="secondary" style={styles.meta}>{session.minutes}m</AppText> : null}
      <ChevronRight color={colors.textTertiary} size={16} strokeWidth={1.6} />
    </Pressable>
  );
}

export default function WeekScreen() {
  const { colors, authSession } = useApp();
  const [view, setView] = useState<'week' | 'month'>('week');
  const [selectedDate, setSelectedDate] = useState(todayIso);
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
  const selected = byDate.get(selectedDate) ?? [];
  const sessions = data?.entries ?? [];
  const workouts = sessions.filter(session => session.kind === 'workout').length;
  const sports = sessions.length - workouts;
  const periodTitle = view === 'month'
    ? calendarLabel(selectedDate, { month: 'long', year: 'numeric' })
    : start.slice(0, 7) === end.slice(0, 7)
      ? `${calendarLabel(start, { month: 'short', day: 'numeric' })}–${Number(end.slice(-2))}, ${end.slice(0, 4)}`
      : `${calendarLabel(start, { month: 'short', day: 'numeric' })} – ${calendarLabel(end, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const step = (direction: number) => setSelectedDate(view === 'month' ? shiftMonth(selectedDate, direction) : shiftDays(selectedDate, direction * 7));

  return (
    <Screen title="Calendar" onRefresh={refresh} refreshing={loading} preview={false}>
      <View style={styles.toolbar}>
        <View accessibilityRole="tablist" accessibilityLabel="Calendar view" style={[styles.viewSwitch, { backgroundColor: colors.fill }]}>
          <SegmentIndicator count={2} index={view === 'week' ? 0 : 1} />
          {(['week', 'month'] as const).map((option) => <Pressable key={option} accessibilityRole="tab"
            accessibilityLabel={option === 'week' ? 'Week view' : 'Month view'} aria-selected={view === option}
            onPress={() => setView(option)} style={({ pressed }) => [styles.viewOption, pressed && styles.pressed]}>
            <AppText maxFontSizeMultiplier={1.4} weight="medium" tone={view === option ? 'tint' : 'secondary'} style={styles.controlText}>{option === 'week' ? 'Week' : 'Month'}</AppText>
          </Pressable>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={() => setSelectedDate(todayIso())}
          style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}>
          <AppText tone="tint" weight="medium" style={styles.controlText}>Today</AppText>
        </Pressable>
      </View>
      <Card style={styles.calendar}>
        <View style={styles.periodHeader}>
          <AppText accessibilityRole="header" weight="medium" style={styles.periodTitle}>{periodTitle}</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel={`Previous ${view}`} onPress={() => step(-1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}>
            <ChevronLeft color={colors.textSecondary} size={20} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Next ${view}`} onPress={() => step(1)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}>
            <ChevronRight color={colors.textSecondary} size={20} />
          </Pressable>
        </View>
        <CalendarGrid view={view} selectedDate={selectedDate} byDate={byDate} loaded={Boolean(data)} onSelect={setSelectedDate} onHold={hold} />
        {sessions.length > 0 ? <View style={[styles.legend, { borderTopColor: colors.separator }]}>
          <View style={styles.legendItem}>
            <View style={[styles.dayDot, { backgroundColor: colors.strength }]} />
            <AppText tone="secondary" style={styles.meta}>{workouts} {workouts === 1 ? 'workout' : 'workouts'}</AppText>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.dayDot, { backgroundColor: colors.endurance }]} />
            <AppText tone="secondary" style={styles.meta}>{sports} sports {sports === 1 ? 'session' : 'sessions'}</AppText>
          </View>
        </View> : null}
      </Card>
      <CalendarFeedback error={error} hasData={Boolean(data)} onRetry={() => void refresh()} />

      <View style={styles.agendaHeading}>
        <AppText accessibilityRole="header" weight="medium" style={styles.agendaTitle}>{selectedDayLabel(selectedDate)}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel="Options for selected day" accessibilityHint="Add a sports workout or open chat"
          onPress={() => setHeldDate(selectedDate)} style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}>
          <Ellipsis color={colors.tintText} size={22} />
        </Pressable>
      </View>
      <DayAgenda sessions={selected} ready={Boolean(data) && !loading && !error} onOpen={openSession} />

      {view === 'week' && sessions.length > 0 ? <>
        <SectionTitle>Weekly schedule</SectionTitle>
        <View>
          {sessions.map((session, index) => <SessionRow key={`${session.kind}:${session.id}`} session={session} last={index === sessions.length - 1}
            onSelect={() => { setSelectedDate(session.date); openSession(session); }} />)}
        </View>
      </> : null}
      {heldDate ? <CalendarDayActions date={heldDate} onClose={() => setHeldDate(null)} /> : null}
      {selectedSession && openedSession ? selectedSession.kind === 'sport'
        ? <SportsWorkoutDetails key={`${openedSession.userId}:${openedSession.id}`} session={selectedSession}
          userId={openedSession.userId} onClose={() => setOpenedSession(null)} />
        : <WorkoutDetails session={selectedSession} onClose={() => setOpenedSession(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  viewSwitch: { width: 168, maxWidth: '100%', flexDirection: 'row', borderRadius: 14, padding: 4 },
  viewOption: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  controlText: { fontSize: 14, lineHeight: 20 },
  todayButton: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  calendar: { paddingHorizontal: 6, paddingTop: 6, paddingBottom: 12, gap: 10 },
  periodHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 10 },
  periodTitle: { flex: 1, fontSize: 16, lineHeight: 22, letterSpacing: -0.3 },
  stepButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  calendarRow: { flexDirection: 'row' },
  weekday: { flex: 1, alignItems: 'center', paddingBottom: 6 },
  day: { flex: 1, minWidth: 0, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4 },
  adjacent: { opacity: 0.45 },
  dayLabel: { fontSize: 12, lineHeight: 16 },
  dayDisc: { minWidth: 34, minHeight: 34, borderRadius: 17, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dayNumber: { fontSize: 17, lineHeight: 22, fontVariant: ['tabular-nums'] },
  monthNumber: { fontSize: 15 },
  dayDots: { flexDirection: 'row', gap: 3, height: 5 },
  dayDot: { width: 5, height: 5, borderRadius: 3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginHorizontal: 10, marginTop: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  agendaHeading: { flexDirection: 'row', alignItems: 'center', marginRight: -10, marginBottom: -6 },
  agendaTitle: { flex: 1, fontSize: 18, lineHeight: 24, letterSpacing: -0.4 },
  selectedCard: { gap: 10 },
  selectedHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  badge: { alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  sessionTitle: { fontSize: 17, lineHeight: 22, letterSpacing: -0.3 },
  meta: { fontSize: 13, lineHeight: 18 },
  detail: { fontSize: 14, lineHeight: 20 },
  listRow: { minHeight: 68, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  listDay: { minWidth: 42, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.7 },
});
