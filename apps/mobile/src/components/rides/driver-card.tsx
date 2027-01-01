import { carName, type Ride, VEHICLE_LABEL } from '@dari/contracts';
import { countText } from '@dari/contracts/i18n';
import { Image } from 'expo-image';
import { View } from 'react-native';
import { Icon } from '@/components/icons';
import { Stars, T } from '@/components/ui';
import { VEHICLE_ICON } from '@/lib/rides';
import { colors, fonts } from '@/theme';

/** Who is coming, and the car to look for: the plate is what the rider checks in the street. */
export function DriverCard({ driver: d }: { driver: NonNullable<Ride['driver']> }) {
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {d.photoUrl ? (
          <Image source={{ uri: d.photoUrl }} accessibilityLabel="صورة السيارة" style={{ width: 80, height: 64, borderRadius: 16 }} contentFit="cover" />
        ) : (
          <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={VEHICLE_ICON[d.vehicle.type]} size={34} color={colors.champagne} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="label" style={{ fontSize: 17 }}>{d.name}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8 }}>
            {!!d.rating && <Stars value={d.rating} />}
            {d.trips > 0 && <T variant="small">{countText(d.trips, 'ride')}</T>}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, borderRadius: 16, backgroundColor: colors.ivory, padding: 12 }}>
        <View>
          <T variant="muted">{VEHICLE_LABEL[d.vehicle.type]}</T>
          <T variant="label">{carName(d.vehicle)}</T>
        </View>
        <View accessible accessibilityLabel={`رقم اللوحة ${d.vehicle.plate}`} style={{ borderWidth: 2, borderColor: colors.navy, borderRadius: 8, backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 2 }}>
          <T style={{ fontFamily: fonts.bold, fontSize: 20, lineHeight: 32, letterSpacing: 1, color: colors.navy, writingDirection: 'ltr' }}>{d.vehicle.plate}</T>
        </View>
      </View>
    </View>
  );
}
