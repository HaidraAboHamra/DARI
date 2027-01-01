// TEMPORARY: the same day inside the app (its web export) at 360px: an errand with a courier on duty and a photo of
// the bill, a shop order with a code, points and the subscription, then every new screen.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';
import { audit } from './look-lib.mjs';
mkdirSync('shots', { recursive: true });
const dist = process.env.APP_DIST, site = 'http://localhost:5000', apiUrl = 'http://localhost:4000/api/v1';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
createServer((req, res) => {
  const file = join(dist, decodeURIComponent(new URL(req.url, site).pathname));
  const found = extname(file) && existsSync(file) ? file : join(dist, 'index.html');
  res.setHeader('content-type', TYPES[extname(found)] ?? 'application/octet-stream');
  res.end(readFileSync(found));
}).listen(5000);
const api = async (t, method, path, body) => {
  const r = await fetch(apiUrl + path, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...(t && { authorization: `Bearer ${t}` }) }, ...(body && { body: JSON.stringify(body) }) });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
};
const session = async (phone) => { await api(null, 'POST', '/auth/otp/request', { phone }); return api(null, 'POST', '/auth/otp/verify', { phone, code: '123456' }); };
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const report = {};
let failed = 0;
const HOME = { latitude: 35.0162, longitude: 37.0519 }, NEAR = { latitude: 35.0128, longitude: 37.0531 };
const today = new Date().toISOString().slice(0, 10);
const open = async (who, more = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar', timezoneId: 'Asia/Damascus', geolocation: HOME, permissions: ['geolocation', 'camera'], ...more });
  await ctx.addInitScript(([token, day, origin]) => {
    if (location.origin !== origin) return;
    localStorage.setItem('dari.intro.lastFull', day);
    if (token && !localStorage.getItem('look')) localStorage.setItem('dari.refresh', token);
    localStorage.setItem('look', '1');
  }, [who?.refreshToken ?? null, today, site]);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  page.on('dialog', (d) => void d.accept());
  page.setDefaultTimeout(15000);
  return { ctx, page, errors };
};
const go = async (page, path) => { await page.goto(site + path, { waitUntil: 'load' }); await page.waitForTimeout(2800); };
/** The whole screen in one picture: the window grows by what its main list hides. */
const shot = async (page, name) => {
  const more = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('div')].filter((e) => e.clientHeight > 300 && e.checkVisibility() && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight - e.clientHeight)));
  await page.setViewportSize({ width: 360, height: Math.min(6000, 740 + more) });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 60 });
  await page.setViewportSize({ width: 360, height: 740 });
};
let last = null;
const step = async (name, run) => {
  const from = Date.now();
  try { report[name] = { ok: (await run()) ?? true }; } catch (e) { failed++; report[name] = { fail: String(e).slice(0, 700) }; await last?.screenshot({ path: `shots/FAILED-${name.replace(/\W+/g, '-')}.jpg`, type: 'jpeg', quality: 50 }).catch(() => undefined); }
  console.log('LOOK', name, `${Date.now() - from}ms`, JSON.stringify(report[name]));
};
const must = (v, what) => { if (!v) throw new Error(what); return v; };
const clean = (errors) => must(!errors.length, errors.join(' | '));
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const text = (page, t) => page.getByText(t).first();

const [admin, merchant, courier, citizen] = await Promise.all(['+963900000001', '+963900000002', '+963900000003', '+963900000005'].map(session));
const shop = (await api(null, 'GET', '/businesses?city=salamiyah&vertical=food&limit=50')).items.find((b) => b.name === 'مطعم الشام');
const dish = (await api(null, 'GET', `/businesses/${shop.id}/products`)).find((p) => !p.options.length && !p.variants.length && p.stock === null);
const pharmacy = (await api(null, 'GET', '/businesses?city=salamiyah&vertical=health&limit=10')).items[0];

const guest = await open(null);
await step('guest', async () => {
  const { page, errors } = guest;
  last = page;
  await go(page, '/');
  await shot(page, 'guest-home');
  await page.getByRole('tab', { name: /اطلب/ }).click();
  await text(page, 'سجّل دخولك واطلب').waitFor();
  await shot(page, 'guest-delivery');
  await button(page, 'سجّل دخولك واطلب').click();
  await text(page, 'أهلاً بك في داري').waitFor();
  await shot(page, 'login');
  clean(errors);
});

