import type { Coupon, Deal } from '@dari/contracts';
import { couponText, money, number } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Photo } from '@/components/food/photo';
import { T } from '@/components/ui';
import { colors, fonts, radius, shadow } from '@/theme';

/** Items sold below their usual price, side by side. */
export function DealStrip({ deals }: { deals: Deal[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingVertical: 4 }}>
      {deals.map(({ product: p, business: b }) => (
        <Pressable key={p.id} onPress={() => router.push(`/b/${encodeURIComponent(b.slug)}`)} accessibilityRole="button" accessibilityLabel={`${p.name} من ${b.name}، ${money(p.price)} بدل ${money(p.compareAt!)}`} style={[{ width: 160, backgroundColor: colors.white, borderRadius: radius.card }, shadow]}>
          <Photo uri={p.imageUrl} style={{ width: 160, height: 112, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card }} glyphSize={40} />
          <View style={{ position: 'absolute', top: 8, start: 8, backgroundColor: colors.danger, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 2 }}>
            <T style={{ color: colors.white, fontFamily: fonts.bold, fontSize: 13, lineHeight: 20 }}>خصم {number(Math.round((1 - p.price / p.compareAt!) * 100))}٪</T>
          </View>
          <View style={{ padding: 12, gap: 2 }}>
            <T variant="label" numberOfLines={1} style={{ fontSize: 15 }}>{p.name}</T>
            <T variant="small" numberOfLines={1}>{b.name}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 6 }}>
              <T style={{ fontFamily: fonts.bold, color: colors.goldDeep }}>{money(p.price)}</T>
              <WasPrice of={p} />
            </View>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** The usual price, crossed, beside a lower one. */
export function WasPrice({ of: p }: { of: { price: number; compareAt: number | null } }) {
  if (p.compareAt === null || p.compareAt <= p.price) return null;
  return <T variant="small" style={{ textDecorationLine: 'line-through' }}>{money(p.compareAt)}</T>;
}

/** A code typed in the cart. */
export function CodeCard({ code: c, place }: { code: Coupon; place?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.gold, backgroundColor: '#EBD59633', borderRadius: radius.card, padding: 14 }}>
      <View style={{ flex: 1 }}>
        <T variant="label">{c.title}</T>
        <T variant="muted">{[couponText(c), c.minOrder > 0 && `للطلبات من ${money(c.minOrder)}`, c.firstOrder && 'للطلب الأول', place].filter(Boolean).join(' · ')}</T>
      </View>
      <T selectable style={{ backgroundColor: colors.navy, color: colors.champagne, fontFamily: fonts.bold, borderRadius: 16, overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 4 }}>{c.code}</T>
    </View>
  );
}
