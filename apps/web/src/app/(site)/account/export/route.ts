import { ApiError, api } from '@/lib/api';
import { currentUser } from '@/lib/session';

/** Right of access: the signed-in person's data as a JSON file. */
export async function GET() {
  if (!(await currentUser())) return new Response('Unauthorized', { status: 401 });
  try {
    const data = await api<unknown>('/me/export');
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-disposition': `attachment; filename="dari-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof ApiError) return new Response(err.message, { status: err.status });
    throw err;
  }
}
