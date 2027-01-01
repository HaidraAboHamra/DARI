import { type AuthTokens, type ExecutiveOverview, type NewStaffInvite, PARTNER_PERMISSIONS, type StaffInvite, type UserProfile } from '@dari/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { staffInvites } from '../src/infrastructure/database/schema';
import { newInvite } from '../src/modules/auth/invites.service';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

/** A colleague or partner joins from a link, with their own number and password. */
describe('staff invitations (e2e)', () => {
  let h: Harness;
  let admin: string;
  const partner = { name: 'شريك تجريبي', role: 'staff', permissions: [...PARTNER_PERMISSIONS] };
  const call = (method: 'GET' | 'POST' | 'DELETE' | 'PATCH', url: string, token?: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, ...(token && { headers: auth(token) }), ...(payload && { payload }) });
  const invite = async (input: object = partner, token = admin) => (await call('POST', '/admin/staff/invites', token, input)).json<NewStaffInvite>();
  const join = (token: string, phone: string, password = 'sesame-2027') => call('POST', `/auth/invites/${token}/register`, undefined, { phone, password });

  beforeAll(async () => {
    h = await createHarness();
    admin = await loginAs(h.app, 'admin');
  });
  afterAll(() => h.close());

  it('gives the invited person an account with exactly the chosen rights, once', async () => {
    const made = await invite();
    const pending = (await call('GET', '/admin/staff/invites', admin)).json<StaffInvite[]>();
    expect(pending.map((i) => i.id)).toEqual([made.id]);
    expect(JSON.stringify(pending)).not.toContain(made.token);
    expect((await call('GET', `/auth/invites/${made.token}`)).json()).toEqual({ name: partner.name, role: 'staff' });

    const res = await join(made.token, '0900000501');
    expect(res.statusCode).toBe(201);
    const session = res.json<AuthTokens>().accessToken;
    const me = (await call('GET', '/me', session)).json<UserProfile>();
    expect([me.name, me.role, [...me.permissions].sort(), me.phoneVerified]).toEqual([partner.name, 'staff', [...PARTNER_PERMISSIONS].sort(), false]);
    expect((await call('GET', '/admin/dashboard', session)).statusCode).toBe(200);
    expect((await call('GET', '/admin/users/search?role=team', session)).statusCode).toBe(403);
    expect((await call('GET', '/admin/staff/invites', session)).statusCode).toBe(403);
    expect((await call('POST', '/auth/password/login', undefined, { phone: '0900000501', password: 'sesame-2027' })).statusCode).toBe(200);

    expect((await call('GET', `/auth/invites/${made.token}`)).statusCode).toBe(404);
    expect((await join(made.token, '0900000502')).statusCode).toBe(409);
    expect((await call('GET', '/admin/staff/invites', admin)).json()).toEqual([]);
  });

  it('shows a partner how Dari is doing without telling who its customers are', async () => {
    const session = (await join((await invite()).token, '0900000507')).json<AuthTokens>().accessToken;
    const report = async (kind: string, token = session) => {
      const res = await call('GET', `/admin/reports/${kind}?range=30d`, token);
      return [res.statusCode, res.json<{ columns?: string[] }>().columns ?? []] as const;
    };
    expect((await report('orders', admin))[1]).toEqual(expect.arrayContaining(['العميل', 'الجوال']));
    for (const kind of ['orders', 'rides', 'transactions', 'merchants']) {
      const [status, columns] = await report(kind);
      expect([kind, status, columns.length > 5]).toEqual([kind, 200, true]);
      for (const personal of ['العميل', 'الجوال', 'الراكب', 'السائق', 'من', 'إلى']) expect(columns).not.toContain(personal);
    }
    expect((await report('customers'))[0]).toBe(403);
    const overview = (await call('GET', '/admin/overview?range=30d', session)).json<ExecutiveOverview>();
    expect(overview.topDrivers.every((d) => d.phone === '')).toBe(true);
  });

  it('never takes over a number that has an account: its owner signs in and accepts', async () => {
    const made = await invite();
    const phone = '0900000503';
    const mine = await login(h.app, phone);
    const refused = await join(made.token, phone);
    expect([refused.statusCode, refused.json<{ error: { code: string } }>().error.code]).toEqual([409, 'PHONE_TAKEN']);
    expect((await call('GET', `/auth/invites/${made.token}`)).statusCode).toBe(200);

    expect((await call('POST', `/auth/invites/${made.token}/accept`, admin)).statusCode).toBe(409);
    expect((await call('POST', `/auth/invites/${made.token}/accept`)).statusCode).toBe(401);
    const accepted = (await call('POST', `/auth/invites/${made.token}/accept`, mine)).json<AuthTokens>();
    expect((await call('GET', '/admin/dashboard', accepted.accessToken)).statusCode).toBe(200);
    expect((await call('GET', `/auth/invites/${made.token}`)).statusCode).toBe(404);
  });

  it('refuses more rights than the inviter holds, a cancelled link and an expired one', async () => {
    const lead = await invite({ name: 'مسؤول الفريق', role: 'staff', permissions: ['dashboard.view', 'users.roles'] });
    const leader = (await join(lead.token, '0900000504')).json<AuthTokens>().accessToken;
    for (const input of [{ ...partner, role: 'admin' }, { ...partner, permissions: ['users.roles'] }, partner]) {
      expect((await call('POST', '/admin/staff/invites', leader, input)).statusCode).toBe(403);
    }
    expect((await call('POST', '/admin/staff/invites', admin, { ...partner, role: 'citizen' })).statusCode).toBe(400);
    const allowed = await invite({ name: 'زميل', role: 'staff', permissions: ['dashboard.view'] }, leader);

    expect((await call('DELETE', `/admin/staff/invites/${allowed.id}`, admin)).statusCode).toBe(204);
    expect((await join(allowed.token, '0900000505')).statusCode).toBe(409);

    const late = await newInvite(h.db, { ...partner, role: 'staff', permissions: [...PARTNER_PERMISSIONS] }, null);
    await h.db.update(staffInvites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(staffInvites.id, late.id));
    expect((await call('GET', `/auth/invites/${late.token}`)).statusCode).toBe(404);
    expect((await join(late.token, '0900000505')).statusCode).toBe(409);
    const weak = await newInvite(h.db, { ...partner, role: 'staff', permissions: [] }, null);
    expect((await join(weak.token, '0900000506', '0900000506')).statusCode).toBe(400);
  });
});
