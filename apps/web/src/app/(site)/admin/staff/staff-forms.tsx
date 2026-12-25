'use client';

import {
  PLATFORM_PERMISSION_GROUPS,
  PLATFORM_PERMISSION_LABEL,
  PLATFORM_ROLE_LABEL,
  PLATFORM_ROLE_PERMISSIONS,
  type PlatformPermission,
  type PlatformRole,
  STAFF_ROLES,
} from '@dari/contracts';
import { useActionState, useState } from 'react';
import { addStaff, setAccess } from '@/actions/admin';
import { Field, FormError, Input, Select } from '@/components/ui/primitives';
import { SubmitButton } from '@/components/ui/submit-button';

/** Templates first: «موظف مخصص» means exactly the boxes you tick. */
const ROLE_CHOICES: PlatformRole[] = ['staff', ...STAFF_ROLES.filter((r) => r !== 'staff'), 'courier', 'citizen'];
const ROLE_HINT: Partial<Record<PlatformRole, string>> = {
  staff: 'لا شيء مسبقاً: حدّد بنفسك كل ما يستطيع فعله',
  admin: 'كل الصلاحيات، بما فيها إضافة الموظفين',
  citizen: 'إزالة من الفريق',
  courier: 'مندوب توصيل فقط',
};

function Result({ state }: { state: { ok?: boolean; message?: string | null; error?: string | null } }) {
  return state.ok ? <p className="text-sm font-semibold text-success">{state.message}</p> : <FormError message={state.error} />;
}

/** Role template + permission boxes grouped by area; the template's own boxes are fixed. */
function AccessFields({ initialRole, initialPermissions, grantable }: { initialRole: PlatformRole; initialPermissions: string[]; grantable: PlatformPermission[] }) {
  const [role, setRole] = useState<PlatformRole>(initialRole);
  const [extra, setExtra] = useState<Set<string>>(new Set(initialPermissions));
  const preset = new Set<string>(role === 'admin' ? PLATFORM_PERMISSION_GROUPS.flatMap((g) => g.permissions) : PLATFORM_ROLE_PERMISSIONS[role]);
  const toggle = (p: string) => setExtra((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  const total = new Set([...preset, ...extra]).size;
  return (
    <div className="flex flex-col gap-4">
      <Field label="القالب" hint={ROLE_HINT[role]}>
        <Select name="role" value={role} onChange={(e) => setRole(e.target.value as PlatformRole)}>
          {ROLE_CHOICES.map((r) => (
            <option key={r} value={r}>{PLATFORM_ROLE_LABEL[r]}</option>
          ))}
        </Select>
      </Field>
      {role !== 'admin' && role !== 'citizen' && (
        <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold text-navy">الصلاحيات ({total})</legend>
          {PLATFORM_PERMISSION_GROUPS.map((g) => (
            <div key={g.id} className="rounded-xl bg-ivory p-3">
              <p className="mb-2 text-xs font-bold text-muted">{g.label}</p>
              {g.permissions.map((p) => {
                const fixed = preset.has(p);
                const locked = !fixed && !grantable.includes(p);
                return (
                  <label key={p} className={`flex items-start gap-2 py-1 text-sm ${locked ? 'opacity-40' : ''}`}>
                    <input
                      type="checkbox"
                      name={fixed ? undefined : 'permissions'}
                      value={p}
                      checked={fixed || extra.has(p)}
                      disabled={fixed || locked}
                      onChange={() => toggle(p)}
                      className="mt-0.5 size-4 accent-[#C9A24B]"
                    />
                    <span>{PLATFORM_PERMISSION_LABEL[p]}</span>
                  </label>
                );
              })}
            </div>
          ))}
        </fieldset>
      )}
    </div>
  );
}

export function AddStaffForm({ grantable }: { grantable: PlatformPermission[] }) {
  const [state, action] = useActionState(addStaff, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="رقم الموبايل"><Input name="phone" type="tel" dir="ltr" placeholder="09xxxxxxxx" required /></Field>
        <Field label="الاسم (اختياري)"><Input name="name" /></Field>
      </div>
      <AccessFields initialRole="staff" initialPermissions={[]} grantable={grantable} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="…">إضافة الموظف</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}

export function EditAccessForm({ userId, role, permissions, grantable }: { userId: string; role: PlatformRole; permissions: string[]; grantable: PlatformPermission[] }) {
  const [state, action] = useActionState(setAccess.bind(null, userId), {});
  return (
    <form action={action} className="flex flex-col gap-4 pt-3">
      <AccessFields initialRole={role} initialPermissions={permissions} grantable={grantable} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton size="sm" pendingText="…">حفظ الصلاحيات</SubmitButton>
        <Result state={state} />
      </div>
    </form>
  );
}
