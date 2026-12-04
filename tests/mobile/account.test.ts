import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule, type TestValue } from './helpers.ts';

const { createBackend } = load<typeof import('../../mobile/src/services/backend')>('services/backend.ts');

test('account deletion sends one DELETE /account and never retries the write', async () => {
  const calls: { path: string; config?: RequestInit }[] = [];
  const api = createBackend(async (path, config) => { calls.push({ path, config }); return new Response(null, { status: 204 }); });
  await api.deleteAccount();
  assert.deepEqual(plain(calls), [{ path: '/account', config: { method: 'DELETE' } }]);
  let attempts = 0;
  const failed = createBackend(async () => { attempts++; return new Response('{"detail":"supabase auth is unavailable"}', { status: 503 }); });
  await assert.rejects(failed.deleteAccount(),
    { message: 'Arcel is having trouble right now. Please try again in a moment.', detail: 'supabase auth is unavailable' });
  assert.equal(attempts, 1);
});

function accountScreen(deleteAccount: () => Promise<{ ok: boolean; message?: string }>, app: TestModule = {}) {
  const slots: TestValue[] = []; let cursor = 0;
  const announced: (string | null | undefined)[] = [];
  const Screen = load('screens/account-screen.tsx', {
    react: { useState: initial => {
      const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: TestValue) => { slots[index] = value; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { back() {} } },
    'lucide-react-native': {},
    'react-native': { KeyboardAvoidingView: 'keyboard', Platform: { OS: 'ios' }, Pressable: 'button', ScrollView: 'scroll',
      TextInput: 'input', View: 'view', StyleSheet: { create: (styles: TestModule) => styles } },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    '@/components/ui': { AppText: 'text', Card: 'card', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
    '@/lib/a11y': { useAnnouncement: (message: string | null) => { announced.push(message); } },
    '@/services/api': { liveApiConfigured: true },
    '@/state/app-context': { useApp: () => ({ colors: { danger: '#B4443C' }, authSession: { user: { id: 'user-a', email: 'a@test.invalid' } },
      refreshLiveData: async () => {}, signOut: async () => {}, deleteAccount, ...app }) },
  }).default;
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const tree = () => { cursor = 0; return expand(Screen()); };
  const find = (label: string) => nodes(tree()).find(node => node.props.children === label);
  return {
    announced, find, text: () => JSON.stringify(tree()),
    press: async (label: string) => {
      const node = find(label); assert.ok(node, `missing control: ${label}`);
      node.props.onPress(); await new Promise(setImmediate);
    },
  };
}

test('deleting an account takes two deliberate steps and says exactly what is lost', async () => {
  let deletes = 0;
  const screen = accountScreen(async () => { deletes++; return { ok: true }; });
  assert.doesNotMatch(screen.text(), /Delete your account\?/);
  await screen.press('Delete account');
  assert.equal(deletes, 0, 'the first tap only asks');
  assert.match(screen.text(), /permanently deletes your account, training plan, workouts, chat history, and onboarding answers\. This cannot be undone/);
  await screen.press('Keep my account');
  assert.doesNotMatch(screen.text(), /Delete your account\?/);
  await screen.press('Delete account');
  await screen.press('Delete my account');
  assert.equal(deletes, 1);
});

test('account settings use plain language, with no developer sign-in form', () => {
  const text = accountScreen(async () => ({ ok: true })).text();
  assert.match(text, /Your answers, plan, and chat history are saved to your account\. Workout logging is coming soon\./);
  assert.doesNotMatch(text, /backend is ready|live API|not connected yet/);
});

test('a failed deletion stays on the confirmation with an announced, retryable error', async () => {
  const screen = accountScreen(async () => ({ ok: false, message: 'supabase auth is unavailable' }));
  await screen.press('Delete account');
  await screen.press('Delete my account');
  assert.match(screen.text(), /supabase auth is unavailable/);
  assert.ok(screen.announced.includes('supabase auth is unavailable'));
  assert.equal(screen.find('Delete my account')?.props.loading, false, 'the button is usable again');
});

test('Sync now is a quiet secondary action that says when it is done', async () => {
  let syncs = 0;
  const screen = accountScreen(async () => ({ ok: true }), { refreshLiveData: async () => { syncs++; } });
  assert.equal(screen.find('Refresh account'), undefined);
  assert.equal(screen.find('Sync now')?.type, 'secondary');
  assert.match(screen.text(), /syncs on its own/);
  await screen.press('Sync now');
  assert.equal(syncs, 1); assert.match(screen.text(), /Up to date\./); assert.ok(screen.announced.includes('Up to date.'));
  const failed = accountScreen(async () => ({ ok: true }), { notice: 'Could not load your account.' });
  await failed.press('Sync now');
  assert.match(failed.text(), /Could not load your account/); assert.doesNotMatch(failed.text(), /Up to date/);
});
