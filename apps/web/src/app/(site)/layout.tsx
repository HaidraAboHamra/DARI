import Link from 'next/link';
import type { ReactNode } from 'react';
import { BottomNav } from '@/components/shell/bottom-nav';
import { LiveUpdates } from '@/components/shell/live-updates';
import { SiteHeader } from '@/components/shell/site-header';
import { currentUser } from '@/lib/session';

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <>
      {user && <LiveUpdates />}
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pt-6 pb-6">{children}</main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 pb-28 text-xs text-muted md:pb-10">
        <span>© داري · سلمية</span>
        <Link href="/privacy" className="hover:text-navy">سياسة الخصوصية</Link>
        <Link href="/terms" className="hover:text-navy">شروط الاستخدام</Link>
      </footer>
      <BottomNav />
    </>
  );
}
