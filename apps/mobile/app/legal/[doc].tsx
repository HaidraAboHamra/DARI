import { LEGAL, LEGAL_DOCUMENTS, type LegalDocumentKey } from '@dari/contracts';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { Card, Empty, Screen, styles, T } from '@/components/ui';
import { colors, fonts } from '@/theme';

/** Privacy policy / terms — same text as the website (from @dari/contracts). */
export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  if (!LEGAL_DOCUMENTS.includes(doc as LegalDocumentKey)) return <Empty title="الصفحة غير موجودة" />;
  const d = LEGAL[doc as LegalDocumentKey];
  const other: LegalDocumentKey = doc === 'privacy' ? 'terms' : 'privacy';
  return (
    <Screen>
      <Stack.Screen options={{ title: d.title }} />
      <View style={[styles.night, { gap: 8 }]}>
        <T style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 38, color: colors.champagne }}>{d.title}</T>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>آخر تحديث: {d.updatedAt}</T>
        <T style={{ color: colors.ivory, lineHeight: 26 }}>{d.intro}</T>
      </View>
      {d.sections.map((s) => (
        <Card key={s.heading} style={{ gap: 8 }}>
          <T variant="title">{s.heading}</T>
          {s.paragraphs.map((p) => (
            <View key={p} style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.gold, marginTop: 11 }} />
              <T style={{ flex: 1, lineHeight: 26 }}>{p}</T>
            </View>
          ))}
        </Card>
      ))}
      <T variant="label" style={{ textAlign: 'center', color: colors.navy, textDecorationLine: 'underline' }} onPress={() => router.replace(`/legal/${other}`)}>
        اقرأ أيضاً: {LEGAL[other].title}
      </T>
    </Screen>
  );
}
