import type { UserProfile } from '@dari/contracts';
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
    };
    const allowed: Record<string, string[]> = {
      ops: ['insights', 'businesses', 'users'],
      sales: ['insights', 'businesses'],
      finance: ['revenue', 'ledger', 'departments'],
      support: ['businesses', 'users'],
      moderator: ['businesses'],
    };
    for (const [role, token] of Object.entries(staff)) {
      for (const [name, url] of Object.entries(routes)) {
        const status = (await get(url, token)).statusCode;
        expect([role, name, status === 403 ? 'denied' : 'ok']).toEqual([role, name, allowed[role]!.includes(name) ? 'ok' : 'denied']);
      }
    }
    for (const url of Object.values(routes)) expect((await get(url, admin)).statusCode).not.toBe(403);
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
});
