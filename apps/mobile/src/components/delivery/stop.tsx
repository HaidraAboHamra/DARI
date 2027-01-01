import type { Place } from '@dari/contracts';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Button, T } from '@/components/ui';
import { call, routeTo } from '@/lib/links';
import { colors } from '@/theme';

/** A place on the way: who is there, how to call them, and the road to it. */
export function Stop({ title, name, place, phone, done, children }: { title: string; name?: string; place: Pick<Place, 'text' | 'location'>; phone?: string | null; done: boolean; children?: ReactNode }) {
  return (
    <View style={{ gap: 6, borderStartWidth: 4, borderStartColor: done ? colors.sand : colors.gold, paddingStart: 12, opacity: done ? 0.6 : 1 }}>
      <T variant="muted">{title}</T>
      {name && <T variant="label">{name}</T>}
      <T variant={name ? 'body' : 'label'}>{place.text}</T>
      {!done && (phone || place.location) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {phone && <Button small variant="secondary" title="اتصال" style={{ paddingHorizontal: 24 }} onPress={() => call(phone)} />}
          {place.location && <Button small variant="secondary" title="الطريق" style={{ paddingHorizontal: 24 }} onPress={() => routeTo(place.location!)} />}
        </View>
      )}
      {children}
    </View>
  );
}
