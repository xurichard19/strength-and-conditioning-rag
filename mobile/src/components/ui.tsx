import {
  ChevronRight,
  Dumbbell,
  Moon,
  ShieldCheck,
  Timer,
  type LucideIcon,
} from 'lucide-react-native';
import { createContext, useEffect, useContext, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  I18nManager,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type ScrollViewProps,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { fonts, radius, type Palette } from '@/design/tokens';
import type { Modality } from '@/domain/types';
import { errorMessage } from '@/lib/errors';
import { useApp } from '@/state/app-context';

type Tone = 'default' | 'secondary' | 'tertiary' | 'tint' | 'inverse';

export const TabDockContext = createContext(false);

const modalityIcons: Record<Modality | 'intervals', LucideIcon> = {
  strength: Dumbbell,
  endurance: Timer,
  mixed: Dumbbell,
  rest: Moon,
  intervals: Timer,
};

const toneColorKeys: Record<Tone, keyof Pick<Palette, 'text' | 'textSecondary' | 'textTertiary' | 'tintText' | 'strongText'>> = {
  default: 'text',
  secondary: 'textSecondary',
  tertiary: 'textTertiary',
  tint: 'tintText',
  inverse: 'strongText',
};

const modalityColorKeys: Record<Modality | 'intervals', keyof Pick<Palette, 'strength' | 'endurance' | 'textSecondary' | 'intervals' | 'mixed'>> = {
  strength: 'strength',
  endurance: 'endurance',
  mixed: 'mixed',
  rest: 'textSecondary',
  intervals: 'intervals',
};

export function AppText({
  children,
  style,
  tone = 'default',
  weight = 'regular',
  ...props
}: TextProps & {
  tone?: Tone;
  weight?: keyof typeof fonts;
}) {
  const { colors } = useApp();
  return (
    <Text {...props} style={[styles.text, { color: colors[toneColorKeys[tone]], fontFamily: fonts[weight] }, style]}>
      {children}
    </Text>
  );
}

export function ArcelBrand() {
  const { colors } = useApp();
  return <View style={styles.brand}>
    <Image accessible={false} source={require('../../assets/images/splash-icon.png')}
      style={{ width: 26, height: 26, tintColor: colors.text }} />
    <AppText weight="semibold" style={styles.brandName}>Arcel</AppText>
  </View>;
}

export function Screen({
  title,
  subtitle,
  headerAction,
  children,
  contentContainerStyle,
  scrollProps,
  onRefresh,
  refreshing: externalRefreshing = false,
  preview,
}: {
  title: string;
  subtitle?: string;
  headerAction?: ReactNode;
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollProps?: ScrollViewProps;
  onRefresh?: () => Promise<void>;
  refreshing?: boolean;
  preview?: boolean;
}) {
  const { colors, notice, previewMode } = useApp();
  const hasDock = useContext(TabDockContext);
  const insets = useSafeAreaInsets();
  // The last row must scroll past both the dock and the draggable 56pt chat button.
  const dockInset = hasDock ? 64 + Math.max(insets.bottom, 18) + 12 + 56 : 0;
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const refreshPending = useRef(false);
  const refreshingContent = refreshing || externalRefreshing;
  const shade = useSharedValue(refreshingContent ? 0.28 : 0);
  useEffect(() => {
    shade.set(withTiming(refreshingContent ? 0.28 : 0, { duration: 160, reduceMotion: ReduceMotion.System }));
    return () => cancelAnimation(shade);
  }, [refreshingContent, shade]);
  const loadingStyle = useAnimatedStyle(() => ({ opacity: shade.get() }));
  const refresh = async () => {
    if (!onRefresh || refreshPending.current) return;
    refreshPending.current = true;
    setRefreshing(true); setRefreshError(null);
    try { await onRefresh(); }
    catch (error) { setRefreshError(errorMessage(error, 'Could not refresh this page. Pull down to retry.')); }
    finally { refreshPending.current = false; setRefreshing(false); }
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={Boolean(onRefresh)}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={refresh}
          tintColor={colors.tint} colors={[colors.tint]} progressBackgroundColor={colors.card} /> : undefined}
        contentContainerStyle={[styles.screenContent, contentContainerStyle, dockInset > 0 && { paddingBottom: 16 + dockInset }]}
        scrollIndicatorInsets={{ bottom: dockInset }}
        accessibilityState={{ busy: refreshingContent }}
        {...scrollProps}>
        <View style={styles.pageHeader}>
          <View style={styles.titleRow}>
            <AppText accessibilityRole="header" weight="semibold" style={styles.largeTitle}>{title}</AppText>
            {headerAction}
          </View>
          {subtitle ? <AppText tone="secondary" style={styles.subtitle}>{subtitle}</AppText> : null}
          {(preview ?? previewMode) ? (
            <View style={styles.previewPill}>
              <View style={[styles.previewDot, { backgroundColor: colors.tint }]} />
              <AppText tone="secondary" style={styles.previewText}>Sample data · not synced</AppText>
            </View>
          ) : null}
        </View>
        {refreshError || notice ? (
          <Card style={styles.noticeCard}>
            <AppText tone="secondary" style={styles.noticeText}>{refreshError || notice}</AppText>
          </Card>
        ) : null}
        <View style={styles.sections}>{children}</View>
      </ScrollView>
      <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
        style={[styles.loadingShade, loadingStyle]} />
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useApp();
  return <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.separator }, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <AppText accessibilityRole="header" weight="semibold" style={styles.sectionTitle}>{children}</AppText>;
}

