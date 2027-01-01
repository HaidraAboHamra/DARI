import { isRideActive, type Ride, RIDE_CANCEL_REASONS, RIDE_HEADLINE, RIDE_PAYMENT_LABEL, RIDE_QUICK, RIDE_STAGE_LABEL, rideStage } from '@dari/contracts';
import { clock, dayAndClock, minutesText, money } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, View } from 'react-native';
import { Chat } from '@/components/delivery/chat';
import { LiveMap } from '@/components/live-map';
import { RatingCard } from '@/components/rating';
import { StageLine } from '@/components/stage-line';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { useSupportPhone } from '@/hooks/use-support-phone';
import { api } from '@/lib/api';
import { call, rideUrl } from '@/lib/links';
import { setApi } from '@/lib/query';
import { refreshRides } from '@/lib/rides';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space } from '@/theme';
import { DriverCard } from './driver-card';
import { SosButton } from './sos';

/** A ride from the search to the rating, for whoever asked for it. `asOf` is when the answer came. */
export function RideTracker({ ride: r, asOf, reload }: { ride: Ride; asOf: number; reload(): void }) {
  const path = `/rides/${r.id}`;
  const support = useSupportPhone();
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState<'chat' | 'cancel' | null>(null);
  useEffect(refreshRides, [r.status]);
  const act = (action: string, body: object) =>
    void run(async () => {
      await setApi(path, await api.post<Ride>(`${path}/${action}`, body));
      setOpen(null);
    });

  const live = isRideActive(r.status);
  const d = r.driver;
  const waiting = r.status === 'accepted' || r.status === 'arrived';
  const over = r.status === 'cancelled' || r.status === 'no_drivers';
  const mayCancel = waiting || r.status === 'searching' || r.status === 'scheduled';

  return (
    <View style={{ gap: space(3) }}>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {live && r.shareToken && (
          <View style={{ height: 280 }}>
            <LiveMap of="ride" token={r.shareToken} />
          </View>
        )}
        <View style={{ padding: space(4), gap: space(3) }} accessibilityLiveRegion="polite">
          <View>
            <T variant="title" style={{ fontSize: 22, lineHeight: 32, color: over ? colors.danger : colors.navy }}>{RIDE_HEADLINE[r.status]}</T>
            {live && !!r.etaMinutes && (
              <T variant="muted">
                يصل خلال <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{minutesText(r.etaMinutes)}</T> · نحو {clock(asOf + r.etaMinutes * 60_000)}
              </T>
            )}
            {r.status === 'scheduled' && r.scheduledAt && <T variant="muted">الموعد: <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{dayAndClock(r.scheduledAt)}</T>. نبحث عن سائق قبله بعشر دقائق ونُعلمك.</T>}
            {r.status === 'searching' && <T variant="muted">نعرضه على الأقرب إليك، ثم على من بعده. سيصلك إشعار فور القبول.</T>}
            {r.status === 'no_drivers' && <T variant="muted">السائقون القريبون مشغولون. أعد المحاولة بعد دقائق، أو اختر سيارة أخرى.</T>}
            {r.status === 'cancelled' && r.cancelReason && <T variant="muted">{r.cancelReason}</T>}
            {r.status === 'completed' && <T variant="muted">{r.payment === 'wallet' ? `دُفعت ${money(r.fare)} من محفظتك.` : `الأجرة ${money(r.fare)} نقداً.`}{r.change > 0 && ` وأضاف السائق الباقي ${money(r.change)} إلى محفظتك.`}</T>}
          </View>
          {live && <StageLine labels={RIDE_STAGE_LABEL} at={rideStage(r.status)} />}
        </View>
      </Card>

      {waiting && r.pin && (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <T variant="muted" style={{ flex: 1 }}>رمز البدء: قله للسائق <T style={{ fontFamily: fonts.bold, color: colors.navy }}>عند الركوب فقط</T></T>
          <T accessibilityLabel={`رمز البدء ${[...r.pin].join(' ')}`} style={{ fontFamily: fonts.bold, color: colors.navy, fontSize: 28, lineHeight: 42, letterSpacing: 6, writingDirection: 'ltr' }}>{r.pin}</T>
        </Card>
      )}

      {d && !over && (
        <Card style={{ gap: space(3) }}>
          <DriverCard driver={d} />
          {(live || !!d.phone) && (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {!!d.phone && <Button style={{ flex: 1 }} title="اتصال" onPress={() => call(d.phone)} />}
              {live && <Button style={{ flex: 1 }} variant="secondary" title={open === 'chat' ? 'إغلاق المراسلة' : 'مراسلة'} onPress={() => setOpen(open === 'chat' ? null : 'chat')} />}
            </View>
          )}
          {live && open === 'chat' && <Chat path={`${path}/messages`} quick={RIDE_QUICK.rider} />}
          {r.status === 'completed' && !!d.phone && <T variant="muted">نسيت شيئاً في السيارة؟ اتصل به خلال يوم من وصولك.</T>}
        </Card>
      )}

      {r.status === 'completed' && (r.myRating === null ? <RatingCard title={`كيف كان ${d?.name ?? 'السائق'}؟`} busy={busy} onRate={(stars, comment) => act('rate', { stars, ...(comment && { comment }) })} /> : <T variant="muted" style={{ textAlign: 'center' }}>قيّمت السائق {'★'.repeat(r.myRating)}</T>)}
      {live && d && <SosButton ride={r} onDone={reload} />}

      <Card style={{ gap: 8 }}>
        {[['من', r.pickup.text], ['إلى', r.dropoff.text], ['الأجرة', money(r.fare)], ['الدفع', RIDE_PAYMENT_LABEL[r.payment]], ...(r.note ? [['ملاحظتك', r.note]] : [])].map(([label, value]) => (
          <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 16 }}>
            <T variant="muted">{label}</T>
            <T style={{ flexShrink: 1, fontFamily: fonts.medium }}>{value}</T>
          </View>
        ))}
      </Card>

      <ErrorText message={error} />
      {!live && r.status !== 'scheduled' && <Button variant={over ? 'primary' : 'secondary'} title={over ? 'أعد المحاولة' : 'اطلب المشوار نفسه'} onPress={() => router.replace(`/go?again=${r.id}`)} />}
      {open === 'cancel' && (
        <Card style={{ gap: space(3) }}>
          <T variant="label">لماذا تلغي المشوار؟</T>
          {RIDE_CANCEL_REASONS.map((reason) => <Button key={reason} small variant="danger" title={reason} disabled={busy} onPress={() => act('cancel', { reason })} />)}
          <Button small variant="ghost" title="لا، أكمل المشوار" onPress={() => setOpen(null)} />
        </Card>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
        {live && d && r.shareToken && <Button small variant="secondary" title="شارك رحلتك مع أهلك" onPress={() => void Share.share({ message: `تابع رحلتي: ${rideUrl(r.shareToken!)}` })} />}
        {support && <Button small variant="secondary" title="اتصل بدعم داري" onPress={() => call(support)} />}
        {mayCancel && open !== 'cancel' && <Button small variant="danger" title="إلغاء المشوار" onPress={() => setOpen('cancel')} />}
      </View>
    </View>
  );
}
