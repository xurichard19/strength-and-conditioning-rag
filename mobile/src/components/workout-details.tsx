import { ScrollView, StyleSheet, View } from 'react-native';

import { calendarLabel, type CalendarEntry } from '@/lib/calendar';
import { useApp } from '@/state/app-context';
import { ActionSheet, SheetDateStatus } from './action-sheet';
import { AppText } from './ui';

export function WorkoutDetails({ session, onClose }: { session: CalendarEntry; onClose: () => void }) {
  const { colors } = useApp();
  const exercises = session.exercises ?? [];
  const status = session.status.replaceAll('_', ' ');
  return <ActionSheet title={session.title} onClose={onClose}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <SheetDateStatus date={calendarLabel(session.date, { dateStyle: 'full' })} status={status.charAt(0).toUpperCase() + status.slice(1)}
        color={session.status === 'completed' ? colors.success : colors.strength} />
      {session.notes ? <View style={[styles.notes, { borderLeftColor: colors.strength }]}>
        <AppText weight="medium" style={styles.detail}>Session notes</AppText>
        <AppText selectable tone="secondary" style={styles.detail}>{session.notes}</AppText>
      </View> : null}
      {exercises.length ? <View>
        <AppText accessibilityRole="header" weight="semibold" style={styles.sectionTitle}>
          {exercises.length} {exercises.length === 1 ? 'exercise' : 'exercises'}
        </AppText>
        {exercises.map((exercise, index) => <View key={exercise.id}
          style={[styles.exercise, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator }]}>
          <AppText weight="medium" style={[styles.number, { color: colors.textTertiary }]}>{String(index + 1).padStart(2, '0')}</AppText>
          <View style={styles.exerciseBody}>
            <AppText selectable weight="medium" style={styles.exerciseTitle}>{exercise.name}</AppText>
            {exercise.prescriptions.length ? exercise.prescriptions.map((target, setIndex) =>
              <AppText selectable key={setIndex} tone="secondary" style={styles.detail}>{target}</AppText>)
              : <AppText tone="secondary" style={styles.detail}>No set targets provided.</AppText>}
            {exercise.notes ? <AppText selectable style={[styles.exerciseNote, { color: colors.textTertiary }]}>{exercise.notes}</AppText> : null}
          </View>
        </View>)}
      </View> : <AppText tone="secondary" style={styles.detail}>No exercises provided.</AppText>}
    </ScrollView>
  </ActionSheet>;
}

const styles = StyleSheet.create({
  scroll: { flexShrink: 1 },
  content: { gap: 20, paddingTop: 8, paddingBottom: 8 },
  notes: { borderLeftWidth: 2, paddingLeft: 12, gap: 4 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.4, marginBottom: 4 },
  exercise: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 14 },
  number: { minWidth: 20, fontSize: 12, lineHeight: 21, fontVariant: ['tabular-nums'] },
  exerciseBody: { flex: 1, gap: 5 },
  exerciseTitle: { fontSize: 15, lineHeight: 21, letterSpacing: -0.2 },
  detail: { fontSize: 14, lineHeight: 21, fontVariant: ['tabular-nums'] },
  exerciseNote: { fontSize: 13, lineHeight: 20, marginTop: 2 },
});
