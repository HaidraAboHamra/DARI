import { type ProviderResult, signInProviderSchema } from '@dari/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { NextRequest } from 'next/server';
import { ApiError, api } from '@/lib/api';
import { savePending } from '@/lib/pending-sign-in';
import { safeNext } from '@/lib/safe-next';
import { saveSession } from '@/lib/session';

/** The provider sends the person back here, for the website and for the app alike. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const provider = signInProviderSchema.safeParse((await params).provider);
  const [code, state] = [request.nextUrl.searchParams.get('code'), request.nextUrl.searchParams.get('state')];
  const jar = await cookies();
  const expected = jar.get('dari_trip')?.value;
  jar.delete('dari_trip');
  const fromApp = state?.startsWith('app.') ?? false;
  // A website sign-in must end in the browser that started it.
  if (!provider.success || !code || !state || (!fromApp && state !== expected)) redirect(`/login?error=${code ? 'expired' : 'cancelled'}`);

  let result: ProviderResult;
  try {
    result = await api<ProviderResult>(`/auth/provider/${provider.data}/finish`, { method: 'POST', body: { code, state, deviceName: 'web' }, authenticated: false });
  } catch (err) {
    const taken = err instanceof ApiError && err.code === 'IDENTITY_TAKEN';
    redirect(taken ? '/account/security?error=taken' : '/login?error=provider');
  }
  switch (result.kind) {
    case 'handoff':
      return backToApp(result.code);
    case 'needs_phone':
      await savePending(result);
      redirect('/login/phone');
      break;
    case 'signed_in':
      await saveSession(result.tokens);
  }
  redirect(safeNext(result.next));
}

/** The app's own address, plus a button for browsers that do not follow it by themselves. */
function backToApp(code: string): Response {
  const href = `dari://auth?code=${encodeURIComponent(code)}`;
  return new Response(
    `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>داري</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f0e0;color:#0b1424;font:18px/1.8 system-ui,sans-serif;text-align:center">
<main><p>تم. نعيدك إلى تطبيق داري…</p><p><a href="${href}" style="display:inline-block;padding:12px 28px;border-radius:99px;background:#c9a24b;color:#0b1424;font-weight:700;text-decoration:none">افتح تطبيق داري</a></p></main>
<script>location.href=${JSON.stringify(href)}</script></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } },
  );
}
