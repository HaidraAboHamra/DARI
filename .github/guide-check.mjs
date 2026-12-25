// TEMPORARY: walks the tourist guide at 360px in a real browser and writes shots/*.png + shots/report.json
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

mkdirSync('shots', { recursive: true });
const base = 'http://localhost:3000';
const apiUrl = 'http://localhost:4000/api/v1';
const report = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const phone = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar' };
const post = (path, body) => fetch(apiUrl + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
await post('/auth/otp/request', { phone: '+963900000004' });
const token = (await (await post('/auth/otp/verify', { phone: '+963900000004', code: '123456' })).json()).accessToken;

async function open(path, { staff, prepare } = {}) {
  const ctx = await browser.newContext(phone);
  if (staff) await ctx.addCookies([{ name: 'dari_at', value: token, url: base }]);
  const page = await ctx.newPage();
  const seen = { errors: [], mapJs: 0, status: 0 };
  page.on('console', (m) => m.type() === 'error' && seen.errors.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => seen.errors.push('PAGEERROR ' + String(e).slice(0, 300)));
  page.on('response', async (r) => {
    if (r.url().includes('/_next/static/chunks/') && (await r.text().catch(() => '')).includes('maplibregl-canvas')) seen.mapJs += 1;
  });
  await prepare?.(page);
  seen.status = (await page.goto(base + path, { waitUntil: 'domcontentloaded' })).status();
  return { ctx, page, seen };
}
const shot = (p, n, fullPage = false) => p.screenshot({ path: `shots/${n}.png`, fullPage });
async function step(name, fn) {
  const t = Date.now();
  try {
    report[name] = (await fn()) ?? 'ok';
  } catch (e) {
    report[name] = 'FAIL ' + String(e).slice(0, 500);
    process.exitCode = 1;
  }
  console.log(name, Date.now() - t, 'ms', JSON.stringify(report[name]));
}
const must = (c, m) => {
  if (!c) throw new Error(m);
};
const mapReady = (p) => p.getByText('نحمّل الخريطة').waitFor({ state: 'detached', timeout: 45000 });
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const og = (p) => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[property^="og:"],meta[name="description"]')].map((m) => [m.getAttribute('property') ?? m.name, m.content])));
/** A light page: no map library, no sideways scroll, a full link preview with a picture that opens. */
async function lightPage(path, name, opts) {
  const { page, seen, ctx } = await open(path, opts);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(800);
  await shot(page, name, true);
  const meta = await og(page);
  must((await overflow(page)) <= 0, 'overflow');
  must(seen.mapJs === 0, 'map library loaded');
  must(meta['og:title'] && meta['og:description'] && meta['og:image']?.startsWith('http'), JSON.stringify(meta));
  const img = await fetch(meta['og:image']);
  must(img.ok && img.headers.get('content-type').startsWith('image/'), `og image ${img.status}`);
  const text = await page.locator('main').innerText();
  await ctx.close();
  return { text, meta, errors: seen.errors };
}
const brief = ({ meta, errors }) => ({ og: [meta['og:title'], meta['og:image']], errors });

await Promise.all([
  step('list: visitor', async () => {
    const r = await lightPage('/guide', '01-guide');
    must(r.text.includes('معلم تجريبي') && !r.text.includes('شميميس') && !r.text.includes('مسودة'), 'wrong list');
    return brief(r);
  }),
  step('home', async () => brief(await lightPage('/', '02-home'))),
  step('landmark page', async () => {
    const r = await lightPage('/guide/demo-landmark', '03-landmark');
    for (const t of ['الوصف', 'التاريخ', 'طريقة الوصول', 'أفضل وقت', 'مدة الزيارة', 'حالة الموقع', 'تنبيهات السلامة', 'المصادر', 'آخر مراجعة: 25', 'تصوير: داري', 'تجريبي']) must(r.text.includes(t), `missing ${t}`);
    must(!r.text.includes('يحتاج مراجعة'), 'review mark shown to a visitor');
    return brief(r);
  }),
  step('route page', async () => {
    const r = await lightPage('/guide/routes/demo-day', '04-route');
    must(r.text.includes('إعلان'), 'no ad label');
    return brief(r);
  }),
  step('drafts are 404 for visitors', async () => {
    const out = {};
    for (const p of ['/guide/qalaat-shmemis', '/guide/hammam-salamiyah', '/guide/maqam-imam-ismail', '/guide/routes/day-in-salamiyah']) {
      const r = await fetch(base + p);
      const body = await r.text();
      out[p] = r.status;
      must(!/شيركوه|يوم في سلمية|ملاحظة للمراجع/.test(body), `${p} leaks`);
    }
    return out;
  }),
  step('drafts for staff', async () => {
    const out = {};
    for (const [p, n] of [['/guide', '05-staff-list'], ['/guide/qalaat-shmemis', '06-castle'], ['/guide/hammam-salamiyah', '07-hammam'], ['/guide/maqam-imam-ismail', '08-maqam'], ['/guide/routes/day-in-salamiyah', '09-day-route']]) {
      const r = await lightPage(p, n, { staff: true });
      must(r.text.includes('مسودة غير منشورة'), `${p}: no draft label`);
      if (n > '05-z' && n < '09') must(r.text.includes('يحتاج مراجعة'), `${p}: no review mark`);
      out[p] = brief(r);
    }
    return out;
  }),
  step('guide → map → guide', async () => {
    const { page, ctx, seen } = await open('/guide/demo-landmark');
    await page.getByRole('link', { name: 'اعرض على الخريطة' }).click();
    await page.waitForURL('**/city-map?place=demo-landmark');
    const read = page.getByRole('link', { name: 'اقرأ عنه' });
    await read.waitFor();
    await mapReady(page);
    await page.waitForTimeout(3000);
    await shot(page, '10-map-place');
    const nav = await page.locator('nav').last().boundingBox();
    const btn = await read.boundingBox();
    must(btn.y + btn.height <= nav.y, `button under the bottom bar: ${btn.y + btn.height} > ${nav.y}`);
    must((await overflow(page)) <= 0, 'overflow');
    await read.click();
    await page.waitForURL('**/guide/demo-landmark');
    await ctx.close();
    return { errors: seen.errors };
  }),
  step('route on the map', async () => {
    const { page, ctx, seen } = await open('/city-map?route=demo-day');
    await mapReady(page);
    await page.waitForTimeout(3000);
    await shot(page, '11-map-route');
    await page.getByRole('button', { name: /المحطات/ }).click();
    const rows = await page.locator('section[aria-label="قائمة الأماكن"] li').allInnerTexts();
    await shot(page, '12-map-route-list');
    must(rows.length === 4 && rows[2].includes('إعلان') && rows[0].includes('معلم تجريبي'), JSON.stringify(rows));
    await page.locator('section[aria-label="قائمة الأماكن"] li button').nth(2).click();
    await page.waitForTimeout(1500);
    await shot(page, '13-map-ad-stop');
    must(await page.locator('section').filter({ hasText: 'المحطة 3' }).getByText('إعلان').first().isVisible(), 'ad label missing on card');
    await page.getByLabel('إغلاق البطاقة').click();
    await page.getByLabel('إغلاق المسار').click();
    await page.getByLabel('ابحث على الخريطة').waitFor();
    await page.waitForTimeout(1500);
    await shot(page, '14-map-after-route');
    await ctx.close();
    return { errors: seen.errors };
  }),
  step('draft route on the map (staff)', async () => {
    const { page, ctx } = await open('/city-map?route=day-in-salamiyah', { staff: true });
    await mapReady(page);
    await page.waitForTimeout(3000);
    await shot(page, '15-map-day');
    await ctx.close();
  }),
  step('unknown links', async () => {
    const { page, ctx } = await open('/city-map?route=day-in-salamiyah');
    await page.getByText('هذا المسار غير متاح الآن').waitFor();
    await page.goto(base + '/city-map?place=nowhere');
    await page.getByText('هذا المكان لم يعد على الخريطة').waitFor();
    await ctx.close();
  }),
  step('route without a map file', async () => {
    const { page, ctx } = await open('/city-map?route=demo-day', { prepare: (p) => p.route('**/*.pmtiles', (r) => r.abort()) });
    await page.getByText('تعذّر عرض الخريطة').waitFor({ timeout: 35000 });
    must((await page.locator('section[aria-label="قائمة الأماكن"] li').count()) === 4, 'stops missing');
    await shot(page, '16-route-no-map');
    await ctx.close();
  }),
]);

try { execSync('fuser -k -9 4000/tcp'); } catch {}
report.apiStopped = await fetch(apiUrl + '/guide?city=salamiyah').then((r) => r.status, () => 'yes');
await step('api down', async () => {
  for (const p of ['/guide/hammam-salamiyah', '/guide/routes/nothing-yet']) {
    const { page, ctx } = await open(p, { staff: true });
    await page.getByText('تعذّر تحميل الدليل').waitFor({ timeout: 15000 });
    must(await page.getByRole('link', { name: 'إعادة المحاولة' }).isVisible(), 'no retry');
    await shot(page, '17-api-down');
    await ctx.close();
  }
});
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
