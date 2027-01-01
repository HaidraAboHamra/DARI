'use client';

import { PASSWORD_MIN } from '@dari/contracts';
import { useActionState } from 'react';
import { acceptInvite, joinTeam } from '@/actions/invites';
import { FormError } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import { PasswordField, PhoneField } from './fields';

export function JoinForm({ token }: { token: string }) {
  const [state, action] = useActionState(joinTeam.bind(null, token), {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <PhoneField autoComplete="username" defaultValue={state.phone} error={state.fieldErrors?.phone} hint="تدخل به في كل مرة، فتأكّد منه" />
      <PasswordField label="اختر كلمة سر" autoComplete="new-password" minLength={PASSWORD_MIN} error={state.fieldErrors?.password} hint={`${PASSWORD_MIN} أحرف أو أرقام على الأقل، ولا يراها أحد غيرك`} />
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الدخول…">انضم وادخل</SubmitButton>
    </form>
  );
}

export function AcceptForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInvite.bind(null, token), {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormError message={state.error} />
      <SubmitButton size="lg" pendingText="جارٍ الانضمام…">انضم بهذا الحساب</SubmitButton>
    </form>
  );
}
