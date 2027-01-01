import type { Product } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { Pressable, View } from 'react-native';
import { WasPrice } from '@/components/deals';
import { T } from '@/components/ui';
import { colors, fonts, radius, shadow } from '@/theme';
import { PopularBadge } from './item-sheet';
import { Photo } from './photo';

/** «من» when options or sizes change the price; sizes show their lowest one. A lower price stands beside the usual one. */
function Price({ p, color }: { p: Product; color: string }) {
  const prices = p.variants.map((v) => v.price);
  const min = prices.length ? Math.min(...prices) : p.price;
  const range = prices.length > 0 && min !== Math.max(...prices);
  const varies = range || p.options.some((g) => g.choices.some((c) => c.price > 0));
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 }}>
      <T style={{ color, fontFamily: fonts.bold }}>{varies ? 'من ' : ''}{money(min)}</T>
      {!range && <WasPrice of={p} />}
    </View>
  );
}

function AddButton({ p, onAdd, small }: { p: Product; onAdd: (p: Product) => void; small?: boolean }) {
  const size = 44; // WCAG 2.5.5 / HIG minimum; `small` only lightens the glyph
  return (
    <Pressable
      onPress={() => onAdd(p)}
      disabled={p.stock === 0}
      accessibilityRole="button"
      accessibilityLabel={`أضف ${p.name}`}
      hitSlop={6}
      style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.sand, opacity: p.stock === 0 ? 0.4 : 1 }, shadow]}
    >
      <T style={{ fontSize: small ? 22 : 24, lineHeight: 28, color: colors.goldDeep, fontFamily: fonts.bold }}>+</T>
    </Pressable>
  );
}

/** Menu row: text + photo with a quick-add button (Talabat-style density, Dari look). */
export function MenuRow({ p, onOpen, onAdd, canOrder, inCart }: { p: Product; onOpen: (p: Product) => void; onAdd: (p: Product) => void; canOrder: boolean; inCart: number }) {
  const soldOut = p.stock === 0;
  return (
    <Pressable onPress={() => onOpen(p)} accessibilityRole="button" accessibilityLabel={p.name} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, padding: 14, opacity: pressed ? 0.85 : soldOut ? 0.55 : 1 })}>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {inCart > 0 && (
            <View style={{ backgroundColor: colors.gold, borderRadius: radius.pill, minWidth: 22, height: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
              <T style={{ fontSize: 13, lineHeight: 18, fontFamily: fonts.bold, color: colors.navy }}>{inCart}×</T>
            </View>
          )}
          <T variant="label" style={{ fontSize: 15.5 }}>{p.name}</T>
          {p.isPopular && <PopularBadge />}
        </View>
        {p.description && <T variant="muted" numberOfLines={2}>{p.description}</T>}
        <View style={{ marginTop: 'auto' }}>{soldOut ? <T style={{ color: colors.navy, fontFamily: fonts.bold }}>نفدت الكمية</T> : <Price p={p} color={colors.navy} />}</View>
      </View>
      <View style={{ width: 104, height: 104 }}>
        <Photo uri={p.imageUrl} style={{ width: 104, height: 104, borderRadius: 18 }} glyphSize={36} />
        {canOrder && !soldOut && (
          <View style={{ position: 'absolute', bottom: -6, start: -6 }}>
            <AddButton p={p} onAdd={onAdd} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Card for the «الأكثر طلباً» rail. */
export function PopularCard({ p, onOpen, onAdd, canOrder }: { p: Product; onOpen: (p: Product) => void; onAdd: (p: Product) => void; canOrder: boolean }) {
  return (
    <Pressable onPress={() => onOpen(p)} style={{ width: 150, gap: 6 }} accessibilityRole="button" accessibilityLabel={p.name}>
      <View>
        <Photo uri={p.imageUrl} style={{ width: 150, height: 112, borderRadius: 18 }} glyphSize={36} />
        {canOrder && p.stock !== 0 && (
          <View style={{ position: 'absolute', bottom: 8, start: 8 }}>
            <AddButton p={p} onAdd={onAdd} small />
          </View>
        )}
      </View>
      <T variant="label" numberOfLines={1} style={{ fontSize: 14 }}>{p.name}</T>
      <Price p={p} color={colors.goldDeep} />
    </Pressable>
  );
}
