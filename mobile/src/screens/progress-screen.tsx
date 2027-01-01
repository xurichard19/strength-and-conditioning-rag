import { ArrowDownRight, ArrowUpRight, Award, Dumbbell, Footprints } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { AppText, Card, Screen, SectionTitle, SegmentIndicator } from '@/components/ui';
import { consistency, milestones } from '@/data/mock';
import type { ProgressMetric } from '@/domain/types';
import { useApp } from '@/state/app-context';

const ranges = [4, 8, 12];

function ConsistencyCard() {
  const { colors } = useApp();
  const [period, setPeriod] = useState(12);
  const weeks = consistency.slice(-period);
  if (!weeks.length) return null;
  const strength = weeks.reduce((sum, week) => sum + week.strength, 0);
  const cardio = weeks.reduce((sum, week) => sum + week.cardio, 0);
  const count = strength + cardio;
  // Keep the vertical scale fixed when changing ranges. Each filled dot is one session.
  const rows = Math.max(1, ...consistency.map(week => week.strength + week.cardio));
  return <Card style={styles.summary}>
    <View style={styles.toolbar}>
      <AppText weight="medium" accessibilityRole="header" style={styles.title}>Consistency</AppText>
      <View accessibilityRole="radiogroup" accessibilityLabel="Consistency range" style={[styles.rangeGroup, { backgroundColor: colors.fill }]}>
        <SegmentIndicator count={ranges.length} index={ranges.indexOf(period)} />
        {ranges.map(range => {
          const selected = range === period;
          return <Pressable key={range} accessibilityRole="radio" aria-checked={selected}
            accessibilityLabel={`Last ${range} weeks`} onPress={() => setPeriod(range)}
            style={({ pressed }) => [styles.range, pressed && styles.pressed]}>
            <AppText maxFontSizeMultiplier={1.4} tone={selected ? 'tint' : 'secondary'} weight="medium" style={styles.caption}>{range}w</AppText>
          </Pressable>;
        })}
      </View>
    </View>
    <View accessibilityLiveRegion="polite" style={styles.reading}>
      <AppText weight="semibold" style={styles.total}>{count}</AppText>
      <AppText tone="secondary" style={styles.unit}>{count === 1 ? 'session' : 'sessions'} in {weeks.length} weeks</AppText>
    </View>
    <View style={styles.matrix}>
      {weeks.map(week => <View key={week.week} accessible
        accessibilityLabel={`${week.week}. Strength: ${week.strength}. Cardio: ${week.cardio}.`} style={styles.column}>
        {Array.from({ length: rows }, (_, i) => {
          const color = i < week.strength ? colors.strength : i < week.strength + week.cardio ? colors.endurance : colors.separator;
          return <View key={i} style={[styles.dot, { backgroundColor: color }]} />;
        })}
      </View>)}
    </View>
    <View style={styles.axis}>
      <AppText tone="tertiary" style={styles.tick}>{weeks[0].week}</AppText>
      <AppText tone="tertiary" style={styles.tick}>{weeks.at(-1)?.week}</AppText>
    </View>
    <View style={[styles.legend, { borderTopColor: colors.separator }]}>
      <View style={styles.key}>
        <View style={[styles.dot, { backgroundColor: colors.strength }]} />
        <AppText tone="secondary" style={styles.caption}>Strength</AppText>
        <AppText weight="medium" style={styles.caption}>{strength}</AppText>
      </View>
      <View style={styles.key}>
        <View style={[styles.dot, { backgroundColor: colors.endurance }]} />
        <AppText tone="secondary" style={styles.caption}>Cardio</AppText>
        <AppText weight="medium" style={styles.caption}>{cardio}</AppText>
      </View>
    </View>
  </Card>;
}

function Trend({ metric, color }: { metric: ProgressMetric; color: string }) {
  const { colors } = useApp();
  const width = 320;
  const height = 80;
  const min = Math.min(...metric.series);
  const max = Math.max(...metric.series);
  const points = metric.series.map((value, index) => ({
    x: 8 + index * ((width - 16) / (metric.series.length - 1)),
    y: min === max ? height / 2 : height - 10 - ((value - min) / (max - min)) * (height - 20),
  }));
  const path = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ');
  const last = points[points.length - 1];
  return <View accessible accessibilityRole="image" accessibilityLabel={`${metric.label} in ${metric.unit}: ${metric.series.join(', ')}`}>
    <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
      {[10, 40, 70].map(y => <Line key={y} x1="8" y1={y} x2={width - 8} y2={y} stroke={colors.separator} strokeDasharray="3 5" />)}
      <Path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={last.x} cy={last.y} r={8} fill={color} opacity={0.16} />
      <Circle cx={last.x} cy={last.y} r={4} fill={color} />
    </Svg>
  </View>;
}

