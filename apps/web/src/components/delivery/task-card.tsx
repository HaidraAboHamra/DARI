'use client';

import { type CourierHome, type CourierStep, type CourierTask, DELIVERY_FAIL_LABEL, type DeliveryFailReason, type Place } from '@dari/contracts';
import { type ReactNode, useState, useTransition } from 'react';
import { courierReceipt, courierStep, dropTask } from '@/actions/deliveries';
import { Button, buttonClass } from '@/components/ui/button';
import { PhoneIcon, PinIcon } from '@/components/ui/icons';
import { LiraInput } from '@/components/ui/lira-input';
import { Badge, Field, FormError, Input } from '@/components/ui/primitives';
import { clock, money, number } from '@/lib/format';
import { DELIVERY_TYPE_LABEL } from '@/lib/labels';
import type { Outcome } from '@/lib/outcome';
import { uploadImage } from '@/lib/upload';
import { DeliveryChat } from './chat';

const QUICK = ['وصلت', 'أنا في الطريق', 'أين أقرب معلم؟', 'الغرض غير متوفر، ما البديل؟'] as const;
const STEP_LABEL: Record<Exclude<CourierStep, 'failed'>, string> = { arrived_pickup: 'وصلت إلى مكان الاستلام', picked_up: 'استلمت الغرض', arrived_dropoff: 'وصلت إلى الزبون', delivered: 'سلّمت' };
/** What can go wrong before the goods are in hand, and at the door. */
const REASONS: Record<'assigned' | 'picked_up', DeliveryFailReason[]> = { assigned: ['unavailable', 'closed', 'no_answer', 'other'], picked_up: ['no_answer', 'wrong_address', 'refused', 'other'] };

const route = (p: Place) => (p.location ? `https://www.google.com/maps/dir/?api=1&destination=${p.location.lat},${p.location.lng}` : null);

function Stop({ title, name, place, phone, done, children }: { title: string; name?: string; place: Place; phone: string | null; done: boolean; children?: ReactNode }) {
  const way = route(place);
  return (
    <section className={`flex flex-col gap-2 border-s-4 ps-3 ${done ? 'border-sand opacity-60' : 'border-gold'}`}>
      <p className="text-sm text-muted">{title}</p>
      {name && <p className="font-bold text-navy">{name}</p>}
      <p className={name ? 'text-sm' : 'font-bold text-navy'}>{place.text}</p>
      {!done && (
        <div className="flex flex-wrap gap-2">
          {phone && <a href={`tel:${phone}`} className={buttonClass('secondary', 'sm')}><PhoneIcon className="size-4" /> اتصال</a>}
          {way && <a href={way} target="_blank" rel="noreferrer" className={buttonClass('secondary', 'sm')}><PinIcon className="size-4" /> الطريق</a>}
        </div>
      )}
      {children}
    </section>
  );
}

