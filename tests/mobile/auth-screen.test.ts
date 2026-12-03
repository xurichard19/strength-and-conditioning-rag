import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule, type TestValue } from './helpers.ts';

function authScreen({ returning = false, params = {}, app = {} }: { returning?: boolean; params?: TestModule; app?: TestModule } = {}) {
  const slots: TestValue[] = []; let cursor = 0;
  const Screen = load('screens/auth-screen.tsx', {
    react: {
      useState: initial => {
        const index = cursor++; if (!(index in slots)) slots[index] = initial;
        return [slots[index], (value: TestValue) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
      },
      useRef: initial => { const index = cursor++; return slots[index] ??= { current: initial }; },
      useEffect: (effect, deps: unknown[]) => {
        const index = cursor++; const previous = slots[index];
        if (!previous || deps.some((value, i) => value !== previous[i])) { slots[index] = deps; effect(); }
      },
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { replace() {} }, useLocalSearchParams: () => params },
    'lucide-react-native': {},
    'react-native': { KeyboardAvoidingView: 'keyboard', Platform: { OS: 'ios' }, ScrollView: 'scroll', View: 'view',
      StyleSheet: { create: (styles: TestModule) => styles, hairlineWidth: 1 } },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    '@/components/auth-card': { AuthCard: 'auth-card' },
    '@/components/policy-links': { PolicyLinks: 'policy-links' },
    '@/components/ui': { AppText: 'text' },
    '@/lib/returning-user': { hasSignedInBefore: async () => returning },
    '@/services/api': { liveApiConfigured: true },
    '@/state/app-context': { useApp: () => ({ colors: {}, accountReady: false, authSession: null, profile: {}, notice: null,
      requestPasswordReset: async () => ({ ok: true }), signIn: async () => ({ ok: true }), signUp: async () => ({ ok: true }),
      signInWithGoogle: async () => ({ ok: true }), ...app }) },
  }).default;
  const card = () => { cursor = 0; return nodes(Screen()).find(node => node.type === 'auth-card')!.props; };
  return { card, settle: () => new Promise(resolve => setImmediate(resolve)) };
}

test('a new device opens on Create account; one that has signed in before opens on Sign in', async () => {
  const fresh = authScreen(); fresh.card(); await fresh.settle();
  assert.equal(fresh.card().mode, 'sign-up');
  const returning = authScreen({ returning: true }); returning.card(); await returning.settle();
  assert.equal(returning.card().mode, 'sign-in');
});

test('the remembered default never overrides a mode the person already picked', async () => {
  const screen = authScreen({ returning: true });
  screen.card().onModeChange('sign-up');
  await screen.settle();
  assert.equal(screen.card().mode, 'sign-up');
});

test('after "check your email", the form moves to Sign in with the email kept', async () => {
  const message = 'Check your email to confirm the account, then sign in.';
  const screen = authScreen({ app: { signUp: async () => ({ ok: true, message }) } });
  screen.card().onEmailChange('sam@test.invalid'); screen.card().onPasswordChange('longenough');
  screen.card().onSubmit(); await screen.settle();
  const card = screen.card();
  assert.deepEqual([card.mode, card.email, card.password], ['sign-in', 'sam@test.invalid', '']);
  assert.deepEqual(plain(card.feedback), { kind: 'success', text: message });
});

test('after a password reset the screen opens on Sign in, matching its message', () => {
  const screen = authScreen({ params: { reset: 'success' } });
  assert.equal(screen.card().mode, 'sign-in');
  assert.match(screen.card().feedback.text, /Sign in with your new password/);
});

test('cancelling Google sign-in shows nothing; a real failure still shows an error', async () => {
  const cancelled = authScreen({ app: { signInWithGoogle: async () => ({ ok: false, message: '', cancelled: true }) } });
  cancelled.card().onGoogle(); await cancelled.settle();
  assert.equal(cancelled.card().feedback, null);
  const failed = authScreen({ app: { signInWithGoogle: async () => ({ ok: false, message: 'Something went wrong. Please try again.' }) } });
  failed.card().onGoogle(); await failed.settle();
  assert.deepEqual(plain(failed.card().feedback), { kind: 'error', text: 'Something went wrong. Please try again.' });
});

function authCard(mode: 'sign-in' | 'sign-up' | 'reset') {
  const refs: TestValue[] = []; let cursor = 0; let submits = 0;
  const { AuthCard } = load('components/auth-card.tsx', {
    react: { useRef: initial => { const index = cursor++; return refs[index] ??= { current: initial }; } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'lucide-react-native': {},
    'react-native': { Pressable: 'button', TextInput: 'input', View: 'view', StyleSheet: { create: (styles: TestModule) => styles, hairlineWidth: 1 } },
    '@/design/tokens': { fonts: {}, radius: {} },
    '@/lib/a11y': { useAnnouncement: () => {} },
    '@/services/api': { liveApiConfigured: true },
    '@/state/app-context': { useApp: () => ({ colors: {} }) },
    './ui': { AppText: 'text', PrimaryButton: 'primary' },
  });
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const props = { mode, email: 'a@test.invalid', password: '', showPassword: false, busy: false, accountLoading: false, canSubmit: true,
    feedback: null, onModeChange() {}, onEmailChange() {}, onPasswordChange() {}, onTogglePassword() {}, onGoogle() {},
    onSubmit: () => { submits++; } };
  const input = (label: string) => { cursor = 0; return nodes(expand(AuthCard(props))).find(node => node.type === 'input' && node.props.accessibilityLabel === label)?.props; };
  return { input, get submits() { return submits; } };
}

test('Return on the email field moves to the password field, or sends the reset link', () => {
  const card = authCard('sign-in');
  const email = card.input('Email')!;
  assert.deepEqual([email.returnKeyType, email.submitBehavior], ['next', 'submit'], 'keep the keyboard open while moving on');
  let focused = 0;
  card.input('Password')!.ref.current = { focus: () => { focused++; } };
  email.onSubmitEditing();
  assert.equal(focused, 1);
  assert.equal(card.submits, 0, 'Return on email never submits a half-filled form');
  const reset = authCard('reset');
  assert.equal(reset.input('Password'), undefined);
  assert.equal(reset.input('Email')!.returnKeyType, 'send');
  reset.input('Email')!.onSubmitEditing();
  assert.equal(reset.submits, 1);
});
