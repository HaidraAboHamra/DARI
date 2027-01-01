'use client';

import { draftOf, EMPTY_PLACE, type PlaceDraft, type Ride, RIDE_PAYMENT_LABEL, type RidePayment, type RideQuote, RIDE_TRIP_KM, type SavedAddress, VEHICLE_HINT, VEHICLE_LABEL, type VehicleType } from '@dari/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { requestRide } from '@/actions/rides';
import { PlaceField } from '@/components/delivery/place-field';
import { WhenField } from '@/components/delivery/when-field';
import { RideMap } from '@/components/rides/ride-map';
import { RIDE_GLYPH } from '@/components/rides/vehicle';
import { Button } from '@/components/ui/button';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { Segments } from '@/components/ui/segments';
import { dayAndClock, minutesText, money, number } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

const TYPING_MS = 300;
/** Cars come and go while the rider decides. */
const FRESH_MS = 20_000;

interface Props {
  addresses: SavedAddress[];
  recent: PlaceDraft[];
  /** «اطلبه مرة أخرى»: the same trip, ready to send. */
  again: Ride | null;
}

/** Sent to the driver when the place has no name of its own. */
const spoken = (d: PlaceDraft, otherwise: string) => ({ text: d.text.trim().length >= 2 ? d.text.trim() : otherwise, location: d.location! });

