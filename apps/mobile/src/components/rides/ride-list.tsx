import { isRideActive, type Ride, RIDE_STATUS_LABEL, VEHICLE_LABEL } from '@dari/contracts';
import { dayAndClock, money, timeAgo } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { View } from 'react-native';
import { Badge, Card, styles, T } from '@/components/ui';

/** A person's trips: booked ones by their time, the others by when they were asked for. */
export function RideList({ rides }: { rides: Ride[] }) {
  return rides.map((r) => (
    <Card key={r.id} onPress={() => router.push(`/rides/${r.id}`)} style={{ gap: 4 }}>
      <View style={styles.row}>
        <T variant="label" style={{ flex: 1 }}>{VEHICLE_LABEL[r.vehicleType]}</T>
        <Badge label={RIDE_STATUS_LABEL[r.status]} tone={r.status === 'completed' ? 'success' : isRideActive(r.status) || r.status === 'scheduled' ? 'gold' : 'danger'} />
      </View>
      <T numberOfLines={1}>{r.pickup.text} ← {r.dropoff.text}</T>
      <T variant="muted">{money(r.fare)} · {r.status === 'scheduled' && r.scheduledAt ? dayAndClock(r.scheduledAt) : timeAgo(r.createdAt)}</T>
    </Card>
  ));
}
