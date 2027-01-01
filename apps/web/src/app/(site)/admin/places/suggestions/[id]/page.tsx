import { type AdminSuggestion, type PlacesSync } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReviewForms } from '@/components/places/admin-forms';
import { BackLink } from '@/components/ui/back-link';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { config } from '@/lib/config';
import { localPhone, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';
import { EMPTY_PLACE } from '@/lib/place-form';

export const metadata: Metadata = { title: 'مراجعة اقتراح' };
const UUID = /^[0-9a-f-]{36}$/i;

const FIELD = { name: 'الاسم', layer: 'النوع', addressHint: 'العنوان', phone: 'الهاتف', whatsapp: 'واتساب', openingHours: 'أوقات الدوام', lat: 'الموقع' } as const;

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission(`/admin/places/suggestions/${id}`, 'places.manage');
  const [s, map] = await Promise.all([UUID.test(id) ? apiOrNull<AdminSuggestion>(`/admin/map/suggestions/${id}`) : null, api<PlacesSync>('/map/places', { query: { city: config.city } })]);
  if (!s) notFound();
  const changed = (Object.keys(FIELD) as (keyof typeof FIELD)[]).filter((f) => s.proposal[f] !== undefined);
  // The form opens with the place as it would be after accepting everything.
  const place = { ...EMPTY_PLACE, ...s.place, ...s.proposal };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <BackLink href="/admin/places">الاقتراحات</BackLink>
      <PageHeader title={s.title} subtitle={`${s.kind === 'new' ? 'مكان جديد' : 'تصحيح'} · ${timeAgo(s.createdAt)}`} />
      <section className="card flex flex-col gap-3 p-5 text-sm leading-relaxed">
        <p>
          من: <b>{s.sender.name ?? 'بلا اسم'}</b>{' '}
          {s.sender.phone.startsWith('+') && (
            <a href={`tel:${s.sender.phone}`} dir="ltr" className="inline-flex min-h-10 items-center text-gold-deep underline">
              {localPhone(s.sender.phone)}
            </a>
          )}
        </p>
        {s.gone && <p className="font-bold text-danger">يقول إن المكان لم يعد موجوداً.</p>}
        {s.kind === 'correction' && changed.length > 0 && (
          <p>
            غيّر: <b>{changed.map((f) => FIELD[f]).join('، ')}</b>
          </p>
        )}
        {s.note && <p className="whitespace-pre-line rounded-2xl bg-sand/40 p-3">{s.note}</p>}
        {s.photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {s.photos.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                <img src={url} alt={`صورة ${i + 1} من صاحب الاقتراح`} className="h-28 w-28 rounded-2xl border border-sand object-cover" />
              </a>
            ))}
          </div>
        )}
        {s.similar.length > 0 && (
          <div className="rounded-2xl border border-danger/30 bg-danger/5 p-3">
            <p className="font-bold text-danger">ربما هو موجود على الخريطة:</p>
            <ul>
              {s.similar.map((p) => (
                <li key={p.slug}>
                  <Link href={`/city-map?place=${encodeURIComponent(p.slug)}`} className="inline-flex min-h-10 items-center text-navy underline">
                    {p.name} · {p.meters} م
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {s.kind === 'correction' && !s.place && <p className="font-bold text-danger">المكان لم يعد على الخريطة، فلا شيء لتعديله. ارفض الاقتراح مع كتابة السبب.</p>}
      </section>
      {s.status === 'pending' ? (
        <ReviewForms suggestion={s} place={place} layers={map.layers} />
      ) : (
        <div className="card flex flex-col items-start gap-2 p-5">
          <Badge tone={s.status === 'approved' ? 'success' : 'danger'}>{s.status === 'approved' ? 'مقبول' : 'مرفوض'}</Badge>
          {s.reviewNote && <p>{s.reviewNote}</p>}
          {s.place && (
            <Link href={`/admin/places/${s.place.id}`} className="inline-flex min-h-11 items-center font-semibold text-gold-deep underline">
              عدّل المكان
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
