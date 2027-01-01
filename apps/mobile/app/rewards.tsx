import { type LoyaltyOverview, POINT_KIND_LABEL, pointsValue } from '@dari/contracts';
import { dayName, money, number, timeAgo } from '@dari/contracts/i18n';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Icon } from '@/components/icons';
import { Button, Card, Check, Empty, ErrorText, Loading, Screen, Section, styles, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { newId } from '@/lib/pos/ids';
import { setApi, useApi } from '@/lib/query';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space } from '@/theme';

const PATH = '/loyalty';

/** Points earned by ordering, and «داري بلس»: a month of free deliveries. */
export default function Rewards() {
  const loggedIn = useRequireLogin();
  const q = useApi<LoyaltyOverview>(loggedIn ? PATH : null);
  const [renew, setRenew] = useState(true);
  const { busy, error, run } = useAction();
  const o = q.data;
  if (!o) return q.isError ? <Screen onRefresh={() => void q.refetch()}><Empty title="تعذّر التحميل" hint="تحقق من الإنترنت ثم اسحب للأسفل." /></Screen> : <Loading />;
  const act = (work: () => Promise<LoyaltyOverview>) =>
    void run(async () => {
      await setApi(PATH, await work());
      haptic.success();
    });
  const { points, plus } = o.settings;
  const benefits = [
    `توصيل مجاني ${plus.freeFrom > 0 ? `للطلبات من ${money(plus.freeFrom)}` : 'لكل طلب'}`,
    `نغطي حتى ${money(plus.maxPerOrder)} من كل توصيلة`,
    ...(points.enabled && plus.pointsTimes > 1 ? [`نقاطك مضروبة في ${number(plus.pointsTimes)}`] : []),
  ];

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Stack.Screen options={{ title: 'نقاطي وداري بلس' }} />
      {!points.enabled && !plus.enabled && !o.plus.until && !o.history.length && <Empty title="النقاط والاشتراك لم يبدآ بعد" hint="نعلمك هنا عند انطلاقهما." />}
      <ErrorText message={error} />

      {(points.enabled || o.points > 0) && (
        <Card style={{ gap: space(3) }}>
          <View style={[styles.row, { justifyContent: 'space-between', alignItems: 'flex-end' }]}>
            <View>
              <T variant="muted">نقاطك</T>
              <T variant="display" style={{ fontSize: 36, lineHeight: 50 }}>{number(o.points)}</T>
            </View>
            <T variant="muted">تساوي <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{money(o.value)}</T></T>
          </View>
          {points.enabled && (
            <>
              <T variant="muted">نقطة عن كل {money(points.earnEvery)} في طلباتك وتوصيلاتك ومشاويرك بعد اكتمالها.</T>
              {o.points >= points.minRedeem ? (
                <Button
                  title="حوّلها إلى رصيد في المحفظة"
                  loading={busy}
                  onPress={() => confirmAction('تحويل النقاط؟', `${number(o.points)} نقطة إلى ${money(pointsValue(o.points, o.settings))} في محفظتك.`, 'تحويل', () => act(() => api.post<LoyaltyOverview>(`${PATH}/redeem`, { points: o.points, key: newId() })))}
                />
              ) : (
                <T style={{ backgroundColor: colors.ivory, borderRadius: 16, padding: 14 }}>تحوّلها إلى رصيد عند {number(points.minRedeem)} نقطة. بقي {number(points.minRedeem - o.points)}.</T>
              )}
            </>
          )}
        </Card>
      )}

      {(plus.enabled || o.plus.until) && (
        <View style={[styles.night, { gap: space(3) }]}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <T variant="title" style={{ color: colors.champagne, fontSize: 24, lineHeight: 34 }}>داري بلس</T>
            {o.plus.until && <T style={{ color: colors.champagne, fontFamily: fonts.bold, fontSize: 14, borderWidth: 1, borderColor: '#EBD59699', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 2 }}>مشترك</T>}
          </View>
          {benefits.map((b) => (
            <View key={b} style={styles.row}>
              <Icon name="check" size={20} color={colors.champagne} />
              <T style={{ flex: 1, color: colors.ivory }}>{b}</T>
            </View>
          ))}
          {o.plus.until ? (
            <>
              <T style={{ color: '#F6F0E0CC' }}>مستمر حتى {dayName(o.plus.until)}.{o.plus.saved > 0 ? ` وفّرت حتى الآن ${money(o.plus.saved)}.` : ''}</T>
              <Check night label="يتجدد تلقائياً من محفظتي" value={o.plus.autoRenew} disabled={busy} onChange={(autoRenew) => act(() => api.request<LoyaltyOverview>(`${PATH}/plus`, { method: 'PATCH', body: { autoRenew } }))} />
            </>
          ) : (
            <>
              <Check night label="جدّده تلقائياً من محفظتي" value={renew} onChange={setRenew} />
              {o.walletBalance < plus.price && (
                <>
                  <T style={{ color: '#F6F0E0CC' }}>رصيدك {money(o.walletBalance)}. اشحن محفظتك لتشترك.</T>
                  <Button small variant="onNight" title="اشحن محفظتك" onPress={() => router.push('/wallet')} />
                </>
              )}
              <Button
                title={`اشترك: ${money(plus.price)} لـ ${number(plus.days)} يوماً`}
                loading={busy}
                disabled={o.walletBalance < plus.price}
                onPress={() => confirmAction('الاشتراك في داري بلس؟', `${money(plus.price)} من محفظتك.`, 'اشترك', () => act(() => api.post<LoyaltyOverview>(`${PATH}/plus`, { autoRenew: renew, key: newId() })))}
              />
            </>
          )}
        </View>
      )}

      {o.history.length > 0 && (
        <Section title="حركة النقاط">
          <Card style={{ padding: 0 }}>
            {o.history.map((e, i) => (
              <View key={e.id} style={[styles.row, { padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.sand }]}>
                <View style={{ flex: 1 }}>
                  <T variant="label">{POINT_KIND_LABEL[e.kind]} {e.memo && <T variant="muted">{e.memo}</T>}</T>
                  <T variant="small">{timeAgo(e.createdAt)}</T>
                </View>
                <T style={{ fontFamily: fonts.bold, color: e.points > 0 ? colors.success : colors.navy }}>{e.points > 0 ? '+' : '−'}{number(Math.abs(e.points))}</T>
              </View>
            ))}
          </Card>
        </Section>
      )}
    </Screen>
  );
}
