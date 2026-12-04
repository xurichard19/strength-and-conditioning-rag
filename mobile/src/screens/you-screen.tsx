import { router } from 'expo-router';
import { CircleHelp, CircleUserRound, Palette, RotateCcw, ShieldCheck } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { PolicyLinks } from '@/components/policy-links';
import { AppText, Card, ChoiceChip, DisclosureRow, Screen, SectionTitle } from '@/components/ui';
import { eyebrow, space, typography, type ThemeMode } from '@/design/tokens';
import { onboardingNotes } from '@/lib/onboarding';
import { useApp } from '@/state/app-context';

export default function YouScreen() {
  const { colors, profile, onboardingAnswers, setThemeMode, refreshLiveData } = useApp();
  const notes = onboardingNotes(onboardingAnswers);
  const themes: { label: string; value: ThemeMode }[] = [{ label: 'System', value: 'system' }, { label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }];
  return (
    <Screen title={profile.displayName.trim() || 'You'} subtitle="Your training, on your terms." onRefresh={refreshLiveData} preview={false}>
      {/* "Your plan" lives under Calendar › Plan & history; this card shows the answers that shape it. */}
      <SectionTitle>Your preferences</SectionTitle>
      <Card>
        <AppText weight="medium" style={styles.planTitle}>{profile.goal}</AppText>
        <View style={styles.planFacts}>
          <View style={styles.fact}><AppText style={styles.factNumber}>{profile.daysPerWeek}</AppText><AppText tone="secondary" style={styles.factLabel}>days / week</AppText></View>
          <View style={[styles.fact, styles.factDivider, { borderLeftColor: colors.separator }]}><AppText style={styles.factNumber}>{profile.sessionMinutes}</AppText><AppText tone="secondary" style={styles.factLabel}>minutes</AppText></View>
          <View style={[styles.fact, styles.factDivider, { borderLeftColor: colors.separator }]}><AppText weight="medium" style={styles.factEquipment}>{profile.equipment}</AppText><AppText tone="secondary" style={styles.factLabel}>equipment</AppText></View>
        </View>
        <View style={[styles.days, { borderTopColor: colors.separator }]}>{profile.trainingDays.map((day) => <View key={day} style={styles.day}><View style={[styles.dayDot, { backgroundColor: colors.textTertiary }]} /><AppText tone="secondary" style={styles.dayText}>{day}</AppText></View>)}</View>
      </Card>

      <SectionTitle>Appearance</SectionTitle>
      <Card>
        <View style={styles.appearanceHeader}><Palette color={colors.textSecondary} size={18} strokeWidth={1.5} /><AppText weight="medium">Theme</AppText></View>
        <View style={styles.themeRow}>{themes.map((theme) => <ChoiceChip key={theme.value} label={theme.label} selected={profile.theme === theme.value} onPress={() => setThemeMode(theme.value)} style={styles.themeChip} />)}</View>
      </Card>

      <SectionTitle>What Arcel remembers</SectionTitle>
      <Card style={styles.notesCard}>
        {notes.length ? notes.map((note, index) => (
          <View key={`${index}-${note}`} style={[styles.note, index < notes.length - 1 && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }]}>
            <ShieldCheck color={colors.textTertiary} size={18} strokeWidth={1.5} />
            <View style={styles.copy}><AppText style={styles.noteText}>{note}</AppText></View>
          </View>
        )) : <AppText tone="secondary" style={[styles.note, styles.noteText]}>Nothing yet. Notes you add during setup show up here.</AppText>}
      </Card>

      <SectionTitle>Settings</SectionTitle>
      <Card style={styles.settingsCard}>
        <DisclosureRow title="Account & sync" icon={CircleUserRound} onPress={() => router.push('/account')} />
        <DisclosureRow title="Update my training answers" icon={RotateCcw} onPress={() => { router.push('/onboarding?edit=1'); }} />
        <DisclosureRow title="How Arcel works" icon={CircleHelp} onPress={() => router.push('/help')} last />
      </Card>
      <PolicyLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({
  planTitle: typography.heading,
  planFacts: { marginTop: space.xl, flexDirection: 'row' },
  fact: { flex: 1, minHeight: 56, justifyContent: 'space-between', gap: space.xs },
  factDivider: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: space.lg },
  factNumber: { ...typography.heading, fontVariant: ['tabular-nums'] },
  factEquipment: { ...typography.body, paddingTop: space.xs },
  factLabel: typography.caption,
  days: { flexDirection: 'row', gap: space.md, marginTop: space.xl, paddingTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth, flexWrap: 'wrap' },
  day: { flexDirection: 'row', gap: space.xs, alignItems: 'center', minHeight: 20 },
  dayDot: { width: 4, height: 4, borderRadius: 2 },
  dayText: { ...eyebrow, letterSpacing: 0.4, textTransform: 'none' },
  appearanceHeader: { flexDirection: 'row', gap: space.sm, alignItems: 'center', marginBottom: space.lg },
  themeRow: { flexDirection: 'row', gap: space.sm },
  themeChip: { flex: 1 },
  notesCard: { paddingVertical: space.xs },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.lg },
  copy: { flex: 1 },
  noteText: typography.body,
  settingsCard: { paddingVertical: 0 },
});
