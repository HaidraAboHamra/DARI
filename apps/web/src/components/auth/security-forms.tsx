'use client';

import { PASSWORD_MIN, SIGN_IN_PROVIDER_LABEL, type SignInProvider } from '@dari/contracts';
import { useActionState } from 'react';
import { confirmPhone, requestOtp, setPassword, unlinkProvider } from '@/actions/auth';
import { FormError } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import type { ActionState } from '@/lib/action-result';
import { CodeField, PasswordField } from './fields';

function Result({ state }: { state: ActionState }) {
  if (state.ok && state.message) return <p className="text-sm font-semibold text-success" role="status">{state.message}</p>;
  return <FormError message={state.error} />;
}

export function SetPasswordForm({ change }: { change: boolean }) {
  const [state, action] = useActionState(setPassword, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      {change && <PasswordField name="current" label="كلمة السر الحالية" autoComplete="current-password" error={state.fieldErrors?.current} />}
      <PasswordField label={change ? 'الجديدة' : 'اختر كلمة سر'} autoComplete="new-password" minLength={PASSWORD_MIN} error={state.fieldErrors?.password} hint={`${PASSWORD_MIN} أحرف أو أرقام على الأقل`} />
      <Result state={state} />
      <SubmitButton className="self-start" pendingText="جارٍ الحفظ…">{change ? 'غيّر كلمة السر' : 'احفظ كلمة السر'}</SubmitButton>
    </form>
  );
}

/** Proves the number with a code; the person stays signed in. */
export function ConfirmPhone({ phone }: { phone: string }) {
  const [sent, send] = useActionState(requestOtp, {});
  const [done, confirm] = useActionState(confirmPhone, {});
  if (!sent.ok) {
    return (
      <form action={send} className="flex flex-wrap items-center gap-3">
        <input type="hidden" name="phone" value={phone} />
        <SubmitButton variant="secondary" size="sm" pendingText="جارٍ الإرسال…">أكّد رقمي برمز</SubmitButton>
        <FormError message={sent.error} />
      </form>
    );
  }
  return (
    <form action={confirm} className="flex flex-col gap-3">
      <input type="hidden" name="phone" value={phone} />
      <CodeField error={done.fieldErrors?.code} autoFocus />
      <Result state={done} />
      <SubmitButton className="self-start" pendingText="جارٍ التحقق…">تأكيد</SubmitButton>
    </form>
  );
}

export function UnlinkButton({ provider }: { provider: SignInProvider }) {
  const [state, action] = useActionState(unlinkProvider.bind(null, provider), {});
  return (
    <form action={action} onSubmit={(e) => { if (!window.confirm(`فصل ${SIGN_IN_PROVIDER_LABEL[provider]} عن حسابك؟`)) e.preventDefault(); }} className="flex flex-col items-end gap-2">
      <SubmitButton variant="ghost" size="sm" pendingText="…">فصل</SubmitButton>
      <FormError message={state.error} />
    </form>
  );
}
