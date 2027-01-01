'use client';

import { DELIVERY_FAIL_LABEL, type DeliveryFailReason, deliveryHeadline, type DeliveryTask, isLiveDelivery } from '@dari/contracts';
import { useEffect, useState, useTransition } from 'react';
import { answerReceipt, cancelDelivery, rateDelivery } from '@/actions/deliveries';
import { Button, buttonClass } from '@/components/ui/button';
import { ChatIcon, PhoneIcon } from '@/components/ui/icons';
import { FormError, Input } from '@/components/ui/primitives';
import { clock, dayAndClock, minutesText, money } from '@/lib/format';
import type { Outcome } from '@/lib/outcome';
import { useLive } from '@/lib/use-live';
import { DeliveryChat } from './chat';
import { CourierCard } from './courier-card';
import { DeliveryMap } from './live-map';
import { StageLine } from './stage-line';

const POLL_MS = 10_000;
const QUICK = ['أنا بانتظارك', 'اتصل بي عند الوصول', 'اترك الطلب عند الباب', 'الطابق الأرضي'] as const;

/** «خلال ٩ دقائق», and the time on the clock once the page runs in the reader's browser. */
function Eta({ minutes }: { minutes: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [minutes]);
  return (
    <p className="text-muted">
      يصل خلال <b className="text-lg text-navy">{minutesText(minutes)}</b>
      {now !== null && <> · نحو {clock(now + minutes * 60_000)}</>}
    </p>
  );
}

function Share({ token }: { token: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/track/${token}`;
    try {
      if (navigator.share) return await navigator.share({ title: 'تابع التوصيلة', url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the person closed the sheet */
    }
  };
  return (
    <Button type="button" variant="ghost" size="sm" onClick={() => void share()}>
      {copied ? 'نُسخ الرابط' : 'شارك رابط التتبع'}
    </Button>
  );
}

function Rating({ onRate, pending }: { onRate(stars: number, comment: string): void; pending: boolean }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  return (
    <section className="card flex flex-col items-center gap-3 p-5 text-center">
      <h2 className="text-lg font-bold text-navy">كيف كان المندوب؟</h2>
      <div className="flex gap-1" role="radiogroup" aria-label="التقييم">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} من 5`} onClick={() => setStars(n)} className={`grid size-12 place-items-center text-3xl ${n <= stars ? 'text-gold' : 'text-sand'}`}>
            ★
          </button>
        ))}
      </div>
      {stars > 0 && (
        <>
          <Input value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} placeholder="تعليق (اختياري)" aria-label="تعليق" />
          <Button type="button" disabled={pending} onClick={() => onRate(stars, comment)}>أرسل التقييم</Button>
        </>
      )}
    </section>
  );
}

/**
 * A delivery from the search to the rating, for whoever is waiting for it. Everything they may need
 * is on this one page: where the courier is, when he arrives, what to hand him, and how to reach him.
 */
