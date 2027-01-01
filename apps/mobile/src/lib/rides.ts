import { isRideActive, type Page, type Ride, type VehicleType } from '@dari/contracts';
import type { IconName } from '@/components/icons';
import { useAuth } from './auth';
import { queryClient, useApi } from './query';

export const VEHICLE_ICON: Record<VehicleType, IconName> = { moto: 'bike', car: 'car', car_xl: 'car', truck: 'truck' };

/** My trips, newest first; asked again only while one of them is under way or booked. */
export function useMyRides() {
  const { user } = useAuth();
  return useApi<Page<Ride>>(user ? '/rides' : null, { limit: 20 }, { refetchInterval: (q) => (q.state.data?.items.some((r) => isRideActive(r.status) || r.status === 'scheduled') ? 20_000 : false) });
}

/** After a ride moved on: the lists that show it ask again. */
export const refreshRides = (): void => void queryClient.invalidateQueries({ queryKey: ['/rides'] });
