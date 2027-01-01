import { Inject, Injectable } from '@nestjs/common';
import { type OverviewRangeQuery, REPORT_EXPORT_LABEL, type ReportExport, RIDE_STATUS_LABEL, shopNet, toLira, VERTICAL_LABEL } from '@dari/contracts';
import { ORDER_STATUS_LABEL } from '@dari/contracts/i18n';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DB_READ, type Database } from '../../infrastructure/database/database.module';
import { businesses, orders, rides, users, walletAccounts, walletEntries, walletTxs } from '../../infrastructure/database/schema';
import { COMPLETED } from './order-groups';
import { resolveRange, TZ, within } from './range';

export interface ReportTable {
  title: string;
  from: string;
  to: string;
  columns: string[];
  rows: (string | number)[][];
  /** True when the period had more rows than one export holds. */
  truncated: boolean;
}

/** Plenty for a spreadsheet, and bounded so an export never exhausts the server. */
const MAX_ROWS = 20_000;
/** Columns that tell who someone is or where they were. */
const PERSONAL = new Set(['العميل', 'الجوال', 'الراكب', 'السائق', 'من', 'إلى']);
const stamp = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' }).format(d);

/** Tabular exports for finance and management, amounts in new lira (the web turns them into CSV for Excel). */
@Injectable()
export class ReportsService {
  constructor(@Inject(DB_READ) private readonly db: Database) {}

  /** `people`: whether the asker may see names, phones and addresses; without them those columns are left out. */
  async build(kind: ReportExport, q: OverviewRangeQuery, people: boolean): Promise<ReportTable> {
    const { current: r } = resolveRange(q);
    const table: Pick<ReportTable, 'columns' | 'rows'> = await this[kind](r, people);
    const shown = table.columns.flatMap((c, i) => (people || !PERSONAL.has(c) ? [i] : []));
    return {
      title: `${REPORT_EXPORT_LABEL[kind]} ${r.from} → ${r.to}`,
      from: r.from,
      to: r.to,
      columns: shown.map((i) => table.columns[i]!),
      rows: table.rows.slice(0, MAX_ROWS).map((row) => shown.map((i) => row[i]!)),
      truncated: table.rows.length > MAX_ROWS,
    };
  }

  private async orders(r: { from: string; to: string }) {
    const customer = alias(users, 'customer');
    const rows = await this.db
      .select({ o: orders, business: businesses.name, name: customer.name, phone: customer.phone })
      .from(orders)
      .innerJoin(businesses, eq(businesses.id, orders.businessId))
      .innerJoin(customer, eq(customer.id, orders.customerId))
      .where(within(orders.createdAt, r))
      .orderBy(desc(orders.id))
      .limit(MAX_ROWS + 1);
    return {
      columns: ['الرقم', 'التاريخ', 'الحالة', 'المتجر', 'العميل', 'الجوال', 'الاستلام', 'الدفع', 'المجموع الفرعي', 'التوصيل', 'الخصم', 'الإجمالي', 'عمولة داري', 'صافي المتجر'],
      rows: rows.map(({ o, business, name, phone }) => {
        const done = (COMPLETED as readonly string[]).includes(o.status);
        return [o.number, stamp(o.createdAt), ORDER_STATUS_LABEL[o.status], business, name ?? '', phone, o.fulfillment === 'delivery' ? 'توصيل' : 'استلام', o.payment === 'wallet' ? 'محفظة' : 'نقداً', ...[o.subtotal, o.deliveryFee, o.discount, o.total, o.commission, done ? shopNet(o, o.deliveryBy) : 0].map(toLira)];
      }),
    };
  }

  private async rides(r: { from: string; to: string }) {
    const rider = alias(users, 'rider');
    const driver = alias(users, 'driver');
    const rows = await this.db
      .select({ x: rides, rider: rider.phone, driver: driver.phone })
      .from(rides)
      .innerJoin(rider, eq(rider.id, rides.riderId))
      .leftJoin(driver, eq(driver.id, rides.driverId))
      .where(within(rides.createdAt, r))
      .orderBy(desc(rides.id))
      .limit(MAX_ROWS + 1);
    return {
      columns: ['التاريخ', 'الحالة', 'المركبة', 'الراكب', 'السائق', 'من', 'إلى', 'كم', 'الأجرة', 'عمولة داري', 'الدفع', 'تقييم السائق', 'سبب الإلغاء'],
      rows: rows.map(({ x, rider: rp, driver: dp }) => [stamp(x.createdAt), RIDE_STATUS_LABEL[x.status], x.vehicleType, rp, dp ?? '', x.pickupText, x.dropoffText, Math.round(x.distanceKm * 10) / 10, toLira(x.fare), toLira(x.status === 'completed' ? x.commission : 0), x.payment, x.driverRating ?? '', x.cancelReason ?? '']),
    };
  }

