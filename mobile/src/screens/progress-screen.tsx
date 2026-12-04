import { router } from 'expo-router';
import { Dumbbell, Flame, Share2, TrendingUp } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { AppText, Card, LoadingCard, Screen, SecondaryButton, SectionTitle } from '@/components/ui';
import { calendarLabel } from '@/lib/calendar';
import { todayIso } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { mergeResponses, progressCsv, progressRanges, summarize, type Best, type Progress } from '@/lib/progress';
import type { CalendarResponse } from '@/services/backend';
import { backendFor } from '@/services/api';
import { useApp } from '@/state/app-context';

function Trend({ best }: { best: Best }) {
  const { colors } = useApp();
  const width = 340; const height = 96;
  const min = Math.min(...best.series); const max = Math.max(...best.series);
  const points = best.series.map((value, index) => ({
    x: 8 + index * ((width - 16) / Math.max(1, best.series.length - 1)),
    y: height - 12 - ((value - min) / Math.max(1, max - min)) * (height - 30),
  }));
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  return <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} accessibilityLabel={`${best.label}: from ${best.first} to ${best.latest} ${best.unit}`}>
    <Line x1="8" y1={height - 12} x2={width - 8} y2={height - 12} stroke={colors.separator} />
    {points.length > 1 ? <Path d={path} fill="none" stroke={colors.strength} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
    {points.map((point, index) => <Circle key={index} cx={point.x} cy={point.y} r={index === points.length - 1 ? 4 : 2} fill={colors.strength} />)}
  </Svg>;
}

