import { router } from 'expo-router';
import { Check, CircleUserRound, Moon, SlidersHorizontal, Smartphone, Sun } from 'lucide-react-native';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { PolicyLinks } from '@/components/policy-links';
import { AppText, Card, DisclosureRow, Screen, SecondaryButton, SectionTitle, SegmentIndicator } from '@/components/ui';
import { radius } from '@/design/tokens';
import { onboardingDraft, TRAINING_DAYS } from '@/lib/onboarding';
import { useApp } from '@/state/app-context';

const themes = [
  { label: 'System', value: 'system', Icon: Smartphone },
  { label: 'Light', value: 'light', Icon: Sun },
  { label: 'Dark', value: 'dark', Icon: Moon },
] as const;

function ThemeSelector() {
  const { colors, profile, setThemeMode } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const stacked = (Math.min(width, 640) - 48) / fontScale < 210;
  return <View accessibilityRole="radiogroup" accessibilityLabel="Appearance"
    style={[styles.themeRow, { backgroundColor: colors.fill }, stacked && styles.stacked]}>
    {!stacked ? <SegmentIndicator count={themes.length} index={themes.findIndex(theme => theme.value === profile.theme)} /> : null}
    {themes.map(({ label, value, Icon }) => {
      const selected = profile.theme === value;
      return <Pressable key={value} accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected}
        onPress={() => setThemeMode(value)}
        style={({ pressed }) => [styles.theme, stacked && styles.stackedOption, stacked && selected && { backgroundColor: colors.tintSoft }, pressed && styles.pressed]}>
        {selected ? <Check size={16} color={colors.tintText} strokeWidth={2} /> : <Icon size={16} color={colors.textSecondary} strokeWidth={1.75} />}
        <AppText weight="medium" tone={selected ? 'tint' : 'secondary'} style={styles.themeLabel}>{label}</AppText>
      </Pressable>;
    })}
  </View>;
}

export default function YouScreen() {
  const { colors, profile, onboardingAnswers, authSession, refreshLiveData } = useApp();
  const { sport, sportGoal, trainingDays, notes } = onboardingDraft(profile, onboardingAnswers);
  return (
    <Screen title={profile.displayName.trim() || 'You'} subtitle={[sport, profile.equipment].filter(Boolean).join(' · ')}
      onRefresh={refreshLiveData} preview={false}>
      <Card>
        <AppText accessibilityRole="header" weight="medium" style={styles.planTitle}>{profile.goal}</AppText>
        {sportGoal.trim() ? <AppText tone="secondary" style={styles.goal}>{sportGoal.trim()}</AppText> : null}
        <View style={styles.planFacts}>
          <View style={styles.fact}>
            <AppText weight="medium" style={styles.factNumber}>{profile.daysPerWeek}</AppText>
            <AppText tone="secondary" style={styles.factLabel}>{profile.daysPerWeek === 1 ? 'day' : 'days'} per week</AppText>
          </View>
          <View style={[styles.fact, styles.factDivider, { borderLeftColor: colors.separator }]}>
            <AppText weight="medium" style={styles.factNumber}>{profile.sessionMinutes}</AppText>
            <AppText tone="secondary" style={styles.factLabel}>min per session</AppText>
          </View>
        </View>
        <View accessible accessibilityLabel={`Training days: ${trainingDays.join(', ')}`} style={styles.days}>
          {TRAINING_DAYS.map(day => {
            const active = trainingDays.includes(day);
            return <View key={day} style={styles.day}>
              <View style={[styles.dayBar, { backgroundColor: active ? colors.tint : colors.fillStrong }]} />
              <AppText maxFontSizeMultiplier={1.25} weight={active ? 'semibold' : 'regular'} tone={active ? 'tint' : 'secondary'} style={styles.dayText}>{day}</AppText>
            </View>;
          })}
        </View>
        <SecondaryButton icon={SlidersHorizontal} style={styles.preferences}
          accessibilityHint="Review and update your onboarding answers." onPress={() => router.push('/onboarding?edit=1')}>
          Training preferences
        </SecondaryButton>
      </Card>

      <SectionTitle>Settings</SectionTitle>
      <ThemeSelector />
      <Card style={styles.settingsCard}>
        <DisclosureRow title="Account & sync" value={authSession ? 'Signed in' : 'Sign in'} icon={CircleUserRound}
          onPress={() => router.push('/account')} last />
      </Card>

      {notes.length ? <>
        <SectionTitle>Training notes</SectionTitle>
        <Card style={styles.notesCard}>
          {notes.map((note, index) => <View key={index} style={[styles.note, index > 0 && { borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <AppText style={styles.noteText}>{note}</AppText>
          </View>)}
        </Card>
      </> : null}
      <PolicyLinks />
    </Screen>
  );
}

const styles = StyleSheet.create({
  planTitle: { fontSize: 22, lineHeight: 28, letterSpacing: -0.65 },
  preferences: { marginTop: 16 },
  goal: { fontSize: 14, lineHeight: 21, marginTop: 4 },
  planFacts: { marginTop: 20, flexDirection: 'row' },
  fact: { flex: 1, gap: 2 },
  factDivider: { borderLeftWidth: StyleSheet.hairlineWidth, paddingLeft: 18 },
  factNumber: { fontSize: 28, lineHeight: 34, letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  factLabel: { fontSize: 13, lineHeight: 18 },
  days: { flexDirection: 'row', gap: 5, marginTop: 20 },
  day: { flex: 1, gap: 7 },
  dayBar: { height: 5, borderRadius: 3 },
  dayText: { fontSize: 11, lineHeight: 16, textAlign: 'center' },
  themeRow: { flexDirection: 'row', padding: 4, borderRadius: radius.button },
  stacked: { flexDirection: 'column' },
  stackedOption: { flex: 0, paddingHorizontal: 14, paddingVertical: 8, justifyContent: 'flex-start', gap: 10 },
  theme: { minHeight: 44, alignItems: 'center', justifyContent: 'center', flex: 1, flexDirection: 'row', gap: 6, borderRadius: radius.button - 4 },
  themeLabel: { fontSize: 13, lineHeight: 19, flexShrink: 1 },
  notesCard: { paddingVertical: 4 },
  note: { paddingVertical: 12 },
  noteText: { fontSize: 14, lineHeight: 22 },
  settingsCard: { paddingVertical: 0 },
  pressed: { opacity: 0.7 },
});
