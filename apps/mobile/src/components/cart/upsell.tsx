import { type Cart, makeLine, type Product } from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Photo } from '@/components/food/photo';
import { T } from '@/components/ui';
import { useCart } from '@/lib/cart';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

/** «أضف إلى طلبك»: popular one-tap items of this shop that are not in the basket yet. */
export function Upsell({ cart }: { cart: Cart }) {
  const { add } = useCart();
  const menu = useApi<Product[]>(`/businesses/${cart.businessId}/products`);
  const suggestions = useMemo(() => {
    const inCart = new Set(cart.lines.map((l) => l.productId));
    return (menu.data ?? [])
      .filter((p) => !inCart.has(p.id) && !p.variants.length && p.options.every((g) => g.min === 0) && p.stock !== 0)
      .sort((a, b) => Number(b.isPopular) - Number(a.isPopular))
      .slice(0, 8);
  }, [menu.data, cart.lines]);
  if (!suggestions.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <T variant="label">أضف إلى طلبك</T>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 10 }}
      >
        {suggestions.map((p) => (
          <Pressable
            key={p.id}
            onPress={() => {
              haptic.tap();
              add(
                {
                  businessId: cart.businessId,
                  businessName: cart.businessName,
                  businessSlug: cart.businessSlug,
                },
                makeLine(p),
              );
            }}
            style={{ width: 120, gap: 4 }}
            accessibilityRole="button"
            accessibilityLabel={`أضف ${p.name}`}
          >
            <View>
              <Photo
                uri={p.imageUrl}
                style={{ width: 120, height: 84, borderRadius: 14 }}
                glyphSize={28}
              />
              <View
                style={{
                  position: 'absolute',
                  bottom: 6,
                  start: 6,
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: colors.white,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <T
                  style={{
                    fontFamily: fonts.bold,
                    color: colors.goldDeep,
                    fontSize: 18,
                    lineHeight: 22,
                  }}
                >
                  +
                </T>
              </View>
            </View>
            <T numberOfLines={1} style={{ fontSize: 14 }}>
              {p.name}
            </T>
            <T style={{ fontSize: 14, color: colors.goldDeep, fontFamily: fonts.bold }}>
              {money(p.price)}
            </T>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}
