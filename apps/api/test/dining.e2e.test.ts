import type { DiningFloor, DiningTab, KdsTicket, PosRegister, PosSale, TableMenu, VenueLayout } from '@dari/contracts';
import { v7 as uuid } from 'uuid';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';
import { businessByName } from './helpers/lookup';

/** Restaurant pack: floor, waiter orders in courses, kitchen display per station, table QR, settle through the POS. */
describe('dine-in restaurant (e2e)', () => {
  let h: Harness;
  let admin: string;
  let owner: string;
  let waiter: string;
  let cook: string;
  let shopId: string;
  let base: string;
  let floor: DiningFloor;
  let register: PosRegister;
  let tab: DiningTab;
  let hummus: string;
  let grill: string;
  let dessert: string;
  let tea: string;

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, token: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });
  const product = async (name: string, price: number, section: string) =>
    (await call('POST', `/merchant/businesses/${shopId}/products`, owner, { name, price, section })).json<{ id: string }>().id;
  const kds = async (station?: string) => (await call('GET', `${base}/kds${station ? `?station=${station}` : ''}`, cook)).json<{ active: KdsTicket[]; recent: KdsTicket[] }>();

  beforeAll(async () => {
    h = await createHarness();
    [admin, owner] = await Promise.all([loginAs(h.app, 'admin'), loginAs(h.app, 'merchant')]);
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
    base = `/merchant/businesses/${shopId}/dining`;
    // A real restaurant has staff: the Pro plan allows enough members (and includes the restaurant pack).
    await call('POST', `/admin/businesses/${shopId}/payments`, admin, { plan: 'pro', months: 1, amount: 0, method: 'cash' });
    waiter = await login(h.app, '0933100200');
    cook = await login(h.app, '0933100300');
    expect((await call('POST', `/merchant/businesses/${shopId}/members`, owner, { phone: '0933100200', role: 'waiter' })).statusCode).toBe(204);
    expect((await call('POST', `/merchant/businesses/${shopId}/members`, owner, { phone: '0933100300', role: 'kitchen' })).statusCode).toBe(204);
  });
  afterAll(() => h.close());

  it('needs the dine-in service, then sets the floor and routes menu sections to stations', async () => {
    // Dari can switch the pack off for one business whatever its plan, and back on.
    await call('PUT', `/admin/businesses/${shopId}/services/dine_in`, admin, { enabled: false });
    expect((await call('GET', `${base}/floor`, owner)).json().error.code).toBe('PLAN_FEATURE');
    await call('PUT', `/admin/businesses/${shopId}/services/dine_in`, admin, { enabled: null });

    const hall = (await call('POST', `/merchant/businesses/${shopId}/layouts/from-template`, owner, { template: 'restaurant', name: 'صالة المطعم' })).json<VenueLayout>();
    expect(hall.kind).toBe('restaurant');
    hummus = await product('حمص بلحمة', 15000, 'مقبلات');
    grill = await product('مشاوي مشكلة', 60000, 'مشاوي');
    dessert = await product('كنافة', 20000, 'حلويات');
    tea = await product('شاي', 5000, 'مشروبات');

    const stations = [
      { id: 'kitchen', name: 'المطبخ' },
      { id: 'grill', name: 'المشاوي' },
      { id: 'bar', name: 'المشروبات' },
    ];
    expect((await call('PUT', `${base}/settings`, waiter, { layoutId: hall.id, stations, routes: {}, qrOrdering: true })).statusCode).toBe(403);
    const bad = await call('PUT', `${base}/settings`, owner, { layoutId: hall.id, stations, routes: { مشاوي: 'ghost' }, qrOrdering: true });
    expect(bad.statusCode).toBe(400);
    floor = (await call('PUT', `${base}/settings`, owner, { layoutId: hall.id, stations, routes: { مشاوي: 'grill', مشروبات: 'bar' }, qrOrdering: true })).json<DiningFloor>();
    expect(floor.tables).toHaveLength(8);
    expect(floor.tables.every((t) => t.state === 'free' && t.code.length >= 16)).toBe(true);
    expect(floor.sections).toEqual(expect.arrayContaining(['مشاوي', 'مقبلات']));
  });

  it('opens one check per table even when two waiters tap it together', async () => {
    const t1 = floor.tables[0]!;
    const [a, b] = await Promise.all([call('POST', `${base}/tabs`, waiter, { tableId: t1.id, guests: 4 }), call('POST', `${base}/tabs`, owner, { tableId: t1.id, guests: 4 })]);
    expect(a.json<DiningTab>().id).toBe(b.json<DiningTab>().id);
    tab = a.json<DiningTab>();
    expect(tab).toMatchObject({ tableLabel: t1.label, status: 'open', currentCourse: 1, total: 0 });
    expect((await call('POST', `${base}/tabs`, cook, { tableId: t1.id })).statusCode).toBe(403);
  });

  it('sends the first course to its stations at once and holds later courses', async () => {
    const res = await call('POST', `${base}/tabs/${tab.id}/items`, waiter, {
      items: [
        { productId: hummus, qty: 2, course: 1, note: 'بدون طحينة' },
        { productId: tea, qty: 4, course: 1 },
        { productId: grill, qty: 2, course: 2 },
        { productId: dessert, qty: 1, course: 3 },
      ],
    });
    tab = res.json<DiningTab>();
    const byName = (n: string) => tab.items.find((i) => i.name === n)!;
    expect(byName('حمص بلحمة')).toMatchObject({ status: 'fired', station: 'kitchen', note: 'بدون طحينة' });
    expect(byName('شاي')).toMatchObject({ status: 'fired', station: 'bar' });
    expect(byName('مشاوي مشكلة')).toMatchObject({ status: 'held', station: 'grill' });
    expect(tab.total).toBe(2 * 15000 + 4 * 5000 + 2 * 60000 + 20000);

    expect((await kds('grill')).active).toHaveLength(0);
    const kitchen = await kds('kitchen');
    expect(kitchen.active).toHaveLength(1);
    expect(kitchen.active[0]).toMatchObject({ tableLabel: tab.tableLabel, course: 1 });
    expect(kitchen.active[0]!.items.map((i) => i.name)).toEqual(['حمص بلحمة']);

    // The floor shows the table cooking.
    const f = (await call('GET', `${base}/floor`, waiter)).json<DiningFloor>();
    expect(f.tables.find((t) => t.id === tab.tableId)!.state).toBe('cooking');
  });

  it('kitchen bumps dishes (and can recall a mistaken bump); the waiter serves them', async () => {
    const ticket = (await kds('kitchen')).active[0]!;
    expect((await call('POST', `${base}/kds/bump`, cook, { itemIds: ticket.items.map((i) => i.id) })).statusCode).toBe(204);
    let k = await kds('kitchen');
    expect(k.active).toHaveLength(0);
    expect(k.recent[0]!.items[0]!.status).toBe('ready');
    await call('POST', `${base}/kds/bump`, cook, { itemIds: ticket.items.map((i) => i.id), status: 'fired' });
    k = await kds('kitchen');
    expect(k.active).toHaveLength(1);
    await call('POST', `${base}/kds/bump`, cook, { itemIds: ticket.items.map((i) => i.id) });

    const f = (await call('GET', `${base}/floor`, waiter)).json<DiningFloor>();
    expect(f.tables.find((t) => t.id === tab.tableId)!.state).toBe('ready');
    tab = (await call('POST', `${base}/tabs/${tab.id}/serve`, waiter, { itemIds: ticket.items.map((i) => i.id) })).json<DiningTab>();
    expect(tab.items.find((i) => i.name === 'حمص بلحمة')!.status).toBe('served');
  });

  it('fires the mains when the waiter says so; voiding a dish in the kitchen needs a manager and a reason', async () => {
    tab = (await call('POST', `${base}/tabs/${tab.id}/fire`, waiter, { course: 2 })).json<DiningTab>();
    expect(tab.currentCourse).toBe(2);
    expect(tab.items.find((i) => i.name === 'مشاوي مشكلة')!.status).toBe('fired');
    expect(tab.items.find((i) => i.name === 'كنافة')!.status).toBe('held');
    expect((await kds('grill')).active).toHaveLength(1);

    const grillItem = tab.items.find((i) => i.name === 'مشاوي مشكلة')!;
    expect((await call('POST', `${base}/tabs/${tab.id}/items/${grillItem.id}/void`, waiter, { reason: 'تراجع الزبون' })).statusCode).toBe(403);
    expect((await call('POST', `${base}/tabs/${tab.id}/items/${grillItem.id}/void`, owner, {})).statusCode).toBe(400);
    tab = (await call('POST', `${base}/tabs/${tab.id}/items/${grillItem.id}/void`, owner, { reason: 'تراجع الزبون' })).json<DiningTab>();
    expect(tab.items.find((i) => i.id === grillItem.id)).toMatchObject({ status: 'void', voidReason: 'تراجع الزبون' });
    expect(tab.total).toBe(2 * 15000 + 4 * 5000 + 20000);
    // A held dish the waiter may drop alone.
    const knafeh = tab.items.find((i) => i.name === 'كنافة')!;
    tab = (await call('POST', `${base}/tabs/${tab.id}/items/${knafeh.id}/void`, waiter, {})).json<DiningTab>();
    expect(tab.total).toBe(2 * 15000 + 4 * 5000);
  });

  it('takes orders and calls from the table QR without an account', async () => {
    const table = floor.tables[1]!;
    const menu = (await h.app.inject({ method: 'GET', url: `/api/v1/tables/${table.code}` })).json<TableMenu>();
    expect(menu).toMatchObject({ table: { label: table.label }, qrOrdering: true, ordered: [], total: 0 });
    expect((await h.app.inject({ method: 'GET', url: `/api/v1/tables/${'x'.repeat(24)}` })).statusCode).toBe(404);

    const ordered = await h.app.inject({ method: 'POST', url: `/api/v1/tables/${table.code}/order`, payload: { items: [{ productId: tea, qty: 2 }] } });
    expect(ordered.statusCode).toBe(201);
    expect(ordered.json<TableMenu>()).toMatchObject({ total: 10000, ordered: [{ name: 'شاي', qty: 2, status: 'fired' }] });
    const bar = await kds('bar');
    expect(bar.active.some((t) => t.tableLabel === table.label && t.items[0]!.addedBy === 'الزبون (QR)')).toBe(true);

    const bill = await h.app.inject({ method: 'POST', url: `/api/v1/tables/${table.code}/request`, payload: { kind: 'bill' } });
    expect(bill.json<TableMenu>().request).toBe('bill');
    const f = (await call('GET', `${base}/floor`, waiter)).json<DiningFloor>();
    const t2 = f.tables.find((t) => t.id === table.id)!;
    expect(t2.state).toBe('request');

    // A reprinted QR code retires the old one.
    const { code } = (await call('POST', `${base}/tables/${table.id}/code`, owner)).json<{ code: string }>();
    expect(code).not.toBe(table.code);
    expect((await h.app.inject({ method: 'GET', url: `/api/v1/tables/${table.code}` })).statusCode).toBe(404);

    // Ordering from the table can be switched off (the page still calls the waiter).
    await call('PUT', `${base}/settings`, owner, { ...f.settings, qrOrdering: false });
    const off = await h.app.inject({ method: 'POST', url: `/api/v1/tables/${code}/order`, payload: { items: [{ productId: tea, qty: 1 }] } });
    expect(off.statusCode).toBe(403);
  });

  it('moves a check to a free table only', async () => {
    const busy = floor.tables[1]!.id;
    expect((await call('POST', `${base}/tabs/${tab.id}/move`, waiter, { tableId: busy })).json().error.code).toBe('TABLE_BUSY');
    const free = floor.tables[5]!;
    tab = (await call('POST', `${base}/tabs/${tab.id}/move`, waiter, { tableId: free.id })).json<DiningTab>();
    expect(tab).toMatchObject({ tableId: free.id, tableLabel: free.label });
  });

  it('settles at the register as one POS sale, once, even when retried', async () => {
    register = (await call('POST', `/merchant/businesses/${shopId}/pos/registers`, owner, { name: 'كاشير الصالة' })).json<PosRegister>();
    const pay = { registerId: register.id, payments: [{ method: 'cash', currency: 'SYP', amount: 50000 }] };
    expect((await call('POST', `${base}/tabs/${tab.id}/settle`, owner, pay)).json().error.code).toBe('NO_OPEN_SHIFT');
    await call('POST', `/merchant/businesses/${shopId}/pos/shifts`, owner, { id: uuid(), registerId: register.id, opening: { SYP: 0, USD: 0 } });
    // Waiters take orders; money goes through someone allowed to sell.
    expect((await call('POST', `${base}/tabs/${tab.id}/settle`, waiter, pay)).statusCode).toBe(403);

    const [a, b] = await Promise.all([call('POST', `${base}/tabs/${tab.id}/settle`, owner, pay), call('POST', `${base}/tabs/${tab.id}/settle`, owner, pay)]);
    const settled = [a, b].find((r) => r.statusCode === 201)!.json<DiningTab>();
    expect(settled).toMatchObject({ status: 'closed' });
    expect(settled.saleNumber).toBeGreaterThan(0);
    const sales = (await call('GET', `/merchant/businesses/${shopId}/pos/sales?registerId=${register.id}`, owner)).json<PosSale[]>();
    expect(sales).toHaveLength(1);
    expect(sales[0]).toMatchObject({ total: 2 * 15000 + 4 * 5000 });

    const f = (await call('GET', `${base}/floor`, waiter)).json<DiningFloor>();
    expect(f.tables.find((t) => t.id === tab.tableId)!.state).toBe('free');
    expect((await call('POST', `${base}/tabs/${tab.id}/items`, waiter, { items: [{ productId: tea, qty: 1 }] })).json().error.code).toBe('TAB_CLOSED');
  });
});
