import { LEGAL, type LegalDocumentKey } from '@dari/contracts';
import Link from 'next/link';

const dateAr = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('ar-SY', { day: 'numeric', month: 'long', year: 'numeric' });

export function LegalDocumentView({ doc }: { doc: LegalDocumentKey }) {
  const d = LEGAL[doc];
  const other = doc === 'privacy' ? { href: '/terms', label: 'شروط الاستخدام' } : { href: '/privacy', label: 'سياسة الخصوصية' };
  return (
    <article className="mx-auto flex max-w-2xl flex-col gap-6">
      <header className="rounded-3xl bg-navy p-6 text-ivory">
        <h1 className="font-display text-3xl text-champagne">{d.title}</h1>
        <p className="mt-1 text-sm text-ivory/70">آخر تحديث: {dateAr(d.updatedAt)}</p>
        <p className="mt-4 leading-8">{d.intro}</p>
      </header>
      {d.sections.map((s) => (
        <section key={s.heading} className="card p-5">
          <h2 className="mb-3 text-lg font-bold text-navy">{s.heading}</h2>
          <ul className="flex flex-col gap-2 leading-8 text-ink">
            {s.paragraphs.map((p) => (
              <li key={p} className="flex gap-2">
                <span aria-hidden="true" className="mt-3 size-1.5 shrink-0 rounded-full bg-gold" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link href={other.href} className="text-center font-semibold text-gold-deep underline underline-offset-4">
        اقرأ أيضاً: {other.label}
      </Link>
    </article>
  );
}
