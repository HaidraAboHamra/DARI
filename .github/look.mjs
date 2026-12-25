// TEMPORARY: every main page at 360px, day / night / big text: sideways scroll, contrast, errors, screenshots.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
mkdirSync('shots', { recursive: true });
const base = 'http://localhost:3000', apiUrl = 'http://localhost:4000/api/v1';
const post = (path, body) => fetch(apiUrl + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const login = async (phone) => { await post('/auth/otp/request', { phone }); return (await (await post('/auth/otp/verify', { phone, code: '123456' })).json()).accessToken; };
const [admin, merchant] = [await login('+963900000001'), await login('+963900000002')];
const get = (p, t) => fetch(apiUrl + p, { headers: t ? { authorization: `Bearer ${t}` } : {} }).then((r) => r.json());
const shop = (await get('/me/businesses', merchant))[0].business.id;
const [biz, news, event] = [(await get('/businesses?city=salamiyah')).items[0], (await get('/news?city=salamiyah')).items[0], (await get('/events?city=salamiyah')).items[0]];
const PAGES = [['home', '/'], ['explore', '/explore'], ['food', '/explore/food'], ['shop', `/b/${biz.slug}`], ['news', '/news'], ['article', `/news/${news.slug}`], ['event', `/events/${event.id}`], ['jobs', '/jobs'], ['guide', '/guide'], ['landmark', '/guide/demo-landmark'], ['map', '/city-map'], ['assistant', '/assistant'], ['login', '/login'], ['cart', '/cart'], ['delivery', '/delivery'],
  ['account', '/account', merchant], ['wallet', '/wallet', merchant], ['orders', '/orders', merchant], ['m-home', `/merchant/${shop}`, merchant], ['m-products', `/merchant/${shop}/products`, merchant], ['m-dining', `/merchant/${shop}/dining`, merchant], ['admin', '/admin', admin], ['admin-orders', '/admin/orders', admin], ['admin-reports', '/admin/reports', admin]];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const report = {};
const KEEP = ['day-home', 'day-map', 'day-article', 'night-home', 'night-map', 'night-guide', 'night-shop', 'night-article', 'night-admin', 'night-admin-orders', 'big-home', 'big-map', 'big-account', 'big-admin'];
let failed = 0;
/** Text whose contrast with what is behind it is under WCAG AA. Skips text over pictures and gradients. */
const audit = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (s) => { c.clearRect(0, 0, 1, 1); c.fillStyle = '#000'; c.fillStyle = s; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (x) => { const f = x.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const bad = {};
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const el = w.currentNode.parentElement, text = w.currentNode.textContent.trim();
    if (!text || !el || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('svg,script,.sr-only,.maplibregl-map')) continue;
    if (el.closest(':disabled')) continue;
    const st = getComputedStyle(el), layers = [];
    let skip = false, solid = false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      const b = rgba(s.backgroundColor);
      if (b[3] > 0) layers.push(b);
      if (b[3] > 0.99) { solid = true; break; }
      if (s.backgroundImage !== 'none') { skip = true; break; }
      if (s.position === 'absolute' && e.parentElement?.querySelector('img,.maplibregl-map')) { skip = true; break; }
    }
    if (skip) continue;
    let bg = solid ? layers.pop() : [255, 255, 255, 1];
    while (layers.length) bg = over(layers.pop(), bg);
    const [a, b] = [lum(over(rgba(st.color), bg)), lum(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05), px = parseFloat(st.fontSize);
    if (ratio < (px >= 24 || (px >= 18.6 && +st.fontWeight >= 700) ? 3 : 4.5)) bad[`${ratio.toFixed(1)} «${text.slice(0, 24)}» .${String(el.className).slice(0, 90)}`] = 1;
  }
  return Object.keys(bad).slice(0, 12);
};
async function look(mode, setting, shots) {
  const queue = [...PAGES];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [name, path, token] = job;
      const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar' });
      if (token) await ctx.addCookies([{ name: 'dari_at', value: token, url: base }]);
      await ctx.addInitScript((s) => localStorage.setItem('dari-comfort', s), JSON.stringify(setting));
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)));
      try {
        await page.goto(base + path, { waitUntil: 'load' });
        await page.waitForTimeout(name === 'map' ? 6000 : 700);
        const wide = await page.evaluate(() => {
          const W = 360, out = document.documentElement.scrollWidth - W;
          if (out <= 0) return 0;
          const inScroller = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
          const who = [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < innerWidth - W - 1 || r.right > innerWidth + 1) && !inScroller(e); });
          return `${out}px: ` + who.slice(-3).map((e) => e.tagName + '.' + String(e.className).slice(0, 80)).join(' | ');
        });
        const contrast = await page.evaluate(audit);
        if (KEEP.includes(`${mode}-${name}`) || wide) await page.screenshot({ path: `shots/${mode}-${name}.png`, fullPage: !['map'].includes(name) && name !== 'home' });
        if (wide || errors.length) failed++;
        report[`${mode} ${name}`] = { ...(wide && { wide }), ...(errors.length && { errors }), ...(contrast.length && { contrast }) };
      } catch (e) { failed++; report[`${mode} ${name}`] = { fail: String(e).slice(0, 200) }; }
      await ctx.close();
    }
  }));
}
await look('day', { theme: 'light' }, ['home', 'map', 'article', 'guide', 'explore', 'shop']);
await look('night', { theme: 'dark' }, PAGES.map((p) => p[0]));
await look('big', { theme: 'light', text: 'xlarge' }, ['home', 'map', 'account', 'shop', 'm-home', 'admin']);
for (const [k, v] of Object.entries(report)) if (Object.keys(v).length) console.log('LOOK', k, JSON.stringify(v));
// The settings themselves: follow the phone, choose, survive a reload, and leave the app's embedded map alone.
const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar', colorScheme: 'dark' });
const page = await ctx.newPage();
const theme = () => page.evaluate(() => document.documentElement.dataset.theme + '/' + document.documentElement.dataset.text);
await page.goto(base + '/', { waitUntil: 'load' });
const seen = [await theme()];
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /راحة العين/ }).click();
await page.locator('dialog[open]').getByRole('button', { name: 'فاتح' }).click();
await page.locator('dialog[open]').getByRole('button', { name: 'كبير', exact: true }).click();
seen.push(await theme());
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/settings-day.png' });
await page.locator('dialog[open]').getByRole('button', { name: 'داكن' }).click();
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/settings-night.png' });
await page.locator('dialog[open]').getByRole('button', { name: 'تم' }).click();
await page.getByRole('link', { name: 'الخريطة', exact: true }).last().click();
await page.waitForURL('**/city-map');
seen.push(await theme());
await page.reload({ waitUntil: 'load' });
seen.push(await theme());
await page.goto(base + '/embed/city-map');
seen.push(await theme());
report.settings = seen;
console.log('LOOK settings', seen.join(' '));
if (JSON.stringify(seen) !== JSON.stringify(['dark/normal', 'light/large', 'dark/large', 'dark/large', 'undefined/undefined'])) failed++;
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
process.exitCode = failed ? 1 : 0;
