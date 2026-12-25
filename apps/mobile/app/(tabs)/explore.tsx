import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CityMapView } from '@/components/city-map-view';
import { OfflinePlaces } from '@/components/offline-places';
import { Button } from '@/components/ui';
import { useLocation } from '@/lib/location';
import { refreshPlaces } from '@/lib/places/use-places';
import { colors, space } from '@/theme';

/** «استكشف»: the live 3D map of Salamiyah, and the places saved on the phone as a list. */
export default function ExploreTab() {
  const insets = useSafeAreaInsets();
  const { location } = useLocation();
  const [view, setView] = useState<'map' | 'list' | 'offline'>('map');
  // Online visits keep the phone's copy fresh for the next time there is no connection.
  useEffect(() => {
    void refreshPlaces();
  }, []);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: colors.ivory }}>
      {view === 'map' ? (
        <>
          <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), paddingVertical: space(2) }}>
            <Button title="قائمة الأماكن" small variant="secondary" onPress={() => setView('list')} />
            <Button title="+ أضف مكاناً" small variant="secondary" onPress={() => router.push('/suggest')} />
          </View>
          <View style={{ flex: 1 }}>
            <CityMapView mode="explore" point={location?.point ?? null} onOpen={(href) => router.push(href as never)} onUnavailable={() => setView('offline')} />
          </View>
        </>
      ) : (
        <OfflinePlaces offline={view === 'offline'} onMap={() => setView('map')} />
      )}
    </View>
  );
}
