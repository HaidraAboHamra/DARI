// TEMPORARY: the delivery phase at 360px: sign-up, an errand from the form to the rating with a courier on duty,
// a shop order with Dari's code, points and the subscription, then every new page day / night / big text.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { audit } from './look-lib.mjs';
mkdirSync('shots', { recursive: true });
const base = 'http://localhost:3000', apiUrl = 'http://localhost:4000/api/v1';
const api = async (t, method, path, body) => {
  const r = await fetch(apiUrl + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(t && { authorization: `Bearer ${t}` }) }, ...(body && { body: JSON.stringify(body) }) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const ids = {};
const login = async (phone) => { await api(null, 'POST', '/auth/otp/request', { phone }); const s = await api(null, 'POST', '/auth/otp/verify', { phone, code: '123456' }); ids[s.accessToken] = s.user.id; return s.accessToken; };
const [admin, merchant, courier, citizen] = await Promise.all(['+963900000001', '+963900000002', '+963900000003', '+963900000005'].map(login));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const report = {};
let failed = 0;
const HOME = { latitude: 35.0162, longitude: 37.0519 }, NEAR = { latitude: 35.0128, longitude: 37.0531 };
const open = async (token, setting = { theme: 'light' }, more = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar', timezoneId: 'Asia/Damascus', geolocation: HOME, permissions: ['geolocation'], ...more });
  if (token) await ctx.addCookies([{ name: 'dari_at', value: token, url: base }]);
  await ctx.addInitScript((s) => localStorage.setItem('dari-comfort', s), JSON.stringify(setting));
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text().slice(0, 300)));
  page.on('response', async (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} ${(await r.text().catch(() => '')).slice(0, 160)}`); });
  page.on('dialog', (d) => void d.accept());
  page.setDefaultTimeout(15000);
  return { ctx, page, errors };
};
/** One long picture: the top bar stays on top and the bottom bar goes to the end instead of covering the middle. */
const shot = async (page, name) => {
  const y = await page.evaluate(() => { const y = scrollY; scrollTo(0, 0); return y; });
  const tag = await page.addStyleTag({ content: 'body{position:relative!important} header.sticky{position:static!important} nav.fixed{position:absolute!important}' });
  await page.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 60, fullPage: true });
  await tag.evaluate((e) => e.remove());
  await page.evaluate((to) => scrollTo(0, to), y);
};
let last = null;
const step = async (name, run) => {
  const from = Date.now();
  try { report[name] = { ok: (await run()) ?? true }; } catch (e) { failed++; report[name] = { fail: String(e).slice(0, 600) }; await last?.screenshot({ path: `shots/FAILED-${name.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 50, fullPage: true }).catch(() => undefined); }
  console.log('LOOK', name, `${Date.now() - from}ms`, JSON.stringify(report[name]));
};
const must = (v, what) => { if (!v) throw new Error(what); return v; };
const clean = (errors) => must(!errors.length, errors.join(' | '));
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });

const shops = (await api(null, 'GET', '/businesses?city=salamiyah&vertical=food&limit=50')).items;
const shop = shops.find((b) => b.name === 'مطعم الشام');
const dish = (await api(null, 'GET', `/businesses/${shop.id}/products`)).find((p) => !p.options.length && !p.variants.length && p.stock === null);

// 1. A new customer: an account with a phone and a password, then out and in again.
const fresh = await open(null);
await step('sign up and in', async () => {
  const { ctx, page, errors } = fresh;
  last = page;
  await page.goto(base + '/login');
  await page.getByRole('link', { name: /تلغرام/ }).waitFor();
  await shot(page, 'login');
  await page.getByRole('tab', { name: 'حساب جديد' }).click();
  await page.locator('input[name=name]').fill('سلمى الحلبي');
  await page.locator('input[name=phone]').fill('0944 700 800');
  await page.locator('input[name=password]').fill('salma-2027');
  await shot(page, 'register');
  await button(page, 'افتح حسابي').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const first = new URL(page.url()).pathname;
  await ctx.clearCookies();
  await page.goto(base + '/login?next=/account');
  await page.locator('input[name=phone]').fill('0944700800');
  await page.locator('input[name=password]').fill('not-this-one');
  await button(page, 'دخول').last().click();
  await page.getByRole('alert').first().waitFor();
  await shot(page, 'login-wrong');
  await page.locator('input[name=password]').fill('salma-2027');
  await button(page, 'دخول').last().click();
  await page.waitForURL('**/account');
  await shot(page, 'account-new');
  clean(errors);
  return first;
});

