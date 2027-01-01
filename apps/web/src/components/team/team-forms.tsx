'use client';

import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, LEDGER_CATEGORY_LABEL, liraText, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, TASK_SIZES } from '@dari/contracts';
import { useActionState, useState, useTransition } from 'react';
import { addLedgerEntry, addMember, createDepartment, createTask, recordPayout, reviewTask, saveShares } from '@/actions/team';
import { Button } from '@/components/ui/button';
import { SubmitButton } from '@/components/ui/submit-button';
import { Field, FormError, Input, Select, Textarea } from '@/components/ui/primitives';
import type { ActionState } from '@/lib/action-result';

function Result({ state }: { state: ActionState }) {
  return state.ok ? (
    <p role="status" className="text-sm font-semibold text-success">
      {state.message}
    </p>
  ) : (
    <FormError message={state.error} />
  );
}

/** One-click action (approve, delete, close…) with an optional confirmation. */
export function ActionButton({
  action,
  children,
  confirm,
  variant = 'secondary',
  size = 'sm',
}: {
  action: () => Promise<ActionState>;
  children: React.ReactNode;
  confirm?: string;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'night';
  size?: 'sm' | 'md';
}) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<ActionState>({});
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        variant={variant}
        size={size}
        disabled={pending}
        aria-busy={pending}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          start(async () => setState(await action()));
        }}
      >
        {pending ? '…' : children}
      </Button>
      {state.error && <span className="text-xs font-medium text-danger">{state.error}</span>}
    </span>
  );
}

/** Approve straight away; reject asks for a short reason the member will see. */
export function ReviewButtons({ taskId }: { taskId: string }) {
  const [rejecting, setRejecting] = useState(false);
  const [state, action] = useActionState(reviewTask.bind(null, taskId, 'rejected'), {});
  if (rejecting)
    return (
      <form action={action} className="flex w-full flex-wrap items-center gap-2">
        <Input name="note" placeholder="سبب الرفض (يراه العضو)" className="min-w-0 flex-1 !py-2" autoFocus />
        <SubmitButton size="sm" variant="danger">
          رفض
        </SubmitButton>
        <Button type="button" size="sm" variant="ghost" onClick={() => setRejecting(false)}>
          إلغاء
        </Button>
        <Result state={state} />
      </form>
    );
  return (
    <span className="flex gap-2">
      <ActionButton variant="primary" action={() => reviewTask(taskId, 'approved', {}, new FormData())}>
        اعتماد
      </ActionButton>
      <Button type="button" size="sm" variant="danger" onClick={() => setRejecting(true)}>
        رفض
      </Button>
    </span>
  );
}

export interface TaskFormDepartment {
  id: string;
  name: string;
  /** Members this person may log work for (heads/admins: everyone; members: themselves). */
  members: { userId: string; name: string }[];
}

