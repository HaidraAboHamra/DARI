'use client';

import { PASSWORD_MIN } from '@dari/contracts';
import { useActionState } from 'react';
import { completeSignIn, recover } from '@/actions/auth';
import { Field, FormError, Input } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { PasswordField, PhoneField } from './fields';

export function RecoverForm() {
  const [state, action] = useActionState(recover, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <PhoneField autoComplete="username" defaultValue={state.phone} error={state.fieldErrors?.phone} />
      <Field label="الرمز من الدعم" error={state.fieldErrors?.code}>
        <Input name="code" dir="ltr" required autoComplete="off" autoCapitalize="characters" maxLength={12} placeholder="ABCD-2345" className="text-center tracking-[0.25em] uppercase" />
      </Field>
      <PasswordField label="كلمة السر الجديدة" autoComplete="new-password" minLength={PASSWORD_MIN} error={state.fieldErrors?.password} hint={`${PASSWORD_MIN} أحرف أو أرقام على الأقل`} />
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الحفظ…">احفظ وادخل</SubmitButton>
    </form>
  );
}

export function CompleteForm({ name }: { name: string | null }) {
  const [state, action] = useActionState(completeSignIn, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="الاسم" error={state.fieldErrors?.name}>
        <Input name="name" autoComplete="name" required minLength={2} maxLength={80} defaultValue={state.name ?? name ?? undefined} />
      </Field>
      <PhoneField defaultValue={state.phone} error={state.fieldErrors?.phone} hint="يتصل بك المندوب على هذا الرقم" />
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الدخول…">ادخل إلى داري</SubmitButton>
    </form>
  );
}
