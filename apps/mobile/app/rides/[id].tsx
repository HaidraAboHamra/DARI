import { isRideActive, type Ride, VEHICLE_LABEL } from '@dari/contracts';
import { timeAgo } from '@dari/contracts/i18n';
import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import { RideTracker } from '@/components/rides/tracker';
import { Empty, Loading, Screen, T } from '@/components/ui';
import { useRequireLogin } from '@/hooks/use-require-login';
import { useApi } from '@/lib/query';

const POLL_MS = { searching: 3_000, live: 8_000, booked: 30_000 };
const pace = (r?: Ride) => (!r || r.status === 'searching' ? POLL_MS.searching : isRideActive(r.status) ? POLL_MS.live : r.status === 'scheduled' ? POLL_MS.booked : false);

/** One ride, from the search for a driver to the rating. */
export default function RideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loggedIn = useRequireLogin();
  const q = useApi<Ride>(loggedIn ? `/rides/${id}` : null, undefined, { refetchInterval: (s) => pace(s.state.data) });
  const r = q.data;
  const reload = () => void q.refetch();
  if (!r) return q.isError ? <Screen onRefresh={reload}><Empty title="تعذّر فتح المشوار" hint="تحقق من الإنترنت ثم اسحب للأسفل." /></Screen> : <Loading />;
  // `rider` is there only for the one who drives: their screen is another.
  if (r.rider) return <Redirect href="/drive" />;
  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: VEHICLE_LABEL[r.vehicleType] }} />
      <T variant="muted">طلبته {timeAgo(r.createdAt)}</T>
      <RideTracker ride={r} asOf={q.dataUpdatedAt} reload={reload} />
    </Screen>
  );
}
