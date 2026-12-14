import { Inject, Injectable } from '@nestjs/common';
import {
  type ActivateAddonInput,
  type ActivateBundleInput,
  type ApproveSubscriptionRequestInput,
  type BillingAnalytics,
  type BillingCatalog,
  type BillingRecommendation,
  type BusinessBundle,
  type BillingPayment,
  type BusinessBilling,
  type CreateSubscriptionRequestInput,
  MERCHANT_SERVICE_INFO,
  type MerchantService,
  type MerchantServiceStatus,
  type PaymentMethod,
  type PlanId,
  PLANS,
  type SubscriptionRequest,
  type SubscriptionRequestStatus,
  type ServiceSwitchInput,
  ENTITLED_STATES,
  MERCHANT_AUDIENCES,
  PAID_PLAN_IDS,
  VERTICAL_AUDIENCE,
} from '@dari/contracts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { holdsPermission } from '../../common/auth/staff-holding';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { businessAddons, businessBundles, businesses, businessServiceSwitches, orders, planPayments, serviceTrials, subscriptionRequests, users } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { PlansService } from '../directory/plans.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { FinanceService } from '../team/finance.service';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';
import { type BillableItem, CatalogService } from './catalog.service';

const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;

interface Payment {
  months: number;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  idempotencyKey?: string;
}

export interface Activation {
  id: string;
  expiresAt: string;
  /** True when an earlier call with the same idempotency key already did the work. */
  replayed?: boolean;
}

const requester = alias(users, 'requester');
const decider = alias(users, 'decider');

/**
 * Merchant subscriptions: plans and add-on services, the payments behind them, and the
 * request → approval flow. Every paid activation lands in the team ledger as platform income.
 */
