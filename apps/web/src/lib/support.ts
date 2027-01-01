import 'server-only';
import type { LoginMethods } from '@dari/contracts';
import { api } from './api';

/** The number people may call when something goes wrong; null until the admin sets one. */
export async function supportPhone(): Promise<string | null> {
  return (await api<LoginMethods>('/auth/methods', { authenticated: false, revalidate: 60 }).catch(() => null))?.supportPhone ?? null;
}
