'use client';

import { TOPUP_CHANNEL_LABEL, type WalletOverview, WITHDRAWAL_CHANNEL_LABEL, WITHDRAWAL_CHANNELS, type WithdrawalChannel } from '@dari/contracts';
import { useActionState, useEffect, useState } from 'react';
import { redeemReferral } from '@/actions/growth';
import { moveMoney, requestTopup, requestWithdrawal } from '@/actions/wallet';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { money } from '@/lib/format';
import { requestKey } from '@/lib/request-key';

function Result({ state }: { state: { ok?: boolean; message?: string | null; error?: string | null } }) {
  return state.ok ? <p className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />;
}

export function TopupForm({ channels, minTopup }: Pick<WalletOverview, 'channels' | 'minTopup'>) {
  const [state, action] = useActionState(requestTopup, {});
  const [channel, setChannel] = useState(channels[0]?.channel);
  const target = channels.find((c) => c.channel === channel);
  if (!channels.length) return <p className="text-sm text-muted">الشحن بالتحويل غير متاح الآن. اشحن نقداً عند أي سائق داري أو وكيل شحن معتمد.</p>;
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="١. المحفظة التي تحوّل منها">
        <Select name="channel" value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)}>
          {channels.map((c) => <option key={c.channel} value={c.channel}>{TOPUP_CHANNEL_LABEL[c.channel]}</option>)}
        </Select>
      </Field>
      {target && (
        <div className="rounded-2xl bg-ivory p-3">
          <p className="text-sm text-muted">٢. حوّل المبلغ إلى</p>
          <p className="select-all text-xl font-bold text-navy" dir="ltr">{target.account}</p>
          {target.holder && <p className="text-sm text-muted">باسم: {target.holder}</p>}
        </div>
      )}
      <Field label="٣. المبلغ الذي حوّلته (ل.س)" error={state.fieldErrors?.amount}><Input name="amount" inputMode="decimal" placeholder={`من ${money(minTopup)}`} required /></Field>
      <Field label="٤. رقم العملية من رسالة التحويل" error={state.fieldErrors?.reference}><Input name="reference" dir="ltr" required minLength={4} /></Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="…">أرسلت التحويل</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

/** Transfer to a friend, or (cash-in point) credit a customer who paid cash. */
export function MoveForm({ kind }: { kind: 'transfer' | 'cash-in' }) {
  const [state, action] = useActionState(moveMoney.bind(null, kind), {});
  // One attempt id per filled form; a new one after each success.
  const [key, setKey] = useState('');
  useEffect(() => setKey(requestKey()), [state]);
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
      <input type="hidden" name="key" value={key} />
      <Field label="رقم موبايل المستلم" error={state.fieldErrors?.phone}><Input name="phone" type="tel" dir="ltr" placeholder="09XXXXXXXX" required /></Field>
      <Field label="المبلغ (ل.س)" error={state.fieldErrors?.amount}><Input name="amount" inputMode="decimal" required /></Field>
      {kind === 'transfer' ? <Field label="ملاحظة (اختياري)"><Input name="note" maxLength={120} /></Field> : <span className="text-sm text-muted">استلم المبلغ نقداً أولاً؛ يُخصم من رصيدك.</span>}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton pendingText="…" disabled={!key}>{kind === 'transfer' ? 'حوّل' : 'اشحن للزبون'}</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

/** Earnings out: to a mobile wallet, or cash at the Dari office. */
export function WithdrawForm({ businessId, max }: { businessId?: string; max: number }) {
  const [state, action] = useActionState(requestWithdrawal, {});
  const [channel, setChannel] = useState<WithdrawalChannel>('syriatel_cash');
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
      {businessId && <input type="hidden" name="businessId" value={businessId} />}
      <Field label="المبلغ" hint={`المتاح ${money(Math.max(0, max))}`}><Input name="amount" inputMode="decimal" required /></Field>
      <Field label="إلى">
        <Select name="channel" value={channel} onChange={(e) => setChannel(e.target.value as WithdrawalChannel)}>
          {WITHDRAWAL_CHANNELS.map((c) => <option key={c} value={c}>{WITHDRAWAL_CHANNEL_LABEL[c]}</option>)}
        </Select>
      </Field>
      {channel !== 'office_cash' ? <Field label="رقم حسابك"><Input name="account" dir="ltr" inputMode="tel" required /></Field> : <span />}
      <div className="flex items-center gap-3 sm:col-span-3"><SubmitButton pendingText="…">اطلب السحب</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function RedeemForm() {
  const [state, action] = useActionState(redeemReferral, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <Field label="معك رمز دعوة من صديق؟"><Input name="code" dir="ltr" maxLength={6} className="w-40 uppercase tracking-widest" required /></Field>
      <SubmitButton pendingText="…" variant="secondary">تفعيل</SubmitButton>
      <div className="basis-full"><Result state={state} /></div>
    </form>
  );
}
