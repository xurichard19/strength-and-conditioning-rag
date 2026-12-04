import { router, useFocusEffect } from 'expo-router';
import { BookOpen, Check, ChevronDown, ChevronRight, X, Zap } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Keyboard, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { useApp } from '@/state/app-context';
import { GlassBackdrop } from './glass-surface';
import { AppText } from './ui';

const modes = [
  { value: 'quick', name: 'Quick chat', description: 'Fast answers with focused research.', Icon: Zap },
  { value: 'deep', name: 'Deep research', description: 'A deeper dive across more sources.', Icon: BookOpen },
] as const;

/** Choose the next turn's retrieval budget; an already running reply keeps its mode. */
export function ChatModeSelector() {
  const { colors, chatMode, setChatMode } = useApp();
  const [open, setOpen] = useState(false);
  useFocusEffect(useCallback(() => () => setOpen(false), []));
  const mode = modes.find(item => item.value === chatMode) ?? modes[0];
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={`Chat mode: ${mode.name}`} hitSlop={4}
      accessibilityHint="Choose Quick chat or Deep research for your next message."
      aria-expanded={open} onPress={() => { Keyboard.dismiss(); setOpen(true); }}
      style={({ pressed }) => [styles.toggle, { backgroundColor: colors.fill, borderColor: colors.controlBorder }, pressed && { opacity: 0.7 }]}>
      <mode.Icon color={colors.tintText} size={15} strokeWidth={1.7} />
      <AppText tone="secondary" weight="medium" style={styles.toggleLabel}>{mode.name}</AppText>
      <ChevronDown color={colors.textSecondary} size={11} />
    </Pressable>
    {open ? <Modal transparent visible animationType="slide" statusBarTranslucent onRequestClose={() => setOpen(false)}>
      <SafeAreaProvider style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close chat mode selector"
          onPress={() => setOpen(false)} style={[styles.backdrop, { backgroundColor: colors.overlay }]} />
        <SafeAreaView pointerEvents="box-none" edges={['top', 'bottom']} style={styles.overlay}>
          <View accessibilityViewIsModal style={styles.menu}>
            <GlassBackdrop />
            <View style={styles.header}>
              <AppText weight="medium" style={styles.heading}>Chat mode</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel="Close chat mode selector"
                onPress={() => setOpen(false)} style={styles.close}><X color={colors.textSecondary} size={18} /></Pressable>
            </View>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {modes.map(({ value, name, description, Icon }) => <Pressable key={name}
                accessibilityRole="radio" accessibilityLabel={`${name}. ${description}`}
                aria-checked={chatMode === value} onPress={() => { setChatMode(value); setOpen(false); }}
                style={[styles.option, chatMode === value && { backgroundColor: colors.tintSoft }]}>
                <Icon color={chatMode === value ? colors.tintText : colors.textSecondary} size={19} />
                <View style={styles.copy}>
                  <AppText weight="medium" style={styles.name}>{name}</AppText>
                  <AppText tone="secondary" style={styles.description}>{description}</AppText>
                </View>
                <View style={styles.check}>{chatMode === value ? <Check color={colors.tintText} size={18} /> : null}</View>
              </Pressable>)}
              <Pressable accessibilityRole="link" accessibilityLabel="How Arcel works"
                onPress={() => { setOpen(false); router.push('/help'); }} style={styles.help}>
                <AppText tone="tint" weight="medium" style={styles.description}>How Arcel works</AppText>
                <ChevronRight color={colors.tintText} size={15} />
              </Pressable>
            </ScrollView>
          </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal> : null}
  </>;
}

const styles = StyleSheet.create({
  toggle: { minHeight: 44, maxWidth: '78%', paddingHorizontal: 12, borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  toggleLabel: { fontSize: 11, lineHeight: 16, flexShrink: 1 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  overlay: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 16 },
  menu: { marginBottom: 16, padding: 12, borderRadius: 28, maxWidth: 440, maxHeight: '80%', width: '100%', alignSelf: 'center' },
  header: { paddingLeft: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: { fontSize: 22, lineHeight: 28, letterSpacing: -0.7 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 20 },
  copy: { flex: 1, gap: 5 },
  name: { fontSize: 15, lineHeight: 20 },
  description: { fontSize: 12, lineHeight: 17 },
  help: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  check: { width: 18 },
});
