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
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { eyebrow, radius, shadow, space, touch, typography, weights, type Palette } from '@/design/tokens';
import type { Modality } from '@/domain/types';
import { errorMessage } from '@/lib/errors';
import { useApp } from '@/state/app-context';

type Tone = 'default' | 'secondary' | 'tint' | 'inverse';

export const TabDockContext = createContext(false);

const modalityIcons: Record<Modality | 'intervals', LucideIcon> = {
  strength: Dumbbell,
  endurance: Timer,
  mixed: Dumbbell,
  rest: Moon,
  intervals: Timer,
};

const toneColorKeys: Record<Tone, keyof Pick<Palette, 'text' | 'textSecondary' | 'tintText' | 'strongText'>> = {
  default: 'text',
  secondary: 'textSecondary',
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
  weight?: keyof typeof weights;
}) {
  const { colors } = useApp();
  return (
    <Text {...props} style={[styles.text, { color: colors[toneColorKeys[tone]], fontFamily: weights[weight] }, style]}>
      {children}
    </Text>
  );
}

export function Screen({
  title,
  subtitle,
  children,
  contentContainerStyle,
  scrollProps,
  onRefresh,
  refreshing: externalRefreshing = false,
  preview,
}: {
  title: string;
  subtitle?: string;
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
  const dockInset = hasDock ? 64 + Math.max(insets.bottom, 18) : 0;
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const refreshPending = useRef(false);
  const entrance = useSharedValue(1);
  useEffect(() => {
    entrance.set(0);
    entrance.set(withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic), reduceMotion: ReduceMotion.System }));
    return () => cancelAnimation(entrance);
  }, [entrance]);
  const entranceStyle = useAnimatedStyle(() => ({
    opacity: 0.65 + entrance.get() * 0.35,
    transform: [{ translateY: (1 - entrance.get()) * 12 }],
  }));
  const refreshingContent = refreshing || externalRefreshing;
  const shade = useSharedValue(refreshingContent ? 0.45 : 0);
  useEffect(() => {
    shade.set(withTiming(refreshingContent ? 0.45 : 0, { duration: 180, reduceMotion: ReduceMotion.System }));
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
        contentContainerStyle={[styles.screenContent, contentContainerStyle, dockInset > 0 && { paddingBottom: space.xxxl + dockInset }]}
        scrollIndicatorInsets={{ bottom: dockInset }}
        accessibilityState={{ busy: refreshingContent }}
        {...scrollProps}>
        <Animated.View style={[styles.pageHeader, entranceStyle]}>
          <View style={styles.pageHeaderCopy}>
            <AppText tone="secondary" weight="medium" style={styles.brandLabel}>ARCEL</AppText>
            <AppText accessibilityRole="header" style={styles.largeTitle}>{title}</AppText>
            {subtitle ? <AppText tone="secondary" style={styles.subtitle}>{subtitle}</AppText> : null}
          </View>
        </Animated.View>
        {(preview ?? previewMode) ? (
          <View style={styles.previewPill}>
            <View style={[styles.previewDot, { backgroundColor: colors.textTertiary }]} />
              <AppText tone="secondary" style={styles.previewText}>Training preview · not synced</AppText>
          </View>
        ) : null}
        {refreshError || notice ? (
          <Card style={styles.noticeCard}>
            <AppText tone="secondary" style={styles.noticeText}>{refreshError || notice}</AppText>
          </Card>
        ) : null}
        <Animated.View style={[styles.sections, entranceStyle]}>{children}</Animated.View>
      </ScrollView>
      <Animated.View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
        style={[styles.loadingShade, loadingStyle]} />
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors } = useApp();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.separator }, style]}>{children}</View>;
}

/**
 * What a screen or section shows when there is nothing in it yet: what this place is for,
 * and the one thing to do next.
 */
export function EmptyState({ icon: Icon, title, children, action, style }: {
  icon?: LucideIcon; title: string; children?: ReactNode; style?: StyleProp<ViewStyle>;
  action?: { label: string; onPress: () => void; accessibilityHint?: string };
}) {
  const { colors } = useApp();
  return <Card style={[styles.empty, style]}>
    {Icon ? <Icon size={26} color={colors.textSecondary} strokeWidth={1.5} /> : null}
    <AppText accessibilityRole="header" weight="medium" style={styles.emptyTitle}>{title}</AppText>
    {children ? <AppText tone="secondary" style={styles.emptyBody}>{children}</AppText> : null}
    {action ? <Button variant="secondary" onPress={action.onPress} accessibilityHint={action.accessibilityHint} style={styles.emptyAction}>{action.label}</Button> : null}
  </Card>;
}

/** Stands in for a card that is still loading, so the screen never looks empty or broken. */
export function LoadingCard({ label }: { label: string }) {
  const { colors } = useApp();
  const line = { backgroundColor: colors.fill };
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}
    style={[styles.card, styles.placeholder, { backgroundColor: colors.card, borderColor: colors.separator }]}>
    <View style={[styles.placeholderLine, line, { width: '35%' }]} />
    <View style={[styles.placeholderLine, styles.placeholderTitle, line, { width: '70%' }]} />
    <View style={[styles.placeholderLine, line, { width: '50%' }]} />
  </View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <AppText accessibilityRole="header" weight="medium" style={styles.sectionTitle}>{children}</AppText>;
}

export type ButtonVariant = 'primary' | 'secondary' | 'destructive';

