import type { PlacesSync } from '@dari/contracts';
import type { Metadata } from 'next';
import { PlaceForm } from '@/components/places/admin-forms';
import { BackLink } from '@/components/ui/back-link';
import { PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { requirePermission } from '@/lib/guards';
import { EMPTY_PLACE } from '@/lib/place-form';

export const metadata: Metadata = { title: 'مكان جديد' };

export default async function NewPlacePage() {
  await requirePermission('/admin/places/new', 'places.manage');
  const map = await api<PlacesSync>('/map/places', { query: { city: config.city } });
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackLink href="/admin/places?tab=places">الأماكن</BackLink>
      <PageHeader title="مكان جديد" subtitle="اترك ما لا تعرفه فارغاً: الخريطة تقول إنه غير معروف." />
      <PlaceForm place={EMPTY_PLACE} layers={map.layers} />
    </div>
  );
}
