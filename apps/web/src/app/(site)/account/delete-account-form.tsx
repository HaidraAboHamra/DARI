'use client';

import { ACCOUNT_DELETE_PHRASE } from '@dari/contracts';
import { useActionState, useState } from 'react';
import { deleteAccount } from '@/actions/auth';
import { SubmitButton } from '@/components/ui/submit-button';
import { Field, FormError, Input } from '@/components/ui/primitives';

export function DeleteAccountForm() {
  const [state, action] = useActionState(deleteAccount, {});
  const [typed, setTyped] = useState('');
  return (
    <details className="group">
      <summary className="cursor-pointer list-none p-4 font-medium text-danger">حذف الحساب نهائياً</summary>
      <form action={action} className="flex flex-col gap-3 px-4 pb-4">
        <p className="text-sm leading-7 text-muted">
          نمحو رقمك واسمك وأجهزتك ومفضلتك وإشعاراتك وتقييماتك فوراً، ولا يمكن التراجع. تبقى طلباتك السابقة في سجلات التجار دون ما يعرّف بك.
        </p>
        <Field label={`اكتب «${ACCOUNT_DELETE_PHRASE}» للتأكيد`} error={state.fieldErrors?.confirm}>
          <Input name="confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
        <SubmitButton variant="danger" disabled={typed.trim() !== ACCOUNT_DELETE_PHRASE}>
          احذف حسابي
        </SubmitButton>
        <FormError message={state.error} />
      </form>
    </details>
  );
}
