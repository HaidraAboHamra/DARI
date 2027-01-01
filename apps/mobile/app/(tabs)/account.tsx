import { BUSINESS_ROLE_LABEL, hasPlatformPermission, isStaff, type LoyaltySettings, type Membership, PLATFORM_ROLE_LABEL } from '@dari/contracts';
import { router } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ServiceTile } from '@/components/brand';
import { Icon } from '@/components/icons';
import { Badge, Button, Card, Empty, Screen, Section, styles, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

const LINKS = [
  { href: '/wallet', label: 'محفظة داري' },
  { href: '/delivery', label: 'اطلب أي شيء: توصيلاتي' },
  { href: '/addresses', label: 'عناويني' },
  { href: '/go', label: 'مشاويري (داري GO)' },
  { href: '/drive', label: 'داري GO للسائقين' },
  { href: '/notifications', label: 'الإشعارات' },
  { href: '/bookings', label: 'حجوزاتي' },
  { href: '/tickets', label: 'تذاكري' },
  { href: '/services', label: 'طلبات الخدمات' },
  { href: '/favorites', label: 'المفضلة' },
  { href: '/security', label: 'الدخول والأمان' },
  { href: '/privacy', label: 'بياناتي وخصوصيتي' },
];

export default function Account() {
  const { user, logout } = useAuth();
  const memberships = useApi<Membership[]>(user ? '/me/businesses' : null);
  const loyalty = useApi<LoyaltySettings>('/loyalty/terms', undefined, { staleTime: 300_000 }).data;
  const links = [
    ...LINKS,
    ...(loyalty?.points.enabled || loyalty?.plus.enabled ? [{ href: '/rewards', label: 'نقاطي وداري بلس' }] : []),
    { href: '/courier', label: user && hasPlatformPermission(user, 'delivery.work') ? 'لوحة المندوب' : 'وصّل مع داري' },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ivory }}>
      <Screen>
        {!user ? (
          <Empty title="أهلاً بك في داري" hint="ادخل لتطلب وتتابع طلباتك.">
            <Button title="تسجيل الدخول" onPress={() => router.push('/login')} />
          </Empty>
        ) : (
          <>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <T variant="display">{user.name ?? 'حسابي'}</T>
                <T variant="muted">{user.phone}</T>
              </View>
              {user.role !== 'citizen' && <Badge label={PLATFORM_ROLE_LABEL[user.role]} tone="navy" />}
            </View>
            {isStaff(user) && (
              <Pressable onPress={() => router.push('/admin')} accessibilityRole="button" accessibilityLabel="لوحة الإدارة" style={({ pressed }) => [styles.night, styles.row, { gap: 14, opacity: pressed ? 0.9 : 1 }]}>
                <View style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="shield" size={24} color={colors.navy} />
                </View>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: fonts.display, fontSize: 20, lineHeight: 30, color: colors.ivory }}>لوحة الإدارة</T>
                  <T variant="small" style={{ color: '#F6F0E0B3' }}>التجار، الاشتراكات، المستخدمون، المالية — حسب صلاحياتك</T>
                </View>
                <Icon name="chevron" size={20} color={colors.champagne} />
              </Pressable>
            )}
            <Card style={{ padding: 0 }}>
              {links.map((l, i) => (
                <Pressable key={l.href} onPress={() => router.push(l.href as never)} style={{ padding: 16, borderTopWidth: i ? 1 : 0, borderTopColor: colors.sand }}>
                  <T variant="label">{l.label}</T>
                </Pressable>
              ))}
            </Card>
            {!!memberships.data?.length && (
              <Section title="أنشطتي التجارية — Merchant OS">
                {memberships.data.map((m) => (
                  <Card key={m.business.id} onPress={() => router.push(`/merchant/${m.business.id}`)} style={[styles.row, { gap: 12 }] as never}>
                    <ServiceTile vertical={m.business.vertical} size={44} />
                    <T variant="label" style={{ flex: 1 }}>{m.business.name}</T>
                    <Badge label={BUSINESS_ROLE_LABEL[m.role]} />
                  </Card>
                ))}
              </Section>
            )}
            <Button
              title="تسجيل الخروج"
              variant="danger"
              onPress={() =>
                Alert.alert('تسجيل الخروج', 'هل تريد الخروج من حسابك؟', [
                  { text: 'إلغاء', style: 'cancel' },
                  { text: 'خروج', style: 'destructive', onPress: () => void logout() },
                ])
              }
            />
          </>
        )}
      </Screen>
    </SafeAreaView>
  );
}
