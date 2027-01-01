import { ADMIN_ORDER_FILTER_LABEL, ADMIN_ORDER_FILTERS, type AdminOrderFilter, type AdminOrderRow, ORDER_PAYMENT_LABEL, type Page } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, money, ORDER_STATUS_LABEL } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'الطلبات' };

interface Params {
  filter?: string;
  q?: string;
  from?: string;
  to?: string;
  payment?: string;
  businessId?: string;
  customerId?: string;
  cursor?: string;
}

const ago = (m: number) => (m < 60 ? `${m} د` : m < 1440 ? `${Math.floor(m / 60)} س` : `${Math.floor(m / 1440)} يوم`);

export default async function AdminOrders({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePermission('/admin/orders', 'orders.view');
  const p = await searchParams;
  const filter: AdminOrderFilter = (ADMIN_ORDER_FILTERS as readonly string[]).includes(p.filter ?? '') ? (p.filter as AdminOrderFilter) : p.from || p.businessId || p.customerId ? 'all' : 'active';
  const page = await api<Page<AdminOrderRow>>('/admin/orders', {
    query: { filter, q: p.q, from: p.from, to: p.to, payment: p.payment, businessId: p.businessId, customerId: p.customerId, cursor: p.cursor, limit: 50 },
  });
  const keep = (extra: Record<string, string | undefined>) => {
    const s = new URLSearchParams();
    for (const [k, v] of Object.entries({ filter, q: p.q, from: p.from, to: p.to, payment: p.payment, businessId: p.businessId, customerId: p.customerId, ...extra })) if (v) s.set(k, v);
    return `/admin/orders?${s}`;
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="الطلبات" subtitle="ابحث عن أي طلب، تابع مساره وأمواله، وتدخّل عند الحاجة" />

      <nav aria-label="تصفية الطلبات" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {ADMIN_ORDER_FILTERS.map((f) => (
          <Link
            key={f}
            href={keep({ filter: f, cursor: undefined })}
            aria-current={f === filter ? 'true' : undefined}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold ${f === filter ? 'bg-navy text-ivory' : 'bg-white ring-1 ring-sand hover:ring-gold'} ${f === 'delayed' && f !== filter ? 'text-danger' : ''}`}
          >
            {ADMIN_ORDER_FILTER_LABEL[f]}
          </Link>
        ))}
      </nav>

      <form action="/admin/orders" className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] sm:items-end">
        <input type="hidden" name="filter" value={filter} />
        {p.businessId && <input type="hidden" name="businessId" value={p.businessId} />}
        {p.customerId && <input type="hidden" name="customerId" value={p.customerId} />}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          بحث
          <input name="q" defaultValue={p.q} placeholder="رقم الطلب، المتجر، اسم أو جوال العميل" className="h-10 rounded-xl border border-sand bg-white px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          من
          <input type="date" name="from" defaultValue={p.from} className="h-10 rounded-xl border border-sand bg-white px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          إلى
          <input type="date" name="to" defaultValue={p.to} className="h-10 rounded-xl border border-sand bg-white px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          الدفع
          <select name="payment" defaultValue={p.payment ?? ''} className="h-10 rounded-xl border border-sand bg-white px-3 font-normal">
            <option value="">الكل</option>
            <option value="cash">{ORDER_PAYMENT_LABEL.cash}</option>
            <option value="wallet">{ORDER_PAYMENT_LABEL.wallet}</option>
          </select>
        </label>
        <button type="submit" className="h-10 rounded-full bg-navy px-5 font-semibold text-ivory">
          عرض
        </button>
      </form>

      {(p.businessId || p.customerId) && (
        <p className="text-sm text-muted">
          تعرض طلبات {p.businessId ? 'متجر واحد' : 'عميل واحد'} فقط. <Link href={`/admin/orders?filter=${filter}`} className="font-semibold text-gold-deep underline">عرض الكل</Link>
        </p>
      )}

      {page.items.length === 0 ? (
        <EmptyState title="لا طلبات هنا" hint="غيّر التصفية أو الفترة" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-ivory/70 text-right text-xs text-muted">
              <tr>
                <th className="p-3 font-semibold">الطلب</th>
                <th className="p-3 font-semibold">الحالة</th>
                <th className="p-3 font-semibold">المتجر</th>
                <th className="p-3 font-semibold">العميل</th>
                <th className="p-3 font-semibold">المندوب</th>
                <th className="p-3 font-semibold">الدفع</th>
                <th className="p-3 font-semibold">الإجمالي</th>
                <th className="p-3 font-semibold">العمولة</th>
                <th className="p-3 font-semibold">منذ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand/60">
              {page.items.map((o) => (
                <tr key={o.id} className={`hover:bg-ivory/60 ${o.delayed ? 'bg-danger/5' : ''}`}>
                  <td className="p-3">
                    <Link href={`/admin/orders/${o.id}`} className="font-bold text-navy hover:text-gold-deep" dir="ltr">
                      {o.number}
                    </Link>
                  </td>
                  <td className="p-3">
                    <Badge tone={o.delayed ? 'danger' : ['delivered', 'picked_up'].includes(o.status) ? 'success' : ['cancelled', 'rejected'].includes(o.status) ? 'neutral' : 'gold'}>
                      {o.delayed ? `متأخر · ${ORDER_STATUS_LABEL[o.status]}` : ORDER_STATUS_LABEL[o.status]}
                    </Badge>
                  </td>
                  <td className="p-3">{o.business.name}</td>
                  <td className="p-3">
                    <Link href={`/admin/customers/${o.customer.id}`} className="hover:text-gold-deep">
                      {o.customer.name ?? localPhone(o.customer.phone)}
                    </Link>
                  </td>
                  <td className="p-3 text-muted">{o.courier ?? (o.fulfillment === 'pickup' ? 'استلام' : '—')}</td>
                  <td className="p-3 text-muted">{o.payment === 'wallet' ? 'محفظة' : 'نقداً'}</td>
                  <td className="p-3 font-semibold tabular-nums">{money(o.total)}</td>
                  <td className="p-3 tabular-nums text-muted">{o.commission ? money(o.commission) : '—'}</td>
                  <td className="p-3 text-muted">{ago(o.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        {p.cursor ? <Link href={keep({ cursor: undefined })} className="text-sm font-semibold text-gold-deep">« الأحدث</Link> : <span />}
        {page.nextCursor && (
          <Link href={keep({ cursor: page.nextCursor })} className="rounded-full bg-white px-4 py-2 text-sm font-semibold ring-1 ring-sand hover:ring-gold">
            الأقدم ‹
          </Link>
        )}
      </div>
    </div>
  );
}
