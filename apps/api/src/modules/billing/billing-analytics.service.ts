import { Inject, Injectable } from '@nestjs/common';
import type { BillingAnalytics, BillingProductStat, MerchantService, PlanId } from '@dari/contracts';
import { sql } from 'drizzle-orm';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { CatalogService } from './catalog.service';

/** `plan:pro`, `service:pos`, `bundle:shop-pack` — one key per sellable product. */
const ITEM = sql.raw(`coalesce('plan:' || p.plan::text, 'service:' || p.service::text, 'bundle:' || p.bundle_id)`);
/**
 * A paid period in force right now. A plan payment counts only while the business is still on
 * that plan (a mid-period switch ends the old one).
 */
const LIVE_AT = (at: string) =>
  sql.raw(`p.amount > 0 and p.period_start <= ${at} and p.period_end > ${at} and (p.plan is null or exists (select 1 from businesses b where b.id = p.business_id and b.plan = p.plan))`);

/**
 * Subscription health from recorded payments only. Trials and gifts (amount 0) never count as
 * revenue; nothing here is estimated or invented.
 */
@Injectable()
export class BillingAnalyticsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly catalog: CatalogService,
  ) {}

  async analytics(): Promise<BillingAnalytics> {
    const [current, churn, trials, revenue, months, products, trialsByService, pending, expiring] = await Promise.all([
      this.db.execute<{ mrr: number; active: number; businesses: number }>(sql`
        select coalesce(sum(p.amount::numeric / p.months), 0)::float8 as mrr,
               count(distinct (p.business_id, ${ITEM}))::int as active,
               count(distinct p.business_id)::int as businesses
        from plan_payments p where ${LIVE_AT('now()')}`),
      this.db.execute<{ before: number; churned: number }>(sql`
        with before as (select distinct p.business_id, ${ITEM} as item from plan_payments p where ${LIVE_AT(`now() - interval '30 days'`)}),
             live as (select distinct p.business_id, ${ITEM} as item from plan_payments p where ${LIVE_AT('now()')})
        select (select count(*) from before)::int as before,
               (select count(*) from before b where not exists (select 1 from live l where l.business_id = b.business_id and l.item = b.item))::int as churned`),
      this.db.execute<{ active: number; ended: number; converted: number }>(sql`
        select (select count(*) from service_trials where ends_at > now())::int as active,
               count(*)::int as ended,
               count(*) filter (where exists (
                 select 1 from plan_payments p where p.business_id = t.business_id and p.amount > 0 and p.created_at >= t.started_at
                   and (p.service = t.service or p.service is null)))::int as converted
        from service_trials t where t.ends_at <= now() and t.ends_at > now() - interval '90 days'`),
      this.db.execute<{ total: number }>(sql`select coalesce(sum(amount), 0)::float8 as total from plan_payments where created_at > now() - interval '30 days'`),
      this.db.execute<{ month: string; revenue: number }>(sql`
        select to_char(m, 'YYYY-MM') as month, coalesce(sum(p.amount), 0)::float8 as revenue
        from generate_series(date_trunc('month', now() at time zone 'Asia/Damascus') - interval '11 months', date_trunc('month', now() at time zone 'Asia/Damascus'), interval '1 month') m
        left join plan_payments p on date_trunc('month', p.created_at at time zone 'Asia/Damascus') = m
        group by m order by m`),
      this.db.execute<{ item: string; active: number; mrr: number; revenue90d: number }>(sql`
        select ${ITEM} as item,
               count(distinct p.business_id) filter (where ${LIVE_AT('now()')})::int as active,
               coalesce(sum(p.amount::numeric / p.months) filter (where ${LIVE_AT('now()')}), 0)::float8 as mrr,
               coalesce(sum(p.amount) filter (where p.created_at > now() - interval '90 days'), 0)::float8 as "revenue90d"
        from plan_payments p group by 1`),
      this.db.execute<{ service: string; n: number }>(sql`select service::text, count(*)::int as n from service_trials where ends_at > now() group by 1`),
      this.db.execute<{ n: number }>(sql`select count(*)::int as n from subscription_requests where status = 'pending'`),
      this.db.execute<{ n: number }>(sql`
        select count(*)::int as n from (
          select p.business_id, ${ITEM} as item, max(p.period_end) as ends from plan_payments p where p.amount > 0 group by 1, 2
        ) x where x.ends > now() and x.ends <= now() + interval '7 days'`),
    ]);

    const catalog = await this.catalog.get();
    const trialMap = new Map(trialsByService.rows.map((r) => [`service:${r.service}`, r.n]));
    const byProduct = new Map<string, BillingProductStat>();
    for (const r of products.rows) {
      byProduct.set(r.item, { product: r.item, label: this.label(catalog, r.item), activePaid: r.active, activeTrials: trialMap.get(r.item) ?? 0, mrr: Math.round(r.mrr), revenue90d: r.revenue90d });
    }
    for (const [item, n] of trialMap) {
      if (!byProduct.has(item)) byProduct.set(item, { product: item, label: this.label(catalog, item), activePaid: 0, activeTrials: n, mrr: 0, revenue90d: 0 });
    }

    const now = current.rows[0]!;
    const c = churn.rows[0]!;
    const t = trials.rows[0]!;
    const mrr = Math.round(now.mrr);
    return {
      mrr,
      arr: mrr * 12,
      activePaid: now.active,
      activeTrials: t.active,
      payingBusinesses: now.businesses,
      churn30d: c.before ? c.churned / c.before : 0,
      churned30d: c.churned,
      trialConversion: t.ended ? t.converted / t.ended : 0,
      trialsEnded90d: t.ended,
      revenue30d: revenue.rows[0]!.total,
      arpa: now.businesses ? Math.round(mrr / now.businesses) : 0,
      pendingRequests: pending.rows[0]!.n,
      expiringIn7d: expiring.rows[0]!.n,
      byMonth: months.rows,
      byProduct: [...byProduct.values()].sort((a, b) => b.mrr - a.mrr || b.revenue90d - a.revenue90d || b.activeTrials - a.activeTrials),
    };
  }

  private label(catalog: Awaited<ReturnType<CatalogService['get']>>, item: string): string {
    const [kind, id] = item.split(':') as [string, string];
    return this.catalog.label(catalog, kind === 'plan' ? { plan: id as PlanId } : kind === 'service' ? { service: id as MerchantService } : { bundleId: id });
  }
}
