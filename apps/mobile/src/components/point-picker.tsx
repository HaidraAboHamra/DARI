import type { GeoPoint } from '@dari/contracts';
import * as Location from 'expo-location';
import { useState } from 'react';
import { View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { colors, space } from '@/theme';
import { CityMapView } from './city-map-view';
import { Button, T } from './ui';

/** Where the phone is, or a pin on the map. The first works without internet; the map is offered when it can load. */
export function PointPicker({ point, start = null, here, onPoint }: { point: GeoPoint | null; /** Where the map opens. */ start?: GeoPoint | null; here: string; onPoint(p: GeoPoint): void }) {
  const [gps, setGps] = useState<'idle' | 'asking' | 'failed'>('idle');
  const [map, setMap] = useState<'closed' | 'open' | 'unavailable'>('closed');
  const locate = async () => {
    setGps('asking');
    try {
      if (!(await Location.requestForegroundPermissionsAsync()).granted) return setGps('failed');
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      haptic.success();
      onPoint({ lat: coords.latitude, lng: coords.longitude });
      setGps('idle');
    } catch {
      setGps('failed');
    }
  };
  return (
    <View style={{ gap: space(2) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <Button title={here} small variant="secondary" loading={gps === 'asking'} onPress={() => void locate()} />
        {map !== 'unavailable' && <Button title={map === 'open' ? 'إغلاق الخريطة' : 'على الخريطة'} small variant="secondary" onPress={() => setMap(map === 'open' ? 'closed' : 'open')} />}
      </View>
      {gps === 'failed' && <T variant="small" style={{ color: colors.danger }}>تعذّر تحديد موقعك. اسمح بالموقع من إعدادات الهاتف وحاول مرة ثانية.</T>}
      {map === 'unavailable' && <T variant="small">الخريطة تحتاج إنترنت. استخدم موقعك الحالي.</T>}
      {map === 'open' && (
        <View style={{ height: 360, borderRadius: 20, overflow: 'hidden' }}>
          <CityMapView
            mode="pick"
            point={point ?? start}
            onPicked={(p) => {
              haptic.success();
              onPoint(p);
              setMap('closed');
            }}
            onUnavailable={() => setMap('unavailable')}
          />
        </View>
      )}
    </View>
  );
}
