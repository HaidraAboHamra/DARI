import { Platform, View } from 'react-native';
import { Tabs } from 'expo-router/tabs';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, fonts } from '@/theme';

function Icon({ d, color, circle }: { d: string; color: string; circle?: boolean }) {
  const active = color === colors.goldDeep;
  return (
    <View
      style={{
        width: 56,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? '#EBD59666' : 'transparent',
      }}
    >
      <Svg
        width={24}
        height={24}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {circle && <Circle cx="12" cy="8" r="4" />}
        <Path d={d} />
      </Svg>
    </View>
  );
}

const ICONS = {
  index: 'M4 21V10a8 8 0 0 1 16 0v11M10 21v-5h4v5',
  food: 'M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 21V3c-2 1.5-3 4-3 7v3h3',
  explore: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20',
  orders: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  account: 'M4 21a8 8 0 0 1 16 0',
};

/**
 * Thumb-zone tabs (UX study P0-4): الرئيسية، الطعام (most frequent task)، الخريطة (the city map)، طلباتي، حسابي.
 * Every other service stays one tap away on the home grid.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
        tabBarItemStyle: { paddingTop: 4 },
        // Native tab bars size themselves around the safe area; the web preview needs room for Arabic descenders.
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.sand,
          ...(Platform.OS === 'web' && { height: 66, paddingBottom: 8 }),
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'الرئيسية',
          tabBarIcon: ({ focused }) => (
            <Icon d={ICONS.index} color={focused ? colors.goldDeep : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="food"
        options={{
          title: 'الطعام',
          tabBarIcon: ({ focused }) => (
            <Icon d={ICONS.food} color={focused ? colors.goldDeep : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: 'الخريطة',
          tabBarIcon: ({ focused }) => (
            <Icon d={ICONS.explore} color={focused ? colors.goldDeep : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'طلباتي',
          tabBarIcon: ({ focused }) => (
            <Icon d={ICONS.orders} color={focused ? colors.goldDeep : colors.muted} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'حسابي',
          tabBarIcon: ({ focused }) => (
            <Icon d={ICONS.account} circle color={focused ? colors.goldDeep : colors.muted} />
          ),
        }}
      />
    </Tabs>
  );
}
