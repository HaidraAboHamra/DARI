import { daysUntil, parseLira, parseNumber, POS_SALE_FLAG_LABEL, type PosCatalog, type PosRegister, readScaleBarcode, roundQty, scaleQty } from '@dari/contracts';
import { lira, money, number } from '@dari/contracts/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, FlatList, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PaymentSheet } from '@/components/pos/payment-sheet';
import { BarcodeScanner } from '@/components/pos/scanner';
import { Badge, Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { printReceipt } from '@/lib/pos/receipt';
import type { LocalSale } from '@/lib/pos/types';
import { type CartLine, usePos } from '@/lib/pos/use-pos';
import { useApi } from '@/lib/query';
import { colors, fonts, radius } from '@/theme';

type Product = PosCatalog['products'][number];
const amount = (v: string) => parseNumber(v) ?? 0;
/** What was typed in new lira, in stored units. */
const units = (v: string) => parseLira(v) ?? 0;

/** The cashier: sells offline, queues every invoice, and syncs whenever the network allows. */
export default function PosScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pos = usePos(id);
  const s = pos.state;
  if (!s) return <Loading />;
  if (!s.registerId || !s.catalog) return <PickRegister businessId={id} onPick={(r) => pos.refreshCatalog(r.id)} />;
  if (!s.shift) return <OpenShift pos={pos} />;
  return <Till pos={pos} />;
}

type Pos = ReturnType<typeof usePos>;

function PickRegister({ businessId, onPick }: { businessId: string; onPick: (r: PosRegister) => Promise<unknown> }) {
  const registers = useApi<PosRegister[]>(`/merchant/businesses/${businessId}/pos/registers`);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pick = async (r: PosRegister) => {
    setBusy(true);
    setError(null);
    try {
      await onPick(r);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const create = async () => {
    setBusy(true);
    try {
      const r = await api.post<PosRegister>(`/merchant/businesses/${businessId}/pos/registers`, { name: name.trim() });
      await pick(r);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };
  return (
    <Screen>
      <Stack.Screen options={{ title: 'نقطة البيع' }} />
      <T variant="title">اختر جهاز الكاشير</T>
      <T variant="muted">يُحمَّل كل ما يلزم للبيع دون إنترنت: الأصناف والأسعار والباركود والزبائن وسعر الصرف.</T>
      <ErrorText message={error ?? (registers.error ? errorMessage(registers.error) : null)} />
      {registers.isLoading ? <Loading /> : registers.data?.filter((r) => r.isActive).map((r) => (
        <Card key={r.id} onPress={() => void pick(r)} style={{ gap: 4 }}>
          <T variant="label">{r.name}</T>
          <T variant="small">{r.warehouse.name}{r.openShift ? ` · وردية مفتوحة مع ${r.openShift.cashier}` : ''}</T>
        </Card>
      ))}
      <Card style={{ gap: 10 }}>
        <Input label="جهاز جديد (للمدير)" value={name} onChangeText={setName} placeholder="مثلاً: الكاشير 1" />
        <Button title="إضافة الجهاز" disabled={name.trim().length < 2 || busy} loading={busy} onPress={() => void create()} />
      </Card>
    </Screen>
  );
}

function OpenShift({ pos }: { pos: Pos }) {
  const [syp, setSyp] = useState('');
  const [usd, setUsd] = useState('');
  const catalog = pos.state!.catalog!;
  const serverShift = catalog.register.openShift;
  return (
    <Screen>
      <Stack.Screen options={{ title: catalog.register.name }} />
      <T variant="title">فتح وردية</T>
      <T variant="muted">اعدد النقود الموجودة في الدرج الآن. عند الإغلاق نقارنها بالمبيعات.</T>
      {serverShift && (
        <Card style={{ gap: 8, borderColor: colors.gold }}>
          <T>على هذا الجهاز وردية مفتوحة مع {serverShift.cashier}.</T>
          <Button title="متابعة الوردية المفتوحة" variant="secondary" onPress={() => void pos.resumeShift(serverShift)} />
        </Card>
      )}
      <Input label="نقد بالليرة" keyboardType="decimal-pad" value={syp} onChangeText={setSyp} placeholder="0" />
      <Input label="نقد بالدولار" keyboardType="decimal-pad" value={usd} onChangeText={setUsd} placeholder="0" />
      <Button title="ابدأ البيع" onPress={() => void pos.openShift({ SYP: units(syp), USD: amount(usd) })} />
      <Button title="تغيير الجهاز" variant="ghost" onPress={() => void pos.forgetRegister()} />
      <SyncBar pos={pos} />
    </Screen>
  );
}

function SyncBar({ pos }: { pos: Pos }) {
  const s = pos.state!;
  const pending = s.queue.length;
  return (
    <Pressable onPress={() => void pos.sync()} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.navySoft }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: pos.online ? '#4CAF7D' : colors.danger }} />
      <T variant="small" style={{ color: colors.ivory, flex: 1 }}>
        {pos.online ? 'متصل' : 'دون اتصال — البيع مستمر'}
        {pending ? ` · ${number(pending)} بانتظار المزامنة` : ' · كل شيء محفوظ'}
        {pos.syncing ? ' · جارٍ الإرسال…' : ''}
      </T>
      {s.catalog?.rate.USD ? <T variant="small" style={{ color: colors.champagne }}>$ {lira(s.catalog.rate.USD)}</T> : null}
    </Pressable>
  );
}

