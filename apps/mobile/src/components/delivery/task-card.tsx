import { COURIER_FAIL_REASONS, COURIER_STEP_LABEL, courierButtons, type CourierHome, type CourierTask, DELIVERY_FAIL_LABEL, DELIVERY_QUICK, parseLira, type Place } from '@dari/contracts';
import { clock, DELIVERY_TYPE_LABEL, money, number } from '@dari/contracts/i18n';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Badge, Button, Card, ErrorText, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { call, routeTo } from '@/lib/links';
import { takePhoto, uploadPhoto } from '@/lib/photo';
import { useAction } from '@/lib/use-action';
import { colors, fonts, radius, space, touch } from '@/theme';
import { DeliveryChat } from './chat';

/** One delivery in hand: where to go now, what to pay or take, and the button that moves it on. */
export function TaskCard({ task: t, onChange }: { task: CourierTask; onChange(home: CourierHome): void }) {
  const { busy, error, run } = useAction();
  const [panel, setPanel] = useState<'chat' | 'fail' | null>(null);
  const [code, setCode] = useState('');
  const act = (action: string, body: () => object | Promise<object | null>) =>
    void run(async () => {
      const ready = await body();
      if (!ready) return;
      onChange(await api.post<CourierHome>(`/courier/tasks/${t.id}/${action}`, ready));
      haptic.success();
    });

  const held = t.status === 'picked_up';
  const atDoor = held && t.needsCode;
  const contact = t.shop?.phone ?? t.pickup.contactPhone ?? null;

  return (
    <Card style={{ gap: space(4) }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.goldDeep }}>{DELIVERY_TYPE_LABEL[t.type]} · {t.number}</T>
          {t.readyAt && !held && <T variant="muted">يجهز نحو {clock(t.readyAt)}</T>}
        </View>
        {t.earn > 0 && <Badge tone="success" label={`أجرتك ${money(t.earn)}`} />}
      </View>

      <Stop title="الاستلام" name={t.shop?.name} place={t.pickup} phone={contact} done={held}>
        {t.items.length > 0 ? t.items.map((i, n) => <T key={n}>{number(i.quantity)} × {i.name}{i.details && <T variant="muted"> ({i.details})</T>}</T>) : t.itemDescription && <T>{t.itemDescription}</T>}
        {t.notes && <T style={{ backgroundColor: '#EBD5964D', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>{t.notes}</T>}
        {!held && t.orderId && t.provider === 'dari' && <T>{t.payAtPickup > 0 ? <>ادفع للمحل <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{money(t.payAtPickup)}</T></> : 'لا تدفع شيئاً للمحل'}</T>}
      </Stop>

      {t.type === 'buy_for_me' && t.status === 'assigned' && <Bill task={t} busy={busy} onSave={(amount, photo) => act('receipt', async () => ({ amount, ...(photo && { url: await uploadPhoto(photo) }) }))} />}

      <Stop title="التسليم" name={t.customer.name} place={t.dropoff} phone={t.customer.phone} done={false}>
        {!t.customer.verified && <T style={{ color: colors.goldDeep }}>رقمه غير مؤكّد: اتصل به قبل الانطلاق.</T>}
        <T>{t.collect > 0 ? <>خذ منه <T style={{ fontFamily: fonts.bold, fontSize: 19, color: colors.navy }}>{money(t.collect)}</T> نقداً</> : 'مدفوع مسبقاً: لا تأخذ منه شيئاً'}</T>
      </Stop>

      {atDoor && (
        <View style={{ backgroundColor: colors.ivory, borderRadius: radius.tile, padding: space(4), gap: 4 }}>
          <Input label="رمز المستلم" keyboardType="number-pad" maxLength={4} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} style={{ textAlign: 'center', fontSize: 26, letterSpacing: 10, fontFamily: fonts.bold }} />
          <T variant="muted">أربعة أرقام عند الزبون. لا يُطلب قبل التسليم.</T>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() =>
              act('step', async () => {
                const photo = await takePhoto('camera');
                return photo && { step: 'delivered', proofUrl: await uploadPhoto(photo) };
              })
            }
            style={{ minHeight: touch, justifyContent: 'center' }}
          >
            <T style={{ fontFamily: fonts.bold, color: colors.goldDeep, textDecorationLine: 'underline' }}>لا يستطيع إعطاءك الرمز؟ التقط صورة التسليم</T>
          </Pressable>
        </View>
      )}

      <ErrorText message={error} />
      {courierButtons(t).map((step, i) => (
        <Button
          key={step}
          variant={i === 0 ? 'primary' : 'secondary'}
          title={step === 'delivered' && t.collect > 0 ? `قبضت ${money(t.collect)} وسلّمت` : COURIER_STEP_LABEL[step]}
          disabled={busy || (step === 'delivered' && atDoor && code.length !== 4)}
          onPress={() => act('step', () => ({ step, ...(step === 'delivered' && atDoor && { code }) }))}
        />
      ))}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small variant="secondary" title="مراسلة الزبون" onPress={() => setPanel(panel === 'chat' ? null : 'chat')} />
        {t.nextSteps.includes('failed') && <Button small variant="secondary" title="تعذّر التوصيل" onPress={() => setPanel(panel === 'fail' ? null : 'fail')} />}
        {!held && !t.receipt && <Button small variant="danger" title="أعتذر عنها" disabled={busy} onPress={() => confirmAction('الاعتذار عن هذه التوصيلة؟', 'سنبحث عن مندوب آخر.', 'أعتذر', () => act('drop', () => ({})))} />}
      </View>
      {panel === 'chat' && <DeliveryChat taskId={t.id} quick={DELIVERY_QUICK.courier} />}
      {panel === 'fail' &&
        COURIER_FAIL_REASONS[held ? 'picked_up' : 'assigned'].map((reason) => (
          <Button key={reason} small variant="danger" title={DELIVERY_FAIL_LABEL[reason]} disabled={busy} onPress={() => confirmAction('تأكيد تعذّر التوصيل؟', DELIVERY_FAIL_LABEL[reason], 'تأكيد', () => act('step', () => ({ step: 'failed', reason })))} />
        ))}
    </Card>
  );
}

