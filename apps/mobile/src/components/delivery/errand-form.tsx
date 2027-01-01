import { ANY_SHOP, DELIVERY_PAYER_LABEL, type DeliveryPayer, type DeliveryTask, draftOf, EMPTY_PLACE, ERRAND_LABEL, ERRAND_TEXT, ERRAND_TYPES, type ErrandQuote, type ErrandType, hasText, type OrderPayment, parseLira, type PlaceDraft, placeOf, type SavedAddress } from '@dari/contracts';
import { dayAndClock, money, number } from '@dari/contracts/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/icons';
import { Button, Card, ErrorText, Input, Segments, T } from '@/components/ui';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { ERRAND_ICON } from '@/lib/errands';
import { haptic } from '@/lib/haptics';
import { newId } from '@/lib/pos/ids';
import { useAction } from '@/lib/use-action';
import { useSettled } from '@/lib/use-settled';
import { colors, fonts, radius, space } from '@/theme';
import { PlaceField } from './place-field';
import { WhenField } from './when-field';

const QUOTE_MS = 350;

interface Props {
  type: ErrandType;
  onType(type: ErrandType): void;
  /** «اطلب منه مع مندوب داري» on a shop's page. */
  shop: PlaceDraft | null;
  addresses: SavedAddress[];
  onSent(task: DeliveryTask): void;
}

