import type { CourierOffer } from '@dari/contracts';
import { clock, DELIVERY_TYPE_LABEL, money, number } from '@dari/contracts/i18n';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Card, T } from '@/components/ui';
import { colors, fonts, space } from '@/theme';

/** A delivery waiting for this courier's answer. Everything he needs to decide, and the seconds left. */
export function OfferCard({ offer: o, busy, onAnswer, onEnd }: { offer: CourierOffer; busy: boolean; onAnswer(take: boolean): void; onEnd(): void }) {
  const [until] = useState(() => Date.now() + o.secondsLeft * 1000);
  const [left, setLeft] = useState(o.secondsLeft);
  useEffect(() => {
    const timer = setInterval(() => {
      const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLeft(s);
      if (s > 0) return;
      clearInterval(timer);
      onEnd();
    }, 500);
    return () => clearInterval(timer);
  }, [until, onEnd]);

  return (
    <Card style={{ gap: space(3), borderWidth: 2, borderColor: colors.gold }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.goldDeep }}>{DELIVERY_TYPE_LABEL[o.type]}</T>
          <T variant="label" style={{ fontSize: 18, lineHeight: 28 }}>{o.title}</T>
        </View>
        <View accessibilityRole="timer" accessibilityLabel={`بقي ${left} ثانية`} style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 4, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 30, color: colors.navy }}>{number(left)}</T>
        </View>
      </View>
      <View style={{ gap: 4 }}>
        <T><T variant="muted">من </T>{o.pickup.text}</T>
        {o.pickupKm !== null && <T><T variant="muted">يبعد عنك </T><Strong>{number(o.pickupKm)} كم</Strong></T>}
        <T><T variant="muted">إلى </T>{o.dropoff.text}</T>
        {o.tripKm !== null && <T><T variant="muted">الطريق </T><Strong>{number(o.tripKm)} كم</Strong></T>}
        {o.readyAt && Date.parse(o.readyAt) > until && <T variant="muted">يجهز نحو {clock(o.readyAt)}</T>}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 16, rowGap: 4 }}>
        <T>أجرتك <T style={{ fontFamily: fonts.bold, fontSize: 19, color: colors.success }}>{money(o.earn)}</T></T>
        {o.payAtPickup > 0 && <T>تدفع للمحل <Strong>{money(o.payAtPickup)}</Strong></T>}
        {o.budget !== null && <T>تشتري حتى <Strong>{money(o.budget)}</Strong></T>}
        {o.payment === 'wallet' ? <T variant="muted">مدفوع من المحفظة</T> : o.collect > 0 && <T>تقبض {o.budget !== null && 'ثمنها و'}<Strong>{money(o.collect)}</Strong></T>}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 2, height: 58 }} title="أقبل" disabled={busy || left === 0} onPress={() => onAnswer(true)} />
        <Button style={{ flex: 1, height: 58 }} title="أعتذر" variant="secondary" disabled={busy || left === 0} onPress={() => onAnswer(false)} />
      </View>
    </Card>
  );
}

const Strong = ({ children }: { children: React.ReactNode }) => <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{children}</T>;
