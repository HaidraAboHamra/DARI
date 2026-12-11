import { type CityKpis, type DemandInsight, VERTICAL_META, type Vertical } from '@dari/contracts';
import { money, number, percent, timeAgo } from '@dari/contracts/i18n';
import { useState } from 'react';
import { Chips, Gate, Kpi, KpiGrid, List, Row } from '@/components/admin/kit';
import { Badge, Empty, Loading, Screen, Section, T } from '@/components/ui';
import { config } from '@/lib/config';
import { useApi } from '@/lib/query';

interface Opportunity {
  vertical: Vertical | null;
  searches: number;
  zeroResults: number;
  activeSupply: number;
  score: number;
}

const DAYS = [
  { id: '7', label: '7 أيام' },
  { id: '30', label: '30 يوماً' },
] as const;

/** What Salamiyah needs: searches with no result and verticals where demand outruns supply. */
export default function Insights() {
  const [days, setDays] = useState<'7' | '30'>('7');
  const q = { city: config.city, days: Number(days) };
  const kpis = useApi<CityKpis>('/admin/insights/kpis', q);
  const zero = useApi<DemandInsight[]>('/admin/insights/demand', { ...q, zeroOnly: true });
  const opp = useApi<Opportunity[]>('/admin/insights/opportunities', { ...q, days: 30 });
  const label = (v: Vertical | null) => (v ? VERTICAL_META[v].labelAr : 'غير مصنّف');

  return (
    <Gate need="insights.view">
      <Screen refreshing={kpis.isRefetching} onRefresh={() => void Promise.all([kpis.refetch(), zero.refetch(), opp.refetch()])}>
        <Chips options={DAYS} value={days} onChange={setDays} />
        {kpis.data ? (
          <KpiGrid>
            <Kpi label="احتياجات مُنجزة" value={number(kpis.data.completedNeeds7d)} hint="طلبات + توظيف + توصيل" />
            <Kpi label="عمليات بحث" value={number(kpis.data.searches7d)} />
            <Kpi label="بحث بلا نتيجة" value={percent(kpis.data.zeroResultRate7d)} tone={kpis.data.zeroResultRate7d > 0.2 ? 'alert' : 'light'} hint="كل بحث فاشل فرصة عمل" />
            <Kpi label="قيمة المعاملات" value={money(kpis.data.gmv7d)} />
          </KpiGrid>
        ) : (
          <Loading />
        )}
        <Section title="يبحثون ولا يجدون">
          {!zero.data?.length ? (
            <Empty title="لا فجوات مسجلة" />
          ) : (
            <List>
              {zero.data.slice(0, 15).map((d, i) => (
                <Row key={d.normalizedQuery} first={i === 0} title={d.normalizedQuery} subtitle={`${label(d.vertical)} · ${timeAgo(d.lastSearchedAt)}`} right={<Badge label={`${number(d.zeroResults)} مرة`} tone="danger" />} />
              ))}
            </List>
          )}
        </Section>
        <Section title="فرص لتجار جدد (30 يوماً)">
          {!opp.data?.length ? (
            <Empty title="لا بيانات كافية بعد" />
          ) : (
            <List>
              {opp.data.map((o, i) => (
                <Row
                  key={o.vertical ?? 'none'}
                  first={i === 0}
                  title={label(o.vertical)}
                  subtitle={`${number(o.searches)} بحث · ${number(o.zeroResults)} بلا نتيجة · ${number(o.activeSupply)} منشأة فعّالة`}
                  right={<Badge label={String(o.score)} tone={o.score >= 2 ? 'danger' : 'gold'} />}
                />
              ))}
            </List>
          )}
        </Section>
        <T variant="small">المؤشر استرشادي — تحقق ميدانياً قبل أي قرار.</T>
      </Screen>
    </Gate>
  );
}
