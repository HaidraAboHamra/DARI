'use client';

import { EMERGENCY_NUMBERS, isRideActive, type Ride, RIDE_CANCEL_REASONS, RIDE_HEADLINE, RIDE_PAYMENT_LABEL, RIDE_QUICK, RIDE_STAGE_LABEL, rideStage } from '@dari/contracts';
import { useState, useTransition } from 'react';
import { alarm, cancelMyRide, rateRide } from '@/actions/rides';
import { RideChat } from '@/components/delivery/chat';
import { Eta, RatingCard, ShareLink } from '@/components/delivery/follow';
import { Button, ButtonLink, buttonClass } from '@/components/ui/button';
import { ChatIcon, PhoneIcon } from '@/components/ui/icons';
import { FormError } from '@/components/ui/primitives';
import { StageLine } from '@/components/ui/stage-line';
import { dayAndClock, money } from '@/lib/format';
import type { Outcome } from '@/lib/outcome';
import { useLive } from '@/lib/use-live';
import { DriverCard } from './driver-card';
import { RideMap } from './ride-map';

const POLL_MS = { searching: 3_000, live: 8_000, booked: 30_000 };
const pace = (r: Ride) => (r.status === 'searching' ? POLL_MS.searching : isRideActive(r.status) ? POLL_MS.live : r.status === 'scheduled' ? POLL_MS.booked : null);

