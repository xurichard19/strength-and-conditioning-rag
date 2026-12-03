import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, type TestModule, type TestValue } from './helpers.ts';

function resetScreen(passwordRecovery = true) {
  const slots: TestValue[] = []; let cursor = 0; const routes: TestValue[] = [];
  const Screen = load('screens/reset-password-screen.tsx', {
    react: { useState: initial => {
      const index = cursor++; if (!(index in slots)) slots[index] = initial;
      return [slots[index], (value: TestValue) => { slots[index] = typeof value === 'function' ? value(slots[index]) : value; }];
    } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'expo-router': { router: { replace: (target: TestValue) => routes.push(target) } },
    'lucide-react-native': { Check: 'check', Circle: 'circle' },
    'react-native': { KeyboardAvoidingView: 'keyboard', Platform: { OS: 'ios' }, Pressable: 'button', ScrollView: 'scroll',
      TextInput: 'input', View: 'view', StyleSheet: { create: (styles: TestModule) => styles } },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    '@/components/ui': { AppText: 'text', PrimaryButton: 'primary', SecondaryButton: 'secondary' },
    '@/design/tokens': { fonts: {}, radius: {} },
    '@/lib/a11y': { useAnnouncement: () => {} },
    '@/state/app-context': { useApp: () => ({ colors: {}, passwordRecovery, updatePassword: async () => ({ ok: true }) }) },
  }).default;
  const expand = (node: TestValue): TestValue => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  const tree = () => { cursor = 0; return nodes(expand(Screen())); };
  return {
    routes, tree,
    type: (label: string, value: string) => tree().find(node => node.type === 'input' && node.props.accessibilityLabel === label)!.props.onChangeText(value),
    requirement: (label: string) => tree().find(node => node.props.accessibilityLabel?.startsWith(`${label},`))!,
  };
}

test('password requirements say whether they are met, by shape and to screen readers', () => {
  const screen = resetScreen();
  const state = (label: string) => {
    const item = screen.requirement(label);
    return [item.props.accessibilityLabel, nodes(item).some(node => node.type === 'check') ? 'tick' : 'circle'];
  };
  assert.deepEqual(state('At least 8 characters'), ['At least 8 characters, not met yet', 'circle']);
  screen.type('New password', 'longenough');
  assert.deepEqual(state('At least 8 characters'), ['At least 8 characters, met', 'tick']);
  assert.deepEqual(state('Passwords match'), ['Passwords match, not met yet', 'circle']);
  screen.type('Confirm password', 'longenough');
  assert.deepEqual(state('Passwords match'), ['Passwords match, met', 'tick']);
});

test('without a recovery link the screen offers a way back instead of a dead end', () => {
  const stranded = resetScreen(false);
  const back = stranded.tree().find(node => node.type === 'secondary' && node.props.children === 'Back to Arcel');
  assert.ok(back, 'missing Back to Arcel');
  back.props.onPress();
  assert.deepEqual(stranded.routes, ['/']);
  assert.equal(resetScreen(true).tree().some(node => node.props.children === 'Back to Arcel'), false);
});
