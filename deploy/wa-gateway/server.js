// Dari WhatsApp gateway: sends login codes from the owner's own WhatsApp account.
// The account is linked once by scanning a QR code (admin panel → «ربط واتساب»,
// or the protected page served at / for the very first link).
//
// HTTP (all but /health need WA_GATEWAY_TOKEN as `Authorization: Bearer …` or basic-auth password):
//   GET  /health          → {ok}
//   GET  /status          → {state, qr, phone, error}
//   POST /send {to, text} → same shape as the generic SMS gateway (SMS_PROVIDER=http)
//   POST /logout          → unlink the account; a new QR appears
//   POST /pair {phone}    → 8-character pairing code: link by typing it in WhatsApp (no camera needed)
//   GET  /                → small Arabic page to scan the QR or link by phone number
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
const status = { state: 'starting', qr: null, phone: null, error: null, pairCode: null, since: Date.now() };
const set = (patch) => Object.assign(status, patch, { since: Date.now() });
let client = null;
let restarting = false;
// Seen a QR or a LOGOUT: the session holds no valid link, so a clean profile costs nothing.
// A half-deleted profile (after a LOGOUT) or the new WhatsApp Web /login/ page can leave every
// start stuck on "Waiting failed"; starting clean fixes both.
let unlinked = false;

function start() {
  if (unlinked) {
    try { fs.rmSync(SESSION_DIR, { recursive: true, force: true }); log('cleared the unlinked session'); } catch { /* not there */ }
  }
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
    if (status.state !== 'qr') log('QR ready — waiting for scan');
    unlinked = true;
    set({ state: 'qr', qr: await QRCode.toDataURL(qr, { margin: 1, width: 320 }), phone: null });
  });
  // WhatsApp renews the pairing code every 3 minutes while it waits
  client.on('code', (code) => { status.pairCode = code; log('pairing code renewed'); });
  client.on('authenticated', () => { unlinked = false; set({ state: 'authenticated', qr: null, pairCode: null, error: null }); });
  client.on('ready', () => {
    unlinked = false;
    set({ state: 'ready', qr: null, pairCode: null, error: null, phone: client.info?.wid?.user ?? null });
    log('WhatsApp ready as', status.phone);
  });
  client.on('auth_failure', (m) => {
    set({ state: 'auth_failure', error: String(m) });
    log('auth failure', m);
  });
  client.on('disconnected', (reason) => {
    if (/LOGOUT|UNPAIRED/i.test(String(reason))) unlinked = true;
    set({ state: 'disconnected', phone: null, pairCode: null, error: String(reason) });
    log('disconnected', reason);
    restart(5_000);
  });
  client.initialize().catch(async (e) => {
    // Still on the link screen when it failed ← nothing is linked: start clean next time
    try { if (/\/login\b/.test(client.pupPage?.url() || '')) unlinked = true; } catch { /* page gone */ }
    set({ state: 'error', error: e.message });
    log('initialize failed', e.message);
    restart(30_000);
  });
}

/** 8-character pairing code for the given phone (WhatsApp → Linked devices → Link with phone number instead). */
async function pairingCode(phone) {
  if (status.state !== 'qr' || !client?.pupPage) throw Object.assign(new Error('not waiting for a link'), { code: 409 });
  const code = await client.requestPairingCode(phone, true, 180_000);
  status.pairCode = code;
  log('pairing code issued for', `${phone.slice(0, -4)}****`);
  return code;
}

