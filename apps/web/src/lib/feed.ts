import 'server-only';
import { api, ApiError } from './api';

/** Same-origin JSON for a page that refreshes itself: the token stays on the server. */
export async function feed<T>(path: string, options?: Parameters<typeof api>[1]): Promise<Response> {
  try {
    return Response.json(await api<T>(path, options), { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof ApiError) return Response.json({ error: err.message, code: err.code }, { status: err.status });
    return Response.json({ error: 'تعذّر الاتصال' }, { status: 502 });
  }
}