  private async transactions(r: { from: string; to: string }, people: boolean) {
    const owner = alias(users, 'owner');
    const rows = await this.db
      .select({ e: walletEntries, kind: walletTxs.kind, ref: walletTxs.ref, txMemo: walletTxs.memo, ownerType: walletAccounts.ownerType, systemCode: walletAccounts.systemCode, user: owner.phone, business: businesses.name })
      .from(walletEntries)
      .innerJoin(walletTxs, eq(walletTxs.id, walletEntries.txId))
      .innerJoin(walletAccounts, eq(walletAccounts.id, walletEntries.accountId))
      .leftJoin(owner, sql`${walletAccounts.ownerType} = 'user' and ${owner.id} = ${walletAccounts.ownerId}`)
      .leftJoin(businesses, sql`${walletAccounts.ownerType} = 'business' and ${businesses.id} = ${walletAccounts.ownerId}`)
      .where(within(walletEntries.createdAt, r))
      .orderBy(desc(walletEntries.id))
      .limit(MAX_ROWS + 1);
    return {
      columns: ['التاريخ', 'العملية', 'الحساب', 'صاحب الحساب', 'المبلغ', 'الرصيد بعدها', 'البيان', 'المرجع'],
      rows: rows.map((x) => [
        stamp(x.e.createdAt),
        x.kind,
        x.ownerType === 'system' ? `داري/${x.systemCode}` : x.ownerType === 'business' ? 'متجر' : 'شخص',
        x.business ?? (people ? x.user : null) ?? '',
        toLira(Number(x.e.amount)),
        toLira(Number(x.e.balanceAfter)),
        x.e.memo ?? x.txMemo ?? '',
        x.ref ?? '',
      ]),
    };
  }

  private async merchants(r: { from: string; to: string }) {
    const done = inArray(orders.status, [...COMPLETED]);
    const rows = await this.db
      .select({
        name: businesses.name,
        vertical: businesses.vertical,
        status: businesses.status,
        plan: businesses.plan,
        orders: sql<number>`count(${orders.id})::int`,
        completed: sql<number>`count(${orders.id}) filter (where ${done})::int`,
        cancelled: sql<number>`count(${orders.id}) filter (where ${orders.status} in ('cancelled', 'rejected'))::int`,
        gmv: sql<string>`coalesce(sum(${orders.total}) filter (where ${done}), 0)`,
        commission: sql<string>`coalesce(sum(${orders.commission}) filter (where ${done}), 0)`,
      })
      .from(businesses)
      .leftJoin(orders, sql`${orders.businessId} = ${businesses.id} and ${within(orders.createdAt, r)}`)
      .groupBy(businesses.id)
      .orderBy(desc(sql`coalesce(sum(${orders.total}) filter (where ${done}), 0)`))
      .limit(MAX_ROWS + 1);
    return {
      columns: ['المتجر', 'القطاع', 'الحالة', 'الباقة', 'الطلبات', 'المكتملة', 'الملغاة', 'نسبة الإلغاء %', 'قيمة المبيعات', 'عمولة داري'],
      rows: rows.map((x) => [x.name, VERTICAL_LABEL[x.vertical] ?? x.vertical, x.status, x.plan, x.orders, x.completed, x.cancelled, x.orders ? Math.round((x.cancelled / x.orders) * 100) : 0, toLira(Number(x.gmv)), toLira(Number(x.commission))]),
    };
  }

  private async customers(r: { from: string; to: string }) {
    const done = inArray(orders.status, [...COMPLETED]);
    const rows = await this.db
      .select({
        name: users.name,
        phone: users.phone,
        joined: users.createdAt,
        orders: sql<number>`count(${orders.id}) filter (where ${done})::int`,
        spent: sql<string>`coalesce(sum(${orders.total}) filter (where ${done}), 0)`,
        last: sql<Date | null>`max(${orders.createdAt})`,
      })
      .from(users)
      .leftJoin(orders, sql`${orders.customerId} = ${users.id} and ${within(orders.createdAt, r)}`)
      .where(eq(users.role, 'citizen'))
      .groupBy(users.id)
      .orderBy(desc(sql`coalesce(sum(${orders.total}) filter (where ${done}), 0)`))
      .limit(MAX_ROWS + 1);
    return {
      columns: ['الاسم', 'الجوال', 'تاريخ التسجيل', 'طلبات مكتملة في الفترة', 'الإنفاق في الفترة', 'آخر طلب'],
      rows: rows.map((x) => [x.name ?? '', x.phone, stamp(x.joined), x.orders, toLira(Number(x.spent)), x.last ? stamp(new Date(x.last)) : '']),
    };
  }
}
