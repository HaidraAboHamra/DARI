import {
  defaultChoices,
  DINING_COURSE_LABEL,
  DINING_COURSES,
  DINING_ITEM_STATUS_LABEL,
  DINING_REQUEST_LABEL,
  type DiningCourse,
  type DiningItem,
  type DiningItemStatus,
  type DiningTab,
  optionsLabel,
  priceLine,
  type Product,
  tableTitle,
} from '@dari/contracts';
import { money, number } from '@dari/contracts/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stepper } from '@/components/admin/kit';
import { Badge, Button, Card, Chip, Empty, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors } from '@/theme';

const TONE: Record<DiningItemStatus, 'neutral' | 'gold' | 'success' | 'navy' | 'danger'> = { held: 'neutral', fired: 'gold', ready: 'success', served: 'navy', void: 'danger' };

interface Draft {
  key: string;
  product: Product;
  qty: number;
  choices: string[];
  note: string;
  course: DiningCourse;
}

/** The waiter's check on the phone: dishes by course, send to the kitchen, serve what is ready. Settlement happens at the cashier. */
export default function DiningTabScreen() {
  const { tabId, biz } = useLocalSearchParams<{ tabId: string; biz: string }>();
  const base = `/merchant/businesses/${biz}/dining/tabs/${tabId}`;
  const tab = useApi<DiningTab>(base, undefined, { refetchInterval: 8_000 });
  const menu = useApi<Product[]>(`/merchant/businesses/${biz}/products`);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [course, setCourse] = useState<DiningCourse | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<DiningItem | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = tab.data;
  const activeCourse = course ?? t?.currentCourse ?? 1;
  const available = useMemo(() => (menu.data ?? []).filter((p) => p.isAvailable), [menu.data]);
  const sections = useMemo(() => [...new Set(available.map((p) => p.section).filter((s): s is string => !!s))], [available]);
  const shown = section ? available.filter((p) => p.section === section) : available;

  const act = async (path: string, body?: unknown, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await api.post<DiningTab>(`${base}${path}`, body ?? {});
      haptic.success();
      after?.();
      await tab.refetch();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (tab.isLoading) return <Screen><Loading /></Screen>;
  if (!t) return <Screen><Empty title="تعذّر فتح الحساب" hint={errorMessage(tab.error)} /></Screen>;
  const open = t.status === 'open';
  const ready = t.items.filter((i) => i.status === 'ready');
  const groups = DINING_COURSES.map((c) => ({ course: c, items: t.items.filter((i) => i.course === c) })).filter((g) => g.items.length);
  const draftTotal = drafts.reduce((s, d) => {
    const p = priceLine(d.product.price, d.product.options, d.choices);
    return s + (p.ok ? p.unitPrice : d.product.price) * d.qty;
  }, 0);

  const add = (p: Product) => {
    haptic.tap();
    setDrafts((ds) => {
      const same = !p.options.length && ds.find((d) => d.product.id === p.id && d.course === activeCourse && !d.note);
      return same ? ds.map((d) => (d === same ? { ...d, qty: Math.min(50, d.qty + 1) } : d)) : [...ds, { key: `${p.id}-${Date.now()}`, product: p, qty: 1, choices: defaultChoices(p.options), note: '', course: activeCourse }];
    });
  };
  const update = (d: Draft, patch: Partial<Draft>) => setDrafts((ds) => ds.map((x) => (x === d ? { ...d, ...patch } : x)));
  const drop = (item: DiningItem) => {
    if (item.status === 'held') confirmAction('حذف الطبق؟', item.name, 'احذف', () => void act(`/items/${item.id}/void`));
    else {
      setVoiding(item);
      setReason('');
    }
  };

  return (
    <Screen refreshing={tab.isRefetching} onRefresh={() => void tab.refetch()}>
      <Stack.Screen options={{ title: tableTitle(t.tableLabel) }} />
      <Card style={{ gap: 6, backgroundColor: colors.navy, borderColor: colors.navy }}>
        <View style={styles.row}>
          <T variant="title" style={{ flex: 1, color: colors.ivory }}>{tableTitle(t.tableLabel)}</T>
          <T variant="title" style={{ color: colors.champagne }}>{money(t.total)}</T>
        </View>
        <T variant="small" style={{ color: '#F6F0E0B3' }}>{number(t.guests)} أشخاص{t.waiterName ? ` · ${t.waiterName}` : ''}{t.status !== 'open' ? (t.status === 'closed' ? ' · سُدِّد' : ' · أُلغي') : ''}</T>
      </Card>
      {t.request && open && (
        <Card style={[styles.row, { gap: 10, borderColor: colors.danger, borderWidth: 2 }] as never}>
          <T variant="label" style={{ flex: 1, color: colors.danger }}>الطاولة {DINING_REQUEST_LABEL[t.request]}</T>
          <Button small title="تم" variant="secondary" onPress={() => void act('/clear-request')} />
        </Card>
      )}
      <ErrorText message={error} />

      {!groups.length && <T variant="muted">الحساب فارغ. أضف الأطباق من المنيو بالأسفل.</T>}
      {groups.map((g) => {
        const held = open && g.course > 1 && g.items.some((i) => i.status === 'held');
        return (
          <Section key={g.course} title={DINING_COURSE_LABEL[g.course]} action={held ? <Button small variant="night" title="أرسل للمطبخ" loading={busy} onPress={() => void act('/fire', { course: g.course })} /> : undefined}>
            <Card style={{ gap: 10 }}>
              {g.items.map((i) => (
                <View key={i.id} style={[styles.row, { gap: 8, alignItems: 'flex-start' }]}>
                  <T variant="label">{number(i.qty)}×</T>
                  <View style={{ flex: 1, gap: 2 }}>
                    <T style={i.status === 'void' ? { textDecorationLine: 'line-through', color: colors.muted } : undefined}>{i.name}</T>
                    {i.options.length > 0 && <T variant="small">{optionsLabel(i.options)}</T>}
                    {i.note && <T variant="small" style={{ color: colors.goldDeep }}>«{i.note}»</T>}
                    {i.source === 'guest' && <T variant="small">من QR الطاولة</T>}
                  </View>
                  <Badge label={DINING_ITEM_STATUS_LABEL[i.status]} tone={TONE[i.status]} />
                  {open && (i.status === 'held' || i.status === 'fired' || i.status === 'ready') && (
                    <Pressable accessibilityRole="button" accessibilityLabel={`إلغاء ${i.name}`} hitSlop={10} onPress={() => drop(i)}>
                      <T style={{ color: colors.danger, fontSize: 18 }}>×</T>
                    </Pressable>
                  )}
                </View>
              ))}
            </Card>
          </Section>
        );
      })}
      {voiding && (
        <Card style={{ gap: 8, borderColor: colors.danger }}>
          <T variant="label">إلغاء «{voiding.name}» — وصل للمطبخ</T>
          <Input label="السبب" value={reason} onChangeText={setReason} placeholder="تراجع الزبون، خطأ بالطلب…" maxLength={200} />
          <View style={styles.row}>
            <Button small variant="danger" title="ألغِ الطبق" disabled={!reason.trim()} loading={busy} onPress={() => void act(`/items/${voiding.id}/void`, { reason: reason.trim() }, () => setVoiding(null))} />
            <Button small variant="ghost" title="تراجع" onPress={() => setVoiding(null)} />
          </View>
          <T variant="small">إلغاء طبق في المطبخ يحتاج صلاحية المدير.</T>
        </Card>
      )}
      {open && ready.length > 0 && <Button title={`قُدِّم كل الجاهز (${number(ready.length)})`} loading={busy} onPress={() => void act('/serve', { itemIds: ready.map((i) => i.id) })} />}

      {open && (
        <Section title="أضف أطباق">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {DINING_COURSES.map((c) => <Chip key={c} label={DINING_COURSE_LABEL[c]} active={activeCourse === c} onPress={() => setCourse(c)} />)}
          </View>
          <T variant="small">{activeCourse <= t.currentCourse ? 'يصل للمطبخ فور الإرسال.' : 'يُحفظ وينتظر حتى تضغط «أرسل للمطبخ».'}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip label="الكل" active={!section} onPress={() => setSection(null)} />
            {sections.map((s) => <Chip key={s} label={s} active={section === s} onPress={() => setSection(s)} />)}
          </View>
          {menu.isLoading ? <Loading /> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {shown.map((p) => (
                <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`أضف ${p.name}`} onPress={() => add(p)} style={{ width: '48%', flexGrow: 1, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: colors.sand, backgroundColor: colors.white, gap: 2 }}>
                  <T variant="label" style={{ fontSize: 14 }}>{p.name}</T>
                  <T variant="small">{money(p.price)}</T>
                </Pressable>
              ))}
            </View>
          )}
        </Section>
      )}

      {open && drafts.length > 0 && (
        <Card style={{ gap: 12, borderColor: colors.gold, borderWidth: 2 }}>
          <T variant="label">طلب جديد</T>
          {drafts.map((d) => (
            <View key={d.key} style={{ gap: 6, borderBottomWidth: 1, borderBottomColor: colors.sand, paddingBottom: 8 }}>
              <T variant="label" style={{ fontSize: 14 }}>{d.product.name} <T variant="small">· {DINING_COURSE_LABEL[d.course]}</T></T>
              <Stepper label="الكمية" value={d.qty} min={0} max={50} onChange={(n) => (n ? update(d, { qty: n }) : setDrafts((ds) => ds.filter((x) => x !== d)))} />
              {d.product.options.map((g) => (
                <View key={g.id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <T variant="small">{g.name}:</T>
                  {g.choices.map((c) => {
                    const on = d.choices.includes(c.id);
                    const others = d.choices.filter((x) => !g.choices.some((y) => y.id === x));
                    const next = g.max === 1 ? [...others, c.id] : on ? d.choices.filter((x) => x !== c.id) : [...d.choices, c.id];
                    return <Chip key={c.id} label={c.price ? `${c.name} +${money(c.price)}` : c.name} active={on} onPress={() => update(d, { choices: next })} />;
                  })}
                </View>
              ))}
              <Input placeholder="ملاحظة للمطبخ (بدون بصل…)" accessibilityLabel="ملاحظة للمطبخ" value={d.note} maxLength={200} onChangeText={(note) => update(d, { note })} />
            </View>
          ))}
          <Button
            title={`أرسل الطلب · ${money(draftTotal)}`}
            loading={busy}
            onPress={() => void act('/items', { items: drafts.map((d) => ({ productId: d.product.id, qty: d.qty, choices: d.choices, note: d.note.trim() || undefined, course: d.course })) }, () => setDrafts([]))}
          />
        </Card>
      )}

      {open && (
        <View style={{ gap: 8 }}>
          <T variant="muted">تسديد الحساب يتم من الكاشير (تطبيق نقطة البيع أو لوحة الويب).</T>
          <Button title="رجوع للصالة" variant="secondary" onPress={() => router.back()} />
        </View>
      )}
    </Screen>
  );
}
