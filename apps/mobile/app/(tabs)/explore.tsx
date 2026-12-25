import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CityMapView } from '@/components/city-map-view';
import { OfflinePlaces } from '@/components/offline-places';
import { useLocation } from '@/lib/location';
import { refreshPlaces } from '@/lib/places/use-places';
import { colors } from '@/theme';

/** «استكشف»: the live 3D map of Salamiyah. Without internet: the places saved on the phone. */
export default function ExploreTab() {
  const insets = useSafeAreaInsets();
  const { location } = useLocation();
  const [offline, setOffline] = useState(false);
  // Online visits keep the phone's copy fresh for the next time there is no connection.
  useEffect(() => {
    void refreshPlaces();
  }, []);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.ivory }}>
      {offline ? (
        <OfflinePlaces onRetry={() => setOffline(false)} />
      ) : (
        <CityMapView mode="explore" point={location?.point ?? null} onOpen={(href) => router.push(href as never)} onUnavailable={() => setOffline(true)} />
      )}
    </View>
  );
}
