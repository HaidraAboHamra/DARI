import { isTable, LAYOUT_ITEM_LABEL, layoutId, layoutSeats, type LayoutItem, type LayoutItemType, newItem, type SeatingLayout, type VenueLayout } from '@dari/contracts';
import { number } from '@dari/contracts/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stepper } from '@/components/admin/kit';
import { PlanView } from '@/components/seating/plan-view';
import { Button, Card, Chip, ErrorText, Input, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, fonts, space } from '@/theme';

const STEP = 10;
const ADDABLE: LayoutItemType[] = ['round_table', 'rect_table', 'row', 'seat'];

/**
 * Simple edits on the phone: tap an item, then rename it, change its chairs, nudge or rotate it,
 * move it to another zone, duplicate or delete it. Drawing from scratch stays on the web editor.
 */
export default function LayoutEdit() {
  const { layoutId: id, biz } = useLocalSearchParams<{ layoutId: string; biz: string }>();
  const q = useApi<VenueLayout>(`/merchant/businesses/${biz}/layouts/${id}`);
  const [name, setName] = useState('');
  const [layout, setLayout] = useState<SeatingLayout | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok?: string; error?: string } | null>(null);

  useEffect(() => {
    if (q.data && !layout) {
      setLayout(q.data.layout);
      setName(q.data.name);
    }
  }, [q.data, layout]);

  if (!q.data || !layout) return <Loading />;
  const selected = layout.items.find((i) => i.id === selectedId) ?? null;

  const change = (next: SeatingLayout) => {
    setLayout(next);
    setDirty(true);
    setNote(null);
  };
  const patch = (changes: Partial<LayoutItem>) => selected && change({ ...layout, items: layout.items.map((i) => (i.id === selected.id ? { ...i, ...changes } : i)) });
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const nudge = (dx: number, dy: number) => selected && patch({ x: clamp(selected.x + dx, layout.width), y: clamp(selected.y + dy, layout.height) });

  const add = (type: LayoutItemType) => {
    const tables = layout.items.filter((i) => isTable(i.type)).length;
    const label = isTable(type) ? `طاولة ${tables + 1}` : type === 'row' ? String.fromCharCode(65 + (layout.items.filter((i) => i.type === 'row').length % 26)) : '';
    const item = newItem(type, Math.round(layout.width / 2), Math.round(layout.height / 2), label, layout.zones[0]?.id ?? null);
    change({ ...layout, items: [...layout.items, item] });
    setSelectedId(item.id);
    haptic.tap();
  };
  const duplicate = () => {
    if (!selected) return;
    const copy = { ...selected, id: layoutId(), x: clamp(selected.x + 40, layout.width), y: clamp(selected.y + 40, layout.height) };
    change({ ...layout, items: [...layout.items, copy] });
    setSelectedId(copy.id);
  };
  const remove = () =>
    selected && confirmAction('حذف العنصر', `سيُحذف «${selected.label || LAYOUT_ITEM_LABEL[selected.type]}» من المخطط.`, 'حذف', () => {
      change({ ...layout, items: layout.items.filter((i) => i.id !== selected.id) });
      setSelectedId(null);
    });

  const save = async () => {
    setBusy(true);
    try {
      await api.request(`/merchant/businesses/${biz}/layouts/${id}`, { method: 'PUT', body: { name: name.trim(), kind: q.data!.kind, layout } });
      haptic.success();
      setDirty(false);
      setNote({ ok: 'حُفظ المخطط' });
      void q.refetch();
    } catch (err) {
      setNote({ error: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const seated = selected && (isTable(selected.type) || selected.type === 'row');
  return (
    <Screen>
      <Stack.Screen options={{ title: name || 'المخطط', headerBackTitle: 'رجوع' }} />
      <Input label="اسم المخطط" value={name} maxLength={80} onChangeText={(v) => { setName(v); setDirty(true); }} />
      <T variant="small">{number(layoutSeats(layout).length)} مقعد · المس طاولة أو صفاً لتعديله</T>
      <PlanView layout={layout} kind={q.data.kind} selectedId={selectedId} onItem={(i) => { setSelectedId(i === selectedId ? null : i); haptic.select(); }} />

      {selected ? (
        <Card style={{ gap: space(3) }}>
          <View style={styles.row}>
            <T variant="label" style={{ flex: 1 }}>{LAYOUT_ITEM_LABEL[selected.type]}</T>
            <Button small variant="ghost" title="إلغاء التحديد" onPress={() => setSelectedId(null)} />
          </View>
          <Input label="الاسم / الرقم" value={selected.label} maxLength={40} onChangeText={(v) => patch({ label: v })} />
          {seated && <Stepper label="عدد الكراسي" value={selected.seats} min={selected.type === 'row' ? 1 : 0} max={selected.type === 'row' ? 60 : 24} onChange={(n) => patch({ seats: n })} />}
          <View style={{ gap: 6 }}>
            <T variant="small">التحريك والتدوير</T>
            <View style={[styles.row, { justifyContent: 'center', gap: 8 }]}>
              <Pad label="↻" a11y="تدوير" onPress={() => patch({ rotation: ((selected.rotation + 15 + 180) % 360) - 180 })} />
              <Pad label="▲" a11y="لأعلى" onPress={() => nudge(0, -STEP)} />
              <Pad label="↺" a11y="تدوير عكسي" onPress={() => patch({ rotation: ((selected.rotation - 15 + 540) % 360) - 180 })} />
            </View>
            <View style={[styles.row, { justifyContent: 'center', gap: 8 }]}>
              <Pad label="▶" a11y="لليمين" onPress={() => nudge(STEP, 0)} />
              <Pad label="▼" a11y="لأسفل" onPress={() => nudge(0, STEP)} />
              <Pad label="◀" a11y="لليسار" onPress={() => nudge(-STEP, 0)} />
            </View>
          </View>
          {seated && layout.zones.length > 0 && (
            <View style={{ gap: 6 }}>
              <T variant="small">المنطقة (السعر)</T>
              <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
                {layout.zones.map((z) => <Chip key={z.id} label={z.name} active={selected.zoneId === z.id} onPress={() => patch({ zoneId: z.id })} />)}
              </View>
            </View>
          )}
          {isTable(selected.type) && (
            <Chip label={selected.wholeTable ? '✓ تُحجز الطاولة كاملة' : 'تُحجز الطاولة كاملة (عائلة / VIP)'} active={selected.wholeTable} onPress={() => patch({ wholeTable: !selected.wholeTable })} />
          )}
          <View style={styles.row}>
            <Button small variant="ghost" title="تكرار" onPress={duplicate} style={{ flex: 1 }} />
            <Button small variant="danger" title="حذف" onPress={remove} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Section title="إضافة">
          <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}>
            {ADDABLE.map((t) => <Chip key={t} label={`+ ${LAYOUT_ITEM_LABEL[t]}`} onPress={() => add(t)} />)}
          </View>
          <T variant="small">للرسم الكامل (المسرح، المساحات، المناطق والأسعار، السحب الحر) افتح المخطط من لوحة الويب.</T>
        </Section>
      )}

      {note?.ok && <T style={{ color: colors.success, fontFamily: fonts.bold }}>{note.ok}</T>}
      <ErrorText message={note?.error} />
      <Button title={dirty ? 'حفظ التعديلات' : 'محفوظ'} disabled={!dirty || !name.trim()} loading={busy} onPress={() => void save()} />
      <Button variant="ghost" title="رجوع للمخططات" onPress={() => (dirty ? confirmAction('تعديلات غير محفوظة', 'ستضيع التعديلات إن خرجت الآن.', 'خروج', () => router.back()) : router.back())} />
    </Screen>
  );
}

function Pad({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={{ width: 52, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.sand, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ fontSize: 18 }}>{label}</T>
    </Pressable>
  );
}
