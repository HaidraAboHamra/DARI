import { Inject, Injectable } from '@nestjs/common';
import { effectivePlan, MERCHANT_SERVICE_INFO, MERCHANT_SERVICES, type MerchantService, type MerchantServiceStatus, PLAN_SERVICES, type PlanLimits, PLANS, type Subscription, cheapestPlanWith } from '@dari/contracts';
import { and, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import {
  bookableResources,
  businessAddons,
  businessBundles,
  businesses,
  businessMembers,
  businessServiceSwitches,
  products,
  serviceTrials,
  subscriptionRequests,
} from '../../infrastructure/database/schema';

type CountedLimit = 'maxProducts' | 'maxMembers' | 'maxResources';

const LIMIT_LABEL: Record<CountedLimit, string> = {
  maxProducts: 'عدد المنتجات',
  maxMembers: 'عدد الموظفين',
  maxResources: 'عدد الموارد القابلة للحجز',
};

/** Plan limits (financial doc §6.2): free is useful, growth is what upgrades. */
@Injectable()
export class PlansService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async limitsFor(businessId: string, db: DbExecutor = this.db): Promise<PlanLimits> {
    const [row] = await db
      .select({ plan: businesses.plan, expiresAt: businesses.planExpiresAt })
      .from(businesses)
      .where(eq(businesses.id, businessId));
    if (!row) throw new NotFoundError('النشاط التجاري');
    return effectivePlan(row.plan, row.expiresAt);
  }

  async assertCapacity(businessId: string, limit: CountedLimit, db: DbExecutor = this.db): Promise<void> {
    const plan = await this.limitsFor(businessId, db);
    const used = (await this.usage(businessId, db))[limitKey(limit)];
    if (used >= plan[limit]) {
      throw new ConflictError(`وصلت للحد الأقصى في باقة «${plan.nameAr}» (${LIMIT_LABEL[limit]}: ${plan[limit]}). رقِّ الباقة للمتابعة.`, 'PLAN_LIMIT', {
        limit,
        max: plan[limit],
      });
    }
  }

  /**
   * The entitlement engine: the state of every service for one business. Strongest first —
   * Dari's off switch, Dari's grant, the plan, a bundle, an add-on, a free trial. Every paid
   * feature in the API is gated through here (assertService), never by the client.
   */
  async serviceStatus(businessId: string, db: DbExecutor = this.db): Promise<MerchantServiceStatus[]> {
    const [business] = await db.select({ plan: businesses.plan, expiresAt: businesses.planExpiresAt }).from(businesses).where(eq(businesses.id, businessId));
    if (!business) throw new NotFoundError('النشاط التجاري');
    const plan = effectivePlan(business.plan, business.expiresAt);
    const [addons, switches, bundles, trials, pending] = await Promise.all([
      db.select({ service: businessAddons.service, expiresAt: businessAddons.expiresAt }).from(businessAddons).where(eq(businessAddons.businessId, businessId)),
      db
        .select({ service: businessServiceSwitches.service, enabled: businessServiceSwitches.enabled, expiresAt: businessServiceSwitches.expiresAt })
        .from(businessServiceSwitches)
        .where(and(eq(businessServiceSwitches.businessId, businessId), or(isNull(businessServiceSwitches.expiresAt), gt(businessServiceSwitches.expiresAt, sql`now()`)))),
      db
        .select({ bundleId: businessBundles.bundleId, services: businessBundles.services, expiresAt: businessBundles.expiresAt })
        .from(businessBundles)
        .where(and(eq(businessBundles.businessId, businessId), gt(businessBundles.expiresAt, sql`now()`))),
      db.select({ service: serviceTrials.service, endsAt: serviceTrials.endsAt }).from(serviceTrials).where(eq(serviceTrials.businessId, businessId)),
      db
        .select({ service: subscriptionRequests.service })
        .from(subscriptionRequests)
        .where(and(eq(subscriptionRequests.businessId, businessId), eq(subscriptionRequests.status, 'pending'), isNotNull(subscriptionRequests.service))),
    ]);
    const now = Date.now();
    const addon = new Map(addons.map((a) => [a.service, a.expiresAt]));
    const switched = new Map(switches.map((s) => [s.service, s]));
    const trial = new Map(trials.map((t) => [t.service, t.endsAt]));
    const pendingSet = new Set(pending.map((p) => p.service));
    const bundleFor = (service: MerchantService) =>
      bundles.filter((b) => b.services.includes(service)).sort((a, b) => b.expiresAt.getTime() - a.expiresAt.getTime())[0];

    return MERCHANT_SERVICES.map((service): MerchantServiceStatus => {
      const sw = switched.get(service);
      const addonEnd = addon.get(service);
      const trialEnd = trial.get(service);
      const bundle = bundleFor(service);
      const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

      // What the business has on its own (plan, bundle, add-on, trial), before Dari's switch.
      let natural: Pick<MerchantServiceStatus, 'source' | 'state' | 'expiresAt' | 'bundleId'> | null = null;
      if (PLAN_SERVICES[plan.id].includes(service)) natural = { source: 'plan', state: 'included', expiresAt: iso(business.expiresAt), bundleId: null };
      else if (bundle) natural = { source: 'bundle', state: 'bundle', expiresAt: iso(bundle.expiresAt), bundleId: bundle.bundleId };
      else if (addonEnd && addonEnd.getTime() > now) natural = { source: 'addon', state: 'active', expiresAt: iso(addonEnd), bundleId: null };
      else if (trialEnd && trialEnd.getTime() > now) natural = { source: 'trial', state: 'trial', expiresAt: iso(trialEnd), bundleId: null };

      let view: Pick<MerchantServiceStatus, 'source' | 'state' | 'expiresAt' | 'bundleId'>;
      if (sw?.enabled === false) view = { source: null, state: 'suspended', expiresAt: iso(sw.expiresAt), bundleId: null };
      else if (natural) view = natural;
      else if (sw?.enabled === true) view = { source: 'admin', state: 'granted', expiresAt: iso(sw.expiresAt), bundleId: null };
      else if (pendingSet.has(service)) view = { source: null, state: 'pending_payment', expiresAt: null, bundleId: null };
      else if (addonEnd || trialEnd) view = { source: null, state: 'expired', expiresAt: iso(addonEnd ?? trialEnd), bundleId: null };
      else view = { source: null, state: 'available', expiresAt: null, bundleId: null };

      return {
        service,
        ...view,
        addonExpiresAt: addonEnd && addonEnd.getTime() > now ? addonEnd.toISOString() : null,
        adminSwitch: sw ? sw.enabled : null,
        trialUsed: trial.has(service),
      };
    });
  }

  async services(businessId: string, db: DbExecutor = this.db): Promise<MerchantService[]> {
    return (await this.serviceStatus(businessId, db)).filter((s) => s.source).map((s) => s.service);
  }

  /** Refuses with PLAN_FEATURE unless the plan or an active add-on gives this service. */
  async assertService(businessId: string, service: MerchantService, db: DbExecutor = this.db): Promise<void> {
    if ((await this.services(businessId, db)).includes(service)) return;
    const plan = await this.limitsFor(businessId, db);
    const upgrade = cheapestPlanWith(service);
    const how = upgrade ? `رقِّ إلى باقة «${PLANS[upgrade].nameAr}» أو اطلبها كخدمة إضافية` : 'اطلبها كخدمة إضافية';
    throw new ConflictError(`خدمة «${MERCHANT_SERVICE_INFO[service].nameAr}» غير مفعّلة في باقة «${plan.nameAr}». ${how} من «باقتي والخدمات».`, 'PLAN_FEATURE', {
      feature: service,
    });
  }

  async subscription(businessId: string): Promise<Subscription> {
    const [row] = await this.db
      .select({ plan: businesses.plan, expiresAt: businesses.planExpiresAt })
      .from(businesses)
      .where(eq(businesses.id, businessId));
    if (!row) throw new NotFoundError('النشاط التجاري');
    return {
      plan: row.plan,
      effectivePlan: effectivePlan(row.plan, row.expiresAt).id,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      usage: await this.usage(businessId, this.db),
      services: await this.services(businessId),
    };
  }

  private async usage(businessId: string, db: DbExecutor) {
    const count = sql<number>`count(*)::int`;
    const [[p], [m], [r]] = await Promise.all([
      // Sizes and colours of one shirt are one product for the plan's limit.
      db.select({ n: count }).from(products).where(and(eq(products.businessId, businessId), isNull(products.deletedAt), isNull(products.parentId))),
      db.select({ n: count }).from(businessMembers).where(eq(businessMembers.businessId, businessId)),
      db.select({ n: count }).from(bookableResources).where(eq(bookableResources.businessId, businessId)),
    ]);
    return { products: p?.n ?? 0, members: m?.n ?? 0, resources: r?.n ?? 0 };
  }
}

function limitKey(limit: CountedLimit): 'products' | 'members' | 'resources' {
  return ({ maxProducts: 'products', maxMembers: 'members', maxResources: 'resources' } as const)[limit];
}
