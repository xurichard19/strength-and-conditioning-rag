import { router } from 'expo-router';
import { CheckCircle2, ChevronRight, Plus, Sparkles } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { calendarLabel } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { useApp } from '@/state/app-context';
import { ActionSheet } from './action-sheet';
import { AppText } from './ui';

export function CalendarDayActions({ date, onClose }: { date: string; onClose: () => void }) {
  const { colors } = useApp();
  return <ActionSheet glass title={calendarLabel(date, { weekday: 'long', month: 'short', day: 'numeric' })} onClose={onClose}>
    <View style={styles.group}>
      <Pressable accessibilityRole="button" accessibilityLabel="Chat about this day" onPress={() => {
        onClose();
        // Suggest a question about the day in the composer; the current chat and any draft are kept.
        const day = calendarLabel(date, { weekday: 'long', month: 'long', day: 'numeric' });
        router.push({ pathname: '/chat', params: { draft: `What should I focus on in my training on ${day}?` } });
      }} style={[styles.row, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator }]}>
        <Sparkles color={colors.tintText} size={20} strokeWidth={1.6} />
        <AppText weight="medium" style={styles.copy}>Chat about this day</AppText>
        <ChevronRight color={colors.textTertiary} size={18} />
      </Pressable>
      {date >= todayIso() ? <Pressable accessibilityRole="button" accessibilityLabel="Add sports session" onPress={() => {
        onClose();
        router.push({ pathname: '/sports-workout', params: { date } });
      }} style={[styles.row, date === todayIso() && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator }]}>
        <Plus color={colors.tintText} size={20} strokeWidth={1.6} />
        <AppText weight="medium" style={styles.copy}>Add sports session</AppText>
        <ChevronRight color={colors.textTertiary} size={18} />
      </Pressable> : null}
      {date <= todayIso() ? <Pressable accessibilityRole="button" accessibilityLabel="Log a session you did" onPress={() => {
        onClose();
        router.push({ pathname: '/sports-workout', params: { date, log: '1' } });
      }} style={styles.row}>
        <CheckCircle2 color={colors.tintText} size={20} strokeWidth={1.6} />
        <AppText weight="medium" style={styles.copy}>Log a session you did</AppText>
        <ChevronRight color={colors.textTertiary} size={18} />
      </Pressable> : null}
    </View>
  </ActionSheet>;
}

const styles = StyleSheet.create({
  group: { marginBottom: 12 },
  row: { minHeight: 76, paddingHorizontal: 2, flexDirection: 'row', alignItems: 'center', gap: 14 },
  copy: { flex: 1, fontSize: 15 },
});
