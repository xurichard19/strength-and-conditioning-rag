import { CalendarDays, X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { useApp } from '@/state/app-context';
import { GlassBackdrop } from './glass-surface';
import { AppText } from './ui';

export function SheetDateStatus({ date, status, color }: { date: string; status: string; color: string }) {
  const { colors } = useApp();
  return <View style={styles.summary}>
    <View style={styles.date}>
      <CalendarDays color={colors.textTertiary} size={16} strokeWidth={1.8} />
      <AppText selectable tone="secondary" style={styles.metadata}>{date}</AppText>
    </View>
    <View style={styles.status}>
      <View style={[styles.statusDot, { backgroundColor: color }]} />
      <AppText selectable weight="medium" style={styles.metadata}>{status}</AppText>
    </View>
  </View>;
}

export function ActionSheet({ title, onClose, children, headerAction, glass = false }: {
  title: string; onClose: () => void; children: ReactNode; headerAction?: ReactNode; glass?: boolean;
}) {
  const { colors } = useApp();
  return <Modal transparent visible animationType={glass ? 'slide' : 'fade'} onRequestClose={onClose}>
    <SafeAreaProvider style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} style={StyleSheet.absoluteFill} />
      <SafeAreaView edges={['bottom']} style={[styles.panel, !glass && { backgroundColor: colors.card,
        borderColor: colors.separator, borderWidth: StyleSheet.hairlineWidth }]} accessibilityViewIsModal>
        {glass ? <GlassBackdrop style={styles.surface} /> : null}
        <View style={[styles.handle, { backgroundColor: colors.controlBorder }]} />
        <View style={[styles.header, { borderBottomColor: colors.separator }]}>
          <AppText accessibilityRole="header" weight="medium" style={styles.title}>{title}</AppText>
          {headerAction}
          <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && { backgroundColor: colors.fill }]}>
            <X color={colors.textSecondary} size={22} />
          </Pressable>
        </View>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  panel: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 20, maxHeight: '85%' },
  surface: { borderRadius: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { width: 32, height: 3, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 64, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 8 },
  title: { flex: 1, fontSize: 20, lineHeight: 27, letterSpacing: -0.6 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
  date: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  metadata: { flexShrink: 1, fontSize: 13, lineHeight: 19 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
});
