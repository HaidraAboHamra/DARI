import { type AdminMerchantRow, BUSINESS_STATUS_LABEL, type BusinessStatus, PLAN_IDS, type PlanId, PLANS, VERTICAL_META } from '@dari/contracts';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Chips, Gate, List, Row } from '@/components/admin/kit';
import { Badge, Empty, Input, Loading, Screen, T } from '@/components/ui';
import { useApi } from '@/lib/query';

type StatusFilter = 'all' | BusinessStatus;
type PlanFilter = 'all' | PlanId;

const STATUS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'pending_review', label: 'بانتظار المراجعة' },
  { id: 'active', label: 'فعّالة' },
  { id: 'suspended', label: 'موقوفة' },
];
const PLAN: { id: PlanFilter; label: string }[] = [{ id: 'all', label: 'كل الباقات' }, ...PLAN_IDS.map((p) => ({ id: p, label: PLANS[p].nameAr }))];

export default function Merchants() {
  const params = useLocalSearchParams<{ status?: StatusFilter }>();
  const [status, setStatus] = useState<StatusFilter>(params.status ?? 'all');
  const [plan, setPlan] = useState<PlanFilter>('all');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const list = useApi<AdminMerchantRow[]>('/admin/merchants', { q: q || undefined, status: status === 'all' ? undefined : status, plan: plan === 'all' ? undefined : plan, limit: 60 });

  return (
    <Gate need="businesses.view">
      <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
        <Input placeholder="ابحث بالاسم أو الهاتف" value={text} onChangeText={setText} returnKeyType="search" accessibilityLabel="بحث عن منشأة" />
        <Chips options={STATUS} value={status} onChange={setStatus} />
        <Chips options={PLAN} value={plan} onChange={setPlan} />
        {list.isLoading ? (
          <Loading />
        ) : !list.data?.length ? (
          <Empty title="لا نتائج" hint="جرّب اسماً آخر أو غيّر الفلاتر." />
        ) : (
          <>
            <T variant="small">{list.data.length} منشأة</T>
            <List>
              {list.data.map((m, i) => (
                <Row
                  key={m.id}
                  first={i === 0}
                  title={m.name}
                  subtitle={`${VERTICAL_META[m.vertical].labelAr} · ${m.owner?.name ?? m.owner?.phone ?? 'بلا مالك'}${m.planExpiresAt && m.effectivePlan !== 'free' ? ` · حتى ${new Date(m.planExpiresAt).toLocaleDateString('ar-SY')}` : ''}`}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Badge label={PLANS[m.effectivePlan].nameAr} tone={m.effectivePlan === 'free' ? 'neutral' : 'gold'} />
                      {m.status !== 'active' && <Badge label={BUSINESS_STATUS_LABEL[m.status]} tone={m.status === 'suspended' ? 'danger' : 'navy'} />}
                    </View>
                  }
                  onPress={() => router.push(`/admin/merchant/${m.id}`)}
                />
              ))}
            </List>
          </>
        )}
      </Screen>
    </Gate>
  );
}