export function DeliveryTracker({ initial, supportPhone, inOrder = false }: { initial: DeliveryTask; supportPhone: string | null; inOrder?: boolean }) {
  const { data: t, set } = useLive(initial, `/api/deliveries/${initial.id}`, (d) => (isLiveDelivery(d.status) ? POLL_MS : null), (e) => !!e.type?.startsWith('delivery.') && e.type !== 'delivery.message' && e.data?.taskId === initial.id);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [chat, setChat] = useState(false);
  const live = isLiveDelivery(t.status);
  const ahead = t.scheduledFor !== null && t.status === 'requested';
  const run = (work: () => Promise<Outcome<DeliveryTask>>) =>
    start(async () => {
      const out = await work();
      setError(out.error ?? null);
      if (out.data) set(out.data);
    });

  return (
    <div className="flex flex-col gap-4">
      <section className="card overflow-hidden" aria-live="polite">
        {live && !ahead && <DeliveryMap type={t.type} from={t.pickup.location ?? null} to={t.dropoff.location ?? null} mover={t.courier?.location ?? null} vehicle={t.courier?.vehicle ?? null} className="h-64 sm:h-80" />}
        <div className="flex flex-col gap-3 p-5">
          <div>
            <h2 className={`font-display text-2xl font-bold ${t.status === 'failed' || t.status === 'cancelled' ? 'text-danger' : 'text-navy'}`}>{deliveryHeadline(t)}</h2>
            {ahead ? <p className="text-muted">الموعد: {dayAndClock(t.scheduledFor!)}</p> : live && !!t.etaMinutes && <Eta minutes={t.etaMinutes} />}
            {t.status === 'delivered' && t.completedAt && <p className="text-muted">وصلت {dayAndClock(t.completedAt)}</p>}
            {t.status === 'failed' && <p className="text-muted">{DELIVERY_FAIL_LABEL[t.failReason as DeliveryFailReason] ?? ''}{t.pickedUpAt ? '. سيتواصل معك فريق داري.' : '. لم يُؤخذ منك أي مبلغ.'}</p>}
            {t.status === 'cancelled' && t.cancelReason && <p className="text-muted">{t.cancelReason}</p>}
          </div>
          {live && t.provider === 'dari' && <StageLine status={t.status} />}
          {t.status === 'requested' && t.provider === 'dari' && !ahead && <p className="text-sm text-muted">نعرضها على الأقرب، فإن اعتذر ننتقل إلى من بعده. سيصلك إشعار فور القبول.</p>}
        </div>
      </section>

      {t.receipt?.pending && (
        <section className="card flex flex-col gap-3 border-2 border-gold p-5">
          <h2 className="text-lg font-bold text-navy">المبلغ أعلى مما اتفقنا عليه</h2>
          <p>
            الفاتورة <b>{money(t.receipt.amount)}</b> وحدّك {money(t.budget ?? 0)}.
            {t.receipt.url && <> <a href={t.receipt.url} target="_blank" rel="noreferrer" className="font-semibold text-gold-deep underline">صورة الفاتورة</a></>}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" disabled={pending} onClick={() => run(() => answerReceipt(t.id, true))}>موافق</Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={() => run(() => answerReceipt(t.id, false))}>لا أوافق</Button>
          </div>
        </section>
      )}

      {live && (t.needsCode || t.collect > 0) && (
        <section className="card flex items-center justify-between gap-4 p-5">
          {t.needsCode ? (
            <>
              <p className="text-sm text-muted">رمز التسليم: أعطه للمندوب <b className="text-navy">عند استلام الغرض فقط</b></p>
              <p dir="ltr" className="font-sans text-3xl font-bold tracking-[0.3em] text-navy tabular-nums">{t.code}</p>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">{t.type === 'buy_for_me' && !t.receipt ? 'أجرة التوصيل نقداً، ويضاف إليها ثمن المشتريات' : 'جهّز للمندوب نقداً'}</p>
              <p className="text-2xl font-bold text-navy">{money(t.collect)}</p>
            </>
          )}
        </section>
      )}

      {t.courier && (
        <section className="card p-5" aria-label="المندوب">
          <CourierCard courier={t.courier}>
            {live && (
              <div className="grid grid-cols-2 gap-2">
                {t.courier.phone && <a href={`tel:${t.courier.phone}`} className={buttonClass('primary')}><PhoneIcon className="size-5" /> اتصال</a>}
                <Button type="button" variant="secondary" aria-expanded={chat} onClick={() => setChat(!chat)}><ChatIcon className="size-5" /> مراسلة</Button>
              </div>
            )}
            {live && chat && <DeliveryChat taskId={t.id} quick={QUICK} />}
          </CourierCard>
        </section>
      )}

      {t.status === 'delivered' && t.courierId && t.provider === 'dari' && (t.rating === null ? <Rating pending={pending} onRate={(stars, comment) => run(() => rateDelivery(t.id, stars, comment))} /> : <p className="text-center text-sm text-muted">قيّمت المندوب {'★'.repeat(t.rating)}</p>)}

      <FormError message={error} />

      <div className="flex flex-wrap items-center justify-center gap-2">
        {live && t.trackToken && <Share token={t.trackToken} />}
        {supportPhone && <a href={`tel:${supportPhone}`} className={buttonClass('ghost', 'sm')}>اتصل بدعم داري</a>}
        {!inOrder && (t.status === 'requested' || t.status === 'assigned') && (
          <Button type="button" variant="ghost" size="sm" className="!text-danger" disabled={pending} onClick={() => confirm('إلغاء هذه التوصيلة؟') && run(() => cancelDelivery(t.id))}>إلغاء التوصيلة</Button>
        )}
      </div>
    </div>
  );
}
