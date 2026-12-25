// TEMPORARY: phase 3 at 360px: the whole path from a visitor's suggestion to the map, then every new page day / night / big text.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
mkdirSync('shots', { recursive: true });
const base = 'http://localhost:3000', apiUrl = 'http://localhost:4000/api/v1';
const post = (path, body, t) => fetch(apiUrl + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(t && { authorization: `Bearer ${t}` }) }, body: JSON.stringify(body) }).then((r) => r.json());
const login = async (phone) => { await fetch(apiUrl + '/auth/otp/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone }) }); return (await post('/auth/otp/verify', { phone, code: '123456' })).accessToken; };
const [admin, citizen] = [await login('+963900000001'), await login('+963900000005')];
const get = (p, t) => fetch(apiUrl + p, { headers: t ? { authorization: `Bearer ${t}` } : {} }).then((r) => r.json());
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
const report = {};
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

const open = async (token, setting = { theme: 'light' }, more = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 740 }, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true, locale: 'ar', ...more });
  if (token) await ctx.addCookies([{ name: 'dari_at', value: token, url: base }]);
  await ctx.addInitScript((s) => localStorage.setItem('dari-comfort', s), JSON.stringify(setting));
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
  page.setDefaultTimeout(15000);
  return { ctx, page, errors };
};
const step = async (name, run) => {
  try { report[name] = { ok: (await run()) ?? true }; } catch (e) { failed++; report[name] = { fail: String(e).slice(0, 500) }; }
  console.log('LOOK', name, JSON.stringify(report[name]));
};
const must = (v, what) => { if (!v) throw new Error(what); return v; };
const shot = (page, name, fullPage = true) => page.screenshot({ path: `shots/${name}.jpg`, type: 'jpeg', quality: 50, fullPage });