/** One highlight behind an equal-width row. Percent offsets follow the control as it resizes. */
export function SegmentIndicator({ index, count, underline = false }: { index: number; count: number; underline?: boolean }) {
  const { colors } = useApp();
  const reduced = useReducedMotion();
  const offset = index * (I18nManager.isRTL ? -100 : 100);
  return <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, !underline && styles.indicatorInset]}>
    <Animated.View style={[
      underline ? [styles.underline, { backgroundColor: colors.tint }] :
        [styles.highlight, { backgroundColor: colors.tintSoft, borderColor: `${colors.tint}80` }],
      {
        width: `${100 / count}%`,
        transform: [{ translateX: `${offset}%` }],
        transitionProperty: 'transform',
        transitionDuration: reduced ? 0 : 190,
        transitionTimingFunction: 'ease-out',
      },
    ]} />
  </View>;
}

export function PrimaryButton({
  children,
  loading,
  style,
  disabled,
  destructive = false,
  trailingIcon: Icon,
  ...props
}: PressableProps & { children: ReactNode; loading?: boolean; destructive?: boolean; trailingIcon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  const { colors } = useApp();
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      {...props}>
      {({ pressed }) => <Animated.View style={[
        styles.primaryButton,
        {
          backgroundColor: destructive ? colors.danger : colors.strong,
          transform: [{ scale: pressed && !reduced ? 0.98 : 1 }],
          transitionProperty: 'transform',
          transitionDuration: reduced ? 0 : pressed ? 80 : 150,
          transitionTimingFunction: 'ease-out',
        },
        pressed && styles.primaryPressed,
        (disabled || loading) && styles.disabled,
        style,
      ]}>
        {loading ? <ActivityIndicator color={colors.strongText} /> : <>
          <AppText tone="inverse" weight="semibold" style={styles.buttonText}>{children}</AppText>
          {Icon ? <Icon size={18} color={colors.strongText} strokeWidth={1.8} /> : null}
        </>}
      </Animated.View>}
    </Pressable>
  );
}

export function SecondaryButton({
  children,
  style,
  icon: Icon,
  loading,
  disabled,
  destructive = false,
  ...props
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle>; icon?: LucideIcon; loading?: boolean; destructive?: boolean }) {
  const { colors } = useApp();
  const foreground = destructive ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      {...props}
      style={({ pressed }) => [styles.secondaryButton, { backgroundColor: destructive ? `${colors.danger}14` : colors.fill,
        borderColor: destructive ? `${colors.danger}40` : colors.separator }, pressed && styles.pressed, (disabled || loading) && styles.disabled, style]}>
      {loading ? <ActivityIndicator color={foreground} /> : <>{Icon ? <Icon size={18} color={foreground} strokeWidth={1.8} /> : null}<AppText weight="medium" style={[styles.buttonText, { color: foreground }]}>{children}</AppText></>}
    </Pressable>
  );
}

export function OutlineButton({ children, style, disabled, ...props }: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      {...props}
      style={({ pressed }) => [styles.outlineButton, { backgroundColor: colors.card, borderColor: colors.controlBorder }, pressed && styles.pressed, style, disabled && styles.disabled]}>
      <AppText weight="medium" style={styles.buttonText}>{children}</AppText>
    </Pressable>
  );
}

export function ChoiceChip({ label, selected, onPress, style }: { label: string; selected?: boolean; onPress: () => void; style?: StyleProp<ViewStyle> }) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.choiceChip,
        { backgroundColor: selected ? colors.strong : colors.card, borderColor: selected ? colors.strong : colors.controlBorder },
        pressed && styles.pressed,
        style,
      ]}>
      <AppText tone={selected ? 'inverse' : 'default'} weight="medium" style={styles.choiceLabel}>{label}</AppText>
    </Pressable>
  );
}

