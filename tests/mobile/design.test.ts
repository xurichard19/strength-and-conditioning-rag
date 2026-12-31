import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jsx, load, plain, type TestNode } from './helpers.ts';

const tokens = load<typeof import('../../mobile/src/design/tokens')>('design/tokens.ts');

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(start => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const [scheme, colors] of Object.entries(tokens.palettes)) {
  test(`${scheme} text, selection and action colors stay readable on their surfaces`, () => {
    function check(foreground: keyof typeof colors, background: keyof typeof colors, minimum = 4.5) {
      const a = luminance(colors[foreground]);
      const b = luminance(colors[background]);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= minimum, `${foreground} on ${background} has contrast ${ratio.toFixed(2)}`);
    }
    for (const surface of ['background', 'card', 'fill', 'elevated'] as const) {
      check('text', surface, 7);
      check('textSecondary', surface, 7);
      check('textTertiary', surface);
      check('tintText', surface);
      check('controlBorder', surface, 3);
    }
    for (const color of ['strength', 'endurance', 'danger', 'success'] as const) check(color, 'card');
    for (const fill of ['strong', 'tint', 'tintText', 'danger'] as const) check('strongText', fill);
    check('tintText', 'tintSoft');
    check('textSecondary', 'tintSoft');
  });
}

function controls(reduced: boolean, rtl = false) {
  return load('components/ui.tsx', {
    react: { createContext: value => ({ defaultValue: value }) },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-native': { View: 'view', Pressable: 'pressable', ActivityIndicator: 'spinner', I18nManager: { isRTL: rtl },
      StyleSheet: { create: styles => styles, hairlineWidth: 1, absoluteFill: { position: 'absolute' } } },
    'react-native-reanimated': { __esModule: true, default: { View: 'animated' }, useReducedMotion: () => reduced },
    'react-native-safe-area-context': {}, 'lucide-react-native': {}, '@/lib/errors': {},
    '@/design/tokens': load('design/tokens.ts'), '@/state/app-context': { useApp: () => ({ colors: tokens.palettes.dark }) },
  });
}

const style = (node: TestNode) => Object.assign({}, ...node.props.style.flat().filter(Boolean));

test('only the button face scales, preserving the press target, loading state and reduced motion', () => {
  for (const reduced of [true, false]) {
    const { PrimaryButton } = controls(reduced);
    const onPress = () => {};
    const button = PrimaryButton({ onPress, children: 'View workout' });
    assert.equal(button.type, 'pressable');
    assert.equal(button.props.onPress, onPress);
    const down = style(button.props.children({ pressed: true }));
    const up = style(button.props.children({ pressed: false }));
    assert.equal(down.transitionProperty, 'transform');
    assert.equal(down.transform[0].scale, reduced ? 1 : 0.98);
    assert.equal(up.transform[0].scale, 1);
    assert.equal(up.transitionDuration === 0, reduced);
    assert.equal(down.transitionDuration === 0, reduced);
    const busy = PrimaryButton({ loading: true, children: 'Save' });
    assert.equal(busy.props.disabled, true);
    assert.equal(busy.props.children({ pressed: false }).props.children.type, 'spinner');
  }
});

test('one non-interactive indicator follows selection in both directions and skips motion when requested', () => {
  for (const rtl of [false, true]) {
    const { SegmentIndicator } = controls(false, rtl);
    const track = SegmentIndicator({ index: 2, count: 3 });
    assert.equal(track.props.pointerEvents, 'none');
    const highlight = style(track.props.children);
    assert.equal(highlight.transitionProperty, 'transform');
    assert.ok(highlight.transitionDuration > 0 && highlight.transitionDuration <= 220);
    assert.deepEqual(plain(highlight.transform), [{ translateX: rtl ? '-200%' : '200%' }]);
  }
  const line = controls(true).SegmentIndicator({ count: 2, index: 1, underline: true });
  assert.equal(style(line.props.children).width, '50%');
  assert.equal(style(line.props.children).transitionDuration, 0);
});
