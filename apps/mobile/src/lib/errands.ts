import { type DeliveryTask, isLiveDelivery, type Page } from '@dari/contracts';
import { useAuth } from './auth';
import { useApi } from './query';

/** What I sent a courier for; asked again only while one of them is under way. */
export function useMyErrands() {
  const { user } = useAuth();
  return useApi<Page<DeliveryTask>>(user ? '/deliveries' : null, { limit: 10 }, { refetchInterval: (q) => (q.state.data?.items.some((t) => isLiveDelivery(t.status)) ? 20_000 : false) });
}