@Injectable()
export class BillingService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly plans: PlansService,
    private readonly access: BusinessAccessService,
    private readonly finance: FinanceService,
    private readonly audit: AuditService,
    private readonly cache: CacheService,
    private readonly notifications: NotificationsService,
    private readonly catalog: CatalogService,
  ) {}

  // ── Activation (staff) ───────────────────────────────────────────────────

  /** Extends a plan. Renewing the same plan stacks on the remaining period; switching starts now. */
  async activatePlan(staff: AuthUser, businessId: string, input: Payment & { plan: Exclude<PlanId, 'free'> }, db?: DbExecutor): Promise<Activation & { plan: PlanId }> {
    const run = async (tx: DbExecutor) => {
      const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
      if (!business) throw new NotFoundError('النشاط التجاري');
      const replay = await this.replay(tx, businessId, { plan: input.plan }, input.idempotencyKey);
      if (replay) return { ...replay, plan: input.plan };
      const now = new Date();
      const base = business.plan === input.plan && business.planExpiresAt && business.planExpiresAt > now ? business.planExpiresAt : now;
      const periodEnd = new Date(base.getTime() + input.months * MONTH_MS);
      await tx.update(businesses).set({ plan: input.plan, planExpiresAt: periodEnd }).where(eq(businesses.id, businessId));
      const payment = await this.recordPayment(tx, staff, business.name, businessId, { plan: input.plan }, input, base, periodEnd);
      await this.audit.record(tx, { actorId: staff.id, action: 'plan.payment', entityType: 'business', entityId: businessId, businessId, changes: { ...input, periodEnd } });
      return { id: payment, plan: input.plan, expiresAt: periodEnd.toISOString() };
    };
    return db ? run(db) : this.db.transaction(run);
  }

  /** Adds or renews a monthly add-on; `featured` also puts the business on top of search. */
  async activateAddon(staff: AuthUser, businessId: string, input: Payment & { service: MerchantService }, db?: DbExecutor): Promise<Activation & { service: MerchantService }> {
    const run = async (tx: DbExecutor) => {
      const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
      if (!business) throw new NotFoundError('النشاط التجاري');
      const replay = await this.replay(tx, businessId, { service: input.service }, input.idempotencyKey);
      if (replay) return { ...replay, service: input.service };
      const now = new Date();
      const [current] = await tx
        .select({ expiresAt: businessAddons.expiresAt })
        .from(businessAddons)
        .where(and(eq(businessAddons.businessId, businessId), eq(businessAddons.service, input.service)));
      const base = current && current.expiresAt > now ? current.expiresAt : now;
      const expiresAt = new Date(base.getTime() + input.months * MONTH_MS);
      await tx
        .insert(businessAddons)
        .values({ businessId, service: input.service, expiresAt, updatedById: staff.id })
        .onConflictDoUpdate({ target: [businessAddons.businessId, businessAddons.service], set: { expiresAt, updatedById: staff.id } });
      if (input.service === 'featured' && (!business.featuredUntil || business.featuredUntil < expiresAt)) {
        await tx.update(businesses).set({ featuredUntil: expiresAt }).where(eq(businesses.id, businessId));
      }
      const payment = await this.recordPayment(tx, staff, business.name, businessId, { service: input.service }, input, base, expiresAt);
      await this.audit.record(tx, { actorId: staff.id, action: 'addon.payment', entityType: 'business', entityId: businessId, businessId, changes: { ...input, expiresAt } });
      if (input.service === 'featured') await this.cache.invalidate(`business:page:${business.slug}`);
      return { id: payment, service: input.service, expiresAt: expiresAt.toISOString() };
    };
    return db ? run(db) : this.db.transaction(run);
  }

  /**
   * Adds or renews a bundle. Its services are copied from the catalogue at this moment, so a
   * later edit of the bundle never changes what this business paid for.
   */
  async activateBundle(staff: AuthUser, businessId: string, input: ActivateBundleInput, db?: DbExecutor): Promise<Activation & { bundleId: string }> {
    const catalog = await this.catalog.get();
    const def = this.catalog.bundle(catalog, input.bundleId);
    const run = async (tx: DbExecutor) => {
      const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
      if (!business) throw new NotFoundError('النشاط التجاري');
      const replay = await this.replay(tx, businessId, { bundleId: input.bundleId }, input.idempotencyKey);
      if (replay) return { ...replay, bundleId: input.bundleId };
      const now = new Date();
      const [current] = await tx
        .select({ expiresAt: businessBundles.expiresAt })
        .from(businessBundles)
        .where(and(eq(businessBundles.businessId, businessId), eq(businessBundles.bundleId, input.bundleId)));
      const base = current && current.expiresAt > now ? current.expiresAt : now;
      const expiresAt = new Date(base.getTime() + input.months * MONTH_MS);
      await tx
        .insert(businessBundles)
        .values({ businessId, bundleId: def.id, nameAr: def.nameAr, services: def.services, expiresAt, updatedById: staff.id })
        .onConflictDoUpdate({ target: [businessBundles.businessId, businessBundles.bundleId], set: { nameAr: def.nameAr, services: def.services, expiresAt, updatedById: staff.id } });
      if (def.services.includes('featured') && (!business.featuredUntil || business.featuredUntil < expiresAt)) {
        await tx.update(businesses).set({ featuredUntil: expiresAt }).where(eq(businesses.id, businessId));
      }
      const payment = await this.recordPayment(tx, staff, business.name, businessId, { bundleId: def.id }, input, base, expiresAt, catalog);
      await this.audit.record(tx, { actorId: staff.id, action: 'bundle.payment', entityType: 'business', entityId: businessId, businessId, changes: { ...input, services: def.services, expiresAt } });
      if (def.services.includes('featured')) await this.cache.invalidate(`business:page:${business.slug}`);
      return { id: payment, bundleId: def.id, expiresAt: expiresAt.toISOString() };
    };
    return db ? run(db) : this.db.transaction(run);
  }

  /**
   * A merchant starts the free trial of one service, once per service ever, when the catalogue
   * offers one. No payment is recorded: a trial is not revenue.
   */
  async startTrial(user: AuthUser, businessId: string, service: MerchantService): Promise<MerchantServiceStatus> {
    await this.access.require(user, businessId, 'billing.manage');
    const card = (await this.catalog.get()).services[service];
    if (!card.active || card.trialDays <= 0 || service === 'featured') throw new ValidationError('لا تتوفر تجربة مجانية لهذه الخدمة');
    await this.db.transaction(async (tx) => {
      await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, businessId)).for('update');
      const status = (await this.plans.serviceStatus(businessId, tx)).find((s) => s.service === service)!;
      if (ENTITLED_STATES.includes(status.state)) throw new ConflictError('هذه الخدمة مفعّلة لديك أصلاً', 'ALREADY_ENTITLED');
      if (status.state === 'suspended') throw new ConflictError('هذه الخدمة موقوفة لنشاطك من إدارة داري', 'SERVICE_SUSPENDED');
      const endsAt = new Date(Date.now() + card.trialDays * DAY_MS);
      const inserted = await tx.insert(serviceTrials).values({ businessId, service, endsAt, startedById: user.id }).onConflictDoNothing().returning({ service: serviceTrials.service });
      if (inserted.length === 0) throw new ConflictError('استخدمت التجربة المجانية لهذه الخدمة من قبل', 'TRIAL_USED');
      await this.audit.record(tx, { actorId: user.id, action: 'service.trial_started', entityType: 'business', entityId: businessId, businessId, changes: { service, endsAt } });
    });
    return (await this.plans.serviceStatus(businessId)).find((s) => s.service === service)!;
  }

  /**
   * Idempotency: a payment already recorded under this key is returned instead of recorded
   * again. The business row lock taken before this call serialises concurrent retries, and the
   * unique index on the key is the last line of defence.
   */
  private async replay(tx: DbExecutor, businessId: string, item: BillableItem, key?: string): Promise<Activation | null> {
    if (!key) return null;
    const [p] = await tx.select().from(planPayments).where(eq(planPayments.idempotencyKey, key));
    if (!p) return null;
    const same = p.businessId === businessId && (p.plan ?? null) === (item.plan ?? null) && (p.service ?? null) === (item.service ?? null) && (p.bundleId ?? null) === (item.bundleId ?? null);
    if (!same) throw new ConflictError('مفتاح العملية مستخدم لدفعة أخرى', 'IDEMPOTENCY_KEY_REUSED');
    return { id: p.id, expiresAt: p.periodEnd.toISOString(), replayed: true };
  }

  /** Dari turns a service on or off for one business, whatever its plan; `null` follows the plan again. */
  async switchService(staff: AuthUser, businessId: string, service: MerchantService, input: ServiceSwitchInput): Promise<MerchantServiceStatus> {
    await this.db.transaction(async (tx) => {
      const [business] = await tx.select({ slug: businesses.slug }).from(businesses).where(eq(businesses.id, businessId));
      if (!business) throw new NotFoundError('النشاط التجاري');
      if (input.enabled === null) {
        await tx.delete(businessServiceSwitches).where(and(eq(businessServiceSwitches.businessId, businessId), eq(businessServiceSwitches.service, service)));
      } else {
        await tx
          .insert(businessServiceSwitches)
          .values({ businessId, service, enabled: input.enabled, note: input.note ?? null, expiresAt: input.until ? new Date(input.until) : null, updatedById: staff.id })
          .onConflictDoUpdate({
            target: [businessServiceSwitches.businessId, businessServiceSwitches.service],
            set: { enabled: input.enabled, note: input.note ?? null, expiresAt: input.until ? new Date(input.until) : null, updatedById: staff.id, updatedAt: new Date() },
          });
      }
      await this.audit.record(tx, { actorId: staff.id, action: 'service.switch', entityType: 'business', entityId: businessId, businessId, changes: { service, ...input } });
    });
    const status = (await this.plans.serviceStatus(businessId)).find((s) => s.service === service)!;
    return status;
  }

  private async recordPayment(
    tx: DbExecutor,
    staff: AuthUser,
    businessName: string,
    businessId: string,
    item: BillableItem,
    input: Payment,
    periodStart: Date,
    periodEnd: Date,
    catalog?: BillingCatalog,
  ): Promise<string> {
    let payment: { id: string } | undefined;
    try {
      [payment] = await tx
        .insert(planPayments)
        .values({
          businessId,
          plan: item.plan ?? null,
          service: item.service ?? null,
          bundleId: item.bundleId ?? null,
          months: input.months,
          amount: input.amount,
          method: input.method,
          reference: input.reference ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          recordedById: staff.id,
          periodStart,
          periodEnd,
        })
        .returning({ id: planPayments.id });
    } catch (err) {
      // Two different businesses raced on one key: refuse rather than record twice.
      if (isUniqueViolation(err)) throw new ConflictError('مفتاح العملية مستخدم لدفعة أخرى', 'IDEMPOTENCY_KEY_REUSED');
      throw err;
    }
    const label = this.catalog.label(catalog ?? (await this.catalog.get()), item);
    // The platform's own income goes straight into the team ledger (profit sharing). Amount 0 = trial, no entry.
    await this.finance.recordPlatformIncome(tx, {
      sourceId: payment!.id,
      amount: input.amount,
      method: input.method,
      counterparty: businessName,
      note: `${label} — ${input.months} شهر`,
      recordedById: staff.id,
      category: item.service === 'featured' ? 'ads' : 'subscriptions',
    });
    return payment!.id;
  }

  // ── Reading ──────────────────────────────────────────────────────────────

  async billing(businessId: string): Promise<BusinessBilling> {
    const [subscription, services, requests, payments, catalog, bundles] = await Promise.all([
      this.plans.subscription(businessId),
      this.plans.serviceStatus(businessId),
      this.requests({ businessId }),
      this.payments(businessId),
      this.catalog.get(),
      this.bundles(businessId),
    ]);
    const recommendations = await this.recommend(businessId, subscription, services, catalog);
    return { subscription, services, requests, payments, catalog, bundles, recommendations };
  }

  async bundles(businessId: string): Promise<BusinessBundle[]> {
    const rows = await this.db.select().from(businessBundles).where(eq(businessBundles.businessId, businessId)).orderBy(desc(businessBundles.expiresAt));
    const now = Date.now();
    return rows.map((b) => ({ bundleId: b.bundleId, nameAr: b.nameAr, services: b.services, expiresAt: b.expiresAt.toISOString(), active: b.expiresAt.getTime() > now }));
  }

  /**
   * Upsells worked out from the business's own numbers — what it uses, pays and sells — never
   * shown without the reason. At most four, strongest first.
   */
  private async recommend(businessId: string, subscription: BusinessBilling['subscription'], services: MerchantServiceStatus[], catalog: BillingCatalog): Promise<BillingRecommendation[]> {
    const [biz] = await this.db.select({ vertical: businesses.vertical }).from(businesses).where(eq(businesses.id, businessId));
    const audience = biz ? VERTICAL_AUDIENCE[biz.vertical] : MERCHANT_AUDIENCES[0];
    const state = new Map(services.map((s) => [s.service, s.state]));
    const entitled = (s: MerchantService) => ENTITLED_STATES.includes(state.get(s)!);
    const out: BillingRecommendation[] = [];

    // 1. Growing out of the plan: 80% of a limit used.
    const plan = subscription.effectivePlan;
    const limits = PLANS[plan];
    const tight = (
      [
        ['products', subscription.usage.products, limits.maxProducts, 'منتج'],
        ['members', subscription.usage.members, limits.maxMembers, 'موظف'],
        ['resources', subscription.usage.resources, limits.maxResources, 'مورد حجز'],
      ] as const
    ).find(([, used, max]) => max > 0 && used / max >= 0.8);
    const next = PAID_PLAN_IDS[PAID_PLAN_IDS.indexOf(plan as (typeof PAID_PLAN_IDS)[number]) + 1] ?? (plan === 'free' ? 'starter' : null);
    if (tight && next && catalog.plans[next].active) {
      out.push({
        kind: 'plan',
        id: next,
        title: `ترقية إلى باقة «${PLANS[next].nameAr}»`,
        reason: `تستخدم ${tight[1]} من ${tight[2]} ${tight[3]} المسموحة في باقتك الحالية.`,
        monthlyPrice: catalog.plans[next].monthlyPrice,
        saving: 0,
      });
    }

    // 2. Bundles that cost less than the separate services the business already pays for.
    for (const b of catalog.bundles.filter((x) => x.active)) {
      if (b.services.every(entitled)) continue;
      const separately = b.services.reduce((sum, s) => sum + catalog.services[s].monthlyPrice, 0);
      const paying = b.services.filter((s) => state.get(s) === 'active' || state.get(s) === 'trial');
      const relevant = b.audiences.length === 0 || b.audiences.includes(audience);
      if (paying.length === 0 && !relevant) continue;
      const saving = separately - b.monthlyPrice;
      if (saving <= 0) continue;
      out.push({
        kind: 'bundle',
        id: b.id,
        title: b.nameAr,
        reason: paying.length
          ? `لديك ${paying.length} من خدماتها منفصلة؛ الحزمة تجمع ${b.services.length} خدمات بسعر أقل.`
          : `مصمّمة لنشاطك: ${b.services.length} خدمات بسعر أقل من شرائها منفصلة.`,
        monthlyPrice: b.monthlyPrice,
        saving,
      });
    }

    // 3. Customer tools once the business has real repeat customers.
    if (!entitled('crm') && catalog.services.crm.active) {
      const [row] = await this.db
        .select({ n: sql<number>`count(distinct ${orders.customerId})::int` })
        .from(orders)
        .where(and(eq(orders.businessId, businessId), sql`${orders.createdAt} > now() - interval '90 days'`));
      if ((row?.n ?? 0) >= 10) {
        out.push({
          kind: 'service',
          id: 'crm',
          title: MERCHANT_SERVICE_INFO.crm.nameAr,
          reason: `طلب منك ${row!.n} زبوناً مختلفاً خلال 90 يوماً: اعرف الأوفياء ومن توقف عن الطلب.`,
          monthlyPrice: catalog.services.crm.monthlyPrice,
          saving: 0,
        });
      }
    }

    // 4. Services made for this kind of business, those with a free trial first.
    const fits = (Object.keys(catalog.services) as MerchantService[])
      .filter((s) => catalog.services[s].active && !entitled(s) && state.get(s) !== 'suspended' && MERCHANT_SERVICE_INFO[s].audiences.includes(audience))
      .filter((s) => !out.some((r) => r.id === s))
      .sort((a, b) => Number(canTrial(b)) - Number(canTrial(a)));
    function canTrial(s: MerchantService) {
      return catalog.services[s].trialDays > 0 && !services.find((x) => x.service === s)!.trialUsed && s !== 'featured';
    }
    for (const s of fits.slice(0, 2)) {
      out.push({
        kind: 'service',
        id: s,
        title: MERCHANT_SERVICE_INFO[s].nameAr,
        reason: canTrial(s) ? `جرّبها مجاناً ${catalog.services[s].trialDays} أيام. ${MERCHANT_SERVICE_INFO[s].description}` : MERCHANT_SERVICE_INFO[s].description,
        monthlyPrice: catalog.services[s].monthlyPrice,
        saving: 0,
      });
    }
    return out.slice(0, 4);
  }

  async billingForMember(user: AuthUser, businessId: string): Promise<BusinessBilling> {
    await this.access.require(user, businessId, 'billing.view');
    return this.billing(businessId);
  }

  async payments(businessId: string): Promise<BillingPayment[]> {
    const rows = await this.db.select().from(planPayments).where(eq(planPayments.businessId, businessId)).orderBy(desc(planPayments.id)).limit(100);
    return rows.map((p) => ({
      id: p.id,
      plan: p.plan,
      service: p.service,
      bundleId: p.bundleId,
      months: p.months,
      amount: p.amount,
      method: p.method,
      reference: p.reference,
      periodEnd: p.periodEnd.toISOString(),
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async requests(filter: { businessId?: string; status?: SubscriptionRequestStatus; id?: string }, db: DbExecutor = this.db): Promise<SubscriptionRequest[]> {
    const where = and(
      filter.businessId ? eq(subscriptionRequests.businessId, filter.businessId) : undefined,
      filter.status ? eq(subscriptionRequests.status, filter.status) : undefined,
      filter.id ? eq(subscriptionRequests.id, filter.id) : undefined,
    );
    const rows = await db
      .select({
        r: subscriptionRequests,
        businessName: businesses.name,
        businessSlug: businesses.slug,
        byName: requester.name,
        byPhone: requester.phone,
        decName: decider.name,
        decPhone: decider.phone,
      })
      .from(subscriptionRequests)
      .innerJoin(businesses, eq(businesses.id, subscriptionRequests.businessId))
      .innerJoin(requester, eq(requester.id, subscriptionRequests.requestedById))
      .leftJoin(decider, eq(decider.id, subscriptionRequests.decidedById))
      .where(where)
      .orderBy(desc(subscriptionRequests.id))
      .limit(200);
    const catalog = await this.catalog.get();
    return rows.map(({ r, ...x }) => ({
      id: r.id,
      business: { id: r.businessId, name: x.businessName, slug: x.businessSlug },
      kind: r.plan ? 'plan' : r.service ? 'addon' : 'bundle',
      plan: r.plan,
      service: r.service,
      bundleId: r.bundleId,
      months: r.months,
      note: r.note,
      status: r.status,
      suggestedAmount: suggested(this.catalog, catalog, r),
      requestedBy: { name: x.byName, phone: x.byPhone },
      decidedBy: x.decPhone ? { name: x.decName, phone: x.decPhone } : null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  // ── Requests (merchant) ──────────────────────────────────────────────────

  async request(user: AuthUser, businessId: string, input: CreateSubscriptionRequestInput): Promise<SubscriptionRequest> {
    await this.access.require(user, businessId, 'billing.manage');
    const catalog = await this.catalog.get();
    const item: BillableItem = input.kind === 'plan' ? { plan: input.plan } : input.kind === 'addon' ? { service: input.service } : { bundleId: input.bundleId };
    if (!this.catalog.card(catalog, item).active) throw new ValidationError('هذا المنتج غير متاح للبيع حالياً');
    if (input.kind === 'addon') {
      const status = (await this.plans.serviceStatus(businessId)).find((s) => s.service === input.service)!;
      if (status.state === 'included' || status.state === 'bundle') throw new ValidationError('هذه الخدمة مشمولة في باقتك أو حزمتك الحالية');
    }
    let id: string;
    try {
      const [row] = await this.db
        .insert(subscriptionRequests)
        .values({
          businessId,
          plan: input.kind === 'plan' ? input.plan : null,
          service: input.kind === 'addon' ? input.service : null,
          bundleId: input.kind === 'bundle' ? input.bundleId : null,
          months: input.months,
          note: input.note ?? null,
          requestedById: user.id,
        })
        .returning({ id: subscriptionRequests.id });
      id = row!.id;
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError('لديك طلب مماثل بانتظار التفعيل', 'REQUEST_PENDING');
      }
      throw err;
    }
    const [created] = await this.requests({ id });
    await this.notifyStaff(created!);
    return created!;
  }

  async cancel(user: AuthUser, businessId: string, requestId: string): Promise<void> {
    await this.access.require(user, businessId, 'billing.manage');
    const [row] = await this.db
      .update(subscriptionRequests)
      .set({ status: 'cancelled', decidedAt: sql`now()`, decidedById: user.id })
      .where(and(eq(subscriptionRequests.id, requestId), eq(subscriptionRequests.businessId, businessId), eq(subscriptionRequests.status, 'pending')))
      .returning({ id: subscriptionRequests.id });
    if (!row) throw new NotFoundError('الطلب');
  }

  // ── Decisions (staff) ────────────────────────────────────────────────────

  async approve(staff: AuthUser, requestId: string, input: ApproveSubscriptionRequestInput): Promise<SubscriptionRequest> {
    const decided = await this.db.transaction(async (tx) => {
      const [r] = await tx.select().from(subscriptionRequests).where(eq(subscriptionRequests.id, requestId)).for('update');
      if (!r) throw new NotFoundError('الطلب');
      if (r.status !== 'pending') throw new ConflictError('تمت معالجة هذا الطلب مسبقاً', 'REQUEST_DECIDED');
      const payment = { months: input.months ?? r.months, amount: input.amount, method: input.method, reference: input.reference, idempotencyKey: input.idempotencyKey };
      const activated = r.plan
        ? await this.activatePlan(staff, r.businessId, { ...payment, plan: r.plan as Exclude<PlanId, 'free'> }, tx)
        : r.service
          ? await this.activateAddon(staff, r.businessId, { ...payment, service: r.service }, tx)
          : await this.activateBundle(staff, r.businessId, { ...payment, bundleId: r.bundleId! }, tx);
      await tx
        .update(subscriptionRequests)
        .set({ status: 'approved', decidedById: staff.id, decidedAt: sql`now()`, paymentId: activated.id, months: payment.months })
        .where(eq(subscriptionRequests.id, requestId));
      return (await this.requests({ id: requestId }, tx))[0]!;
    });
    await this.notifyRequester(decided, 'تم تفعيل طلبك', `${itemLabel(decided)} مفعّلة الآن لـ«${decided.business.name}».`);
    return decided;
  }

  async decline(staff: AuthUser, requestId: string, note: string): Promise<SubscriptionRequest> {
    const [row] = await this.db
      .update(subscriptionRequests)
      .set({ status: 'declined', decidedById: staff.id, decidedAt: sql`now()`, decisionNote: note })
      .where(and(eq(subscriptionRequests.id, requestId), eq(subscriptionRequests.status, 'pending')))
      .returning({ id: subscriptionRequests.id, businessId: subscriptionRequests.businessId });
    if (!row) throw new ConflictError('الطلب غير موجود أو تمت معالجته', 'REQUEST_DECIDED');
    await this.audit.record(this.db, { actorId: staff.id, action: 'subscription.declined', entityType: 'business', entityId: row.businessId, businessId: row.businessId, changes: { requestId, note } });
    const [decided] = await this.requests({ id: requestId });
    await this.notifyRequester(decided!, 'بخصوص طلب الاشتراك', `لم يُفعّل طلب ${itemLabel(decided!)}: ${note}`);
    return decided!;
  }

  // ── Notifications ────────────────────────────────────────────────────────

  private async notifyStaff(r: SubscriptionRequest): Promise<void> {
    const staff = await this.db.select({ id: users.id }).from(users).where(holdsPermission('subscriptions.manage'));
    await this.notifications.notify(
      staff.map((s) => ({
        userId: s.id,
        type: 'subscription.requested',
        title: 'طلب اشتراك جديد',
        body: `«${r.business.name}» يطلب ${itemLabel(r)} لمدة ${r.months} شهر`,
        data: { requestId: r.id, businessId: r.business.id },
      })),
    );
  }

  private async notifyRequester(r: SubscriptionRequest, title: string, body: string): Promise<void> {
    const [u] = await this.db.select({ id: users.id }).from(users).where(eq(users.phone, r.requestedBy.phone));
    if (u) await this.notifications.notify([{ userId: u.id, type: 'subscription.decided', title, body, data: { requestId: r.id, businessId: r.business.id } }]);
  }
}

function itemLabel(r: Pick<SubscriptionRequest, 'plan' | 'service' | 'bundleId'>): string {
  if (r.plan) return `باقة «${PLANS[r.plan].nameAr}»`;
  if (r.service) return `خدمة «${MERCHANT_SERVICE_INFO[r.service].nameAr}»`;
  return `حزمة «${r.bundleId}»`;
}

function suggested(cat: CatalogService, catalog: BillingCatalog, r: { plan: PlanId | null; service: MerchantService | null; bundleId: string | null; months: number }): number {
  const item: BillableItem | null = r.plan && r.plan !== 'free' ? { plan: r.plan } : r.service ? { service: r.service } : r.bundleId ? { bundleId: r.bundleId } : null;
  if (!item || (item.bundleId && !catalog.bundles.some((b) => b.id === item.bundleId))) return 0;
  return cat.quote(catalog, item, r.months);
}
