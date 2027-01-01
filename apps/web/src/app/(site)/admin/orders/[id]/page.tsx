import { type AdminOrderDetail, ORDER_PAYMENT_LABEL, type OrderPayment } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CancelOrderForm, CompensateForm, NoteForm, ReassignForm } from '@/components/admin/ops-forms';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { DELIVERY_STATUS_LABEL, lira, localPhone, money, ORDER_STATUS_LABEL } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'تفاصيل الطلب' };

const when = (iso: string) => new Date(iso).toLocaleString('ar-SY', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Damascus' });

function Box({ title, children, tone }: { title: string; children: ReactNode; tone?: 'danger' }) {
  return (
    <section className={`card flex flex-col gap-3 p-4 ${tone === 'danger' ? 'ring-1 ring-danger/30' : ''}`}>
      <h2 className="font-bold text-navy">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-end font-semibold">{children}</span>
    </div>
  );
}

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission(`/admin/orders/${id}`, 'orders.view');
  const o = await api<AdminOrderDetail>(`/admin/orders/${id}`);
  const tel = (phone: string) => `tel:${phone}`;

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="مسار الصفحة" className="text-sm text-muted">
        <Link href="/admin" className="hover:text-navy">الإدارة</Link> › <Link href="/admin/orders" className="hover:text-navy">الطلبات</Link> › <span dir="ltr">{o.number}</span>
      </nav>
      <PageHeader title={`الطلب ${o.number}`} subtitle={`${o.business.name} · ${when(o.createdAt)}`}>
        <Badge tone={o.delayed ? 'danger' : 'gold'}>{o.delayed ? `متأخر ${o.minutes} د` : ORDER_STATUS_LABEL[o.status]}</Badge>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Box title="المنتجات">
            <ul className="divide-y divide-sand/60 text-sm">
              {o.items.map((i, n) => (
                <li key={n} className="flex items-start gap-3 py-2">
                  <span className="font-bold tabular-nums">{i.quantity}×</span>
                  <span className="flex-1">
                    {i.name}
                    {i.details && <span className="block text-xs text-muted">{i.details}</span>}
                  </span>
                  <span className="tabular-nums">{money(i.total)}</span>
                </li>
              ))}
            </ul>
            {o.notes && <p className="rounded-xl bg-ivory p-3 text-sm">ملاحظة العميل: {o.notes}</p>}
          </Box>

          <Box title="المسار">
            <ol className="flex flex-col gap-3 border-s-2 border-sand ps-4 text-sm">
              {o.history.map((h, n) => (
                <li key={n} className="relative">
                  <span className="absolute -start-[1.4rem] top-1 size-3 rounded-full bg-gold ring-4 ring-white" aria-hidden />
                  <span className="font-semibold">{ORDER_STATUS_LABEL[h.to]}</span>
                  <span className="text-muted"> · {when(h.at)}{h.by ? ` · ${h.by}` : ''}</span>
                  {h.reason && <span className="block text-xs text-danger">{h.reason}</span>}
                </li>
              ))}
            </ol>
          </Box>

          <Box title="حركة الأموال">
            {o.money.length ? (
              <table className="w-full text-sm">
                <tbody className="divide-y divide-sand/60">
                  {o.money.map((m, n) => (
                    <tr key={n}>
                      <td className="py-1.5 text-muted">{when(m.at)}</td>
                      <td className="py-1.5">{m.account}</td>
                      <td className="py-1.5 text-muted">{m.memo}</td>
                      <td className={`py-1.5 text-end font-semibold tabular-nums ${m.amount < 0 ? 'text-danger' : 'text-success'}`} dir="ltr">
                        {m.amount > 0 ? '+' : ''}
                        {lira(m.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-sm text-muted">{o.payment === 'cash' ? 'طلب نقدي: تُسجَّل العمولة على محفظة المتجر عند التسليم.' : 'لا حركات بعد.'}</p>
            )}
          </Box>

          <Box title="ملاحظات الفريق">
            {o.staffNotes.map((n) => (
              <p key={n.id} className="rounded-xl bg-ivory p-3 text-sm">
                {n.body}
                <span className="mt-1 block text-xs text-muted">{n.author && (n.author.name ?? localPhone(n.author.phone))} · {when(n.createdAt)}</span>
              </p>
            ))}
            <NoteForm entityType="order" entityId={o.id} path={`/admin/orders/${o.id}`} />
          </Box>
        </div>

        <div className="flex flex-col gap-4">
          <Box title="المبلغ">
            <Row label="المنتجات">{money(o.subtotal)}</Row>
            <Row label="التوصيل">{money(o.deliveryFee)}</Row>
            {o.discount > 0 && <Row label="الخصم">−{money(o.discount)}</Row>}
            <Row label="الإجمالي">{money(o.total)}</Row>
            <Row label="الدفع">{ORDER_PAYMENT_LABEL[o.payment as OrderPayment] ?? o.payment}</Row>
            <hr className="border-sand" />
            <Row label="عمولة داري">{money(o.commission)}</Row>
            <Row label="صافي المتجر">{o.merchantNet ? money(o.merchantNet) : '—'}</Row>
            {o.delivery && <Row label="أجرة المندوب">{money(o.delivery.fee)}</Row>}
          </Box>

          <Box title="الأطراف">
            <Row label="العميل">
              <Link href={`/admin/customers/${o.customer.id}`} className="hover:text-gold-deep">{o.customer.name ?? '—'}</Link>{' '}
              <a href={tel(o.customer.phone)} dir="ltr" className="text-gold-deep">{o.customer.phone}</a>
            </Row>
            <Row label="المتجر">
              {o.business.name} {o.businessPhone && <a href={tel(o.businessPhone)} dir="ltr" className="text-gold-deep">{localPhone(o.businessPhone)}</a>}
            </Row>
            {o.delivery && (
              <Row label={`المندوب (${DELIVERY_STATUS_LABEL[o.delivery.status as keyof typeof DELIVERY_STATUS_LABEL] ?? o.delivery.status})`}>
                {o.delivery.courier ? (
                  <>
                    {o.delivery.courier.name ?? ''} <a href={tel(o.delivery.courier.phone)} dir="ltr" className="text-gold-deep">{o.delivery.courier.phone}</a>
                  </>
                ) : (
                  'بانتظار مندوب'
                )}
              </Row>
            )}
            {o.address?.text && <Row label="العنوان">{o.address.text}</Row>}
            <Link href={`/admin/support?q=${encodeURIComponent(o.number)}`} className="text-sm font-semibold text-gold-deep">تذاكر الدعم عن هذا الطلب ‹</Link>
          </Box>

          {o.can.reassign && (
            <Box title="إعادة إسناد التوصيل">
              <ReassignForm id={o.id} />
            </Box>
          )}
          {o.can.compensate && (
            <Box title="تعويض العميل">
              <CompensateForm id={o.id} max={o.total} />
            </Box>
          )}
          {o.can.cancel && (
            <Box title="إلغاء الطلب" tone="danger">
              <CancelOrderForm id={o.id} />
            </Box>
          )}
        </div>
      </div>
    </div>
  );
}
