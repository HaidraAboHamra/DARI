import type { ExpiryReport, InventoryItem, Party, PosCatalog, PosRegister, PosSyncResult, Product, RetailSettings } from '@dari/contracts';
import { buildScaleBarcode, isValidEan13, readScaleBarcode } from '@dari/contracts';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName, grantService, localDatePlus } from './helpers/lookup';

/** Retail packs (docs/RETAIL.md): apparel variants, supermarket scale labels, pharmacy expiry. */
describe('retail packs (e2e)', () => {
  let h: Harness;
  let merchant: string;
  let citizen: string;
  let shopId: string;
  let base: string;
  let shirt: Product;
  let register: PosRegister;
  let shift: string;
  let supplier: Party;
  let cheese: string;
  let syrup: string;
  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, token = merchant) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const product = async (name: string, price: number) => (await call('POST', `${base}/products`, { name, price })).json<{ id: string }>().id;
  const catalog = async () => (await call('GET', `${base}/pos/catalog?registerId=${register.id}`)).json<PosCatalog>();

  beforeAll(async () => {
    h = await createHarness();
    merchant = await loginAs(h.app, 'merchant');
    citizen = await loginAs(h.app, 'citizen');
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
    base = `/merchant/businesses/${shopId}`;
    const admin = await loginAs(h.app, 'admin');
    for (const s of ['pos', 'inventory', 'ledger', 'accounting']) await grantService(h.app, admin, shopId, s);
    register = (await call('POST', `${base}/pos/registers`, { name: 'الكاشير 1' })).json<PosRegister>();
    shift = uuid();
    await call('POST', `${base}/pos/shifts`, { id: shift, registerId: register.id, opening: { SYP: 0, USD: 0 } });
    supplier = (await call('POST', `${base}/erp/parties`, { kind: 'supplier', name: 'مستودع الأدوية' })).json<Party>();
  });
  afterAll(() => h.close());

  describe('size × colour variants', () => {
    it('creates only the missing pairs, each with its own in-store barcode', async () => {
      const id = await product('قميص كتان', 90_000);
      const first = await call('POST', `${base}/products/${id}/variants`, { sizes: ['S', 'M'], colors: ['أبيض', 'أسود'] });
      expect(first.statusCode).toBe(201);
      shirt = first.json<Product>();
      expect(shirt.variants).toHaveLength(4);
      expect(shirt.variants.every((v) => v.price === 90_000)).toBe(true);

      shirt = (await call('POST', `${base}/products/${id}/variants`, { sizes: ['S', 'M', 'L'], colors: ['أبيض', 'أسود'], price: 95_000 })).json<Product>();
      expect(shirt.variants).toHaveLength(6);
      expect(shirt.variants.filter((v) => v.price === 95_000).map((v) => v.size)).toEqual(['L', 'L']);

      const items = (await call('GET', `${base}/inventory/items?q=${encodeURIComponent('قميص كتان')}`)).json<InventoryItem[]>();
      expect(items.map((i) => i.product.name)).toContain('قميص كتان · أبيض / M');
      expect(items.find((i) => i.product.id === id)).toBeUndefined();
      const codes = items.flatMap((i) => i.barcodes);
      expect(new Set(codes).size).toBe(6);
      expect(codes.every((c) => c.startsWith('20') && isValidEan13(c))).toBe(true);
    });

    it('rejects nonsense and sizes on a size', async () => {
      expect((await call('POST', `${base}/products/${shirt.id}/variants`, { sizes: [], colors: [] })).statusCode).toBe(400);
      expect((await call('POST', `${base}/products/${shirt.variants[0]!.id}/variants`, { sizes: ['XL'] })).statusCode).toBe(400);
    });

    it('nests sizes under the shirt on the menu, renames them with it, and counts one product', async () => {
      await call('PATCH', `${base}/products/${shirt.id}`, { name: 'قميص صيفي' });
      const small = shirt.variants.find((v) => v.size === 'S' && v.color === 'أسود')!;
      await call('PATCH', `${base}/products/${small.id}`, { isAvailable: false });

      const menu = (await h.app.inject({ method: 'GET', url: `/api/v1/businesses/${shopId}/products` })).json<Product[]>();
      const listed = menu.find((p) => p.id === shirt.id)!;
      expect(listed.variants).toHaveLength(5);
      expect(menu.some((p) => p.parentId)).toBe(false);
      const names = (await call('GET', `${base}/inventory/items?q=${encodeURIComponent('قميص صيفي')}`)).json<InventoryItem[]>().map((i) => i.product.name);
      expect(names).toContain('قميص صيفي · أسود / L');

      const billing = (await call('GET', `${base}/billing`)).json<{ subscription: { usage: { products: number } } }>();
      const all = (await call('GET', `${base}/products`)).json<Product[]>();
      expect(billing.subscription.usage.products).toBe(all.length);
    });

    it('sells a size, never the shirt itself', async () => {
      const order = (productId: string) =>
        call('POST', '/orders', { businessId: shopId, fulfillment: 'pickup', items: [{ productId, quantity: 1 }] }, citizen);
      expect((await order(shirt.id)).json().error.code).toBe('VARIANT_REQUIRED');
      const ok = await order(shirt.variants.find((v) => v.size === 'M')!.id);
      expect(ok.statusCode).toBe(201);
      expect(ok.json().items[0].name).toMatch(/^قميص صيفي · .+ \/ M$/);
      expect((await catalog()).products.some((p) => p.id === shirt.id)).toBe(false);
    });
  });

  describe('supermarket scale', () => {
    it('stores the label format and unique item codes for the till', async () => {
      const scale = { enabled: true, prefixes: ['21'], pluLength: 5, mode: 'weight', priceFactor: 1 };
      expect((await call('PUT', `${base}/inventory/retail`, { scale })).json<RetailSettings>().scale.enabled).toBe(true);
      cheese = await product('جبنة بلدية', 60_000);
      expect((await call('PUT', `${base}/inventory/items/${cheese}`, { unit: 'kg', soldByWeight: true, plu: '123' })).statusCode).toBe(200);
      const other = await product('لبنة', 30_000);
      expect((await call('PUT', `${base}/inventory/items/${other}`, { unit: 'kg', plu: '123' })).json().error.code).toBe('PLU_TAKEN');

      const c = await catalog();
      expect(c.scale).toMatchObject({ enabled: true, prefixes: ['21'] });
      const label = buildScaleBarcode('21', 123, 750, c.scale!);
      const read = readScaleBarcode(label, c.scale!)!;
      expect(c.products.find((p) => p.plu === String(read.plu))?.id).toBe(cheese);
    });
  });

  describe('pharmacy', () => {
    it('finds medicines by active ingredient and marks prescription-only ones', async () => {
      syrup = await product('سيتامول شراب', 15_000);
      await call('PUT', `${base}/inventory/items/${syrup}`, { unit: 'box', trackBatches: true, genericName: 'Paracetamol', rxOnly: true });
      const found = (await call('GET', `${base}/inventory/items?q=paracet`)).json<InventoryItem[]>();
      expect(found.map((i) => i.product.id)).toEqual([syrup]);
      expect(found[0]).toMatchObject({ genericName: 'Paracetamol', rxOnly: true });
    });

    it('sells good lots before expired ones, and flags a sale that reaches an expired lot', async () => {
      await call('POST', `${base}/inventory/purchases`, {
        partyId: supplier.id,
        lines: [
          { productId: syrup, qty: 2, unitPrice: 9000, lot: 'OLD', expiresOn: localDatePlus(-5) },
          { productId: syrup, qty: 3, unitPrice: 9000, lot: 'GOOD', expiresOn: localDatePlus(60) },
        ],
      });
      const before = await catalog();
      expect(before.products.find((p) => p.id === syrup)).toMatchObject({ rxOnly: true, genericName: 'Paracetamol', expiry: localDatePlus(60) });

      const sale = (qty: number) => ({ id: uuid(), registerId: register.id, shiftId: shift, soldAt: new Date().toISOString(), lines: [{ productId: syrup, qty, unitPrice: 15_000 }] });
      const sync = async (s: object) => (await call('POST', `${base}/pos/sync`, { sales: [s] })).json<PosSyncResult[]>()[0]!;
      expect((await sync(sale(3))).flags).not.toContain('expired_lot');
      const report = (await call('GET', `${base}/inventory/expiry`)).json<ExpiryReport>();
      expect(report.lots.filter((l) => l.product.id === syrup).map((l) => [l.lot, l.qty, l.bucket])).toEqual([['OLD', 2, 'expired']]);
      expect(report.buckets.find((b) => b.bucket === 'expired')).toMatchObject({ lots: 1, qty: 2, value: 18_000 });

      expect((await sync(sale(1))).flags).toContain('expired_lot');
    });
  });
});
