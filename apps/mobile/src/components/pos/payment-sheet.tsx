import { fromLira, liraText, parseLira, parseNumber, type PosCatalog, posTender } from '@dari/contracts';
import { lira, localPhone, money, number } from '@dari/contracts/i18n';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Button, Chip, T } from '@/components/ui';
import type { Tender } from '@/lib/pos/use-pos';
import { colors, fonts, radius } from '@/theme';

type Customer = PosCatalog['customers'][number];

/** The notes a customer is likely to hand over, in stored units (10 to 500 new lira). */
const NOTES = [10, 25, 50, 100, 200, 500].map(fromLira);

function Amount({ label, value, onChange, suffix }: { label: string; value: string; onChange: (v: string) => void; suffix: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <T variant="label" style={{ width: 110 }}>{label}</T>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor={colors.muted}
        style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.sand, borderRadius: radius.tile, paddingHorizontal: 14, fontFamily: fonts.bold, fontSize: 20, color: colors.navy, backgroundColor: colors.white, textAlign: 'right' }}
      />
      <T variant="small" style={{ width: 34 }}>{suffix}</T>
    </View>
  );
}

/**
 * Tender for one invoice: lira and dollar cash (change always in lira), transfer/wallet,
 * and whatever is left on the customer's account. Same arithmetic as the server.
 */
export function PaymentSheet({
  visible,
  total,
  rate,
  customers,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  total: number;
  rate: number | null;
  customers: Customer[];
  onClose: () => void;
  onConfirm: (tender: Tender) => void;
}) {
  const [syp, setSyp] = useState('');
  const [usd, setUsd] = useState('');
  const [bank, setBank] = useState('');
  const [party, setParty] = useState<Customer | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSyp('');
    setUsd('');
    setBank('');
    setParty(null);
    setSearch('');
  }, [visible]);

  const payments = useMemo(
    () =>
      [
        { method: 'cash' as const, currency: 'SYP' as const, amount: parseLira(syp) ?? 0 },
        { method: 'cash' as const, currency: 'USD' as const, amount: parseNumber(usd) ?? 0 },
        { method: 'bank' as const, currency: 'SYP' as const, amount: parseLira(bank) ?? 0 },
      ].filter((p) => p.amount > 0),
    [syp, usd, bank],
  );
  const t = posTender(total, payments, rate);
  const onCredit = t.shortfall > 0 && party;
  const overLimit = !!(onCredit && party.creditLimit !== null && party.balance + t.shortfall > party.creditLimit);
  const ok = t.changeValid && (t.shortfall === 0 || !!party) && !(payments.some((p) => p.currency === 'USD') && !rate);
  const matches = search.trim() ? customers.filter((c) => c.name.includes(search.trim()) || c.phone?.includes(search.trim())).slice(0, 6) : [];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0B142499', justifyContent: 'flex-end' }}>
        <View style={{ backgroundColor: colors.ivory, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%' }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14 }}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <T variant="small">المطلوب</T>
              <T style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 46, color: colors.navy }}>{money(total)}</T>
              {rate ? <T variant="small">≈ ${number(Math.ceil((total / rate) * 100) / 100)} · الدولار {lira(rate)}</T> : <T variant="small">لا سعر صرف — الدفع بالليرة فقط</T>}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Chip label="المبلغ تماماً" onPress={() => { setSyp(liraText(total)); setUsd(''); setBank(''); }} />
              {NOTES.filter((n) => n >= total).slice(0, 2).map((n) => (
                <Chip key={n} label={lira(n)} onPress={() => { setSyp(liraText(n)); setUsd(''); }} />
              ))}
              {rate ? <Chip label="كله بالدولار" onPress={() => { setUsd(String(Math.ceil(total / rate))); setSyp(''); setBank(''); }} /> : null}
            </View>
            <Amount label="نقداً ليرة" value={syp} onChange={setSyp} suffix="ل.س" />
            {rate ? <Amount label="نقداً دولار" value={usd} onChange={setUsd} suffix="$" /> : null}
            <Amount label="تحويل/محفظة" value={bank} onChange={setBank} suffix="ل.س" />

            <View style={{ gap: 8 }}>
              <T variant="label">الزبون {t.shortfall > 0 ? '(للبيع على الحساب)' : '(اختياري)'}</T>
              {party ? (
                <Pressable onPress={() => setParty(null)} style={{ padding: 12, borderRadius: radius.tile, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.gold }}>
                  <T variant="label">{party.name}</T>
                  <T variant="small">عليه حالياً {money(party.balance)}{party.creditLimit !== null ? ` · الحد ${money(party.creditLimit)}` : ''} · اضغط للتغيير</T>
                </Pressable>
              ) : (
                <>
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="ابحث بالاسم أو الهاتف"
                    placeholderTextColor={colors.muted}
                    style={{ minHeight: 44, borderWidth: 1, borderColor: colors.sand, borderRadius: radius.tile, paddingHorizontal: 14, fontFamily: fonts.regular, backgroundColor: colors.white, textAlign: 'right' }}
                  />
                  {matches.map((c) => (
                    <Pressable key={c.id} onPress={() => setParty(c)} style={{ paddingVertical: 8 }}>
                      <T>{c.name} {c.phone ? <T variant="small">· {localPhone(c.phone)}</T> : null}</T>
                    </Pressable>
                  ))}
                </>
              )}
            </View>

            <View style={{ padding: 14, borderRadius: radius.tile, backgroundColor: colors.navy, gap: 4 }}>
              <Row label="المدفوع" value={money(t.paid)} />
              {t.change > 0 && <Row label="الباقي للزبون" value={money(t.change)} strong />}
              {t.shortfall > 0 && <Row label={party ? 'يُسجّل ديناً' : 'المتبقي'} value={money(t.shortfall)} strong />}
              {!t.changeValid && <T variant="small" style={{ color: colors.champagne }}>الباقي يُعطى من النقد فقط</T>}
              {overLimit && <T variant="small" style={{ color: colors.champagne }}>تنبيه: يتجاوز حد الدين — ستُعلَّم الفاتورة للمراجعة</T>}
            </View>
            <Button
              title={onCredit ? 'تأكيد (جزء على الحساب)' : 'تأكيد الدفع'}
              disabled={!ok}
              onPress={() => onConfirm({ payments, partyId: party?.id, partyName: party?.name ?? null })}
            />
            <Button title="رجوع" variant="ghost" onPress={onClose} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T style={{ color: colors.ivory }}>{label}</T>
      <T style={{ color: strong ? colors.champagne : colors.ivory, fontFamily: fonts.bold, fontSize: strong ? 20 : 16 }}>{value}</T>
    </View>
  );
}
