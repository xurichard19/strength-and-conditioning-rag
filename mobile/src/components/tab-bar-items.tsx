import type { MaterialTopTabNavigationOptions } from 'expo-router/js-top-tabs';
import { Animated, StyleSheet, type ColorValue } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

// Vectors from the prototype's floating tab bar. Each icon keeps its original coordinates and crops to a 24pt box.
const icons = {
  today: { viewBox: '48 36 24 24', paths: ['M50.25 46.375L60 38.25L69.75 46.375V56.6667C69.75 56.954 69.6359 57.2295 69.4327 57.4327C69.2295 57.6359 68.954 57.75 68.6667 57.75H63.25V51.25H56.75V57.75H51.3333C51.046 57.75 50.7705 57.6359 50.5673 57.4327C50.3641 57.2295 50.25 56.954 50.25 56.6667V46.375Z'] },
  // The prototype has no Calendar tab; this one is drawn to the same bounds and stroke.
  calendar: { viewBox: '0 0 24 24', paths: ['M5 4.5H19A2.5 2.5 0 0 1 21.5 7V19A2.5 2.5 0 0 1 19 21.5H5A2.5 2.5 0 0 1 2.5 19V7A2.5 2.5 0 0 1 5 4.5Z', 'M2.5 10H21.5', 'M7.5 2.25V6.25M16.5 2.25V6.25'] },
  plans: { viewBox: '109.3 36 24 24', paths: ['M121.3 38.6L131 43.6L121.3 48.6L111.6 43.6Z', 'M111.6 48.3L121.3 53.3L131 48.3', 'M111.6 52.8L121.3 57.8L131 52.8'] },
  progress: { viewBox: '170.6 36 24 24', paths: ['M175.017 56.6667V48M182.6 56.6667V40.4167M190.183 56.6667V51.25'] },
  you: { viewBox: '231.9 36 24 24', paths: ['M248.233 43.6667C248.233 46.0599 246.293 48 243.9 48C241.507 48 239.567 46.0599 239.567 43.6667C239.567 41.2734 241.507 39.3333 243.9 39.3333C246.293 39.3333 248.233 41.2734 248.233 43.6667Z', 'M235.233 57.75C236.858 53.4167 240.108 51.25 243.9 51.25C247.692 51.25 250.942 53.4167 252.567 57.75'] },
};

export function TabIcon({ name, color, focused }: { name: keyof typeof icons; color: ColorValue; focused: boolean }) {
  const { viewBox, paths } = icons[name];
  return (
    <Svg width={24} height={24} viewBox={viewBox} fill="none" opacity={focused ? 1 : 0.6}>
      {paths.map(d => <Path key={d} d={d} stroke={color} strokeWidth={focused ? 2.6 : 1.95} strokeLinecap="round" strokeLinejoin="round" />)}
    </Svg>
  );
}

type IndicatorProps = Parameters<NonNullable<MaterialTopTabNavigationOptions['tabBarIndicator']>>[0];

const BLOB = 48;

/** The circle behind the active icon. It tracks the pager, so it follows swipes and stretches between tabs. */
export function TabBlob({ state, position, getTabWidth, direction, color }:
  Pick<IndicatorProps, 'state' | 'position' | 'getTabWidth' | 'direction'> & { color: ColorValue }) {
  const reduceMotion = useReducedMotion();
  const centers: number[] = [];
  let edge = 0;
  for (let index = 0; index < state.routes.length; index++) {
    const width = getTabWidth(index);
    centers.push(edge + width / 2 - BLOB / 2);
    edge += width;
  }
  const stops = centers.map((_, index) => index);
  const halfStops = Array.from({ length: stops.length * 2 - 1 }, (_, index) => index / 2);
  const stretch = (between: number) => position.interpolate({
    inputRange: halfStops,
    outputRange: halfStops.map(stop => Number.isInteger(stop) || reduceMotion ? 1 : between),
    extrapolate: 'clamp',
  });
  const translateX = position.interpolate({
    inputRange: stops,
    outputRange: centers.map(center => direction === 'rtl' ? -center : center),
    extrapolate: 'clamp',
  });
  return <Animated.View style={[styles.blob, { backgroundColor: color,
    transform: [{ translateX }, { scaleX: stretch(1.5) }, { scaleY: stretch(0.8) }] }]} />;
}

const styles = StyleSheet.create({
  blob: { position: 'absolute', start: 0, top: 8, width: BLOB, height: BLOB, borderRadius: BLOB / 2 },
});
