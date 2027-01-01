import { router } from 'expo-router';
import { ArrowLeft, Cloud, CloudOff, LogOut, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import { fonts, radius } from '@/design/tokens';
import { liveApiConfigured } from '@/services/api';
import { useApp } from '@/state/app-context';
import { useSubscription } from '@/state/subscription-context';
import { subscriptionRecoveryMessage } from '@/state/subscription-store';
import { PolicyLinks } from '@/components/policy-links';

function RefreshButton({ label, refresh, disabled }: { label: string; refresh: () => Promise<void>; disabled?: boolean }) {
  const { colors } = useApp();
  const [pending, setPending] = useState(false);
  const run = async () => {
    setPending(true);
    try { await refresh(); }
    finally { setPending(false); }
  };
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ busy: pending, disabled: disabled || pending }} disabled={disabled || pending}
    onPress={() => void run()} style={({ pressed }) => [styles.iconButton, (disabled || pressed) && styles.dimmed]}>
    {pending ? <ActivityIndicator color={colors.tint} /> : <RefreshCw color={colors.tintText} size={18} strokeWidth={1.8} />}
  </Pressable>;
}

function ConnectionStatus() {
  const { colors, authSession, refreshLiveData, accountError } = useApp();
  const Icon = authSession ? Cloud : CloudOff;
  return (
    <Card>
      <View style={styles.row}>
        <Icon color={authSession ? colors.tintText : colors.textSecondary} size={22} strokeWidth={1.7} />
        <View style={styles.copy}>
          <AppText weight="medium">{authSession ? 'Signed in' : 'Not signed in'}</AppText>
          <AppText tone="secondary" style={styles.statusCopy}>{authSession ? authSession.user.email : 'Sign in to access your account.'}</AppText>
        </View>
        {authSession ? <RefreshButton label="Refresh account" refresh={refreshLiveData} /> : null}
      </View>
      {accountError ? <AppText accessibilityRole="alert" style={[styles.infoCopy, { color: colors.danger }]}>{accountError}</AppText> : null}
    </Card>
  );
}

function BackendNotice() {
  if (liveApiConfigured) return null;
  return <Card><AppText weight="medium">Account services unavailable</AppText><AppText tone="secondary" style={styles.infoCopy}>This build needs the three public environment values listed in the mobile README to enable sign-in and chat.</AppText></Card>;
}

function SubscriptionActions() {
  const subscription = useSubscription();
  if (!subscription.enabled) return null;
  const busy = Boolean(subscription.busy) || subscription.loading;
  const status = subscription.status;
  const recovery = subscriptionRecoveryMessage(status);
  const expiry = status?.expires_at ? new Date(status.expires_at).toLocaleDateString() : null;
  const expiryLabel = subscription.hasAccess ? status?.will_renew ? 'Renews' : 'Access until'
    : status?.phase === 'trial' ? 'Trial ends' : status?.phase === 'grace' ? 'Paid period ended' : null;
  return <Card>
    <View style={[styles.row, styles.subscriptionHeader]}>
      <AppText weight="medium" accessibilityRole="header" style={[styles.copy, styles.sectionTitle]}>Subscription</AppText>
      <RefreshButton label="Refresh subscription" disabled={busy} refresh={subscription.refresh} />
    </View>
    <AppText tone="secondary" style={styles.infoCopy}>{subscription.loading ? 'Checking subscription…'
      : subscription.hasAccess ? status?.enabled === false ? 'Subscription access is not required in this environment.'
        : 'Arcel Pro is active.' : recovery ?? 'No verified active subscription.'}</AppText>
    {expiry && expiryLabel ? <AppText tone="secondary" style={styles.infoCopy}>{expiryLabel} {expiry}</AppText> : null}
    {subscription.error || subscription.message && subscription.message !== recovery ? <AppText accessibilityRole="alert" style={styles.infoCopy}>{subscription.error ?? subscription.message}</AppText> : null}
    <View style={styles.form}>
      <PrimaryButton disabled={busy} loading={subscription.busy === 'manage'} onPress={() => void subscription.manage()}>Manage subscription</PrimaryButton>
      {!subscription.hasAccess && !recovery ? <SecondaryButton disabled={busy} onPress={() => router.replace('/paywall')}>View plans</SecondaryButton> : null}
      <SecondaryButton disabled={busy} loading={subscription.busy === 'restore'} onPress={() => void subscription.restore()}>Restore purchases</SecondaryButton>
    </View>
  </Card>;
}

function AccountForm() {
  const { colors, signIn, signUp, refreshLiveData } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'in' | 'up' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const authenticate = async (mode: 'in' | 'up') => {
    setBusy(mode); setMessage(null);
    const result = mode === 'in' ? await signIn(email.trim(), password) : await signUp(email.trim(), password);
    setBusy(null); setMessage(result.ok ? result.message ?? 'Connected.' : result.message);
    if (result.ok) await refreshLiveData();
  };
  const disabled = !liveApiConfigured || !email || password.length < 6;
  return (
    <View style={styles.form}>
      <AppText weight="medium" accessibilityRole="header" style={styles.sectionTitle}>Sign in to Arcel</AppText>
      <AppText weight="medium" style={styles.label}>Email</AppText>
      <TextInput accessibilityLabel="Email" autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.controlBorder }]} />
      <AppText weight="medium" style={styles.label}>Password</AppText>
      <TextInput accessibilityLabel="Password" autoCapitalize="none" autoComplete="password" secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.textTertiary} style={[styles.input, { color: colors.text, backgroundColor: colors.card, borderColor: colors.controlBorder }]} />
      {message ? <AppText tone="secondary" style={styles.message}>{message}</AppText> : null}
      <PrimaryButton disabled={disabled} loading={busy === 'in'} onPress={() => void authenticate('in')}>Sign in</PrimaryButton>
      <SecondaryButton disabled={disabled} loading={busy === 'up'} onPress={() => void authenticate('up')}>Create account</SecondaryButton>
    </View>
  );
}

export default function AccountScreen() {
  const { colors, authSession, signOut } = useApp();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    // Billing rechecks can remove protected routes from the stack. Reuse the entry guards.
    else router.replace('/');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack}
            style={({ pressed }) => [styles.iconButton, pressed && styles.dimmed]}>
            <ArrowLeft color={colors.text} size={22} strokeWidth={1.7} />
          </Pressable>
          <AppText accessibilityRole="header" weight="medium" style={styles.headerLabel}>Account & sync</AppText>
          <View style={styles.iconButton} />
        </View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <ConnectionStatus />
          <BackendNotice />
          {authSession ? <SubscriptionActions /> : null}
          {authSession ? <SecondaryButton icon={LogOut} onPress={() => void signOut()}>Sign out</SecondaryButton> : <AccountForm />}
          <PolicyLinks />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { minHeight: 60, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.5 },
  headerLabel: { flex: 1, textAlign: 'center', fontSize: 18, lineHeight: 24, letterSpacing: -0.4 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 12, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginRight: -10 },
  subscriptionHeader: { marginVertical: -8 },
  copy: { flex: 1, minWidth: 0 },
  statusCopy: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  infoCopy: { fontSize: 14, lineHeight: 21, marginTop: 6 },
  form: { gap: 10, marginTop: 16 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.4 },
  label: { fontSize: 12, lineHeight: 17, marginTop: 8, marginLeft: 2 },
  input: { height: 56, borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, fontFamily: fonts.regular, fontSize: 15 },
  message: { fontSize: 12, lineHeight: 18 },
});
