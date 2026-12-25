import type { AdminPlace, PlacesSync } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PlaceForm } from '@/components/places/admin-forms';
import { BackLink } from '@/components/ui/back-link';
import { PageHeader } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { config } from '@/lib/config';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'تعديل مكان' };
const UUID = /^[0-9a-f-]{36}$/i;
const day = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });

export default async function EditPlacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission(`/admin/places/${id}`, 'places.manage');
  const [place, map] = await Promise.all([UUID.test(id) ? apiOrNull<AdminPlace>(`/admin/map/places/${id}`) : null, api<PlacesSync>('/map/places', { query: { city: config.city } })]);
  if (!place) notFound();
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackLink href="/admin/places?tab=places">الأماكن</BackLink>
      <PageHeader title={place.name} subtitle={place.lastVerifiedAt ? `آخر تحقق: ${day.format(new Date(place.lastVerifiedAt))}` : 'لم يُتحقَّق من معلوماته بعد'} />
      <PlaceForm place={place} layers={map.layers} />
    </div>
  );
}
