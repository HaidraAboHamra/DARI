import { AGING_BUCKET_LABEL, type AgingRow, parseLira, type Party } from '@dari/contracts';
import { localPhone, money, number } from '@dari/contracts/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Chips, List, Row } from '@/components/admin/kit';
import { Badge, Button, Card, Empty, Input, Loading, Screen, Section, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/query';
import { colors, fonts } from '@/theme';

type Side = 'customer' | 'supplier';
const SIDES = [
  { id: 'customer', label: 'لنا (الزبائن)' },
  { id: 'supplier', label: 'علينا (الموردون)' },
] as const;
const BUCKET_TONE = ['neutral', 'gold', 'danger', 'danger'] as const;

/** دفتر الديون: who owes the shop (and whom the shop owes), oldest debts first. */
export default function DebtsBook() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [side, setSide] = useState<Side>('customer');
  const [adding, setAdding] = useState(false);
  const aging = useApi<AgingRow[]>(`/merchant/businesses/${id}/erp/reports/aging`, { kind: side });
  const rows = aging.data ?? [];
  const total = rows.reduce((s, r) => s + Math.abs(r.total), 0);
  const buckets = [0, 1, 2, 3].map((i) => rows.reduce((s, r) => s + Math.abs(r.buckets[i]!), 0));

  return (
    <Screen refreshing={aging.isRefetching} onRefresh={() => void aging.refetch()}>
      <Stack.Screen options={{ title: 'دفتر الديون' }} />
      <Chips options={SIDES} value={side} onChange={setSide} />

      <Card style={{ backgroundColor: colors.navy, borderColor: colors.navy, gap: 10 }}>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>{side === 'customer' ? 'مجموع ما لك عند الزبائن' : 'مجموع ما عليك للموردين'}</T>
        <T style={{ fontFamily: fonts.bold, fontSize: 26, lineHeight: 38, color: colors.champagne }}>{money(total)}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {buckets.map((b, i) => (
            <View key={i} style={{ flexBasis: '45%', flexGrow: 1 }}>
              <T variant="small" style={{ color: '#F6F0E0B3' }}>{AGING_BUCKET_LABEL[i]}</T>
              <T style={{ color: i >= 2 && b ? colors.champagne : colors.ivory, fontFamily: fonts.medium }}>{money(b)}</T>
            </View>
          ))}
        </View>
      </Card>

      {adding ? (
        <NewParty businessId={id} kind={side} onDone={(p) => { setAdding(false); if (p) router.push({ pathname: '/merchant/party/[id]', params: { id, partyId: p.id } }); }} />
      ) : (
        <Button title={side === 'customer' ? '+ زبون جديد' : '+ مورد جديد'} variant="secondary" onPress={() => setAdding(true)} />
      )}

      <Section title={`${number(rows.length)} ${side === 'customer' ? 'زبون عليه دين' : 'مورد له مستحقات'}`}>
        {aging.isLoading ? <Loading /> : !rows.length ? (
          <Empty title="لا ديون مفتوحة" hint="سجّل الدين من الكاشير (بيع بالدين) أو من صفحة الزبون" />
        ) : (
          <List>
            {rows.map((r, index) => {
              const age = r.buckets.reduce((last, b, i) => (b ? i : last), 0);
              return (
                <Row
                  key={r.party.id}
                  first={index === 0}
                  title={r.party.name}
                  subtitle={r.oldestDays != null ? `أقدم دين منذ ${number(r.oldestDays)} يوماً${r.party.phone ? ` · ${localPhone(r.party.phone)}` : ''}` : r.party.phone ? localPhone(r.party.phone) : undefined}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <T variant="label">{money(Math.abs(r.total))}</T>
                      <Badge label={AGING_BUCKET_LABEL[age]!} tone={BUCKET_TONE[age]} />
                    </View>
                  }
                  onPress={() => router.push({ pathname: '/merchant/party/[id]', params: { id, partyId: r.party.id } })}
                />
              );
            })}
          </List>
        )}
      </Section>
    </Screen>
  );
}

function NewParty({ businessId, kind, onDone }: { businessId: string; kind: Side; onDone: (p?: Party) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const party = await api.request<Party>(`/merchant/businesses/${businessId}/erp/parties`, {
        method: 'POST',
        body: { kind, name, phone: phone.trim() || undefined, creditLimit: parseLira(limit) ?? undefined },
      });
      onDone(party);
    } catch (err) {
      Alert.alert('تعذّر الحفظ', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <T variant="label">{kind === 'customer' ? 'زبون جديد' : 'مورد جديد'}</T>
      <Input label="الاسم" value={name} onChangeText={setName} />
      <Input label="الهاتف (للتذكير عبر واتساب)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+9639…" />
      {kind === 'customer' && <Input label="سقف الدين بالليرة (اختياري)" value={limit} onChangeText={setLimit} keyboardType="decimal-pad" />}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="حفظ" loading={busy} disabled={!name.trim()} onPress={() => void save()} style={{ flex: 1 }} />
        <Button title="إلغاء" variant="ghost" onPress={() => onDone()} />
      </View>
    </Card>
  );
}
