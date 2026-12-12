import { Inject, Injectable } from '@nestjs/common';
import {
  type ActivateAddonInput,
  type ApproveSubscriptionRequestInput,
  type BillingPayment,
  type BusinessBilling,
  type CreateSubscriptionRequestInput,
  hasPlatformPermission,
  MERCHANT_SERVICE_INFO,
  type MerchantService,
  type MerchantServiceStatus,
  PLAN_SERVICES,
  PLATFORM_ROLES,
  type PaymentMethod,
  type PlanId,
  PLANS,
  type SubscriptionRequest,
  type SubscriptionRequestStatus,
  type ServiceSwitchInput,
} from '@dari/contracts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { AuthUser } from '../../common/auth/auth-user';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors/app-error';
import { DB, type Database, type DbExecutor } from '../../infrastructure/database/database.module';
import { businessAddons, businesses, businessServiceSwitches, planPayments, subscriptionRequests, users } from '../../infrastructure/database/schema';
import { CacheService } from '../../infrastructure/redis/cache.service';
import { BusinessAccessService } from '../directory/business-access.service';
import { PlansService } from '../directory/plans.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AuditService } from '../platform/audit.service';
import { FinanceService } from '../team/finance.service';
import { isUniqueViolation } from '../../infrastructure/database/pg-errors';

const DAY_MS = 86_400_000;
const MONTH_MS = 30 * DAY_MS;

interface Payment {
  months: number;
  amount: number;
  method: PaymentMethod;
  reference?: string;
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
  ) {}

  // ── Activation (staff) ───────────────────────────────────────────────────

  /** Extends a plan. Renewing the same plan stacks on the remaining period; switching starts now. */
  async activatePlan(staff: AuthUser, businessId: string, input: Payment & { plan: Exclude<PlanId, 'free'> }, db?: DbExecutor) {
    const run = async (tx: DbExecutor) => {
      const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
      if (!business) throw new NotFoundError('النشاط التجاري');
      const now = new Date();
      const base = business.plan === input.plan && business.planExpiresAt && business.planExpiresAt > now ? business.planExpiresAt : now;
      const periodEnd = new Date(base.getTime() + input.months * MONTH_MS);
      await tx.update(businesses).set({ plan: input.plan, planExpiresAt: periodEnd }).where(eq(businesses.id, businessId));
      const payment = await this.recordPayment(tx, staff, business.name, businessId, { plan: input.plan, service: null }, input, base, periodEnd);
      await this.audit.record(tx, { actorId: staff.id, action: 'plan.payment', entityType: 'business', entityId: businessId, businessId, changes: { ...input, periodEnd } });
      return { id: payment, plan: input.plan, expiresAt: periodEnd.toISOString() };
    };
    return db ? run(db) : this.db.transaction(run);
  }

  /** Adds or renews a monthly add-on; `featured` also puts the business on top of search. */
  async activateAddon(staff: AuthUser, businessId: string, input: Payment & { service: MerchantService }, db?: DbExecutor) {
    const run = async (tx: DbExecutor) => {
      const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
      if (!business) throw new NotFoundError('النشاط التجاري');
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
      const payment = await this.recordPayment(tx, staff, business.name, businessId, { plan: null, service: input.service }, input, base, expiresAt);
      await this.audit.record(tx, { actorId: staff.id, action: 'addon.payment', entityType: 'business', entityId: businessId, businessId, changes: { ...input, expiresAt } });
      if (input.service === 'featured') await this.cache.invalidate(`business:page:${business.slug}`);
      return { id: payment, service: input.service, expiresAt: expiresAt.toISOString() };
    };
    return db ? run(db) : this.db.transaction(run);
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
          .values({ businessId, service, enabled: input.enabled, note: input.note ?? null, updatedById: staff.id })
          .onConflictDoUpdate({
            target: [businessServiceSwitches.businessId, businessServiceSwitches.service],
            set: { enabled: input.enabled, note: input.note ?? null, updatedById: staff.id, updatedAt: new Date() },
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
    item: { plan: PlanId | null; service: MerchantService | null },
    input: Payment,
    periodStart: Date,
    periodEnd: Date,
  ): Promise<string> {
    const [payment] = await tx
      .insert(planPayments)
      .values({ businessId, ...item, months: input.months, amount: input.amount, method: input.method, reference: input.reference ?? null, recordedById: staff.id, periodStart, periodEnd })
      .returning({ id: planPayments.id });
    const label = item.plan ? `باقة ${PLANS[item.plan].nameAr}` : MERCHANT_SERVICE_INFO[item.service!].nameAr;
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
    const [subscription, services, requests, payments] = await Promise.all([
      this.plans.subscription(businessId),
      this.plans.serviceStatus(businessId),
      this.requests({ businessId }),
      this.payments(businessId),
    ]);
    return { subscription, services, requests, payments };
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
    return rows.map(({ r, ...x }) => ({
      id: r.id,
      business: { id: r.businessId, name: x.businessName, slug: x.businessSlug },
      kind: r.plan ? 'plan' : 'addon',
      plan: r.plan,
      service: r.service,
      months: r.months,
      note: r.note,
      status: r.status,
      suggestedAmount: r.months * (r.plan ? PLANS[r.plan].monthlyPrice : MERCHANT_SERVICE_INFO[r.service!].addonMonthlyPrice),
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
    if (input.kind === 'addon') {
      const limits = await this.plans.limitsFor(businessId);
      if (PLAN_SERVICES[limits.id].includes(input.service)) throw new ValidationError('هذه الخدمة مشمولة في باقتك الحالية');
    }
    let id: string;
    try {
      const [row] = await this.db
        .insert(subscriptionRequests)
        .values({
          businessId,
          plan: input.kind === 'plan' ? input.plan : null,
          service: input.kind === 'addon' ? input.service : null,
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
      const payment = { months: input.months ?? r.months, amount: input.amount, method: input.method, reference: input.reference };
      const activated = r.plan
        ? await this.activatePlan(staff, r.businessId, { ...payment, plan: r.plan as Exclude<PlanId, 'free'> }, tx)
        : await this.activateAddon(staff, r.businessId, { ...payment, service: r.service! }, tx);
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
    const roles = PLATFORM_ROLES.filter((role) => hasPlatformPermission(role, 'subscriptions.manage'));
    const staff = await this.db.select({ id: users.id }).from(users).where(inArray(users.role, roles));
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

function itemLabel(r: Pick<SubscriptionRequest, 'plan' | 'service'>): string {
  return r.plan ? `باقة «${PLANS[r.plan].nameAr}»` : `خدمة «${MERCHANT_SERVICE_INFO[r.service!].nameAr}»`;
}
