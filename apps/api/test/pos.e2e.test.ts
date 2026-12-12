import type { InventoryItem, Order, Party, PosCatalog, PosDaySummary, PosRegister, PosSale, PosShift, PosSyncResult, ProfitAndLoss, TrialBalanceRow } from '@dari/contracts';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName, grantService } from './helpers/lookup';

/** Point of sale: offline sync without duplicates, lira/dollar tender, debt, returns, shifts, voids, recipes, online orders. */
describe('point of sale (e2e)', () => {
  let h: Harness;
  let merchant: string;
  let shopId: string;
  let base: string;
  let register: PosRegister;
  let shift: string;
  let tea: string;
  let customer: Party;
  const sold: Record<string, string> = {};

  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, token = merchant) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const erp = `/merchant/businesses/`;
  const item = async (id: string) => (await call('GET', `${erp}${shopId}/inventory/items`)).json<InventoryItem[]>().find((i) => i.product.id === id)!;
  const product = async (name: string, price: number) => (await call('POST', `${erp}${shopId}/products`, { name, price })).json<{ id: string }>().id;
  const sale = (lines: { productId: string; qty: number; unitPrice: number; discount?: number }[], extra: object = {}) => ({
    id: uuid(),
    registerId: register.id,
    shiftId: shift,
    soldAt: new Date().toISOString(),
    lines,
    ...extra,
  });
  const sync = async (sales: object[]) => (await call('POST', `${base}/sync`, { sales })).json<PosSyncResult[]>();
  const tb = async () => (await call('GET', `${erp}${shopId}/erp/reports/trial-balance`)).json<TrialBalanceRow[]>();
  const balanced = async () => {
    const rows = await tb();
    expect(rows.reduce((s, r) => s + r.debit, 0)).toBe(rows.reduce((s, r) => s + r.credit, 0));
  };

  beforeAll(async () => {
    h = await createHarness();
    merchant = await loginAs(h.app, 'merchant');
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
    base = `${erp}${shopId}/pos`;
  });
  afterAll(() => h.close());

  it('needs the POS service, then sets up a register with an offline catalog', async () => {
    expect((await call('GET', `${base}/registers`)).json().error.code).toBe('PLAN_FEATURE');
    const admin = await loginAs(h.app, 'admin');
    for (const s of ['pos', 'inventory', 'ledger', 'accounting']) await grantService(h.app, admin, shopId, s);

    register = (await call('POST', `${base}/registers`, { name: 'الكاشير 1' })).json<PosRegister>();
    expect(register.warehouse.name).toBe('المحل');
    tea = await product('شاي أخضر', 8000);
    const supplier = (await call('POST', `${erp}${shopId}/erp/parties`, { kind: 'supplier', name: 'مستودع الشاي' })).json<Party>();
    await call('POST', `${erp}${shopId}/inventory/purchases`, { partyId: supplier.id, lines: [{ productId: tea, qty: 10, unitPrice: 5000 }] });
    await call('PUT', `${erp}${shopId}/inventory/items/${tea}`, { unit: 'box', barcodes: ['6290000000011'] });
    await call('POST', `${erp}${shopId}/erp/rates`, { currency: 'USD', rate: 13000 });
    customer = (await call('POST', `${erp}${shopId}/erp/parties`, { kind: 'customer', name: 'أبو سامر', creditLimit: 30000 })).json<Party>();

    const catalog = (await call('GET', `${base}/catalog?registerId=${register.id}`)).json<PosCatalog>();
    expect(catalog.rate.USD).toBe(13000);
    expect(catalog.products.find((p) => p.id === tea)).toMatchObject({ price: 8000, qty: 10, barcodes: ['6290000000011'] });
    expect(catalog.customers.map((c) => c.name)).toContain('أبو سامر');
    expect(catalog.customers.map((c) => c.name)).not.toContain('مستودع الشاي');
  });

  it('opens one shift per register, idempotently', async () => {
    shift = uuid();
    const open = { id: shift, registerId: register.id, opening: { SYP: 50000, USD: 0 } };
    const first = await call('POST', `${base}/shifts`, open);
    expect(first.statusCode).toBe(201);
    expect((await call('POST', `${base}/shifts`, open)).json<PosShift>().id).toBe(shift);
    const second = await call('POST', `${base}/shifts`, { ...open, id: uuid() });
    expect(second.json().error.code).toBe('SHIFT_OPEN');
  });

  it('syncs an offline batch once: change in lira, dollars at the device rate, the rest on credit', async () => {
    const cash = sale([{ productId: tea, qty: 2, unitPrice: 8000 }], { payments: [{ method: 'cash', amount: 20000 }], receiptNo: 'R1-1' });
    const dollars = sale([{ productId: tea, qty: 1, unitPrice: 8000 }], { rate: 13000, payments: [{ method: 'cash', currency: 'USD', amount: 1 }] });
    const credit = sale([{ productId: tea, qty: 3, unitPrice: 8000 }], { partyId: customer.id, payments: [{ method: 'cash', amount: 4000 }] });
    const broken = { id: uuid(), lines: [] };
    sold.cash = cash.id;
    sold.credit = credit.id;

    const results = await sync([cash, dollars, credit, broken]);
    expect(results.map((r) => r.status)).toEqual(['created', 'created', 'created', 'failed']);
    expect(results[3]!.error!.code).toBe('VALIDATION_FAILED');
    const again = await sync([cash, dollars, credit]);
    expect(again.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'duplicate']);
    expect(again.map((r) => r.number)).toEqual(results.slice(0, 3).map((r) => r.number));

    const first = (await call('GET', `${base}/sales/${cash.id}`)).json<PosSale>();
    expect(first).toMatchObject({ total: 16000, change: 4000, cost: 10000, receiptNo: 'R1-1' });
    const usd = (await call('GET', `${base}/sales/${dollars.id}`)).json<PosSale>();
    expect(usd).toMatchObject({ change: 5000, rate: 13000, payments: [{ method: 'cash', currency: 'USD', amount: 100 }] });
    const onCredit = (await call('GET', `${base}/sales/${credit.id}`)).json<PosSale>();
    expect(onCredit.payments).toEqual([{ method: 'cash', currency: 'SYP', amount: 4000 }, { method: 'credit', currency: 'SYP', amount: 20000 }]);

    expect((await item(tea)).qty).toBe(4);
    expect((await call('GET', `${erp}${shopId}/erp/parties/${customer.id}`)).json<Party>().balance).toBe(20000);
    await balanced();
  });

  it('never refuses a sale: negative stock and debt over the limit are flagged', async () => {
    const big = sale([{ productId: tea, qty: 6, unitPrice: 7000 }], { partyId: customer.id, payments: [{ method: 'credit', amount: 42000 }] });
    const [r] = await sync([big]);
    expect(r!.status).toBe('created');
    expect(r!.flags).toEqual(expect.arrayContaining(['negative_stock', 'over_credit_limit', 'price_changed']));
    expect((await item(tea)).qty).toBe(-2);
    const flagged = (await call('GET', `${base}/sales?flagged=true`)).json<PosSale[]>();
    expect(flagged.map((s) => s.id)).toEqual([big.id]);
    expect((await call('GET', `${base}/sales?flagged=false`)).json<PosSale[]>().length).toBeGreaterThan(1);
  });

  it('takes returns against the original invoice, never more than was sold', async () => {
    const back = sale([{ productId: tea, qty: 1, unitPrice: 8000 }], { kind: 'return', returnOfId: sold.cash });
    const [ok] = await sync([back]);
    expect(ok!.status).toBe('created');
    const ret = (await call('GET', `${base}/sales/${back.id}`)).json<PosSale>();
    expect(ret).toMatchObject({ kind: 'return', total: 8000, cost: 5000, returnOf: { id: sold.cash } });
    expect((await item(tea)).qty).toBe(-1);

    const tooMany = sale([{ productId: tea, qty: 2, unitPrice: 8000 }], { kind: 'return', returnOfId: sold.cash });
    const [bad] = await sync([tooMany]);
    expect(bad!.error!.message).toContain('أكبر من المباعة');
    await balanced();
  });

  it('closes the shift with a counted drawer and books the shortage', async () => {
    const live = (await call('GET', `${base}/shifts/${shift}`)).json<PosShift>();
    // 50,000 float + 16,000 + (−5,000 change for the dollar sale) + 4,000 − 8,000 refund
    expect(live.expected).toEqual({ SYP: 57000, USD: 100 });
    const closed = (await call('POST', `${base}/shifts/${shift}/close`, { counted: { SYP: 56000, USD: 1 } })).json<PosShift>();
    expect(closed).toMatchObject({ status: 'closed', difference: { SYP: -1000, USD: 0 }, returns: 8000 });
    const again = (await call('POST', `${base}/shifts/${shift}/close`, { counted: { SYP: 0, USD: 0 } })).json<PosShift>();
    expect(again.counted).toEqual({ SYP: 56000, USD: 100 });

    const pl = (await call('GET', `${erp}${shopId}/erp/reports/profit-and-loss`)).json<ProfitAndLoss>();
    const amount = (key: string) => [...pl.income, ...pl.expenses].find((r) => r.account.systemKey === key)?.amount;
    expect(amount('sales')).toBe(16000 + 8000 + 24000 + 42000);
    expect(amount('sales_returns')).toBe(-8000);
    expect(amount('cash_over_short')).toBe(-1000);
    await balanced();
  });

  it('voids a sale: entry reversed, stock and debt restored', async () => {
    const before = (await item(tea)).qty;
    const res = await call('POST', `${base}/sales/${sold.credit}/void`, { reason: 'خطأ كاشير' });
    expect(res.json<PosSale>().voidedAt).not.toBeNull();
    expect((await item(tea)).qty).toBe(before + 3);
    expect((await call('GET', `${erp}${shopId}/erp/parties/${customer.id}`)).json<Party>().balance).toBe(42000);
    expect((await call('POST', `${base}/sales/${sold.cash}/void`)).json().error.code).toBe('HAS_RETURNS');
    await balanced();

    const day = (await call('GET', `${base}/summary`)).json<PosDaySummary>();
    expect(day).toMatchObject({ sales: 16000 + 8000 + 42000, returns: 8000, invoices: 3, flagged: 1 });
    expect(day.grossProfit).toBe(day.netSales - day.cost);
  });

  it('a dish sold at the till consumes its recipe ingredients', async () => {
    const bread = await product('خبز صاج', 500);
    const dish = await product('شاورما دجاج', 15000);
    await call('POST', `${erp}${shopId}/inventory/adjustments`, { reason: 'opening', lines: [{ productId: bread, qty: 50, unitCost: 300 }] });
    await call('PUT', `${erp}${shopId}/inventory/items/${dish}/recipe`, { ingredients: [{ productId: bread, qty: 2 }] });
    const next = uuid();
    await call('POST', `${base}/shifts`, { id: next, registerId: register.id });
    shift = next;
    const tab = (await call('POST', `${base}/sales`, sale([{ productId: bread, qty: 1, unitPrice: 500 }], { partyId: customer.id }))).json<PosSale>();
    expect(tab.payments).toEqual([{ method: 'credit', currency: 'SYP', amount: 500 }]);
    const res = await call('POST', `${base}/sales`, sale([{ productId: dish, qty: 3, unitPrice: 15000 }]));
    expect(res.statusCode).toBe(201);
    expect(res.json<PosSale>().cost).toBe(1800);
    expect((await item(bread)).qty).toBe(50 - 1 - 3 * 2);
  });

  it('online orders take stock when placed, give it back when cancelled, and book the sale when picked up', async () => {
    const citizen = await loginAs(h.app, 'citizen');
    const juice = await product('عصير برتقال', 6000);
    const free = await product('ماء', 1000); // never stocked: stays unlimited online
    await call('POST', `${erp}${shopId}/inventory/adjustments`, { reason: 'opening', lines: [{ productId: juice, qty: 10, unitCost: 2000 }] });
    const place = async () =>
      (
        await call('POST', '/orders', { businessId: shopId, fulfillment: 'pickup', items: [{ productId: juice, quantity: 2 }, { productId: free, quantity: 1 }] }, citizen)
      ).json<Order>();
    const setStatus = (id: string, status: string, token = merchant) => call('PATCH', `/orders/${id}/status`, { status }, token);

    const cancelled = await place();
    expect((await item(juice)).qty).toBe(8);
    const cancel = await setStatus(cancelled.id, 'cancelled', citizen);
    expect(cancel.statusCode, cancel.body).toBe(200);
    expect((await item(juice)).qty).toBe(10);

    const salesBooked = async () =>
      (await call('GET', `${erp}${shopId}/erp/reports/profit-and-loss`)).json<ProfitAndLoss>().income.find((r) => r.account.systemKey === 'sales')?.amount ?? 0;
    const before = await salesBooked();
    const kept = await place();
    for (const s of ['accepted', 'preparing', 'ready', 'picked_up']) {
      const step = await setStatus(kept.id, s);
      expect(step.statusCode, `${s}: ${step.body}`).toBe(200);
    }
    expect((await item(juice)).qty).toBe(8);
    expect((await salesBooked()) - before).toBe(2 * 6000 + 1000);
    const menu = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${shopId}/products` })).json<{ id: string; stock: number | null }[]>();
    expect(menu.find((p) => p.id === juice)?.stock).toBe(8);
    expect(menu.find((p) => p.id === free)?.stock).toBeNull();
    await balanced();
  });
});
