import type { AgingRow, DebtReminder, MerchantToday, Party } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, loginAs } from './helpers/harness';
import { businessByName, grantService, localDatePlus } from './helpers/lookup';

/** Merchant back office: the «today» home, debt aging (FIFO) and debt reminders. */
describe('merchant back office (e2e)', () => {
  let h: Harness;
  let merchant: string;
  let citizen: string;
  let shopId: string;
  let customer: Party;
  const call = (method: 'GET' | 'POST', url: string, payload?: object, token = merchant) =>
    h.app.inject({ method, url: `/api/v1/merchant/businesses/${shopId}${url}`, headers: auth(token), ...(payload && { payload }) });
  const today = async () => (await call('GET', '/today')).json<MerchantToday>();

  beforeAll(async () => {
    h = await createHarness();
    [merchant, citizen] = await Promise.all([loginAs(h.app, 'merchant'), loginAs(h.app, 'citizen')]);
    shopId = (await businessByName(h.app, 'مطعم الشام')).id;
  });
  afterAll(() => h.close());

  it('shows only the sections the business pays for', async () => {
    const plain = await today();
    expect(plain.online).toMatchObject({ orders: expect.any(Number), pending: expect.any(Number) });
    expect(plain).toMatchObject({ till: null, money: null, stock: null });
    expect((await call('GET', '/today', undefined, citizen)).statusCode).toBe(403);

    const admin = await loginAs(h.app, 'admin');
    for (const s of ['ledger', 'inventory', 'pos']) await grantService(h.app, admin, shopId, s);
    const full = await today();
    expect(full.money).toMatchObject({ receivable: 0, payable: 0 });
    expect(full.stock).toMatchObject({ lowCount: 0, value: 0 });
    expect(full.till).toMatchObject({ netSales: 0, invoices: 0 });
  });

  it('ages debt oldest-first: payments settle the oldest charges', async () => {
    customer = (await call('POST', '/erp/parties', { kind: 'customer', name: 'أحمد', phone: '0900000005' })).json<Party>();
    const charge = (amount: number, days: number) => call('POST', '/erp/vouchers', { kind: 'customer_charge', partyId: customer.id, amount, date: localDatePlus(-days) });
    await charge(100_000, 100);
    await charge(50_000, 45);
    await charge(30_000, 5);
    await call('POST', '/erp/vouchers', { kind: 'receipt', partyId: customer.id, amount: 120_000 });
    const supplier = (await call('POST', '/erp/parties', { kind: 'supplier', name: 'مستودع الخضار' })).json<Party>();
    await call('POST', '/erp/vouchers', { kind: 'supplier_charge', partyId: supplier.id, amount: 70_000, date: localDatePlus(-10) });

    const rows = (await call('GET', '/erp/reports/aging')).json<AgingRow[]>();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ party: { id: customer.id }, total: 60_000, buckets: [30_000, 30_000, 0, 0], oldestDays: 45 });
    const owed = (await call('GET', '/erp/reports/aging?kind=supplier')).json<AgingRow[]>();
    expect(owed[0]).toMatchObject({ party: { id: supplier.id }, total: 70_000, buckets: [70_000, 0, 0, 0] });

    expect((await today()).money).toMatchObject({ receivable: 60_000, payable: 70_000, topDebtors: [expect.objectContaining({ id: customer.id })] });
  });

  it('reminds a customer in their Dari app once a day, with WhatsApp and SMS links', async () => {
    const first = (await call('POST', `/erp/parties/${customer.id}/remind`)).json<DebtReminder>();
    expect(first.sentInApp).toBe(true);
    expect(first.message).toContain('أحمد');
    expect(first.whatsappUrl).toMatch(/^https:\/\/wa\.me\/963900000005\?text=/);
    expect(first.smsUrl).toMatch(/^sms:\+963900000005\?body=/);

    const inbox = (await h.app.inject({ method: 'GET', url: '/api/v1/me/notifications', headers: auth(citizen) })).json<{ items: { type: string; body: string }[] }>();
    expect(inbox.items.find((n) => n.type === 'debt.reminder')?.body).toBe(first.message);

    const again = (await call('POST', `/erp/parties/${customer.id}/remind`)).json<DebtReminder>();
    expect(again.sentInApp).toBe(false);
    expect(again.lastRemindedAt).toBe(first.lastRemindedAt);

    const nobody = (await call('POST', '/erp/parties', { kind: 'customer', name: 'زبون جديد' })).json<Party>();
    expect((await call('POST', `/erp/parties/${nobody.id}/remind`)).json().error.code).toBe('NO_DEBT');
  });
});
