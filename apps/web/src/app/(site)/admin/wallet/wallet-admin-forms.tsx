'use client';

import { CASH_IN_KIND_LABEL, CASH_IN_KINDS, type CommissionSettings, liraText, TOPUP_CHANNEL_LABEL, TOPUP_CHANNELS, VERTICAL_META, VERTICALS, type WalletSettings, type WithdrawalSettings } from '@dari/contracts';
import { useActionState } from 'react';
import { adjustWallet, decideTopup, decideWithdrawal, disableCashInPoint, saveCashInPoint, saveCommissions, saveWalletSettings, saveWithdrawalSettings } from '@/actions/wallet';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

function Result({ state }: { state: { ok?: boolean; message?: string | null; error?: string | null } }) {
  return state.ok ? (state.message ? <p className="text-sm font-semibold text-success">{state.message}</p> : null) : <FormError message={state.error} />;
}

export function DecideTopup({ id }: { id: string }) {
  const [approved, approve] = useActionState(decideTopup.bind(null, id, true), {});
  const [rejected, reject] = useActionState(decideTopup.bind(null, id, false), {});
  return (
    <div className="flex flex-wrap items-end gap-2">
      <form action={approve}>
        <SubmitButton pendingText="…">مطابق، أضف الرصيد</SubmitButton>
      </form>
      <form action={reject} className="flex items-end gap-2">
        <Input name="reason" placeholder="سبب الرفض" required minLength={3} className="w-44" />
        <SubmitButton pendingText="…" variant="ghost">رفض</SubmitButton>
      </form>
      <Result state={approved.error ? approved : rejected} />
    </div>
  );
}

