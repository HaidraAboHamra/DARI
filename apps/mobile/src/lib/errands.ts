import { type DeliveryTask, type ErrandType, isLiveDelivery, type Page } from '@dari/contracts';
import type { IconName } from '@/components/icons';
import { useAuth } from './auth';
import { useApi } from './query';

export const ERRAND_ICON: Record<ErrandType, IconName> = { buy_for_me: 'bag', citizen_to_citizen: 'box', document: 'paper' };

/** What I sent a courier for; asked again only while one of them is under way. */
export function useMyErrands() {
  const { user } = useAuth();
  return useApi<Page<DeliveryTask>>(user ? '/deliveries' : null, { limit: 10 }, { refetchInterval: (q) => (q.state.data?.items.some((t) => isLiveDelivery(t.status)) ? 20_000 : false) });
}
