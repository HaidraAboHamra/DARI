import type { ContentStatus, GuideCard, GuideImage, GuideRouteCard } from '@dari/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClass } from '@/components/ui/button';
import { Badge, EmptyState } from '@/components/ui/primitives';

/** Staff see drafts; the label says visitors do not. */
export function GuideBadges({ status, isSample }: { status: ContentStatus; isSample: boolean }) {
  if (status === 'published' && !isSample) return null;
  return (
    <span className="flex flex-wrap gap-2">
      {status !== 'published' && <Badge tone="danger">مسودة غير منشورة</Badge>}
      {isSample && <Badge tone="gold">تجريبي</Badge>}
    </span>
  );
}

export function NeedsReview() {
  return (
    // The body font: Kufi headings around it make small words hard to read.
    <span className="inline-flex self-start font-sans">
      <Badge tone="danger">يحتاج مراجعة</Badge>
    </span>
  );
}

/** A photo never appears without its owner and licence. */
export function CreditedPhoto({ image, className, eager }: { image: GuideImage; className: string; eager?: boolean }) {
  const link = 'inline-flex min-h-8 items-center underline';
  return (
    <figure>
      <img src={image.url} alt={image.alt} className={className} loading={eager ? 'eager' : 'lazy'} />
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
        <span>تصوير: {image.author}</span>
        {image.licenseUrl ? (
          <a href={image.licenseUrl} target="_blank" rel="noopener noreferrer license" className={link}>
            <bdi>{image.license}</bdi>
          </a>
        ) : (
          <bdi>{image.license}</bdi>
        )}
        {image.sourceUrl && (
          <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" className={link}>
            المصدر
          </a>
        )}
      </figcaption>
    </figure>
  );
}

export function LandmarkCard({ item }: { item: GuideCard }) {
  return (
    <Link href={`/guide/${encodeURIComponent(item.slug)}`} className="card flex flex-col overflow-hidden transition-shadow hover:shadow-lg">
      {item.image ? (
        <img src={item.image.url} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" />
      ) : (
        <span className="grid aspect-[16/9] w-full place-items-center bg-sand/50 text-sm text-muted">لا صورة بعد</span>
      )}
      <span className="flex flex-col gap-1.5 p-4">
        <span className="font-display text-lg font-bold text-navy">{item.name}</span>
        {item.summary && <span className="line-clamp-2 text-sm text-muted">{item.summary}</span>}
        <GuideBadges status={item.status} isSample={item.isSample} />
        {item.image && <span className="text-xs text-muted">تصوير: {item.image.author} · <bdi>{item.image.license}</bdi></span>}
      </span>
    </Link>
  );
}

export function RouteCard({ item }: { item: GuideRouteCard }) {
  return (
    <Link href={`/guide/routes/${encodeURIComponent(item.slug)}`} className="card flex items-center gap-4 p-4 transition-shadow hover:shadow-lg">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-navy text-lg font-bold text-champagne" aria-hidden>
        {item.stopCount}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="font-display text-lg font-bold text-navy">{item.title}</span>
        <span className="text-sm text-muted">
          {item.stopCount} محطات{item.summary && ` · ${item.summary}`}
        </span>
        <GuideBadges status={item.status} isSample={item.isSample} />
      </span>
    </Link>
  );
}

/** The API did not answer: say so, and let the visitor try again. */
export function GuideUnavailable({ href }: { href: string }) {
  return (
    <EmptyState title="تعذّر تحميل الدليل" hint="تحقق من الإنترنت وحاول مرة ثانية.">
      <a href={href} className={buttonClass()}>
        إعادة المحاولة
      </a>
    </EmptyState>
  );
}

export function GuideSection({ title, review, children }: { title: string; review?: boolean; children?: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex flex-wrap items-center gap-2 font-display text-xl font-bold text-navy">
        {title} {review && <NeedsReview />}
      </h2>
      {children}
    </section>
  );
}