/** Tells Dari's team, and puts the emergency numbers one tap away. */
export function SosButton({ ride, onDone }: { ride: Pick<Ride, 'id' | 'sos'>; onDone(): void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const press = () => {
    if (!confirm('طوارئ: سنُبلغ فريق داري فوراً بموقع رحلتك. هل تريد المتابعة؟')) return;
    start(async () => {
      const out = await alarm(ride.id);
      setError(out.error ?? null);
      if (!out.error) onDone();
    });
  };
  if (!ride.sos) {
    return (
      <>
        <Button type="button" variant="danger" disabled={pending} onClick={press}>طوارئ</Button>
        <FormError message={error} />
      </>
    );
  }
  return (
    <section role="status" className="card flex flex-col gap-3 border-2 border-danger p-4">
      <p className="font-bold text-danger">وصل بلاغك إلى فريق داري. إن كنت في خطر اتصل الآن:</p>
      <div className="grid grid-cols-2 gap-2">
        <a href={`tel:${EMERGENCY_NUMBERS.police}`} className={buttonClass('danger')}>الشرطة {EMERGENCY_NUMBERS.police}</a>
        <a href={`tel:${EMERGENCY_NUMBERS.ambulance}`} className={buttonClass('danger')}>الإسعاف {EMERGENCY_NUMBERS.ambulance}</a>
      </div>
    </section>
  );
}

/** A ride from the search to the rating, for whoever asked for it. */
export function RideTracker({ initial, supportPhone }: { initial: Ride; supportPhone: string | null }) {
  const { data: r, set, reload } = useLive(initial, `/api/rides/${initial.id}`, pace, (e) => !!e.type?.startsWith('ride.') && e.type !== 'ride.message' && e.data?.rideId === initial.id);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<'chat' | 'cancel' | null>(null);
  const run = (work: () => Promise<Outcome<Ride>>) =>
    start(async () => {
      const out = await work();
      setError(out.error ?? null);
      if (!out.data) return;
      set(out.data);
      setOpen(null);
    });

  const live = isRideActive(r.status);
  const d = r.driver;
  const waiting = r.status === 'accepted' || r.status === 'arrived';
  const over = r.status === 'cancelled' || r.status === 'no_drivers';
  const mayCancel = waiting || r.status === 'searching' || r.status === 'scheduled';

  return (
    <div className="flex flex-col gap-4">
      <section className="card overflow-hidden" aria-live="polite">
        {live && <RideMap from={r.pickup.location} to={r.dropoff.location} car={d?.location ?? null} vehicle={r.vehicleType} className="h-64 sm:h-80" />}
        <div className="flex flex-col gap-3 p-5">
          <div>
            <h2 className={`font-display text-2xl font-bold ${over ? 'text-danger' : 'text-navy'}`}>{RIDE_HEADLINE[r.status]}</h2>
            {live && !!r.etaMinutes && <Eta minutes={r.etaMinutes} />}
            {r.status === 'scheduled' && r.scheduledAt && <p className="text-muted">الموعد: <b className="text-navy">{dayAndClock(r.scheduledAt)}</b>. نبحث عن سائق قبله بعشر دقائق ونُعلمك.</p>}
            {r.status === 'searching' && <p className="text-muted">نعرضه على الأقرب إليك، ثم على من بعده. سيصلك إشعار فور القبول.</p>}
            {r.status === 'no_drivers' && <p className="text-muted">السائقون القريبون مشغولون. أعد المحاولة بعد دقائق، أو اختر سيارة أخرى.</p>}
            {r.status === 'cancelled' && r.cancelReason && <p className="text-muted">{r.cancelReason}</p>}
            {r.status === 'completed' && <p className="text-muted">{r.payment === 'wallet' ? `دُفعت ${money(r.fare)} من محفظتك.` : `الأجرة ${money(r.fare)} نقداً.`}{r.change > 0 && ` وأضاف السائق الباقي ${money(r.change)} إلى محفظتك.`}</p>}
          </div>
          {live && <StageLine labels={RIDE_STAGE_LABEL} at={rideStage(r.status)} />}
        </div>
      </section>

      {waiting && r.pin && (
        <section className="card flex items-center justify-between gap-4 p-5">
          <p className="text-sm text-muted">رمز البدء: قله للسائق <b className="text-navy">عند الركوب فقط</b></p>
          <p dir="ltr" className="font-sans text-3xl font-bold tracking-[0.3em] text-navy tabular-nums">{r.pin}</p>
        </section>
      )}

      {d && !over && (
        <section className="card p-5" aria-label="السائق">
          <DriverCard driver={d}>
            {(live || d.phone) && (
              <div className="grid grid-cols-2 gap-2">
                {d.phone && <a href={`tel:${d.phone}`} className={buttonClass('primary')}><PhoneIcon className="size-5" /> اتصال</a>}
                {live && <Button type="button" variant="secondary" aria-expanded={open === 'chat'} onClick={() => setOpen(open === 'chat' ? null : 'chat')}><ChatIcon className="size-5" /> مراسلة</Button>}
              </div>
            )}
            {live && open === 'chat' && <RideChat rideId={r.id} quick={RIDE_QUICK.rider} />}
            {r.status === 'completed' && d.phone && <p className="text-sm text-muted">نسيت شيئاً في السيارة؟ اتصل به خلال يوم من وصولك.</p>}
          </DriverCard>
        </section>
      )}

      {r.status === 'completed' && (r.myRating === null ? <RatingCard title={`كيف كان ${d?.name ?? 'السائق'}؟`} pending={pending} onRate={(stars, comment) => run(() => rateRide(r.id, stars, comment))} /> : <p className="text-center text-sm text-muted">قيّمت السائق {'★'.repeat(r.myRating)}</p>)}
      {live && d && <SosButton ride={r} onDone={() => void reload()} />}

      <section className="card p-5 text-sm">
        <dl className="flex flex-col gap-1.5">
          {[['من', r.pickup.text], ['إلى', r.dropoff.text], ['الأجرة', money(r.fare)], ['الدفع', RIDE_PAYMENT_LABEL[r.payment]], ...(r.note ? [['ملاحظتك', r.note]] : [])].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4"><dt className="shrink-0 text-muted">{label}</dt><dd className="text-end font-semibold text-navy">{value}</dd></div>
          ))}
        </dl>
      </section>

      <FormError message={error} />
      {!live && r.status !== 'scheduled' && <ButtonLink href={`/go?again=${r.id}`} size="lg" variant={over ? 'primary' : 'secondary'}>{over ? 'أعد المحاولة' : 'اطلب المشوار نفسه'}</ButtonLink>}
      {open === 'cancel' && (
        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-bold text-navy">لماذا تلغي المشوار؟</h2>
          <div className="grid grid-cols-2 gap-2">
            {RIDE_CANCEL_REASONS.map((reason) => <Button key={reason} type="button" variant="danger" disabled={pending} onClick={() => run(() => cancelMyRide(r.id, reason))}>{reason}</Button>)}
          </div>
          <Button type="button" variant="ghost" onClick={() => setOpen(null)}>لا، أكمل المشوار</Button>
        </section>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {live && d && r.shareToken && <ShareLink path={`/ride/${r.shareToken}`} title="تابع رحلتي" label="شارك رحلتك مع أهلك" />}
        {supportPhone && <a href={`tel:${supportPhone}`} className={buttonClass('ghost', 'sm')}>اتصل بدعم داري</a>}
        {mayCancel && open !== 'cancel' && <Button type="button" variant="ghost" size="sm" className="!text-danger" onClick={() => setOpen('cancel')}>إلغاء المشوار</Button>}
      </div>
    </div>
  );
}