export function PointForm() {
  const [state, action] = useActionState(saveCashInPoint, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
      <Field label="رقم الموبايل" error={state.fieldErrors?.phone}><Input name="phone" type="tel" dir="ltr" required /></Field>
      <Field label="النوع"><Select name="kind">{CASH_IN_KINDS.map((k) => <option key={k} value={k}>{CASH_IN_KIND_LABEL[k]}</option>)}</Select></Field>
      <Field label="الاسم الظاهر للزبون" error={state.fieldErrors?.label}><Input name="label" placeholder="مثلاً: بقالية الأمل" required /></Field>
      <Field label="حد النقد المسموح (ل.س)" hint="كم يمكن أن يحمل من نقد داري قبل التسليم"><Input name="creditLimit" inputMode="decimal" defaultValue="0" /></Field>
      <div className="flex items-center gap-3 sm:col-span-4"><SubmitButton pendingText="…">حفظ نقطة الشحن</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function DisablePoint({ userId }: { userId: string }) {
  const [state, action] = useActionState(disableCashInPoint.bind(null, userId), {});
  return (
    <form action={action}>
      <SubmitButton pendingText="…" variant="ghost">إيقاف</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function AdjustForm() {
  const [state, action] = useActionState(adjustWallet, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
      <Field label="رقم الموبايل"><Input name="phone" type="tel" dir="ltr" required /></Field>
      <Field label="العملية"><Select name="direction"><option value="credit">إضافة للرصيد</option><option value="debit">خصم من الرصيد</option></Select></Field>
      <Field label="المبلغ (ل.س)"><Input name="amount" inputMode="decimal" required /></Field>
      <Field label="السبب" hint="مثلاً: تسليم نقد للمكتب"><Input name="reason" required minLength={3} /></Field>
      <div className="flex items-center gap-3 sm:col-span-4"><SubmitButton pendingText="…">تنفيذ التسوية</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function SettingsForm({ settings }: { settings: WalletSettings }) {
  const [state, action] = useActionState(saveWalletSettings, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {TOPUP_CHANNELS.map((c) => (
        <fieldset key={c} className="grid grid-cols-1 gap-3 rounded-2xl border border-sand p-3 sm:grid-cols-[auto_1fr_1fr] sm:items-end">
          <label className="flex min-h-11 items-center gap-2 font-semibold text-navy">
            <input type="checkbox" name={`${c}.enabled`} defaultChecked={settings.channels[c].enabled} className="size-5 accent-gold" />
            {TOPUP_CHANNEL_LABEL[c]}
          </label>
          <Field label="الرقم الذي يحوّل له الزبون"><Input name={`${c}.account`} dir="ltr" defaultValue={settings.channels[c].account} /></Field>
          <Field label="اسم صاحب الحساب"><Input name={`${c}.holder`} defaultValue={settings.channels[c].holder} /></Field>
        </fieldset>
      ))}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="أقل شحن"><Input name="minTopup" inputMode="decimal" defaultValue={liraText(settings.minTopup)} /></Field>
        <Field label="أعلى شحن"><Input name="maxTopup" inputMode="decimal" defaultValue={liraText(settings.maxTopup)} /></Field>
        <Field label="حد التحويل اليومي للشخص"><Input name="dailyTransferLimit" inputMode="decimal" defaultValue={liraText(settings.dailyTransferLimit)} /></Field>
        <Field label="حد الشحن اليومي لكل نقطة"><Input name="dailyCashInLimit" inputMode="decimal" defaultValue={liraText(settings.dailyCashInLimit)} /></Field>
      </div>
      <div className="flex items-center gap-3"><SubmitButton pendingText="…">حفظ الإعدادات</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function CommissionsForm({ settings, businesses }: { settings: CommissionSettings; businesses: Record<string, string> }) {
  const [state, action] = useActionState(saveCommissions.bind(null, settings), {});
  const pct = (bps: number | undefined) => (bps === undefined ? '' : String(bps / 100));
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label="العمولة العامة %" hint="لأي قطاع بلا نسبة خاصة"><Input name="default" inputMode="decimal" defaultValue={pct(settings.defaultBps)} /></Field>
        {VERTICALS.map((v) => (
          <Field key={v} label={`${VERTICAL_META[v].labelAr} %`}><Input name={`v.${v}`} inputMode="decimal" placeholder="العامة" defaultValue={pct(settings.byVertical[v])} /></Field>
        ))}
      </div>
      {Object.keys(settings.byBusiness).length > 0 && (
        <ul className="flex flex-col gap-2 rounded-2xl border border-sand p-3 text-sm">
          {Object.entries(settings.byBusiness).map(([id, bps]) => (
            <li key={id} className="flex items-center gap-3">
              <span className="flex-1 font-semibold text-navy">{businesses[id] ?? id}</span>
              <span>{bps / 100}%</span>
              <label className="flex items-center gap-1 text-muted"><input type="checkbox" name={`drop.${id}`} className="size-4 accent-danger" /> حذف</label>
            </li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
        <Field label="نسبة خاصة لمنشأة: الرابط المختصر" hint="مثلاً: مطعم-الشام أو رابط صفحتها"><Input name="businessSlug" /></Field>
        <Field label="نسبتها %"><Input name="businessRate" inputMode="decimal" /></Field>
        <Field label="حد ديون العمولة لكل منشأة (ل.س)" hint="عمولات الطلبات النقدية قبل التسوية"><Input name="businessCreditLimit" inputMode="decimal" defaultValue={liraText(settings.businessCreditLimit)} /></Field>
      </div>
      <div className="flex items-center gap-3"><SubmitButton pendingText="…">حفظ العمولات</SubmitButton><Result state={state} /></div>
    </form>
  );
}

export function DecideWithdrawal({ id }: { id: string }) {
  const [paid, pay] = useActionState(decideWithdrawal.bind(null, id, true), {});
  const [rejected, reject] = useActionState(decideWithdrawal.bind(null, id, false), {});
  return (
    <div className="flex flex-wrap items-end gap-2">
      <form action={pay} className="flex items-end gap-2">
        <Input name="reference" placeholder="رقم عملية التحويل" className="w-44" dir="ltr" />
        <SubmitButton pendingText="…">حوّلت المبلغ</SubmitButton>
      </form>
      <form action={reject} className="flex items-end gap-2">
        <Input name="reason" placeholder="سبب الرفض" required minLength={3} className="w-44" />
        <SubmitButton pendingText="…" variant="ghost">رفض وإرجاع</SubmitButton>
      </form>
      <Result state={paid.error ? paid : rejected} />
    </div>
  );
}

export function WithdrawalSettingsForm({ settings }: { settings: WithdrawalSettings }) {
  const [state, action] = useActionState(saveWithdrawalSettings, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
      <Field label="أقل مبلغ للسحب (ل.س)"><Input name="minAmount" inputMode="decimal" defaultValue={liraText(settings.minAmount)} /></Field>
      <Field label="طلبات معلّقة لكل محفظة"><Input name="maxPending" inputMode="numeric" defaultValue={settings.maxPending} /></Field>
      <div className="flex items-center gap-3"><SubmitButton pendingText="…">حفظ</SubmitButton><Result state={state} /></div>
    </form>
  );
}
