import { RIDE_PAYMENT_LABEL, type RideOffer } from '@dari/contracts';
import { Button } from '@/components/ui/button';
import { Stars } from '@/components/ui/primitives';
import { minutesText, money, number } from '@/lib/format';

/** A rider nearby. The first driver who accepts takes the trip. */
export function RideOfferCard({ offer: o, pending, onAnswer }: { offer: RideOffer; pending: boolean; onAnswer(take: boolean): void }) {
  return (
    <section className="card flex flex-col gap-3 border-2 border-gold p-5" aria-label="عرض مشوار">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gold-deep">يبعد عنك {number(o.pickupKm)} كم</p>
          <p className="text-2xl font-bold text-navy">{money(o.fare)}</p>
          <p className="text-sm text-muted">{RIDE_PAYMENT_LABEL[o.payment]} · عمولة داري {money(o.commission)}</p>
        </div>
        {o.riderRating !== null && <p className="text-sm text-muted">الراكب <Stars value={o.riderRating} /></p>}
      </div>
      <ol className="flex flex-col gap-1 text-sm">
        <li><span className="text-muted">من </span>{o.pickup.text}</li>
        <li><span className="text-muted">إلى </span>{o.dropoff.text}</li>
        <li><span className="text-muted">الطريق </span><b className="text-navy">{number(o.distanceKm)} كم، نحو {minutesText(o.minutes)}</b></li>
        {o.note && <li className="rounded-xl bg-champagne/30 px-3 py-2">{o.note}</li>}
      </ol>
      <div className="grid grid-cols-[2fr_1fr] gap-2">
        <Button type="button" size="lg" disabled={pending} onClick={() => onAnswer(true)}>أقبل</Button>
        <Button type="button" size="lg" variant="secondary" disabled={pending} onClick={() => onAnswer(false)}>أعتذر</Button>
      </div>
    </section>
  );
}
