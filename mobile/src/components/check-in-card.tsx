import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, ChoiceChip, PrimaryButton, SecondaryButton } from '@/components/ui';
import { space, typography } from '@/design/tokens';
import { announce } from '@/lib/a11y';
import { CHECK_INS, checkInKey, checkInWindow, type CheckInKind } from '@/lib/check-in';
import { errorMessage } from '@/lib/errors';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';

type State = { step: 'ask' } | { step: 'confirm'; kind: CheckInKind } | { step: 'sent'; kind: CheckInKind } | { step: 'none' };

/**
 * "How's your body today?": two chips that tell Arcel to lighten or shorten the coming days,
 * confirmed first so a stray tap doesn't change the plan.
 */
export function CheckInCard({ userId, today, onRequested }: { userId: string; today: string; onRequested: () => void }) {
  const { colors } = useApp();
  const [state, setState] = useState<State>({ step: 'ask' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(kind: CheckInKind) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const api = backendFor(userId);
      const window = checkInWindow(kind, today, (await api.getPlanningSchedule())?.horizon_end);
      if (!window) { setState({ step: 'none' }); return; }
      await api.requestPlanningAdjustment({ deduplication_key: checkInKey(kind, today), reason: CHECK_INS[kind].reason,
        effective_from: window.from, effective_through: window.through });
      setState({ step: 'sent', kind });
      announce('Thanks. Arcel is adjusting your plan.');
      onRequested();
    } catch (failure) {
      setError(errorMessage(failure, 'Arcel couldn’t take that in right now. Your plan hasn’t changed. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (state.step === 'sent') return <Card style={styles.card}>
    <AppText weight="medium" style={styles.title}>{`Got it: ${CHECK_INS[state.kind].label.toLowerCase()}.`}</AppText>
    <AppText tone="secondary" style={styles.body}>Arcel is adjusting your plan. Changes show on Today and in Calendar when they’re ready.</AppText>
  </Card>;
  if (state.step === 'none') return <Card style={styles.card}>
    <AppText weight="medium" style={styles.title}>Nothing planned ahead to change yet.</AppText>
    <AppText tone="secondary" style={styles.body}>Once Arcel has planned your coming days, you can check in here.</AppText>
    <SecondaryButton onPress={() => setState({ step: 'ask' })}>OK</SecondaryButton>
  </Card>;
  if (state.step === 'confirm') return <Card style={styles.card}>
    <AppText weight="medium" style={styles.title}>{`${CHECK_INS[state.kind].label}?`}</AppText>
    <AppText tone="secondary" style={styles.body}>{CHECK_INS[state.kind].confirm}</AppText>
    {error ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
    <PrimaryButton disabled={busy} onPress={() => void send(state.kind)}>{busy ? 'Sending…' : 'Adjust my plan'}</PrimaryButton>
    <SecondaryButton disabled={busy} onPress={() => { setError(null); setState({ step: 'ask' }); }}>Cancel</SecondaryButton>
  </Card>;
  return <Card style={styles.card}>
    <AppText weight="medium" style={styles.title}>How’s your body today?</AppText>
    <AppText tone="secondary" style={styles.body}>Tell Arcel if today isn’t a normal day, and it will adjust what’s coming.</AppText>
    <View style={styles.chips}>
      {(Object.keys(CHECK_INS) as CheckInKind[]).map(kind =>
        <ChoiceChip key={kind} label={CHECK_INS[kind].label} onPress={() => setState({ step: 'confirm', kind })} />)}
    </View>
  </Card>;
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.lg },
  title: typography.body,
  body: typography.body,
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
