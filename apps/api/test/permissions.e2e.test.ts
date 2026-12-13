import type { AdminDashboard, AdminMerchantRow, UserProfile } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

/** Each staff role reaches exactly its own admin areas; role changes end old sessions. */
describe('platform permissions (e2e)', () => {
  let h: Harness;
  let admin: string;
  const staff: Record<string, string> = {};
  const phones = { ops: '0900000061', sales: '0900000062', finance: '0900000063', support: '0900000064', moderator: '0900000065' } as const;
  const get = (url: string, token: string) => h.app.inject({ method: 'GET', url: `/api/v1${url}`, headers: auth(token) });

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
    for (const [role, phone] of Object.entries(phones)) {
      const first = await login(h.app, phone);
      const me = (await get('/me', first)).json<UserProfile>();
      const res = await h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${me.id}/role`, headers: auth(admin), payload: { role } });
      expect(res.statusCode).toBe(200);
      staff[role] = await login(h.app, phone);
    }
  });
  afterAll(() => h.close());

  it('applies the permission matrix route by route', async () => {
    const routes: Record<string, string> = {
      revenue: '/admin/revenue',
      insights: '/admin/insights/kpis',
      businesses: '/admin/businesses',
      users: '/admin/users?phone=0900000061',
      ledger: '/admin/team/ledger',
      departments: '/admin/team/overview',
      merchants: '/admin/merchants?q=%D9%85%D8%B7%D8%B9%D9%85',
      people: '/admin/users/search?role=team',
      audit: '/admin/audit',
      requests: '/admin/subscription-requests',
    };
    const allowed: Record<string, string[]> = {
      ops: ['insights', 'businesses', 'users', 'merchants', 'people', 'requests'],
      sales: ['insights', 'businesses', 'merchants', 'requests'],
      finance: ['revenue', 'ledger', 'departments', 'requests'],
      support: ['businesses', 'users', 'merchants', 'people'],
      moderator: ['businesses', 'merchants'],
    };
    for (const [role, token] of Object.entries(staff)) {
      for (const [name, url] of Object.entries(routes)) {
        const status = (await get(url, token)).statusCode;
        expect([role, name, status === 403 ? 'denied' : 'ok']).toEqual([role, name, allowed[role]!.includes(name) ? 'ok' : 'denied']);
      }
    }
    for (const url of Object.values(routes)) expect((await get(url, admin)).statusCode).not.toBe(403);
  });

  it('builds a dashboard with only the sections each role may see', async () => {
    const dash = async (token: string) => (await get('/admin/dashboard', token)).json<AdminDashboard>();
    const full = await dash(admin);
    expect(full.people!.staff).toBeGreaterThanOrEqual(5);
    expect(full.orders!.perDay).toHaveLength(14);
    expect(full.money).not.toBeNull();
    const support = await dash(staff.support!);
    expect([support.people !== null, support.merchants !== null, support.orders, support.subscriptions, support.money]).toEqual([true, true, null, null, null]);
    expect(support.permissions).toContain('users.view');
    const merchants = (await get('/admin/merchants?status=active&limit=5', admin)).json<AdminMerchantRow[]>();
    expect(merchants.length).toBe(5);
    expect(merchants.every((m) => m.status === 'active')).toBe(true);
    expect((await get('/admin/users/search?q=0900000061', admin)).json<{ role: string }[]>()[0]!.role).toBe('ops');
    expect((await get('/admin/audit?limit=5', admin)).json<{ action: string }[]>().some((a) => a.action === 'user.access')).toBe(true);
    expect((await get('/admin/dashboard', await login(h.app, '0900000069'))).statusCode).toBe(403);
  });

  it('only admins change roles, and a role change signs the user out', async () => {
    const me = (await get('/me', staff.ops!)).json<UserProfile>();
    const patch = (token: string, role: string) => h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${me.id}/role`, headers: auth(token), payload: { role } });
    expect((await patch(staff.ops!, 'admin')).statusCode).toBe(403);
    expect((await patch(staff.finance!, 'admin')).statusCode).toBe(403);

    await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: phones.support } });
    const refresh = await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: phones.support, code: '123456' } });
    const { refreshToken } = refresh.json<{ refreshToken: string }>();
    const target = (await get('/me', staff.support!)).json<UserProfile>();
    expect((await h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${target.id}/role`, headers: auth(admin), payload: { role: 'citizen' } })).statusCode).toBe(200);
    expect((await h.app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } })).statusCode).toBe(401);
  });

  it('adds a custom employee with exactly the ticked permissions', async () => {
    const add = await h.app.inject({ method: 'POST', url: '/api/v1/admin/staff', headers: auth(admin), payload: { phone: '0900000068', name: 'موظف محافظ', role: 'staff', permissions: ['wallet.view', 'rides.view'] } });
    expect(add.statusCode).toBe(201);
    const profile = add.json<UserProfile>();
    expect([profile.role, profile.permissions]).toEqual(['staff', ['wallet.view', 'rides.view']]);

    const token = await login(h.app, '0900000068');
    expect((await get('/admin/wallet/summary', token)).statusCode).toBe(200);
    expect((await get('/admin/rides/summary', token)).statusCode).toBe(200);
    expect((await get('/admin/businesses', token)).statusCode).toBe(403);
    const board = (await get('/admin/dashboard', token)).json<AdminDashboard>();
    expect(board.permissions).toEqual(expect.arrayContaining(['dashboard.view', 'wallet.view', 'rides.view']));

    // Someone without `users.roles` cannot hand out access, and nobody grants what they lack.
    const ops = (await get('/me', staff.ops!)).json<UserProfile>();
    const grant = (token: string, payload: object) => h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${profile.id}/access`, headers: auth(token), payload });
    expect((await grant(staff.ops!, { role: 'staff', permissions: ['finance.manage'] })).statusCode).toBe(403);
    expect((await grant(admin, { role: 'staff', permissions: ['users.roles', 'wallet.view'] })).statusCode).toBe(200);
    const manager = await login(h.app, '0900000068');
    expect((await h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${ops.id}/access`, headers: auth(manager), payload: { role: 'staff', permissions: ['finance.manage'] } })).statusCode).toBe(403);
    expect((await h.app.inject({ method: 'PATCH', url: `/api/v1/admin/users/${ops.id}/access`, headers: auth(manager), payload: { role: 'staff', permissions: ['wallet.view'] } })).statusCode).toBe(403);
  });
});
