import { EMERGENCY_NUMBERS, type Ride } from '@dari/contracts';
import { View } from 'react-native';
import { Button, Card, ErrorText, T } from '@/components/ui';
import { api } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { call } from '@/lib/links';
import { useAction } from '@/lib/use-action';
import { colors, space } from '@/theme';

/** Tells Dari's team, and puts the emergency numbers one tap away. */
export function SosButton({ ride, onDone }: { ride: Pick<Ride, 'id' | 'sos'>; onDone(): void }) {
  const { busy, error, run } = useAction();
  const press = () => confirmAction('طوارئ', 'سنُبلغ فريق داري فوراً بموقع رحلتك. هل تريد المتابعة؟', 'أبلغ الآن', () => void run(async () => {
    await api.post(`/rides/${ride.id}/sos`, {});
    onDone();
  }));
  if (!ride.sos) {
    return (
      <>
        <Button title="طوارئ" variant="danger" loading={busy} onPress={press} />
        <ErrorText message={error} />
      </>
    );
  }
  return (
    <Card style={{ gap: space(3), borderWidth: 2, borderColor: colors.danger }}>
      <T variant="label" style={{ color: colors.danger }}>وصل بلاغك إلى فريق داري. إن كنت في خطر اتصل الآن:</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} variant="danger" title={`الشرطة ${EMERGENCY_NUMBERS.police}`} onPress={() => call(EMERGENCY_NUMBERS.police)} />
        <Button style={{ flex: 1 }} variant="danger" title={`الإسعاف ${EMERGENCY_NUMBERS.ambulance}`} onPress={() => call(EMERGENCY_NUMBERS.ambulance)} />
      </View>
    </Card>
  );
}
