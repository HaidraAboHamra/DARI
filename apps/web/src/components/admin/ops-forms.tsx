'use client';

import {
  type StaffNoteEntity,
  SUPPORT_CATEGORIES,
  SUPPORT_CATEGORY_LABEL,
  SUPPORT_PRIORITIES,
  SUPPORT_PRIORITY_LABEL,
  SUPPORT_STATUSES,
  SUPPORT_STATUS_LABEL,
  type SupportCategory,
  type SupportPriority,
  type SupportStatus,
} from '@dari/contracts';
import { type FormEvent, useActionState } from 'react';
import {
  addStaffNote,
  cancelOrder,
  compensateOrder,
  confirmCustomerPhone,
  issueRecoveryCode,
  openTicket,
  reactivateUser,
  reassignOrder,
  replyMyTicket,
  replyTicket,
  saveContact,
  signOutUser,
  suspendUser,
  updateTicket,
} from '@/actions/ops';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';
import type { ActionState } from '@/lib/action-result';
import { money } from '@/lib/format';

function Result({ state }: { state: ActionState }) {
  if (state.ok && state.message) return <p className="text-sm font-semibold text-success" role="status">{state.message}</p>;
  return <FormError message={state.error} />;
}

/** Asks before an action that cannot be undone. */
const confirmFirst = (question: string) => (e: FormEvent<HTMLFormElement>) => {
  if (!window.confirm(question)) e.preventDefault();
};

