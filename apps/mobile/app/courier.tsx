import { COURIER_STATUS_LABEL, type CourierHome, type CourierStats, type DeliveryTask, type Page } from '@dari/contracts';
import { DELIVERY_TYPE_LABEL, money, number, percent } from '@dari/contracts/i18n';
import { Stack } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { CourierDesk } from '@/components/delivery/courier-desk';
import { JoinForm } from '@/components/delivery/join-form';
import { Button, Card, Empty, ErrorText, Loading, Screen, Section, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { setApi, useApi } from '@/lib/query';
import { useAction } from '@/lib/use-action';
import { colors, fonts } from '@/theme';

/** An offer waits half a minute: on duty the phone asks often enough to leave him most of it. */
const DUTY_MS = 5_000;
const IDLE_MS = 30_000;

/** A courier's shift; the way in for whoever wants to become one; and a shop's own people on an errand. */
export default function Courier() {
  const loggedIn = useRequireLogin();
  const q = useApi<CourierHome>(loggedIn ? '/courier' : null, undefined, { refetchInterval: (s) => (s.state.data?.courier?.online || s.state.data?.tasks.length ? DUTY_MS : IDLE_MS) });
  const home = q.data;
  const status = home?.courier?.status ?? null;
  const approved = status === 'approved';
  const board = useApi<Page<DeliveryTask>>(approved && home!.open > 0 ? '/deliveries/board' : null, { city: config.city, limit: 20 }, { refetchInterval: IDLE_MS });
  const stats = useApi<CourierStats>(approved ? '/deliveries/stats' : null, { days: 7 });
  const claim = useAction();
  const { refetch } = q;
  const reload = useCallback(() => void refetch(), [refetch]);
  const keep = (next: CourierHome) => void setApi('/courier', next);

  if (!home) return q.isError ? <Screen onRefresh={reload}><Empty title="تعذّر التحميل" hint="تحقق من الإنترنت ثم اسحب للأسفل." /></Screen> : <Loading />;
  const working = approved || home.tasks.length > 0;
  const waiting = approved && home.open > 0 ? (board.data?.items ?? []) : [];

  return (
    <Screen refreshing={q.isRefetching && !home.courier?.online} onRefresh={() => void Promise.all([refetch(), board.refetch(), stats.refetch()])}>
      <Stack.Screen options={{ title: working ? 'المندوب' : 'وصّل مع داري' }} />
      {working ? <CourierDesk home={home} onHome={keep} reload={reload} /> : <T variant="muted">اعمل في الوقت الذي يناسبك، وخذ أجرة كل توصيلة.</T>}

      {status === 'pending' && <Empty title="طلبك قيد المراجعة" hint="سيتصل بك فريق داري لتأكيد رقمك والاطلاع على أوراقك." />}
      {(status === 'rejected' || status === 'suspended') && <Empty title={`حسابك كمندوب ${COURIER_STATUS_LABEL[status]}`} hint={home.courier?.note ?? 'تواصل مع الدعم للتفاصيل.'} />}
      {(status === null || status === 'rejected') && home.tasks.length === 0 && <JoinForm again={status === 'rejected'} onSent={keep} />}

      {waiting.length > 0 && (
        <Section title={`متاحة للجميع (${number(waiting.length)})`}>
          <T variant="muted">لم يأخذها أحد قريب: من يسبق يوصلها.</T>
          <ErrorText message={claim.error} />
          {waiting.map((t) => (
            <Card key={t.id} style={{ gap: 6 }}>
              <T variant="label">{t.itemDescription ?? DELIVERY_TYPE_LABEL[t.type]}</T>
              <T variant="muted">{t.pickup.text} ← {t.dropoff.text}</T>
              <T>أجرة التوصيل {money(t.fee)}</T>
              <Button
                small
                title="آخذها"
                disabled={claim.busy}
                onPress={() =>
                  void claim.run(async () => {
                    await api.post(`/deliveries/${t.id}/claim`, {}).finally(() => void board.refetch());
                    await refetch();
                  })
                }
              />
            </Card>
          ))}
        </Section>
      )}

      {stats.data && stats.data.delivered + stats.data.failed > 0 && (
        <Section title="آخر ٧ أيام">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[
              ['أجورك', money(stats.data.earnings)],
              ['توصيلات', number(stats.data.delivered)],
              ['متوسط المدة', stats.data.averageMinutes === null ? '—' : `${number(stats.data.averageMinutes)} د`],
              ['نسبة النجاح', stats.data.successRate === null ? '—' : percent(stats.data.successRate)],
            ].map(([label, value]) => (
              <Card key={label} style={{ flexGrow: 1, flexBasis: '45%', gap: 2 }}>
                <T variant="muted">{label}</T>
                <T style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 30, color: colors.navy }}>{value}</T>
              </Card>
            ))}
          </View>
        </Section>
      )}
    </Screen>
  );
}
