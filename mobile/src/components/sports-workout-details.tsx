import { router } from 'expo-router';
import { Activity, Ban, CalendarDays, Clock3, Ellipsis, FileText, Gauge, Pencil, Timer, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { announce, useAnnouncement } from '@/lib/a11y';
import { calendarLabel, calendarTime, type CalendarEntry } from '@/lib/calendar';
import { errorMessage } from '@/lib/errors';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';
import { ActionSheet } from './action-sheet';
import { AppText, PrimaryButton, SecondaryButton } from './ui';

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** Sports fields already arrive with the calendar; opening details needs no extra request. */
function WorkoutFields({ session }: { session: CalendarEntry }) {
  const { colors } = useApp();
  const metrics = [
    { Icon: Clock3, name: 'Start time', value: calendarTime(session.startTime) ?? 'Not set' },
    { Icon: Timer, name: 'Planned duration', value: session.minutes == null ? 'Not set' : `${session.minutes} minutes` },
  ];
  return <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} showsVerticalScrollIndicator={false}>
    <View style={[styles.summary, { borderColor: colors.separator }]}>
      <View style={styles.summaryHeader}>
        <View style={[styles.sportIcon, { backgroundColor: colors.fill }]}><Activity color={colors.endurance} size={20} strokeWidth={1.6} /></View>
        <AppText tone="secondary" weight="medium" style={styles.eyebrow}>SPORTS SESSION</AppText>
        <View style={styles.status}>
          <View style={[styles.statusDot, { backgroundColor: session.status === 'completed' ? colors.success : colors.textSecondary }]} />
          <AppText selectable weight="medium" style={styles.statusText}>{label(session.status)}</AppText>
        </View>
      </View>
      <View style={styles.date}>
        <CalendarDays color={colors.textSecondary} size={16} />
        <AppText selectable weight="medium" style={styles.dateText}>{calendarLabel(session.date, { dateStyle: 'full' })}</AppText>
      </View>
    </View>
    <View style={styles.metrics}>
      {metrics.map(({ Icon, name, value }) => <View key={name} style={styles.metric}>
        <Icon color={colors.textSecondary} size={18} strokeWidth={1.8} />
        <AppText tone="secondary" style={styles.label}>{name}</AppText>
        <AppText selectable style={styles.metricValue}>{value}</AppText>
      </View>)}
    </View>
    <View style={[styles.intensity, { borderColor: colors.separator }]}>
      <Gauge color={colors.textSecondary} size={18} strokeWidth={1.8} />
      <AppText tone="secondary" style={styles.intensityLabel}>Intensity</AppText>
      <AppText selectable weight="medium" style={styles.intensityValue}>{session.intensity ? label(session.intensity) : 'Not set'}</AppText>
    </View>
    <View style={styles.notes}>
      <View style={styles.notesHeading}><FileText color={colors.textSecondary} size={17} strokeWidth={1.8} /><AppText weight="medium" style={styles.notesTitle}>Notes</AppText></View>
      <AppText selectable tone="secondary" style={styles.notesText}>{session.notes || 'No notes added.'}</AppText>
    </View>
  </ScrollView>;
}

