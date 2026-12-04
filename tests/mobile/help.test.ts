import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, plain, type TestModule } from './helpers.ts';

test('How Arcel works explains each part of the app and goes back', () => {
  const routes: string[] = [];
  const { default: Help, helpTopics } = load('screens/help-screen.tsx', {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'expo-router': { router: { back: () => routes.push('back') } },
    'lucide-react-native': {},
    'react-native': { Pressable: 'button', ScrollView: 'scroll', View: 'view', StyleSheet: { create: (styles: TestModule) => styles, hairlineWidth: 1 } },
    'react-native-safe-area-context': { SafeAreaView: 'safe' },
    '@/components/ui': { AppText: 'text', Card: 'card' },
    '@/state/app-context': { useApp: () => ({ colors: {} }) },
  });
  const tree = nodes(Help());
  const text = JSON.stringify(tree);
  assert.match(text, /How Arcel works/);
  for (const topic of helpTopics) assert.ok(text.includes(topic.title), topic.title);
  assert.deepEqual(plain(helpTopics.map((topic: { title: string }) => topic.title)), ['Your answers shape the plan', 'Three weeks at a time',
    'Add your sports sessions', 'Mark what you did', 'Ask Arcel']);
  assert.match(text, /not medical advice/);
  tree.find(node => node.props.accessibilityLabel === 'Go back')!.props.onPress();
  assert.deepEqual(routes, ['back']);
});
