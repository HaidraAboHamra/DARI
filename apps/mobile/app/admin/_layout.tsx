import { isStaff } from '@dari/contracts';
import { router, Stack } from 'expo-router';
import { View } from 'react-native';
import { Button, Empty, Loading } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { colors, fonts } from '@/theme';

/** Staff console. Every screen also checks its own permission; the API enforces the same matrix. */
export default function AdminLayout() {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  if (!user || !isStaff(user.role)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: colors.ivory }}>
        <Empty title="لوحة الإدارة لفريق داري فقط" hint="إن كنت من الفريق، اطلب من المدير العام منحك دوراً.">
          <Button title="رجوع" variant="secondary" onPress={() => router.back()} />
        </Empty>
      </View>
    );
  }
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.navy },
        headerTintColor: colors.champagne,
        headerTitleStyle: { fontFamily: fonts.display, color: colors.ivory },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.ivory },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="index" options={{ title: 'لوحة الإدارة' }} />
      <Stack.Screen name="merchants" options={{ title: 'التجار والمنشآت' }} />
      <Stack.Screen name="merchant/[id]" options={{ title: 'منشأة' }} />
      <Stack.Screen name="requests" options={{ title: 'طلبات الاشتراك' }} />
      <Stack.Screen name="users" options={{ title: 'المستخدمون والأدوار' }} />
      <Stack.Screen name="finance" options={{ title: 'المالية' }} />
      <Stack.Screen name="insights" options={{ title: 'ذكاء المدينة' }} />
      <Stack.Screen name="audit" options={{ title: 'سجل العمليات' }} />
    </Stack>
  );
}
