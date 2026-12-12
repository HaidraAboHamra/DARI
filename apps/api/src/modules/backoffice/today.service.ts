import { Inject, Injectable } from '@nestjs/common';
import type { MerchantToday } from '@dari/contracts';
import { and, desc, eq, isNull, lte, notInArray, sql } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth/auth-user';
import { DB, type Database } from '../../infrastructure/database/database.module';
import { erpExchangeRates, orders, posSales } from '../../infrastructure/database/schema';
import { BusinessAccessService } from '../directory/business-access.service';
import { type BusinessPermission, roleAllows } from '../directory/business-permissions';
import { PlansService } from '../directory/plans.service';
import { ERP_TIME_ZONE, todayLocal } from '../erp/books.service';
import { ErpService } from '../erp/erp.service';
import { InventoryService } from '../inventory/inventory.service';

const EXPIRY_DAYS = 30;

/**
 * The merchant's home screen: one call that gathers today's online orders, till sales,
 * money (tills, who owes us, whom we owe) and stock alerts. Each section appears only
 * when the business has the service and the viewer may see it.
 */
@Injectable()
export class TodayService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly access: BusinessAccessService,
    private readonly plans: PlansService,
    private readonly erp: ErpService,
    private readonly inventory: InventoryService,
  ) {}

  async today(user: AuthUser, businessId: string): Promise<MerchantToday> {
    const role = await this.access.require(user, businessId, 'orders.view');
    const may = (p: BusinessPermission) => role === 'admin' || roleAllows(role, p);
    const services = await this.plans.services(businessId);
    const date = todayLocal();
    const localDay = sql`(${orders.createdAt} at time zone ${ERP_TIME_ZONE})::date = ${date}::date`;

    const [online] = await this.db
      .select({
        orders: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${orders.subtotal} - ${orders.discount}), 0)::bigint`,
        pending: sql<number>`count(*) filter (where ${orders.status} = 'pending')::int`,
      })
      .from(orders)
      .where(and(eq(orders.businessId, businessId), localDay, notInArray(orders.status, ['cancelled', 'rejected'])));

    let till: MerchantToday['till'] = null;
    if (services.includes('pos') && may('pos.manage')) {
      const rows = await this.db
        .select({ kind: posSales.kind, total: posSales.total, cost: posSales.cost, flags: posSales.flags })
        .from(posSales)
        .where(and(eq(posSales.businessId, businessId), eq(posSales.date, date), isNull(posSales.voidedAt)));
      const signed = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + (r.kind === 'sale' ? 1 : -1) * pick(r), 0);
      const netSales = signed((r) => r.total);
      till = { netSales, invoices: rows.filter((r) => r.kind === 'sale').length, grossProfit: netSales - signed((r) => r.cost), flagged: rows.filter((r) => r.flags.length).length };
    }

    let money: MerchantToday['money'] = null;
    if ((services.includes('ledger') || services.includes('accounting')) && may('parties.view')) {
      const o = await this.erp.overview(user, businessId);
      money = { cash: o.cash, receivable: o.receivable, payable: o.payable, topDebtors: o.topDebtors };
    }

    let stock: MerchantToday['stock'] = null;
    if (services.includes('inventory') && may('inventory.view')) {
      const [summary, low, expiring] = await Promise.all([
        this.inventory.summary(user, businessId),
        this.inventory.items(user, businessId, { low: true }),
        this.inventory.batches(user, businessId, EXPIRY_DAYS),
      ]);
      stock = {
        value: summary.value,
        lowCount: low.length,
        low: low.slice(0, 8).map((i) => ({ id: i.product.id, name: i.product.name, qty: i.qty, reorderLevel: i.reorderLevel })),
        expiring: expiring
          .filter((b) => b.expiresOn)
          .slice(0, 8)
          .map((b) => ({ productId: b.product.id, name: b.product.name, lot: b.lot, expiresOn: b.expiresOn!, qty: b.qty })),
      };
    }

    const [rate] = await this.db
      .select({ rate: erpExchangeRates.rate })
      .from(erpExchangeRates)
      .where(and(eq(erpExchangeRates.businessId, businessId), eq(erpExchangeRates.currency, 'USD'), lte(erpExchangeRates.date, date)))
      .orderBy(desc(erpExchangeRates.date))
      .limit(1);

    return {
      date,
      services,
      online: { orders: online?.orders ?? 0, revenue: Number(online?.revenue ?? 0), pending: online?.pending ?? 0 },
      till,
      money,
      stock,
      rate: rate ? Number(rate.rate) : null,
    };
  }
}
