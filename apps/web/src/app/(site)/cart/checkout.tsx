'use client';

import { cartItems, DELIVERY_OFFER_LABEL, draftOf, EMPTY_PLACE, type FulfillmentType, hasText, type OrderPayment, type OrderQuote, type OrderQuoteRequest, placeOf, type SavedAddress } from '@dari/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { placeOrder, quoteOrder } from '@/actions/orders';
import { track } from '@/components/analytics/track';
import { useCart } from '@/components/cart/cart-context';
import { PlaceField } from '@/components/delivery/place-field';
import { WhenField } from '@/components/delivery/when-field';
import { Button, ButtonLink } from '@/components/ui/button';
import { EmptyState, Field, FormError, Input, Textarea } from '@/components/ui/primitives';
import { Segments } from '@/components/ui/segments';
import { couponText, dayAndClock, minutesText, money, number } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

const QUOTE_MS = 300;

export function Checkout({ signedIn, addresses: saved }: { signedIn: boolean; addresses: SavedAddress[] }) {
  const { cart, subtotal, setQuantity, clear } = useCart();
  const router = useRouter();
  const [addresses, setAddresses] = useState(saved);
  const [fulfillment, setFulfillment] = useState<FulfillmentType>('delivery');
  const [to, setTo] = useState(() => {
    const home = saved.find((a) => a.isDefault);
    return home ? draftOf(home.place) : EMPTY_PLACE;
  });
  const [when, setWhen] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [typedCode, setTypedCode] = useState('');
  const [code, setCode] = useState('');
  const [payment, setPayment] = useState<OrderPayment>('cash');
  const [error, setError] = useState<string | null>(null);
  const [priced, setPriced] = useState<{ ask: string; quote: OrderQuote } | null>(null);
  const [pending, startTransition] = useTransition();
  // One key per checkout: retries of the same submit never create duplicate orders.
  const [idempotencyKey] = useState(requestKey);

  // The server prices the cart; the order goes out only with the price on the screen.
  const ask = cart && JSON.stringify({
    businessId: cart.businessId,
    items: cartItems(cart),
    fulfillment,
    ...(fulfillment === 'delivery' && to.location && { location: to.location }),
    ...(code && { couponCode: code }),
    ...(when && { scheduledFor: when }),
  } satisfies OrderQuoteRequest);
  useEffect(() => {
    if (!ask) return;
    let current = true;
    const timer = setTimeout(async () => {
      const out = await quoteOrder(JSON.parse(ask) as OrderQuoteRequest);
      if (!current) return;
      if (out.data) setPriced({ ask, quote: out.data });
      setError(out.error ?? null);
    }, QUOTE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [ask]);

  if (!cart) {
    return (
      <EmptyState title="سلتك فارغة" hint="تصفح المطاعم والمتاجر وأضف ما تحتاجه.">
        <ButtonLink href="/explore/food">تصفّح المطاعم</ButtonLink>
      </EmptyState>
    );
  }

  const q = priced?.quote ?? null;
  const current = priced?.ask === ask;
  const delivery = fulfillment === 'delivery';
  const short = payment === 'wallet' && q?.walletBalance != null && q.walletBalance < q.total;
  const submit = () => {
    setError(null);
    if (!signedIn) return router.push('/login?next=/cart');
    if (delivery && !hasText(to)) return setError('أدخل عنوان التوصيل');
    track({ name: 'checkout.started', entityType: 'business', entityId: cart.businessId });
    startTransition(async () => {
      const result = await placeOrder(
        {
          businessId: cart.businessId,
          fulfillment,
          items: cartItems(cart),
          ...(delivery && { address: placeOf(to) }),
          ...(notes.trim() && { notes: notes.trim() }),
          ...(q?.coupon && { couponCode: q.coupon.code }),
          ...(when && { scheduledFor: new Date(when) }),
          payment,
        },
        idempotencyKey,
      );
      if (result.needsLogin) return router.push('/login?next=/cart');
      if (result.error || !result.order) return setError(result.error ?? 'تعذر إرسال الطلب');
      track({ name: 'order.created', entityType: 'order', entityId: result.order.id });
      clear();
      router.push(`/orders/${result.order.id}`);
    });
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <section className="card divide-y divide-sand/70">
          <div className="flex items-center justify-between p-4">
            <Link href={`/b/${cart.businessSlug}`} className="inline-flex min-h-11 items-center text-lg font-bold text-navy hover:underline">
              {cart.businessName}
            </Link>
            <button type="button" onClick={clear} className="inline-flex min-h-10 items-center text-sm text-danger">
              إفراغ السلة
            </button>
          </div>
          {cart.lines.map((line) => (
            <div key={line.key} className="flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-navy">{line.name}</p>
                {line.optionsLabel && <p className="text-sm text-navy/80">{line.optionsLabel}</p>}
                {line.note && <p className="text-sm text-gold-deep">«{line.note}»</p>}
                <p className="text-sm text-muted">{money(line.price)}</p>
              </div>
              <div className="flex items-center gap-2" role="group" aria-label={`كمية ${line.name}`}>
                <button type="button" className="h-9 w-9 rounded-full border border-sand text-lg" onClick={() => setQuantity(line.key, line.quantity - 1)} aria-label="إنقاص">−</button>
                <span className="w-6 text-center font-semibold tabular-nums">{line.quantity}</span>
                <button type="button" className="h-9 w-9 rounded-full bg-gold text-lg text-navy" onClick={() => setQuantity(line.key, line.quantity + 1)} aria-label="زيادة">+</button>
              </div>
            </div>
          ))}
        </section>

        <section className="card flex flex-col gap-5 p-4 sm:p-5">
          <Segments label="طريقة الاستلام" value={fulfillment} options={[['delivery', 'توصيل'], ['pickup', 'أستلمه من المحل']]} onChange={setFulfillment} />
          {delivery && <PlaceField label="نوصله إلى" placeholder="الحي، الشارع، أقرب معلم" value={to} onChange={setTo} addresses={addresses} onSaved={signedIn ? setAddresses : undefined} />}
          {q && !q.isOpen && !when && (
            <p className="rounded-2xl bg-champagne/30 px-4 py-3 text-sm font-semibold text-navy">
              المحل مغلق الآن{q.opensAt && `، ويفتح ${dayAndClock(q.opensAt)}`}. احجز طلبك لموعد لاحق.
            </p>
          )}
          <WhenField value={when} onChange={setWhen} hours={q?.openingHours} />
          <Field label="ملاحظة للمحل (اختياري)">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="بدون بصل، الطابق الثاني…" maxLength={500} rows={2} />
          </Field>
        </section>
      </div>

      <aside className="card flex flex-col gap-4 p-5 lg:sticky lg:top-24 lg:self-start">
        {q && q.addForFree !== null && (
          <div className="flex flex-col gap-2 rounded-2xl bg-champagne/25 p-4">
            <p className="text-sm font-semibold text-navy">أضف {money(q.addForFree)} والتوصيل مجاني</p>
            <span className="h-2 overflow-hidden rounded-full bg-sand"><i className="block h-full rounded-full bg-gold" style={{ width: `${Math.round((q.subtotal / (q.subtotal + q.addForFree)) * 100)}%` }} /></span>
          </div>
        )}

        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setCode(typedCode.trim());
          }}
        >
          <div className="flex gap-2">
            <Input value={typedCode} onChange={(e) => setTypedCode(e.target.value.toUpperCase())} aria-label="كود الخصم" placeholder="كود الخصم" dir="ltr" maxLength={20} className="!py-2 font-mono placeholder:font-sans" />
            <Button type="submit" size="sm" variant="secondary" disabled={!typedCode.trim() || typedCode.trim() === code}>تطبيق</Button>
          </div>
          {current && q?.couponError && <p role="alert" className="text-sm text-danger">{q.couponError}</p>}
          {q?.coupon && (
            <p className="text-sm text-success">
              {q.coupon.title} ✓ <button type="button" className="min-h-9 px-2 text-muted underline" onClick={() => { setCode(''); setTypedCode(''); }}>إزالة</button>
            </p>
          )}
          {!q?.coupon && !!q?.codes.length && (
            <div className="flex flex-wrap gap-2">
              {q.codes.map((c) => (
                <button key={c.code} type="button" title={c.title} onClick={() => { setTypedCode(c.code); setCode(c.code); }} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-dashed border-gold px-3 text-sm font-semibold text-navy">
                  {couponText(c)} <span dir="ltr" className="font-mono text-gold-deep">{c.code}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <dl className={`flex flex-col gap-1.5 text-sm ${current ? '' : 'opacity-60'}`} aria-live="polite">
          <div className="flex justify-between"><dt className="text-muted">المجموع</dt><dd className="font-semibold">{money(q?.subtotal ?? subtotal)}</dd></div>
          {q && q.discount > 0 && <div className="flex justify-between text-success"><dt>الخصم</dt><dd>− {money(q.discount)}</dd></div>}
          {q && delivery && (
            <div className="flex justify-between gap-3">
              <dt className="text-muted">التوصيل{q.distanceKm !== null && ` (${number(q.distanceKm)} كم)`}</dt>
              <dd className="text-end">
                {q.deliveryWas > q.deliveryFee && <s className="me-2 text-muted">{money(q.deliveryWas)}</s>}
                <span className={q.deliveryFee === 0 ? 'font-semibold text-success' : ''}>{q.deliveryFee === 0 ? 'مجاني' : money(q.deliveryFee)}</span>
                {q.deliveryOffer && <span className="block text-xs text-success">{DELIVERY_OFFER_LABEL[q.deliveryOffer]}</span>}
              </dd>
            </div>
          )}
          {q && <div className="mt-1 flex justify-between border-t border-sand pt-2 text-lg font-bold text-navy"><dt>الإجمالي</dt><dd>{money(q.total)}</dd></div>}
          {q && !when && q.isOpen && <p className="text-muted">{delivery ? 'يصلك' : 'يجهز'} خلال نحو {minutesText(q.etaMinutes)}{delivery && !to.location && '، والأجرة أدق إن حددت مكانك على الخريطة'}.</p>}
          {q && q.points > 0 && <p className="text-muted">تكسب {number(q.points)} نقطة بعد استلامه.</p>}
          {q && q.plusWouldSave > 0 && <Link href="/account/rewards" className="font-semibold text-gold-deep underline">مع داري بلس توفّر {money(q.plusWouldSave)} في هذا التوصيل</Link>}
        </dl>

        <Segments label="طريقة الدفع" value={payment} options={[['cash', 'نقداً'], ['wallet', 'محفظة داري']]} onChange={setPayment} />
        {payment === 'wallet' && (
          <p className={`text-sm ${short ? 'text-danger' : 'text-muted'}`}>
            {short ? <>رصيدك {money(q!.walletBalance!)} لا يكفي. <Link href="/wallet" className="font-semibold text-gold-deep underline">اشحن محفظتك</Link></> : 'يُحجز المبلغ عند التأكيد، ويعود فوراً إن أُلغي الطلب.'}
          </p>
        )}
        <FormError message={error ?? (current && q?.isOpen !== false ? q?.problem?.message : null)} />
        <Button size="lg" onClick={submit} disabled={pending || (signedIn && (!current || short || !!q?.problem))}>
          {pending ? 'جارٍ الإرسال…' : !signedIn ? 'سجّل دخولك لتأكيد الطلب' : `${when ? 'احجز الطلب' : 'أكّد الطلب'}${q ? ` · ${money(q.total)}` : ''}`}
        </Button>
      </aside>
    </div>
  );
}