export function CancelOrderForm({ id }: { id: string }) {
  const [state, action] = useActionState(cancelOrder.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('إلغاء الطلب نهائياً؟ يُعاد المخزون وأي مبلغ دُفع من المحفظة.')} className="flex flex-col gap-2">
      <Field label="سبب الإلغاء" error={state.fieldErrors?.reason}>
        <Input name="reason" required minLength={3} placeholder="مثلاً: المتجر مغلق ولم يرد" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton variant="danger" size="sm" pendingText="…">إلغاء الطلب</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function ReassignForm({ id }: { id: string }) {
  const [state, action] = useActionState(reassignOrder.bind(null, id), {});
  return (
    <form action={action} className="flex flex-col gap-2">
      <Field label="جوال المندوب الجديد" hint="اتركه فارغاً لإعادة الطلب إلى لوحة المندوبين" error={state.fieldErrors?.phone}>
        <Input name="phone" type="tel" dir="ltr" placeholder="09xxxxxxxx" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton variant="secondary" size="sm" pendingText="…">إعادة الإسناد</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function CompensateForm({ id, max }: { id: string; max: number }) {
  const [state, action] = useActionState(compensateOrder.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('إضافة التعويض إلى محفظة العميل؟')} className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="المبلغ (ل.س)" hint={`حتى ${money(max)}`} error={state.fieldErrors?.amount}>
          <Input name="amount" inputMode="decimal" required />
        </Field>
        <Field label="السبب" error={state.fieldErrors?.reason}>
          <Input name="reason" required minLength={3} placeholder="مثلاً: وصل الطلب ناقصاً" />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton size="sm" pendingText="…">تعويض العميل</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function NoteForm({ entityType, entityId, path }: { entityType: StaffNoteEntity; entityId: string; path: string }) {
  const [state, action] = useActionState(addStaffNote.bind(null, entityType, entityId, path), {});
  return (
    <form action={action} key={state.ok ? Date.now() : 'note'} className="flex flex-col gap-2">
      <Textarea name="body" rows={2} required minLength={2} placeholder="ملاحظة داخلية للفريق (لا يراها العميل)" aria-label="ملاحظة داخلية" />
      <div className="flex items-center gap-3">
        <SubmitButton variant="secondary" size="sm" pendingText="…">إضافة ملاحظة</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function SuspendForm({ id }: { id: string }) {
  const [state, action] = useActionState(suspendUser.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('إيقاف الحساب؟ سيُسجَّل خروجه من كل الأجهزة ولن يستطيع الدخول.')} className="flex flex-col gap-2">
      <Field label="سبب الإيقاف" error={state.fieldErrors?.reason}>
        <Input name="reason" required minLength={3} placeholder="مثلاً: احتيال في الطلبات" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton variant="danger" size="sm" pendingText="…">إيقاف الحساب</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function ReactivateButton({ id }: { id: string }) {
  const [state, action] = useActionState(reactivateUser.bind(null, id), {});
  return (
    <form action={action} className="flex items-center gap-3">
      <SubmitButton size="sm" pendingText="…">إعادة التفعيل</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function SignOutButton({ id }: { id: string }) {
  const [state, action] = useActionState(signOutUser.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('تسجيل خروجه من كل الأجهزة؟')} className="flex items-center gap-3">
      <SubmitButton variant="ghost" size="sm" pendingText="…">خروج من كل الأجهزة</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function TicketReplyForm({ id, canReply }: { id: string; canReply: boolean }) {
  const [state, action] = useActionState(replyTicket.bind(null, id), {});
  if (!canReply) return null;
  return (
    <form action={action} key={state.ok ? Date.now() : 'reply'} className="flex flex-col gap-2">
      <Textarea name="body" rows={3} required placeholder="اكتب ردك…" aria-label="الرد" />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" pendingText="…">إرسال</SubmitButton>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="internal" className="size-4 accent-[var(--color-gold)]" /> ملاحظة داخلية فقط
        </label>
        <Result state={state} />
      </div>
    </form>
  );
}

export function TicketUpdateForm({
  id,
  status,
  priority,
  assigneeId,
  agents,
}: {
  id: string;
  status: SupportStatus;
  priority: SupportPriority;
  assigneeId: string | null;
  agents: { id: string; name: string | null }[];
}) {
  const [state, action] = useActionState(updateTicket.bind(null, id), {});
  return (
    <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
      <Field label="الحالة">
        <Select name="status" defaultValue={status}>
          {SUPPORT_STATUSES.map((s) => <option key={s} value={s}>{SUPPORT_STATUS_LABEL[s]}</option>)}
        </Select>
      </Field>
      <Field label="الأولوية">
        <Select name="priority" defaultValue={priority}>
          {SUPPORT_PRIORITIES.map((p) => <option key={p} value={p}>{SUPPORT_PRIORITY_LABEL[p]}</option>)}
        </Select>
      </Field>
      <Field label="الموظف المسؤول">
        <Select name="assigneeId" defaultValue={assigneeId ?? ''}>
          <option value="">— بلا موظف —</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name ?? 'موظف'}</option>)}
        </Select>
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton variant="secondary" size="sm" pendingText="…">حفظ</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function OpenTicketForm({ orderId, rideId, category }: { orderId?: string; rideId?: string; category?: SupportCategory }) {
  const [state, action] = useActionState(openTicket, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      {orderId && <input type="hidden" name="orderId" value={orderId} />}
      {rideId && <input type="hidden" name="rideId" value={rideId} />}
      <Field label="نوع المشكلة" error={state.fieldErrors?.category}>
        <Select name="category" defaultValue={category ?? (orderId ? 'order' : rideId ? 'ride' : 'other')}>
          {SUPPORT_CATEGORIES.map((c) => <option key={c} value={c}>{SUPPORT_CATEGORY_LABEL[c]}</option>)}
        </Select>
      </Field>
      <Field label="العنوان" error={state.fieldErrors?.subject}>
        <Input name="subject" required minLength={3} maxLength={120} placeholder="مثلاً: وصل الطلب بارداً" />
      </Field>
      <Field label="التفاصيل" error={state.fieldErrors?.body}>
        <Textarea name="body" rows={4} required minLength={5} placeholder="اشرح ما حدث، ومتى" />
      </Field>
      <div className="flex items-center gap-3">
        <SubmitButton pendingText="…">إرسال للدعم</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function MyReplyForm({ id }: { id: string }) {
  const [state, action] = useActionState(replyMyTicket.bind(null, id), {});
  return (
    <form action={action} key={state.ok ? Date.now() : 'mine'} className="flex flex-col gap-2">
      <Textarea name="body" rows={3} required placeholder="اكتب ردك…" aria-label="ردك" />
      <div className="flex items-center gap-3">
        <SubmitButton size="sm" pendingText="…">إرسال</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

/** For a person on the phone who forgot their password: staff read the code out to them. */
export function RecoveryCodeButton({ id }: { id: string }) {
  const [state, action] = useActionState(issueRecoveryCode.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('تأكّدت أن المتصل هو صاحب هذا الرقم؟ من يأخذ الرمز يدخل إلى الحساب.')} className="flex flex-col gap-2">
      {state.code ? (
        <div className="rounded-2xl bg-champagne/40 p-3 text-center" role="status">
          <p dir="ltr" className="font-mono text-2xl font-bold tracking-widest text-navy select-all">{`${state.code.code.slice(0, 4)}-${state.code.code.slice(4)}`}</p>
          <p className="mt-1 text-xs text-muted">يكتبه في «نسيت كلمة السر» مع كلمة جديدة. صالح {state.code.expiresInMinutes} دقيقة ولمرة واحدة.</p>
        </div>
      ) : (
        <SubmitButton variant="secondary" size="sm" pendingText="…">أعطه رمز استعادة</SubmitButton>
      )}
      <FormError message={state.error} />
    </form>
  );
}

export function ConfirmPhoneButton({ id }: { id: string }) {
  const [state, action] = useActionState(confirmCustomerPhone.bind(null, id), {});
  return (
    <form action={action} onSubmit={confirmFirst('اتصلت بهذا الرقم وتأكّدت أن صاحبه هو من فتح الحساب؟')} className="flex flex-col gap-2">
      <SubmitButton variant="secondary" size="sm" pendingText="…">أكّد الرقم</SubmitButton>
      <Result state={state} />
    </form>
  );
}

export function ContactForm({ supportPhone }: { supportPhone: string | null }) {
  const [state, action] = useActionState(saveContact, {});
  return (
    <form action={action} className="card flex flex-wrap items-end gap-3 p-4">
      <div className="min-w-56 flex-1">
        <Field label="رقم دعم داري الظاهر للناس" hint="يظهر لمن نسي كلمة السر، ولمن يتابع توصيلة. اتركه فارغاً لإخفائه" error={state.fieldErrors?.supportPhone}>
          <Input name="supportPhone" type="tel" dir="ltr" placeholder="09xxxxxxxx" defaultValue={supportPhone ?? ''} />
        </Field>
      </div>
      <SubmitButton variant="secondary" pendingText="…">حفظ</SubmitButton>
      <Result state={state} />
    </form>
  );
}
