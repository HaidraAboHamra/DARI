import { hasPlatformPermission, type PlatformPermission } from '@dari/contracts';
import type { ReactNode } from 'react';
import { type ConsoleGroup, ConsoleNav } from '@/components/shell/console-nav';
import { adminAreasFor } from '@/lib/admin-areas';
import { currentUser } from '@/lib/session';

/** One navigation for the whole admin panel, cut to what this staff member may open. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  const can = (p: PlatformPermission) => hasPlatformPermission(user, p);
  const groups: ConsoleGroup[] = [
    { label: 'الرئيسية', items: [{ href: '/admin', label: 'الرئيسية', exact: true }] },
    ...adminAreasFor(can)
      .map((g) => ({ label: g.label, items: g.areas.filter((a) => a.href.startsWith('/admin')).map((a) => ({ href: a.href, label: a.label })) }))
      .filter((g) => g.items.length > 0),
  ];
  return (
    <div className="flex flex-col gap-6">
      {user && can('dashboard.view') && <ConsoleNav groups={groups} label="أقسام لوحة الإدارة" />}
      {children}
    </div>
  );
}
