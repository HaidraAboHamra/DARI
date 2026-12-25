import type { GuideRoute } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublishForm, RouteEditor } from '@/components/guide/editor-forms';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'تعديل مسار' };

export default async function GuideRouteAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const slug = decodeURIComponent((await params).slug);
  await requirePermission(`/admin/guide/routes/${encodeURIComponent(slug)}`, 'content.publish');
  const route = await apiOrNull<GuideRoute>(`/guide/routes/${encodeURIComponent(slug)}`);
  if (!route) notFound();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackLink href="/admin/guide">الدليل السياحي</BackLink>
      <PageHeader title={route.title} subtitle={route.stops.map((s) => s.place.name).join('، ثم ')}>
        <ButtonLink href={`/guide/routes/${encodeURIComponent(route.slug)}`} variant="secondary">
          كما يظهر للزائر
        </ButtonLink>
      </PageHeader>
      <PublishForm kind="routes" slug={route.slug} status={route.status} blockers={route.stops.length < 2 ? ['المسار يحتاج محطتين على الأقل ظاهرتين على الخريطة'] : []} />
      <RouteEditor route={route} />
    </div>
  );
}
