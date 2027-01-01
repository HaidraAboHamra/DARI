import { COURIER_VEHICLE_LABEL, COURIER_VEHICLES, type CourierHome, type CourierVehicle } from '@dari/contracts';
import { useState } from 'react';
import { View } from 'react-native';
import { PhotoPick } from '@/components/photo-pick';
import { Button, Card, Chip, ErrorText, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { haptic } from '@/lib/haptics';
import { uploadPhoto } from '@/lib/photo';
import { useAction } from '@/lib/use-action';
import { space } from '@/theme';

/** Papers are checked in person: nothing private is uploaded here. */
export function JoinForm({ again, onSent }: { again: boolean; onSent(home: CourierHome): void }) {
  const [vehicle, setVehicle] = useState<CourierVehicle>('moto');
  const [plate, setPlate] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const { busy, error, run } = useAction();
  const send = () =>
    void run(async () => {
      const photoUrl = photo ? await uploadPhoto(photo) : undefined;
      onSent(await api.post<CourierHome>('/courier/apply', { citySlug: config.city, vehicle, ...(plate.trim() && { plate: plate.trim() }), photoUrl }));
      haptic.success();
    });
  return (
    <Card style={{ gap: space(5) }}>
      <View style={{ gap: space(2) }}>
        <T variant="label" style={{ fontSize: 14 }}>بماذا توصّل؟</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {COURIER_VEHICLES.map((v) => <Chip key={v} label={COURIER_VEHICLE_LABEL[v]} active={vehicle === v} onPress={() => setVehicle(v)} />)}
        </View>
      </View>
      <Input label="رقم اللوحة (إن كانت لمركبتك لوحة)" maxLength={20} value={plate} onChangeText={setPlate} />
      <PhotoPick label="صورتك الشخصية" hint="يراها الزبون ليعرف من سيأتيه." shape="face" uri={photo} onPick={setPhoto} />
      <ErrorText message={error} />
      <Button title={again ? 'أرسل الطلب من جديد' : 'أرسل طلب الانضمام'} loading={busy} onPress={send} />
      <T variant="muted">يتصل بك فريق داري لتأكيد رقمك والاطلاع على أوراقك. لا ترفع صورة هويتك هنا.</T>
    </Card>
  );
}
