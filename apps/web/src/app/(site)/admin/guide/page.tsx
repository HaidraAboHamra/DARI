import type { GuideIndex } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { GuideBadges } from '@/components/guide/parts';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'الدليل السياحي' };

export default async function GuideAdminPage() {
  await requirePermission('/admin/guide', 'content.publish');
  const guide = await api<GuideIndex>('/guide', { query: { city: config.city } });
  const groups = [
    { title: 'المعالم', items: guide.articles.map((a) => ({ ...a, href: `/admin/guide/${encodeURIComponent(a.slug)}` })) },
    { title: 'المسارات', items: guide.routes.map((r) => ({ ...r, name: r.title, href: `/admin/guide/routes/${encodeURIComponent(r.slug)}` })) },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="الدليل السياحي" subtitle="راجع الصفحة، ثبّت كل معلومة، ثم انشرها" />
      {groups.map((g) => (
        <section key={g.title} className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-navy">{g.title}</h2>
          {!g.items.length ? (
            <EmptyState title="لا شيء بعد" />
          ) : (
            <ul className="card divide-y divide-sand/70">
              {g.items.map((i) => (
                <li key={i.slug}>
                  <Link href={i.href} className="flex min-h-14 flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <span className="font-semibold text-navy">{i.name}</span>
                    <span className="flex gap-2">
                      {i.status === 'published' && <Badge tone="success">منشورة</Badge>}
                      <GuideBadges status={i.status} isSample={i.isSample} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
