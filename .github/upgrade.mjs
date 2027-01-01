// TEMPORARY: the whole upgrade as the server does it. The published version runs with people in the middle of orders, deliveries and
// rides; the new version takes over the same volumes; then everyone finishes what they started. A second, production-like install
// (no demo data, no code by phone) checks the owner's first sign-in and a new customer's.
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const T = { name: 'dari', api: 4100, web: 3100 }, P = { name: 'dari-prod', api: 4200, web: 3200 };
const OWNER = '0933000111';
const secret = { POSTGRES_PASSWORD: 'rehearsal', JWT_SECRET: 'rehearsal-not-a-secret-rehearsal-not-a-secret' };
const env = (p, more) => writeFileSync(`/tmp/${p.name}.env`, Object.entries({ ...secret, API_PORT: p.api, WEB_PORT: p.web, ...more }).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
env(T, { PUBLIC_URL: `http://localhost:${T.web}`, OTP_DEV_CODE: '123456' });
env(P, { PUBLIC_URL: 'https://rehearsal.example', NODE_ENV: 'production', DARI_MODE: 'production', ADMIN_PHONE: OWNER, SMS_PROVIDER: 'http', SMS_HTTP_URL: 'http://127.0.0.1:9/none', COOKIE_SECURE: 'true' });

const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 2 ** 28 });
const dc = (p, version, ...args) => sh('docker', ['compose', '-p', p.name, '--env-file', `/tmp/${p.name}.env`, '-f', `${version}/deploy/vps/docker-compose.yml`, ...args]);
const sql = (p, q) => dc(p, 'new', 'exec', '-T', 'postgres', 'psql', '-U', 'dari', '-d', 'dari', '-At', '-F', ' ', '-c', q).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const say = (...a) => console.log('LOOK', ...a);
const check = (ok, what, more = '') => { if (!ok) failed++; say(ok ? 'ok  ' : 'FAIL', what, more); return ok; };
const step = async (name, run) => { const from = Date.now(); try { const r = await run(); say('----', name, `${Math.round((Date.now() - from) / 1000)}s`); return r; } catch (e) { failed++; say('FAIL', name, String(e?.stderr || e).slice(0, 900)); } };
const call = async (p, who, method, path, body) => {
  const r = await fetch(`http://127.0.0.1:${p.api}/api/v1${path}`, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(who && { authorization: `Bearer ${who.accessToken}` }) }, ...(body && { body: JSON.stringify(body) }) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const status = (p, who, method, path, body) => call(p, who, method, path, body).then(() => 200, (e) => Number(/ (\d{3}) /.exec(e.message)?.[1] ?? 0));
const up = async (url, seconds = 120) => { for (let i = 0; i < seconds * 4; i++) { if (await fetch(url).then((r) => r.ok, () => false)) return; await wait(250); } throw new Error(`${url} did not come up`); };
const until = async (what, read, seconds = 60) => { for (let i = 0; i < seconds; i++) { const v = await read(); if (v) return v; await wait(1000); } throw new Error(`waited ${seconds}s for ${what}`); };
const items = (r) => (Array.isArray(r) ? r : r.items);

await step('images', () => Promise.all(['old', 'new'].flatMap((v) => ['api', 'web'].map((app) => new Promise((ok, bad) => {
  spawn('docker', ['build', '-q', '-f', `${v}/apps/${app}/Dockerfile`, '-t', `dari-${app}:${v}`, v], { stdio: 'inherit' }).on('exit', (code) => (code ? bad(new Error(`build ${v} ${app}`)) : ok()));
})))));
const use = (v) => ['api', 'web'].forEach((app) => sh('docker', ['tag', `dari-${app}:${v}`, `dari-${app}:local`]));
const start = async (p, v) => { dc(p, v, 'up', '-d', '--no-build'); await Promise.all([up(`http://127.0.0.1:${p.api}/health/ready`), up(`http://127.0.0.1:${p.web}/login`)]); };

await step('the published version', async () => { use('old'); await start(T, 'old'); await start(P, 'old'); });

// ── A busy day on the published version ──
const PHONES = { admin: '0900000001', merchant: '0900000002', courier: '0900000003', buyer: '0900000005', driver: '0900000021', rider: '0900000022', late: '0900000023' };
const me = {}, orders = {}, rides = {}, tasks = {};
const DOOR = { text: 'الحي الشمالي، بناء 4', location: { lat: 35.0162, lng: 37.0519 } }, SHOP_AREA = { text: 'وسط المدينة، قرب الساعة', location: { lat: 35.0105, lng: 37.0552 } };
const driverAt = { lat: 35.0158, lng: 37.0522 };
let shop, dish;
await step('people sign in on the published version', async () => {
  for (const [who, phone] of Object.entries(PHONES)) { await call(T, null, 'POST', '/auth/otp/request', { phone }); me[who] = await call(T, null, 'POST', '/auth/otp/verify', { phone, code: '123456' }); }
  sql(T, `update businesses set opening_hours = '${JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '00:00', close: '23:59' })))}'::jsonb`);
  shop = items(await call(T, null, 'GET', '/businesses?city=salamiyah&vertical=food&limit=50')).find((b) => b.name === 'مطعم الشام');
  dish = items(await call(T, null, 'GET', `/businesses/${shop.id}/products`)).find((p) => !p.options.length && p.isAvailable);
  await call(T, me.admin, 'POST', '/admin/wallet/adjust', { phone: PHONES.buyer, amount: 1_000_000, reason: 'رصيد للتجربة' });
  await call(T, me.admin, 'POST', '/admin/wallet/adjust', { phone: PHONES.driver, amount: 100_000, reason: 'رصيد للتجربة' });
});
const place = (more = {}) => call(T, me.buyer, 'POST', '/orders', { businessId: shop.id, items: [{ productId: dish.id, quantity: 2 }], fulfillment: 'delivery', address: DOOR, payment: 'cash', ...more });
const move = async (o, ...list) => { for (const s of list) await call(T, me.merchant, 'PATCH', `/orders/${o.id}/status`, { status: s }); };
const taskOf = (o) => until('the delivery of an order', () => sql(T, `select id from delivery_tasks where order_id = '${o.id}'`), 20);
await step('orders, deliveries and rides in every state', async () => {
  orders.waiting = await place();
  orders.wallet = await place({ payment: 'wallet' });
  orders.pickup = await place({ fulfillment: 'pickup', address: undefined }); await move(orders.pickup, 'accepted');
  orders.taken = await place(); await move(orders.taken, 'accepted', 'preparing', 'ready');
  orders.moving = await place({ payment: 'wallet' }); await move(orders.moving, 'accepted', 'preparing', 'ready');
  orders.done = await place(); await move(orders.done, 'accepted', 'preparing', 'ready');
  for (const k of ['taken', 'moving', 'done']) await call(T, me.courier, 'POST', `/deliveries/${await taskOf(orders[k])}/claim`);
  for (const k of ['moving', 'done']) await call(T, me.courier, 'PATCH', `/deliveries/${await taskOf(orders[k])}/status`, { status: 'picked_up' });
  await call(T, me.courier, 'PATCH', `/deliveries/${await taskOf(orders.done)}/status`, { status: 'delivered' });
  const errand = (type, more = {}) => call(T, me.buyer, 'POST', '/deliveries', { citySlug: 'salamiyah', type, pickup: SHOP_AREA, dropoff: DOOR, itemDescription: 'كيس فيه أغراض', ...more });
  tasks.parcel = await errand('citizen_to_citizen');
  tasks.buy = await errand('buy_for_me'); await call(T, me.courier, 'POST', `/deliveries/${tasks.buy.id}/claim`);
  await call(T, me.driver, 'POST', '/driver/apply', { vehicleType: 'car', make: 'كيا', model: 'ريو', color: 'أبيض', plate: '123456 حماة' });
  await call(T, me.admin, 'POST', `/admin/rides/drivers/${me.driver.user.id}/review`, { status: 'approved' });
  await call(T, me.driver, 'POST', '/driver/ping', { ...driverAt, online: true });
  const ride = (who, more = {}) => call(T, who, 'POST', '/rides', { city: 'salamiyah', pickup: DOOR, dropoff: SHOP_AREA, vehicleType: 'car', payment: 'cash', key: randomUUID(), ...more });
  rides.going = await ride(me.rider); await call(T, me.driver, 'POST', `/driver/rides/${rides.going.id}/accept`);
  rides.booked = await ride(me.buyer, { scheduledAt: new Date(Date.now() + 5 * 3600_000).toISOString() });
  rides.searching = await ride(me.late);
});
const COUNTS = `select c.relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I', c.relname), false, true, '')))[1]::text::bigint from pg_class c where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace order by 1`;
const counts = () => Object.fromEntries(sql(T, COUNTS).split('\n').map((l) => l.split(' ')));
const before = counts(), was = Object.fromEntries(Object.entries(orders).map(([k, o]) => [k, sql(T, `select status, total, payment from orders where id = '${o.id}'`)]));
const MONEY = `select coalesce(sum(balance) filter (where owner_type <> 'system'), 0), coalesce(sum(balance), 0) from wallet_accounts`;
const moneyBefore = sql(T, MONEY);

// ── The upgrade ──
const gaps = { api: 0, web: 0 };
let watching = true;
const watch = (k, url) => (async () => { while (watching) { const from = Date.now(); const ok = await fetch(url, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false); await wait(200); if (!ok) gaps[k] += Date.now() - from; } })();
await step('the upgrade', async () => {
  use('new');
  const watchers = [watch('api', `http://127.0.0.1:${T.api}/health/live`), watch('web', `http://127.0.0.1:${T.web}/login`)];
  try { await start(T, 'new'); } finally { watching = false; await Promise.all(watchers); }
  await start(P, 'new');
});
const settled = new Date().toISOString();
say('away during the upgrade', JSON.stringify(gaps));
const after = counts();
const fewer = Object.keys(before).filter((k) => Number(after[k] ?? -1) < Number(before[k]));
check(!fewer.length, 'no table lost a row', fewer.map((k) => `${k} ${before[k]} → ${after[k]}`).join(', '));
say('rows added by the seed', Object.keys(after).filter((k) => before[k] !== undefined && after[k] !== before[k]).map((k) => `${k} +${after[k] - before[k]}`).join(', ') || 'none');
for (const [k, o] of Object.entries(orders)) check(sql(T, `select status, total, payment from orders where id = '${o.id}'`) === was[k], `order «${k}» is as it was`, was[k]);
check(sql(T, MONEY) === moneyBefore, 'balances are as they were', moneyBefore);

// ── Everyone carries on ──
await step('the same sessions keep working', async () => { for (const who of Object.keys(me)) { const t = await call(T, null, 'POST', '/auth/refresh', { refreshToken: me[who].refreshToken }); me[who] = { ...me[who], ...t, refreshToken: t.refreshToken ?? me[who].refreshToken }; } });
await step('the customer opens every old order, delivery and ride', async () => {
  const mine = items(await call(T, me.buyer, 'GET', '/orders?limit=50')).map((o) => o.id);
  check(Object.values(orders).every((o) => mine.includes(o.id)), 'all orders are listed');
  for (const o of Object.values(orders)) { await call(T, me.buyer, 'GET', `/orders/${o.id}`); await call(T, me.buyer, 'GET', `/orders/${o.id}/delivery`); }
  for (const t of Object.values(tasks)) await call(T, me.buyer, 'GET', `/deliveries/${t.id}`);
  check(items(await call(T, me.buyer, 'GET', '/rides/upcoming')).some((r) => r.id === rides.booked.id), 'the booked ride is still booked');
});
const home = () => call(T, me.courier, 'GET', '/courier');
const finish = async (id) => {
  for (let i = 0; i < 8; i++) {
    const t = (await home()).tasks.find((x) => x.id === id);
    if (!t) return sql(T, `select status from delivery_tasks where id = '${id}'`);
    if (t.type === 'buy_for_me' && t.status === 'assigned' && !t.receipt) { await call(T, me.courier, 'POST', `/courier/tasks/${id}/receipt`, { amount: 20_000 }); continue; }
    if (t.receipt?.pending) { await call(T, me.buyer, 'POST', `/deliveries/${id}/receipt`, { approve: true }); continue; }
    const next = ['arrived_pickup', 'picked_up', 'arrived_dropoff', 'delivered'].find((s) => t.nextSteps.includes(s));
    await call(T, me.courier, 'POST', `/courier/tasks/${id}/step`, { step: next, ...(next === 'delivered' && { code: (await call(T, me.buyer, 'GET', `/deliveries/${id}`)).code }) });
  }
  return 'unfinished';
};
await step('the courier finishes what was in hand', async () => {
  const h = await home();
  check(h.courier?.status === 'approved', 'an old courier is an approved courier', JSON.stringify({ tasks: h.tasks.length, cashMode: h.courier?.cashMode }));
  await call(T, me.courier, 'POST', '/courier/ping', { ...driverAt, online: true });
  for (const [k, id] of [['moving', await taskOf(orders.moving)], ['taken', await taskOf(orders.taken)], ['buy', tasks.buy.id]]) check((await finish(id)) === 'delivered', `old delivery «${k}» reaches the door`);
  for (const k of ['moving', 'taken']) check((await call(T, me.buyer, 'GET', `/orders/${orders[k].id}`)).status === 'delivered', `old order «${k}» is delivered`);
});
const take = (id) => until('the courier to be offered it', async () => {
  await call(T, me.courier, 'POST', '/courier/ping', { ...driverAt, online: true });
  const h = await home();
  if (h.tasks.some((t) => t.id === id)) return true;
  for (const o of h.offers) await call(T, me.courier, 'POST', `/courier/offers/${o.id}/accept`).catch(() => null);
  return false;
}, 40);
await step('what nobody had taken finds the courier by itself', async () => {
  await take(tasks.parcel.id);
  check((await finish(tasks.parcel.id)) === 'delivered', 'the old parcel request is delivered');
});
await step('orders placed before are prepared and delivered after', async () => {
  for (const k of ['waiting', 'wallet']) {
    await move(orders[k], 'accepted', 'preparing', 'ready');
    const id = await taskOf(orders[k]);
    await take(id);
    check((await finish(id)) === 'delivered', `order «${k}» is delivered`);
  }
  await move(orders.pickup, 'preparing', 'ready', 'picked_up');
  check((await call(T, me.buyer, 'GET', `/orders/${orders.pickup.id}`)).status === 'picked_up', 'the pickup order is handed over');
});
await step('the ride that was under way ends', async () => {
  const h = await call(T, me.driver, 'GET', '/driver');
  check(h.driver?.activeRide?.id === rides.going.id, 'the driver still has the ride');
  const { pin } = await call(T, me.rider, 'GET', `/rides/${rides.going.id}`);
  for (const body of [{ status: 'arrived' }, { status: 'in_progress', pin }, { status: 'completed' }]) await call(T, me.driver, 'POST', `/driver/rides/${rides.going.id}/advance`, body);
  check((await call(T, me.rider, 'GET', `/rides/${rides.going.id}`)).status === 'completed', 'the ride is completed');
  check(['no_drivers', 'searching', 'accepted'].includes((await call(T, me.late, 'GET', `/rides/${rides.searching.id}`)).status), 'the waiting rider has an answer', (await call(T, me.late, 'GET', `/rides/${rides.searching.id}`)).status);
});
check(sql(T, 'select count(*) from (select 1 from wallet_entries group by tx_id having sum(amount) <> 0) x') === '0', 'every movement of money balances');
check(sql(T, 'select count(*) from wallet_accounts a where a.balance <> coalesce((select sum(e.amount) from wallet_entries e where e.account_id = a.id), 0)') === '0', 'every balance equals its entries');
say('balances now', sql(T, MONEY));

// ── A production-like install ──
await step('the owner signs in for the first time', async () => {
  say('before', sql(P, 'select count(*), count(*) filter (where role = \'admin\') from users'), 'people, admins;', sql(P, 'select count(*) from businesses'), 'shops');
  const methods = await call(P, null, 'GET', '/auth/methods');
  say('ways to sign in', JSON.stringify(methods));
  const printed = dc(P, 'new', 'exec', '-T', 'api', 'node', 'dist/cli/recovery-code.js', OWNER);
  const code = /([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(printed)?.[1];
  check(!!code, 'the server prints a code for the owner');
  const password = randomUUID();
  const owner = await call(P, null, 'POST', '/auth/password/recover', { phone: OWNER, code, password });
  check(owner.user.role === 'admin', 'the owner is in, as admin');
  check((await status(P, null, 'POST', '/auth/password/recover', { phone: OWNER, code, password })) >= 400, 'the code works once');
  check((await call(P, null, 'POST', '/auth/password/login', { phone: OWNER, password })).user.role === 'admin', 'next time the password is enough');
  for (const path of ['/admin/couriers', '/admin/deliveries', '/admin/rides/summary', '/admin/wallet/summary', '/admin/delivery-settings']) check((await status(P, owner, 'GET', path)) === 200, `opens ${path}`);
});
await step('a new customer in an empty city', async () => {
  const customer = await call(P, null, 'POST', '/auth/password/register', { phone: '0944000222', password: randomUUID(), name: 'زبون جديد' });
  const q = await call(P, customer, 'POST', '/deliveries/quote', { citySlug: 'salamiyah', pickup: SHOP_AREA.location, dropoff: DOOR.location });
  check(q.fee > 0, 'an errand has a price', JSON.stringify(q));
  const r = await call(P, customer, 'POST', '/rides/quote', { pickup: DOOR.location, dropoff: SHOP_AREA.location });
  check(r.options?.length > 0, 'a ride has a price', JSON.stringify(r.options?.map((o) => [o.vehicleType, o.fare])));
});
for (const p of [T, P]) await step(`pages of ${p.name}`, async () => {
  const bad = [];
  for (const path of ['/', '/login', '/login/recover', '/go', '/delivery', '/explore/food', '/explore/health', '/city-map', '/guide', '/cart', '/events', '/jobs', '/news', '/services', '/privacy', '/terms', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest']) {
    const r = await fetch(`http://127.0.0.1:${p.web}${path}`); if (!r.ok) bad.push(`${path} ${r.status}`);
  }
  check(!bad.length, `every public page of ${p.name} opens`, bad.join(', '));
});
await wait(5000);
for (const p of [T, P]) {
  const states = dc(p, 'new', 'ps', '-a', '--format', '{{.Service}} {{.State}} {{.Health}} {{.ExitCode}}').trim().split('\n');
  say(`containers of ${p.name}`, states.join(' | '));
  check(states.every((s) => (s.startsWith('migrate ') ? s.endsWith(' 0') : / running /.test(s) && !/unhealthy/.test(s))), `${p.name} is healthy`);
  // The website may be asked for a page before the API is back; after that there is no excuse.
  const log = [...dc(p, 'new', 'logs', '--no-color', 'api', 'worker').split('\n'), ...dc(p, 'new', 'logs', '--no-color', '--since', settled, 'web').split('\n')];
  const errors = log.filter((l) => /"level":(50|60)|EACCES|Unhandled|⨯/.test(l));
  check(!errors.length, `no errors in the logs of ${p.name}`, [...new Set(errors.map((l) => l.replace(/"(time|pid|reqId|hostname)":("[^"]*"|\d+),?/g, '').slice(0, 420)))].slice(0, 6).join('\n'));
}
say('done, failed:', failed);
process.exit(failed ? 1 : 0);
