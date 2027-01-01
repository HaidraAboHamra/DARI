import { type AdminUserRow, PLATFORM_PERMISSION_LABEL, PLATFORM_ROLE_LABEL, type PlatformPermission, platformPermissionsOf } from '@dari/contracts';
import type { Metadata } from 'next';
import { Badge, EmptyState, PageHeader, SectionHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { AddStaffForm, EditAccessForm } from './staff-forms';

export const metadata: Metadata = { title: 'الموظفون والصلاحيات' };

/**
 * The team: add an employee and tick exactly what they may do, area by area. Nobody can grant
 * more than they hold; only a full admin makes admins or lets others add employees.
 */
export default async function StaffPage() {
  const { user, can } = await requirePermission('/admin/staff', 'users.roles', 'users.view');
  const team = await api<AdminUserRow[]>('/admin/users/search', { query: { role: 'team', limit: 100 } });
  const mine = platformPermissionsOf(user);
  const grantable: PlatformPermission[] = user.role === 'admin' ? mine : mine.filter((p) => p !== 'users.roles');
  const manage = can('users.roles');

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="الموظفون والصلاحيات" subtitle="أضف موظفاً لكل عمل على حدة وحدد صلاحياته بدقة" />

      {manage && (
        <section className="card p-5">
          <SectionHeader title="إضافة موظف" />
          <AddStaffForm grantable={grantable} />
          <p className="mt-3 text-xs text-muted">
            اختر قالباً جاهزاً أو «موظف بصلاحيات مخصصة» ثم علّم ما يحتاجه فقط. تُطبّق الصلاحيات فور دخوله التالي، وكل تغيير يُسجّل في سجل العمليات.
          </p>
        </section>
      )}

      <section>
        <SectionHeader title="الفريق" count={team.length} />
        {team.length === 0 ? (
          <EmptyState title="لا موظفين بعد" />
        ) : (
          <ul className="flex flex-col gap-3">
            {team.map((m) => {
              const perms = platformPermissionsOf(m).filter((p) => p !== 'dashboard.view');
              return (
                <li key={m.id} className="card p-4">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="font-bold text-navy">{m.name ?? 'بدون اسم'}</span>
                      <span className="text-sm text-muted" dir="ltr">{localPhone(m.phone)}</span>
                      <Badge tone={m.role === 'admin' ? 'navy' : m.role === 'staff' ? 'gold' : 'neutral'}>{PLATFORM_ROLE_LABEL[m.role]}</Badge>
                      <span className="text-xs text-muted">{m.lastSeenAt ? `آخر ظهور ${timeAgo(m.lastSeenAt)}` : 'لم يدخل بعد'}</span>
                      {manage && m.id !== user.id && <span className="ms-auto text-sm font-semibold text-gold-deep">تعديل</span>}
                    </summary>
                    <p className="mt-2 text-xs leading-6 text-muted">
                      {m.role === 'admin' ? 'كل الصلاحيات' : perms.map((p) => PLATFORM_PERMISSION_LABEL[p]).join(' · ') || 'لا صلاحيات إدارية'}
                    </p>
                    {manage && m.id !== user.id && <EditAccessForm userId={m.id} role={m.role} permissions={m.permissions} grantable={grantable} />}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
