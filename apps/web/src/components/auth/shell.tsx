import type { ReactNode } from 'react';
import { LogoMark } from '@/components/brand/logo';

/** The frame around every sign-in step. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 py-4">
      <div className="night flex flex-col items-center gap-2 rounded-[2rem] px-6 py-7 text-center text-ivory">
        <LogoMark className="h-16 w-14" />
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p className="text-ivory/70">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