/**
 * One button for the whole app. primary: the main action on a screen, in the accent colour (at most one per view).
 * secondary: everything else. destructive: confirms something that can't be taken back, in red, so it never looks
 * like an ordinary action. quiet makes a destructive button a tinted outline, for the first step before a confirm.
 * Pressed, disabled and loading states are built in, and every button is at least 48pt tall.
 */
export function Button({
  children,
  variant = 'primary',
  quiet = false,
  icon: Icon,
  loading,
  disabled,
  style,
  ...props
}: PressableProps & {
  children: ReactNode; variant?: ButtonVariant; quiet?: boolean; icon?: LucideIcon; loading?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useApp();
  const solid = variant === 'primary' || (variant === 'destructive' && !quiet);
  const fill = variant === 'primary' ? colors.accent : variant === 'destructive' ? solid ? colors.danger : `${colors.danger}14` : colors.fill;
  const border = solid ? fill : variant === 'destructive' ? `${colors.danger}40` : colors.controlBorder;
  const foreground = solid ? colors.onAccent : variant === 'destructive' ? colors.danger : colors.textPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      {...props}
      style={({ pressed }) => [styles.button, { backgroundColor: fill, borderColor: border },
        pressed && styles.pressed, (disabled || loading) && styles.disabled, style]}>
      {loading ? <ActivityIndicator color={foreground} /> : <>
        {Icon ? <Icon size={18} color={foreground} strokeWidth={1.8} /> : null}
        <AppText weight="medium" style={[styles.buttonText, { color: foreground }]}>{children}</AppText>
      </>}
    </Pressable>
  );
}

type LegacyButtonProps = PressableProps & { children: ReactNode; loading?: boolean; destructive?: boolean; icon?: LucideIcon; style?: StyleProp<ViewStyle> };

/** The main action. With destructive, the red confirm step. */
export function PrimaryButton({ destructive = false, ...props }: LegacyButtonProps) {
  return <Button variant={destructive ? 'destructive' : 'primary'} {...props} />;
}

/** Any other action. With destructive, the quiet red first step that leads to a confirm. */
export function SecondaryButton({ destructive = false, ...props }: LegacyButtonProps) {
  return <Button variant={destructive ? 'destructive' : 'secondary'} quiet={destructive} {...props} />;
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
        { backgroundColor: selected ? colors.accent : colors.surface, borderColor: selected ? colors.accent : colors.controlBorder },
        pressed && styles.pressed,
        style,
      ]}>
      <AppText weight="medium" style={[styles.choiceLabel, { color: selected ? colors.onAccent : colors.textPrimary }]}>{label}</AppText>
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
      <AppText weight="medium" style={styles.disclosureTitle}>{title}</AppText>
      {value ? <AppText tone="secondary" style={styles.disclosureValue}>{value}</AppText> : null}
      {onPress ? <ChevronRight color={colors.textTertiary} size={17} /> : null}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => pressed && styles.pressed}>{content}</Pressable> : content;
}

const styles = StyleSheet.create({
  text: typography.body,
  screen: { flex: 1 },
  loadingShade: { ...StyleSheet.absoluteFill, backgroundColor: '#000' },
  // Between groups (sections) is xl; inside a section, cards sit md apart and the section title sm above them.
  screenContent: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  sections: { gap: space.md },
  pageHeader: { minHeight: 120, paddingTop: space.xl, paddingBottom: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.lg },
  pageHeaderCopy: { flex: 1 },
  brandLabel: { ...eyebrow, letterSpacing: 2.3, marginBottom: space.sm },
  largeTitle: typography.title,
  subtitle: { ...typography.caption, marginTop: space.sm },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.4 },
  previewPill: { alignSelf: 'flex-start', minHeight: space.xl, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  previewDot: { width: 4, height: 4, borderRadius: 2 },
  previewText: typography.caption,
  card: { borderRadius: radius.card, padding: space.lg, borderWidth: StyleSheet.hairlineWidth, ...shadow },
  placeholder: { gap: space.md, padding: space.xl },
  placeholderLine: { height: 12, borderRadius: 6 },
  placeholderTitle: { height: 24, borderRadius: radius.segment },
  noticeCard: { paddingVertical: space.md, shadowOpacity: 0, elevation: 0 },
  noticeText: typography.caption,
  sectionTitle: { ...typography.heading, marginTop: space.md, marginBottom: -space.xs },
  button: { minHeight: touch.control, borderRadius: radius.capsule, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.xl },
  buttonText: { ...typography.body, textAlign: 'center' },
  choiceChip: { minHeight: touch.min, borderRadius: radius.segment, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: space.md, alignItems: 'center', justifyContent: 'center' },
  choiceLabel: { ...typography.body, textAlign: 'center' },
  modality: { alignItems: 'center', justifyContent: 'center' },
  shieldLine: { minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  shieldText: { ...typography.caption, flexShrink: 1 },
  disclosure: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md },
  rowIcon: { width: space.xl, height: 32, alignItems: 'center', justifyContent: 'center' },
  disclosureTitle: { ...typography.body, flex: 1 },
  disclosureValue: typography.body,
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl },
  emptyTitle: { ...typography.heading, textAlign: 'center' },
  emptyBody: { ...typography.body, textAlign: 'center' },
  emptyAction: { alignSelf: 'stretch', marginTop: space.xs },
});