const rider = await open(courier, { geolocation: NEAR });
const buyer = await open(citizen);
let errandId = null, orderId = null;
await step('courier goes on duty', async () => {
  last = rider.page;
  await go(rider.page, '/courier');
  await shot(rider.page, 'courier-off');
  await button(rider.page, 'ابدأ الدوام').click();
  await text(rider.page, 'أنت متصل').waitFor();
  await shot(rider.page, 'courier-on');
});
await step('errand: the form', async () => {
  const { page, errors } = buyer;
  last = page;
  await go(page, '/');
  await shot(page, 'home');
  await button(page, /^اشترِ لي/).first().click();
  await page.locator('textarea').first().fill('ربطتا خبز وعلبة بنادول');
  await page.getByRole('radio', { name: 'محل أحدده' }).click();
  await page.getByRole('textbox', { name: 'المحل' }).fill('صيدلية');
  await page.getByLabel('أماكن بهذا الاسم').getByRole('button').first().click();
  await page.getByLabel('أعلى مبلغ للشراء (ل.س)').fill('300');
  await text(page, /^المسافة/).waitFor();
  await page.waitForTimeout(600);
  await shot(page, 'errand-form');
  await button(page, 'اطلب المندوب').click();
  await page.waitForURL('**/deliveries/*');
  errandId = page.url().split('/').pop();
  await page.waitForTimeout(3500);
  await shot(page, 'track-1-search');
  clean(errors);
});
await step('errand: offer and bill', async () => {
  const { page } = rider;
  last = page;
  await button(page, 'أقبل').waitFor({ timeout: 30000 });
  await shot(page, 'courier-offer');
  await button(page, 'أقبل').click();
  await text(page, /^معك الآن/).waitFor();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button(page, 'صوّر الفاتورة').click()]);
  await chooser.setFiles({ name: 'bill.jpg', mimeType: 'image/jpeg', buffer: await guest.page.screenshot({ type: 'jpeg', quality: 50 }) });
  await button(page, 'التُقطت الصورة ✓').waitFor();
  await page.getByLabel('مبلغ الفاتورة (ل.س)').fill('350');
  await shot(page, 'courier-task');
  await button(page, 'تسجيل الفاتورة').click();
  await text(page, /ننتظر موافقة الزبون/).waitFor();
  last = buyer.page;
  await button(buyer.page, 'موافق').waitFor({ timeout: 25000 });
  await button(buyer.page, 'صورة الفاتورة').waitFor();
  await shot(buyer.page, 'track-2-bill');
  await button(buyer.page, 'موافق').click();
  await button(buyer.page, 'موافق').waitFor({ state: 'hidden' });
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
  await button(page, 'مراسلة الزبون').click();
  await text(page, 'الباب الأزرق لو سمحت').waitFor();
  await button(page, 'وصلت إلى الزبون').click();
  await button(page, /وسلّمت$|^سلّمت$/).click({ timeout: 20000 });
  await text(page, 'لا توصيلات لك الآن').waitFor({ timeout: 20000 });
  last = buyer.page;
  await text(buyer.page, 'كيف كان المندوب؟').waitFor({ timeout: 20000 });
  await buyer.page.getByRole('radio', { name: '5 من 5' }).click();
  await shot(buyer.page, 'track-4-rate');
  await button(buyer.page, 'أرسل التقييم').click();
  await text(buyer.page, /قيّمت المندوب/).waitFor();
  clean(buyer.errors);
  clean(rider.errors);
});
await step('shop order with a code', async () => {
  const { page, errors } = buyer;
  errors.length = 0;
  last = page;
  await go(page, `/b/${shop.slug}`);
  await shot(page, 'shop');
  await page.getByPlaceholder(/ابحث في قائمة/).fill(dish.name);
  const add = button(page, `أضف ${dish.name}`).first();
  await add.click();
  await page.waitForTimeout(400);
  await add.click();
  await button(page, /السلة/).last().click();
  await page.waitForURL('**/cart');
  await text(page, /^التوصيل \(/).waitFor();
  await button(page, /الكود/).first().click();
  await page.waitForTimeout(1800);
  await shot(page, 'cart');
  await button(page, /^أكّد الطلب/).click();
  await page.waitForURL('**/orders/*');
  orderId = page.url().split('/').pop();
  await page.waitForTimeout(2000);
  await shot(page, 'order-1-placed');
  clean(errors);
});
await step('shop order on its way', async () => {
  for (const status of ['accepted', 'preparing', 'ready']) await api(merchant.accessToken, 'PATCH', `/orders/${orderId}/status`, { status });
  const { page } = rider;
  last = page;
  await button(page, 'أقبل').waitFor({ timeout: 35000 });
  await shot(page, 'courier-offer-shop');
  await button(page, 'أقبل').click();
  await text(page, /ادفع للمحل|لا تدفع شيئاً/).waitFor();
  await shot(page, 'courier-task-shop');
  const desk = await open(merchant);
  last = desk.page;
  await go(desk.page, `/merchant/${shop.id}`);
  await button(desk.page, 'غيّر من يوصله').first().click();
  await shot(desk.page, 'merchant-orders');
  clean(desk.errors);
  await desk.ctx.close();
  last = page;
  await button(page, 'استلمت الغرض').click();
  await button(page, 'وصلت إلى الزبون').waitFor();
  await buyer.page.waitForTimeout(11000);
  await shot(buyer.page, 'order-2-on-the-way');
  await button(page, 'وصلت إلى الزبون').click();
  await button(page, /وسلّمت$|^سلّمت$/).click({ timeout: 20000 });
  await text(page, 'لا توصيلات لك الآن').waitFor({ timeout: 20000 });
  clean(buyer.errors);
  clean(rider.errors);
});
await step('points and plus', async () => {
  const { page, errors } = buyer;
  errors.length = 0;
  last = page;
  await api(admin.accessToken, 'POST', '/admin/wallet/adjust', { phone: '0900000005', amount: 500000, reason: 'رصيد تجربة' });
  await go(page, '/rewards');
  await shot(page, 'rewards-before');
  await button(page, 'حوّلها إلى رصيد في المحفظة').click();
  await text(page, /^تحوّلها إلى رصيد عند/).waitFor();
  await button(page, /^اشترك/).click();
  await page.getByText('مشترك', { exact: true }).waitFor();
  await shot(page, 'rewards-after');
  clean(errors);
});
await step('a new address', async () => {
  const { page, errors } = buyer;
  errors.length = 0;
  last = page;
  await go(page, '/addresses');
  await button(page, 'إضافة عنوان').click();
  await page.getByLabel('اسم العنوان').fill('بيت الأهل');
  await page.getByRole('textbox', { name: 'العنوان', exact: true }).fill('شارع حماة، جانب المخبز');
  await button(page, 'موقعي الآن').click();
  await text(page, /موقعه محدّد/).waitFor();
  await shot(page, 'address-form');
  await button(page, 'حفظ').click();
  await text(page, 'بيت الأهل').waitFor();
  await shot(page, 'addresses');
  clean(errors);
});

const cart = JSON.stringify({ businessId: shop.id, businessName: shop.name, businessSlug: shop.slug, lines: [{ key: dish.id, productId: dish.id, name: dish.name, price: dish.price, quantity: 2, choices: [], optionsLabel: '', imageUrl: dish.imageUrl }] });
const look = async (name, path, { page, errors }) => {
  errors.length = 0;
  last = page;
  try {
    await go(page, path);
    await page.waitForTimeout(700);
    const wide = await page.evaluate(() => [...document.querySelectorAll('div, input, textarea, img, iframe')].filter((e) => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || (r.left >= -1 && r.right <= innerWidth + 1) || !e.checkVisibility()) return false;
      for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) || p.matches('iframe')) return false;
      return true;
    }).slice(-3).map((e) => `${Math.round(e.getBoundingClientRect().left)}..${Math.round(e.getBoundingClientRect().right)} ${e.textContent.trim().slice(0, 40)}`));
    const small = await page.evaluate(() => [...document.querySelectorAll('[role=button], [role=radio], [role=checkbox], [role=link], a, input, textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && e.checkVisibility() && r.height < 40; }).map((e) => `${(e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 24)}:${Math.round(e.getBoundingClientRect().height)}`).slice(0, 6));
    const contrast = await page.evaluate(audit);
    await shot(page, `screen-${name}`);
    if (wide.length || errors.length) failed++;
    report[name] = { ...(wide.length && { wide }), ...(errors.length && { errors: [...errors] }), ...(small.length && { small }), ...(contrast.length && { contrast }) };
  } catch (e) { failed++; report[name] = { fail: String(e).slice(0, 300) }; }
  if (Object.keys(report[name]).length) console.log('LOOK', name, JSON.stringify(report[name]));
};
for (const [name, path] of [['home', '/'], ['buy', '/delivery'], ['parcel', '/delivery?type=citizen_to_citizen'], ['papers', '/delivery?type=document'], ['from-shop', `/delivery?type=buy_for_me&shop=${encodeURIComponent(pharmacy.slug)}`], ['tracking', `/deliveries/${errandId}`], ['orders', '/orders'], ['order', `/orders/${orderId}`], ['account', '/account'], ['notifications', '/notifications'], ['food', '/food'], ['pharmacy', `/b/${encodeURIComponent(pharmacy.slug)}`], ['join', '/courier'], ['map', '/explore'], ['wallet', '/wallet'], ['security', '/security']]) await look(name, path, buyer);
await buyer.page.evaluate((c) => localStorage.setItem('dari.cart.v1', c), cart);
await look('cart', '/cart', buyer);
await look('courier', '/courier', rider);
await guest.page.evaluate((c) => localStorage.setItem('dari.cart.v1', c), cart);
await look('guest-cart', '/cart', guest);
console.log('LOOK done, failed:', failed);
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
process.exit(failed ? 1 : 0);
