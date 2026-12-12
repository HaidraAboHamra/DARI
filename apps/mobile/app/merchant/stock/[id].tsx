import { type InventoryItem, type InventorySummary, type StockBatch, STOCK_UNIT_LABEL } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Chips, Kpi, KpiGrid, List, Row } from '@/components/admin/kit';
import { Badge, Button, Empty, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';

type View_ = 'low' | 'all' | 'expiring';
const VIEWS = [
  { id: 'low', label: 'قارب النفاد' },
  { id: 'expiring', label: 'قرب انتهاء الصلاحية' },
  { id: 'all', label: 'كل الأصناف' },
] as const;

/** المخزون على الهاتف: what is running out, what is about to expire, and a quick shelf count. */
export default function Stock() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const base = `/merchant/businesses/${id}/inventory`;
  const [view, setView] = useState<View_>('low');
  const [q, setQ] = useState('');
  const [counting, setCounting] = useState<string | null>(null);
  const summary = useApi<InventorySummary>(base);
  const items = useApi<InventoryItem[]>(view === 'expiring' ? null : `${base}/items`, { low: view === 'low' ? 'true' : undefined, q: q.trim() || undefined });
  const batches = useApi<StockBatch[]>(view === 'expiring' ? `${base}/batches` : null, { withinDays: 60 });
  const s = summary.data;

  const refresh = () => Promise.all([summary.refetch(), view === 'expiring' ? batches.refetch() : items.refetch()]);

  if (summary.error) return <Screen><Stack.Screen options={{ title: 'المخزون' }} /><Empty title="المخزون غير مفعّل" hint={errorMessage(summary.error)} /></Screen>;

  return (
    <Screen refreshing={summary.isRefetching} onRefresh={() => void refresh()}>
      <Stack.Screen options={{ title: 'المخزون' }} />
      {s && (
        <KpiGrid>
          <Kpi label="قيمة البضاعة" value={money(s.value)} tone="night" />
          <Kpi label="الأصناف" value={number(s.items)} />
          <Kpi label="قارب النفاد" value={number(s.low)} tone={s.low ? 'alert' : 'light'} onPress={() => setView('low')} />
          <Kpi label="صلاحية قريبة" value={number(s.expiringSoon)} tone={s.expiringSoon ? 'alert' : 'light'} onPress={() => setView('expiring')} />
        </KpiGrid>
      )}
      {!!s?.negative && <Badge label={`${number(s.negative)} صنف رصيده سالب — بيع أكثر من المسجّل، يحتاج جرداً`} tone="danger" />}
      <Chips options={VIEWS} value={view} onChange={setView} />
      {view !== 'expiring' && <Input placeholder="ابحث باسم الصنف…" value={q} onChangeText={setQ} />}

      {view === 'expiring' ? (
        <Section title="دفعات تنتهي خلال 60 يوماً">
          {batches.isLoading ? <Loading /> : !batches.data?.length ? <Empty title="لا دفعات قريبة الانتهاء" /> : (
            <List>
              {batches.data.map((b, i) => (
                <Row
                  key={b.id}
                  first={i === 0}
                  title={b.product.name}
                  subtitle={`دفعة ${b.lot} · ${b.expiresOn ?? ''} · ${b.warehouse.name}`}
                  right={<View style={{ alignItems: 'flex-end', gap: 4 }}><T variant="label">{number(b.qty)}</T><Badge label={b.daysLeft != null && b.daysLeft < 0 ? 'منتهية' : `${number(b.daysLeft ?? 0)} يوماً`} tone={b.daysLeft != null && b.daysLeft <= 14 ? 'danger' : 'gold'} /></View>}
                />
              ))}
            </List>
          )}
        </Section>
      ) : (
        <Section title={view === 'low' ? 'أصناف تحتاج طلبية' : 'الأصناف'}>
          {items.isLoading ? <Loading /> : !items.data?.length ? (
            <Empty title={view === 'low' ? 'لا شيء قارب النفاد' : 'لا أصناف مُتتبَّعة'} hint="حدّد حدّ الطلب لكل صنف من لوحة الويب لتصلك التنبيهات" />
          ) : (
            <List>
              {items.data.map((it, i) => (
                <View key={it.product.id}>
                  <Row
                    first={i === 0}
                    title={it.product.name}
                    subtitle={`${it.sku ? `${it.sku} · ` : ''}التكلفة ${money(Math.round(it.avgCost))}${it.reorderLevel != null ? ` · حدّ الطلب ${number(it.reorderLevel)}` : ''}`}
                    right={
                      <View style={{ alignItems: 'flex-end', gap: 4 }}>
                        <T variant="label">{number(it.qty)} {STOCK_UNIT_LABEL[it.unit]}</T>
                        {it.low && <Badge label="منخفض" tone="danger" />}
                      </View>
                    }
                    onPress={() => setCounting(counting === it.product.id ? null : it.product.id)}
                  />
                  {counting === it.product.id && <QuickCount base={base} item={it} onDone={() => { setCounting(null); void refresh(); }} />}
                </View>
              ))}
            </List>
          )}
        </Section>
      )}
    </Screen>
  );
}

/** Count one shelf: the difference is posted as a count adjustment (with its cost in the books). */
function QuickCount({ base, item, onDone }: { base: string; item: InventoryItem; onDone: () => void }) {
  const [counted, setCounted] = useState(String(item.qty));
  const [busy, setBusy] = useState(false);
  const value = Number(counted.replace(/[^\d.]/g, ''));

  const save = async () => {
    setBusy(true);
    try {
      await api.request(`${base}/counts`, { method: 'POST', body: { lines: [{ productId: item.product.id, counted: value }], note: 'جرد سريع من الهاتف' } });
      haptic.success();
      onDone();
    } catch (err) {
      Alert.alert('تعذّر الجرد', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.row, { padding: 12, gap: 8 }]}>
      <View style={{ flex: 1 }}><Input label="العدد الفعلي على الرف" value={counted} onChangeText={setCounted} keyboardType="decimal-pad" /></View>
      <Button small title="اعتماد" loading={busy} disabled={!Number.isFinite(value) || value === item.qty} onPress={() => void save()} />
    </View>
  );
}
