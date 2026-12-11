import { ACCOUNT_DELETE_PHRASE, type UserProfile } from '@dari/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth, createHarness, type Harness, login, loginAs } from './helpers/harness';

/** Data rights: a person can download everything Dari holds about them and erase their account. */
describe('account data rights (e2e)', () => {
  let h: Harness;
  const phone = '0900000071';
  const call = (method: 'GET' | 'PATCH' | 'DELETE', url: string, token: string, payload?: object) =>
    h.app.inject({ method, url: `/api/v1${url}`, headers: auth(token), ...(payload && { payload }) });

  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(() => h.close());

  it('exports the caller’s data as a downloadable file', async () => {
    const token = await login(h.app, phone);
    await call('PATCH', '/me', token, { name: 'سلمى' });
    const res = await call('GET', '/me/export', token);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment');
    const data = res.json<{ profile: UserProfile; orders: unknown[]; devices: unknown[] }>();
    expect(data.profile.name).toBe('سلمى');
    expect(Array.isArray(data.orders)).toBe(true);
    expect(data.devices.length).toBeGreaterThan(0);
  });

  it('erases the account only with the confirmation phrase, then the phone starts fresh', async () => {
    const otp = await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone } });
    expect(otp.statusCode).toBeLessThan(300);
    const verify = await h.app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: '123456' } });
    const { accessToken, refreshToken } = verify.json<{ accessToken: string; refreshToken: string }>();
    const before = (await call('GET', '/me', accessToken)).json<UserProfile>();

    expect((await call('DELETE', '/me', accessToken, { confirm: 'نعم' })).statusCode).toBe(400);
    const res = await call('DELETE', '/me', accessToken, { confirm: ACCOUNT_DELETE_PHRASE });
    expect(res.statusCode).toBe(200);

    const refresh = await h.app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken } });
    expect(refresh.statusCode).toBe(401);

    const again = await login(h.app, phone);
    const fresh = (await call('GET', '/me', again)).json<UserProfile>();
    expect(fresh.id).not.toBe(before.id);
    expect(fresh.name).toBeNull();
  });

  it('refuses for business owners and platform staff', async () => {
    const merchant = await loginAs(h.app, 'merchant');
    const owner = await call('DELETE', '/me', merchant, { confirm: ACCOUNT_DELETE_PHRASE });
    expect(owner.statusCode).toBe(409);
    expect(owner.json().error.code).toBe('OWNS_BUSINESS');

    const admin = await loginAs(h.app, 'admin');
    const staff = await call('DELETE', '/me', admin, { confirm: ACCOUNT_DELETE_PHRASE });
    expect(staff.json().error.code).toBe('STAFF_ACCOUNT');
  });
});