/** From, to, which car: the fare is known before anything is sent. */
export function RideForm({ addresses: saved, recent, again }: Props) {
  const router = useRouter();
  const [addresses, setAddresses] = useState(saved);
  const [from, setFrom] = useState<PlaceDraft>(again ? draftOf(again.pickup) : EMPTY_PLACE);
  const [to, setTo] = useState<PlaceDraft>(again ? draftOf(again.dropoff) : EMPTY_PLACE);
  const [vehicle, setVehicle] = useState<VehicleType>(again?.vehicleType ?? 'car');
  const [payment, setPayment] = useState<RidePayment>(again?.payment ?? 'cash');
  const [when, setWhen] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [answer, setAnswer] = useState<{ to: string; quote?: RideQuote; error?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const [key] = useState(requestKey);

  const trip = from.location && to.location ? JSON.stringify({ pickup: from.location, dropoff: to.location }) : null;
  useEffect(() => {
    if (!trip) return;
    const gone = new AbortController();
    const ask = async () => {
      const res = await fetch('/api/rides/quote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: trip, signal: gone.signal }).catch(() => null);
      if (gone.signal.aborted) return;
      const body = (await res?.json().catch(() => null)) as (RideQuote & { error?: string }) | null;
      setAnswer(res?.ok && body ? { to: trip, quote: body } : { to: trip, error: body?.error ?? 'تعذّر حساب الأجرة. تحقق من الاتصال.' });
    };
    const first = setTimeout(ask, TYPING_MS);
    const again = setInterval(() => void (document.visibilityState === 'visible' && ask()), FRESH_MS);
    return () => {
      gone.abort();
      clearTimeout(first);
      clearInterval(again);
    };
  }, [trip]);

  const current = answer?.to === trip ? answer : null;
  const quote = current?.quote;
  const chosen = quote?.options.find((o) => o.vehicleType === vehicle) ?? quote?.options[0];
  const near = quote && quote.distanceKm < RIDE_TRIP_KM.min;
  const far = quote && quote.distanceKm > RIDE_TRIP_KM.max;
  const short = payment === 'wallet' && quote && chosen && quote.walletBalance < chosen.fare;

  const send = () => {
    if (!chosen) return;
    setError(null);
    startSending(async () => {
      const out = await requestRide({
        pickup: spoken(from, 'مكاني على الخريطة'),
        dropoff: spoken(to, 'وجهتي على الخريطة'),
        vehicleType: chosen.vehicleType,
        payment,
        ...(note.trim() && { note: note.trim() }),
        ...(when && { scheduledAt: new Date(when) }),
        key,
      });
      if (out.data) router.push(`/rides/${out.data.id}`);
      else setError(out.error);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <section className="card flex flex-col gap-5 p-4 sm:p-6">
        <PlaceField label="من أين؟" placeholder="مكانك: الحي، الشارع، أقرب معلم" value={from} onChange={setFrom} addresses={addresses} onMap here />
        <PlaceField label="إلى أين؟" placeholder="اسم المكان أو الحي" value={to} onChange={setTo} addresses={addresses} recent={recent} onSaved={setAddresses} onMap />
      </section>

      {!trip && <p className="px-1 text-sm text-muted">حدّد المكانين على الخريطة لترى السعر ووقت وصول السيارة قبل أن تطلب.</p>}
      {trip && !current && <p role="status" className="px-1 text-sm text-muted">نحسب الأجرة ونبحث عن السيارات القريبة…</p>}
      <FormError message={current?.error} />

      {quote && from.location && to.location && (near || far ? (
        <FormError message={near ? 'الوجهة قريبة جداً من مكانك. حرّك الدبوس إلى وجهتك.' : `الوجهة أبعد من ${number(RIDE_TRIP_KM.max)} كم.`} />
      ) : (
        <>
          <section className="card overflow-hidden" aria-label="المشوار">
            <RideMap from={from.location} to={to.location} around={chosen?.cars} vehicle={chosen?.vehicleType ?? 'car'} className="h-56" />
            <p className="p-4 text-sm text-muted">
              <b className="text-navy">{number(quote.distanceKm)} كم</b> · نحو {minutesText(quote.minutes)} · السعر ثابت لا يتغيّر في الطريق
            </p>
            <div role="radiogroup" aria-label="أي سيارة؟" className="divide-y divide-sand/70 border-t border-sand/70">
              {quote.options.map((o) => (
                <button key={o.vehicleType} type="button" role="radio" aria-checked={o === chosen} onClick={() => setVehicle(o.vehicleType)} className="flex min-h-20 w-full items-center gap-3 border-s-4 border-transparent p-3 text-start aria-checked:border-gold aria-checked:bg-champagne/25">
                  <span aria-hidden="true" className="text-3xl">{RIDE_GLYPH[o.vehicleType]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-navy">{VEHICLE_LABEL[o.vehicleType]}</span>
                    <span className="block text-xs text-muted">{VEHICLE_HINT[o.vehicleType]}</span>
                    <span className={`block text-sm ${o.etaMinutes === null ? 'text-muted' : 'font-semibold text-success'}`}>{o.etaMinutes === null ? 'لا سيارة قريبة الآن' : `تصلك خلال ${minutesText(o.etaMinutes)}`}</span>
                  </span>
                  <span className="text-lg font-bold whitespace-nowrap text-navy">{money(o.fare)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="card flex flex-col gap-5 p-4 sm:p-6">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-navy">متى؟</p>
              <WhenField value={when} onChange={setWhen} />
              {when && <p className="text-sm text-muted">نبحث عن سائق قبل الموعد بعشر دقائق، ونُعلمك فور قبوله.</p>}
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-semibold text-navy">كيف تدفع؟</p>
              <Segments label="طريقة الدفع" value={payment} options={[['cash', RIDE_PAYMENT_LABEL.cash], ['wallet', RIDE_PAYMENT_LABEL.wallet]]} onChange={setPayment} />
              {payment === 'wallet' && (
                <p className={`text-sm ${short ? 'text-danger' : 'text-muted'}`}>
                  رصيدك {money(quote.walletBalance)}. {short ? <Link href="/wallet" className="font-semibold text-gold-deep underline">اشحن محفظتك</Link> : 'تُخصم الأجرة عند الوصول.'}
                </p>
              )}
            </div>
            <Field label="ملاحظة للسائق (اختياري)">
              <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="أمام الصيدلية، معي أغراض…" />
            </Field>
            {chosen?.etaMinutes === null && !when && <p className="text-sm text-gold-deep">لا سيارة متصلة قربك الآن. أرسل طلبك ونبحث دقيقتين، أو احجزه لموعد.</p>}
            <FormError message={error} />
            {chosen && (
              <Button type="button" size="lg" disabled={sending || !!short} onClick={send}>
                {sending ? 'جارٍ الإرسال…' : when ? `احجز ${dayAndClock(when)} · ${money(chosen.fare)}` : `اطلب ${VEHICLE_LABEL[chosen.vehicleType]} · ${money(chosen.fare)}`}
              </Button>
            )}
          </section>
        </>
      ))}
    </div>
  );
}