/** One delivery in hand: where to go now, what to pay or take, and the button that moves it on. */
export function TaskCard({ task: t, onChange }: { task: CourierTask; onChange(home: CourierHome): void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<'chat' | 'fail' | null>(null);
  const [code, setCode] = useState('');
  const [bill, setBill] = useState<{ amount: number | null; photo: File | null }>({ amount: null, photo: null });
  const run = (work: () => Promise<Outcome<CourierHome>>) =>
    start(async () => {
      try {
        const out = await work();
        setError(out.error ?? null);
        if (out.data) onChange(out.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذّر التنفيذ');
      }
    });

  const held = t.status === 'picked_up';
  const buying = t.type === 'buy_for_me' && t.status === 'assigned';
  const steps = t.nextSteps.filter((s): s is Exclude<CourierStep, 'failed'> => s !== 'failed' && !(s === 'picked_up' && buying && (!t.receipt || t.receipt.pending)));
  const atDoor = held && t.needsCode;

  return (
    <li className="card flex flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gold-deep">{DELIVERY_TYPE_LABEL[t.type]} · <span dir="ltr">{t.number}</span></p>
          {t.readyAt && !held && <p className="text-sm text-muted">يجهز نحو {clock(t.readyAt)}</p>}
        </div>
        {t.earn > 0 && <Badge tone="success">أجرتك {money(t.earn)}</Badge>}
      </div>

      <Stop title="الاستلام" name={t.shop?.name} place={t.pickup} phone={t.shop?.phone ?? t.pickup.contactPhone ?? null} done={held}>
        {t.items.length > 0 ? (
          <ul className="text-sm">{t.items.map((i, n) => <li key={n}>{number(i.quantity)} × {i.name}{i.details && <span className="text-muted"> ({i.details})</span>}</li>)}</ul>
        ) : (
          t.itemDescription && <p className="whitespace-pre-wrap text-sm">{t.itemDescription}</p>
        )}
        {t.notes && <p className="rounded-xl bg-champagne/30 px-3 py-2 text-sm">{t.notes}</p>}
        {!held && t.orderId && t.provider === 'dari' && <p className="text-sm">{t.payAtPickup > 0 ? <>ادفع للمحل <b className="text-navy">{money(t.payAtPickup)}</b></> : 'لا تدفع شيئاً للمحل'}</p>}
      </Stop>

      {buying && (
        <form
          className="flex flex-col gap-3 rounded-2xl bg-ivory p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const { amount, photo } = bill;
            if (amount) run(async () => courierReceipt(t.id, amount, photo ? await uploadImage(photo) : undefined));
          }}
        >
          {t.receipt ? (
            <p className="text-sm">
              الفاتورة <b>{money(t.receipt.amount)}</b>. {t.receipt.pending ? 'أعلى من الحد: ننتظر موافقة الزبون. لا تشترِ قبلها.' : 'يمكنك الآن استلام الغرض.'}
            </p>
          ) : (
            <p className="text-sm text-muted">سجّل ثمن المشتريات قبل الدفع. حدّ الزبون {money(t.budget ?? 0)}، وما فوقه ينتظر موافقته.</p>
          )}
          <div className="grid grid-cols-2 items-end gap-2">
            <Field label="مبلغ الفاتورة"><LiraInput value={bill.amount} onChange={(amount) => setBill({ ...bill, amount })} /></Field>
            <label className={buttonClass('secondary', 'md', 'cursor-pointer')}>
              {bill.photo ? 'اختيرت الصورة' : 'صورة الفاتورة'}
              <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => setBill({ ...bill, photo: e.target.files?.[0] ?? null })} />
            </label>
          </div>
          <Button type="submit" variant={t.receipt ? 'secondary' : 'primary'} disabled={pending || !bill.amount}>{t.receipt ? 'تعديل الفاتورة' : 'تسجيل الفاتورة'}</Button>
        </form>
      )}

      <Stop title="التسليم" name={t.customer.name} place={t.dropoff} phone={t.customer.phone} done={false}>
        {!t.customer.verified && <p className="text-sm text-gold-deep">رقمه غير مؤكّد: اتصل به قبل الانطلاق.</p>}
        <p className="text-sm">{t.collect > 0 ? <>خذ منه <b className="text-lg text-navy">{money(t.collect)}</b> نقداً</> : 'مدفوع مسبقاً: لا تأخذ منه شيئاً'}</p>
      </Stop>

      {atDoor && (
        <div className="flex flex-col gap-2 rounded-2xl bg-ivory p-4">
          <Field label="رمز المستلم" hint="أربعة أرقام عند الزبون. لا يُطلب قبل التسليم.">
            <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" autoComplete="off" dir="ltr" className="text-center text-2xl tracking-[0.4em]" />
          </Field>
          <label className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-gold-deep underline">
            لا يستطيع إعطاءك الرمز؟ التقط صورة التسليم
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              disabled={pending}
              onChange={(e) => {
                const [photo] = e.target.files ?? [];
                e.target.value = '';
                if (photo) run(async () => courierStep(t.id, { step: 'delivered', proofUrl: await uploadImage(photo) }));
              }}
            />
          </label>
        </div>
      )}

      <FormError message={error} />
      <div className="flex flex-col gap-2">
        {steps.map((s, i) => (
          <Button key={s} type="button" size={i === 0 ? 'lg' : 'md'} variant={i === 0 ? 'primary' : 'secondary'} disabled={pending || (s === 'delivered' && atDoor && code.length !== 4)} onClick={() => run(() => courierStep(t.id, { step: s, ...(s === 'delivered' && atDoor && { code }) }))}>
            {s === 'delivered' && t.collect > 0 ? `قبضت ${money(t.collect)} وسلّمت` : STEP_LABEL[s]}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="sm" aria-expanded={panel === 'chat'} onClick={() => setPanel(panel === 'chat' ? null : 'chat')}>مراسلة الزبون</Button>
        {t.nextSteps.includes('failed') && <Button type="button" variant="ghost" size="sm" aria-expanded={panel === 'fail'} onClick={() => setPanel(panel === 'fail' ? null : 'fail')}>تعذّر التوصيل</Button>}
        {!held && !t.receipt && <Button type="button" variant="ghost" size="sm" className="!text-danger" disabled={pending} onClick={() => confirm('الاعتذار عن هذه التوصيلة؟ سنبحث عن مندوب آخر.') && run(() => dropTask(t.id))}>أعتذر عنها</Button>}
      </div>
      {panel === 'chat' && <DeliveryChat taskId={t.id} quick={QUICK} />}
      {panel === 'fail' && (
        <div className="grid grid-cols-2 gap-2">
          {REASONS[held ? 'picked_up' : 'assigned'].map((reason) => (
            <Button key={reason} type="button" variant="danger" disabled={pending} onClick={() => confirm(`تأكيد: ${DELIVERY_FAIL_LABEL[reason]}؟`) && run(() => courierStep(t.id, { step: 'failed', reason }))}>
              {DELIVERY_FAIL_LABEL[reason]}
            </Button>
          ))}
        </div>
      )}
    </li>
  );
}