function Till({ pos }: { pos: Pos }) {
  const s = pos.state!;
  const catalog = s.catalog!;
  const [cart, setCart] = useState<CartLine[]>([]);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [invoiceDiscount, setInvoiceDiscount] = useState('');
  const [done, setDone] = useState<LocalSale | null>(null);
  const [panel, setPanel] = useState<'recent' | 'close' | 'failed' | null>(null);

  const sections = useMemo(() => [...new Set(catalog.products.map((p) => p.section).filter((x): x is string => !!x))], [catalog]);
  const byBarcode = useMemo(() => {
    const m = new Map<string, Product>();
    for (const p of catalog.products) for (const b of p.barcodes) m.set(b, p);
    return m;
  }, [catalog]);
  const byPlu = useMemo(() => new Map(catalog.products.filter((p) => p.plu).map((p) => [Number(p.plu), p])), [catalog]);
  const q = query.trim().toLowerCase();
  // Name, code, barcode — and for pharmacies the active ingredient («باراسيتامول» finds every brand).
  const visible = catalog.products.filter(
    (p) => (!section || p.section === section) && (!q || p.name.toLowerCase().includes(q) || p.genericName?.toLowerCase().includes(q) || p.sku === query || p.plu === query || p.barcodes.includes(query)),
  );
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(new Date());

  const put = (p: Product, qty: number) => {
    haptic.tap();
    setCart((c) => {
      const found = c.find((l) => l.productId === p.id);
      if (found) return c.map((l) => (l === found ? { ...l, qty: roundQty(l.qty + qty) } : l));
      return [...c, { productId: p.id, name: p.name, qty, unitPrice: p.price, discount: 0 }];
    });
  };
  /** Adds a line, asking first for a prescription (Rx-only) or before selling an expired lot. */
  const add = (p: Product, qty = 1) => {
    if (cart.some((l) => l.productId === p.id)) return put(p, qty);
    const left = p.expiry ? daysUntil(p.expiry, today) : null;
    if (left !== null && left < 0) {
      haptic.warn();
      return confirmAction('دفعة منتهية الصلاحية', `«${p.name}» انتهت صلاحيته في ${p.expiry}. البيع منه يُعلَّم للمراجعة.`, 'بيع رغم ذلك', () => put(p, qty));
    }
    if (p.rxOnly) return confirmAction('دواء بوصفة طبية', `«${p.name}» يُصرف بوصفة. هل اطّلعت على الوصفة؟`, 'نعم، اطّلعت', () => put(p, qty));
    put(p, qty);
  };
  /** A shelf barcode, or a sticker from the shop's scale (item code + weight or price). */
  const resolve = (code: string): boolean => {
    const c = code.trim();
    const p = byBarcode.get(c);
    if (p) {
      add(p);
      return true;
    }
    const read = catalog.scale ? readScaleBarcode(c, catalog.scale) : null;
    const item = read ? byPlu.get(read.plu) : undefined;
    if (read && item) {
      const qty = scaleQty(read, item.price, item.unit);
      if (qty > 0) {
        add(item, qty);
        return true;
      }
    }
    return false;
  };
  const scanned = (code: string) => {
    setScan(false);
    if (!resolve(code)) {
      haptic.warn();
      Alert.alert('باركود غير معروف', code);
    }
  };
  const setQty = (productId: string, qty: number) => setCart((c) => (qty <= 0 ? c.filter((l) => l.productId !== productId) : c.map((l) => (l.productId === productId ? { ...l, qty: roundQty(qty) } : l))));
  const subtotal = cart.reduce((a, l) => a + Math.round(l.qty * l.unitPrice) - l.discount, 0);
  const total = Math.max(0, subtotal - units(invoiceDiscount));
  const count = cart.reduce((a, l) => a + l.qty, 0);

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.ivory }}>
      <Stack.Screen
        options={{
          title: catalog.register.name,
          headerRight: () => (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Chip label="الفواتير" onPress={() => setPanel('recent')} />
              <Chip label="إغلاق" onPress={() => setPanel('close')} />
            </View>
          ),
        }}
      />
      <SyncBar pos={pos} />
      {!!s.failed.length && (
        <Pressable onPress={() => setPanel('failed')} style={{ padding: 10, backgroundColor: colors.danger }}>
          <T variant="small" style={{ color: colors.white }}>{number(s.failed.length)} فاتورة رفضها الخادم — اضغط للتفاصيل</T>
        </Pressable>
      )}
      <View style={{ padding: 12, gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            // Hardware barcode readers type the code and press Enter.
            onSubmitEditing={() => {
              if (resolve(query)) return setQuery('');
              if (visible.length === 1) {
                add(visible[0]!);
                setQuery('');
              }
            }}
            returnKeyType="done"
            placeholder={catalog.products.some((p) => p.genericName) ? 'ابحث بالاسم أو المادة الفعالة أو امسح' : 'ابحث أو امسح الباركود'}
            placeholderTextColor={colors.muted}
            style={{ flex: 1, minWidth: 0, minHeight: 46, borderWidth: 1, borderColor: colors.sand, borderRadius: radius.pill, paddingHorizontal: 16, fontFamily: fonts.regular, fontSize: 16, backgroundColor: colors.white, textAlign: 'right' }}
          />
          <Pressable onPress={() => setScan(true)} accessibilityRole="button" accessibilityLabel="مسح الباركود بالكاميرا" style={{ width: 64, height: 46, flexShrink: 0, borderRadius: radius.pill, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
            <T variant="small" style={{ color: colors.champagne, fontFamily: fonts.bold }}>مسح</T>
          </Pressable>
        </View>
        {sections.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip label="الكل" active={!section} onPress={() => setSection(null)} />
            {sections.map((x) => <Chip key={x} label={x} active={section === x} onPress={() => setSection(x)} />)}
          </ScrollView>
        )}
      </View>
      <FlatList
        data={visible}
        keyExtractor={(p) => p.id}
        numColumns={3}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 120 }}
        ListEmptyComponent={<Empty title="لا أصناف" hint="أضف أصنافاً من لوحة التاجر ثم حدّث القائمة" />}
        renderItem={({ item: p }) => {
          const inCart = cart.find((l) => l.productId === p.id)?.qty;
          return (
            <Pressable onPress={() => add(p)} style={({ pressed }) => ({ flex: 1 / 3, padding: 4, opacity: pressed ? 0.7 : 1 })} accessibilityRole="button" accessibilityLabel={`${p.name} ${money(p.price)}`}>
              <View style={{ minHeight: 92, borderRadius: radius.tile, backgroundColor: inCart ? colors.champagne : colors.white, borderWidth: 1, borderColor: inCart ? colors.gold : colors.sand, padding: 8, justifyContent: 'space-between' }}>
                <T numberOfLines={2} style={{ fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.navy }}>{p.name}</T>
                {p.genericName ? <T variant="small" numberOfLines={1}>{p.genericName}</T> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <T variant="small" style={{ color: colors.goldDeep }}>{lira(p.price)}</T>
                  {p.rxOnly && <Badge label="وصفة" tone="danger" />}
                  {p.expiry && daysUntil(p.expiry, today) <= 30 && <Badge label={daysUntil(p.expiry, today) < 0 ? 'منتهي' : 'صلاحية قريبة'} tone={daysUntil(p.expiry, today) < 0 ? 'danger' : 'gold'} />}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  {p.qty !== null && <T variant="small" style={{ color: p.qty <= 0 ? colors.danger : colors.muted }}>متوفر {number(p.qty)}</T>}
                  {inCart ? <T variant="small" style={{ color: colors.navy, fontFamily: fonts.bold }}>× {number(inCart)}</T> : null}
                </View>
              </View>
            </Pressable>
          );
        }}
      />
      {!!cart.length && (
        <Pressable onPress={() => setCartOpen(true)} style={{ position: 'absolute', left: 12, right: 12, bottom: 16, borderRadius: radius.card, backgroundColor: colors.navy, padding: 16, flexDirection: 'row', alignItems: 'center' }}>
          <T style={{ color: colors.ivory, flex: 1 }}>{number(count)} قطعة · اضغط للمراجعة</T>
          <T style={{ color: colors.champagne, fontFamily: fonts.display, fontSize: 22 }}>{money(total)}</T>
        </Pressable>
      )}

      <Modal visible={cartOpen} animationType="slide" onRequestClose={() => setCartOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.ivory }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
            <T variant="title">الفاتورة</T>
            {cart.map((l) => (
              <Card key={l.productId} style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <T variant="label" style={{ flex: 1 }}>{l.name}</T>
                  <T variant="label">{money(Math.round(l.qty * l.unitPrice) - l.discount)}</T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Button small variant="secondary" title="−" onPress={() => setQty(l.productId, l.qty - 1)} />
                  <TextInput
                    defaultValue={String(l.qty)}
                    keyboardType="decimal-pad"
                    onEndEditing={(e) => setQty(l.productId, amount(e.nativeEvent.text))}
                    style={{ width: 70, minHeight: 40, textAlign: 'center', borderWidth: 1, borderColor: colors.sand, borderRadius: 12, fontFamily: fonts.bold, backgroundColor: colors.white }}
                  />
                  <Button small variant="secondary" title="+" onPress={() => setQty(l.productId, l.qty + 1)} />
                  <T variant="small" style={{ flex: 1 }}>× {lira(l.unitPrice)}</T>
                  <Button small variant="ghost" title="حذف" onPress={() => setQty(l.productId, 0)} />
                </View>
              </Card>
            ))}
            <Input label="خصم على الفاتورة (ل.س)" keyboardType="decimal-pad" value={invoiceDiscount} onChangeText={setInvoiceDiscount} placeholder="0" />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <T variant="title">الإجمالي</T>
              <T variant="title">{money(total)}</T>
            </View>
            <Button title="الدفع" disabled={!cart.length || units(invoiceDiscount) > subtotal} onPress={() => setPaying(true)} />
            <Button title="متابعة الإضافة" variant="secondary" onPress={() => setCartOpen(false)} />
            <Button title="إلغاء الفاتورة" variant="ghost" onPress={() => confirmAction('إلغاء الفاتورة', 'ستُفرَّغ السلة', 'إلغاء', () => { setCart([]); setCartOpen(false); })} />
          </ScrollView>
          <PaymentSheet
            visible={paying}
            total={total}
            rate={catalog.rate.USD}
            customers={catalog.customers}
            onClose={() => setPaying(false)}
            onConfirm={(tender) => {
              void pos.ring(cart, { ...tender, invoiceDiscount: units(invoiceDiscount) }).then((sale) => {
                haptic.success();
                setPaying(false);
                setCartOpen(false);
                setCart([]);
                setInvoiceDiscount('');
                setDone(sale);
              }, (err: Error) => Alert.alert('تعذّر', err.message));
            }}
          />
        </SafeAreaView>
      </Modal>

      <Modal visible={!!done} transparent animationType="fade" onRequestClose={() => setDone(null)}>
        <View style={{ flex: 1, backgroundColor: '#0B142499', justifyContent: 'center', padding: 24 }}>
          {done && (
            <Card style={{ gap: 10, alignItems: 'center' }}>
              <T variant="title">{done.body.kind === 'return' ? 'تم المرتجع' : 'تم البيع'} ✓</T>
              <T variant="muted">{done.receiptNo} · {money(done.total)}</T>
              {done.change > 0 && <T style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 36, color: colors.goldDeep }}>الباقي {money(done.change)}</T>}
              <Button title="طباعة الإيصال" variant="secondary" onPress={() => void printReceipt(done, catalog).catch((e: Error) => Alert.alert('الطباعة', e.message))} />
              <Button title="فاتورة جديدة" onPress={() => setDone(null)} />
            </Card>
          )}
        </View>
      </Modal>

      <BarcodeScanner visible={scan} onScan={scanned} onClose={() => setScan(false)} />
      <RecentPanel visible={panel === 'recent'} pos={pos} onClose={() => setPanel(null)} onDone={(sale) => { setPanel(null); setDone(sale); }} />
      <ClosePanel visible={panel === 'close'} pos={pos} onClose={() => setPanel(null)} />
      <FailedPanel visible={panel === 'failed'} pos={pos} onClose={() => setPanel(null)} />
    </SafeAreaView>
  );
}