function MetricCard({ metric }: { metric: ProgressMetric }) {
  const { colors } = useApp();
  const latest = metric.series.at(-1);
  if (latest == null) return null;
  const Icon = metric.lane === 'strength' ? Dumbbell : Footprints;
  const color = metric.lane === 'strength' ? colors.strength : colors.endurance;
  const delta = Number((latest - metric.series[0]).toFixed(2));
  const Direction = delta < 0 ? ArrowDownRight : ArrowUpRight;
  return <Card style={styles.metric}>
    <View style={styles.key}>
      <Icon color={color} size={18} strokeWidth={1.8} />
      <AppText weight="medium" style={styles.copy}>{metric.label}</AppText>
      {delta !== 0 ? <View style={[styles.change, { backgroundColor: `${color}14` }]}>
        <Direction size={14} color={color} />
        <AppText weight="medium" style={[styles.caption, { color }]}>{delta > 0 ? '+' : ''}{delta} {metric.unit}</AppText>
      </View> : null}
    </View>
    <View style={styles.reading}>
      <AppText weight="medium" style={styles.value}>{latest}</AppText>
      <AppText tone="secondary" style={styles.unit}>{metric.unit}</AppText>
    </View>
    {metric.series.length > 1 ? <>
      <Trend metric={metric} color={color} />
      <View style={styles.axis}>
        <AppText tone="tertiary" style={styles.tick}>First · {metric.series[0]} {metric.unit}</AppText>
        <AppText tone="tertiary" style={styles.tick}>Latest</AppText>
      </View>
    </> : null}
  </Card>;
}

export default function ProgressScreen() {
  const { colors, metrics, refreshPreview } = useApp();
  const readings = metrics.filter(metric => metric.series.length);
  return <Screen title="Progress" onRefresh={refreshPreview} preview>
    {readings.length ? <>
      <ConsistencyCard />
      <SectionTitle>Performance</SectionTitle>
      {readings.map(metric => <MetricCard key={metric.id} metric={metric} />)}
      <SectionTitle>Milestones</SectionTitle>
      <Card style={styles.milestones}>
        {milestones.map((item, index) => (
          <View key={item.text} style={[styles.milestone, index > 0 && { borderTopColor: colors.separator, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <Award color={colors.tint} size={19} strokeWidth={1.75} />
            <AppText weight="medium" style={[styles.copy, styles.milestoneText]}>{item.text}</AppText>
            <AppText tone="tertiary" style={styles.caption}>{item.when}</AppText>
          </View>
        ))}
      </Card>
    </> : <Card><AppText tone="secondary">No training history to preview yet.</AppText></Card>}
  </Screen>;
}

const styles = StyleSheet.create({
  summary: { paddingTop: 12 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  title: { fontSize: 16, lineHeight: 22, letterSpacing: -0.3 },
  rangeGroup: { flexDirection: 'row', width: 140, borderRadius: 14, padding: 4 },
  range: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.65 },
  reading: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 6 },
  total: { fontSize: 36, lineHeight: 44, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 14, lineHeight: 20 },
  matrix: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 20, paddingHorizontal: 6 },
  column: { flexDirection: 'column-reverse', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  axis: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, justifyContent: 'space-between', marginTop: 6 },
  tick: { fontSize: 12, lineHeight: 17, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 14, paddingTop: 14 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  caption: { fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
  metric: { gap: 6 },
  change: { alignItems: 'center', flexDirection: 'row', gap: 3, paddingVertical: 4, paddingHorizontal: 7, borderRadius: 6 },
  value: { fontSize: 30, lineHeight: 38, letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  copy: { flex: 1, minWidth: 0 },
  milestones: { paddingVertical: 0 },
  milestone: { minHeight: 62, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  milestoneText: { fontSize: 14, lineHeight: 20 },
});
