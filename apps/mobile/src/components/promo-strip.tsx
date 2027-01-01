import type { PromoBanner, PromoPlacement } from '@dari/contracts';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Linking, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { T } from '@/components/ui';
import { api } from '@/lib/api';
import { config } from '@/lib/config';
import { screenFor } from '@/lib/links';
import { webBase } from '@/lib/web-base';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

const TONE: Record<PromoBanner['tone'], { bg: string; fg: string; sub: string }> = {
  navy: { bg: colors.navy, fg: colors.ivory, sub: '#F6F0E0CC' },
  gold: { bg: colors.gold, fg: colors.navy, sub: '#0B1424B3' },
  ivory: { bg: colors.ivory, fg: colors.navy, sub: '#0B142499' },
};

/** Banners the admin publishes (merchant ads or Dari campaigns) for one place in the app. */
export function PromoStrip({ placement }: { placement: PromoPlacement }) {
  const { width } = useWindowDimensions();
  const q = useApi<PromoBanner[]>('/promos', { placement, city: config.city }, { staleTime: 5 * 60_000 });
  const promos = q.data ?? [];
  if (!promos.length) return null;
  const open = (p: PromoBanner) => {
    void api.post(`/promos/${p.id}/click`, {}).catch(() => undefined);
    if (!p.href) return;
    const screen = screenFor(p.href);
    if (screen) router.push(screen as never);
    // A page only the website has.
    else void Linking.openURL(p.href.startsWith('/') ? `${webBase()}${p.href}` : p.href);
  };
  const cardWidth = Math.min(width * 0.82, 360);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 2 }} snapToInterval={cardWidth + 12} decelerationRate="fast">
      {promos.map((p) => {
        const t = TONE[p.tone];
        return (
          <Pressable key={p.id} onPress={() => open(p)} accessibilityRole="button" accessibilityLabel={p.title} style={({ pressed }) => ({ width: cardWidth, minHeight: 104, borderRadius: 22, overflow: 'hidden', backgroundColor: t.bg, opacity: pressed ? 0.9 : 1, borderWidth: p.tone === 'ivory' ? 1 : 0, borderColor: '#E8DCC0' })}>
            {p.imageUrl && <Image source={{ uri: p.imageUrl }} style={{ position: 'absolute', inset: 0, opacity: 0.35 }} contentFit="cover" />}
            <View style={{ flex: 1, justifyContent: 'flex-end', padding: 16 }}>
              <T style={{ color: t.fg, fontFamily: fonts.display, fontSize: 19, lineHeight: 27 }}>{p.title}</T>
              {p.subtitle && <T style={{ color: t.sub, fontSize: 13, lineHeight: 20 }}>{p.subtitle}</T>}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
