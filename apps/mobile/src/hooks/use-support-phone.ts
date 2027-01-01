import type { LoginMethods } from '@dari/contracts';
import { useApi } from '@/lib/query';

/** The number people may call when something goes wrong; null until the admin sets one. */
export const useSupportPhone = (): string | null => useApi<LoginMethods>('/auth/methods').data?.supportPhone ?? null;
