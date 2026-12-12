import Link from 'next/link';

/** "Back to …" link above a detail page. In RTL "back" points right. Big enough to tap. */
export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-ms-2 inline-flex min-h-10 w-fit items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-gold-deep hover:bg-gold/10">
      <span aria-hidden="true" className="text-lg leading-none">›</span>
      {children}
    </Link>
  );
}
