import { Inject, Injectable } from '@nestjs/common';
import { effectivePlan, MERCHANT_SERVICE_INFO, MERCHANT_SERVICES, type MerchantService, type MerchantServiceStatus, PLAN_SERVICES, type PlanLimits, PLANS, type Subscription, cheapestPlanWith } from '@dari/contracts';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { bookableResources, businessAddons, businesses, businessServiceSwitches, businessMembers, products } from '../../infrastructure/database/schema';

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

  /** Status of every service: Dari's switch first, then the plan, then an add-on. */
  async serviceStatus(businessId: string, db: DbExecutor = this.db): Promise<MerchantServiceStatus[]> {
    const plan = await this.limitsFor(businessId, db);
    const [addons, switches] = await Promise.all([
      db
        .select({ service: businessAddons.service, expiresAt: businessAddons.expiresAt })
        .from(businessAddons)
        .where(and(eq(businessAddons.businessId, businessId), gt(businessAddons.expiresAt, sql`now()`))),
      db.select({ service: businessServiceSwitches.service, enabled: businessServiceSwitches.enabled }).from(businessServiceSwitches).where(eq(businessServiceSwitches.businessId, businessId)),
    ]);
    const addonUntil = new Map(addons.map((a) => [a.service, a.expiresAt.toISOString()]));
    const switched = new Map(switches.map((s) => [s.service, s.enabled]));
    return MERCHANT_SERVICES.map((service) => {
      const adminSwitch = switched.get(service) ?? null;
      const natural = PLAN_SERVICES[plan.id].includes(service) ? 'plan' : addonUntil.has(service) ? 'addon' : null;
      const source = adminSwitch === false ? null : adminSwitch === true && !natural ? 'admin' : natural;
      return { service, source, addonExpiresAt: addonUntil.get(service) ?? null, adminSwitch };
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
