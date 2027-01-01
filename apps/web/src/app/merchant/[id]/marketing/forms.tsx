'use client';

import { useActionState } from 'react';
import { sendBroadcast } from '@/actions/marketing';
import { SubmitButton } from '@/components/ui/submit-button';
import { Field, FormError, Input, Textarea } from '@/components/ui/primitives';

export function BroadcastForm({ businessId, audience }: { businessId: string; audience: number }) {
  const [state, action] = useActionState(sendBroadcast.bind(null, businessId), {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <Field label="العنوان"><Input name="title" required minLength={3} maxLength={100} placeholder="عرض نهاية الأسبوع" /></Field>
      <Field label="الرسالة"><Textarea name="body" required minLength={5} maxLength={400} /></Field>
      <div className="flex items-center gap-3">
        <SubmitButton disabled={audience === 0} pendingText="جارٍ الإرسال…">إرسال إلى {audience} زبون</SubmitButton>
        {state.ok && <span className="text-sm font-semibold text-success">{state.message}</span>}
      </div>
      <FormError message={state.error} />
      <p className="text-xs text-muted">تصل الرسالة كإشعار داخل داري فقط للزبائن الذين وافقوا على متابعتك. رسالة واحدة يومياً كحد أقصى.</p>
    </form>
  );
}