/** Log a task: department, who did it, what, how big, when. */
export function TaskForm({ departments, today, canAssign, submitLabel }: { departments: TaskFormDepartment[]; today: string; canAssign: boolean; submitLabel: string }) {
  const [state, action] = useActionState(createTask, {});
  const [depId, setDepId] = useState(departments[0]?.id ?? '');
  const [points, setPoints] = useState(3);
  const dep = departments.find((d) => d.id === depId);
  if (!departments.length) return <p className="text-sm text-muted">لا توجد أقسام فعّالة بعد.</p>;
  return (
    <form action={action} key={state.ok ? state.message : 'form'} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="القسم">
        <Select name="departmentId" value={depId} onChange={(e) => setDepId(e.target.value)}>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      {canAssign ? (
        <Field label="من أنجزها">
          <Select name="assigneeId" key={depId}>
            {dep?.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : (
        <Field label="تاريخ الإنجاز">
          <Input name="doneOn" type="date" defaultValue={today} max={today} required />
        </Field>
      )}
      <div className="sm:col-span-2">
        <Field label="المهمة">
          <Input name="title" required minLength={3} maxLength={160} placeholder="مثال: تصميم شاشة الدفع" />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <span className="text-sm font-semibold text-navy">حجم المهمة (النقاط)</span>
        <div className="mt-1.5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="حجم المهمة">
          {TASK_SIZES.map((s) => (
            <button
              key={s.points}
              type="button"
              role="radio"
              aria-checked={points === s.points}
              onClick={() => setPoints(s.points)}
              className={`h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${points === s.points ? 'border-navy bg-navy text-champagne' : 'border-sand bg-white text-navy hover:border-gold'}`}
            >
              {s.labelAr} · {s.points}
            </button>
          ))}
          <label className="flex items-center gap-2 text-sm text-muted">
            أو
            <Input name="points" inputMode="numeric" value={points} onChange={(e) => setPoints(Number(e.target.value.replace(/\D/g, '')) || 0)} className="!w-20 !py-2 text-center" aria-label="عدد النقاط" />
            نقطة
          </label>
        </div>
      </div>
      {canAssign && (
        <Field label="تاريخ الإنجاز">
          <Input name="doneOn" type="date" defaultValue={today} max={today} required />
        </Field>
      )}
      <div className={canAssign ? '' : 'sm:col-span-2'}>
        <Field label="تفاصيل (اختياري)">
          <Textarea name="details" rows={1} maxLength={2000} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="…">{submitLabel}</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

/** Income or expense. Automatic platform income (subscriptions) needs no entry here. */
export function LedgerForm({ today }: { today: string }) {
  const [state, action] = useActionState(addLedgerEntry, {});
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const categories = kind === 'income' ? INCOME_CATEGORIES.filter((c) => c !== 'subscriptions') : EXPENSE_CATEGORIES;
  return (
    <form action={action} key={state.ok ? state.message : 'form'} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <input type="hidden" name="kind" value={kind} />
      <div className="flex gap-2 sm:col-span-3" role="radiogroup" aria-label="نوع الحركة">
        {(['expense', 'income'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`h-11 flex-1 rounded-full border text-sm font-bold transition-colors ${kind === k ? (k === 'income' ? 'border-success bg-success text-white' : 'border-danger bg-danger text-white') : 'border-sand bg-white text-navy'}`}
          >
            {k === 'income' ? '+ دخل' : '− مصروف'}
          </button>
        ))}
      </div>
      <Field label="التصنيف">
        <Select name="category" key={kind}>
          {categories.map((c) => (
            <option key={c} value={c}>
              {LEDGER_CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="المبلغ (ل.س)">
        <Input name="amount" inputMode="decimal" required placeholder="0" />
      </Field>
      <Field label="التاريخ">
        <Input name="occurredOn" type="date" defaultValue={today} max={today} required />
      </Field>
      <Field label="طريقة الدفع">
        <Select name="method">
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={kind === 'income' ? 'من (الجهة الدافعة)' : 'إلى (الجهة المستلمة)'}>
        <Input name="counterparty" maxLength={120} />
      </Field>
      <Field label="ملاحظة">
        <Input name="note" maxLength={500} />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <SubmitButton pendingText="…">{kind === 'income' ? 'تسجيل الدخل' : 'تسجيل المصروف'}</SubmitButton>
        <Result state={state} />
      </div>
      <p className="text-xs text-muted sm:col-span-3">اشتراكات الأنشطة تُسجّل كدخل تلقائياً عند تسجيل دفعة الاشتراك من لوحة الإدارة.</p>
    </form>
  );
}

export function PayoutForm({ userId, due, today }: { userId: string; due: number; today: string }) {
  const [state, action] = useActionState(recordPayout, {});
  return (
    <form action={action} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="userId" value={userId} />
      <Field label="المبلغ">
        <Input name="amount" inputMode="decimal" defaultValue={liraText(due)} required />
      </Field>
      <Field label="الطريقة">
        <Select name="method">
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {PAYMENT_METHOD_LABEL[m]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="التاريخ">
        <Input name="paidOn" type="date" defaultValue={today} required />
      </Field>
      <Field label="مرجع / إيصال">
        <Input name="reference" maxLength={120} />
      </Field>
      <SubmitButton size="md" pendingText="…">
        دفع
      </SubmitButton>
      <div className="sm:col-span-5">
        <Result state={state} />
      </div>
    </form>
  );
}

export function SharesForm({ departments }: { departments: { id: string; name: string; shareBps: number }[] }) {
  const [state, action] = useActionState(saveShares, {});
  const [values, setValues] = useState(departments.map((d) => String(d.shareBps / 100)));
  const total = values.reduce((a, v) => a + (Number(v.replace(',', '.')) || 0), 0);
  const ok = Math.abs(total - 100) < 0.001;
  return (
    <form action={action} className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {departments.map((d, i) => (
          <li key={d.id} className="flex items-center gap-3">
            <input type="hidden" name="departmentId" value={d.id} />
            <span className="flex-1 font-semibold text-navy">{d.name}</span>
            <Input
              name="percent"
              inputMode="decimal"
              value={values[i]}
              onChange={(e) => setValues((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
              className="!w-24 !py-2 text-center"
              aria-label={`نسبة ${d.name}`}
            />
            <span className="w-4 text-muted">٪</span>
          </li>
        ))}
      </ul>
      <p className={`text-sm font-bold ${ok ? 'text-success' : 'text-danger'}`}>المجموع: {total.toLocaleString('ar-SY')}٪ {ok ? '✓' : '— يجب أن يكون 100٪'}</p>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="…" disabled={!ok}>
          حفظ النسب
        </SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function DepartmentForm() {
  const [state, action] = useActionState(createDepartment, {});
  return (
    <form action={action} key={state.ok ? state.message : 'form'} className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1">
        <Field label="قسم جديد">
          <Input name="name" required minLength={2} maxLength={60} placeholder="اسم القسم" />
        </Field>
      </div>
      <SubmitButton pendingText="…">إضافة</SubmitButton>
      <div className="w-full">
        <Result state={state} />
      </div>
    </form>
  );
}

export function MemberForm({ departments }: { departments: { id: string; name: string }[] }) {
  const [state, action] = useActionState(addMember, {});
  return (
    <form action={action} key={state.ok ? state.message : 'form'} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field label="رقم الجوال">
        <Input name="phone" type="tel" dir="ltr" required placeholder="09xx xxx xxx" />
      </Field>
      <Field label="الاسم">
        <Input name="name" maxLength={80} />
      </Field>
      <Field label="القسم">
        <Select name="departmentId">
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </Select>
      </Field>
      <label className="flex min-h-11 items-center gap-2 self-end text-sm font-semibold text-navy">
        <input type="checkbox" name="isHead" className="size-5 accent-[#C9A24B]" /> رئيس القسم (يعتمد المهام)
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <SubmitButton pendingText="…">إضافة للفريق</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}
