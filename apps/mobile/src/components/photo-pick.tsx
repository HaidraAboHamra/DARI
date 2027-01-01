import { Image } from 'expo-image';
import { View } from 'react-native';
import { takePhoto } from '@/lib/photo';
import { useAction } from '@/lib/use-action';
import { space } from '@/theme';
import { Button, ErrorText, T } from './ui';

const SHAPE = { face: { width: 96, height: 96, borderRadius: 48, alignSelf: 'center' }, wide: { width: '100%', height: 170, borderRadius: 16 } } as const;

/** One picture from the camera or the phone, shown as soon as it is chosen; the form sends it. */
export function PhotoPick({ label, hint, uri, shape, onPick }: { label: string; hint: string; uri: string | null; shape: keyof typeof SHAPE; onPick(uri: string): void }) {
  const { busy, error, run } = useAction();
  const pick = (from: 'camera' | 'library') =>
    void run(async () => {
      const taken = await takePhoto(from);
      if (taken) onPick(taken);
    });
  return (
    <View style={{ gap: space(2) }}>
      <T variant="label" style={{ fontSize: 14 }}>{label}</T>
      <T variant="muted">{hint}</T>
      {uri && <Image source={{ uri }} style={SHAPE[shape]} contentFit="cover" />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button small style={{ flex: 1 }} variant="secondary" title="التقط صورة" disabled={busy} onPress={() => pick('camera')} />
        <Button small style={{ flex: 1 }} variant="secondary" title="من الهاتف" disabled={busy} onPress={() => pick('library')} />
      </View>
      <ErrorText message={error} />
    </View>
  );
}
