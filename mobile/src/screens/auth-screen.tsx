import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuthCard, type AuthFeedback, type AuthMode } from '@/components/auth-card';
import { PolicyLinks } from '@/components/policy-links';
import { AppText, ArcelBrand } from '@/components/ui';
import { liveApiConfigured } from '@/services/api';
import { useApp } from '@/state/app-context';
import { useSubscription } from '@/state/subscription-context';

const screenCopy: Record<AuthMode, { title: string; copy: string }> = {
  'sign-in': { title: 'Welcome back', copy: 'Sign in to pick up your training plan.' },
  'sign-up': { title: 'Create your account', copy: 'Get a training plan built around your sport and schedule.' },
  reset: { title: 'Reset your password', copy: 'Enter your email and we’ll send recovery instructions.' },
};

export default function AuthScreen() {
  const params = useLocalSearchParams<{ reset?: string }>();
  const {
    accountReady,
    authSession,
    colors,
    profile,
    passwordRecovery,
    notice,
    requestPasswordReset,
    signIn,
    signInWithGoogle,
    signUp,
  } = useApp();
  const subscription = useSubscription();
  const [mode, setMode] = useState<AuthMode>('sign-up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback>(
    params.reset === 'success' ? { kind: 'success', text: 'Password updated. Sign in with your new password.' } : null,
  );

  useEffect(() => {
    if (!authSession || !accountReady || passwordRecovery) return;
    router.replace(profile.onboardingComplete ? subscription.next() : '/onboarding');
  }, [accountReady, authSession, passwordRecovery, profile.onboardingComplete, subscription]);

  const chooseMode = (next: AuthMode) => {
    setMode(next);
    setPassword('');
    setFeedback(null);
  };

  const submit = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || busy) return;
    setBusy(true);
    setFeedback(null);
    const actions = {
      reset: () => requestPasswordReset(normalizedEmail),
      'sign-in': () => signIn(normalizedEmail, password),
      'sign-up': () => signUp(normalizedEmail, password),
    } satisfies Record<AuthMode, () => ReturnType<typeof signIn>>;
    const result = await actions[mode]();
    setBusy(false);
    if (!result.ok) setFeedback({ kind: 'error', text: result.message });
    else if (result.message) setFeedback({ kind: 'success', text: result.message });
  };

  const submitGoogle = async () => {
    if (busy || !liveApiConfigured) return;
    setBusy(true);
    setFeedback(null);
    const result = await signInWithGoogle();
    setBusy(false);
    if (!result.ok) setFeedback({ kind: 'error', text: result.message });
  };

  const canSubmit = Boolean(email.trim()) && (mode === 'reset' || password.length >= 6) && liveApiConfigured;
  const content = screenCopy[mode];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <ArcelBrand />
          <View style={styles.intro}>
            <AppText accessibilityRole="header" weight="medium" style={styles.title}>{content.title}</AppText>
            <AppText tone="secondary" style={styles.copy}>{content.copy}</AppText>
          </View>

          {notice ? <AppText>{notice}</AppText> : null}
          <AuthCard mode={mode} email={email} password={password} showPassword={showPassword} busy={busy} accountLoading={Boolean(authSession) && !accountReady} canSubmit={canSubmit} feedback={feedback} onModeChange={chooseMode} onEmailChange={setEmail} onPasswordChange={setPassword} onTogglePassword={() => setShowPassword((current) => !current)} onSubmit={() => void submit()} onGoogle={() => void submitGoogle()} />

          <AppText tone="secondary" style={styles.legal}>By continuing, you agree to Arcel’s Terms of Service. See our privacy policies for how we handle your information.</AppText>
          <PolicyLinks />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 460, alignSelf: 'center', padding: 24, justifyContent: 'center' },
  intro: { marginTop: 26, marginBottom: 16, gap: 6 },
  title: { fontSize: 30, lineHeight: 36, letterSpacing: -1 },
  copy: { fontSize: 15, lineHeight: 22 },
  legal: { marginTop: 20, textAlign: 'center', fontSize: 12, lineHeight: 18 },
});
