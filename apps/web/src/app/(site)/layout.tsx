import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/shell/bottom-nav';
import { LiveUpdates } from '@/components/shell/live-updates';
import { SiteHeader } from '@/components/shell/site-header';
import { currentUser } from '@/lib/session';
import { SHARE_IMAGE, SHARE_SITE, siteOrigin } from '@/lib/share';

/** Every page's link preview: its own title and description, and Dari's picture unless it has one. */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  return {
    metadataBase: siteOrigin(h.get('host'), h.get('x-forwarded-proto')),
    openGraph: { ...SHARE_SITE, type: 'website', images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image' },
  };
}

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <>
      <a href="#content" className="sr-only z-50 rounded-full bg-navy px-5 py-3 font-semibold text-champagne focus:not-sr-only focus:fixed focus:start-4 focus:top-3">
        انتقل إلى المحتوى
      </a>
      {user && <LiveUpdates />}
      <SiteHeader />
      <main id="content" className="mx-auto max-w-6xl px-4 pt-6 pb-6">{children}</main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-28 text-xs text-muted md:pb-10">
        <span>© داري · سلمية</span>
        <Link href="/privacy" className="hover:text-navy">سياسة الخصوصية</Link>
        <Link href="/terms" className="hover:text-navy">شروط الاستخدام</Link>
      </footer>
      <BottomNav />
    </>
  );
}
