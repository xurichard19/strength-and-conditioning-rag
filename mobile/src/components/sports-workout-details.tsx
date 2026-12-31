import { Ellipsis, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { calendarLabel, calendarTime, type CalendarEntry } from '@/lib/calendar';
import { errorMessage } from '@/lib/errors';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';
import { ActionSheet, SheetDateStatus } from './action-sheet';
import { AppText, PrimaryButton, SecondaryButton } from './ui';

const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

function WorkoutFields({ session }: { session: CalendarEntry }) {
  const { colors } = useApp();
  return <ScrollView style={styles.scroll} contentContainerStyle={styles.fields} showsVerticalScrollIndicator={false}>
    <SheetDateStatus date={calendarLabel(session.date, { dateStyle: 'full' })} status={label(session.status)}
      color={session.status === 'completed' ? colors.success : colors.endurance} />
    <View style={styles.metrics}>
      <View style={styles.metric}>
        <AppText tone="secondary" style={styles.label}>Start time</AppText>
        <AppText selectable weight="medium" style={styles.metricValue}>{calendarTime(session.startTime) ?? 'Not set'}</AppText>
      </View>
      <View style={styles.metric}>
        <AppText tone="secondary" style={styles.label}>Planned duration</AppText>
        <AppText selectable weight="medium" style={styles.metricValue}>{session.minutes == null ? 'Not set' : `${session.minutes} minutes`}</AppText>
      </View>
    </View>
    <View style={[styles.intensity, { borderColor: colors.separator }]}>
      <AppText tone="secondary" style={styles.detail}>Intensity</AppText>
      <AppText selectable weight="medium" style={styles.detail}>{session.intensity ? label(session.intensity) : 'Not set'}</AppText>
    </View>
    <View style={styles.notes}>
      <AppText weight="medium" style={styles.detail}>Notes</AppText>
      <AppText selectable tone="secondary" style={styles.detail}>{session.notes || 'No notes added.'}</AppText>
    </View>
  </ScrollView>;
}

export function SportsWorkoutDetails({ session, userId, onClose }: {
  session: CalendarEntry; userId: string; onClose: () => void;
}) {
  const { colors, invalidateCalendar } = useApp();
  const [action, setAction] = useState<'details' | 'menu' | 'delete'>('details');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      if (mounted.current) { setBusy(false); setError(errorMessage(failure, 'Could not delete this workout.')); }
    } finally {
      // A lost response can still mean a committed delete; never keep the old range fresh.
      invalidateCalendar(userId, session.date, session.date);
    }
  }

  return <ActionSheet title={action === 'delete' ? 'Delete sports workout?' : session.title}
    onClose={() => { if (!pending.current) onClose(); }}
    headerAction={action === 'details' ? <Pressable accessibilityRole="button" accessibilityLabel="Workout options"
      onPress={() => setAction('menu')} style={({ pressed }) => [styles.options, pressed && { backgroundColor: colors.fill }]}>
      <Ellipsis color={colors.textSecondary} size={22} />
    </Pressable> : undefined}>
    {action === 'details' ? <WorkoutFields session={session} /> : <View style={styles.actions}>
      {action === 'delete' ? <AppText tone="secondary" style={styles.confirmation}>This removes {session.title.toLowerCase()} on {calendarLabel(session.date, { month: 'short', day: 'numeric', year: 'numeric' })} from your calendar. This cannot be undone.</AppText> : null}
      {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      {action === 'menu' ? <SecondaryButton destructive icon={Trash2} style={styles.button} onPress={() => setAction('delete')}>Delete workout</SecondaryButton> :
      <PrimaryButton destructive loading={busy} disabled={busy} style={styles.button} accessibilityLabel="Delete workout" onPress={() => void remove()}>
        {busy ? 'Deleting…' : 'Delete workout'}
      </PrimaryButton>}
      <SecondaryButton disabled={busy} style={styles.button} onPress={() => { setError(null); setAction('details'); }}>Cancel</SecondaryButton>
    </View>}
  </ActionSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  fields: { gap: 20, paddingTop: 8, paddingBottom: 12 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  metric: { flexBasis: 126, flexGrow: 1, gap: 4 },
  label: { fontSize: 13, lineHeight: 19 },
  metricValue: { fontSize: 21, lineHeight: 28, letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  intensity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10,
    paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  detail: { fontSize: 14, lineHeight: 21 },
  notes: { gap: 4 },
  options: { width: 44, height: 44, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  actions: { gap: 10, paddingTop: 16, paddingBottom: 8 },
  confirmation: { fontSize: 15, lineHeight: 23, marginBottom: 10 },
  button: { minHeight: 52, borderRadius: 16, borderWidth: 0 },
});
