import type { OrderQuote } from '@dari/contracts';
import { couponText } from '@dari/contracts/i18n';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Input, T } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { colors, fonts, radius, touch } from '@/theme';

/** A code typed here, or one of those open to everyone that work on this cart. */
export function Codes({ quote: q, code, checked, onCode }: { quote: OrderQuote | undefined; /** The one being used. */ code: string; /** Whether `quote` already answers it. */ checked: boolean; onCode(code: string): void }) {
  const [typed, setTyped] = useState('');
  const use = (next: string) => {
    haptic.select();
    setTyped(next);
    onCode(next);
  };
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Input accessibilityLabel="كود الخصم" placeholder="كود الخصم" autoCapitalize="characters" autoCorrect={false} maxLength={20} value={typed} onChangeText={(t) => setTyped(t.toUpperCase())} />
        </View>
        <Button small title="تطبيق" variant="secondary" disabled={!typed.trim() || typed.trim() === code} onPress={() => use(typed.trim())} />
      </View>
      {checked && q?.couponError && <T style={{ color: colors.danger }}>{q.couponError}</T>}
      {q?.coupon ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T style={{ color: colors.success }}>{q.coupon.title} ✓</T>
          <Pressable accessibilityRole="button" onPress={() => use('')} style={{ minHeight: touch, justifyContent: 'center', paddingHorizontal: 8 }}>
            <T variant="muted" style={{ textDecorationLine: 'underline' }}>إزالة</T>
          </Pressable>
        </View>
      ) : (
        !!q?.codes.length && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {q.codes.map((c) => (
              <Pressable key={c.code} accessibilityRole="button" accessibilityLabel={`${c.title}، الكود ${c.code}`} onPress={() => use(c.code)} style={{ minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.gold }}>
                <T style={{ fontSize: 14, fontFamily: fonts.medium, color: colors.navy }}>{couponText(c)}</T>
                <T style={{ fontSize: 14, fontFamily: fonts.bold, color: colors.goldDeep }}>{c.code}</T>
              </Pressable>
            ))}
          </View>
        )
      )}
    </View>
  );
}
