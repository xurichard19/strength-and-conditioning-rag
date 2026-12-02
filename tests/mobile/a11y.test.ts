import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './helpers.ts';

function a11y(os: string) {
  const spoken: string[] = [];
  const effects: (() => void)[] = [];
  const module = load<typeof import('../../mobile/src/lib/a11y')>('lib/a11y.ts', {
    react: { useEffect: (effect: () => void) => { effects.push(effect); } },
    'react-native': { Platform: { OS: os }, AccessibilityInfo: { announceForAccessibility: (message: string) => { spoken.push(message); } } },
  });
  return { ...module, spoken, runEffects: () => effects.splice(0).forEach(effect => effect()) };
}

test('announcements reach VoiceOver and TalkBack, but never empty messages or the web', () => {
  const ios = a11y('ios');
  ios.announce('Arcel replied.'); ios.announce(null); ios.announce('');
  assert.deepEqual(ios.spoken, ['Arcel replied.']);
  const android = a11y('android');
  android.announce('Could not save.');
  assert.deepEqual(android.spoken, ['Could not save.']);
  const web = a11y('web');
  web.announce('Arcel replied.');
  assert.deepEqual(web.spoken, []);
});

test('iOS-only announcements leave Android live regions to speak once', () => {
  const ios = a11y('ios'); ios.announce('Thinking…', true);
  const android = a11y('android'); android.announce('Thinking…', true);
  assert.deepEqual(ios.spoken, ['Thinking…']);
  assert.deepEqual(android.spoken, []);
});

test('the hook announces from an effect, so rendering alone stays silent', () => {
  const ios = a11y('ios');
  ios.useAnnouncement('Choose a sport to continue.');
  assert.deepEqual(ios.spoken, []);
  ios.runEffects();
  assert.deepEqual(ios.spoken, ['Choose a sport to continue.']);
});
