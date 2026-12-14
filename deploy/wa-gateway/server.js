// Dari WhatsApp gateway: sends login codes from the owner's own WhatsApp account.
// The account is linked once by scanning a QR code (admin panel → «ربط واتساب»,
// or the protected page served at / for the very first link).
//
// HTTP (all but /health need WA_GATEWAY_TOKEN as `Authorization: Bearer …` or basic-auth password):
//   GET  /health          → {ok}
//   GET  /status          → {state, qr, phone, error}
//   POST /send {to, text} → same shape as the generic SMS gateway (SMS_PROVIDER=http)
//   POST /logout          → unlink the account; a new QR appears
//   GET  /                → small Arabic page to scan the QR
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const nodePath = require('node:path');
const { Client, LocalAuth } = require('whatsapp-web.js');
const QRCode = require('qrcode');

const TOKEN = process.env.WA_GATEWAY_TOKEN || '';
const PORT = Number(process.env.PORT || 3000);
const SESSION_DIR = process.env.WA_SESSION_DIR || '/data/session';
const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/bin/chromium';
if (TOKEN.length < 16) {
  console.error('WA_GATEWAY_TOKEN must be set (16+ characters)');
  process.exit(1);
}

const log = (...a) => console.log(new Date().toISOString(), ...a);
const status = { state: 'starting', qr: null, phone: null, error: null, since: Date.now() };
const set = (patch) => Object.assign(status, patch, { since: Date.now() });
let client = null;
let restarting = false;

function start() {
  // A Chromium killed mid-run leaves profile locks behind; the next launch then hangs on them.
  for (const f of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
    try { fs.rmSync(nodePath.join(SESSION_DIR, 'session', f), { force: true }); } catch { /* not there */ }
  }
  client = new Client({
    authStrategy: new LocalAuth({ dataPath: SESSION_DIR }),
    // WhatsApp Web is heavy; on a busy 2-CPU server the first load can take well over 30 s.
    authTimeoutMs: 180_000,
    puppeteer: {
      protocolTimeout: 180_000,
      executablePath: CHROMIUM,
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--no-first-run'],
    },
  });
  client.on('qr', async (qr) => {
    set({ state: 'qr', qr: await QRCode.toDataURL(qr, { margin: 1, width: 320 }), phone: null });
    log('QR ready — waiting for scan');
  });
  client.on('authenticated', () => set({ state: 'authenticated', qr: null, error: null }));
  client.on('ready', () => {
    set({ state: 'ready', qr: null, error: null, phone: client.info?.wid?.user ?? null });
    log('WhatsApp ready as', status.phone);
  });
  client.on('auth_failure', (m) => {
    set({ state: 'auth_failure', error: String(m) });
    log('auth failure', m);
  });
  client.on('disconnected', (reason) => {
    set({ state: 'disconnected', phone: null, error: String(reason) });
    log('disconnected', reason);
    restart(5_000);
  });
  client.initialize().catch((e) => {
    set({ state: 'error', error: e.message });
    log('initialize failed', e.message);
    restart(30_000);
  });
}

async function restart(delay) {
  if (restarting) return;
  restarting = true;
  await destroyClient();
  setTimeout(() => { restarting = false; set({ state: 'starting', qr: null }); start(); }, delay);
}

/** Close the browser, but never wait on a hung one for more than 15 s. */
async function destroyClient() {
  const browser = client?.pupBrowser;
  await Promise.race([client?.destroy().catch(() => {}), new Promise((r) => setTimeout(r, 15_000))]);
  try { browser?.process()?.kill('SIGKILL'); } catch { /* already gone */ }
}

/** +9639…, 09…, 9639… → 9639… (digits only, international). */
function toDigits(to) {
  let d = String(to || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^09\d{8}$/.test(d)) d = `963${d.slice(1)}`;
  return d;
}

function authorized(req) {
  const h = req.headers.authorization || '';
  let given = '';
  if (h.startsWith('Bearer ')) given = h.slice(7);
  else if (h.startsWith('Basic ')) given = Buffer.from(h.slice(6), 'base64').toString().split(':').slice(1).join(':');
  const a = Buffer.from(given);
  const b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 10_000) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ربط واتساب — داري</title><meta name="robots" content="noindex">
