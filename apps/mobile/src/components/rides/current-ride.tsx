import { parseLira, type Ride, RIDE_DRIVER_NEXT, RIDE_DRIVER_STATUS_LABEL, RIDE_QUICK, type RideAdvanceInput, VEHICLE_LABEL } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { useState } from 'react';
import { View } from 'react-native';
import { Chat } from '@/components/delivery/chat';
import { Stop } from '@/components/delivery/stop';
import { Badge, Button, Card, ErrorText, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useAction } from '@/lib/use-action';
import { colors, fonts, radius, space } from '@/theme';
import { SosButton } from './sos';

/** The rider in the car, or on the way to them: where to go now, and the one button that moves the trip on. */
export function CurrentRide({ ride: r, onChange }: { ride: Ride; onChange(ride: Ride | null): void }) {
  const { busy, error, run } = useAction();
  const [chat, setChat] = useState(false);
  const [pin, setPin] = useState('');
  const [change, setChange] = useState('');
  const next = RIDE_DRIVER_NEXT[r.status];
  const inside = r.status === 'in_progress';
  const act = (path: string, body: object) =>
    void run(async () => {
      onChange(await api.post<Ride>(path, body));
      haptic.success();
    });
  const back = parseLira(change) ?? 0;
  const step = (status: RideAdvanceInput['status']) => act(`/driver/rides/${r.id}/advance`, { status, ...(status === 'in_progress' && { pin }), ...(status === 'completed' && back > 0 && { change: back }) });

  return (
    <Card style={{ gap: space(4) }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.goldDeep }}>{VEHICLE_LABEL[r.vehicleType]}</T>
          <T variant="label" style={{ fontSize: 19, lineHeight: 30 }}>{RIDE_DRIVER_STATUS_LABEL[r.status]}</T>
        </View>
        <Badge tone="success" label={`لك ${money(r.fare - (r.commission ?? 0))}`} />
      </View>

      <Stop title="الراكب" name={r.rider?.name} place={r.pickup} phone={r.rider?.phone} done={inside}>
        {r.note && <T style={{ backgroundColor: '#EBD5964D', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>{r.note}</T>}
      </Stop>
      <Stop title="الوجهة" place={r.dropoff} done={false}>
        <T>{r.payment === 'cash' ? <>خذ منه <T style={{ fontFamily: fonts.bold, fontSize: 19, color: colors.navy }}>{money(r.fare)}</T> نقداً</> : 'الأجرة من محفظته: لا تأخذ منه شيئاً'}</T>
      </Stop>

      {r.status === 'arrived' && (
        <View style={{ backgroundColor: colors.ivory, borderRadius: radius.tile, padding: space(4), gap: 4 }}>
          <Input label="رمز البدء" keyboardType="number-pad" maxLength={4} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} style={{ textAlign: 'center', fontSize: 26, letterSpacing: 10, fontFamily: fonts.bold }} />
          <T variant="muted">أربعة أرقام عند الراكب. اطلبها منه حين يركب.</T>
        </View>
      )}
      {inside && r.payment === 'cash' && (
        <View style={{ gap: 4 }}>
          <Input label="الباقي إلى محفظته (اختياري)" keyboardType="decimal-pad" maxLength={12} value={change} onChangeText={setChange} />
          <T variant="muted">ليس معك فراطة؟ اكتب الباقي فيُحوَّل من رصيدك إلى محفظته.</T>
        </View>
      )}

      <ErrorText message={error} />
      {next && <Button title={next.label} loading={busy} disabled={r.status === 'arrived' && pin.length !== 4} onPress={() => step(next.status)} />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Button small variant="secondary" title={chat ? 'إغلاق المراسلة' : 'مراسلة الراكب'} onPress={() => setChat(!chat)} />
        {!inside && <Button small variant="danger" title="أعتذر عنه" disabled={busy} onPress={() => confirmAction('الاعتذار عن هذا المشوار؟', 'سنبحث عن سائق آخر.', 'أعتذر', () => act(`/rides/${r.id}/cancel`, { reason: 'اعتذر السائق' }))} />}
      </View>
      {chat && <Chat path={`/rides/${r.id}/messages`} quick={RIDE_QUICK.driver} />}
      <SosButton ride={r} onDone={() => onChange(null)} />
    </Card>
  );
}
