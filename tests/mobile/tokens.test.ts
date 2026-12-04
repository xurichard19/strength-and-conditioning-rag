import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers.ts';

const tokens = load<typeof import('../../mobile/src/design/tokens')>('design/tokens.ts');

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map(value => value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

test('every text colour role reads at 4.5:1 or better on the background and on cards, in light and dark', () => {
  for (const [scheme, palette] of Object.entries(tokens.palettes)) {
    for (const role of ['textPrimary', 'textSecondary', 'textTertiary', 'accent', 'success', 'warning', 'danger'] as const) {
      for (const ground of ['background', 'surface'] as const) {
        const ratio = contrast(palette[role], palette[ground]);
        assert.ok(ratio >= 4.5, `${scheme} ${role} on ${ground}: ${ratio.toFixed(2)}`);
      }
    }
    assert.ok(contrast(palette.onAccent, palette.accent) >= 4.5, `${scheme} onAccent on accent`);
    assert.ok(contrast(palette.surface, palette.danger) >= 4.5 || contrast(palette.onAccent, palette.danger) >= 4.5, `${scheme} text on danger`);
  }
});

test('spacing sits on a 4/8 grid, buttons are at least 44pt, and the title is the largest type', () => {
  for (const value of Object.values(tokens.space)) assert.equal(value % 4, 0, `${value}`);
  assert.ok(tokens.touch.control >= 44 && tokens.touch.min >= 44);
  const sizes = Object.values(tokens.typography).map(style => style.fontSize);
  assert.equal(Math.max(...sizes), tokens.typography.title.fontSize);
  assert.deepEqual(Object.keys(tokens.weights), ['regular', 'medium']);
});
