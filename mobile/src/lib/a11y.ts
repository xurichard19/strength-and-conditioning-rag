import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Speak status that appears without focus moving to it. iOS has no live regions, so
 * VoiceOver users hear nothing unless it is announced. Pass `iosOnly` when the element
 * already has an Android `accessibilityLiveRegion`, so TalkBack does not read it twice.
 */
export function announce(message: string | null | undefined, iosOnly = false) {
  if (!message || Platform.OS === 'web' || (iosOnly && Platform.OS !== 'ios')) return;
  AccessibilityInfo.announceForAccessibility(message);
}

/** Announce a message when it appears or changes. */
export function useAnnouncement(message: string | null | undefined, iosOnly = false) {
  useEffect(() => { announce(message, iosOnly); }, [message, iosOnly]);
}