/** A longer view built only from what the athlete actually did: no sample data. */
export default function ProgressScreen() {
  const { colors, authSession } = useApp();
  const userId = authSession?.user.id ?? null;
  const [today] = useState(todayIso);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    const api = backendFor(userId);
    void Promise.all(progressRanges(today).map(([from, through]) => api.getCalendarRange(from, through))).then(responses => {
      if (!current) return;
      const merged = mergeResponses(responses);
      setData(merged); setProgress(summarize(merged, today)); setError(null); setLoading(false);
    }).catch(failure => {
      // Keep what was already shown if a refresh fails.
      if (current) { setError(errorMessage(failure, 'Could not load your progress.')); setLoading(false); }
    });
    return () => { current = false; };
  }, [userId, today, attempt]);

  const refresh = async () => { setLoading(true); setAttempt(value => value + 1); };
  async function exportCsv() {
    if (!data) return;
    setShareError(null);
    try {
      await Share.share({ title: 'Arcel training log', message: progressCsv(data) });
    } catch {
      setShareError('Sharing isn’t available here. Try again from your phone.');
    }
  }

  const week = progress?.thisWeek;
  const maxBar = Math.max(1, ...(progress?.weeks.map(item => Math.max(item.planned, item.done + item.sports)) ?? [1]));
  return <Screen title="Progress" subtitle="What you’ve actually done." onRefresh={refresh} refreshing={loading && Boolean(progress)} preview={false}>
    {error ? <Card style={styles.gap}>
      <AppText style={{ color: colors.danger }}>{error}</AppText>
      {progress ? <AppText tone="secondary">Showing what loaded before. It may be out of date.</AppText> : null}
      <SecondaryButton onPress={() => void refresh()}>Retry</SecondaryButton>
    </Card> : null}
    {!progress && !error ? <LoadingCard label="Loading your progress" /> : null}
    {progress && week ? <>
      <SectionTitle>This week</SectionTitle>
      <Card style={styles.row}>
        <View style={styles.copy}>
          <AppText style={styles.big}>{`${week.done} of ${week.planned}`}</AppText>
          <AppText tone="secondary" style={styles.caption}>{`workouts done so far${week.skipped ? ` · ${week.skipped} skipped` : ''}`}</AppText>
          {week.sports ? <AppText tone="secondary" style={styles.caption}>{`${week.sports} sports ${week.sports === 1 ? 'session' : 'sessions'} · ${week.sportMinutes} min`}</AppText> : null}
        </View>
        <View style={styles.streak} accessibilityLabel={`${progress.streak} ${progress.streak === 1 ? 'week' : 'weeks'} in a row with training done`}>
          <Flame color={colors.tint} size={20} strokeWidth={1.6} />
          <AppText style={styles.big}>{String(progress.streak)}</AppText>
          <AppText tone="secondary" style={styles.caption}>{progress.streak === 1 ? 'week in a row' : 'weeks in a row'}</AppText>
        </View>
      </Card>

      <SectionTitle>Last 12 weeks</SectionTitle>
      <Card>
        <View style={styles.legend}>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: colors.strength }]} /><AppText tone="secondary" style={styles.caption}>Workouts done</AppText></View>
          <View style={styles.legendItem}><View style={[styles.legendDot, { borderColor: colors.textTertiary, borderWidth: 1.5 }]} /><AppText tone="secondary" style={styles.caption}>Planned</AppText></View>
          <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: colors.endurance }]} /><AppText tone="secondary" style={styles.caption}>Sports</AppText></View>
        </View>
        <View style={styles.chart}>
          {progress.weeks.map((item, index) => <View key={item.start} style={styles.column}
            accessibilityLabel={`Week of ${calendarLabel(item.start, { month: 'short', day: 'numeric' })}: ${item.done} of ${item.planned} workouts, ${item.sports} sports sessions`}>
            <View style={styles.bars}>
              <View style={[styles.bar, styles.planned, { height: Math.max(2, (item.planned / maxBar) * 74), borderColor: colors.textTertiary }]}>
                <View style={[styles.fill, { height: `${item.planned ? (item.done / item.planned) * 100 : 0}%`, backgroundColor: colors.strength }]} />
              </View>
              <View style={[styles.bar, { height: Math.max(2, (item.sports / maxBar) * 74), backgroundColor: item.sports ? colors.endurance : colors.fill }]} />
            </View>
            <AppText tone="secondary" style={styles.weekLabel}>{index === progress.weeks.length - 1 ? 'Now' : calendarLabel(item.start, { day: 'numeric' })}</AppText>
          </View>)}
        </View>
        <AppText tone="secondary" style={styles.caption}>A missed week shows here, but it doesn’t erase the trend.</AppText>
      </Card>

      <SectionTitle>Your lifts and skills</SectionTitle>
      {progress.bests.length ? progress.bests.map(best => <Card key={best.label} style={styles.gap}>
        <View style={styles.row}>
          <Dumbbell color={colors.strength} size={18} strokeWidth={1.6} />
          <AppText weight="medium" style={styles.copy}>{best.label}</AppText>
          <TrendingUp color={colors.textTertiary} size={16} strokeWidth={1.6} />
        </View>
        <AppText style={styles.big}>{`${best.latest} ${best.unit}`}</AppText>
        <AppText tone="secondary" style={styles.caption}>{best.series.length > 1 ? `from ${best.first} ${best.unit} · ${best.sessions} sessions logged` : 'First session logged. Your trend builds from here.'}</AppText>
        <Trend best={best} />
      </Card>) : <Card style={styles.empty}>
        <TrendingUp color={colors.textSecondary} size={26} strokeWidth={1.5} />
        <AppText style={styles.emptyTitle}>Log a workout to see your trends.</AppText>
        <AppText tone="secondary" style={styles.emptyCopy}>Tap Start workout on Today and tick your sets. Your heaviest sets, longest holds and best distances show up here.</AppText>
        <SecondaryButton onPress={() => router.navigate('/(tabs)/today')} style={styles.stretch}>Go to Today</SecondaryButton>
      </Card>}

      <SectionTitle>Share</SectionTitle>
      <Card style={styles.gap}>
        <AppText tone="secondary" style={styles.body}>Send every logged set and sports session from the last 12 weeks as a spreadsheet file (CSV), for a coach or your own records.</AppText>
        {shareError ? <AppText accessibilityRole="alert" style={{ color: colors.danger }}>{shareError}</AppText> : null}
        <SecondaryButton icon={Share2} disabled={!data} onPress={() => void exportCsv()}>Export training log</SecondaryButton>
      </Card>
    </> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  gap: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, gap: 3 },
  big: { fontSize: 30, lineHeight: 38, letterSpacing: -0.8, fontVariant: ['tabular-nums'] },
  caption: { fontSize: 12, lineHeight: 18 },
  body: { fontSize: 14, lineHeight: 21 },
  streak: { alignItems: 'center', minWidth: 96, gap: 2 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  chart: { height: 104, flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginBottom: 14 },
  column: { flex: 1, alignItems: 'center', gap: 5 },
  bars: { height: 76, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  bar: { width: 7, borderRadius: 2, overflow: 'hidden', justifyContent: 'flex-end' },
  planned: { borderWidth: 1 },
  fill: { width: '100%' },
  weekLabel: { fontSize: 10, lineHeight: 14, fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', gap: 12, paddingVertical: 28 },
  emptyTitle: { fontSize: 20, lineHeight: 26, letterSpacing: -0.3, textAlign: 'center' },
  emptyCopy: { fontSize: 14, lineHeight: 22, textAlign: 'center' },
  stretch: { alignSelf: 'stretch' },
});