/** Recent invoices on this device: reprint, or return items (manager). */
function RecentPanel({ visible, pos, onClose, onDone }: { visible: boolean; pos: Pos; onClose: () => void; onDone: (s: LocalSale) => void }) {
  const s = pos.state!;
  const catalog = s.catalog!;
  const [returning, setReturning] = useState<LocalSale | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const sales = s.recent.filter((r) => r.body.shiftId === s.shift?.id || !s.shift);

  const refund = () => {
    const original = returning!;
    const originalSubtotal = original.subtotal || 1;
    const lines: CartLine[] = original.lines
      .filter((l) => (qty[l.productId] ?? 0) > 0)
      .map((l) => {
        const q = qty[l.productId]!;
        const gross = Math.round(q * l.unitPrice);
        // Share of the line and invoice discounts, so the refund never exceeds what was paid.
        const share = Math.round((l.discount * q) / l.qty + (original.body.discount * gross) / originalSubtotal);
        return { productId: l.productId, name: l.name, qty: q, unitPrice: l.unitPrice, discount: Math.min(share, gross) };
      });
    const total = lines.reduce((a, l) => a + Math.round(l.qty * l.unitPrice) - l.discount, 0);
    const credit = !!original.body.partyId && original.body.payments.every((p) => p.method === 'credit');
    void pos
      .ring(lines, { payments: [{ method: credit ? 'credit' : 'cash', currency: 'SYP', amount: total }], partyId: original.body.partyId, partyName: original.partyName }, 'return', original)
      .then((sale) => {
        setReturning(null);
        setQty({});
        onDone(sale);
      }, (err: Error) => Alert.alert('تعذّر', err.message));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.ivory }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          <T variant="title">{returning ? `مرتجع من ${returning.receiptNo}` : 'فواتير هذه الوردية'}</T>
          {returning ? (
            <>
              {returning.lines.map((l) => {
                const left = roundQty(l.qty - (returning.returned[l.productId] ?? 0));
                const q = qty[l.productId] ?? 0;
                return (
                  <Card key={l.productId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <T variant="label">{l.name}</T>
                      <T variant="small">المتاح للإرجاع {number(left)}</T>
                    </View>
                    <Button small variant="secondary" title="−" onPress={() => setQty({ ...qty, [l.productId]: Math.max(0, q - 1) })} />
                    <T variant="label">{number(q)}</T>
                    <Button small variant="secondary" title="+" onPress={() => setQty({ ...qty, [l.productId]: Math.min(left, q + 1) })} />
                  </Card>
                );
              })}
              <Button title="تأكيد المرتجع" disabled={!Object.values(qty).some((v) => v > 0)} onPress={refund} />
              <Button title="رجوع" variant="ghost" onPress={() => setReturning(null)} />
            </>
          ) : !sales.length ? (
            <Empty title="لا فواتير بعد" />
          ) : (
            sales.map((r) => (
              <Card key={r.body.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <T variant="label" style={{ flex: 1 }}>{r.receiptNo}{r.number ? ` · رقم ${r.number}` : ' · لم تُزامَن بعد'}</T>
                  <T variant="label">{money(r.total)}</T>
                </View>
                <T variant="small">{new Date(r.body.soldAt).toLocaleTimeString('ar-SY', { hour: '2-digit', minute: '2-digit' })}{r.partyName ? ` · ${r.partyName}` : ''}</T>
                {!!r.flags.length && <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>{r.flags.map((f) => <Badge key={f} label={POS_SALE_FLAG_LABEL[f]} tone="gold" />)}</View>}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button small variant="secondary" title="طباعة" onPress={() => void printReceipt(r, catalog).catch((e: Error) => Alert.alert('الطباعة', e.message))} />
                  {r.body.kind === 'sale' && catalog.permissions.returns && <Button small variant="ghost" title="مرتجع" onPress={() => setReturning(r)} />}
                </View>
              </Card>
            ))
          )}
          <Button title="إغلاق" variant="ghost" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Counts the drawer and closes the shift; shows the server's Z report once synced. */
function ClosePanel({ visible, pos, onClose }: { visible: boolean; pos: Pos; onClose: () => void }) {
  const s = pos.state!;
  const [syp, setSyp] = useState('');
  const [usd, setUsd] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const mine = s.recent.filter((r) => r.body.shiftId === s.shift?.id);
  const expected = mine.reduce(
    (acc, r) => {
      const sign = r.body.kind === 'sale' ? 1 : -1;
      const cash = (c: 'SYP' | 'USD') => r.body.payments.filter((p) => p.method === 'cash' && p.currency === c).reduce((a, p) => a + p.amount, 0);
      return { SYP: acc.SYP + sign * (cash('SYP') - r.change), USD: acc.USD + sign * cash('USD') };
    },
    { ...(s.shift?.opening ?? { SYP: 0, USD: 0 }) },
  );
  const z = pos.lastClosed;
  return (
    <Modal visible={visible || !!z} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.ivory }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
          {z ? (
            <>
              <T variant="title">تقرير إغلاق الوردية</T>
              <Card style={{ gap: 6 }}>
                <Line label="صافي المبيعات" value={money(z.netSales)} />
                <Line label="المرتجعات" value={money(z.returns)} />
                <Line label="المتوقع في الدرج (ليرة)" value={money(z.expected.SYP)} />
                <Line label="المعدود (ليرة)" value={money(z.counted?.SYP ?? 0)} />
                <Line label="الفرق (ليرة)" value={money(z.difference?.SYP ?? 0)} tone={(z.difference?.SYP ?? 0) < 0 ? colors.danger : colors.success} />
                <Line label="الفرق (دولار)" value={`$${number((z.difference?.USD ?? 0) / 100)}`} />
              </Card>
              <Button title="تم" onPress={() => { pos.clearClosed(); onClose(); }} />
            </>
          ) : (
            <>
              <T variant="title">إغلاق الوردية</T>
              <T variant="muted">اعدد النقود في الدرج. المتوقع حسب فواتير هذا الجهاز: {money(expected.SYP)}{expected.USD ? ` و $${number(expected.USD)}` : ''}.</T>
              <Input label="المعدود بالليرة" keyboardType="decimal-pad" value={syp} onChangeText={setSyp} placeholder="0" />
              <Input label="المعدود بالدولار" keyboardType="decimal-pad" value={usd} onChangeText={setUsd} placeholder="0" />
              <Button
                title="إغلاق الوردية"
                loading={refreshing}
                onPress={() =>
                  confirmAction('إغلاق الوردية', 'لن تستطيع البيع حتى تفتح وردية جديدة', 'إغلاق', () => {
                    setRefreshing(true);
                    void pos.closeShift({ SYP: units(syp), USD: amount(usd) }).finally(() => {
                      setRefreshing(false);
                      if (!pos.online) {
                        Alert.alert('أُغلقت الوردية', 'سيصل تقرير الإغلاق عند عودة الاتصال');
                        onClose();
                      }
                    });
                  })
                }
              />
              <Button title="تحديث الأصناف والأسعار" variant="secondary" onPress={() => void pos.refreshCatalog().then(() => Alert.alert('تم', 'حُدّثت القائمة'), (e) => Alert.alert('تعذّر', errorMessage(e)))} />
              <Button title="رجوع" variant="ghost" onPress={onClose} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function FailedPanel({ visible, pos, onClose }: { visible: boolean; pos: Pos; onClose: () => void }) {
  const s = pos.state!;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.ivory }}>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          <T variant="title">فواتير رفضها الخادم</T>
          <T variant="muted">بقيت محفوظة على الجهاز. صحّح السبب (مثلاً سعر الصرف أو فترة مقفلة) وأعد البيع، ثم احذفها من هنا.</T>
          {s.failed.map((f) => (
            <Card key={f.item.id} style={{ gap: 6 }}>
              <T variant="label">{f.item.kind === 'sale' ? (f.item.body.receiptNo ?? 'فاتورة') : f.item.kind === 'open' ? 'فتح وردية' : 'إغلاق وردية'}</T>
              <T style={{ color: colors.danger }}>{f.message}</T>
              <Button small variant="ghost" title="حذف من القائمة" onPress={() => confirmAction('حذف', 'لن تُرسل هذه الفاتورة', 'حذف', () => void pos.dismissFailure(f.item.id))} />
            </Card>
          ))}
          <Button title="إغلاق" variant="ghost" onPress={onClose} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function Line({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <T>{label}</T>
      <T variant="label" style={tone ? { color: tone } : undefined}>{value}</T>
    </View>
  );
}