export function ModalityBadge({ modality, size = 46 }: { modality: Modality | 'intervals'; size?: 32 | 38 | 46 }) {
  const { colors } = useApp();
  const Icon = modalityIcons[modality];
  const iconColor = colors[modalityColorKeys[modality]];
  return (
    <View style={[styles.modality, { width: size, height: size, borderRadius: 12, backgroundColor: colors.fill }]}>
      <Icon color={iconColor} size={Math.round(size * 0.48)} strokeWidth={1.65} />
    </View>
  );
}

export function ShieldLine({ children }: { children: ReactNode }) {
  const { colors } = useApp();
  return (
    <View style={styles.shieldLine}>
      <ShieldCheck color={colors.textSecondary} size={14} strokeWidth={1.8} />
      <AppText tone="secondary" style={styles.shieldText}>{children}</AppText>
    </View>
  );
}

export function DisclosureRow({
  title,
  value,
  icon: Icon,
  onPress,
  last,
}: {
  title: string;
  value?: string;
  icon?: LucideIcon;
  onPress?: () => void;
  last?: boolean;
}) {
  const { colors } = useApp();
  const content = (
    <View style={[styles.disclosure, !last && { borderBottomColor: colors.separator, borderBottomWidth: StyleSheet.hairlineWidth }]}>
      {Icon ? (
        <View style={styles.rowIcon}>
          <Icon color={colors.tintText} size={17} strokeWidth={1.8} />
        </View>
      ) : null}
      <View style={styles.disclosureCopy}>
        <AppText weight="medium" style={styles.disclosureTitle}>{title}</AppText>
        {value ? <AppText tone="secondary" style={styles.disclosureValue}>{value}</AppText> : null}
      </View>
      {onPress ? <ChevronRight color={colors.textTertiary} size={17} /> : null}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>{content}</Pressable> : content;
}

const styles = StyleSheet.create({
  text: { fontSize: 15, lineHeight: 22, letterSpacing: -0.15 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandName: { fontSize: 21, lineHeight: 28, letterSpacing: -0.7 },
  screen: { flex: 1 },
  loadingShade: { ...StyleSheet.absoluteFill, backgroundColor: '#000' },
  screenContent: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 40, gap: 16 },
  sections: { gap: 12 },
  pageHeader: { paddingTop: 16, paddingBottom: 4, gap: 2 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', minHeight: 44, columnGap: 12 },
  largeTitle: { flexGrow: 1, flexShrink: 1, fontSize: 32, lineHeight: 38, letterSpacing: -1.15 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  pressed: { opacity: 0.72 },
  primaryPressed: { opacity: 0.88 },
  indicatorInset: { margin: 4 },
  highlight: { height: '100%', borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  underline: { position: 'absolute', bottom: -1, height: 3, borderRadius: 2 },
  disabled: { opacity: 0.4 },
  previewPill: { alignSelf: 'flex-start', minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: 7 },
  previewDot: { width: 4, height: 4, borderRadius: 2 },
  previewText: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  card: { borderRadius: radius.card, padding: 16, borderWidth: StyleSheet.hairlineWidth },
  noticeCard: { paddingVertical: 11, shadowOpacity: 0 },
  noticeText: { fontSize: 13, lineHeight: 18 },
  sectionTitle: { fontSize: 18, lineHeight: 24, letterSpacing: -0.4, marginTop: 12 },
  primaryButton: { minHeight: 50, borderRadius: radius.button, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 20 },
  secondaryButton: { minHeight: 48, borderRadius: radius.button, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16 },
  outlineButton: { minHeight: 48, borderRadius: radius.button, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  buttonText: { flexShrink: 1, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  choiceChip: { minHeight: 44, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  choiceLabel: { fontSize: 14, lineHeight: 18, textAlign: 'center' },
  modality: { alignItems: 'center', justifyContent: 'center' },
  shieldLine: { minHeight: 30, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  shieldText: { flexShrink: 1, fontSize: 12, lineHeight: 16 },
  disclosure: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  disclosureCopy: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  rowIcon: { width: 26, height: 32, alignItems: 'center', justifyContent: 'center' },
  disclosureTitle: { flexGrow: 1, flexShrink: 1, fontSize: 15, lineHeight: 20 },
  disclosureValue: { flexShrink: 1, fontSize: 14, lineHeight: 19 },
});
