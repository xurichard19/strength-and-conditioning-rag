import { router } from 'expo-router';
import { ArrowLeft, Cloud, CloudOff, LogOut, RefreshCw, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Card, PrimaryButton, SecondaryButton } from '@/components/ui';
import { useAnnouncement } from '@/lib/a11y';
import { liveApiConfigured } from '@/services/api';
import { useApp } from '@/state/app-context';

function ConnectionStatus() {
  const { colors, authSession } = useApp();
  const connected = Boolean(authSession);
  return (
    <Card style={styles.statusCard}>
      <View style={[styles.cloud, { borderColor: colors.separator }]}>{connected ? <Cloud color={colors.tint} size={23} strokeWidth={1.5} /> : <CloudOff color={colors.textSecondary} size={23} strokeWidth={1.5} />}</View>
      <View style={styles.copy}><AppText weight="semibold">{connected ? 'Signed in' : 'Not signed in'}</AppText><AppText tone="secondary" style={styles.statusCopy}>{connected ? authSession?.user.email : 'Sign in to access your account.'}</AppText></View>
    </Card>
  );
}

function BackendNotice() {
  if (liveApiConfigured) return null;
  return <Card style={styles.info}><AppText weight="semibold">Backend connection is not configured</AppText><AppText tone="secondary" style={styles.infoCopy}>Add the three public environment values described in the mobile README. These values are required for authentication and chat.</AppText></Card>;
}

/** Syncing happens on its own, so this is a quiet fallback that says when it's done. */
function SyncNow() {
  const { colors, notice, refreshLiveData } = useApp();
  const [state, setState] = useState<'idle' | 'syncing' | 'done'>('idle');
  const result = state === 'done' ? notice || 'Up to date.' : null;
  useAnnouncement(result);
  const sync = async () => {
    if (state === 'syncing') return;
    setState('syncing');
    try { await refreshLiveData(); } finally { setState('done'); }
  };
  return <View style={styles.sync}>
    <SecondaryButton icon={RefreshCw} loading={state === 'syncing'} onPress={() => void sync()}>Sync now</SecondaryButton>
    <AppText tone="secondary" style={[styles.syncCopy, state === 'done' && notice ? { color: colors.danger } : null]}>
      {result ?? 'Arcel syncs on its own when you open it.'}
    </AppText>
  </View>;
}

function SignedInActions() {
  const { signOut } = useApp();
  return (
    <View style={styles.form}>
      <SyncNow />
      <SecondaryButton icon={LogOut} onPress={() => void signOut()}>Sign out</SecondaryButton>
      <DeleteAccount />
    </View>
  );
}

/** Two steps on purpose: the first tap only explains what is lost. */
function DeleteAccount() {
  const { colors, deleteAccount } = useApp();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useAnnouncement(error);
  const remove = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    const result = await deleteAccount();
    // On success the session ends and this screen is replaced by sign-in.
    if (!result.ok) { setBusy(false); setError(result.message); }
  };
  if (!confirming) {
    return <SecondaryButton destructive icon={Trash2} style={styles.deleteEntry} onPress={() => setConfirming(true)}>Delete account</SecondaryButton>;
  }
  return (
    <Card style={styles.deleteCard}>
      <AppText accessibilityRole="header" weight="semibold" style={styles.deleteTitle}>Delete your account?</AppText>
      <AppText tone="secondary" style={styles.infoCopy}>This permanently deletes your account, training plan, workouts, chat history, and onboarding answers. This cannot be undone.</AppText>
      {error ? <AppText accessibilityRole="alert" style={[styles.message, { color: colors.danger }]}>{error}</AppText> : null}
      <PrimaryButton destructive loading={busy} onPress={() => void remove()}>Delete my account</PrimaryButton>
      <SecondaryButton disabled={busy} onPress={() => { setError(null); setConfirming(false); }}>Keep my account</SecondaryButton>
    </Card>
  );
}

export default function AccountScreen() {
  const { colors, authSession } = useApp();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { borderBottomColor: colors.separator }]}><Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.back}><ArrowLeft color={colors.text} size={21} strokeWidth={1.5} /></Pressable><AppText weight="medium" style={styles.headerLabel}>Your account</AppText><View style={styles.back} /></View>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.intro}><AppText style={styles.title}>Account & sync</AppText><AppText tone="secondary" style={styles.subtitle}>Manage your connection to Arcel.</AppText></View>
          <ConnectionStatus />
          <BackendNotice />
          {authSession ? <SignedInActions /> : null}
          <AppText tone="secondary" style={styles.footnote}>Your answers, plan, and chat history are saved to your account. Workout logging is coming soon.</AppText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { minHeight: 60, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerLabel: { flex: 1, textAlign: 'center', fontSize: 11, letterSpacing: 1.8, textTransform: 'uppercase' },
  intro: { marginTop: 12, marginBottom: 18 },
  title: { fontSize: 36, lineHeight: 42, letterSpacing: -1.2 },
  subtitle: { marginTop: 12, fontSize: 14, lineHeight: 22 },
  content: { padding: 24, gap: 16 },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cloud: { width: 48, height: 48, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1 },
  statusCopy: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  info: { marginTop: 4 },
  infoCopy: { fontSize: 13, lineHeight: 21, marginTop: 10 },
  form: { gap: 12, marginTop: 16 },
  sync: { gap: 6 },
  syncCopy: { fontSize: 12, lineHeight: 17, textAlign: 'center' },
  message: { fontSize: 12, lineHeight: 18 },
  deleteEntry: { marginTop: 24 },
  deleteCard: { gap: 14, marginTop: 24 },
  deleteTitle: { fontSize: 18, lineHeight: 24 },
  footnote: { fontSize: 11, lineHeight: 18, textAlign: 'center', paddingHorizontal: 6, marginTop: 16 },
});
