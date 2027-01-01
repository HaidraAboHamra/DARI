import { carName, DRIVER_STATUS_LABEL, type DriverHome, type Page, type Ride, RIDE_STATUS_LABEL, VEHICLE_LABEL } from '@dari/contracts';
import { dayAndClock, money, timeAgo } from '@dari/contracts/i18n';
import { router, Stack } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { DriverDesk } from '@/components/rides/driver-desk';
import { DriverPlans } from '@/components/rides/driver-plans';
import { DriverJoinForm } from '@/components/rides/join-form';
import { Button, Card, Empty, Loading, Screen, Section, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { setApi, useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

/** On duty the phone asks often: the first driver to answer takes the trip. */
const DUTY_MS = 5_000;
const IDLE_MS = 30_000;
const PAST = { limit: 10 };

/** A driver's shift, and the way in for whoever wants to drive. */
export default function Drive() {
  const loggedIn = useRequireLogin();
  const q = useApi<DriverHome>(loggedIn ? '/driver' : null, undefined, { refetchInterval: (s) => (s.state.data?.driver?.online || s.state.data?.driver?.activeRide ? DUTY_MS : IDLE_MS) });
  const home = q.data;
  const d = home?.driver ?? null;
  const approved = d?.status === 'approved';
  const history = useApi<Page<Ride>>(approved ? '/driver/rides' : null, PAST);
  const { refetch } = q;
  const reload = useCallback(() => void refetch(), [refetch]);
  const keep = (next: DriverHome) => void setApi('/driver', next);

  if (!home) return q.isError ? <Screen onRefresh={reload}><Empty title="تعذّر التحميل" hint="تحقق من الإنترنت ثم اسحب للأسفل." /></Screen> : <Loading />;
  const past = history.data?.items.filter((r) => r.completedAt || r.cancelledAt) ?? [];

  return (
    <Screen refreshing={q.isRefetching && !d?.online} onRefresh={() => void Promise.all([refetch(), history.refetch()])}>
      <Stack.Screen options={{ title: approved ? 'السائق' : 'انقل الركاب مع داري' }} />
      <T variant="muted">{approved ? `${VEHICLE_LABEL[d.vehicle.type]}: ${carName(d.vehicle)}، اللوحة ${d.vehicle.plate}` : 'اعمل بسيارتك في الوقت الذي يناسبك. ترى الأجرة والوجهة قبل أن تقبل.'}</T>
      {approved && <DriverDesk home={home} driver={d} onHome={keep} reload={reload} />}
      {d?.status === 'pending' && <Empty title="طلبك قيد المراجعة" hint="سيتصل بك فريق داري ليرى رخصتك وأوراق السيارة." />}
      {(d?.status === 'rejected' || d?.status === 'suspended') && <Empty title={`حسابك كسائق ${DRIVER_STATUS_LABEL[d.status]}`} hint={d.note ?? 'تواصل مع الدعم للتفاصيل.'} />}
      {(!d || d.status === 'rejected') && <DriverJoinForm again={!!d} onSent={keep} />}

      {approved && home.plans.length > 0 && (
        <Section title="اشتراك السائق">
          {d.plan && d.planExpiresAt ? <Card><T>أنت مشترك حتى <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{dayAndClock(d.planExpiresAt)}</T>.</T></Card> : <DriverPlans plans={home.plans} onHome={keep} />}
        </Section>
      )}
      {past.length > 0 && (
        <Section title="آخر مشاويرك">
          <Card style={{ paddingVertical: 4 }}>
            {past.map((r, i) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.sand }}>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: fonts.medium, color: colors.navy }} numberOfLines={1}>{r.pickup.text} ← {r.dropoff.text}</T>
                  <T variant="small">{timeAgo(r.createdAt)} · {RIDE_STATUS_LABEL[r.status]}</T>
                </View>
                <T variant="label">{money(r.fare)}</T>
              </View>
            ))}
          </Card>
        </Section>
      )}
      <Button small variant="ghost" title="تريد توصيل الطلبات أيضاً؟ وصّل مع داري" onPress={() => router.push('/courier')} />
    </Screen>
  );
}
