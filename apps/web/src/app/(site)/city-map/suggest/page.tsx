import { randomUUID } from 'node:crypto';
import type { MySuggestion, PlacesSync } from '@dari/contracts';
import type { Metadata } from 'next';
import { SuggestForm } from '@/components/places/suggest-form';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { requireUser } from '@/lib/guards';
import { EMPTY_PLACE } from '@/lib/place-form';

export const metadata: Metadata = { title: 'أضف مكاناً إلى الخريطة', robots: { index: false } };
export const dynamic = 'force-dynamic';

const STATUS = {
  pending: { label: 'قيد المراجعة', tone: 'neutral' },
  approved: { label: 'مقبول', tone: 'success' },
  rejected: { label: 'لم يُقبل', tone: 'danger' },
} as const;

export default async function SuggestPage({ searchParams }: { searchParams: Promise<{ place?: string | string[] }> }) {
  const { place: asked } = await searchParams;
  const slug = typeof asked === 'string' && asked ? asked : null;
  await requireUser(`/city-map/suggest${slug ? `?place=${encodeURIComponent(slug)}` : ''}`);
  const [map, mine] = await Promise.all([
    api<PlacesSync>('/map/places', { query: { city: config.city } }).catch(() => null),
    api<MySuggestion[]>('/map/suggestions/mine').catch(() => []),
  ]);
  const place = slug ? map?.places.find((p) => p.slug === slug) : undefined;
  const { name, layer, addressHint, phone, whatsapp, openingHours, lat, lng } = place ?? EMPTY_PLACE;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <BackLink href={place ? `/city-map?place=${encodeURIComponent(place.slug)}` : '/city-map'}>خريطة سلمية</BackLink>
      <PageHeader title={slug ? 'صحّح معلومة' : 'أضف مكاناً'} subtitle={place ? `غيّر الخطأ فقط في «${place.name}» واترك الباقي.` : slug ? undefined : 'اكتب ما تعرفه واترك الباقي فارغاً.'} />
      {!map ? (
        <EmptyState title="تعذّر تحميل الخريطة الآن" hint="تحقق من الإنترنت وحاول مرة ثانية." />
      ) : slug && !place ? (
        <EmptyState title="هذا المكان لم يعد على الخريطة">
          <ButtonLink href="/city-map">خريطة سلمية</ButtonLink>
        </EmptyState>
      ) : (
        <SuggestForm clientKey={randomUUID()} place={{ name, layer, addressHint, phone, whatsapp, openingHours, lat, lng }} placeId={place?.id} layers={map.layers} />
      )}
      {mine.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-bold text-navy">اقتراحاتك</h2>
          <ul className="card divide-y divide-sand/70">
            {mine.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-semibold text-navy">{s.title}</span>
                  <span className="block text-sm text-muted">{s.reviewNote ?? (s.kind === 'new' ? 'مكان جديد' : 'تصحيح')}</span>
                </span>
                <span className="shrink-0">
                  <Badge tone={STATUS[s.status].tone}>{STATUS[s.status].label}</Badge>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
