'use client';

import type { AdminDelivery } from '@dari/contracts';
import { type FormEvent, useActionState, useState, useTransition } from 'react';
import { assignDelivery, cancelDeliveryByStaff, confirmDelivery, resolveDelivery } from '@/actions/deliveries';
import { Button } from '@/components/ui/button';
import { FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import type { ActionState } from '@/lib/action-result';

const ask = (question: string) => (e: FormEvent<HTMLFormElement>) => {
  if (!window.confirm(question)) e.preventDefault();
};
const Result = ({ state }: { state: ActionState }) => (state.ok ? <p role="status" className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />);

export interface CourierOption {
  id: string;
  label: string;
}

/** What staff can do with one delivery, for the state it is in. */
export function DeliveryDesk({ delivery: d, couriers }: { delivery: AdminDelivery; couriers: CourierOption[] }) {
  const [assigned, assign] = useActionState(assignDelivery.bind(null, d.id), {});
  const [resolved, resolve] = useActionState(resolveDelivery.bind(null, d.id), {});
  const [cancelled, cancel] = useActionState(cancelDeliveryByStaff.bind(null, d.id), {});
  const [confirmed, setConfirmed] = useState<ActionState>({});
  const [pending, start] = useTransition();

  if (d.status === 'failed' && d.pickedUpAt) {
    return (
      <form action={resolve} onSubmit={ask('تأكيد القرار؟')} className="flex flex-col gap-2 rounded-2xl bg-ivory p-3">
        <p className="text-sm font-semibold text-navy">الغرض مع المندوب. ماذا تقرر بعد الاتصال بالزبون؟</p>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="outcome" value="retry" defaultChecked className="size-5 accent-gold" /> يعيد المندوب المحاولة</label>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="radio" name="outcome" value="returned" className="size-5 accent-gold" /> يعود الغرض إلى مصدره، ويُعاد للزبون ما دفعه</label>
        <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" name="payCourier" className="size-5 accent-gold" /> عند الإعادة: ادفع للمندوب أجرة المشوار من داري</label>
        <div className="flex items-center gap-3"><SubmitButton size="sm" pendingText="…">سجّل القرار</SubmitButton><Result state={resolved} /></div>
      </form>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {(d.status === 'requested' || d.status === 'assigned') && (
        <form action={assign} className="flex flex-wrap items-center gap-2">
          <div className="min-w-52 flex-1">
            <Select name="courierId" defaultValue="" aria-label="المندوب" className="!py-2">
              <option value="">{d.courierId ? 'اسحبها وأعدها إلى البحث التلقائي' : 'بحث تلقائي'}</option>
              {couriers.filter((c) => c.id !== d.courierId).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </div>
          <SubmitButton size="sm" variant="secondary" pendingText="…">{d.courierId ? 'غيّر المندوب' : 'أسند'}</SubmitButton>
          <Result state={assigned} />
        </form>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {d.status === 'picked_up' && (
          <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => window.confirm('تأكيد وصولها إلى الزبون بدل المندوب؟ يُحتسب المال فوراً.') && start(async () => setConfirmed(await confirmDelivery(d.id)))}>أكّد التسليم</Button>
        )}
        {!d.orderId && (d.status === 'requested' || d.status === 'assigned' || d.status === 'picked_up') && (
          <form action={cancel} onSubmit={ask('إلغاء التوصيلة وإعادة المال للزبون؟')} className="flex items-center gap-2">
            <Input name="reason" required minLength={3} placeholder="سبب الإلغاء" aria-label="سبب الإلغاء" className="!w-44 !py-2" />
            <SubmitButton size="sm" variant="danger" pendingText="…">إلغاء</SubmitButton>
          </form>
        )}
        <Result state={confirmed.ok || confirmed.error ? confirmed : cancelled} />
      </div>
    </div>
  );
}
