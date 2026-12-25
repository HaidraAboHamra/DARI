import { type CityPlace, directionsUrl, matchesArabic, OPEN_STATE_LABEL, openStateAt, whatsappUrl } from '@dari/contracts';
import { useMemo, useState } from 'react';
import { FlatList, Linking, ScrollView, View } from 'react-native';
import { Badge, Button, Card, Chip, Empty, Input, Loading, T } from '@/components/ui';
import { usePlaces } from '@/lib/places/use-places';
import { colors, space } from '@/theme';

const stamp = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

/** The city's places from the phone's own database: shown when the map page cannot load. */
export function OfflinePlaces({ onRetry }: { onRetry: () => void }) {
  const { copy, syncing, refresh } = usePlaces();
  const [query, setQuery] = useState('');
  const [layer, setLayer] = useState<string | null>(null);
  const label = useMemo(() => new Map(copy?.layers.map((l) => [l.slug, l.nameAr])), [copy]);
  if (!copy) return <Loading />;

  const now = new Date();
  const shown = copy.places.filter((p) => (!layer || p.layer === layer) && matchesArabic(query, p.name, p.addressHint, label.get(p.layer)));
  const retry = async () => {
    if (await refresh()) onRetry();
  };

  return (
    <View style={{ flex: 1, padding: space(4), gap: space(3) }}>
      <View style={{ gap: space(1) }}>
        <T variant="title">أماكن سلمية</T>
        <T variant="small" style={{ color: colors.muted }}>
          {copy.syncedAt ? `بدون إنترنت · آخر تحديث ${stamp.format(new Date(copy.syncedAt))}` : 'لا يوجد اتصال، ولم تُحفظ الأماكن على هاتفك بعد.'}
        </T>
      </View>
      <Button title={syncing ? 'نحاول الاتصال…' : 'إعادة المحاولة'} small loading={syncing} onPress={() => void retry()} />
      {copy.places.length > 0 && (
        <>
          <Input value={query} onChangeText={setQuery} placeholder="ابحث: صيدلية، معلم…" accessibilityLabel="ابحث في الأماكن" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space(2) }}>
            <Chip label="الكل" active={!layer} onPress={() => setLayer(null)} />
            {copy.layers.map((l) => (
              <Chip key={l.slug} label={l.nameAr} active={layer === l.slug} onPress={() => setLayer(l.slug)} />
            ))}
          </ScrollView>
          <FlatList
            data={shown}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: space(3), paddingBottom: space(6) }}
            renderItem={({ item }) => <PlaceRow place={item} layer={label.get(item.layer)} open={openStateAt(item.openingHours, now, copy.timeZone)} />}
            ListFooterComponent={<T variant="small" style={{ color: colors.muted, textAlign: 'center' }}>© OpenStreetMap contributors</T>}
            ListEmptyComponent={<Empty title="لا نتائج" hint="جرّب كلمة أخرى أو اختر «الكل»." />}
          />
        </>
      )}
    </View>
  );
}

function PlaceRow({ place: p, layer, open }: { place: CityPlace; layer?: string; open: 'open' | 'closed' | 'unknown' }) {
  const go = (url: string) => void Linking.openURL(url).catch(() => undefined);
  return (
    <Card>
      <T style={{ fontWeight: '700' }}>{p.name}</T>
      <T variant="small" style={{ color: colors.muted }}>
        {[layer, p.addressHint].filter(Boolean).join(' · ')}
      </T>
      <View style={{ flexDirection: 'row', gap: space(2), marginVertical: space(2) }}>
        <Badge label={OPEN_STATE_LABEL[open]} tone={open === 'open' ? 'success' : open === 'closed' ? 'danger' : 'neutral'} />
        {p.isSample && <Badge label="تجريبي" tone="gold" />}
      </View>
      <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
        {p.phone && <Button title="اتصال" small onPress={() => go(`tel:${p.phone}`)} />}
        {p.whatsapp && <Button title="واتساب" small variant="secondary" onPress={() => go(whatsappUrl(p.whatsapp!))} />}
        <Button title="الاتجاهات" small variant="secondary" onPress={() => go(directionsUrl(p))} />
      </View>
    </Card>
  );
}
