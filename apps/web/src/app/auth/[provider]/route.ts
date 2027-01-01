import { signInProviderSchema } from '@dari/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { api } from '@/lib/api';
import { safeNext } from '@/lib/safe-next';
import { cookieOptions } from '@/lib/session';

/** Starts «الدخول عبر تلغرام / Google»: the state also lives in this browser's cookie, checked on the way back. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const provider = signInProviderSchema.safeParse((await params).provider);
  const link = request.nextUrl.searchParams.get('link') === '1';
  const next = link ? '/account/security' : safeNext(request.nextUrl.searchParams.get('next'));
  const started = provider.success
    ? await api<{ url: string; state: string }>(`/auth/provider/${provider.data}/start`, { method: 'POST', body: { client: 'web', next, link }, authenticated: link }).catch(() => null)
    : null;
  if (!started) redirect('/login?error=provider');
  (await cookies()).set('dari_trip', started.state, cookieOptions(600));
  redirect(started.url);
}