/** Confirm permanent deletion, scope it to the account, and revalidate affected calendar ranges. */
export function SportsWorkoutDetails({ session, userId, onClose }: {
  session: CalendarEntry; userId: string; onClose: () => void;
}) {
  const { colors, invalidateCalendar } = useApp();
  const [action, setAction] = useState<'details' | 'menu' | 'delete'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function remove() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(null);
    try {
      const deleted = await backendFor(userId).deleteSportsWorkout(session.id);
      // Another device may have moved this workout since the displayed range was loaded.
      if (deleted.scheduled_date !== session.date) invalidateCalendar(userId, deleted.scheduled_date, deleted.scheduled_date);
      if (mounted.current) onClose();
    } catch (failure) {
      pending.current = false;
      if (mounted.current) { setBusy(false); setError(errorMessage(failure, 'Could not delete this sports session.')); }
    } finally {
      // A lost response can still mean a committed delete; never keep the old range fresh.
      invalidateCalendar(userId, session.date, session.date);
    }
  }

  const statusMessages = { planned: 'Sports session marked as not done.', completed: 'Sports session marked as done.', cancelled: 'Sports session marked as skipped.' };
  async function setStatus(next: keyof typeof statusMessages) {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(null);
    try {
      await backendFor(userId).setSportsWorkoutStatus(session.id, next);
      announce(statusMessages[next]);
      if (mounted.current) onClose();
    } catch (failure) {
      pending.current = false;
      if (mounted.current) { setBusy(false); setError(errorMessage(failure, 'Could not update this sports session.')); }
    } finally {
      invalidateCalendar(userId, session.date, session.date);
    }
  }

  return <ActionSheet title={action === 'delete' ? 'Delete sports session?' : session.title}
    onClose={() => { if (!pending.current) onClose(); }}
    headerAction={action === 'details' ? <Pressable accessibilityRole="button" accessibilityLabel="Sports session options"
      onPress={() => setAction('menu')} style={styles.options}>
      <Ellipsis color={colors.textSecondary} size={22} />
    </Pressable> : undefined}>
    {action === 'details' ? <>
      <WorkoutFields session={session} />
      <View style={styles.statusActions}>
        {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
        {session.status === 'completed'
          ? <SecondaryButton disabled={busy} style={styles.button} onPress={() => void setStatus('planned')}>Mark as not done</SecondaryButton>
          : <PrimaryButton loading={busy} disabled={busy} style={styles.button} onPress={() => void setStatus('completed')}>Mark as done</PrimaryButton>}
      </View>
    </> : <View style={styles.actions}>
      {action === 'delete' ? <AppText tone="secondary" style={styles.confirmation}>This removes {session.title.toLowerCase()} on {calendarLabel(session.date, { month: 'short', day: 'numeric', year: 'numeric' })} from your calendar. This cannot be undone.</AppText> : null}
      {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      {action === 'menu' ? <>
        <SecondaryButton icon={Pencil} style={styles.button} onPress={() => {
          onClose();
          router.push({ pathname: '/sports-workout', params: { date: session.date, id: session.id } });
        }}>Edit sports session</SecondaryButton>
        {session.status === 'planned' ? <SecondaryButton icon={Ban} disabled={busy} style={styles.button}
          accessibilityHint="Takes it off your calendar; Arcel keeps the record"
          onPress={() => void setStatus('cancelled')}>Mark as skipped</SecondaryButton> : null}
        <SecondaryButton destructive icon={Trash2} style={styles.button} onPress={() => setAction('delete')}>Delete sports session</SecondaryButton>
      </> :
      <PrimaryButton destructive loading={busy} disabled={busy} style={styles.button} accessibilityLabel="Delete sports session" onPress={() => void remove()}>
        {busy ? 'Deleting…' : 'Delete'}
      </PrimaryButton>}
      <SecondaryButton disabled={busy} style={styles.button} onPress={() => { setError(null); setAction('details'); }}>Cancel</SecondaryButton>
    </View>}
  </ActionSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  fields: { gap: 22, paddingTop: 8, paddingBottom: 20 },
  summary: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 22, gap: 18 },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  sportIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, fontSize: 11, lineHeight: 16, letterSpacing: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 5, height: 5, borderRadius: 3 },
  statusText: { fontSize: 11, lineHeight: 15 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dateText: { flex: 1, fontSize: 14, lineHeight: 20 },
  metrics: { flexDirection: 'row', gap: 20 },
  metric: { flex: 1, gap: 9 },
  metricValue: { fontSize: 24, lineHeight: 30, letterSpacing: -0.6, fontVariant: ['tabular-nums'] },
  label: { fontSize: 12, lineHeight: 17 },
  intensity: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 20, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  intensityLabel: { flex: 1, fontSize: 13, lineHeight: 19 },
  intensityValue: { flexShrink: 1, fontSize: 14, lineHeight: 20 },
  notes: { gap: 14 },
  notesHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  notesTitle: { fontSize: 14, lineHeight: 20 },
  notesText: { fontSize: 14, lineHeight: 23 },
  options: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  actions: { gap: 10, paddingTop: 16, paddingBottom: 8 },
  statusActions: { gap: 10, paddingBottom: 8 },
  confirmation: { fontSize: 15, lineHeight: 23, marginBottom: 10 },
  button: { minHeight: 52, borderRadius: 16, borderWidth: 0 },
});
