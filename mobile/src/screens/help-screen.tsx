import { router } from 'expo-router';
import { ArrowLeft, CalendarPlus, CheckCircle2, Layers3, MessageCircle, SlidersHorizontal, type LucideIcon } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card } from '@/components/ui';
import { useApp } from '@/state/app-context';

/** Keep every line true to what the app and backend actually do; update this page when they change. */
export const helpTopics: { Icon: LucideIcon; title: string; body: string }[] = [
  { Icon: SlidersHorizontal, title: 'Your answers shape the plan',
    body: 'Arcel plans around what you told it during setup: your sport, goals, training days, workout length and equipment. Change them anytime from You → Update my training answers, and Arcel adjusts the weeks ahead.' },
  { Icon: Layers3, title: 'Three weeks at a time',
    body: 'Arcel plans about three weeks ahead and adds the next week on its own each week. Every update is listed under Calendar › Plan & history with what changed, and you can undo the most recent one. If you skip a workout, you can ask Arcel to rebalance the rest of your week.' },
  { Icon: CalendarPlus, title: 'Add your sports sessions',
    body: 'Put practices, games and other sessions on your Calendar. When one falls in weeks Arcel has already planned, it adjusts the workouts around it.' },
  { Icon: CheckCircle2, title: 'Mark what you did',
    body: 'Open a workout or sports session and tap Mark as done. You can change it back if you tapped it by mistake.' },
  { Icon: MessageCircle, title: 'Ask Arcel',
    body: 'Chat answers training questions using your setup answers and published research, and lists its sources. Quick chat is faster; Deep research looks across more sources. Chat doesn’t change your plan.' },
];

export default function HelpScreen() {
  const { colors } = useApp();
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: colors.separator }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back}>
          <ArrowLeft color={colors.text} size={21} strokeWidth={1.5} />
        </Pressable>
        <AppText weight="medium" style={styles.headerLabel}>Help</AppText>
        <View style={styles.back} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText accessibilityRole="header" style={styles.title}>How Arcel works</AppText>
        {helpTopics.map(({ Icon, title, body }) => <Card key={title} style={styles.topic}>
          <View style={styles.topicHeader}>
            <Icon color={colors.tint} size={20} strokeWidth={1.6} />
            <AppText accessibilityRole="header" weight="medium" style={styles.topicTitle}>{title}</AppText>
          </View>
          <AppText tone="secondary" style={styles.body}>{body}</AppText>
        </Card>)}
        <AppText tone="secondary" style={styles.footnote}>Arcel is a training tool, not medical advice. If something hurts, check with a qualified professional before training through it.</AppText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { minHeight: 60, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerLabel: { flex: 1, textAlign: 'center', fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase' },
  content: { padding: 24, gap: 14 },
  title: { fontSize: 32, lineHeight: 38, letterSpacing: -1, marginBottom: 6 },
  topic: { gap: 10 },
  topicHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  topicTitle: { flex: 1, fontSize: 16, lineHeight: 22 },
  body: { fontSize: 14, lineHeight: 22 },
  footnote: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
});