// 2. «اشترِ لي», with a courier on duty: two phones at once.
const rider = await open(courier, { theme: 'light' }, { geolocation: NEAR });
const buyer = await open(citizen);
let errandId = null;
await step('courier goes on duty', async () => {
  last = rider.page;
  await rider.page.goto(base + '/courier', { waitUntil: 'load' });
  await shot(rider.page, 'courier-off');
  await button(rider.page, 'ابدأ الدوام').click();
  await rider.page.getByText('أنت متصل').waitFor();
  await shot(rider.page, 'courier-on');
});
await step('errand: the form', async () => {
  const { page, errors } = buyer;
  last = page;
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await shot(page, 'home');
  await page.getByRole('link', { name: /اشترِ لي/ }).first().click();
  await page.waitForURL('**/delivery**');
  await page.locator('textarea').first().fill('ربطتا خبز وعلبة بنادول');
  await page.getByText('محل أحدده').click();
  await page.getByRole('textbox', { name: 'المحل' }).fill('صيدلية');
  await page.getByRole('list', { name: 'أماكن بهذا الاسم' }).getByRole('button').first().click();
  await page.getByLabel('أعلى مبلغ للشراء').fill('300');
  await page.getByText(/^المسافة/).waitFor();
  await shot(page, 'errand-form');
  await button(page, 'اطلب المندوب').click();
  await page.waitForURL('**/deliveries/*');
  errandId = page.url().split('/').pop();
  await page.waitForTimeout(2500);
  await shot(page, 'track-1-search');
  clean(errors);
});
await step('errand: offer and bill', async () => {
  const { page } = rider;
  last = page;
  const offer = page.getByRole('region', { name: 'عرض توصيلة' });
  await offer.waitFor({ timeout: 25000 });
  await shot(page, 'courier-offer');
  await button(offer, 'أقبل').click();
  await page.getByText('معك الآن').waitFor();
  await page.getByLabel('مبلغ الفاتورة').fill('350');
  await shot(page, 'courier-task');
  await button(page, 'تسجيل الفاتورة').click();
  await page.getByText(/ننتظر موافقة الزبون/).waitFor();
  last = buyer.page;
  await buyer.page.getByRole('heading', { name: 'المبلغ أعلى مما اتفقنا عليه' }).waitFor({ timeout: 20000 });
  await buyer.page.waitForTimeout(3500);
  await shot(buyer.page, 'track-2-bill');
  await button(buyer.page, 'موافق').click();
  await buyer.page.getByRole('heading', { name: 'المبلغ أعلى مما اتفقنا عليه' }).waitFor({ state: 'hidden' });
});
await step('errand: to the door and the rating', async () => {
  const { page } = rider;
  last = page;
  await button(page, 'استلمت الغرض').click({ timeout: 25000 });
  await button(page, 'وصلت إلى الزبون').waitFor();
  await rider.ctx.setGeolocation({ latitude: 35.0147, longitude: 37.0524 });
  await button(buyer.page, 'مراسلة').click();
  await buyer.page.getByLabel('رسالتك').fill('الباب الأزرق لو سمحت');
  await button(buyer.page, 'إرسال').click();
  await buyer.page.waitForTimeout(13000);
  await shot(buyer.page, 'track-3-on-the-way');
  await button(page, 'وصلت إلى الزبون').click();
  await button(page, /وسلّمت$|^سلّمت$/).click({ timeout: 20000 });
  await page.getByText('لا توصيلات لك الآن').waitFor({ timeout: 20000 });
  last = buyer.page;
  await buyer.page.getByText('كيف كان المندوب؟').waitFor({ timeout: 20000 });
  await buyer.page.getByRole('radio', { name: '5 من 5' }).click();
  await shot(buyer.page, 'track-4-rate');
  const here = new URL(buyer.page.url()).pathname;
  const task = here.split('/').pop();
  let held = 0;
  const late = async (route) => {
    held++;
    const res = await route.fetch();
    await new Promise((done) => setTimeout(done, 2500));
    await route.fulfill({ response: res }).catch(() => {});
  };
  await buyer.page.route(`**/api/deliveries/${task}`, late, { times: 1 });
  await buyer.page.route((url) => url.pathname === here && url.searchParams.has('_rsc'), late, { times: 1 });
  await buyer.page.evaluate((id) => {
    window.dispatchEvent(new CustomEvent('dari:event', { detail: { type: 'delivery.delivered', data: { taskId: id } } }));
    window.next.router.refresh();
  }, task);
  await button(buyer.page, 'أرسل التقييم').click();
  await buyer.page.getByText(/قيّمت المندوب/).waitFor();
  for (let i = 0; i < 16; i++) {
    await buyer.page.waitForTimeout(250);
    if (!(await buyer.page.getByText(/قيّمت المندوب/).isVisible())) throw new Error(`the question came back after ${i * 250} ms, held ${held}`);
  }
  if (!held) throw new Error('nothing was held back');
  clean(buyer.errors);
  clean(rider.errors);
});

