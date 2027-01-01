import { itemSummary } from '@dari/contracts/i18n';
import {
  type BusinessRole,
  type MerchantToday,
  type Order,
  type OwnBusiness,
  type Page,
  type Product,
  roleAllows,
  shopNextStatuses,
  type SmartInsight,
  TERMINAL_ORDER_STATUSES,
} from '@dari/contracts';
import { redirect } from 'next/navigation';
import { GettingStarted } from '@/components/merchant/getting-started';
import { TodayStrip } from '@/components/merchant/today-strip';
import { BearerControl, type ShopBearer } from '@/components/orders/bearer-control';
import { OrderActions } from '@/components/orders/order-actions';
import { Badge, EmptyState, SectionHeader, Stat } from '@/components/ui/primitives';
import { api, apiOrNull } from '@/lib/api';
import { dayAndClock, localPhone, money, number, timeAgo } from '@/lib/format';
import { ORDER_STATUS_LABEL, SEGMENT_LABEL } from '@/lib/labels';
import { SettingsForm } from './settings-form';

interface Overview {
  orders: number;
  completedOrders: number;
  cancelledOrders: number;
  revenue: number;
  averageOrderValue: number;
  customers: number;
  segments: Record<string, number>;
  topProducts: { productId: string; name: string; quantity: number; revenue: number }[];
}

