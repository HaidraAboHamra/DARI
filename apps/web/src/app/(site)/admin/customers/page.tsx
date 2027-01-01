import { type AdminUserRow, PLATFORM_ROLE_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'العملاء' };

const ROLES = [
  { id: '', label: 'الكل' },
  { id: 'citizen', label: 'العملاء' },
  { id: 'courier', label: 'المندوبون' },
  { id: 'team', label: 'الفريق' },
];

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string; role?: string }> }) {
  await requirePermission('/admin/customers', 'users.view');
  const { q, role = '' } = await searchParams;
  const rows = await api<AdminUserRow[]>('/admin/users/search', { query: { q, role: role || undefined, limit: 100 } });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="العملاء" subtitle="ابحث بالاسم أو الجوال وافتح ملف أي شخص" />
      <form action="/admin/customers" className="card flex flex-wrap items-end gap-3 p-4">
        <input type="hidden" name="role" value={role} />
        <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm font-semibold">
          بحث
          <input name="q" defaultValue={q} placeholder="الاسم أو رقم الجوال" className="h-10 rounded-xl border border-sand bg-white px-3 font-normal" />
        </label>
        <button type="submit" className="h-10 rounded-full bg-navy px-5 font-semibold text-ivory">بحث</button>
      </form>
      <nav aria-label="نوع الحساب" className="flex flex-wrap gap-2">
        {ROLES.map((r) => (
          <Link
            key={r.id}
            href={`/admin/customers?role=${r.id}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
            aria-current={r.id === role ? 'true' : undefined}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${r.id === role ? 'bg-navy text-ivory' : 'bg-white ring-1 ring-sand hover:ring-gold'}`}
          >
            {r.label}
          </Link>
        ))}
      </nav>
      {rows.length === 0 ? (
        <EmptyState title="لا نتائج" hint="جرّب جزءاً من الرقم أو الاسم" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-ivory/70 text-right text-xs text-muted">
              <tr>
                <th className="p-3 font-semibold">الاسم</th>
                <th className="p-3 font-semibold">الجوال</th>
                <th className="p-3 font-semibold">النوع</th>
                <th className="p-3 font-semibold">منشآت</th>
                <th className="p-3 font-semibold">آخر ظهور</th>
                <th className="p-3 font-semibold">انضم</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/60">
              {rows.map((u) => (
                <tr key={u.id} className="hover:bg-ivory/60">
                  <td className="p-3">
                    <Link href={`/admin/customers/${u.id}`} className="font-semibold text-navy hover:text-gold-deep">{u.name ?? 'بدون اسم'}</Link>
                  </td>
                  <td className="p-3" dir="ltr">{localPhone(u.phone)}</td>
                  <td className="p-3 text-muted">{PLATFORM_ROLE_LABEL[u.role]}</td>
                  <td className="p-3 tabular-nums text-muted">{u.businesses || '—'}</td>
                  <td className="p-3 text-muted">{u.lastSeenAt ? timeAgo(u.lastSeenAt) : '—'}</td>
                  <td className="p-3 text-muted">{timeAgo(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
