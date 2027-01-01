import { type ErrandType, ORDER_KIND, ORDER_KINDS, type OrderKind } from '@dari/contracts';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Icon, type IconName } from '@/components/icons';
import { T } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { colors, fonts, radius } from '@/theme';

export const ORDER_ICON: Record<OrderKind, IconName> = { buy_for_me: 'bag', ride: 'car', citizen_to_citizen: 'box', document: 'paper' };
const TONE = {
  day: { icon: colors.goldDeep, title: colors.navy, hint: colors.muted, edge: colors.sand, back: colors.white },
  night: { icon: colors.champagne, title: colors.ivory, hint: '#F6F0E0CC', edge: '#EBD5964D', back: '#FFFFFF1A' },
};

/** The four things one can ask for. `chosen` is what this screen is about; `onPick` switches errands without losing what was typed. */
export function OrderTiles({ tone = 'day', chosen, onPick, go = (href) => router.push(href as never) }: { tone?: keyof typeof TONE; chosen?: OrderKind; onPick?(errand: ErrandType): void; go?(href: string): void }) {
  const c = TONE[tone];
  return (
    <View accessibilityLabel="ماذا تريد" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {ORDER_KINDS.map((kind) => {
        const { label, hint, href } = ORDER_KIND[kind];
        const on = chosen === kind;
        return (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${hint}`}
            accessibilityState={{ selected: on }}
            onPress={() => {
              haptic.select();
              if (on) return;
              if (onPick && kind !== 'ride') onPick(kind);
              else go(href);
            }}
            style={({ pressed }) => ({ flexGrow: 1, flexBasis: '45%', minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.tile, borderWidth: on ? 2 : 1, borderColor: on ? colors.gold : c.edge, backgroundColor: on ? '#EBD59640' : c.back, opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name={ORDER_ICON[kind]} size={30} color={c.icon} />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: fonts.bold, fontSize: 16, lineHeight: 24, color: c.title }}>{label}</T>
              <T style={{ fontSize: 13, lineHeight: 19, color: c.hint }} numberOfLines={1}>{hint}</T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
