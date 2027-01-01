import { type AdminCustomer, DRIVER_STATUS_LABEL, type DriverStatus, PLATFORM_ROLE_LABEL, RIDE_STATUS_LABEL, type RideStatus, SUPPORT_STATUS_LABEL } from '@dari/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ConfirmPhoneButton, NoteForm, ReactivateButton, RecoveryCodeButton, SignOutButton, SuspendForm } from '@/components/admin/ops-forms';
import { Badge, PageHeader, Stat } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { localPhone, money, number, ORDER_STATUS_LABEL, timeAgo } from '@/lib/format';
import { requirePermission } from '@/lib/guards';

export const metadata: Metadata = { title: 'ملف العميل' };

function Box({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="card flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold text-navy">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { can, user } = await requirePermission(`/admin/customers/${id}`, 'users.view');
  const c = await api<AdminCustomer>(`/admin/customers/${id}`);
  const manage = can('customers.manage') && user.id !== c.id;

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="مسار الصفحة" className="text-sm text-muted">
        <Link href="/admin" className="hover:text-navy">الإدارة</Link> › <Link href="/admin/customers" className="hover:text-navy">العملاء</Link> › {c.name ?? localPhone(c.phone)}
      </nav>
      <PageHeader title={c.name ?? 'بدون اسم'} subtitle={`${PLATFORM_ROLE_LABEL[c.role]} · انضم ${timeAgo(c.createdAt)}${c.lastSeenAt ? ` · آخر ظهور ${timeAgo(c.lastSeenAt)}` : ''}`}>
        <div className="flex items-center gap-2">
          <a href={`tel:${c.phone}`} dir="ltr" className="rounded-full bg-white px-4 py-2 font-semibold ring-1 ring-sand hover:ring-gold">{c.phone}</a>
          {c.suspendedAt && <Badge tone="danger">موقوف</Badge>}
        </div>
      </PageHeader>

      {c.flags.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="تنبيهات">
          {c.flags.map((f) => (
            <li key={f} className="rounded-full bg-danger/10 px-3 py-1 text-sm font-semibold text-danger">⚠ {f}</li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="رصيد المحفظة" value={money(c.walletBalance)} />
        <Stat label="إجمالي الإنفاق" value={money(c.stats.spent)} hint="طلبات ومشاوير مكتملة" />
        <Stat label="الطلبات" value={number(c.stats.orders)} hint={`${number(c.stats.completedOrders)} مكتمل، ${number(c.stats.cancelledOrders)} ملغى`} />
        <Stat label="المشاوير" value={number(c.stats.rides)} hint={`${number(c.stats.ridesCompleted)} مكتمل، ${number(c.stats.ridesCancelled)} ألغاه`} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Box title="آخر الطلبات" action={c.stats.orders > 10 ? <Link href={`/admin/orders?filter=all&customerId=${c.id}`} className="text-sm font-semibold text-gold-deep">الكل ‹</Link> : undefined}>
            {c.recentOrders.length ? (
              <ul className="divide-y divide-sand/60 text-sm">
                {c.recentOrders.map((o) => (
                  <li key={o.id} className="flex items-center gap-3 py-2">
                    <Link href={`/admin/orders/${o.id}`} className="font-semibold hover:text-gold-deep" dir="ltr">{o.number}</Link>
                    <span className="text-muted">{o.business.name}</span>
                    <span className="ms-auto text-muted">{ORDER_STATUS_LABEL[o.status]}</span>
                    <span className="tabular-nums">{money(o.total)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">لا طلبات</p>
            )}
          </Box>
          <Box title="آخر المشاوير">
            {c.recentRides.length ? (
              <ul className="divide-y divide-sand/60 text-sm">
                {c.recentRides.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 py-2">
                    <span>{r.pickup} ← {r.dropoff}</span>
                    <span className="ms-auto text-muted">{RIDE_STATUS_LABEL[r.status as RideStatus] ?? r.status}</span>
                    <span className="tabular-nums">{money(r.fare)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">لا مشاوير</p>
            )}
          </Box>
          <Box title="تذاكر الدعم">
            {c.tickets.length ? (
              <ul className="divide-y divide-sand/60 text-sm">
                {c.tickets.map((t) => (
                  <li key={t.id} className="flex items-center gap-3 py-2">
                    <Link href={`/admin/support/${t.id}`} className="font-semibold hover:text-gold-deep">#{t.number} {t.subject}</Link>
                    <span className="ms-auto text-muted">{SUPPORT_STATUS_LABEL[t.status]}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">لا تذاكر</p>
            )}
          </Box>
          <Box title="ملاحظات الفريق">
            {c.staffNotes.map((n) => (
              <p key={n.id} className="rounded-xl bg-ivory p-3 text-sm">
                {n.body}
                <span className="mt-1 block text-xs text-muted">{n.author && (n.author.name ?? localPhone(n.author.phone))} · {timeAgo(n.createdAt)}</span>
              </p>
            ))}
            <NoteForm entityType="user" entityId={c.id} path={`/admin/customers/${c.id}`} />
          </Box>
        </div>

        <div className="flex flex-col gap-4">
          {c.driver && (
            <Box title="حساب السائق" action={<Link href="/admin/rides" className="text-sm font-semibold text-gold-deep">السائقون ‹</Link>}>
              <p className="text-sm">
                {DRIVER_STATUS_LABEL[c.driver.status as DriverStatus] ?? c.driver.status} · <span dir="ltr">{c.driver.plate}</span>
                {c.driver.rating !== null && ` · ★ ${c.driver.rating}`}
              </p>
            </Box>
          )}
          {c.businesses.length > 0 && (
            <Box title="المنشآت">
              <ul className="text-sm">
                {c.businesses.map((b) => (
                  <li key={b.id} className="flex justify-between py-1">
                    <Link href={`/admin/orders?filter=all&businessId=${b.id}`} className="font-semibold hover:text-gold-deep">{b.name}</Link>
                    <span className="text-muted">{b.role}</span>
                  </li>
                ))}
              </ul>
            </Box>
          )}
          <Box title="الدخول إلى الحساب" action={c.phoneVerified ? <Badge tone="success">رقم مؤكّد</Badge> : <Badge tone="gold">رقم غير مؤكّد</Badge>}>
            <p className="text-sm text-muted">{c.hasPassword ? 'له كلمة سر.' : 'بلا كلمة سر بعد.'}{!c.phoneVerified && ' لا تعطه صلاحية قبل تأكيد رقمه.'}</p>
            {manage && <RecoveryCodeButton id={c.id} />}
            {manage && !c.phoneVerified && <ConfirmPhoneButton id={c.id} />}
          </Box>
          <Box title="الأجهزة والجلسات">
            {c.sessions.length ? (
              <ul className="flex flex-col gap-2 text-sm">
                {c.sessions.map((s) => (
                  <li key={s.id} className="flex flex-col">
                    <span className="font-semibold">{s.device ?? 'جهاز غير معروف'} {s.active ? <Badge tone="success">فعّالة</Badge> : <Badge>منتهية</Badge>}</span>
                    <span className="text-xs text-muted" dir="ltr">{s.ip ?? ''}</span>
                    <span className="text-xs text-muted">دخل {timeAgo(s.createdAt)} · آخر استخدام {timeAgo(s.lastUsedAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">لا جلسات</p>
            )}
            {manage && <SignOutButton id={c.id} />}
          </Box>
          {manage && (
            <Box title={c.suspendedAt ? 'الحساب موقوف' : 'إيقاف الحساب'}>
              {c.suspendedAt ? (
                <>
                  <p className="text-sm">منذ {timeAgo(c.suspendedAt)}: {c.suspendReason}</p>
                  <ReactivateButton id={c.id} />
                </>
              ) : (
                <SuspendForm id={c.id} />
              )}
            </Box>
          )}
          {can('wallet.manage') && (
            <Link href="/admin/wallet" className="text-sm font-semibold text-gold-deep">تعديل رصيده من صفحة المحافظ ‹</Link>
          )}
        </div>
      </div>
    </div>
  );
}
