import { router } from 'expo-router';
import { Check, Circle, Eye, EyeOff, LockKeyhole } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, PrimaryButton, SecondaryButton } from '@/components/ui';
import { fonts, radius } from '@/design/tokens';
import { useAnnouncement } from '@/lib/a11y';
import { useApp } from '@/state/app-context';

/** Met and unmet differ by shape and spoken state, not tick colour alone. */
function Requirement({ met, label }: { met: boolean; label: string }) {
  const { colors } = useApp();
  return (
    <View accessible accessibilityLabel={`${label}, ${met ? 'met' : 'not met yet'}`} style={styles.requirementItem}>
      {met ? <Check color={colors.success} size={15} /> : <Circle color={colors.textTertiary} size={13} />}
      <AppText tone="secondary" style={styles.requirement}>{label}</AppText>
    </View>
  );
}

function PasswordRequirements({ password, confirmation }: { password: string; confirmation: string }) {
  return (
    <View style={styles.requirements}>
      <Requirement met={password.length >= 8} label="At least 8 characters" />
      <Requirement met={Boolean(confirmation) && password === confirmation} label="Passwords match" />
    </View>
  );
}

function ResetFeedback({ recovery, error }: { recovery: boolean; error: string | null }) {
  const { colors } = useApp();
  useAnnouncement(error);
  return (
    <>
      {!recovery ? <>
        <View style={[styles.feedback, { backgroundColor: colors.tintSoft }]}><AppText tone="tint" style={styles.feedbackText}>Open this screen from the recovery link in your email.</AppText></View>
        {/* Without a recovery session nothing here can work; the index route sends people where they belong. */}
        <SecondaryButton onPress={() => router.replace('/')}>Back to Arcel</SecondaryButton>
      </> : null}
      {error ? <View accessibilityRole="alert" style={[styles.feedback, styles.error, { backgroundColor: colors.card, borderLeftColor: colors.danger }]}><AppText style={[styles.feedbackText, { color: colors.danger }]}>{error}</AppText></View> : null}
    </>
  );
}

export default function ResetPasswordScreen() {
  const { colors, passwordRecovery, updatePassword } = useApp();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = password.length >= 8 && password === confirmation && passwordRecovery;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const result = await updatePassword(password);
    setBusy(false);
    if (!result.ok) setError(result.message);
    else router.replace({ pathname: '/auth', params: { reset: 'success' } });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <AppText weight="medium" style={styles.brand}>Arcel</AppText>
          <AppText style={styles.title}>Choose a new password</AppText>
          <AppText tone="secondary" style={styles.copy}>Use something unique that you don’t use for another account.</AppText>
          <View style={styles.card}>
            <PasswordField label="New password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((current) => !current)} />
            <PasswordField label="Confirm password" value={confirmation} onChange={setConfirmation} visible={showPassword} onToggle={() => setShowPassword((current) => !current)} />
            <PasswordRequirements password={password} confirmation={confirmation} />
            <ResetFeedback recovery={passwordRecovery} error={error} />
            <PrimaryButton disabled={!valid} loading={busy} onPress={() => void submit()}>Update password</PrimaryButton>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PasswordField({ label, value, onChange, visible, onToggle }: { label: string; value: string; onChange: (value: string) => void; visible: boolean; onToggle: () => void }) {
  const { colors } = useApp();
  return (
    <View>
      <AppText weight="medium" style={styles.label}>{label}</AppText>
      <View style={[styles.inputShell, { backgroundColor: colors.card, borderColor: colors.controlBorder }]}>
        <LockKeyhole color={colors.textTertiary} size={18} />
        <TextInput accessibilityLabel={label} autoCapitalize="none" autoComplete="new-password" secureTextEntry={!visible} value={value} onChangeText={onChange} placeholder="At least 8 characters" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'} onPress={onToggle} style={styles.eyeButton}>{visible ? <EyeOff color={colors.textSecondary} size={18} /> : <Eye color={colors.textSecondary} size={18} />}</Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 36 },
  brand: { fontSize: 15, lineHeight: 20, letterSpacing: 3, textTransform: 'uppercase' },
  title: { marginTop: 44, fontSize: 38, lineHeight: 43, letterSpacing: -1.5 }, copy: { marginTop: 12, marginBottom: 30, fontSize: 15, lineHeight: 24 },
  card: { gap: 22 }, label: { fontSize: 12, marginBottom: 9, marginLeft: 2 },
  inputShell: { minHeight: 56, borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, paddingLeft: 13, flexDirection: 'row', alignItems: 'center', gap: 9 },
  input: { flex: 1, height: 55, fontFamily: fonts.regular, fontSize: 15 }, eyeButton: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  requirements: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }, requirement: { fontSize: 11, lineHeight: 16, marginRight: 8 },
  requirementItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  feedback: { borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10 }, feedbackText: { fontSize: 12, lineHeight: 17 },
  error: { borderLeftWidth: 3 },
});
