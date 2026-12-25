import { GUIDE_FIELD_LABEL, type GuideArticle, type GuideField, hasPlatformPermission } from '@dari/contracts';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CreditedPhoto, GuideBadges, GuideSection, GuideUnavailable, NeedsReview } from '@/components/guide/parts';
import { BackLink } from '@/components/ui/back-link';
import { ButtonLink } from '@/components/ui/button';
import { apiOrNull } from '@/lib/api';
import { currentUser } from '@/lib/session';
import { shareMeta } from '@/lib/share';

interface Props {
  params: Promise<{ slug: string }>;
}

/** `null` = no such page (or a draft the visitor may not see); `undefined` = the API failed. */
const getArticle = cache((slug: string) =>
  apiOrNull<GuideArticle>(`/guide/articles/${encodeURIComponent(decodeURIComponent(slug))}`, { revalidate: 60 }).catch(() => undefined),
);
const day = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Damascus' });

const STORY = ['description', 'history'] as const;
const VISIT = ['directions', 'bestTime', 'duration'] as const;
const CARE = ['siteCondition', 'safety'] as const;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await getArticle((await params).slug);
  if (!a) return { title: a === null ? 'غير موجود' : 'اكتشف سلمية' };
  return shareMeta({ title: a.name, description: a.summary ?? `${a.name} في سلمية على دليل داري.`, image: a.images[0] ?? null, type: 'article' });
}

export default async function LandmarkPage({ params }: Props) {
  const { slug } = await params;
  const a = await getArticle(slug);
  if (a === null) notFound();
  if (!a) return <GuideUnavailable href={`/guide/${slug}`} />;

  const review = (f: GuideField) => a.needsReview.includes(f);
  /** Visitors see only what is known; staff also see the empty fields, marked. */
  const text = (f: (typeof STORY | typeof VISIT | typeof CARE)[number]) =>
    a[f] || review(f) ? (
      <GuideSection key={f} title={GUIDE_FIELD_LABEL[f]} review={review(f)}>
        {a[f] ? <p className="whitespace-pre-line leading-loose">{a[f]}</p> : <p className="text-sm text-muted">فارغ</p>}
      </GuideSection>
    ) : null;
  const [cover, ...photos] = a.images;
  const editor = hasPlatformPermission(await currentUser(), 'content.publish');

  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6">
      <BackLink href="/guide">اكتشف سلمية</BackLink>
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-3xl font-bold leading-snug text-navy sm:text-4xl">{a.name}</h1>
        <GuideBadges status={a.status} isSample={a.isSample} />
        {a.summary && <p className="text-lg leading-relaxed text-ink/80">{a.summary}</p>}
        {review('summary') && <NeedsReview />}
        {editor && (
          <ButtonLink href={`/admin/guide/${encodeURIComponent(a.slug)}`} variant="secondary" className="self-start">
            عدّل الصفحة
          </ButtonLink>
        )}
      </header>
      {a.editorNote && (
        <aside className="rounded-2xl border border-danger/30 bg-danger/5 p-4 text-sm leading-relaxed">
          <p className="font-bold text-danger">ملاحظة للمراجع، لا يراها الزوار</p>
          <p className="mt-1">{a.editorNote}</p>
        </aside>
      )}
      {cover && <CreditedPhoto image={cover} eager className="aspect-[3/2] w-full rounded-[2rem] object-cover" />}
      {review('images') && (
        <GuideSection title={GUIDE_FIELD_LABEL.images} review>
          {!cover && <p className="text-sm text-muted">فارغ</p>}
        </GuideSection>
      )}
      {a.place && (
        <ButtonLink href={`/city-map?place=${encodeURIComponent(a.place.slug)}`} size="lg">
          اعرض على الخريطة
        </ButtonLink>
      )}
      {STORY.map(text)}
      {VISIT.map(text)}
      {CARE.map(text)}
      {photos.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {photos.map((p) => (
            <CreditedPhoto key={p.url} image={p} className="aspect-[4/3] w-full rounded-2xl object-cover" />
          ))}
        </div>
      )}
      {(a.sources.length > 0 || review('sources')) && (
        <GuideSection title={GUIDE_FIELD_LABEL.sources} review={review('sources')}>
          <ul className="flex flex-col text-sm">
            {a.sources.map((s) => (
              <li key={s.title}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center text-gold-deep underline">
                    <bdi>{s.title}</bdi>
                  </a>
                ) : (
                  <bdi>{s.title}</bdi>
                )}
              </li>
            ))}
          </ul>
        </GuideSection>
      )}
      <p className="text-sm text-muted">آخر مراجعة: {a.lastReviewedAt ? day.format(new Date(a.lastReviewedAt)) : 'لم تُراجَع بعد'}</p>
    </article>
  );
}