function Stop({ title, name, place, phone, done, children }: { title: string; name?: string; place: Place; phone: string | null; done: boolean; children?: ReactNode }) {
  return (
    <View style={{ gap: 6, borderStartWidth: 4, borderStartColor: done ? colors.sand : colors.gold, paddingStart: 12, opacity: done ? 0.6 : 1 }}>
      <T variant="muted">{title}</T>
      {name && <T variant="label">{name}</T>}
      <T variant={name ? 'body' : 'label'}>{place.text}</T>
      {!done && (phone || place.location) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {phone && <Button small variant="secondary" title="اتصال" style={{ paddingHorizontal: 24 }} onPress={() => call(phone)} />}
          {place.location && <Button small variant="secondary" title="الطريق" style={{ paddingHorizontal: 24 }} onPress={() => routeTo(place.location!)} />}
        </View>
      )}
      {children}
    </View>
  );
}

/** What was bought: written before paying, so the customer can refuse a higher price in time. */
function Bill({ task: t, busy, onSave }: { task: CourierTask; busy: boolean; onSave(amount: number, photo: string | null): void }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const camera = useAction();
  const amount = parseLira(text) ?? 0;
  return (
    <View style={{ backgroundColor: colors.ivory, borderRadius: radius.tile, padding: space(4), gap: space(3) }}>
      {t.receipt ? (
        <T>الفاتورة <T style={{ fontFamily: fonts.bold }}>{money(t.receipt.amount)}</T>. {t.receipt.pending ? 'أعلى من الحد: ننتظر موافقة الزبون. لا تشترِ قبلها.' : 'يمكنك الآن استلام الغرض.'}</T>
      ) : (
        <T variant="muted">سجّل ثمن المشتريات قبل الدفع. حدّ الزبون {money(t.budget ?? 0)}، وما فوقه ينتظر موافقته.</T>
      )}
      <Input label="مبلغ الفاتورة (ل.س)" keyboardType="decimal-pad" maxLength={12} value={text} onChangeText={setText} />
      <Button small variant="secondary" title={photo ? 'التُقطت الصورة ✓' : 'صوّر الفاتورة'} onPress={() => void camera.run(async () => setPhoto((await takePhoto('camera')) ?? photo))} />
      <ErrorText message={camera.error} />
      <Button variant={t.receipt ? 'secondary' : 'primary'} title={t.receipt ? 'تعديل الفاتورة' : 'تسجيل الفاتورة'} disabled={busy || amount <= 0} onPress={() => onSave(amount, photo)} />
    </View>
  );
}
