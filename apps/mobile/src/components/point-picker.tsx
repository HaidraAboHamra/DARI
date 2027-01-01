import type { GeoPoint } from '@dari/contracts';
import { useState } from 'react';
import { View } from 'react-native';
import { haptic } from '@/lib/haptics';
import { useLocate } from '@/lib/use-locate';
import { colors, space } from '@/theme';
import { CityMapView } from './city-map-view';
import { Button, T } from './ui';

interface Props {
  point: GeoPoint | null;
  /** Where the map opens. */
  start?: GeoPoint | null;
  here: string;
  /** Looks for the phone when the screen opens, if the person allowed it before. */
  atOnce?: boolean;
  /** `asked` is false for a position found without a press. */
  onPoint(p: GeoPoint, asked: boolean): void;
}

/** Where the phone is, or a pin on the map. The first works without internet; the map is offered when it can load. */
export function PointPicker({ point, start = null, here, atOnce, onPoint }: Props) {
  const { state: gps, locate } = useLocate(onPoint, atOnce);
  const [map, setMap] = useState<'closed' | 'open' | 'unavailable'>('closed');
  return (
    <View style={{ gap: space(2) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <Button title={here} small variant="secondary" loading={gps === 'asking'} onPress={locate} />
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
              onPoint(p, true);
              setMap('closed');
            }}
            onUnavailable={() => setMap('unavailable')}
          />
        </View>
      )}
    </View>
  );
}
