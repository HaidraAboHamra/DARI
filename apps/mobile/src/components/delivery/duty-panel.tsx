import type { ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { Button, styles, T } from '@/components/ui';
import { colors, fonts, space } from '@/theme';
import type { Gps } from './use-duty';

const GPS_HELP: Partial<Record<Gps, string>> = {
  asking: 'نحدد موقعك…',
  denied: 'الموقع مغلق لتطبيق داري. اسمح به من إعدادات الهاتف ثم أعد المحاولة: بلا موقعك لا نعرف الأقرب.',
  failed: 'تعذّر تحديد موقعك. تأكد من تشغيل الموقع في الهاتف ثم أعد المحاولة.',
};

interface Props {
  online: boolean;
  gps: Gps;
  /** Under the title: what happens now, or what starting brings. */
  hint: string;
  busy: boolean;
  onStart(): void;
  onStop(): void;
  stats: [label: string, value: string][];
  children?: ReactNode;
}

/** On or off duty, and the day so far. */
export function DutyPanel({ online, gps, hint, busy, onStart, onStop, stats, children }: Props) {
  return (
    <View style={[online ? styles.night : styles.card, { gap: space(4) }]}>
      <View>
        <T variant="title" style={online && { color: colors.ivory }}>{online ? 'أنت متصل' : 'أنت خارج الدوام'}</T>
        <T variant="muted" style={online && { color: '#F6F0E0CC' }}>{hint}</T>
      </View>
      {GPS_HELP[gps] && <T style={{ color: online ? colors.champagne : gps === 'asking' ? colors.muted : colors.danger }}>{GPS_HELP[gps]}</T>}
      {gps === 'denied' && <Button small variant={online ? 'onNight' : 'secondary'} title="افتح إعدادات الهاتف" onPress={() => void Linking.openSettings()} />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {stats.map(([label, value]) => (
          <View key={label} style={{ flex: 1, alignItems: 'center', borderRadius: 16, paddingHorizontal: 4, paddingVertical: 10, backgroundColor: online ? '#FFFFFF1A' : colors.ivory }}>
            <T style={{ fontSize: 13, lineHeight: 20, textAlign: 'center', color: online ? '#F6F0E0CC' : colors.muted }}>{label}</T>
            <T style={{ fontFamily: fonts.bold, textAlign: 'center', color: online ? colors.ivory : colors.navy }}>{value}</T>
          </View>
        ))}
      </View>
      {children && <T variant="small" style={online && { color: '#F6F0E0B3' }}>{children}</T>}
      {online ? <Button variant="onNight" title="إنهاء الدوام" loading={busy} onPress={onStop} /> : <Button title="ابدأ الدوام" loading={gps === 'asking'} onPress={onStart} />}
    </View>
  );
}
