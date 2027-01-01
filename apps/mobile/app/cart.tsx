import { type BusinessDetail, cartItems, draftOf, EMPTY_PLACE, type FulfillmentType, hasText, type Order, type OrderPayment, type OrderQuote, type OrderQuoteRequest, type PlaceDraft, placeOf, type SavedAddress } from '@dari/contracts';
import { dayAndClock, money } from '@dari/contracts/i18n';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CartLines } from '@/components/cart/cart-lines';
import { Codes } from '@/components/cart/codes';
import { Totals } from '@/components/cart/totals';
import { Upsell } from '@/components/cart/upsell';
import { PlaceField } from '@/components/delivery/place-field';
import { WhenField } from '@/components/delivery/when-field';
import { Button, Card, Empty, ErrorText, Input, Screen, Segments, T } from '@/components/ui';
import { useAddresses } from '@/lib/addresses';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { haptic } from '@/lib/haptics';
import { type SavedLocation, UNNAMED_POINT, useLocation } from '@/lib/location';
import { newId } from '@/lib/pos/ids';
import { type CheckoutPrefs, loadCheckoutPrefs, saveCheckoutPrefs } from '@/lib/prefs';
import { useApi } from '@/lib/query';
import { useAction } from '@/lib/use-action';
import { useSettled } from '@/lib/use-settled';
import { colors, fonts, radius, space } from '@/theme';

const QUOTE_MS = 300;

