'use client';

import { ANY_SHOP, DELIVERY_PAYER_LABEL, type DeliveryPayer, draftOf, EMPTY_PLACE, ERRAND_TEXT, type ErrandQuote, type ErrandType, hasText, type OrderPayment, type PlaceDraft, placeOf, type SavedAddress } from '@dari/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { quoteErrand, requestErrand } from '@/actions/deliveries';
import { OrderTiles } from '@/components/delivery/order-tiles';
import { PlaceField } from '@/components/delivery/place-field';
import { WhenField } from '@/components/delivery/when-field';
import { Button } from '@/components/ui/button';
import { LiraInput } from '@/components/ui/lira-input';
import { Field, FormError, Input, Textarea } from '@/components/ui/primitives';
import { Segments } from '@/components/ui/segments';
import { dayAndClock, money, number } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

const QUOTE_MS = 350;

interface Props {
  type: ErrandType;
  /** «اطلب منه عبر مندوب داري» on a shop's page. */
  shop: PlaceDraft | null;
  addresses: SavedAddress[];
  /** The price before any place is chosen. */
  start: ErrandQuote;
}

/** What to bring, from where, to whom and when; the price shows before anything is sent. */
export function ErrandForm({ type: asked, shop, addresses: saved, start }: Props) {
  const router = useRouter();
  const [type, setType] = useState(asked);
  const [addresses, setAddresses] = useState(saved);
  const [item, setItem] = useState('');
  const [anyShop, setAnyShop] = useState(!shop);
  const [from, setFrom] = useState(shop ?? EMPTY_PLACE);
  const [to, setTo] = useState(() => {
    const home = saved.find((a) => a.isDefault);
    return home ? draftOf(home.place) : EMPTY_PLACE;
  });
  const [notes, setNotes] = useState('');
  const [budget, setBudget] = useState<number | null>(null);
  const [payment, setPayment] = useState<OrderPayment>('cash');
  const [payer, setPayer] = useState<DeliveryPayer>('sender');
  const [when, setWhen] = useState<string | null>(null);
  const [quote, setQuote] = useState(start);
  /** The places the shown price belongs to. */
  const [priced, setPriced] = useState('{}');
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const [key] = useState(requestKey);

  const buying = type === 'buy_for_me';
  const pickup = buying && anyShop ? { ...EMPTY_PLACE, text: ANY_SHOP } : from;
  const points = JSON.stringify({ ...(pickup.location && { pickup: pickup.location }), ...(to.location && { dropoff: to.location }) });
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const out = await quoteErrand(JSON.parse(points) as Parameters<typeof quoteErrand>[0]);
      if (!current) return;
      if (out.data) setQuote(out.data);
      setPriced(points);
    }, QUOTE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [points]);

  const pricing = priced !== points;
  const hold = quote.fee + (buying ? (budget ?? 0) : 0);
  const short = payment === 'wallet' && quote.walletBalance < hold;
  const missing = item.trim().length < 2 ? ERRAND_TEXT[type].ask : !hasText(pickup) ? 'حدد مكان الاستلام' : !hasText(to) ? 'حدد مكان التسليم' : buying && !budget ? 'حدد أعلى مبلغ للشراء' : null;

  const send = () => {
    setError(missing);
    if (missing) return;
    startSending(async () => {
      const out = await requestErrand({
        type,
        pickup: placeOf(pickup),
        dropoff: placeOf(to),
        itemDescription: item.trim(),
        ...(notes.trim() && { notes: notes.trim() }),
        ...(when && { scheduledFor: new Date(when) }),
        payment,
        ...(!buying && payment === 'cash' && { payer }),
        ...(buying && { budget: budget! }),
        key,
      });
      if (out.needsLogin) return router.push('/login?next=/delivery');
      if (out.data) return router.push(`/deliveries/${out.data.id}`);
      setError(out.error ?? null);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <OrderTiles chosen={type} onPick={setType} />

      <section className="card flex flex-col gap-5 p-4 sm:p-6">
        <Field label={ERRAND_TEXT[type].ask}>
          <Textarea value={item} onChange={(e) => setItem(e.target.value)} maxLength={500} placeholder={ERRAND_TEXT[type].example} />
        </Field>
        {buying && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-navy">من أين نشتريه؟</p>
            <Segments label="من أين نشتريه" value={anyShop ? 'any' : 'one'} options={[['any', ANY_SHOP], ['one', 'محل أحدده']]} onChange={(v) => setAnyShop(v === 'any')} />
          </div>
        )}
        {!(buying && anyShop) && <PlaceField label={buying ? 'المحل' : 'نستلمه من'} placeholder={buying ? 'اكتب اسم المحل' : 'اسم المكان، أو الحي والشارع'} value={from} onChange={setFrom} addresses={buying ? [] : addresses} phoneLabel={buying ? undefined : 'هاتف من يسلّمه للمندوب'} />}
        <PlaceField label="نوصله إلى" placeholder="الحي، الشارع، أقرب معلم" value={to} onChange={setTo} addresses={addresses} onSaved={setAddresses} phoneLabel={buying ? undefined : 'هاتف المستلم'} />
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-navy">متى؟</p>
          <WhenField value={when} onChange={setWhen} />
        </div>
      </section>

      <section className="card flex flex-col gap-5 p-4 sm:p-6">
        {buying && (
          <Field label="أعلى مبلغ للشراء (ل.س)" hint={`لا يشتري المندوب بأكثر منه قبل موافقتك. حتى ${money(quote.maxBudget)}.`}>
            <LiraInput value={budget} onChange={setBudget} />
          </Field>
        )}
        <Segments label="طريقة الدفع" value={payment} options={[['cash', 'نقداً'], ['wallet', 'محفظة داري']]} onChange={setPayment} />
        {payment === 'wallet' ? (
          <p className={`text-sm ${short ? 'text-danger' : 'text-muted'}`}>
            {short ? `رصيدك ${money(quote.walletBalance)} والمطلوب ${money(hold)}. ` : `نحجز ${money(hold)} من رصيدك (${money(quote.walletBalance)})${buying ? ' ويعود ما لم يُصرف' : ''}. `}
            {short && <Link href="/wallet" className="font-semibold text-gold-deep underline">اشحن محفظتك</Link>}
          </p>
        ) : buying ? (
          <p className="text-sm text-muted">تدفع للمندوب عند التسليم ثمن الفاتورة مع أجرة التوصيل.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-semibold text-navy">من يدفع الأجرة؟</p>
            <Segments label="من يدفع الأجرة" value={payer} options={[['sender', DELIVERY_PAYER_LABEL.sender], ['recipient', DELIVERY_PAYER_LABEL.recipient]]} onChange={setPayer} />
          </div>
        )}
        <Field label="ملاحظة للمندوب (اختياري)">
          <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="الطابق الثالث، اتصل قبل الوصول…" />
        </Field>

        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-2xl bg-ivory p-4" aria-live="polite">
          <span className="font-semibold text-navy">أجرة التوصيل</span>
          <span className="text-2xl font-bold text-navy">{money(quote.fee)}</span>
          <span className="basis-full text-sm text-muted">
            {quote.distanceKm !== null ? `المسافة ${number(quote.distanceKm)} كم. ` : 'حدّد المكانين على الخريطة لتُحسب المسافة بدقة. '}
            {when ? `يصلك المندوب ${dayAndClock(when)}.` : quote.nearby > 0 ? `مندوبون متاحون الآن: ${number(quote.nearby)}.` : 'لا مندوب متصلاً الآن: أرسل طلبك ونواصل البحث، أو احجزه لموعد.'}
          </span>
        </div>
        {!quote.deliverable && <FormError message={`المسافة أكبر من نطاق التوصيل (${number(quote.maxKm)} كم)`} />}
        <FormError message={error} />
        <Button type="button" size="lg" disabled={sending || pricing || !quote.deliverable || short} onClick={send}>
          {sending ? 'جارٍ الإرسال…' : pricing ? 'نحسب الأجرة…' : when ? 'احجز الموعد' : 'اطلب المندوب'}
        </Button>
      </section>
    </div>
  );
}
