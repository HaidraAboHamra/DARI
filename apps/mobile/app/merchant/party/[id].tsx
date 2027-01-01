import {
  type DebtReminder,
  type ErpCurrency,
  formatMoney,
  JOURNAL_SOURCE_LABEL,
  parseLira,
  parseNumber,
  type Party,
  PARTY_KIND_LABEL,
  type PartyStatement,
  VOUCHER_KIND_LABEL,
  type VoucherKind,
} from '@dari/contracts';
import { localPhone, money, timeAgo } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, View } from 'react-native';
import { List, Row } from '@/components/admin/kit';
import { Badge, Button, Card, Chip, Empty, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

/** One customer's or supplier's account: balance, statement, take/give money, add a debt, remind. */
export default function PartyAccount() {
  const { id, partyId } = useLocalSearchParams<{ id: string; partyId: string }>();
  const base = `/merchant/businesses/${id}/erp`;
  const party = useApi<Party>(`${base}/parties/${partyId}`);
  const statement = useApi<PartyStatement>(`${base}/parties/${partyId}/statement`);
  const [form, setForm] = useState<VoucherKind | null>(null);
  const [reminding, setReminding] = useState(false);
  const [reminder, setReminder] = useState<DebtReminder | null>(null);
  const p = party.data;

  const refresh = () => Promise.all([party.refetch(), statement.refetch()]);

  if (!p) return <Screen><Stack.Screen options={{ title: 'الحساب' }} />{party.error ? <Empty title="تعذّر فتح الحساب" hint={errorMessage(party.error)} /> : <Loading />}</Screen>;

  const isCustomer = p.kind !== 'supplier';
  const owes = p.balance > 0;
  const actions: VoucherKind[] = isCustomer ? ['receipt', 'customer_charge'] : ['payment', 'supplier_charge'];
  if (p.kind === 'both') actions.push('payment', 'supplier_charge');

  const remind = async () => {
    setReminding(true);
    try {
      const r = await api.request<DebtReminder>(`${base}/parties/${partyId}/remind`, { method: 'POST' });
      haptic.success();
      setReminder(r);
      void party.refetch();
    } catch (err) {
      Alert.alert('تعذّر', errorMessage(err));
    } finally {
      setReminding(false);
    }
  };

  return (
    <Screen refreshing={party.isRefetching || statement.isRefetching} onRefresh={() => void refresh()}>
      <Stack.Screen options={{ title: p.name }} />
      <Card style={{ backgroundColor: colors.navy, borderColor: colors.navy, gap: 8 }}>
        <View style={styles.row}>
          <T variant="small" style={{ color: '#F6F0E0B3', flex: 1 }}>{PARTY_KIND_LABEL[p.kind]}{p.phone ? ` · ${localPhone(p.phone)}` : ''}</T>
          {p.creditLimit != null && <Badge label={`السقف ${money(p.creditLimit)}`} tone={p.balance > p.creditLimit ? 'danger' : 'navy'} />}
        </View>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>{p.balance === 0 ? 'الحساب مُسدّد' : owes ? 'عليه لنا' : 'له علينا'}</T>
        <T style={{ fontFamily: fonts.bold, fontSize: 28, lineHeight: 40, color: colors.champagne }}>{money(Math.abs(p.balance))}</T>
        {p.balances.length > 1 && <T variant="small" style={{ color: colors.ivory }}>{p.balances.map((b) => formatMoney(Math.abs(b.amount), b.currency)).join(' + ')}</T>}
        {p.lastRemindedAt && <T variant="small" style={{ color: '#F6F0E0B3' }}>آخر تذكير {timeAgo(p.lastRemindedAt)}</T>}
        <View style={[styles.row, { flexWrap: 'wrap' }]}>
          {owes && <Button small title="ذكّره بالدين" variant="onNight" loading={reminding} onPress={() => void remind()} />}
          {p.phone && <Button small title="اتصال" variant="night" onPress={() => void Linking.openURL(`tel:${p.phone}`)} style={{ borderWidth: 1, borderColor: '#EBD59666' }} />}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[...new Set(actions)].map((k) => <Chip key={k} label={VOUCHER_KIND_LABEL[k]} active={form === k} onPress={() => setForm(form === k ? null : k)} />)}
      </View>
      {reminder && (
        <Card style={{ gap: 8, borderColor: colors.gold, borderWidth: 2 }}>
          <T variant="label">{reminder.sentInApp ? 'وصل التذكير إلى تطبيق داري عنده' : 'التذكير جاهز للإرسال'}</T>
          <T variant="muted">{reminder.message}</T>
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {reminder.whatsappUrl && <Button small title="أرسل عبر واتساب" onPress={() => void Linking.openURL(reminder.whatsappUrl!)} />}
            {reminder.smsUrl && <Button small title="رسالة SMS" variant="secondary" onPress={() => void Linking.openURL(reminder.smsUrl!)} />}
            <Button small title="إغلاق" variant="ghost" onPress={() => setReminder(null)} />
          </View>
          {!reminder.phone && <T variant="small">أضف رقم هاتفه لترسل التذكير عبر واتساب.</T>}
        </Card>
      )}
      {form && <VoucherForm base={base} partyId={partyId} kind={form} onDone={() => { setForm(null); void refresh(); }} />}

      <Section title="كشف الحساب">
        {statement.isLoading ? <Loading /> : !statement.data?.lines.length ? <Empty title="لا حركات بعد" /> : (
          <List>
            {[...statement.data.lines].reverse().map((l, index) => (
              <Row
                key={`${l.entryNumber}-${index}`}
                first={index === 0}
                title={l.memo || JOURNAL_SOURCE_LABEL[l.source]}
                subtitle={`${l.date} · قيد ${l.entryNumber} · الرصيد ${money(l.balance)}`}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <T variant="label" style={{ color: l.amount > 0 ? colors.goldDeep : colors.success }}>{l.amount > 0 ? '+' : '−'}{money(Math.abs(l.amount))}</T>
                    {l.currency !== 'SYP' && <T variant="small">{formatMoney(Math.abs(l.amountCurrency), l.currency)}</T>}
                  </View>
                }
              />
            ))}
          </List>
        )}
      </Section>
    </Screen>
  );
}

function VoucherForm({ base, partyId, kind, onDone }: { base: string; partyId: string; kind: VoucherKind; onDone: () => void }) {
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<ErpCurrency>('SYP');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const value = (currency === 'USD' ? parseNumber(amount) : parseLira(amount)) ?? 0;

  const save = async () => {
    setBusy(true);
    try {
      await api.request(`${base}/vouchers`, { method: 'POST', body: { kind, partyId, amount: value, currency, memo: memo.trim() || undefined } });
      haptic.success();
      onDone();
    } catch (err) {
      Alert.alert('تعذّر التسجيل', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <T variant="label">{VOUCHER_KIND_LABEL[kind]}</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="ليرة" active={currency === 'SYP'} onPress={() => setCurrency('SYP')} />
        <Chip label="دولار" active={currency === 'USD'} onPress={() => setCurrency('USD')} />
      </View>
      <Input label={currency === 'USD' ? 'المبلغ بالدولار' : 'المبلغ بالليرة'} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
      <Input label="ملاحظة (اختياري)" value={memo} onChangeText={setMemo} />
      <Button title="تسجيل" loading={busy} disabled={!(value > 0)} onPress={() => void save()} />
    </Card>
  );
}
