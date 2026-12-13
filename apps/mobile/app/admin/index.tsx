import { type AdminDashboard, PLATFORM_ROLE_LABEL } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Linking, View } from 'react-native';
import { webBase } from '@/components/city-map-view';
import { Hero, Kpi, KpiGrid, ModuleTile, Sparkbars, useCan } from '@/components/admin/kit';
import { Empty, Loading, Screen, Section, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/query';
import { space } from '@/theme';

const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat('ar-SY', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  );

/** The staff home: what needs attention now, the city's pulse, and the modules this role may open. */
export default function AdminHome() {
  const { user } = useAuth();
  const can = useCan();
  const q = useApi<AdminDashboard>('/admin/dashboard', undefined, { refetchInterval: 60_000 });
  const d = q.data;
  const go = (href: string) => (href.startsWith('web:') ? void Linking.openURL(`${webBase()}${href.slice(4)}`) : router.push(href as never));

  if (q.isLoading) return <Loading />;
  if (!d) return <Empty title="تعذّر تحميل اللوحة" hint="اسحب للأسفل للمحاولة مجدداً." />;

  const web = (path: string) => () => void Linking.openURL(`${webBase()}${path}`);
  const attention = [
    d.inbox.sos ? { label: '🚨 بلاغ طوارئ في مشوار', value: d.inbox.sos, href: 'web:/admin/rides' } : null,
    d.inbox.topups ? { label: 'طلبات شحن محفظة', value: d.inbox.topups, href: 'web:/admin/wallet' } : null,
    d.inbox.withdrawals ? { label: 'طلبات سحب أرباح', value: d.inbox.withdrawals, href: 'web:/admin/wallet#withdrawals' } : null,
    d.inbox.drivers ? { label: 'سائقون بانتظار الاعتماد', value: d.inbox.drivers, href: 'web:/admin/rides' } : null,
    d.merchants?.pendingReview
      ? {
          label: 'منشآت بانتظار المراجعة',
          value: d.merchants.pendingReview,
          href: '/admin/merchants?status=pending_review',
        }
      : null,
    d.subscriptions?.pendingRequests
      ? {
          label: 'طلبات اشتراك بانتظار التفعيل',
          value: d.subscriptions.pendingRequests,
          href: '/admin/requests',
        }
      : null,
    d.subscriptions?.expiringSoon
      ? {
          label: 'اشتراكات تنتهي خلال 7 أيام',
          value: d.subscriptions.expiringSoon,
          href: '/admin/merchants',
        }
      : null,
  ].filter((a): a is { label: string; value: number; href: string } => a !== null);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Hero
        kicker={`${PLATFORM_ROLE_LABEL[d.role]} · سلمية`}
        title={`أهلاً ${user?.name ?? ''}`.trim()}
      >
        {d.orders ? (
          <>
            <View style={{ flexDirection: 'row', gap: space(3) }}>
              <Kpi tone="night" label="طلبات اليوم" value={number(d.orders.today)} />
              <Kpi
                tone="night"
                label="طلبات 7 أيام"
                value={number(d.orders.week)}
                hint={`قيمة ${money(d.orders.gmv7d)}`}
              />
            </View>
            <Sparkbars
              values={d.orders.perDay.map((p) => p.orders)}
              labels={[dayLabel(d.orders.perDay[0]!.day), 'اليوم']}
            />
          </>
        ) : (
          <T variant="small" style={{ color: '#F6F0E0B3' }}>
            صلاحياتك: {d.permissions.length} — تظهر هنا الأقسام المسموحة لدورك فقط.
          </T>
        )}
      </Hero>

      {attention.length > 0 && (
        <Section title="يحتاج انتباهك">
          <KpiGrid>
            {attention.map((a) => (
              <Kpi
                key={a.label}
                tone="alert"
                label={a.label}
                value={number(a.value)}
                hint="اضغط للمتابعة"
                onPress={() => go(a.href)}
              />
            ))}
          </KpiGrid>
        </Section>
      )}

      {(d.merchants || d.people || d.subscriptions || d.money) && (
        <Section title="المؤشرات">
          <KpiGrid>
            {d.merchants && (
              <Kpi
                label="منشآت فعّالة"
                value={number(d.merchants.active)}
                hint={`+${number(d.merchants.newThisWeek)} هذا الأسبوع`}
              />
            )}
            {d.merchants && <Kpi label="منشآت مشتركة" value={number(d.merchants.paying)} />}
            {d.subscriptions && (
              <Kpi label="إيراد الاشتراكات 30 يوماً" value={money(d.subscriptions.revenue30d)} />
            )}
            {d.money && (
              <Kpi
                label="في الصندوق"
                value={money(d.money.cashOnHand)}
                hint={`مستحق للفريق ${money(d.money.totalDue)}`}
              />
            )}
            {d.people && (
              <Kpi
                label="المستخدمون"
                value={number(d.people.users)}
                hint={`+${number(d.people.new7d)} خلال 7 أيام`}
              />
            )}
            {d.people && <Kpi label="فريق داري" value={number(d.people.staff)} />}
          </KpiGrid>
        </Section>
      )}

      <Section title="الأقسام">
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            rowGap: space(3),
          }}
        >
          {can('businesses.view') && (
            <ModuleTile
              icon="store"
              title="التجار والمنشآت"
              subtitle="بحث، مراجعة، باقات وخدمات"
              badge={d.merchants?.pendingReview}
              onPress={() => go('/admin/merchants')}
            />
          )}
          {can('subscriptions.view') && (
            <ModuleTile
              icon="card"
              title="طلبات الاشتراك"
              subtitle="تفعيل الباقات والخدمات بعد الدفع"
              badge={d.subscriptions?.pendingRequests}
              onPress={() => go('/admin/requests')}
            />
          )}
          {can('users.view') && (
            <ModuleTile
              icon="users"
              title="الموظفون والصلاحيات"
              subtitle={can('users.roles') ? 'حدد صلاحيات كل موظف بدقة' : 'البحث عن مستخدم'}
              onPress={() => go('/admin/users')}
            />
          )}
          {can('wallet.view') && (
            <ModuleTile icon="card" title="المحافظ والسحب" subtitle="الشحن، سحب الأرباح والعمولات" badge={(d.inbox.topups ?? 0) + (d.inbox.withdrawals ?? 0) || undefined} onPress={web('/admin/wallet')} />
          )}
          {can('rides.view') && (
            <ModuleTile icon="car" title="داري GO" subtitle="السائقون والمشاوير والطوارئ" badge={(d.inbox.drivers ?? 0) + (d.inbox.sos ?? 0) || undefined} onPress={web('/admin/rides')} />
          )}
          {can('marketing.manage') && (
            <ModuleTile icon="spark" title="الإعلانات والدعوات" subtitle="بانرات التطبيق وادعُ صديقاً" onPress={web('/admin/marketing')} />
          )}
          {can('finance.view') && (
            <ModuleTile
              icon="receipt"
              title="المالية"
              subtitle="الدخل والمصاريف والصندوق"
              onPress={() => go('/admin/finance')}
            />
          )}
          {can('insights.view') && (
            <ModuleTile
              icon="chart"
              title="ذكاء المدينة"
              subtitle="ماذا يبحث الناس ولا يجدونه"
              onPress={() => go('/admin/insights')}
            />
          )}
          {can('audit.view') && (
            <ModuleTile
              icon="shield"
              title="سجل العمليات"
              subtitle="من فعل ماذا ومتى"
              onPress={() => go('/admin/audit')}
            />
          )}
          {can('delivery.work') && (
            <ModuleTile
              icon="bike"
              title="لوحة التوصيل"
              subtitle="المهام والمندوبون"
              onPress={() => go('/courier')}
            />
          )}
        </View>
      </Section>
    </Screen>
  );
}