export default async function MerchantDashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const business = await api<OwnBusiness>(`/merchant/businesses/${id}`);
  // Staff who don't handle orders (kitchen, waiters, stock keepers…) land on their own screen.
  if (business.role !== 'admin' && !roleAllows(business.role, 'orders.view')) redirect(staffHome(id, business.role));
  const [orders, overview, insights, today, products, members] = await Promise.all([
    api<Page<Order>>(`/merchant/businesses/${id}/orders`, { query: { limit: 30 } }),
    api<Overview>(`/merchant/businesses/${id}/insights`).catch(() => null),
    business.services.includes('smart_insights') ? api<SmartInsight[]>(`/merchant/businesses/${id}/smart-insights`).catch(() => []) : [],
    api<MerchantToday>(`/merchant/businesses/${id}/today`).catch(() => null),
    api<Product[]>(`/merchant/businesses/${id}/products`).catch(() => null),
    // Only managers may see the team; a cashier chooses between Dari and the shop itself.
    apiOrNull<{ userId: string; name: string | null; phone: string }[]>(`/merchant/businesses/${id}/members`),
  ]);
  const team: ShopBearer[] = (members ?? []).map((m) => ({ id: m.userId, name: m.name ?? localPhone(m.phone) }));
  const live = orders.items.filter((o) => !TERMINAL_ORDER_STATUSES.has(o.status));
  const done = orders.items.filter((o) => TERMINAL_ORDER_STATUSES.has(o.status)).slice(0, 10);

  return (
    <div className="flex flex-col gap-8">
      {products && <GettingStarted business={business} products={products.length} orders={(overview?.orders ?? 0) + (today?.till?.invoices ?? 0)} />}

      {today && <TodayStrip businessId={id} today={today} />}

      {/* No online orders yet: four zero tiles only add noise next to «يومك». */}
      {overview && overview.orders > 0 && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="مبيعات 30 يوم" value={money(overview.revenue)} />
          <Stat label="طلبات مكتملة" value={number(overview.completedOrders)} hint={`من أصل ${number(overview.orders)}`} />
          <Stat label="متوسط الطلب" value={money(overview.averageOrderValue)} />
          <Stat label="الزبائن" value={number(overview.customers)} hint={Object.entries(overview.segments).filter(([, n]) => n).map(([s, n]) => `${SEGMENT_LABEL[s]} ${n}`).join(' · ') || undefined} />
        </section>
      )}

      {insights.length > 0 && (
        <section className="flex flex-col gap-2" aria-label="تنبيهات ذكية">
          {insights.map((i) => (
            <div
              key={i.kind}
              className={`rounded-[var(--radius-card)] border-s-4 bg-white p-4 shadow-[var(--shadow-card)] ${i.severity === 'critical' ? 'border-danger' : i.severity === 'warning' ? 'border-gold' : 'border-navy/40'}`}
            >
              <p className="font-semibold text-navy">✦ {i.title}</p>
              <p className="text-sm text-muted">{i.detail}</p>
            </div>
          ))}
        </section>
      )}

      <section>
        <SectionHeader title="طلبات جارية" count={live.length} />
        {live.length === 0 ? (
          <EmptyState title="لا طلبات جارية" hint="تتحدث الصفحة تلقائياً عند وصول طلب جديد." />
        ) : (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {live.map((o) => (
              <li key={o.id} className="card flex flex-col gap-3 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-navy" dir="ltr">{o.number}</span>
                  <Badge tone={o.status === 'pending' ? 'danger' : 'gold'}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                </div>
                <p className="text-sm text-muted">
                  {o.customerName ?? 'زبون'} · {o.fulfillment === 'delivery' ? `توصيل: ${o.address?.text ?? ''}` : 'استلام من المحل'} · {timeAgo(o.createdAt)}
                </p>
                <ul className="text-sm">
                  {o.items.map((i, index) => <li key={index}>{itemSummary(i)}{i.note && <span className="text-gold-deep"> — «{i.note}»</span>}</li>)}
                </ul>
                {o.notes && <p className="rounded-xl bg-champagne/30 px-3 py-2 text-sm">📝 {o.notes}</p>}
                {o.scheduledFor && <p className="text-sm font-semibold text-navy">الموعد: {dayAndClock(o.scheduledFor)}</p>}
                {!o.customerVerified && o.customerPhone && (
                  <p className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">
                    الرقم غير مؤكّد: اتصل قبل التحضير <a href={`tel:${o.customerPhone}`} dir="ltr" className="font-bold underline">{localPhone(o.customerPhone)}</a>
                  </p>
                )}
                <BearerControl order={o} businessId={id} team={team} />
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{money(o.total, o.currency)}</span>
                  {o.payment === 'wallet' && <Badge tone="success">مدفوع بالمحفظة</Badge>}
                  <OrderActions orderId={o.id} actions={shopNextStatuses(o)} path={`/merchant/${id}`} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {overview && overview.topProducts.length > 0 && (
        <section>
          <SectionHeader title="الأكثر مبيعاً" />
          <ul className="card divide-y divide-sand/70">
            {overview.topProducts.map((p) => (
              <li key={p.productId} className="flex justify-between p-4 text-sm">
                <span>{p.name}</span>
                <span className="text-muted">{number(p.quantity)} قطعة، {money(p.revenue)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {done.length > 0 && (
        <section>
          <SectionHeader title="آخر الطلبات المنتهية" />
          <ul className="card divide-y divide-sand/70">
            {done.map((o) => (
              <li key={o.id} className="flex items-center justify-between p-4 text-sm">
                <span dir="ltr">{o.number}</span>
                <span className="text-muted">{timeAgo(o.updatedAt)}</span>
                <Badge tone={o.status === 'cancelled' || o.status === 'rejected' ? 'danger' : 'success'}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                <span className="font-semibold">{money(o.total, o.currency)}</span>
                  {o.payment === 'wallet' && <Badge tone="success">مدفوع بالمحفظة</Badge>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section id="settings" className="scroll-mt-6">
        <SectionHeader title="إعدادات النشاط" />
        <SettingsForm business={business} />
      </section>
    </div>
  );
}

/** First screen for a member whose role has no order desk. */
function staffHome(id: string, role: BusinessRole): string {
  const base = `/merchant/${id}`;
  if (roleAllows(role, 'dining.serve')) return `${base}/dining`;
  if (roleAllows(role, 'dining.kitchen')) return `${base}/kitchen`;
  if (roleAllows(role, 'inventory.view')) return `${base}/stock`;
  if (roleAllows(role, 'customers.view')) return `${base}/customers`;
  if (roleAllows(role, 'analytics.view')) return `${base}/reports`;
  return '/merchant';
}
