import { router } from 'expo-router';
import { Check, Eye, EyeOff, LockKeyhole } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, PrimaryButton } from '@/components/ui';
import { fonts, radius } from '@/design/tokens';
import { useApp } from '@/state/app-context';

function PasswordRequirements({ password, confirmation }: { password: string; confirmation: string }) {
  const { colors } = useApp();
  const longEnough = password.length >= 8;
  const matches = Boolean(confirmation) && password === confirmation;
  return (
    <View style={styles.requirements}>
      <Check color={longEnough ? colors.success : colors.textTertiary} size={15} />
      <AppText tone="secondary" style={styles.requirement}>At least 8 characters</AppText>
      <Check color={matches ? colors.success : colors.textTertiary} size={15} />
      <AppText tone="secondary" style={styles.requirement}>Passwords match</AppText>
    </View>
  );
}

function ResetFeedback({ recovery, error }: { recovery: boolean; error: string | null }) {
  const { colors } = useApp();
  return (
    <>
      {!recovery ? <View style={[styles.feedback, { backgroundColor: colors.tintSoft }]}><AppText tone="tint" style={styles.feedbackText}>Open this screen from the recovery link in your email.</AppText></View> : null}
      {error ? <View accessibilityRole="alert" style={[styles.feedback, { backgroundColor: `${colors.danger}12` }]}><AppText style={[styles.feedbackText, { color: colors.danger }]}>{error}</AppText></View> : null}
    </>
  );
}

export default function ResetPasswordScreen() {
  const { colors, passwordRecovery, updatePassword, signOut } = useApp();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = passwordRecovery && (saved || (password.length >= 8 && password === confirmation));

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    if (!saved) {
      const result = await updatePassword(password);
      if (!result.ok) { setError(result.message); setBusy(false); return; }
      setSaved(true);
      setPassword('');
      setConfirmation('');
    }
    const signedOut = await signOut();
    setBusy(false);
    if (signedOut) router.replace({ pathname: '/auth', params: { reset: 'success' } });
    else setError('Your password was updated, but you are still signed in. Please retry sign-out.');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
          <AppText weight="medium" style={styles.brand}>Arcel</AppText>
          <AppText style={styles.title}>{saved ? 'Password updated' : 'Choose a new password'}</AppText>
          <AppText tone="secondary" style={styles.copy}>{saved ? 'Sign out to finish resetting your password.' : "Use something unique that you don't use for another account."}</AppText>
          <View style={styles.card}>
            {!saved ? <>
              <PasswordField label="New password" value={password} onChange={setPassword} visible={showPassword} onToggle={() => setShowPassword((current) => !current)} />
              <PasswordField label="Confirm password" value={confirmation} onChange={setConfirmation} visible={showPassword} onToggle={() => setShowPassword((current) => !current)} />
              <PasswordRequirements password={password} confirmation={confirmation} />
            </> : null}
            <ResetFeedback recovery={passwordRecovery} error={error} />
            <PrimaryButton disabled={!valid} loading={busy} onPress={submit}>{saved ? 'Sign out' : 'Update password'}</PrimaryButton>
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
  feedback: { borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10 }, feedbackText: { fontSize: 12, lineHeight: 17 },
});