/** Repeat orders need no typing: the main address, else the last one used, else where the phone is. */
function startingPlace(addresses: SavedAddress[], last: PlaceDraft | undefined, here: SavedLocation | null): PlaceDraft {
  const home = addresses.find((a) => a.isDefault);
  if (home) return draftOf(home.place);
  if (last) return last;
  return here ? { text: here.label === UNNAMED_POINT ? 'الموقع المحدد على الخريطة' : here.label, location: here.point, phone: '' } : EMPTY_PLACE;
}

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { cart, subtotal, clear } = useCart();
  const { location } = useLocation();
  const { addresses } = useAddresses();
  const [last, setLast] = useState<Partial<CheckoutPrefs>>({});
  const [chosen, setChosen] = useState<{ fulfillment?: FulfillmentType; to?: PlaceDraft }>({});
  const [when, setWhen] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [code, setCode] = useState('');
  const [payment, setPayment] = useState<OrderPayment>('cash');
  const { busy, error, setError, run } = useAction();
  useEffect(() => void loadCheckoutPrefs().then(setLast), []);
  // One key per checkout: a retry on a weak network never makes a second order.
  const key = useMemo(newId, [cart?.businessId]);
  const business = useApi<BusinessDetail>(cart ? `/businesses/by-slug/${encodeURIComponent(cart.businessSlug)}` : null);

  const delivery = (chosen.fulfillment ?? last.fulfillment ?? 'delivery') === 'delivery';
  const to = chosen.to ?? startingPlace(addresses, last.place, location);
  // The server prices the cart; the order goes out only with the price on the screen.
  const ask =
    cart &&
    JSON.stringify({
      businessId: cart.businessId,
      items: cartItems(cart),
      fulfillment: delivery ? 'delivery' : 'pickup',
      ...(delivery && to.location && { location: to.location }),
      ...(code && { couponCode: code }),
      ...(when && { scheduledFor: when }),
    } satisfies OrderQuoteRequest);
  const settled = useSettled(ask, QUOTE_MS);
  const price = useQuery({
    queryKey: ['/orders/quote', user?.id, settled],
    queryFn: () => api.post<OrderQuote>('/orders/quote', JSON.parse(settled!)),
    enabled: settled !== null,
    placeholderData: keepPreviousData,
  });
  // Back from topping up the wallet or from signing in.
  const { refetch } = price;
  useFocusEffect(
    useCallback(() => {
      if (settled) void refetch();
    }, [settled, refetch]),
  );

  if (!cart) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'السلة' }} />
        <Empty title="سلتك فارغة" hint="أضف ما تحتاجه من مطاعم سلمية ومحلاتها.">
          <Button title="تصفّح المطاعم" onPress={() => router.replace('/food')} />
        </Empty>
      </Screen>
    );
  }

  const q = price.data;
  const current = settled === ask && !!q && !price.isPlaceholderData;
  const minOrder = business.data?.minOrder ?? 0;
  const below = Math.max(0, minOrder - subtotal);
  const walletShort = payment === 'wallet' && q?.walletBalance != null && q.walletBalance < q.total;
  const closed = !!q && !q.isOpen && !when;
  const problem = current && !closed && !below ? q.problem?.message : null;
  const blocked = !!user && (!current || below > 0 || walletShort || !!q.problem);

  const submit = () => {
    if (!user) return router.push('/login');
    if (delivery && !hasText(to)) return setError('أدخل عنوان التوصيل');
    void run(async () => {
      const order = await api.post<Order>(
        '/orders',
        {
          businessId: cart.businessId,
          fulfillment: delivery ? 'delivery' : 'pickup',
          items: cartItems(cart),
          ...(delivery && { address: placeOf(to) }),
          ...(notes.trim() && { notes: notes.trim() }),
          ...(q?.coupon && { couponCode: q.coupon.code }),
          ...(when && { scheduledFor: when }),
          payment,
        },
        { 'idempotency-key': key },
      );
      saveCheckoutPrefs({ fulfillment: delivery ? 'delivery' : 'pickup', place: delivery ? to : last.place });
      haptic.success();
      clear();
      router.replace(`/orders/${order.id}`);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen options={{ title: 'السلة' }} />
      <Screen>
        <CartLines cart={cart} business={business.data} />
        {below > 0 && <Progress text={`أضف ${money(below)} للوصول إلى الحد الأدنى (${money(minOrder)})`} done={subtotal / minOrder} />}
        {!below && q?.addForFree != null && <Progress text={`أضف ${money(q.addForFree)} والتوصيل مجاني`} done={q.subtotal / (q.subtotal + q.addForFree)} />}
        <Upsell cart={cart} />

        <Card style={{ gap: space(5) }}>
          <Segments label="طريقة الاستلام" value={delivery ? 'delivery' : 'pickup'} options={[['delivery', 'توصيل'], ['pickup', 'أستلمه من المحل']]} onChange={(fulfillment) => setChosen({ ...chosen, fulfillment })} />
          {delivery && <PlaceField label="نوصله إلى" placeholder="الحي، الشارع، أقرب معلم" value={to} onChange={(next) => setChosen({ ...chosen, to: next })} addresses={addresses} canSave={!!user} />}
          {closed && (
            <View style={{ backgroundColor: '#EBD5964D', borderRadius: radius.tile, padding: space(4) }}>
              <T style={{ fontFamily: fonts.medium, color: colors.navy }}>المحل مغلق الآن{q.opensAt ? `، ويفتح ${dayAndClock(q.opensAt)}` : ''}. احجز طلبك لموعد لاحق.</T>
            </View>
          )}
          <WhenField value={when} onChange={setWhen} hours={q?.openingHours} />
          <Input label="ملاحظة للمحل (اختياري)" placeholder="بدون بصل، الطابق الثاني…" value={notes} onChangeText={setNotes} multiline maxLength={500} />
        </Card>

        <Card style={{ gap: space(4) }}>
          <Codes quote={q} code={code} checked={current} onCode={setCode} />
          <View style={{ opacity: current ? 1 : 0.6 }}>
            <Totals quote={q} subtotal={subtotal} delivery={delivery} pinned={!!to.location} later={!!when} />
          </View>
          <Segments label="طريقة الدفع" value={payment} options={[['cash', 'نقداً'], ['wallet', 'محفظة داري']]} onChange={setPayment} />
          {payment === 'wallet' && (
            <View style={{ gap: space(2), alignItems: 'flex-start' }}>
              <T variant="muted" style={walletShort ? { color: colors.danger } : undefined}>
                {walletShort ? `رصيدك ${money(q.walletBalance!)} لا يكفي.` : 'يُحجز المبلغ عند التأكيد، ويعود فوراً إن أُلغي الطلب.'}
              </T>
              {walletShort && <Button small variant="secondary" title="اشحن محفظتك" onPress={() => router.push('/wallet')} />}
            </View>
          )}
        </Card>
      </Screen>

      <View style={{ gap: space(2), padding: space(4), paddingBottom: Math.max(space(4), insets.bottom), backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.sand }}>
        {price.isError ? (
          <>
            <ErrorText message={errorMessage(price.error)} />
            <Button title="إعادة المحاولة" variant="secondary" onPress={() => void refetch()} />
          </>
        ) : (
          <>
            <ErrorText message={error ?? problem} />
            <Pressable
              accessibilityRole="button"
              disabled={busy || blocked}
              onPress={submit}
              style={({ pressed }) => ({ minHeight: 56, borderRadius: radius.pill, backgroundColor: blocked ? colors.sand : colors.gold, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 20, opacity: busy || pressed ? 0.7 : 1 })}
            >
              <T style={{ flexShrink: 1, fontFamily: fonts.bold, color: colors.navy }}>
                {busy ? 'جارٍ الإرسال…' : !user ? 'سجّل دخولك لتأكيد الطلب' : below > 0 ? 'لم تصل للحد الأدنى بعد' : when ? 'احجز الطلب' : 'أكّد الطلب'}
              </T>
              <T style={{ fontFamily: fonts.bold, color: colors.navy }}>{q ? money(q.total) : '…'}</T>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

/** How near the cart is to the minimum, or to a free delivery. */
function Progress({ text, done }: { text: string; done: number }) {
  return (
    <View style={{ gap: 6 }}>
      <T style={{ fontFamily: fonts.medium, color: colors.navy }}>{text}</T>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.sand, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, Math.round(done * 100))}%`, height: 8, borderRadius: 4, backgroundColor: colors.gold }} />
      </View>
    </View>
  );
}
