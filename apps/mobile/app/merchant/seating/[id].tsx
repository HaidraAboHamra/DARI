import { type CityEvent, LAYOUT_KIND_LABEL, LAYOUT_TEMPLATE_LABEL, LAYOUT_TEMPLATES, type LayoutTemplate, type VenueLayout } from '@dari/contracts';
import { eventWhen, number } from '@dari/contracts/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { List, Row } from '@/components/admin/kit';
import { Badge, Card, Chip, Empty, ErrorText, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { space } from '@/theme';

/**
 * «المخططات والمقاعد» on the phone: the business's plan library (opened for viewing and simple edits —
 * full drawing lives on the web) and its events, each opening the live guest map.
 */
export default function SeatingHome() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const layouts = useApi<VenueLayout[]>(`/merchant/businesses/${id}/layouts`);
  const events = useApi<CityEvent[]>('/events/organized');
  const [busy, setBusy] = useState<LayoutTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = (events.data ?? []).filter((e) => e.businessId === id && new Date(e.startsAt).getTime() > Date.now() - 86_400_000);

  const fromTemplate = async (template: LayoutTemplate) => {
    setBusy(template);
    setError(null);
    try {
      const l = await api.post<VenueLayout>(`/merchant/businesses/${id}/layouts/from-template`, { template });
      haptic.success();
      await layouts.refetch();
      router.push({ pathname: '/merchant/layout/[layoutId]', params: { layoutId: l.id, biz: id } });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen refreshing={layouts.isRefetching} onRefresh={() => void Promise.all([layouts.refetch(), events.refetch()])}>
      <Stack.Screen options={{ title: 'المخططات والمقاعد' }} />
      {layouts.error ? (
        <Empty title="خدمة المخططات غير مفعّلة" hint={errorMessage(layouts.error)} />
      ) : (
        <>
          <Section title="الفعاليات والرحلات">
            {events.isLoading ? <Loading /> : !mine.length ? (
              <T variant="muted">لا فعاليات قادمة لهذا النشاط. أنشئ فعالية من لوحة الويب ثم اربطها بمخطط.</T>
            ) : (
              <List>
                {mine.map((e, i) => (
                  <Row
                    key={e.id}
                    first={i === 0}
                    title={e.title}
                    subtitle={`${eventWhen(e.startsAt)} · ${number(e.capacity - e.seatsLeft)}/${number(e.capacity)}`}
                    right={<Badge label={e.hasPlan ? 'خريطة الجلوس' : 'بلا مخطط'} tone={e.hasPlan ? 'gold' : 'neutral'} />}
                    onPress={() => router.push(`/events/seating/${e.id}`)}
                  />
                ))}
              </List>
            )}
          </Section>
          <Section title="مكتبة المخططات">
            {layouts.isLoading ? <Loading /> : !layouts.data?.length ? (
              <T variant="muted">لا مخططات بعد. ابدأ من قالب جاهز بالأسفل، أو ارسم مخططاً كاملاً من لوحة الويب.</T>
            ) : (
              <List>
                {layouts.data.map((l, i) => (
                  <Row
                    key={l.id}
                    first={i === 0}
                    title={l.name}
                    subtitle={`${LAYOUT_KIND_LABEL[l.kind]} · ${number(l.seats)} مقعد`}
                    onPress={() => router.push({ pathname: '/merchant/layout/[layoutId]', params: { layoutId: l.id, biz: id } })}
                  />
                ))}
              </List>
            )}
          </Section>
          <Section title="ابدأ من قالب">
            <Card style={{ gap: space(2) }}>
              <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
                {LAYOUT_TEMPLATES.map((t) => (
                  <Chip key={t} label={busy === t ? '…' : LAYOUT_TEMPLATE_LABEL[t]} onPress={() => !busy && void fromTemplate(t)} />
                ))}
              </View>
              <ErrorText message={error} />
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}
