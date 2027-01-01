import {
  EXPENSE_CATEGORIES,
  type FinanceOverview,
  LEDGER_CATEGORY_LABEL,
  type LedgerEntry,
  localDate,
  monthLabelAr,
  parseLira,
  TEAM_TIME_ZONE,
} from '@dari/contracts';
import { money } from '@dari/contracts/i18n';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Chips, Gate, Kpi, KpiGrid, List, type PaymentDraft, PaymentFields, Row, useCan } from '@/components/admin/kit';
import { Badge, Button, Card, Empty, Input, Loading, Screen, Section, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, space } from '@/theme';

type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** The books: till, month results and every movement. Expenses are entered here; income arrives from the platform. */
export default function Finance() {
  const can = useCan();
  const overview = useApi<FinanceOverview>('/admin/team/overview');
  const [month, setMonth] = useState<string | null>(null);
  const current = month ?? overview.data?.months[0]?.month ?? null;
  const ledger = useApi<LedgerEntry[]>(current ? '/admin/team/ledger' : null, { month: current ?? undefined });
  const refresh = () => Promise.all([overview.refetch(), ledger.refetch()]);
  const o = overview.data;
  const m = o?.months.find((x) => x.month === current);

  return (
    <Gate need="finance.view">
      <Screen refreshing={overview.isRefetching} onRefresh={() => void refresh()}>
        {!o ? (
          <Loading />
        ) : (
          <>
            <KpiGrid>
              <Kpi label="في الصندوق الآن" value={money(o.cashOnHand)} hint="كل الدخل − المصاريف − ما صُرف للفريق" />
              <Kpi label="مستحق للفريق" value={money(o.totalDue)} hint="من الأشهر المغلقة" />
            </KpiGrid>
            <Chips options={o.months.slice(0, 12).map((x) => ({ id: x.month, label: `${monthLabelAr(x.month)}${x.status === 'closed' ? ' 🔒' : ''}` }))} value={current ?? ''} onChange={setMonth} />
            {m && (
              <KpiGrid>
                <Kpi label="الدخل" value={money(m.income)} />
                <Kpi label="المصاريف" value={money(m.expenses)} />
                <Kpi label="صافي الربح" value={money(m.profit)} tone={m.profit < 0 ? 'alert' : 'light'} hint={m.status === 'closed' ? 'نهائي' : 'تقديري حتى الإغلاق'} />
              </KpiGrid>
            )}
            {can('finance.manage') && m?.status === 'open' && <ExpenseForm onSaved={() => void refresh()} />}
            <Section title="الحركات">
              {ledger.isLoading ? (
                <Loading />
              ) : !ledger.data?.length ? (
                <Empty title="لا حركات في هذا الشهر" />
              ) : (
                <List>
                  {ledger.data.map((e, i) => (
                    <Row
                      key={e.id}
                      first={i === 0}
                      title={`${e.kind === 'income' ? '+' : '−'} ${money(e.amount)}`}
                      subtitle={`${LEDGER_CATEGORY_LABEL[e.category]}${e.counterparty ? ` · ${e.counterparty}` : ''}${e.note ? ` · ${e.note}` : ''} · ${e.occurredOn}`}
                      right={<Badge label={e.source === 'manual' ? 'يدوي' : 'من المنصة'} tone={e.kind === 'income' ? 'success' : 'neutral'} />}
                    />
                  ))}
                </List>
              )}
            </Section>
            <T variant="small" style={{ color: colors.muted }}>توزيع الأرباح وإغلاق الشهر والصرف للأعضاء من لوحة الويب: /admin/team</T>
          </>
        )}
      </Screen>
    </Gate>
  );
}

function ExpenseForm({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('servers');
  const [draft, setDraft] = useState<PaymentDraft>({ amount: '', method: 'cash', reference: '' });
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return <Button variant="secondary" title="تسجيل مصروف" onPress={() => setOpen(true)} />;
  const save = async () => {
    setBusy(true);
    try {
      await api.post('/admin/team/ledger', {
        kind: 'expense',
        category,
        amount: parseLira(draft.amount) ?? 0,
        method: draft.method,
        occurredOn: localDate(new Date(), TEAM_TIME_ZONE),
        ...(draft.reference.trim() && { counterparty: draft.reference.trim() }),
        ...(note.trim() && { note: note.trim() }),
      });
      haptic.success();
      setOpen(false);
      setDraft({ amount: '', method: 'cash', reference: '' });
      setNote('');
      onSaved();
    } catch (err) {
      Alert.alert('تعذّر', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space(3) }}>
      <T variant="title">مصروف جديد</T>
      <Chips options={EXPENSE_CATEGORIES.map((c) => ({ id: c, label: LEDGER_CATEGORY_LABEL[c] }))} value={category} onChange={setCategory} />
      <PaymentFields draft={draft} onChange={setDraft} referenceLabel="الجهة المدفوع لها (اختياري)" />
      <Input label="ملاحظة (اختياري)" value={note} onChangeText={setNote} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="حفظ" loading={busy} disabled={!Number(draft.amount)} onPress={() => void save()} style={{ flex: 1 }} />
        <Button title="إلغاء" variant="ghost" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}
