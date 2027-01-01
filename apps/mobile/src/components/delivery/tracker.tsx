import { COURIER_VEHICLE_LABEL, DELIVERY_FAIL_LABEL, DELIVERY_QUICK, DELIVERY_STAGE_LABEL, type DeliveryCourier, type DeliveryFailReason, deliveryHeadline, deliveryStage, type DeliveryStatus, type DeliveryTask, isLiveDelivery } from '@dari/contracts';
import { clock, dayAndClock, minutesText, money, number } from '@dari/contracts/i18n';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Linking, Pressable, Share, View } from 'react-native';
import { Icon } from '@/components/icons';
import { LiveMap } from '@/components/live-map';
import { Button, Card, ErrorText, Input, Loading, Stars, styles, T } from '@/components/ui';
import { useSupportPhone } from '@/hooks/use-support-phone';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { call, trackUrl } from '@/lib/links';
import { setApi, useApi } from '@/lib/query';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space } from '@/theme';
import { DeliveryChat } from './chat';

const POLL_MS = 8_000;

/** Four points from the search to the door. */
function StageLine({ status }: { status: DeliveryStatus }) {
  const at = deliveryStage(status);
  return (
    <View accessibilityLabel={`مراحل التوصيل: ${DELIVERY_STAGE_LABEL[at]}`} style={{ flexDirection: 'row', gap: 6 }}>
      {DELIVERY_STAGE_LABEL.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 6 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: i <= at ? colors.gold : colors.sand }} />
          <T style={{ fontSize: 13, lineHeight: 19, textAlign: 'center', color: i === at ? colors.navy : colors.muted, fontFamily: i === at ? fonts.bold : fonts.regular }}>{label}</T>
        </View>
      ))}
    </View>
  );
}

/** Who is bringing it. */
function CourierLine({ courier: c }: { courier: DeliveryCourier }) {
  return (
    <View style={[styles.row, { gap: 12 }]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, overflow: 'hidden', backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
        {c.photoUrl ? <Image source={{ uri: c.photoUrl }} style={{ width: 56, height: 56 }} contentFit="cover" /> : <Icon name={c.vehicle === 'car' ? 'car' : 'bike'} size={28} color={colors.champagne} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="label" style={{ fontSize: 17 }}>{c.name}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}>
          {c.rating !== null && <Stars value={c.rating} />}
          {c.trips > 0 && <T variant="small">{number(c.trips)} توصيلة</T>}
          {c.vehicle && <T variant="small">{COURIER_VEHICLE_LABEL[c.vehicle]}</T>}
          {c.plate && <T variant="small">اللوحة {c.plate}</T>}
        </View>
      </View>
    </View>
  );
}

function Rating({ busy, onRate }: { busy: boolean; onRate(stars: number, comment: string): void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <Card style={{ gap: space(3) }}>
      <T variant="label" style={{ fontSize: 17, textAlign: 'center' }}>كيف كان المندوب؟</T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', justifyContent: 'center' }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityState={{ checked: stars === n }}
            accessibilityLabel={`${n} من 5`}
            onPress={() => {
              haptic.select();
              setStars(n);
            }}
            style={{ width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="star" size={34} color={n <= stars ? colors.gold : colors.sand} />
          </Pressable>
        ))}
      </View>
      {stars > 0 && (
        <>
          <Input accessibilityLabel="تعليق" placeholder="تعليق (اختياري)" maxLength={300} value={comment} onChangeText={setComment} />
          <Button title="أرسل التقييم" loading={busy} onPress={() => onRate(stars, comment.trim())} />
        </>
      )}
    </Card>
  );
}

/**
 * A delivery from the search to the rating, for whoever is waiting for it: where the courier is,
 * when he arrives, what to hand him, and how to reach him.
 */
