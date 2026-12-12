import { DINING_REQUEST_LABEL, type DiningFloor, type DiningTab, type FloorTableView, TABLE_STATE_COLOR, TABLE_STATE_LABEL, TABLE_STATES, tableTitle } from '@dari/contracts';
import { money, number, timeAgo } from '@dari/contracts/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stepper } from '@/components/admin/kit';
import { PlanView } from '@/components/seating/plan-view';
import { Badge, Button, Card, Empty, ErrorText, Loading, Screen, Section, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors } from '@/theme';

/** Live floor for waiters: the restaurant plan coloured by table state; tap a table to open it or jump to its check. */
export default function DiningFloorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const floor = useApi<DiningFloor>(`/merchant/businesses/${id}/dining/floor`, undefined, { refetchInterval: 8_000 });
  const [pickedId, setPickedId] = useState<string | null>(null);
  const byId = useMemo(() => new Map((floor.data?.tables ?? []).map((t) => [t.id, t])), [floor.data]);
  const picked = pickedId ? byId.get(pickedId) ?? null : null;
  const calling = (floor.data?.tables ?? []).filter((t) => t.state === 'request' || t.state === 'ready');

  const pick = (tableId: string) => {
    haptic.select();
    setPickedId(tableId);
  };

  return (
    <Screen refreshing={floor.isRefetching} onRefresh={() => void floor.refetch()}>
      <Stack.Screen options={{ title: 'الصالة' }} />
      {floor.isLoading ? <Loading /> : floor.error ? (
        <Empty title="خدمة الصالة غير متاحة" hint={errorMessage(floor.error)} />
      ) : !floor.data?.layout ? (
        <Empty title="لم يُختر مخطط للصالة بعد" hint="يختاره المدير من لوحة الويب: «الصالة والمطبخ»." />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {TABLE_STATES.map((s) => (
              <View key={s} style={[styles.row, { gap: 4 }]}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: TABLE_STATE_COLOR[s] }} />
                <T variant="small">{TABLE_STATE_LABEL[s]} · {number(floor.data!.tables.filter((t) => t.state === s).length)}</T>
              </View>
            ))}
          </View>
          <PlanView
            layout={floor.data.layout}
            kind="restaurant"
            selectedId={pickedId}
            onItem={(itemId) => byId.has(itemId) && pick(itemId)}
            seatLook={(key) => {
              const t = byId.get(key.slice(0, key.lastIndexOf('-')));
              return t ? { fill: TABLE_STATE_COLOR[t.state] } : undefined;
            }}
          />
          {picked ? <TablePanel businessId={id} table={picked} onOpened={() => void floor.refetch()} /> : <T variant="muted">اضغط على طاولة في المخطط.</T>}
          {calling.length > 0 && (
            <Section title="تحتاج انتباهك">
              {calling.map((t) => (
                <Card key={t.id} onPress={() => t.tab && router.push({ pathname: '/merchant/dining/tab/[tabId]', params: { tabId: t.tab.id, biz: id } })} style={[styles.row, { gap: 10, borderColor: TABLE_STATE_COLOR[t.state], borderWidth: 2 }] as never}>
                  <T variant="label" style={{ flex: 1 }}>{tableTitle(t.label)}</T>
                  <Badge label={t.tab?.request ? DINING_REQUEST_LABEL[t.tab.request] : TABLE_STATE_LABEL[t.state]} tone={t.state === 'request' ? 'danger' : 'success'} />
                </Card>
              ))}
            </Section>
          )}
        </>
      )}
    </Screen>
  );
}

function TablePanel({ businessId, table, onOpened }: { businessId: string; table: FloorTableView; onOpened: () => void }) {
  const [guests, setGuests] = useState(Math.min(table.seats, 2) || 2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = (tabId: string) => router.push({ pathname: '/merchant/dining/tab/[tabId]', params: { tabId, biz: businessId } });

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const tab = await api.post<DiningTab>(`/merchant/businesses/${businessId}/dining/tabs`, { tableId: table.id, guests });
      haptic.success();
      onOpened();
      go(tab.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 10, borderColor: TABLE_STATE_COLOR[table.state], borderWidth: 2 }}>
      <View style={styles.row}>
        <T variant="title" style={{ flex: 1 }}>{tableTitle(table.label)}</T>
        <Badge label={TABLE_STATE_LABEL[table.state]} tone={table.state === 'free' ? 'neutral' : table.state === 'request' ? 'danger' : 'gold'} />
      </View>
      {table.tab ? (
        <>
          <T variant="small">{number(table.tab.guests)} أشخاص · {table.tab.waiterName ?? '—'} · منذ {timeAgo(table.tab.openedAt)}</T>
          <T variant="label">{money(table.tab.total)}</T>
          <Button title="افتح الحساب" onPress={() => go(table.tab!.id)} />
        </>
      ) : (
        <>
          <Stepper label="عدد الأشخاص" value={guests} onChange={setGuests} min={1} max={Math.max(table.seats, 20)} format={(n) => `${number(n)} أشخاص`} />
          <Button title="افتح الطاولة" loading={busy} onPress={() => void open()} />
          <ErrorText message={error} />
        </>
      )}
    </Card>
  );
}
