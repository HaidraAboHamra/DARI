import { COURIER_CASH_MODE_LABEL, type CourierHome } from '@dari/contracts';
import { DELIVERY_TYPE_LABEL, money, number } from '@dari/contracts/i18n';
import { useEffect, useRef } from 'react';
import { Linking, View } from 'react-native';
import { Button, Empty, ErrorText, Section, styles, T } from '@/components/ui';
import { api } from '@/lib/api';
import { ring } from '@/lib/ring';
import { useAction } from '@/lib/use-action';
import { colors, fonts, space } from '@/theme';
import { OfferCard } from './offer-card';
import { TaskCard } from './task-card';
import { type Gps, useDuty } from './use-duty';

const GPS_HELP: Partial<Record<Gps, string>> = {
  asking: 'نحدد موقعك…',
  denied: 'الموقع مغلق لتطبيق داري. اسمح به من إعدادات الهاتف ثم أعد المحاولة: بلا موقعك لا نعرف الأقرب.',
  failed: 'تعذّر تحديد موقعك. تأكد من تشغيل الموقع في الهاتف ثم أعد المحاولة.',
};

/** The courier's shift on one screen: on or off, what is offered, and what he carries. */
export function CourierDesk({ home, onHome, reload }: { home: CourierHome; onHome(home: CourierHome): void; reload(): void }) {
  const c = home.courier?.status === 'approved' ? home.courier : null;
  const online = c?.online ?? false;
  const { busy, error, run } = useAction();
  const { gps, start } = useDuty(online || home.tasks.length > 0, (now) => void (now !== online && reload()));

  const heard = useRef(new Set<string>());
  useEffect(() => {
    const fresh = home.offers.find((o) => !heard.current.has(o.id));
    home.offers.forEach((o) => heard.current.add(o.id));
    if (fresh) void ring(`توصيلة جديدة: أجرتك ${money(fresh.earn)}`, `${DELIVERY_TYPE_LABEL[fresh.type]} من ${fresh.pickup.text}`);
  }, [home.offers]);

  const act = (path: string, body: object = {}) => void run(async () => onHome(await api.post<CourierHome>(path, body)));
  const answer = (id: string, take: boolean) =>
    void run(async () => {
      try {
        onHome(await api.post<CourierHome>(`/courier/offers/${id}/${take ? 'accept' : 'decline'}`, {}));
      } catch (err) {
        // It went to someone else or its time ended: take it off the screen.
        reload();
        throw err;
      }
    });

  return (
    <>
      {c && (
        <View style={[online ? styles.night : styles.card, { gap: space(4) }]}>
          <View>
            <T variant="title" style={online && { color: colors.ivory }}>{online ? 'أنت متصل' : 'أنت خارج الدوام'}</T>
            <T variant="muted" style={online && { color: '#F6F0E0CC' }}>{online ? 'أبقِ التطبيق مفتوحاً على الشاشة: تصلك أقرب التوصيلات هنا.' : 'ابدأ لتصلك التوصيلات القريبة منك.'}</T>
          </View>
          {GPS_HELP[gps] && <T style={{ color: online ? colors.champagne : gps === 'asking' ? colors.muted : colors.danger }}>{GPS_HELP[gps]}</T>}
          {gps === 'denied' && <Button small variant={online ? 'onNight' : 'secondary'} title="افتح إعدادات الهاتف" onPress={() => void Linking.openSettings()} />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              ['توصيلات اليوم', number(c.today.trips)],
              ['أجور اليوم', money(c.today.earned)],
              [c.balance < 0 ? 'عليك لداري' : 'رصيدك', money(Math.abs(c.balance))],
            ].map(([label, value]) => (
              <View key={label} style={{ flex: 1, alignItems: 'center', borderRadius: 16, paddingHorizontal: 4, paddingVertical: 10, backgroundColor: online ? '#FFFFFF1A' : colors.ivory }}>
                <T style={{ fontSize: 13, lineHeight: 20, textAlign: 'center', color: online ? '#F6F0E0CC' : colors.muted }}>{label}</T>
                <T style={{ fontFamily: fonts.bold, textAlign: 'center', color: online ? colors.ivory : colors.navy }}>{value}</T>
              </View>
            ))}
          </View>
          <T variant="small" style={online && { color: '#F6F0E0B3' }}>
            طلبات المحلات: {COURIER_CASH_MODE_LABEL[c.cashMode]}
            {c.cashMode === 'carry_cash' ? ` · تحمل حتى ${money(c.cashLimit)}` : ''}
            {c.rating !== null ? ` · تقييمك ${number(c.rating)} من 5` : ''}
          </T>
          {online ? <Button variant="onNight" title="إنهاء الدوام" loading={busy} onPress={() => act('/courier/online', { online: false })} /> : <Button title="ابدأ الدوام" loading={gps === 'asking'} onPress={() => void start()} />}
        </View>
      )}

      <ErrorText message={error} />
      {home.offers.map((o) => <OfferCard key={o.id} offer={o} busy={busy} onAnswer={(take) => answer(o.id, take)} onEnd={reload} />)}

      {home.tasks.length > 0 ? (
        <Section title={`معك الآن (${number(home.tasks.length)})`}>
          {home.tasks.map((t) => <TaskCard key={t.id} task={t} onChange={onHome} />)}
        </Section>
      ) : (
        online && home.offers.length === 0 && <Empty title="لا توصيلات لك الآن" hint="سيرنّ هاتفك عند أول توصيلة قريبة." />
      )}
    </>
  );
}
