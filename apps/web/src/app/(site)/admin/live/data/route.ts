import { hasPlatformPermission, type LiveOps } from '@dari/contracts';
import { ApiError, api } from '@/lib/api';
import { currentUser } from '@/lib/session';

/** Same-origin feed the live map polls (keeps the token on the server). */
export async function GET() {
  const user = await currentUser();
  if (!user || !hasPlatformPermission(user, 'dashboard.view')) return new Response('Forbidden', { status: 403 });
  try {
    const data = await api<LiveOps>('/admin/live');
    return Response.json(data, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof ApiError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
