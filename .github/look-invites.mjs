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
const [admin, citizen] = await Promise.all(['+963900000001', '+963900000005'].map(login));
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


const PARTNER = ['dashboard.view', 'reports.view', 'insights.view', 'businesses.view', 'subscriptions.view', 'finance.view'];
const invite = (name) => api(admin, 'POST', '/admin/staff/invites', { name, role: 'staff', permissions: PARTNER });
const look = async (page, name) => {
  await shot(page, name);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - 360);
  const contrast = await page.evaluate(audit);
  if (contrast.length) console.log('LOOK contrast', name, JSON.stringify(contrast));
  must(wide <= 0, `${name}: ${wide}px too wide`);
};
await step('admin makes a link', async () => {
  const { page, errors } = await open(admin);
  last = page;
  await page.goto(base + '/admin/staff', { waitUntil: 'networkidle' });
  const form = page.locator('section', { has: page.getByRole('heading', { name: /دعوة برابط/ }) });
  await form.locator('input[name=name]').fill('شريك تجريبي');
  await look(page, 'staff-form');
  await button(page, 'أنشئ الرابط').click();
  await page.getByText(/رابط .* جاهز/).waitFor();
  await page.getByText(/لم يفتح الرابط بعد/).waitFor();
  await look(page, 'staff-link');
  clean(errors);
});
for (const [mode, setting] of [['day', { theme: 'light' }], ['night', { theme: 'dark' }], ['big', { theme: 'light', text: 'xlarge' }]]) {
  await step(`join page ${mode}`, async () => {
    const { token } = await invite('شريك تجريبي');
    const { page, errors } = await open(null, setting);
    last = page;
    await page.goto(`${base}/join/${token}`, { waitUntil: 'networkidle' });
    await look(page, `join-${mode}`);
    clean(errors);
  });
}
await step('a partner joins and sees the figures', async () => {
  const { token } = await invite('شريك تجريبي');
  const { page, ctx, errors } = await open(null);
  last = page;
  await page.goto(`${base}/join/${token}`);
  await page.locator('input[name=phone]').fill('0944 700 801');
  await page.locator('input[name=password]').fill('samar-2027');
  await button(page, 'انضم وادخل').click();
  await page.waitForURL('**/admin');
  await page.waitForLoadState('networkidle');
  await look(page, 'partner-home');
  clean(errors);
  const links = await page.evaluate(() => [...document.querySelectorAll('a[href^="/admin"]')].map((a) => a.getAttribute('href')));
  for (const href of [...new Set(links)]) {
    const res = await page.goto(base + href, { waitUntil: 'networkidle' });
    must(res.status() < 400 && new URL(page.url()).pathname.startsWith('/admin'), `${href} → ${res.status()} ${page.url()}`);
    await look(page, `partner${href.replaceAll('/', '-').replace(/\?.*/, '')}`);
  }
  clean(errors);
  await ctx.clearCookies();
  await page.goto(`${base}/join/${token}`);
  await page.getByRole('heading', { name: 'الرابط لم يعد صالحاً' }).waitFor();
  await look(page, 'join-closed');
  return links.length;
});
await step('a customer accepts with their own account', async () => {
  const { token } = await invite('شريك تجريبي');
  const { page } = await open(citizen);
  last = page;
  await page.goto(`${base}/join/${token}`);
  await look(page, 'join-signed-in');
  await button(page, 'انضم بهذا الحساب').click();
  await page.waitForURL('**/admin');
});
await step('someone of the team opens it by mistake', async () => {
  const { token } = await invite('شريك تجريبي');
  const { page } = await open(admin);
  last = page;
  await page.goto(`${base}/join/${token}`);
  await page.getByText(/الدعوة لشخص آخر/).waitFor();
  await look(page, 'join-wrong-person');
  await button(page, 'اخرج من هذا الحساب').click();
  await page.waitForURL(base + '/');
});
console.log('LOOK done, failed:', failed);
writeFileSync('shots/report.json', JSON.stringify(report, null, 2));
await browser.close();
process.exitCode = failed ? 1 : 0;
