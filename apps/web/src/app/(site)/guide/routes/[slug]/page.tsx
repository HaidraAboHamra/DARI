import type { GuideRoute } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { GuideBadges, GuideUnavailable } from '@/components/guide/parts';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/primitives';
import { apiOrNull } from '@/lib/api';
import { shareMeta } from '@/lib/share';

interface Props {
  params: Promise<{ slug: string }>;
}

/** `null` = no such route (or a draft); `undefined` = the API failed. */
const getRoute = cache((slug: string) =>
  apiOrNull<GuideRoute>(`/guide/routes/${encodeURIComponent(decodeURIComponent(slug))}`, { revalidate: 60 }).catch(() => undefined),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await getRoute((await params).slug);
  if (!r) return { title: r === null ? 'غير موجود' : 'اكتشف سلمية' };
  return shareMeta({ title: r.title, description: r.summary ?? r.stops.map((s) => s.place.name).join('، ') });
}

export default async function RoutePage({ params }: Props) {
  const { slug } = await params;
  const r = await getRoute(slug);
  if (r === null) notFound();
  if (!r) return <GuideUnavailable href={`/guide/routes/${slug}`} />;
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6">
      <BackLink href="/guide">اكتشف سلمية</BackLink>
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-bold leading-snug text-navy sm:text-4xl">{r.title}</h1>
        <GuideBadges status={r.status} isSample={r.isSample} />
        {r.summary && <p className="text-lg leading-relaxed text-ink/80">{r.summary}</p>}
        {r.duration && <p className="text-sm text-muted">المدة: {r.duration}</p>}
      </header>
      {r.description && <p className="whitespace-pre-line leading-loose">{r.description}</p>}
      {r.stops.length === 0 ? (
        <EmptyState title="لا محطات على هذا المسار الآن" />
      ) : (
        <>
          <ButtonLink href={`/city-map?route=${encodeURIComponent(r.slug)}`} size="lg">
            اعرض المسار على الخريطة
          </ButtonLink>
          <ol className="flex flex-col gap-3">
            {r.stops.map((s, i) => (
              <li key={`${i}-${s.place.slug}`} className="card flex items-start gap-3 p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-navy font-bold text-champagne" aria-hidden>
                  {i + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h2 className="flex flex-wrap items-center gap-2 font-bold text-navy">
                    {s.place.name} {s.isAd && <Badge tone="gold">إعلان</Badge>}
                  </h2>
                  {s.note && <p className="text-sm text-muted">{s.note}</p>}
                  <p className="flex flex-wrap gap-x-5 text-sm font-semibold text-gold-deep">
                    {s.articleSlug && (
                      <Link href={`/guide/${encodeURIComponent(s.articleSlug)}`} className="inline-flex min-h-11 items-center">
                        اقرأ عنه
                      </Link>
                    )}
                    <Link href={`/city-map?place=${encodeURIComponent(s.place.slug)}`} className="inline-flex min-h-11 items-center">
                      على الخريطة
                    </Link>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </article>
  );
}
