// TEMPORARY: exercises /map at 360px in a real browser and writes shots/*.png + shots/report.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';

mkdirSync('shots', { recursive: true });
const base = 'http://localhost:3000';
const report = {};
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const phone = { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ar' };

async function open(path, opts = {}, prepare) {
  const ctx = await browser.newContext({ ...phone, ...opts });
  const page = await ctx.newPage();
  const seen = { errors: [], pmtiles: [], mapJs: 0, js: 0 };
  page.on('console', (m) => m.type() === 'error' && seen.errors.push(m.text().slice(0, 300)));
  page.on('pageerror', (e) => seen.errors.push('PAGEERROR ' + String(e).slice(0, 300)));
  page.on('response', async (r) => {
    if (r.url().includes('.pmtiles')) seen.pmtiles.push(r.status());
    if (r.url().endsWith('.js') || r.url().includes('/_next/static/chunks/')) {
      const t = await r.text().catch(() => '');
      seen.js += t.length;
      if (t.includes('maplibregl-canvas')) seen.mapJs += 1;
    }
  });
  await prepare?.(page, ctx);
  await page.goto(base + path, { waitUntil: 'domcontentloaded' });
  return { ctx, page, seen };
}
const shot = (p, n) => p.screenshot({ path: `shots/${n}.png` });
const openWide = async () => {
  const { page } = await open('/city-map', { viewport: { width: 1280, height: 800 }, isMobile: false, deviceScaleFactor: 1 });
  await page.waitForTimeout(7000);
  return page;
};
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
/** Presses a button until its effect shows: before hydration a press does nothing. */
async function press(button, effect, timeout = 60000) {
  const end = Date.now() + timeout;
  while (!(await effect.isVisible())) {
    if (Date.now() > end) throw new Error('no effect after pressing');
    await button.click({ timeout: 2000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 250));
  }
}
const mapReady = (p) => p.getByText('نحمّل الخريطة').waitFor({ state: 'detached', timeout: 40000 });
const search = (p) => p.getByLabel('ابحث على الخريطة');

await Promise.all([
  step('main', async () => {
    const { page, seen, ctx } = await open('/city-map');
    await mapReady(page);
    await page.waitForTimeout(2500);
    await shot(page, '01-map');
    const credit = await page.locator('.maplibregl-ctrl-attrib').innerText();
    must(credit.split('© OpenStreetMap contributors').length === 2, `credit: ${credit}`);
    await shot(await openWide(), '11-desktop');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    await search(page).fill('صيدليه تجريبيه');
    await page.waitForTimeout(400);
    await shot(page, '02-search');
    const found = await page.locator('section[aria-label="قائمة الأماكن"] li button').count();
    must(found === 3, `search found ${found}`);
    await page.getByText('صيدلية تجريبية (دوام مجهول)').click();
    await page.waitForTimeout(1800);
    await page.getByText('الدوام غير معروف').waitFor();
    await shot(page, '03-card');
    await page.getByLabel('إغلاق البطاقة').click();
    await search(page).fill('');
    await page.getByRole('button', { name: 'مفتوح الآن' }).click();
    await page.getByRole('button', { name: /القائمة/ }).click();
    await page.waitForTimeout(300);
    await shot(page, '04-open-now');
    must(!(await page.locator('section[aria-label="قائمة الأماكن"]').innerText()).includes('مجهول'), 'unknown hours in open-now');
    must(overflow <= 0, `overflow ${overflow}`);
    must(seen.pmtiles.length && seen.pmtiles.every((s) => s === 206), `pmtiles ${seen.pmtiles}`);
    await ctx.close();
    return { overflow, pmtiles: seen.pmtiles.length, errors: seen.errors };
  }),
  step('slow phone', async () => {
    const t0 = Date.now();
    const { page, ctx } = await open('/city-map', {}, async (p, c) => {
      const cdp = await c.newCDPSession(p);
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 60000, uploadThroughput: 30000 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    });
    await search(page).waitFor();
    await shot(page, '05-before-map');
    const uiMs = Date.now() - t0;
    await page.getByText('نحمّل الخريطة').waitFor({ timeout: 5000 });
    await press(page.getByRole('button', { name: /القائمة ·/ }), page.locator('section[aria-label="قائمة الأماكن"]'));
    const listMs = Date.now() - t0;
    const canvasThen = await page.locator('.maplibregl-canvas').count();
    await page.locator('.maplibregl-canvas').waitFor({ timeout: 60000 }).catch(() => {});
    const canvasMs = Date.now() - t0;
    await ctx.close();
    return { uiMs, listMs, canvasThen, canvasMs };
  }),
  step('location denied', async () => {
    const { page, ctx } = await open('/city-map');
    await page.waitForTimeout(3000);
    await page.getByRole('button', { name: 'الأقرب إليّ' }).click();
    await page.getByText('لم تسمح بالوصول إلى موقعك').waitFor({ timeout: 10000 });
    await shot(page, '06-denied');
    await ctx.close();
  }),
  step('nginx: /map opens', async () => {
    const { page, ctx } = await open('/city-map', {}, async (p) => { await p.goto('http://localhost:8080/map'); });
    await page.goto('http://localhost:8080/map', { waitUntil: 'domcontentloaded' });
    must(page.url() === 'http://localhost:8080/city-map', page.url());
    await mapReady(page);
    await page.getByRole('button', { name: 'مشافٍ وعيادات' }).click();
    await page.waitForTimeout(1500);
    await shot(page, '12-health');
    await ctx.close();
  }),
  step('nearest', async () => {
    const sent = [];
    const { page, ctx } = await open('/city-map', { geolocation: { latitude: 35.0069, longitude: 37.0479 }, permissions: ['geolocation'] }, (p) => p.on('request', (r) => sent.push(r.url() + (r.postData() ?? ''))));
    await mapReady(page);
    await page.getByRole('button', { name: 'الأقرب إليّ' }).click();
    await page.getByText('الأقرب أولاً').waitFor();
    await page.waitForTimeout(1200);
    await shot(page, '07-nearest');
    must(!sent.some((u) => /35\.0069|37\.0479/.test(u)), 'position left the page');
    const stored = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie);
    must(!/35\.0069/.test(stored), 'position stored');
    await ctx.close();
    return { requests: sent.length };
  }),
  step('map file missing', async () => {
    const { page, ctx } = await open('/city-map', {}, (p) => p.route('**/*.pmtiles', (r) => r.abort()));
    await page.getByText('تعذّر عرض الخريطة').waitFor({ timeout: 35000 });
    await shot(page, '08-map-failed');
    await ctx.close();
  }),
  step('other pages stay light', async () => {
    const out = {};
    for (const p of ['/', '/news', '/events']) {
      const { page, seen, ctx } = await open(p);
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1500);
      out[p] = seen.mapJs;
      await ctx.close();
    }
    must(Object.values(out).every((n) => n === 0), JSON.stringify(out));
    return out;
  }),
  step('embed still works', async () => {
    const { page, seen, ctx } = await open('/embed/city-map');
    await page.waitForTimeout(9000);
    await shot(page, '09-embed');
    await ctx.close();
    return { errors: seen.errors };
  }),
]);

// Last: the API goes away.
execSync("pkill -f '[d]ist/main.js'");
await new Promise((r) => setTimeout(r, 2000));
await step('api down', async () => {
  const { page, ctx } = await open('/city-map');
  await page.getByText('تعذّر تحميل الأماكن').waitFor({ timeout: 15000 });
  await shot(page, '10-api-down');
  must(await page.getByRole('button', { name: 'إعادة المحاولة' }).isVisible(), 'no retry');
  await ctx.close();
});
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
