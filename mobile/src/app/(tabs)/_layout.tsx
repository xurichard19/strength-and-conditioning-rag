import { TopTabs, type MaterialTopTabBarProps, type MaterialTopTabNavigationOptions } from 'expo-router/js-top-tabs';
import { StyleSheet } from 'react-native';

import GlassTabBar from '@/components/glass-tab-bar';
import { TabBlob, TabIcon } from '@/components/tab-bar-items';
import { TabDockContext } from '@/components/ui';
import { useApp } from '@/state/app-context';

// Icons only. tabBarLabel renders nothing, but the title still names each tab for screen readers.
const tab = (title: string, name: Parameters<typeof TabIcon>[0]['name']): MaterialTopTabNavigationOptions => ({
  title,
  tabBarIcon: ({ color, focused }) => <TabIcon name={name} color={color} focused={focused} />,
});

export default function TabsLayout() {
  const { colors } = useApp();
  return (
    <TabDockContext value={true}>
      <TopTabs tabBarPosition="bottom" keyboardDismissMode="on-drag" tabBar={(props: MaterialTopTabBarProps) => <GlassTabBar {...props} />} screenOptions={{
        swipeEnabled: true,
        lazy: false,
        tabBarShowIcon: true,
        tabBarLabel: () => null,
        tabBarActiveTintColor: colors.strongText,
        tabBarInactiveTintColor: colors.text,
        sceneStyle: { backgroundColor: colors.background },
        tabBarIndicator: ({ state, position, getTabWidth, direction }) => (
          <TabBlob state={state} position={position} getTabWidth={getTabWidth} direction={direction} color={colors.strong} />
        ),
        tabBarItemStyle: styles.item,
        tabBarStyle: styles.bar,
      }}>
        <TopTabs.Screen name="today" options={tab('Today', 'today')} />
        <TopTabs.Screen name="week" options={tab('Calendar', 'calendar')} />
        <TopTabs.Screen name="plans" options={tab('Plans', 'plans')} />
        <TopTabs.Screen name="progress" options={tab('Progress', 'progress')} />
        <TopTabs.Screen name="you" options={tab('You', 'you')} />
      </TopTabs>
    </TabDockContext>
  );
}

const styles = StyleSheet.create({
  bar: { height: 64, backgroundColor: 'transparent', elevation: 0, shadowOpacity: 0 },
  item: { minHeight: 64, padding: 0 },
});
