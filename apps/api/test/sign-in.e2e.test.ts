import { generateKeyPairSync, sign } from 'node:crypto';
import type { AccountSecurity, AuthTokens, LoginMethods, ProviderResult, RecoveryCode, UserProfile } from '@dari/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessions, users } from '../src/infrastructure/database/schema';
import { auth, createHarness, type Harness, login, loginAs, SEED_PHONES } from './helpers/harness';
import { businessByName } from './helpers/lookup';

vi.hoisted(() => {
  process.env.TELEGRAM_LOGIN_CLIENT_ID = '777000';
  process.env.TELEGRAM_LOGIN_CLIENT_SECRET = 'telegram-secret';
  process.env.GOOGLE_CLIENT_ID = 'google-client';
  process.env.GOOGLE_CLIENT_SECRET = 'google-secret';
});

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] };
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
function idToken(claims: Record<string, unknown>): string {
  const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ exp: Math.floor(Date.now() / 1000) + 300, ...claims })}`;
  return `${body}.${sign('RSA-SHA256', Buffer.from(body), privateKey).toString('base64url')}`;
}

/** Password, recovery code, Telegram and Google: every way in, and who may not use it. */
describe('sign-in (e2e)', () => {
  let h: Harness;
  /** What the provider's token endpoint answers next. */
  let claims: Record<string, unknown> = {};
  let tokenRequest: URLSearchParams | null = null;

  const call = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object, token?: string) =>
    h.app.inject({ method, url: `/api/v1${url}`, ...(payload && { payload }), ...(token && { headers: auth(token) }) });
  const register = (phone: string, password = 'qamar-2027', name = 'رنا') => call('POST', '/auth/password/register', { phone, password, name });
  const signIn = (phone: string, password: string) => call('POST', '/auth/password/login', { phone, password });

  beforeAll(async () => {
    h = await createHarness();
    const real = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === 'https://oauth.telegram.org/token' || url === 'https://oauth2.googleapis.com/token') {
        tokenRequest = new URLSearchParams(String(init?.body));
        return Response.json({ id_token: idToken(claims) });
      }
      if (url.endsWith('/jwks.json') || url.endsWith('/v3/certs')) return Response.json(jwks);
      return real(input, init);
    });
  });
  beforeEach(() => {
    tokenRequest = null;
  });
  afterAll(async () => {
    vi.restoreAllMocks();
    await h.close();
  });

  it('tells the login screens what works', async () => {
    expect((await call('GET', '/auth/methods')).json<LoginMethods>()).toEqual({ password: true, code: 'test', telegram: true, google: true, supportPhone: null });
  });

  it('opens an account with a password and signs in again', async () => {
    const res = await register('0956000001');
    expect(res.statusCode).toBe(201);
    expect(res.json<AuthTokens>().user).toMatchObject({ phone: '+963956000001', name: 'رنا', phoneVerified: false, role: 'citizen' });

    const again = await signIn('956000001', 'qamar-2027');
    expect(again.statusCode).toBe(200);
    const security = await call('GET', '/auth/security', undefined, again.json<AuthTokens>().accessToken);
    expect(security.json<AccountSecurity>()).toEqual({ phoneVerified: false, hasPassword: true, identities: [] });
    expect(JSON.stringify(again.json())).not.toContain('scrypt');
  });

  it('refuses weak passwords and the phone number as a password', async () => {
    for (const password of ['1234567', '12345678', 'aaaaaaaa', '0956000002', '956000002']) {
      const res = await register('0956000002', password);
      expect([password, res.statusCode]).toEqual([password, 400]);
      expect(res.json().error.details[0].path).toBe('password');
    }
  });

  it('never lets a sign-up take a number that already has an account', async () => {
    for (const phone of [SEED_PHONES.admin, SEED_PHONES.citizen, '0956000001']) {
      const res = await register(phone, 'another-pass');
      expect([res.statusCode, res.json().error.code]).toEqual([409, 'PHONE_TAKEN']);
    }
    expect((await signIn(SEED_PHONES.admin, 'another-pass')).statusCode).toBe(401);
  });

  it('answers a wrong password and an unknown number the same way, then slows guessing down', async () => {
    await register('0956000003');
    const wrong = await signIn('0956000003', 'not-the-password');
    const unknown = await signIn('0956999999', 'not-the-password');
    expect([wrong.statusCode, unknown.statusCode]).toEqual([401, 401]);
    expect(wrong.json().error.message).toBe(unknown.json().error.message);
    for (let i = 0; i < 9; i++) await signIn('0956000003', 'not-the-password');
    expect((await signIn('0956000003', 'qamar-2027')).statusCode).toBe(429);
  });

  it('gives the number to whoever proves it: an earlier sign-up loses its password and sessions', async () => {
    const stranger = (await register('0956000004', 'stranger-pass', 'غريب')).json<AuthTokens>();
    const owner = await login(h.app, '0956000004');
    const me = (await call('GET', '/me', undefined, owner)).json<UserProfile>();
    expect(me).toMatchObject({ id: stranger.user.id, phoneVerified: true });
    expect((await signIn('0956000004', 'stranger-pass')).statusCode).toBe(401);
    expect((await call('POST', '/auth/refresh', { refreshToken: stranger.refreshToken })).statusCode).toBe(401);
    expect((await call('GET', '/auth/security', undefined, owner)).json<AccountSecurity>().hasPassword).toBe(false);
  });

  it('keeps the password when the signed-in owner confirms their own number', async () => {
    const mine = (await register('0956000005')).json<AuthTokens>();
    await call('POST', '/auth/otp/request', { phone: '0956000005' });
    const ok = await call('POST', '/auth/otp/verify', { phone: '0956000005', code: '123456' }, mine.accessToken);
    expect(ok.json<AuthTokens>().user).toMatchObject({ id: mine.user.id, phoneVerified: true });
    expect((await signIn('0956000005', 'qamar-2027')).statusCode).toBe(200);
  });

  it('changes a password only with the current one, and signs the other devices out', async () => {
    const phone = (await register('0956000006')).json<AuthTokens>();
    const laptop = (await signIn('0956000006', 'qamar-2027')).json<AuthTokens>();
    const refused = await call('PUT', '/auth/password', { password: 'shams-2027', current: 'wrong' }, phone.accessToken);
    expect([refused.statusCode, refused.json().error.details[0].path]).toEqual([400, 'current']);
    expect((await call('PUT', '/auth/password', { password: 'shams-2027', current: 'qamar-2027' }, phone.accessToken)).statusCode).toBe(204);
    expect((await signIn('0956000006', 'qamar-2027')).statusCode).toBe(401);
    expect((await signIn('0956000006', 'shams-2027')).statusCode).toBe(200);
    expect((await call('POST', '/auth/refresh', { refreshToken: laptop.refreshToken })).statusCode).toBe(401);
    expect((await call('POST', '/auth/refresh', { refreshToken: phone.refreshToken })).statusCode).toBe(200);
  });

  it('recovers an account with a one-time code from staff', async () => {
    const admin = await loginAs(h.app, 'admin');
    const { user } = (await register('0956000007')).json<AuthTokens>();
    const issue = async (id: string, token = admin) => call('POST', `/admin/customers/${id}/recovery-code`, undefined, token);
    const { code } = (await issue(user.id)).json<RecoveryCode>();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    const typed = `${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`;
    const back = await call('POST', '/auth/password/recover', { phone: '0956000007', code: typed, password: 'najma-2027' });
    expect(back.json<AuthTokens>().user).toMatchObject({ id: user.id, phoneVerified: true });
    expect((await signIn('0956000007', 'najma-2027')).statusCode).toBe(200);
    expect((await call('POST', '/auth/password/recover', { phone: '0956000007', code, password: 'najma-2028' })).statusCode).toBe(401);

    // Five wrong tries burn the next code.
    const second = (await issue(user.id)).json<RecoveryCode>().code;
    for (let i = 0; i < 5; i++) expect((await call('POST', '/auth/password/recover', { phone: '0956000007', code: 'AAAAAAAA', password: 'najma-2028' })).statusCode).toBe(401);
    expect((await call('POST', '/auth/password/recover', { phone: '0956000007', code: second, password: 'najma-2028' })).statusCode).toBe(401);

    // An employee who may help customers still cannot open a colleague's account.
    const helper = await login(h.app, '0956000008');
    const helperId = (await call('GET', '/me', undefined, helper)).json<UserProfile>().id;
    const access = await call('PATCH', `/admin/users/${helperId}/access`, { role: 'staff', permissions: ['users.view', 'customers.manage'] }, admin);
    expect(access.statusCode).toBeLessThan(300);
    const staff = await login(h.app, '0956000008');
    const adminId = (await call('GET', '/me', undefined, admin)).json<UserProfile>().id;
    expect((await issue(adminId, staff)).statusCode).toBe(403);
    expect((await issue(user.id, staff)).statusCode).toBe(201);
  });

  it('gives no rights to a number its account never proved', async () => {
    const admin = await loginAs(h.app, 'admin');
    const merchant = await loginAs(h.app, 'merchant');
    const { user } = (await register('0956000009')).json<AuthTokens>();
    const shop = await businessByName(h.app, 'مطعم الشام');
    const promote = () => call('PATCH', `/admin/users/${user.id}/role`, { role: 'support' }, admin);
    const hire = () => call('POST', `/merchant/businesses/${shop.id}/members`, { phone: '0956000009', role: 'cashier' }, merchant);

    for (const res of [await promote(), await hire()]) expect([res.statusCode, res.json().error.code]).toEqual([409, 'PHONE_UNVERIFIED']);
    expect((await call('POST', `/admin/customers/${user.id}/confirm-phone`, undefined, admin)).statusCode).toBe(204);
    expect((await hire()).statusCode).toBeLessThan(300);
    expect((await promote()).statusCode).toBe(200);

    // A colleague added before ever signing up proves nothing, and nobody can sign up over them.
    expect((await call('POST', '/admin/staff', { phone: '0956000010', role: 'support', permissions: [] }, admin)).statusCode).toBeLessThan(300);
    expect((await register('0956000010')).statusCode).toBe(409);
    const [colleague] = await h.db.select().from(users).where(eq(users.phone, '+963956000010'));
    expect(colleague!.phoneVerifiedAt).toBeNull();
  });

  // ── Telegram and Google ──
  const start = async (provider: string, body: object = {}, token?: string) => {
    const res = await call('POST', `/auth/provider/${provider}/start`, body, token);
    return res.json<{ url: string; state: string; secret: string | null }>();
  };
  const finish = (provider: string, state: string) => call('POST', `/auth/provider/${provider}/finish`, { code: 'provider-code', state });
  const telegram = (sub: string, phone: string | null, more: object = {}) => ({
    iss: 'https://oauth.telegram.org', aud: '777000', sub, name: 'ليلى', preferred_username: 'laila', ...(phone && { phone_number: phone }), ...more,
  });

  it('signs in with Telegram: the verified number is the account', async () => {
    const trip = await start('telegram', { next: '/orders' });
    const url = new URL(trip.url);
    expect(`${url.origin}${url.pathname}`).toBe('https://oauth.telegram.org/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: '777000', response_type: 'code', code_challenge_method: 'S256', redirect_uri: 'http://localhost:3000/auth/callback/telegram', state: trip.state });

    claims = telegram('tg-1', '963956000011');
    const res = (await finish('telegram', trip.state)).json<ProviderResult>();
    expect(res).toMatchObject({ kind: 'signed_in', next: '/orders', tokens: { user: { phone: '+963956000011', name: 'ليلى', phoneVerified: true } } });
    expect(tokenRequest!.get('code_verifier')).toBeTruthy();

    // The state works once.
    expect((await finish('telegram', trip.state)).statusCode).toBe(401);
    // Next time the Telegram account alone is enough.
    claims = telegram('tg-1', null);
    const again = (await finish('telegram', (await start('telegram')).state)).json<ProviderResult>();
    expect(again).toMatchObject({ kind: 'signed_in', tokens: { user: { phone: '+963956000011' } } });
  });

  it('does not take a number Telegram says it has not verified', async () => {
    claims = telegram('tg-2', '963956000018', { phone_number_verified: false });
    expect((await finish('telegram', (await start('telegram')).state)).json<ProviderResult>()).toMatchObject({ kind: 'needs_phone', name: 'ليلى' });
    expect(await h.db.select().from(users).where(eq(users.phone, '+963956000018'))).toHaveLength(0);
  });

  it('refuses tokens that are not for Dari', async () => {
    const bad = [
      telegram('tg-9', '963956000012', { aud: 'someone-else' }),
      telegram('tg-9', '963956000012', { iss: 'https://evil.example' }),
      telegram('tg-9', '963956000012', { exp: Math.floor(Date.now() / 1000) - 600 }),
      telegram('tg-9', '963956000012', { nonce: 'not-ours' }),
    ];
    for (const c of bad) {
      claims = c;
      expect((await finish('telegram', (await start('telegram')).state)).statusCode).toBe(401);
    }
    expect(await h.db.select().from(users).where(eq(users.phone, '+963956000012'))).toHaveLength(0);
  });

  it('asks for the number once after Google, and never hands out an existing account', async () => {
    claims = { iss: 'https://accounts.google.com', aud: 'google-client', sub: 'g-1', email: 'rana@example.com', name: 'رنا' };
    const first = (await finish('google', (await start('google')).state)).json<ProviderResult>();
    if (first.kind !== 'needs_phone') throw new Error(`unexpected ${first.kind}`);
    const taken = await call('POST', '/auth/provider/complete', { ticket: first.ticket, phone: SEED_PHONES.citizen });
    expect([taken.statusCode, taken.json().error.code]).toEqual([409, 'PHONE_TAKEN']);
    const done = await call('POST', '/auth/provider/complete', { ticket: first.ticket, phone: '0956000013' });
    expect(done.json<AuthTokens>().user).toMatchObject({ phone: '+963956000013', name: 'رنا', phoneVerified: false });
    expect((await call('POST', '/auth/provider/complete', { ticket: first.ticket, phone: '0956000014' })).statusCode).toBe(401);

    const again = (await finish('google', (await start('google')).state)).json<ProviderResult>();
    expect(again).toMatchObject({ kind: 'signed_in', tokens: { user: { phone: '+963956000013' } } });
  });

  it('links and unlinks from the account, and never locks the owner out', async () => {
    const mine = (await register('0956000015')).json<AuthTokens>();
    claims = telegram('tg-15', '963956000015');
    expect((await start('telegram', { link: true })).url).toBeUndefined();
    const linked = (await finish('telegram', (await start('telegram', { link: true }, mine.accessToken)).state)).json<ProviderResult>();
    expect(linked).toMatchObject({ kind: 'linked', provider: 'telegram' });
    expect((await call('GET', '/auth/security', undefined, mine.accessToken)).json<AccountSecurity>()).toMatchObject({ phoneVerified: true, hasPassword: true, identities: [{ provider: 'telegram', label: '@laila' }] });

    // Someone else cannot link the same Telegram account.
    const other = (await register('0956000016')).json<AuthTokens>();
    expect((await finish('telegram', (await start('telegram', { link: true }, other.accessToken)).state)).json().error.code).toBe('IDENTITY_TAKEN');

    expect((await call('DELETE', '/auth/provider/telegram', undefined, mine.accessToken)).statusCode).toBe(204);
    claims = telegram('tg-17', '963956000017');
    const only = (await finish('telegram', (await start('telegram')).state)).json<ProviderResult>();
    if (only.kind !== 'signed_in') throw new Error('not signed in');
    expect((await call('DELETE', '/auth/provider/telegram', undefined, only.tokens.accessToken)).json().error.code).toBe('LAST_SIGN_IN');
  });

  it('hands the result back to the app only with the app\'s own secret', async () => {
    claims = telegram('tg-1', null);
    const trip = await start('telegram', { client: 'app' });
    const res = (await finish('telegram', trip.state)).json<ProviderResult>();
    if (res.kind !== 'handoff') throw new Error(`unexpected ${res.kind}`);
    expect((await call('POST', '/auth/provider/handoff', { code: res.code, secret: 'x'.repeat(43) })).statusCode).toBe(401);

    const second = await start('telegram', { client: 'app' });
    const ok = (await finish('telegram', second.state)).json<ProviderResult>();
    if (ok.kind !== 'handoff') throw new Error(`unexpected ${ok.kind}`);
    const collected = (await call('POST', '/auth/provider/handoff', { code: ok.code, secret: second.secret! })).json<ProviderResult>();
    expect(collected).toMatchObject({ kind: 'signed_in', tokens: { user: { phone: '+963956000011' } } });
    expect((await call('POST', '/auth/provider/handoff', { code: ok.code, secret: second.secret! })).statusCode).toBe(401);
  });

  it('survives two requests refreshing at once, and still catches a stolen token', async () => {
    const { refreshToken } = (await register('0956000018')).json<AuthTokens>();
    const first = (await call('POST', '/auth/refresh', { refreshToken })).json<AuthTokens>();
    const parallel = await call('POST', '/auth/refresh', { refreshToken });
    expect(parallel.statusCode).toBe(200);
    expect(parallel.json<AuthTokens>().refreshToken).toBeNull();
    expect((await call('GET', '/me', undefined, parallel.json<AuthTokens>().accessToken)).statusCode).toBe(200);

    // Much later the same old token is a replay: the whole session ends.
    await h.db.update(sessions).set({ lastUsedAt: sql`now() - interval '5 minutes'` }).where(eq(sessions.userId, first.user.id));
    expect((await call('POST', '/auth/refresh', { refreshToken })).statusCode).toBe(401);
    expect((await call('POST', '/auth/refresh', { refreshToken: first.refreshToken })).statusCode).toBe(401);
  });
});
