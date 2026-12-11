import { MERCHANT_SERVICE_INFO, PLANS, SUBSCRIPTION_REQUEST_STATUS_LABEL, type SubscriptionRequest, type SubscriptionRequestStatus } from '@dari/contracts';
import { money, timeAgo } from '@dari/contracts/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Chips, Gate, type PaymentDraft, PaymentFields, paymentBody, useCan } from '@/components/admin/kit';
import { Badge, Button, Card, Empty, Input, Loading, Screen, styles, T } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { haptic } from '@/lib/haptics';
import { useApi } from '@/lib/query';
import { colors, space } from '@/theme';

const TABS: { id: SubscriptionRequestStatus; label: string }[] = [
  { id: 'pending', label: 'بانتظار التفعيل' },
  { id: 'approved', label: 'مُفعّلة' },
  { id: 'declined', label: 'مرفوضة' },
  { id: 'cancelled', label: 'ملغاة' },
];

const itemOf = (r: SubscriptionRequest) => (r.plan ? `باقة ${PLANS[r.plan].nameAr}` : MERCHANT_SERVICE_INFO[r.service!].nameAr);

/** Merchants' upgrade requests: approve once the money is received (it lands in the ledger), or decline with a reason. */
export default function Requests() {
  const [status, setStatus] = useState<SubscriptionRequestStatus>('pending');
  const list = useApi<SubscriptionRequest[]>('/admin/subscription-requests', { status }, { refetchInterval: 30_000 });
  return (
    <Gate need="subscriptions.view">
      <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
        <Chips options={TABS} value={status} onChange={setStatus} />
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty title={status === 'pending' ? 'لا طلبات بانتظارك' : 'لا شيء هنا'} hint={status === 'pending' ? 'يصلك إشعار عند وصول طلب جديد من أي تاجر.' : undefined} />
        ) : (
          list.data.map((r) => <RequestCard key={r.id} r={r} onChanged={() => void list.refetch()} />)
        )}
      </Screen>
    </Gate>
  );
}

function RequestCard({ r, onChanged }: { r: SubscriptionRequest; onChanged: () => void }) {
  const can = useCan();
  const qc = useQueryClient();
  const [mode, setMode] = useState<'idle' | 'approve' | 'decline'>('idle');
  const [draft, setDraft] = useState<PaymentDraft>({ amount: String(r.suggestedAmount), method: 'cash', reference: '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      haptic.success();
      await qc.invalidateQueries({ queryKey: ['/admin/dashboard'] });
      onChanged();
      Alert.alert('تم', done);
    } catch (err) {
      Alert.alert('تعذّر', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <T variant="label" style={{ flex: 1 }} onPress={() => router.push(`/admin/merchant/${r.business.id}`)}>
          {r.business.name}
        </T>
        <Badge label={SUBSCRIPTION_REQUEST_STATUS_LABEL[r.status]} tone={r.status === 'pending' ? 'gold' : r.status === 'approved' ? 'success' : 'neutral'} />
      </View>
      <View style={{ backgroundColor: colors.ivory, borderRadius: 14, padding: space(3), gap: 2 }}>
        <T variant="title">{itemOf(r)}</T>
        <T variant="muted">
          {r.months} شهر · السعر {money(r.suggestedAmount)}
        </T>
      </View>
      <T variant="small">
        طلبه {r.requestedBy.name ?? r.requestedBy.phone} · {timeAgo(r.createdAt)}
      </T>
      {r.note ? <T variant="body">«{r.note}»</T> : null}
      {r.decisionNote ? <T variant="muted">السبب: {r.decisionNote}</T> : null}
      {r.decidedBy && r.status !== 'pending' ? <T variant="small">بواسطة {r.decidedBy.name ?? r.decidedBy.phone}</T> : null}

      {r.status === 'pending' && can('subscriptions.manage') && mode === 'idle' && (
        <View style={styles.row}>
          <Button title="تفعيل بعد الدفع" onPress={() => setMode('approve')} style={{ flex: 1 }} />
          <Button title="رفض" variant="secondary" onPress={() => setMode('decline')} />
        </View>
      )}
      {mode === 'approve' && (
        <View style={{ gap: space(3) }}>
          <PaymentFields draft={draft} onChange={setDraft} suggested={r.suggestedAmount} />
          <View style={styles.row}>
            <Button
              title={`تأكيد استلام ${money(Number(draft.amount || 0))}`}
              loading={busy}
              onPress={() => void act(() => api.post(`/admin/subscription-requests/${r.id}/approve`, paymentBody(draft)), `تم تفعيل ${itemOf(r)} لـ«${r.business.name}»`)}
              style={{ flex: 1 }}
            />
            <Button title="إلغاء" variant="ghost" onPress={() => setMode('idle')} />
          </View>
        </View>
      )}
      {mode === 'decline' && (
        <View style={{ gap: space(3) }}>
          <Input label="سبب الرفض (يصل للتاجر)" value={reason} onChangeText={setReason} placeholder="مثلاً: لم يصل التحويل بعد" />
          <View style={styles.row}>
            <Button
              title="إرسال الرفض"
              variant="danger"
              loading={busy}
              disabled={reason.trim().length < 2}
              onPress={() => void act(() => api.post(`/admin/subscription-requests/${r.id}/decline`, { note: reason.trim() }), 'أُبلغ التاجر بالسبب')}
              style={{ flex: 1 }}
            />
            <Button title="إلغاء" variant="ghost" onPress={() => setMode('idle')} />
          </View>
        </View>
      )}
    </Card>
  );
}