/** What to bring, from where, to whom and when; the price shows before anything is sent. */
export function ErrandForm({ type, onType, shop, addresses, onSent }: Props) {
  const [item, setItem] = useState('');
  const [anyShop, setAnyShop] = useState(!shop);
  const [from, setFrom] = useState(shop ?? EMPTY_PLACE);
  const [to, setTo] = useState(() => {
    const home = addresses.find((a) => a.isDefault);
    return home ? draftOf(home.place) : EMPTY_PLACE;
  });
  const [notes, setNotes] = useState('');
  const [budgetText, setBudgetText] = useState('');
  const [payment, setPayment] = useState<OrderPayment>('cash');
  const [payer, setPayer] = useState<DeliveryPayer>('sender');
  const [when, setWhen] = useState<string | null>(null);
  const [key] = useState(newId);
  const { busy, error, setError, run } = useAction();

  const buying = type === 'buy_for_me';
  const budget = parseLira(budgetText) ?? 0;
  const pickup = buying && anyShop ? { ...EMPTY_PLACE, text: ANY_SHOP } : from;
  const points = JSON.stringify({ ...(pickup.location && { pickup: pickup.location }), ...(to.location && { dropoff: to.location }) });
  const settled = useSettled(points, QUOTE_MS);
  const price = useQuery({
    queryKey: ['/deliveries/quote', settled],
    queryFn: () => api.post<ErrandQuote>('/deliveries/quote', { citySlug: config.city, ...(JSON.parse(settled) as object) }),
    placeholderData: keepPreviousData,
  });
  // Back from topping up the wallet, or after a while on another tab.
  const { refetch } = price;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  const q = price.data;
  const pricing = points !== settled || price.isPlaceholderData;
  const hold = (q?.fee ?? 0) + (buying ? budget : 0);
  const short = payment === 'wallet' && !!q && q.walletBalance < hold;
  const missing = item.trim().length < 2 ? ERRAND_TEXT[type].ask : !hasText(pickup) ? 'حدد مكان الاستلام' : !hasText(to) ? 'حدد مكان التسليم' : buying && budget <= 0 ? 'حدد أعلى مبلغ للشراء' : null;

  const send = () => {
    if (missing) return setError(missing);
    void run(async () => {
      const task = await api.post<DeliveryTask>('/deliveries', {
        citySlug: config.city,
        type,
        pickup: placeOf(pickup),
        dropoff: placeOf(to),
        itemDescription: item.trim(),
        ...(notes.trim() && { notes: notes.trim() }),
        ...(when && { scheduledFor: when }),
        payment,
        ...(!buying && payment === 'cash' && { payer }),
        ...(buying && { budget }),
        key,
      });
      haptic.success();
      onSent(task);
    });
  };

  return (
    <View style={{ gap: space(4) }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="ماذا تريد" style={{ flexDirection: 'row', gap: 8 }}>
        {ERRAND_TYPES.map((t) => {
          const on = t === type;
          return (
            <Pressable
              key={t}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => {
                haptic.select();
                onType(t);
              }}
              style={{ flex: 1, minHeight: 92, alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8, borderRadius: radius.card, borderWidth: 2, borderColor: on ? colors.gold : colors.sand, backgroundColor: on ? '#EBD59640' : colors.white }}
            >
              <Icon name={ERRAND_ICON[t]} size={28} color={colors.goldDeep} />
              <T style={{ fontFamily: fonts.bold, fontSize: 15, lineHeight: 22, color: colors.navy, textAlign: 'center' }}>{ERRAND_LABEL[t]}</T>
            </Pressable>
          );
        })}
      </View>

      <Card style={{ gap: space(5) }}>
        <Input label={ERRAND_TEXT[type].ask} placeholder={ERRAND_TEXT[type].example} value={item} onChangeText={setItem} multiline maxLength={500} />
        {buying && (
          <View style={{ gap: space(2) }}>
            <T variant="label" style={{ fontSize: 14 }}>من أين نشتريه؟</T>
            <Segments label="من أين نشتريه" value={anyShop ? 'any' : 'one'} options={[['any', ANY_SHOP], ['one', 'محل أحدده']]} onChange={(v) => setAnyShop(v === 'any')} />
          </View>
        )}
        {!(buying && anyShop) && <PlaceField label={buying ? 'المحل' : 'نستلمه من'} placeholder={buying ? 'اكتب اسم المحل' : 'اسم المكان، أو الحي والشارع'} value={from} onChange={setFrom} addresses={buying ? [] : addresses} phoneLabel={buying ? undefined : 'هاتف من يسلّمه للمندوب'} />}
        <PlaceField label="نوصله إلى" placeholder="الحي، الشارع، أقرب معلم" value={to} onChange={setTo} addresses={addresses} canSave phoneLabel={buying ? undefined : 'هاتف المستلم'} />
        <View style={{ gap: space(2) }}>
          <T variant="label" style={{ fontSize: 14 }}>متى؟</T>
          <WhenField value={when} onChange={setWhen} />
        </View>
      </Card>

      <Card style={{ gap: space(5) }}>
        {buying && (
          <View style={{ gap: 6 }}>
            <Input label="أعلى مبلغ للشراء (ل.س)" keyboardType="decimal-pad" maxLength={12} value={budgetText} onChangeText={setBudgetText} />
            <T variant="muted">لا يشتري المندوب بأكثر منه قبل موافقتك.{q ? ` حتى ${money(q.maxBudget)}.` : ''}</T>
          </View>
        )}
        <Segments label="طريقة الدفع" value={payment} options={[['cash', 'نقداً'], ['wallet', 'محفظة داري']]} onChange={setPayment} />
        {payment === 'wallet' ? (
          q && (
            <View style={{ gap: space(2), alignItems: 'flex-start' }}>
              <T variant="muted" style={short ? { color: colors.danger } : undefined}>
                {short ? `رصيدك ${money(q.walletBalance)} والمطلوب ${money(hold)}.` : `نحجز ${money(hold)} من رصيدك (${money(q.walletBalance)})${buying ? ' ويعود ما لم يُصرف' : ''}.`}
              </T>
              {short && <Button small variant="secondary" title="اشحن محفظتك" onPress={() => router.push('/wallet')} />}
            </View>
          )
        ) : buying ? (
          <T variant="muted">تدفع للمندوب عند التسليم ثمن الفاتورة مع أجرة التوصيل.</T>
        ) : (
          <View style={{ gap: space(2) }}>
            <T variant="label" style={{ fontSize: 14 }}>من يدفع الأجرة؟</T>
            <Segments label="من يدفع الأجرة" value={payer} options={[['sender', DELIVERY_PAYER_LABEL.sender], ['recipient', DELIVERY_PAYER_LABEL.recipient]]} onChange={setPayer} />
          </View>
        )}
        <Input label="ملاحظة للمندوب (اختياري)" placeholder="الطابق الثالث، اتصل قبل الوصول…" value={notes} onChangeText={setNotes} maxLength={500} />

        {q ? (
          <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors.ivory, borderRadius: radius.tile, padding: space(4), gap: 4, opacity: pricing ? 0.6 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T variant="label">أجرة التوصيل</T>
              <T style={{ fontFamily: fonts.bold, fontSize: 24, lineHeight: 36, color: colors.navy }}>{money(q.fee)}</T>
            </View>
            <T variant="muted">
              {q.distanceKm !== null ? `المسافة ${number(q.distanceKm)} كم. ` : 'حدّد المكانين على الخريطة لتُحسب المسافة بدقة. '}
              {when ? `يصلك المندوب ${dayAndClock(when)}.` : q.nearby > 0 ? `مندوبون متاحون الآن: ${number(q.nearby)}.` : 'لا مندوب متصلاً الآن: أرسل طلبك ونواصل البحث، أو احجزه لموعد.'}
            </T>
          </View>
        ) : (
          price.isError && (
            <View style={{ gap: space(2) }}>
              <ErrorText message="تعذّر حساب الأجرة. تحقق من الإنترنت." />
              <Button small variant="secondary" title="إعادة المحاولة" onPress={() => void refetch()} />
            </View>
          )
        )}
        {q && !q.deliverable && <ErrorText message={`المسافة أكبر من نطاق التوصيل (${number(q.maxKm)} كم)`} />}
        <ErrorText message={error} />
        <Button title={pricing ? 'نحسب الأجرة…' : when ? 'احجز الموعد' : 'اطلب المندوب'} loading={busy} disabled={!q || pricing || !q.deliverable || short} onPress={send} />
      </Card>
    </View>
  );
}
