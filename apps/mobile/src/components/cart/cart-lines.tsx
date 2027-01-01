import type { BusinessDetail, Cart } from '@dari/contracts';
import { etaRange, money } from '@dari/contracts/i18n';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Photo } from '@/components/food/photo';
import { Icon } from '@/components/icons';
import { Card, IconButton, styles, T } from '@/components/ui';
import { useCart } from '@/lib/cart';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { colors, fonts } from '@/theme';

/** The shop, and what was chosen from it. */
export function CartLines({ cart, business: b }: { cart: Cart; business: BusinessDetail | undefined }) {
  const { setQuantity, clear } = useCart();
  return (
    <>
      <Pressable
        onPress={() => router.push(`/b/${encodeURIComponent(cart.businessSlug)}`)}
        style={[styles.row, { gap: 12 }]}
      >
        <Photo
          uri={b?.logoUrl}
          style={{ width: 48, height: 48, borderRadius: 14 }}
          glyphSize={26}
        />
        <View style={{ flex: 1 }}>
          <T variant="title" numberOfLines={1}>
            {cart.businessName}
          </T>
          {b && (
            <T variant="small">
              التوصيل خلال {etaRange(b.prepMinutes)}
              {b.isOpen ? '' : ' · مغلق الآن'}
            </T>
          )}
        </View>
        <IconButton
          icon="trash"
          label="إفراغ السلة"
          tone="plain"
          color={colors.danger}
          onPress={() =>
            confirmAction(
              'إفراغ السلة؟',
              `سيتم حذف كل أصناف ${cart.businessName}.`,
              'إفراغ',
              clear,
            )
          }
        />
      </Pressable>
      <Card style={{ padding: 0 }}>
        {cart.lines.map((l, i) => (
          <View
            key={l.key}
            style={[
              styles.row,
              {
                padding: 12,
                gap: 12,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.sand,
                alignItems: 'flex-start',
              },
            ]}
          >
            <Photo
              uri={l.imageUrl}
              style={{ width: 58, height: 58, borderRadius: 14 }}
              glyphSize={24}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="label">{l.name}</T>
              {!!l.optionsLabel && (
                <T variant="small" style={{ color: colors.ink }}>
                  {l.optionsLabel}
                </T>
              )}
              {l.note && (
                <T variant="small" style={{ color: colors.goldDeep }}>
                  «{l.note}»
                </T>
              )}
              <T style={{ fontFamily: fonts.bold, marginTop: 2 }}>
                {money(l.price * l.quantity)}
              </T>
            </View>
            <View style={[styles.row, { gap: 6 }]}>
              <Pressable
                onPress={() => setQuantity(l.key, l.quantity - 1)}
                style={qty(false)}
                accessibilityLabel={l.quantity === 1 ? `حذف ${l.name}` : 'إنقاص'}
              >
                {l.quantity === 1 ? (
                  <Icon name="trash" size={18} color={colors.danger} />
                ) : (
                  <T style={{ fontSize: 20 }}>−</T>
                )}
              </Pressable>
              <T style={{ minWidth: 22, textAlign: 'center', fontFamily: fonts.bold }}>
                {l.quantity}
              </T>
              <Pressable
                onPress={() => {
                  haptic.tap();
                  setQuantity(l.key, l.quantity + 1);
                }}
                style={qty(true)}
                accessibilityLabel="زيادة"
              >
                <T style={{ fontSize: 20 }}>+</T>
              </Pressable>
            </View>
          </View>
        ))}
      </Card>
    </>
  );
}

function qty(primary: boolean) {
  return {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: primary ? colors.gold : colors.white,
    borderWidth: primary ? 0 : 1,
    borderColor: colors.sand,
  };
}