<style>body{font-family:system-ui,Tahoma,sans-serif;background:#f7f3ea;color:#1d2b45;margin:0;display:flex;justify-content:center}
main{max-width:440px;width:100%;margin:32px 16px;background:#fff;border-radius:16px;padding:24px;box-shadow:0 2px 12px #0001;text-align:center}
h1{font-size:20px;margin:0 0 8px}p{line-height:1.7;color:#555}img{width:280px;height:280px;margin:12px auto;display:block}
.ok{color:#1a7f37;font-weight:700;font-size:18px}button{background:#b3261e;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:15px;cursor:pointer}
ol{text-align:right;color:#555;line-height:1.9}</style></head><body><main>
<h1>ربط واتساب لإرسال رموز الدخول</h1><div id="box"><p>جارٍ التحميل…</p></div>
<ol><li>افتح واتساب على هاتفك</li><li>الإعدادات ← الأجهزة المرتبطة ← ربط جهاز</li><li>امسح الرمز الظاهر هنا</li></ol></main>
<script>
const box=document.getElementById('box');
async function tick(){try{const r=await fetch('status',{cache:'no-store'});const s=await r.json();
if(s.state==='ready'){box.innerHTML='<p class="ok">✔ مرتبط بالرقم '+(s.phone?'+'+s.phone:'')+'</p><p>رموز الدخول تُرسل الآن من هذا الحساب.</p><button id="out">فك الربط</button>';
document.getElementById('out').onclick=async()=>{if(confirm('فك ربط واتساب؟ لن تصل رموز الدخول حتى تربطه من جديد.')){await fetch('logout',{method:'POST'});tick();}};}
else if(s.state==='qr'&&s.qr){box.innerHTML='<img alt="رمز QR" src="'+s.qr+'"><p>امسح الرمز خلال 20 ثانية — يتجدد تلقائياً.</p>';}
else{box.innerHTML='<p>'+({starting:'جارٍ تشغيل واتساب…',authenticated:'تم المسح، جارٍ الاتصال…',disconnected:'انقطع الاتصال، جارٍ إعادة المحاولة…'}[s.state]||('حالة: '+s.state+(s.error?' — '+s.error:'')))+'</p>';}}
catch(e){box.innerHTML='<p>تعذّر الاتصال بالخدمة.</p>';}}
tick();setInterval(tick,3000);
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace(/\/+$/, '') || '/';
  try {
    if (path === '/health') return send(res, 200, { ok: true, state: status.state });
    if (!authorized(req)) {
      res.setHeader('www-authenticate', 'Basic realm="Dari WhatsApp", charset="UTF-8"');
      return send(res, 401, { error: 'unauthorized' });
    }
    if (req.method === 'GET' && path === '/') return send(res, 200, PAGE, 'text/html');
    if (req.method === 'GET' && path === '/status') return send(res, 200, status);
    if (req.method === 'POST' && path === '/logout') {
      if (status.state === 'ready') { try { await client.logout(); } catch (e) { log('logout', e.message); } }
      set({ state: 'starting', phone: null, qr: null });
      restart(1_000);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/send') {
      const { to, text } = await readJson(req);
      if (!to || !text || String(text).length > 1000) return send(res, 400, { error: 'to and text are required' });
      if (status.state !== 'ready') return send(res, 503, { error: 'whatsapp not linked', state: status.state });
      const id = await client.getNumberId(toDigits(to));
      if (!id) return send(res, 422, { error: 'number is not on WhatsApp' });
      await client.sendMessage(id._serialized, String(text));
      log('sent to', `${toDigits(to).slice(0, -4)}****`);
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'not found' });
  } catch (e) {
    log('error', path, e.message);
    return send(res, 500, { error: 'internal error' });
  }
});

server.listen(PORT, '0.0.0.0', () => log(`wa-gateway on :${PORT}`));
start();

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    server.close();
    await destroyClient();
    process.exit(0);
  });
}