async function restart(delay) {
  if (restarting) return;
  restarting = true;
  await destroyClient();
  setTimeout(() => { restarting = false; set({ state: 'starting', qr: null, pairCode: null }); start(); }, delay);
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
ol{text-align:right;color:#555;line-height:1.9}hr{border:0;border-top:1px solid #eee;margin:18px 0}
.code{font-size:34px;letter-spacing:4px;font-weight:800;direction:ltr;color:#1d2b45;margin:8px 0}
input{font-size:17px;padding:9px;border:1px solid #ccc;border-radius:10px;width:160px;direction:ltr;text-align:center}
#go{background:#1d2b45}</style></head><body><main>
<h1>ربط واتساب لإرسال رموز الدخول</h1><div id="box"><p>جارٍ التحميل…</p></div>
<div id="qrhelp"><ol><li>افتح واتساب على هاتفك</li><li>الإعدادات ← الأجهزة المرتبطة ← ربط جهاز</li><li>امسح الرمز الظاهر هنا</li></ol></div>
<div id="pair" hidden><hr><p><b>أو اربط برقم الهاتف</b> — بلا كاميرا، يصلح إن كنت تفتح هذه الصفحة على نفس الموبايل:</p>
<input id="ph" type="tel" inputmode="tel" placeholder="09XXXXXXXX"> <button id="go">اطلب رمز الربط</button><div id="code"></div></div></main>
<script>
const box=document.getElementById('box'),pair=document.getElementById('pair'),help=document.getElementById('qrhelp'),codeBox=document.getElementById('code');
const fmt=c=>String(c||'').replace(/^(.{4})(.{4})$/,'$1-$2');let shown='';
function showCode(c){shown=c;codeBox.innerHTML='<p class="code">'+fmt(c)+'</p><ol><li>افتح واتساب على هاتف الرقم الذي كتبته</li><li>الإعدادات ← الأجهزة المرتبطة ← ربط جهاز</li><li>اضغط «الربط برقم الهاتف بدلاً من ذلك» واكتب الرمز</li></ol><p>الرمز صالح نحو 3 دقائق، ويتجدد هنا وحده.</p>';}
document.getElementById('go').onclick=async()=>{codeBox.textContent='جارٍ طلب الرمز…';
try{const r=await fetch('pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:document.getElementById('ph').value})});const j=await r.json();
if(j.code)showCode(j.code);else codeBox.textContent=j.error==='bad phone'?'الرقم غير صحيح، اكتبه هكذا: 09XXXXXXXX':j.error==='not waiting'?'واتساب ليس بانتظار الربط الآن، انتظر قليلاً ثم أعد المحاولة.':'تعذّر طلب الرمز: '+(j.error||r.status);}
catch(e){codeBox.textContent='تعذّر الاتصال بالخدمة.';}};
async function tick(){try{const r=await fetch('status',{cache:'no-store'});const s=await r.json();
pair.hidden=s.state!=='qr';help.hidden=s.state!=='qr';if(s.state==='qr'&&s.pairCode&&s.pairCode!==shown)showCode(s.pairCode);
if(s.state==='ready'){box.innerHTML='<p class="ok">✔ مرتبط بالرقم '+(s.phone?'+'+s.phone:'')+'</p><p>رموز الدخول تُرسل الآن من هذا الحساب.</p><button id="out">فك الربط</button>';
document.getElementById('out').onclick=async()=>{if(confirm('فك ربط واتساب؟ لن تصل رموز الدخول حتى تربطه من جديد.')){await fetch('logout',{method:'POST'});tick();}};}
else if(s.state==='qr'&&s.qr){box.innerHTML='<img alt="رمز QR" src="'+s.qr+'"><p>امسح الرمز خلال 20 ثانية — يتجدد تلقائياً.</p>';}
else{box.innerHTML='<p>'+({starting:'جارٍ تشغيل واتساب…',authenticated:'تم الربط، جارٍ الاتصال…',disconnected:'انقطع الاتصال، جارٍ إعادة المحاولة…'}[s.state]||('حالة: '+s.state+(s.error?' — '+s.error:'')))+'</p>';}}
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
    if (req.method === 'POST' && path === '/pair') {
      const { phone } = await readJson(req);
      const d = toDigits(phone);
      if (!/^\d{10,15}$/.test(d)) return send(res, 400, { error: 'bad phone' });
      try { return send(res, 200, { code: await pairingCode(d) }); }
      catch (e) { return send(res, e.code === 409 ? 409 : 500, { error: e.code === 409 ? 'not waiting' : e.message }); }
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
