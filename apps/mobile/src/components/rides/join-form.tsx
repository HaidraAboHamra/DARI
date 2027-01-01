import { type DriverHome, VEHICLE_LABEL, VEHICLE_TYPES, type VehicleType } from '@dari/contracts';
import { useState } from 'react';
import { View } from 'react-native';
import { PhotoPick } from '@/components/photo-pick';
import { Button, Card, Chip, ErrorText, Input, T } from '@/components/ui';
import { api } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { uploadPhoto } from '@/lib/photo';
import { useAction } from '@/lib/use-action';
import { space } from '@/theme';

const ABOUT = [
  { name: 'make', label: 'الشركة', example: 'كيا' },
  { name: 'model', label: 'الطراز', example: 'ريو' },
  { name: 'color', label: 'اللون', example: 'أبيض' },
  { name: 'plate', label: 'رقم اللوحة', example: '' },
] as const;

/** The licence and the car's papers are seen in person: nothing private is uploaded here. */
export function DriverJoinForm({ again, onSent }: { again: boolean; onSent(home: DriverHome): void }) {
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [about, setAbout] = useState({ make: '', model: '', color: '', plate: '' });
  const [photo, setPhoto] = useState<string | null>(null);
  const { busy, error, setError, run } = useAction();
  const send = () => {
    const missing = ABOUT.find((f) => !about[f.name].trim());
    if (missing) return setError(`اكتب ${missing.label}`);
    void run(async () => {
      const photoUrl = photo ? await uploadPhoto(photo) : undefined;
      onSent(await api.post<DriverHome>('/driver/apply', { vehicleType, ...about, photoUrl }));
      haptic.success();
    });
  };
  return (
    <Card style={{ gap: space(5) }}>
      <View style={{ gap: space(2) }}>
        <T variant="label" style={{ fontSize: 14 }}>ماذا تقود؟</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VEHICLE_TYPES.map((v) => <Chip key={v} label={VEHICLE_LABEL[v]} active={vehicleType === v} onPress={() => setVehicleType(v)} />)}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {ABOUT.map((f) => (
          <View key={f.name} style={{ flexGrow: 1, flexBasis: '45%' }}>
            <Input label={f.label} placeholder={f.example} maxLength={f.name === 'plate' ? 20 : 30} value={about[f.name]} onChangeText={(v) => setAbout({ ...about, [f.name]: v })} />
          </View>
        ))}
      </View>
      <PhotoPick label="صورة السيارة" hint="من الأمام وتظهر فيها اللوحة: يراها الراكب ليعرف سيارتك." shape="wide" uri={photo} onPick={setPhoto} />
      <ErrorText message={error} />
      <Button title={again ? 'أرسل الطلب من جديد' : 'أرسل طلب الانضمام'} loading={busy} onPress={send} />
      <T variant="muted">يتصل بك فريق داري ليرى رخصتك وأوراق السيارة. لا ترفع صورها هنا.</T>
    </Card>
  );
}
