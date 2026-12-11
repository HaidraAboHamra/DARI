import type { InventoryItem, InventorySummary, Party, PurchaseInvoice, StockBatch, TrialBalanceRow, Warehouse } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName, grantService, localDatePlus } from './helpers/lookup';

/** Inventory: items & barcodes, purchases in lira and dollars, moving average, counts, lots (FEFO), voids. */
describe('inventory & purchasing (e2e)', () => {
  let h: Harness;
  let merchant: string;
  let shopId: string;
  let base: string;
  let meat: string;
  let medicine: string;
  let supplier: Party;
  const call = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(merchant), ...(payload && { payload }) });
  const item = async (id: string) => (await call('GET', `${base}/items`)).json<InventoryItem[]>().find((i) => i.product.id === id)!;
  const product = async (name: string) => (await call('POST', `/merchant/businesses/${shopId}/products`, { name, price: 1000 })).json<{ id: string }>().id;

  beforeAll(async () => {
    h = await createHarness();
    merchant = await loginAs(h.app, 'merchant');
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
    base = `/merchant/businesses/${shopId}/inventory`;
  });
  afterAll(() => h.close());

  it('needs the inventory service', async () => {
    expect((await call('GET', base)).json().error.code).toBe('PLAN_FEATURE');
    const admin = await loginAs(h.app, 'admin');
    for (const s of ['inventory', 'ledger', 'accounting']) await grantService(h.app, admin, shopId, s);
    expect((await call('GET', base)).statusCode).toBe(200);
  });

  it('keeps item settings and unique barcodes', async () => {
    meat = await product('لحمة غنم');
    medicine = await product('شراب سعال');
    const res = await call('PUT', `${base}/items/${meat}`, { unit: 'kg', sku: 'MEAT', reorderLevel: 5, barcodes: ['6291000000017'] });
    expect(res.statusCode).toBe(200);
    const clash = await call('PUT', `${base}/items/${medicine}`, { unit: 'box', barcodes: ['6291000000017'] });
    expect(clash.json().error.code).toBe('BARCODE_TAKEN');
    const found = (await call('GET', `${base}/items?barcode=6291000000017`)).json<InventoryItem[]>();
    expect(found.map((i) => i.product.id)).toEqual([meat]);
  });

  it('buys in dollars and lira, blending the moving average and the supplier debt', async () => {
    supplier = (await call('POST', `/merchant/businesses/${shopId}/erp/parties`, { kind: 'supplier', name: 'ملحمة الريف' })).json();
    await call('POST', `/merchant/businesses/${shopId}/erp/rates`, { currency: 'USD', rate: 13000 });

    const usd = await call('POST', `${base}/purchases`, { partyId: supplier.id, currency: 'USD', paid: 30, lines: [{ productId: meat, qty: 10, unitPrice: 8 }] });
    expect(usd.statusCode).toBe(201);
    const first = usd.json<PurchaseInvoice>();
    expect(first.baseTotal).toBe(1_040_000);
    let m = await item(meat);
    expect(m.qty).toBe(10);
    expect(m.avgCost).toBe(104_000);

    await call('POST', `${base}/purchases`, { partyId: supplier.id, lines: [{ productId: meat, qty: 10, unitPrice: 96_000 }] });
    m = await item(meat);
    expect(m.qty).toBe(20);
    expect(m.avgCost).toBe(100_000);

    const s = (await call('GET', `/merchant/businesses/${shopId}/erp/parties/${supplier.id}`)).json<Party>();
    expect(s.balance).toBe(-(1_040_000 - 390_000 + 960_000));
    expect(s.balances).toEqual(expect.arrayContaining([{ currency: 'USD', amount: -5000 }, { currency: 'SYP', amount: -960_000 }]));

    // The online menu now stops at what is really in stock.
    const menu = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${shopId}/products` })).json<{ id: string; stock: number | null }[]>();
    expect(menu.find((p) => p.id === meat)?.stock).toBe(20);
  });

  it('records waste, physical counts and transfers between warehouses', async () => {
    const waste = await call('POST', `${base}/adjustments`, { reason: 'waste', lines: [{ productId: meat, qty: -1 }] });
    expect(waste.json().value).toBe(-100_000);
    const count = await call('POST', `${base}/counts`, { lines: [{ productId: meat, counted: 18.5 }] });
    expect(count.json().value).toBe(-50_000);

    const store = (await call('POST', `${base}/warehouses`, { name: 'المستودع الخلفي' })).json<Warehouse>();
    const main = (await call('GET', `${base}/warehouses`)).json<Warehouse[]>().find((w) => w.isDefault)!;
    expect((await call('POST', `${base}/transfers`, { from: main.id, to: store.id, lines: [{ productId: meat, qty: 5 }] })).statusCode).toBe(201);
    const m = await item(meat);
    expect(m.qty).toBe(18.5);
    expect(m.levels.find((l) => l.warehouseId === store.id)?.qty).toBe(5);
    expect(m.low).toBe(false);
  });

  it('sells the earliest-expiring lot first and warns before expiry', async () => {
    await call('PUT', `${base}/items/${medicine}`, { unit: 'box', trackBatches: true });
    await call('POST', `${base}/purchases`, {
      partyId: supplier.id,
      lines: [
        { productId: medicine, qty: 5, unitPrice: 20_000, lot: 'B-LATE', expiresOn: localDatePlus(200) },
        { productId: medicine, qty: 5, unitPrice: 20_000, lot: 'A-SOON', expiresOn: localDatePlus(10) },
      ],
    });
    await call('POST', `${base}/adjustments`, { reason: 'correction', lines: [{ productId: medicine, qty: -3 }] });
    const lots = (await call('GET', `${base}/batches`)).json<StockBatch[]>();
    expect(lots.map((l) => [l.lot, l.qty])).toEqual([
      ['A-SOON', 2],
      ['B-LATE', 5],
    ]);
    const soon = (await call('GET', `${base}/batches?withinDays=30`)).json<StockBatch[]>();
    expect(soon.map((l) => l.lot)).toEqual(['A-SOON']);
    expect((await call('GET', base)).json<InventorySummary>().expiringSoon).toBe(1);
  });

  it('voids a purchase with its stock and entry, once; the books stay balanced', async () => {
    const list = (await call('GET', `${base}/purchases`)).json<PurchaseInvoice[]>();
    const usd = list.find((p) => p.currency === 'USD')!;
    expect((await call('POST', `${base}/purchases/${usd.id}/void`)).statusCode).toBe(201);
    expect((await call('POST', `${base}/purchases/${usd.id}/void`)).json().error.code).toBe('ALREADY_VOID');
    expect((await item(meat)).qty).toBe(8.5);

    const tb = (await call('GET', `/merchant/businesses/${shopId}/erp/reports/trial-balance`)).json<TrialBalanceRow[]>();
    expect(tb.reduce((s, r) => s + r.debit, 0)).toBe(tb.reduce((s, r) => s + r.credit, 0));
  });

  it('prices dollar items in lira at the day rate', async () => {
    const phone = await product('سماعات بلوتوث');
    const priced = (await call('PUT', `${base}/items/${phone}`, { unit: 'piece', priceUsd: 12.5 })).json<InventoryItem>();
    expect(priced.priceUsd).toBe(1250);
    expect(priced.product.price).toBe(162_500);
    await call('POST', `/merchant/businesses/${shopId}/erp/rates`, { currency: 'USD', rate: 13_250 });
    expect((await item(phone)).product.price).toBe(165_700);
  });

  it('stores recipes for restaurants', async () => {
    const dish = await product('شاورما لحمة');
    const ok = await call('PUT', `${base}/items/${dish}/recipe`, { ingredients: [{ productId: meat, qty: 0.15 }] });
    expect(ok.json<InventoryItem>().recipe).toEqual([{ productId: meat, name: 'لحمة غنم', qty: 0.15 }]);
    expect((await call('PUT', `${base}/items/${dish}/recipe`, { ingredients: [{ productId: dish, qty: 1 }] })).statusCode).toBe(400);
  });
});