// 3. The new customer's first order: Dari's code, his place from the phone, then the courier.
let orderId = null;
await step('shop order with a code', async () => {
  const { page, errors } = fresh;
  errors.length = 0;
  last = page;
  await page.goto(`${base}/b/${shop.slug}`, { waitUntil: 'load' });
  const add = button(page, `أضف ${dish.name} إلى السلة`);
  await add.waitFor();
  await shot(page, 'shop');
  await add.click();
  await add.click();
  await page.getByRole('link', { name: /عرض السلة/ }).click();
  await page.waitForURL('**/cart');
  await button(page, /HALA/).click();
  await page.getByText('أول توصيلة علينا').waitFor();
  await page.getByRole('textbox', { name: 'نوصله إلى' }).fill('الحي الشمالي، جانب المدرسة');
  await button(page, 'موقعي الآن').click();
  await page.getByText(/^التوصيل \(/).waitFor();
  await page.waitForTimeout(900);
  await shot(page, 'cart');
  await button(page, /^أكّد الطلب/).click();
  await page.waitForURL('**/orders/*');
  orderId = page.url().split('/').pop();
  await page.getByText(/^طلب D-/).waitFor();
  await shot(page, 'order-1-placed');
  clean(errors);
});
await step('shop order on its way', async () => {
  for (const status of ['accepted', 'preparing', 'ready']) await api(merchant, 'PATCH', `/orders/${orderId}/status`, { status });
  const { page } = rider;
  last = page;
  const offer = page.getByRole('region', { name: 'عرض توصيلة' });
  await offer.waitFor({ timeout: 30000 });
  await shot(page, 'courier-offer-shop');
  await button(offer, 'أقبل').click();
  await page.getByText(/ادفع للمحل/).waitFor();
  await shot(page, 'courier-task-shop');
  const desk = await open(merchant);
  await desk.page.goto(`${base}/merchant/${shop.id}`, { waitUntil: 'load' });
  await desk.page.waitForTimeout(800);
  await shot(desk.page, 'merchant-orders');
  await desk.ctx.close();
  await button(page, 'استلمت الغرض').click();
  await button(page, 'وصلت إلى الزبون').waitFor();
  last = fresh.page;
  await fresh.page.reload({ waitUntil: 'load' });
  await fresh.page.waitForTimeout(5000);
  await shot(fresh.page, 'order-2-on-the-way');
  const own = (await fresh.ctx.cookies()).find((c) => c.name === 'dari_at').value;
  const delivery = must((await api(own, 'GET', `/orders/${orderId}/delivery`)).delivery, 'no delivery');
  const guest = await open(null);
  await guest.page.goto(`${base}/track/${delivery.trackToken}`, { waitUntil: 'load' });
  await guest.page.getByText('طلبك في الطريق').waitFor();
  await guest.page.waitForTimeout(3500);
  await shot(guest.page, 'track-public');
  clean(guest.errors);
  await guest.ctx.close();
  await button(page, 'وصلت إلى الزبون').click();
  await button(page, /وسلّمت$|^سلّمت$/).click({ timeout: 20000 });
  await page.getByText('لا توصيلات لك الآن').waitFor({ timeout: 20000 });
  await fresh.page.goto(base + '/account/rewards', { waitUntil: 'load' });
  await shot(fresh.page, 'rewards-new');
  clean(fresh.errors);
});

// 4. Points into the wallet, then the subscription.
await step('points and plus', async () => {
  const { page, errors } = buyer;
  errors.length = 0;
  last = page;
  await api(admin, 'POST', '/admin/wallet/adjust', { phone: '0900000005', amount: 500000, reason: 'رصيد تجربة' });
  await page.goto(base + '/account/rewards', { waitUntil: 'load' });
  await shot(page, 'rewards-before');
  await button(page, 'حوّلها إلى رصيد في المحفظة').click();
  await page.getByText(/^تحوّلها إلى رصيد عند/).waitFor();
  await button(page, /^اشترك/).click();
  await page.getByText('مشترك', { exact: true }).waitFor();
  await shot(page, 'rewards-after');
  clean(errors);
});

// 4b. «وصّلني»: a driver joins, passes one ride, drives another; then one is booked for later.
let rideId = null, shareToken = null;
const askRide = async (page) => { await page.getByRole('radio', { name: /^تكسي/ }).waitFor({ timeout: 20000 }); await page.waitForTimeout(1500); };
const heading = (page, name) => page.getByRole('heading', { name });
await step('ride: a driver joins and goes on duty', async () => {
  const { page, errors } = rider;
  errors.length = 0;
  last = page;
  await page.goto(base + '/drive', { waitUntil: 'load' });
  for (const [name, value] of [['make', 'كيا'], ['model', 'ريو'], ['color', 'أبيض'], ['plate', '123456 حماة']]) await page.locator(`input[name=${name}]`).fill(value);
  await shot(page, 'drive-join');
  await button(page, 'أرسل طلب الانضمام').click();
  await page.getByText('طلبك قيد المراجعة').waitFor();
  await api(admin, 'POST', `/admin/rides/drivers/${ids[courier]}/review`, { status: 'approved' });
  await page.goto(base + '/drive', { waitUntil: 'load' });
  await shot(page, 'drive-off');
  await button(page, 'ابدأ الدوام').click();
  await page.getByText('أنت متصل').waitFor();
  clean(errors);
});
await step('ride: passed by the driver, called off by the rider', async () => {
  const { page, errors } = buyer;
  errors.length = 0;
  last = page;
  await page.goto(base + '/', { waitUntil: 'load' });
  await page.getByRole('link', { name: /وصّلني/ }).first().click();
  await page.waitForURL('**/go');
  await page.getByText(/موقعه محدّد/).first().waitFor();
  await page.getByRole('textbox', { name: 'إلى أين؟' }).fill('صيدلية');
  await page.getByRole('list', { name: 'أماكن بهذا الاسم' }).getByRole('button').first().click();
  await askRide(page);
  await shot(page, 'ride-form');
  await button(page, /^اطلب تكسي/).click();
  await page.waitForURL('**/rides/*');
  await page.waitForTimeout(2500);
  await shot(page, 'ride-1-search');
  last = rider.page;
  const offer = rider.page.getByRole('region', { name: 'عرض مشوار' });
  await offer.waitFor({ timeout: 25000 });
  await shot(rider.page, 'drive-offer');
  await button(offer, 'أعتذر').click();
  await rider.page.getByText('لا مشاوير قريبة الآن').waitFor();
  last = page;
  await button(page, 'إلغاء المشوار').click();
  await button(page, 'غيّرت خطتي').click();
  await heading(page, 'أُلغي المشوار').waitFor();
  await shot(page, 'ride-cancelled');
  clean(errors);
  clean(rider.errors);
});
await step('ride: from here to there and the rating', async () => {
  const { page } = buyer, drive = rider.page;
  last = page;
  await page.getByRole('link', { name: 'أعد المحاولة' }).click();
  await page.waitForURL('**/go?again=*');
  await askRide(page);
  await button(page, /^اطلب تكسي/).click();
  await page.waitForURL('**/rides/*');
  rideId = page.url().split('/').pop();
  last = drive;
  await button(drive.getByRole('region', { name: 'عرض مشوار' }), 'أقبل').click({ timeout: 25000 });
  await drive.getByText('في الطريق إلى الراكب').waitFor();
  await shot(drive, 'drive-ride');
  last = page;
  await heading(page, 'السائق في الطريق إليك').waitFor({ timeout: 20000 });
  await rider.ctx.setGeolocation({ latitude: 35.0155, longitude: 37.0521 });
  await button(page, 'مراسلة').click();
  await button(page, 'أنا بانتظارك').click();
  await page.waitForTimeout(9000);
  await shot(page, 'ride-2-coming');
  const mine = await api(citizen, 'GET', `/rides/${rideId}`);
  shareToken = mine.shareToken;
  const family = await open(null);
  await family.page.goto(`${base}/ride/${shareToken}`, { waitUntil: 'load' });
  await family.page.waitForTimeout(3500);
  await shot(family.page, 'ride-public');
  clean(family.errors);
  await family.ctx.close();
  last = drive;
  await button(drive, 'مراسلة الراكب').click();
  await drive.getByText('أنا بانتظارك').waitFor();
  await button(drive, 'وصلت لنقطة الانطلاق').click();
  await drive.getByLabel('رمز البدء').fill(mine.pin);
  await shot(drive, 'drive-pin');
  await button(drive, 'ابدأ الرحلة').click();
  await button(drive, 'أنهِ الرحلة').waitFor();
  last = page;
  await heading(page, 'في الطريق إلى وجهتك').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  await shot(page, 'ride-3-inside');
  last = drive;
  await button(drive, 'أنهِ الرحلة').click();
  await drive.getByText('كيف كان الراكب؟').waitFor();
  await shot(drive, 'drive-done');
  await drive.getByRole('radio', { name: '5 من 5' }).click();
  last = page;
  await heading(page, 'وصلت بالسلامة').waitFor({ timeout: 20000 });
  await page.getByRole('radio', { name: '5 من 5' }).click();
  await shot(page, 'ride-4-rate');
  await button(page, 'أرسل التقييم').click();
  await page.getByText(/^قيّمت السائق/).waitFor();
  clean(buyer.errors);
  clean(rider.errors);
});
await step('ride: booked for later', async () => {
  const { page, errors } = buyer;
  last = page;
  await page.getByRole('link', { name: 'اطلب المشوار نفسه' }).click();
  await page.waitForURL('**/go?again=*');
  await askRide(page);
  await page.getByText('موعد لاحق').click();
  await shot(page, 'ride-book');
  await button(page, /^احجز/).click();
  await page.waitForURL('**/rides/*');
  await heading(page, 'مشوارك محجوز').waitFor();
  await shot(page, 'ride-booked');
  clean(errors);
});

// 5. The heavy map library stays off the pages that do not show a map.
await step('map library only where needed', async () => {
  const { ctx, page } = await open(citizen);
  const big = new Set();
  page.on('response', async (r) => { if (r.url().endsWith('.js')) { const t = await r.text().catch(() => ''); if (t.includes('maplibregl-map')) big.add(new URL(page.url()).pathname); } });
  for (const p of ['/', '/delivery', '/go', '/drive', '/cart', '/account/addresses', '/account/rewards', '/courier']) await page.goto(base + p, { waitUntil: 'networkidle' });
  must(!big.size, [...big].join(' '));
  await ctx.close();
});

const cart = JSON.stringify({ businessId: shop.id, businessName: shop.name, businessSlug: shop.slug, lines: [{ key: dish.id, productId: dish.id, name: dish.name, price: dish.price, quantity: 2, choices: [], optionsLabel: '' }] });
await step('search engines', async () => {
  const robots = await (await fetch(base + '/robots.txt')).text(), map = await (await fetch(base + '/sitemap.xml')).text();
  const secure = await (await fetch(base + '/robots.txt', { headers: { 'x-forwarded-proto': 'https' } })).text();
  must(/Disallow: \/\s/.test(robots + '\n') && !/Sitemap/.test(robots), robots.slice(0, 300));
  must(/Sitemap: https:/.test(secure) && /Disallow: \/admin/.test(secure), secure.slice(0, 400));
  must((map.match(/<loc>/g) ?? []).length > 40, map.slice(0, 400));
  return (map.match(/<loc>/g) ?? []).length;
});
const PAGES = [
  ['home', '/', citizen], ['login', '/login'], ['recover', '/login/recover'], ['buy', '/delivery?type=buy_for_me', citizen], ['parcel', '/delivery?type=citizen_to_citizen', citizen], ['papers', '/delivery?type=document', citizen], ['from-shop', '/delivery?type=buy_for_me&shop=' + encodeURIComponent((await api(null, 'GET', '/businesses?city=salamiyah&vertical=health&limit=10')).items[0].slug), citizen],
  ['tracking', `/deliveries/${errandId}`, citizen], ['orders', '/orders', citizen], ['order', `/orders/${orderId}`, admin], ['cart', '/cart', citizen], ['account', '/account', citizen], ['addresses', '/account/addresses', citizen], ['rewards', '/account/rewards', citizen], ['wallet', '/wallet', citizen], ['security', '/account/security', citizen],
  ['join', '/courier', citizen], ['courier', '/courier', courier], ['go', '/go', citizen], ['go-guest', '/go'], ['ride', `/rides/${rideId}`, citizen], ['ride-plan', '/embed/ride-plan#' + encodeURIComponent(JSON.stringify({ from: { lat: 35.0162, lng: 37.0519 }, to: { lat: 35.0094, lng: 37.0562 }, cars: [{ lat: 35.014, lng: 37.053 }], vehicle: 'car' }))], ['drive-join', '/drive', citizen], ['drive', '/drive', courier], ['shop', `/b/${shop.slug}`, citizen], ['food', '/explore/food', citizen],
  ['m-orders', `/merchant/${shop.id}`, merchant], ['m-products', `/merchant/${shop.id}/products`, merchant], ['m-marketing', `/merchant/${shop.id}/marketing`, merchant],
  ['a-deliveries', '/admin/deliveries', admin], ['a-couriers', '/admin/couriers', admin], ['a-marketing', '/admin/marketing', admin], ['a-rides', '/admin/rides', admin], ['admin', '/admin', admin],
];
const SAVE = { day: ['buy', 'parcel', 'papers', 'from-shop', 'orders', 'account', 'addresses', 'join', 'food', 'wallet', 'm-products', 'm-marketing', 'a-deliveries', 'a-couriers', 'a-marketing', 'go', 'go-guest', 'ride-plan', 'a-rides'], night: ['home', 'cart', 'courier', 'buy', 'rewards', 'go', 'drive', 'ride'], big: ['home', 'cart', 'parcel', 'courier', 'go', 'drive'] };
async function look(mode, setting) {
  const queue = [...PAGES];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [name, path, token] = job;
      const { ctx, page, errors } = await open(token, setting);
      if (name === 'cart') await ctx.addInitScript((c) => localStorage.setItem('dari.cart.v1', c), cart);
      try {
        const res = await page.goto(base + path, { waitUntil: 'load' });
        if (res.status() >= 400) errors.push(`HTTP ${res.status()}`);
        await page.waitForTimeout(name === 'cart' ? 1800 : 800);
        const wide = await page.evaluate(() => {
          const W = 360, out = document.documentElement.scrollWidth - W;
          if (out <= 0) return 0;
          return `${out}px: ` + [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < innerWidth - W - 1 || r.right > innerWidth + 1) && !e.closest('.maplibregl-map, .no-scrollbar'); }).slice(-3).map((e) => e.tagName + '.' + String(e.getAttribute('class')).slice(0, 80)).join(' | ');
        });
        const small = await page.evaluate(() => [...document.querySelectorAll('main button, main a, main select, main input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not(.sr-only)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 36 && !e.closest('.maplibregl-map, p'); }).map((e) => `${e.textContent.trim().slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`).slice(0, 5));
        const contrast = await page.evaluate(audit);
        if (SAVE[mode].includes(name) || wide) await shot(page, `${mode}-${name}`);
        if (wide || errors.length) failed++;
        report[`${mode} ${name}`] = { ...(wide && { wide }), ...(errors.length && { errors }), ...(small.length && { small }), ...(contrast.length && { contrast }) };
      } catch (e) { failed++; report[`${mode} ${name}`] = { fail: String(e).slice(0, 200) }; }
      if (Object.keys(report[`${mode} ${name}`]).length) console.log('LOOK', mode, name, JSON.stringify(report[`${mode} ${name}`]));
      await ctx.close();
    }
  }));
}
await look('day', { theme: 'light' });
await look('night', { theme: 'dark' });
await look('big', { theme: 'light', text: 'xlarge' });
console.log('LOOK done, failed:', failed);
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
process.exitCode = failed ? 1 : 0;
