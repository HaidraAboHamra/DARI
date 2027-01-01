import { isRideActive, ORDER_KIND, recentPlaces, type Ride } from '@dari/contracts';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { OrderTiles } from '@/components/delivery/order-tiles';
import { Icon } from '@/components/icons';
import { RideForm } from '@/components/rides/ride-form';
import { RideList } from '@/components/rides/ride-list';
import { Button, Card, Loading, Screen, Section, T } from '@/components/ui';
import { useAddresses } from '@/lib/addresses';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/query';
import { useMyRides } from '@/lib/rides';
import { colors, space } from '@/theme';

const STEPS = ['حدّد مكانك ووجهتك على الخريطة', 'اختر السيارة وشاهد سعرها الثابت', 'تابع السائق حتى يصل إليك، وادفع نقداً أو من محفظتك'];

function Safety() {
  return (
    <Card style={{ flexDirection: 'row', gap: 12 }}>
      <Icon name="shield" size={28} color={colors.goldDeep} />
      <View style={{ flex: 1 }}>
        <T variant="label">رحلتك بأمان</T>
        <T variant="muted">سائقون اعتمدتهم داري، ورمز بدء لا يعرفه غيرك، ورابط يتابعك به أهلك، وزر طوارئ يصل فريق داري فوراً.</T>
      </View>
    </Card>
  );
}

/** «وصّلني»: a car from here to there. */
export default function Go() {
  const { user } = useAuth();
  const { again } = useLocalSearchParams<{ again?: string }>();
  // What is under way decides which screen this is, so an old answer will not do.
  const current = useApi<{ ride: Ride | null }>(user ? '/rides/current' : null, undefined, { staleTime: 0 });
  const same = useApi<Ride>(user && again ? `/rides/${encodeURIComponent(again)}` : null);
  const mine = useMyRides();
  const book = useAddresses();

  const live = current.data?.ride;
  if (user && !current.isFetchedAfterMount) return <Loading />;
  if (live && isRideActive(live.status)) return <Redirect href={`/rides/${live.id}`} />;
  const rides = mine.data?.items ?? [];
  const booked = rides.filter((r) => r.status === 'scheduled');
  const past = rides.filter((r) => r.status !== 'scheduled').slice(0, 5);

  return (
    <Screen refreshing={mine.isRefetching} onRefresh={user ? () => void mine.refetch() : undefined}>
      <Stack.Screen options={{ title: ORDER_KIND.ride.label }} />
      <T variant="muted">سيارة من مكانك إلى وجهتك، بسعر تعرفه قبل الطلب</T>
      <OrderTiles chosen="ride" go={(href) => router.dismissTo(href as never)} />
      {!user ? (
        <>
          <Card style={{ gap: space(2) }}>{STEPS.map((step, i) => <T key={step}>{i + 1}. {step}</T>)}</Card>
          <Button title="سجّل دخولك واطلب سيارة" onPress={() => router.push('/login')} />
        </>
      ) : mine.isLoading || book.loading || same.isLoading ? (
        <Loading />
      ) : (
        <RideForm key={same.data?.id} addresses={book.addresses} recent={recentPlaces(rides, book.addresses)} again={same.data && !same.data.rider ? same.data : null} onSent={(r) => router.replace(`/rides/${r.id}`)} />
      )}
      {booked.length > 0 && <Section title="مواعيدك القادمة"><RideList rides={booked} /></Section>}
      <Safety />
      {past.length > 0 && <Section title="مشاويري"><RideList rides={past} /></Section>}
      <Button small variant="ghost" title="عندك سيارة؟ انقل الركاب مع داري" onPress={() => router.push('/drive')} />
    </Screen>
  );
}
