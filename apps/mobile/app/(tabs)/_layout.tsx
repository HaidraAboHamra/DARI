import { View } from 'react-native';
import { Tabs } from 'expo-router/tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon as Glyph } from '@/components/icons';
import { colors, fonts, shadow } from '@/theme';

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
  explore: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5L15 20l-6-2.5L3 20zM9 4v13.5M15 6.5V20',
  orders: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  account: 'M4 21a8 8 0 0 1 16 0',
};

/** «اطلب» stands above the bar: what the app is for, under the thumb. */
function OrderButton() {
  return (
    <View style={[{ width: 60, height: 60, borderRadius: 30, marginTop: -26, backgroundColor: colors.gold, borderWidth: 4, borderColor: colors.white, alignItems: 'center', justifyContent: 'center' }, shadow]}>
      <Glyph name="truck" size={28} color={colors.navy} strokeWidth={2} />
    </View>
  );
}

const icon = (d: string, circle?: boolean) => ({ focused }: { focused: boolean }) => <Icon d={d} circle={circle} color={focused ? colors.goldDeep : colors.muted} />;

/** The same five places as on the website: الرئيسية، الخريطة، اطلب، طلباتي، حسابي. Everything else is one tap away on the home screen. */
export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 22 },
        tabBarItemStyle: { paddingTop: 4 },
        // Taller than the usual bar: Arabic letters carry dots under the line.
        tabBarStyle: { backgroundColor: colors.white, borderTopColor: colors.sand, height: 70 + bottom, paddingBottom: 6 + bottom },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'الرئيسية', tabBarIcon: icon(ICONS.index) }} />
      <Tabs.Screen name="explore" options={{ title: 'الخريطة', tabBarIcon: icon(ICONS.explore) }} />
      <Tabs.Screen name="delivery" options={{ title: 'اطلب', tabBarIcon: () => <OrderButton /> }} />
      <Tabs.Screen name="orders" options={{ title: 'طلباتي', tabBarIcon: icon(ICONS.orders) }} />
      <Tabs.Screen name="account" options={{ title: 'حسابي', tabBarIcon: icon(ICONS.account, true) }} />
      <Tabs.Screen name="food" options={{ href: null }} />
    </Tabs>
  );
}
