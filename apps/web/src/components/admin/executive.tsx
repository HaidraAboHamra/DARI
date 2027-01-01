import { type ExecutiveOverview, type PlatformPermission, VERTICAL_LABEL } from '@dari/contracts';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { countText, localPhone, money, number } from '@/lib/format';
import { BarChart, Delta, ShareBars } from './charts';

function Kpi({ label, value, now, before, href, upIsGood, hint }: { label: string; value: ReactNode; now: number; before: number; href?: string; upIsGood?: boolean; hint?: string }) {
  const body = (
    <>
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="font-display text-2xl font-bold tabular-nums text-navy">{value}</span>
      <span className="flex items-center gap-2">
        <Delta now={now} before={before} upIsGood={upIsGood} />
        {hint && <span className="truncate text-xs text-muted">{hint}</span>}
      </span>
    </>
  );
  const cls = 'card flex flex-col gap-1 p-4';
  return href ? (
    <Link href={href} className={`${cls} transition hover:ring-1 hover:ring-gold`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** A way in when there is one, plain text otherwise. */
function Go({ href, className, children }: { href: string | undefined; className: string; children: ReactNode }) {
  return href ? <Link href={href} className={`${className} hover:text-gold-deep`}>{children}</Link> : <span className={className}>{children}</span>;
}

const short = (d: string) => d.slice(5).replace('-', '/');

/**
 * The executive dashboard: the period's numbers against the period before, then where they came
 * from. A number leads to its details only for those who may open them.
 */
export function Executive({ d, can }: { d: ExecutiveOverview; can: (p: PlatformPermission) => boolean }) {
  const to = (need: PlatformPermission, href: string) => (can(need) ? href : undefined);
  const c = d.current;
  const p = d.previous;
  const span = `from=${d.from}&to=${d.to}`;
  const cancelRate = (k: typeof c) => (k.orders ? Math.round((k.cancelled / k.orders) * 100) : 0);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">
        {d.from} ← {d.to} · مقارنة بـ {d.previousFrom} ← {d.previousTo}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="دخل داري" value={money(c.revenue.total)} now={c.revenue.total} before={p.revenue.total} href={`/admin/reports?${span}`} hint={`طلبات ${money(c.revenue.orders)}`} />
        <Kpi label="قيمة الطلبات المكتملة" value={money(c.gmv)} now={c.gmv} before={p.gmv} href={to('orders.view', `/admin/orders?filter=completed&${span}`)} />
        <Kpi label="الطلبات" value={number(c.orders)} now={c.orders} before={p.orders} href={to('orders.view', `/admin/orders?filter=all&${span}`)} hint={`${number(c.completed)} مكتملة`} />
        <Kpi label="نسبة الإلغاء" value={`${cancelRate(c)}%`} now={cancelRate(c)} before={cancelRate(p)} upIsGood={false} href={to('orders.view', `/admin/orders?filter=cancelled&${span}`)} hint={`${number(c.cancelled)} طلب`} />
        <Kpi label="متوسط قيمة الطلب" value={money(c.aov)} now={c.aov} before={p.aov} />
        <Kpi
          label="متوسط زمن التوصيل"
          value={c.avgDeliveryMinutes === null ? '—' : `${c.avgDeliveryMinutes} د`}
          now={c.avgDeliveryMinutes ?? 0}
          before={p.avgDeliveryMinutes ?? 0}
          upIsGood={false}
        />
        <Kpi label="مشاوير مكتملة" value={number(c.ridesCompleted)} now={c.ridesCompleted} before={p.ridesCompleted} href={to('rides.view', '/admin/rides')} hint={`${number(c.ridesCancelled)} ملغى`} />
        <Kpi label="أجور المشاوير" value={money(c.rideGmv)} now={c.rideGmv} before={p.rideGmv} hint={`عمولة ${money(c.revenue.rides)}`} />
        <Kpi label="عملاء نشطون" value={number(c.activeCustomers)} now={c.activeCustomers} before={p.activeCustomers} href={to('users.view', '/admin/customers')} />
        <Kpi label="عملاء جدد" value={number(c.newCustomers)} now={c.newCustomers} before={p.newCustomers} href={to('users.view', '/admin/customers')} />
        <Kpi label="نسبة العودة" value={`${Math.round(c.repeatRate * 100)}%`} now={Math.round(c.repeatRate * 100)} before={Math.round(p.repeatRate * 100)} hint="طلبوا أكثر من مرة" />
        <Kpi label="تجار باعوا" value={number(c.activeMerchants)} now={c.activeMerchants} before={p.activeMerchants} href={to('businesses.view', '/admin/merchants')} hint={`اشتراكات ${money(c.revenue.subscriptions)}`} />
      </div>

      {d.now && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl bg-navy px-5 py-3 text-ivory">
          <span className="flex items-center gap-2 font-bold">
            <span className="size-2 animate-pulse rounded-full bg-success" aria-hidden /> الآن
          </span>
          <span>سائقون متصلون: {number(d.now.driversOnline)}</span>
          <span>مشاوير جارية: {number(d.now.ridesActive)}</span>
          <span>طلبات قيد التنفيذ: {number(d.now.ordersActive)}</span>
          {(can('orders.view') || can('rides.view')) && (
            <Link href="/admin/live" className="ms-auto inline-flex min-h-10 items-center font-semibold text-champagne">مركز العمليات ‹</Link>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="card p-4">
          <BarChart label="الطلبات" data={d.series.map((s) => ({ label: short(s.day), value: s.orders }))} />
        </div>
        <div className="card p-4">
          <BarChart label="قيمة المبيعات" kind="money" data={d.series.map((s) => ({ label: short(s.day), value: s.gmv }))} />
        </div>
        <div className="card p-4">
          <BarChart label="دخل داري (عمولات)" kind="money" data={d.series.map((s) => ({ label: short(s.day), value: s.revenue }))} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <section className="card flex flex-col gap-3 p-4">
          <h3 className="font-bold text-navy">المبيعات حسب القطاع</h3>
          {d.byVertical.length ? <ShareBars kind="money" rows={d.byVertical.map((v) => ({ label: `${VERTICAL_LABEL[v.vertical]}، ${countText(v.orders, 'order')}`, value: v.gmv }))} /> : <p className="text-sm text-muted">لا طلبات في هذه الفترة</p>}
        </section>
        <section className="card flex flex-col gap-3 p-4">
          <h3 className="font-bold text-navy">أفضل التجار</h3>
          {d.topMerchants.length ? (
            <ol className="flex flex-col divide-y divide-sand/60 text-sm">
              {d.topMerchants.map((m, i) => (
                <li key={m.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-5 text-muted tabular-nums">{i + 1}</span>
                  <Go href={to('orders.view', `/admin/orders?filter=completed&businessId=${m.id}&${span}`)} className="min-h-10 content-center truncate font-semibold">
                    {m.name}
                  </Go>
                  <span className="ms-auto tabular-nums">{money(m.gmv)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">لا مبيعات مكتملة بعد</p>
          )}
        </section>
        <section className="card flex flex-col gap-3 p-4">
          <h3 className="font-bold text-navy">أنشط السائقين</h3>
          {d.topDrivers.length ? (
            <ol className="flex flex-col divide-y divide-sand/60 text-sm">
              {d.topDrivers.map((x, i) => (
                <li key={x.id} className="flex items-center gap-2 py-1.5">
                  <span className="w-5 text-muted tabular-nums">{i + 1}</span>
                  <Go href={to('users.view', `/admin/customers/${x.id}`)} className="min-h-10 content-center truncate font-semibold">
                    {x.name ?? (x.phone ? localPhone(x.phone) : 'سائق')}
                  </Go>
                  <span className="ms-auto text-muted">{countText(x.rides, 'ride')}</span>
                  {x.rating !== null && <span className="tabular-nums">★ {x.rating}</span>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">لا مشاوير مكتملة بعد</p>
          )}
        </section>
      </div>

      {d.cancellations.length > 0 && (
        <section className="card flex flex-col gap-3 p-4">
          <h3 className="font-bold text-navy">لماذا أُلغيت الطلبات؟</h3>
          <ShareBars rows={d.cancellations.map((x) => ({ label: x.reason, value: x.count }))} />
        </section>
      )}
    </div>
  );
}
