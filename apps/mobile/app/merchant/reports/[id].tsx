import { type ErpOverview, formatMoney, type ProfitAndLoss } from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Chips, Kpi, KpiGrid, List, Row } from '@/components/admin/kit';
import { Button, Card, Empty, Input, Loading, Screen, Section, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

type Range = 'month' | 'last' | 'year';
const RANGES = [
  { id: 'month', label: 'هذا الشهر' },
  { id: 'last', label: 'الشهر الماضي' },
  { id: 'year', label: 'هذه السنة' },
] as const;

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function period(r: Range): { from: string; to: string } {
  const now = new Date();
  if (r === 'year') return { from: `${now.getFullYear()}-01-01`, to: iso(now) };
  if (r === 'last') return { from: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: iso(new Date(now.getFullYear(), now.getMonth(), 0)) };
  return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) };
}

/** التقارير: profit and loss for a period, money in the tills, and the day's dollar rate. */
export default function Reports() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const base = `/merchant/businesses/${id}/erp`;
  const [range, setRange] = useState<Range>('month');
  const overview = useApi<ErpOverview>(base);
  const pl = useApi<ProfitAndLoss>(`${base}/reports/profit-and-loss`, period(range));
  const o = overview.data;

  if (overview.error) return <Screen><Stack.Screen options={{ title: 'التقارير' }} /><Empty title="الحسابات غير مفعّلة" hint={errorMessage(overview.error)} /></Screen>;

  return (
    <Screen refreshing={overview.isRefetching || pl.isRefetching} onRefresh={() => void Promise.all([overview.refetch(), pl.refetch()])}>
      <Stack.Screen options={{ title: 'التقارير' }} />
      {o && (
        <KpiGrid>
          {o.cash.map((c) => <Kpi key={c.currency} label={c.currency === 'USD' ? 'الصندوق بالدولار' : 'الصندوق بالليرة'} value={formatMoney(c.amount, c.currency)} tone="night" />)}
          <Kpi label="لنا عند الزبائن" value={money(o.receivable)} />
          <Kpi label="علينا للموردين" value={money(o.payable)} />
        </KpiGrid>
      )}

      <RateCard base={base} current={o?.rates.find((r) => r.currency === 'USD')} onSaved={() => void Promise.all([overview.refetch(), pl.refetch()])} />

      <Section title="الأرباح والخسائر">
        <Chips options={RANGES} value={range} onChange={setRange} />
        {pl.isLoading ? <Loading /> : !pl.data ? null : (
          <>
            <Card style={{ gap: 4, backgroundColor: pl.data.net >= 0 ? colors.navy : colors.white, borderColor: pl.data.net >= 0 ? colors.navy : colors.danger }}>
              <T variant="small" style={{ color: pl.data.net >= 0 ? '#F6F0E0B3' : colors.muted }}>{pl.data.net >= 0 ? 'صافي الربح' : 'صافي الخسارة'}</T>
              <T style={{ fontFamily: fonts.bold, fontSize: 26, lineHeight: 38, color: pl.data.net >= 0 ? colors.champagne : colors.danger }}>{money(Math.abs(pl.data.net))}</T>
              <T variant="small" style={{ color: pl.data.net >= 0 ? colors.ivory : colors.muted }}>الإيرادات {money(pl.data.totalIncome)} · المصاريف {money(pl.data.totalExpenses)}</T>
            </Card>
            <List>
              {[...pl.data.income.map((l) => ({ ...l, sign: 1 })), ...pl.data.expenses.map((l) => ({ ...l, sign: -1 }))]
                .filter((l) => l.amount !== 0)
                .map((l, i) => (
                  <Row key={l.account.id} first={i === 0} title={l.account.name} subtitle={l.account.code} right={<T variant="label" style={{ color: l.sign > 0 ? colors.success : colors.ink }}>{l.sign > 0 ? '+' : '−'}{money(l.amount)}</T>} />
                ))}
            </List>
          </>
        )}
      </Section>
    </Screen>
  );
}

function RateCard({ base, current, onSaved }: { base: string; current?: { rate: number; date: string }; onSaved: () => void }) {
  const [rate, setRate] = useState('');
  const [busy, setBusy] = useState(false);
  const value = Number(rate.replace(/[^\d.]/g, ''));

  const save = async () => {
    setBusy(true);
    try {
      await api.request(`${base}/rates`, { method: 'POST', body: { currency: 'USD', rate: value } });
      haptic.success();
      setRate('');
      onSaved();
    } catch (err) {
      Alert.alert('تعذّر الحفظ', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 8 }}>
      <T variant="label">سعر صرف الدولار اليوم</T>
      <T variant="small">{current ? `المعتمد: ${number(current.rate)} ل.س (منذ ${current.date})` : 'لم يُحدَّد سعر بعد — الكاشير يحتاجه لقبض الدولار'}</T>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Input placeholder="مثال: 13000" value={rate} onChangeText={setRate} keyboardType="decimal-pad" /></View>
        <Button small title="اعتماد" loading={busy} disabled={!(value > 0)} onPress={() => void save()} />
      </View>
    </Card>
  );
}