export function DeliveryTracker({ id, inOrder = false }: { id: string; inOrder?: boolean }) {
  const path = `/deliveries/${id}`;
  const q = useApi<DeliveryTask>(path, undefined, { refetchInterval: (s) => (s.state.data && !isLiveDelivery(s.state.data.status) ? false : POLL_MS) });
  const support = useSupportPhone();
  const { busy, error, run } = useAction();
  const [chat, setChat] = useState(false);
  const t = q.data;
  if (!t) return q.isError ? <ErrorText message="تعذّر فتح التوصيلة. اسحب الشاشة للأسفل لإعادة المحاولة." /> : <Loading />;
  const act = (action: string, body: object = {}) => void run(async () => setApi(path, await api.post<DeliveryTask>(`${path}/${action}`, body)));
  const live = isLiveDelivery(t.status);
  const ahead = t.scheduledFor !== null && t.status === 'requested';
  const lost = t.status === 'failed' || t.status === 'cancelled';

  return (
    <View style={{ gap: space(3) }}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {live && !ahead && t.trackToken && (
          <View style={{ height: 260 }}>
            <LiveMap of="delivery" token={t.trackToken} />
          </View>
        )}
        <View style={{ padding: space(4), gap: space(3) }} accessibilityLiveRegion="polite">
          <View>
            <T variant="title" style={{ fontSize: 22, lineHeight: 32, color: lost ? colors.danger : colors.navy }}>{deliveryHeadline(t)}</T>
            {ahead ? (
              <T variant="muted">الموعد: {dayAndClock(t.scheduledFor!)}</T>
            ) : (
              live && !!t.etaMinutes && (
                <T variant="muted">
                  يصل خلال <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{minutesText(t.etaMinutes)}</T> · نحو {clock(q.dataUpdatedAt + t.etaMinutes * 60_000)}
                </T>
              )
            )}
            {t.status === 'delivered' && t.completedAt && <T variant="muted">وصلت {dayAndClock(t.completedAt)}</T>}
            {t.status === 'failed' && <T variant="muted">{DELIVERY_FAIL_LABEL[t.failReason as DeliveryFailReason] ?? ''}{t.pickedUpAt ? '. سيتواصل معك فريق داري.' : '. لم يُؤخذ منك أي مبلغ.'}</T>}
            {t.status === 'cancelled' && t.cancelReason && <T variant="muted">{t.cancelReason}</T>}
          </View>
          {live && t.provider === 'dari' && <StageLine status={t.status} />}
          {t.status === 'requested' && t.provider === 'dari' && !ahead && <T variant="muted">نعرضها على الأقرب، فإن اعتذر ننتقل إلى من بعده. سيصلك إشعار فور القبول.</T>}
        </View>
      </Card>

      {t.receipt?.pending && (
        <Card style={{ gap: space(3), borderWidth: 2, borderColor: colors.gold }}>
          <T variant="label" style={{ fontSize: 17 }}>المبلغ أعلى مما اتفقنا عليه</T>
          <T>الفاتورة <T style={{ fontFamily: fonts.bold }}>{money(t.receipt.amount)}</T> وحدّك {money(t.budget ?? 0)}.</T>
          {t.receipt.url && <Button small variant="secondary" title="صورة الفاتورة" onPress={() => void Linking.openURL(t.receipt!.url!)} />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button style={{ flex: 1 }} title="موافق" disabled={busy} onPress={() => act('receipt', { approve: true })} />
            <Button style={{ flex: 1 }} variant="secondary" title="لا أوافق" disabled={busy} onPress={() => act('receipt', { approve: false })} />
          </View>
        </Card>
      )}

      {live && (t.needsCode || t.collect > 0) && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T variant="muted" style={{ flex: 1 }}>
            {t.needsCode ? 'رمز التسليم: أعطه للمندوب عند استلام الغرض فقط' : t.type === 'buy_for_me' && !t.receipt ? 'أجرة التوصيل نقداً، ويضاف إليها ثمن المشتريات' : 'جهّز للمندوب نقداً'}
          </T>
          <T style={{ fontFamily: fonts.bold, color: colors.navy, fontSize: 24, lineHeight: 36, letterSpacing: t.needsCode ? 4 : 0 }}>{t.needsCode ? t.code : money(t.collect)}</T>
        </Card>
      )}

      {t.courier && (
        <Card style={{ gap: space(3) }}>
          <CourierLine courier={t.courier} />
          {live && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {t.courier.phone && <Button style={{ flex: 1 }} title="اتصال" onPress={() => call(t.courier!.phone!)} />}
              <Button style={{ flex: 1 }} variant="secondary" title={chat ? 'إغلاق المراسلة' : 'مراسلة'} onPress={() => setChat(!chat)} />
            </View>
          )}
          {live && chat && <DeliveryChat taskId={t.id} quick={DELIVERY_QUICK.customer} />}
        </Card>
      )}

      {t.status === 'delivered' && t.courierId && t.provider === 'dari' && (t.rating === null ? <Rating busy={busy} onRate={(stars, comment) => act('rate', { stars, ...(comment && { comment }) })} /> : <T variant="muted" style={{ textAlign: 'center' }}>قيّمت المندوب {'★'.repeat(t.rating)}</T>)}

      <ErrorText message={error} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {live && t.trackToken && <Button small variant="secondary" title="شارك رابط التتبع" onPress={() => void Share.share({ message: `تابع التوصيلة: ${trackUrl(t.trackToken!)}` })} />}
        {support && <Button small variant="secondary" title="اتصل بدعم داري" onPress={() => call(support)} />}
        {!inOrder && (t.status === 'requested' || t.status === 'assigned') && <Button small variant="danger" title="إلغاء التوصيلة" disabled={busy} onPress={() => confirmAction('إلغاء التوصيلة؟', 'نوقف البحث ونعيد لك ما حُجز من محفظتك.', 'إلغاء التوصيلة', () => act('cancel'))} />}
      </View>
    </View>
  );
}