// 1. Signed out: the form asks for a sign-in and comes back.
await step('signed out', async () => {
  const { ctx, page } = await open(null);
  await page.goto(base + '/city-map/suggest?place=demo-pharmacy-4');
  await page.waitForURL('**/login?next=*');
  must(decodeURIComponent(page.url()).endsWith('/city-map/suggest?place=demo-pharmacy-4'), page.url());
  await ctx.close();
});
// 2. A visitor adds a place from the map.
await step('visitor adds', async () => {
  const { ctx, page, errors } = await open(citizen);
  await page.goto(base + '/city-map', { waitUntil: 'load' });
  await page.getByRole('link', { name: '+ أضف مكاناً' }).click();
  await page.waitForURL('**/city-map/suggest');
  await page.getByLabel('اسم المكان').fill('صيدلية من زائر');
  await page.getByLabel('النوع').selectOption('pharmacies');
  // Without a pin the form says so and keeps what was typed.
  await page.getByRole('button', { name: 'أرسل للمراجعة' }).click();
  await page.getByText('ضع الدبوس على مكانه في الخريطة').waitFor();
  must((await page.getByLabel('اسم المكان').inputValue()) === 'صيدلية من زائر', 'the form lost its text');
  const map = page.getByRole('region', { name: 'خريطة لتحديد الموقع' });
  await map.scrollIntoViewIfNeeded();
  await page.waitForTimeout(6000);
  await map.click({ position: { x: 150, y: 140 } });
  await page.locator('.maplibregl-marker').waitFor();
  const lat = () => page.locator('input[name=lat]').inputValue();
  const first = await lat();
  const m = await page.locator('.maplibregl-marker').boundingBox();
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.down();
  await page.mouse.move(m.x + 60, m.y + 70, { steps: 8 });
  await page.mouse.up();
  const second = await lat();
  must(first && second && first !== second, `drag did not move the pin: ${first} ${second}`);
  await page.getByLabel('كيف نصل إليه؟').fill('جنب البلدية');
  await page.getByLabel('الهاتف').fill('0944 555 666');
  await page.getByLabel('أعرف أوقات الدوام').check();
  await page.getByRole('button', { name: 'لكل الأيام' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex') });
  await page.getByRole('button', { name: 'حذف الصورة' }).waitFor();
  await shot(page, 'flow-1-add');
  await page.getByRole('button', { name: 'أرسل للمراجعة' }).click();
  await page.getByText('وصلنا اقتراحك، شكراً لك').waitFor();
  await shot(page, 'flow-2-sent');
  must(!(await get('/map/places?city=salamiyah')).places.some((p) => p.name === 'صيدلية من زائر'), 'public before approval');
  must(!errors.length, errors.join(' | '));
  await ctx.close();
  return `${first} -> ${second}`;
});
// 3. A correction from a place's card.
await step('visitor corrects', async () => {
  const { ctx, page, errors } = await open(citizen);
  await page.goto(base + '/city-map?place=demo-pharmacy-4', { waitUntil: 'load' });
  await page.getByRole('link', { name: 'صحّح معلومة' }).click();
  await page.waitForURL('**/city-map/suggest?place=*');
  await page.getByLabel('الهاتف').fill('0933 111 222');
  await page.getByRole('button', { name: 'أرسل للمراجعة' }).click();
  await page.getByText('وصلنا اقتراحك، شكراً لك').waitFor();
  must(!errors.length, errors.join(' | '));
  await ctx.close();
});
const waiting = (await get('/admin/map/suggestions?city=salamiyah', admin)).items;
console.log('LOOK waiting', JSON.stringify(waiting.map((s) => [s.title, s.kind, s.proposal])));
const fix = waiting.find((s) => s.kind === 'correction');
// 4. The manager accepts the new place after an edit.
await step('manager accepts', async () => {
  const { ctx, page, errors } = await open(admin);
  await page.goto(base + '/admin/places', { waitUntil: 'load' });
  await shot(page, 'flow-3-queue');
  await page.getByRole('link', { name: /صيدلية من زائر/ }).click();
  await page.waitForURL('**/admin/places/suggestions/*');
  await page.waitForTimeout(6000);
  await shot(page, 'flow-4-review');
  await page.getByLabel('اسم المكان').fill('صيدلية بعد المراجعة');
  await page.getByRole('button', { name: 'اقبل واحفظ' }).click();
  await page.getByText('قُبل الاقتراح وحُفظ المكان').waitFor();
  const p = (await get('/map/places?city=salamiyah')).places.find((x) => x.name === 'صيدلية بعد المراجعة');
  must(p?.phone === '+963944555666' && p.openingHours?.length === 7, JSON.stringify(p));
  must(!errors.length, errors.join(' | '));
  await ctx.close();
});
// 5. Tonight's duty, then the map says so.
await step('duty', async () => {
  const { ctx, page, errors } = await open(admin);
  await page.goto(base + '/admin/places?tab=duty', { waitUntil: 'load' });
  const day = page.getByRole('form', { name: /^مناوبة اليوم/ });
  await day.getByRole('button', { name: '+ صيدلية' }).click();
  await day.getByLabel('من', { exact: true }).fill('00:00');
  await day.getByLabel('حتى', { exact: true }).fill('00:00');
  await day.getByRole('button', { name: 'احفظ اليوم' }).click();
  await day.getByText('حُفظت المناوبة').waitFor();
  await shot(page, 'flow-5-duty');
  await page.goto(base + '/city-map', { waitUntil: 'load' });
  await page.getByRole('button', { name: 'صيدليات مناوبة' }).click();
  await page.getByRole('button', { name: /^القائمة/ }).click();
  await page.getByText('مناوبة الآن').first().waitFor();
  await page.waitForTimeout(5000);
  await shot(page, 'flow-6-duty-map', false);
  await page.locator('section ul li button').first().click();
  await page.waitForTimeout(2500);
  await shot(page, 'flow-7-duty-card', false);
  must(!errors.length, errors.join(' | '));
  await ctx.close();
});
// 6. The guide: a draft cannot go out until its fields are confirmed.
await step('guide', async () => {
  const { ctx, page, errors } = await open(admin);
  await page.goto(base + '/admin/guide', { waitUntil: 'load' });
  await shot(page, 'flow-8-guide');
  await page.goto(base + '/admin/guide/qalaat-shmemis', { waitUntil: 'load' });
  must(await page.getByRole('button', { name: 'انشرها' }).isDisabled(), 'publish is open too early');
  await shot(page, 'flow-9-guide-edit');
  for (const box of await page.locator('input[name^="confirmed:"]').all()) await box.check();
  await page.getByRole('button', { name: 'احفظ', exact: true }).click();
  await page.getByText('حُفظت الصفحة').waitFor();
  await page.getByRole('button', { name: 'انشرها' }).click();
  await page.getByText('منشورة، يراها الناس').waitFor();
  must((await fetch(apiUrl + '/guide/articles/qalaat-shmemis')).status === 200, 'not public');
  await page.getByRole('button', { name: 'أخفِها عن الناس' }).click();
  await page.getByText('مسودة، لا يراها الناس').waitFor();
  must(!errors.length, errors.join(' | '));
  await ctx.close();
});
// 7. No WebGL: the form still works with GPS or typed numbers.
await step('no map', async () => {
  const { ctx, page } = await open(citizen, { theme: 'light' }, { geolocation: { latitude: 35.0111, longitude: 37.0511 }, permissions: ['geolocation'] });
  await page.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  await page.goto(base + '/city-map/suggest', { waitUntil: 'load' });
  await page.getByText('تعذّر عرض الخريطة. استخدم موقعك').waitFor();
  await page.getByRole('button', { name: 'أنا في المكان الآن' }).click();
  await page.waitForFunction(() => document.querySelector('input[name=lat]').value === '35.0111');
  await ctx.close();
});
// 8. MapLibre stays off the pages that do not need it.
await step('map library only where needed', async () => {
  const { ctx, page } = await open(admin);
  const big = [];
  page.on('response', async (r) => { if (r.url().endsWith('.js')) { const t = await r.text().catch(() => ''); if (t.includes('maplibregl-map')) big.push(page.url()); } });
  for (const p of ['/admin/places', '/admin/places?tab=places', '/admin/places?tab=duty', '/admin/guide', '/admin/guide/demo-landmark']) { await page.goto(base + p, { waitUntil: 'networkidle' }); }
  must(!big.length, big.join(' '));
  await ctx.close();
});

const place = (await get('/admin/map/places?city=salamiyah', admin)).items[0];
const PAGES = [['map', '/city-map?place=demo-pharmacy-day'], ['add', '/city-map/suggest', citizen], ['correct', '/city-map/suggest?place=demo-pharmacy-4', citizen], ['queue', '/admin/places', admin], ['approved', '/admin/places?status=approved', admin], ['review', `/admin/places/suggestions/${fix?.id}`, admin], ['places', '/admin/places?tab=places', admin], ['place', `/admin/places/${place.id}`, admin], ['new', '/admin/places/new', admin], ['duty', '/admin/places?tab=duty', admin],
  ['guide', '/admin/guide', admin], ['guide-page', '/admin/guide/demo-landmark', admin], ['guide-route', '/admin/guide/routes/demo-day', admin], ['landmark', '/guide/demo-landmark', admin], ['admin', '/admin', admin]];
const KEEP = ['night-add', 'night-review', 'night-duty', 'night-map', 'big-add', 'big-duty', 'big-review', 'day-places', 'day-place', 'day-correct', 'day-guide-page'];
async function look(mode, setting) {
  const queue = [...PAGES];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [name, path, token] = job;
      const { ctx, page, errors } = await open(token, setting);
      try {
        const res = await page.goto(base + path, { waitUntil: 'load' });
        if (res.status() >= 400) errors.push(`HTTP ${res.status()}`);
        await page.waitForTimeout(['map', 'add', 'correct', 'review', 'place', 'new'].includes(name) ? 5000 : 700);
        const wide = await page.evaluate(() => {
          const W = 360, out = document.documentElement.scrollWidth - W;
          if (out <= 0) return 0;
          return `${out}px: ` + [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < innerWidth - W - 1 || r.right > innerWidth + 1) && !e.closest('.maplibregl-map, .no-scrollbar'); }).slice(-3).map((e) => e.tagName + '.' + String(e.getAttribute('class')).slice(0, 80)).join(' | ');
        });
        const small = await page.evaluate(() => [...document.querySelectorAll('main button, main a, main select, main input:not([type=hidden]):not([type=checkbox]):not(.sr-only)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && r.height < 36 && !e.closest('.maplibregl-map, p'); }).map((e) => `${e.textContent.trim().slice(0, 20)}:${Math.round(e.getBoundingClientRect().height)}`).slice(0, 5));
        const contrast = await page.evaluate(audit);
        if (KEEP.includes(`${mode}-${name}`) || wide) await shot(page, `${mode}-${name}`, name !== 'map');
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
