import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, nodes, type TestValue } from './helpers.ts';

function fixture(series: number[]) {
  let period = 12;
  const { default: Progress } = load('screens/progress-screen.tsx', {
    react: { useState: () => [period, (next: number) => { period = next; }] },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { View: 'view', Pressable: 'button', StyleSheet: { create: styles => styles } },
    'react-native-svg': { __esModule: true, default: 'chart', Line: 'line', Path: 'path', Circle: 'circle' },
    'lucide-react-native': { ArrowDownRight: 'down', ArrowUpRight: 'up' },
    '@/components/ui': { AppText: 'text', Screen: 'screen', Card: 'card', SectionTitle: 'title' },
    '@/state/app-context': { useApp: () => ({
      colors: { strength: '#245F8D', endurance: '#67438E' },
      metrics: [{ id: 'test', series, label: 'Squat', unit: 'kg', lane: 'strength' }],
    }) },
    '@/data/mock': {
      milestones: [],
      consistency: Array.from({ length: 12 }, (_, index) => ({ week: `Week ${index + 1}`, strength: 1, cardio: index >= 8 ? 1 : 0 })),
    },
  });
  const expand = (node: TestValue): TestValue => {
    if (Array.isArray(node)) return node.map(expand);
    if (!node || typeof node !== 'object') return node;
    if (typeof node.type === 'function') return expand(node.type(node.props));
    return { ...node, props: { ...node.props, children: expand(node.props.children) } };
  };
  return () => nodes(expand(Progress()));
}

test('consistency ranges update the session total and week labels without changing performance history', () => {
  const render = fixture([50, 55]);
  assert.equal(render()[0].props.preview, true);
  for (const weeks of [12, 4, 8]) {
    render().find(node => node.props.accessibilityLabel === `Last ${weeks} weeks`)!.props.onPress();
    const tree = render();
    const labels = tree.map(node => node.props.accessibilityLabel).filter(label => label?.startsWith('Week '));
    assert.equal(labels.length, weeks);
    assert.equal(labels.at(-1), 'Week 12. Strength: 1. Cardio: 1.');
    assert.equal(tree.find(node => node.props.accessibilityState?.checked)?.props.accessibilityLabel, `Last ${weeks} weeks`);
    assert.ok(tree.some(node => node.type === 'text' && node.props.children === weeks + 4));
    assert.ok(tree.some(node => node.type === 'view' && node.props.accessibilityRole === 'image'
      && node.props.accessible && node.props.accessibilityLabel === 'Squat in kg: 50, 55'));
    assert.ok(tree.every(node => node.type !== 'chart' || !('accessible' in node.props)));
  }
});

test('performance handles empty, single, flat, and declining series without a misleading gain', () => {
  for (const series of [[], [60], [60, 60], [60, 55]]) {
    const tree = fixture(series)();
    assert.equal(tree.some(node => node.type === 'up'), false);
    assert.equal(tree.some(node => node.type === 'down'), series.at(-1) === 55);
    assert.equal(tree.some(node => node.type === 'chart'), series.length > 1);
    assert.doesNotMatch(JSON.stringify(tree), /NaN|Infinity/);
  }
});
