// واجهة موافقة مساعد وصلة: سطر واحد وزرار صغير للي ماوافقش، ومفيش أي حاجة للي وافق،
// وسطر الإلغاء في الإعدادات. حالة /api/bot/status متعمولة هنا (available=true) عشان
// نقدر نشوف الحالتين؛ ده اختبار واجهة مش إثبات لاتصال Google.
process.env.NO_PROXY = '127.0.0.1,localhost';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find((p) => existsSync(p));
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-botui-'));
const PORT = 47800 + Math.floor(Math.random() * 150);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = (() => { const p = process.env.SHOTS_DIR || '/downloads/bot-consent-shots'; try { mkdirSync(p, { recursive: true }); return p; } catch (e) { const q = join(tmpdir(), 'wasla-bot-consent-shots'); mkdirSync(q, { recursive: true }); return q; } })();
const PASS = 'botui1234pass';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0, server = null, chrome = null;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '1', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', ACCOUNT_SWEEP: 'off' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    server.stdout.on('data', (d) => { out += d; if (out.includes('شغالة')) resolve(); });
    server.stderr.on('data', (d) => { out += d; });
    setTimeout(() => reject(new Error('server did not start')), 20000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--hide-scrollbars', `--user-data-dir=${join(DATA_DIR, 'chrome')}`, '--remote-debugging-port=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', (d) => { err += d; const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) resolve(m[1]); });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
  });
}
function connect(url) {
  const ws = new WebSocket(url);
  let id = 0; const pending = new Map();
  ws.on('message', (m) => { const d = JSON.parse(String(m)); if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); if (d.error) rej(new Error(d.error.message)); else res(d.result); } });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method, params })); return new Promise((res, rej) => pending.set(i, { res, rej })); };
  const evaluate = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || '')); return r.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); const p = join(SHOTS, name + '.png'); writeFileSync(p, Buffer.from(r.data, 'base64')); return p; };
  return { opened, send, evaluate, shot, close: () => ws.close() };
}

try {
  await startServer();
  const u = 'botui' + Math.random().toString(36).slice(2, 6);
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, email: String(u) + '@test.local', name: u, password: PASS }) });
  ok(r.status === 201, 'حساب جديد ' + u);
  completeTestGreetings(DATA_DIR);
  const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
  // البوت لازم يبقى في جهات الاتصال عشان محادثته تظهر في القائمة وinfo.isBot يتقرأ
  const addBot = await fetch(BASE + '/api/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ username: 'wasla_bot' }) });
  ok(addBot.status === 200 || addBot.status === 201, 'البوت اتضاف لجهات الاتصال (' + addBot.status + ')');

  const browserWs = await startChrome();
  const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl); await b.opened;
  const ctx = await b.send('Target.createBrowserContext', {});
  const t = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
  await sleep(300);
  const list = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'))).json();
  const c = connect(list.find((x) => x.id === t.targetId).webSocketDebuggerUrl); await c.opened;
  await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], domain: '127.0.0.1', path: '/' });
  // حالة المساعد متعمولة: متاح، والموافقة حسب window.__consented
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    (function(){
      var orig = window.fetch;
      window.__consented = false;
      window.fetch = function(u, o){
        var s = String(u);
        if (s.indexOf('/api/bot/status') >= 0) return Promise.resolve(new Response(JSON.stringify({ available: true, consented: !!window.__consented, wide: !!window.__consented, issue: null }), { status: 200, headers: { 'content-type': 'application/json' } }));
        if (s.indexOf('/api/bot/consent') >= 0) { window.__consented = (o && o.method || 'GET').toUpperCase() === 'POST'; return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })); }
        return orig.apply(window, arguments);
      };
    })();` });

  const unlockAndOpenBot = async () => {
    const gated = await c.evaluate("(function(){ var u=document.getElementById('unlock'); return !!u && !u.classList.contains('hidden') && u.getBoundingClientRect().height>0; })()");
    if (gated) {
      await c.evaluate("(function(){ var i=document.getElementById('unlockPass'); i.value='" + PASS + "'; i.dispatchEvent(new Event('input',{bubbles:true})); document.getElementById('unlockGo').click(); return true; })()");
      await sleep(2500);
      await c.send('Page.navigate', { url: BASE + '/' });
      await sleep(2500);
    }
    const clicked = await c.evaluate("(function(){ var el=[...document.querySelectorAll('button.contact, button, li, [role=button]')].filter(x=>/بوت/.test(x.innerText||'')&&x.offsetWidth>0)[0]; if(el){el.click(); return true;} try { if (typeof openChat === 'function') { openChat('wasla_bot'); return true; } } catch (e) {} return false; })()");
    await sleep(1500);
    // نادِ نفس الدالة اللي الواجهة بتناديها لما تفتح محادثة بوت (المتصفح المجرد مابيدوسش زي المستخدم)
    await c.evaluate("(async function(){ try { if (typeof loadContacts === 'function') await loadContacts(); } catch (e) {} try { if (typeof refreshBotStatus === 'function') refreshBotStatus('wasla_bot'); } catch (e) {} return true; })()");
    await sleep(1500);
    return clicked;
  };
  const panelState = async () => await c.evaluate("(function(){var p=document.getElementById('botConsentPanel'),t=document.getElementById('botConsentText');var vis=!!p&&!p.classList.contains('hidden')&&p.getBoundingClientRect().height>0;return {visible:vis,text:t?t.textContent:'',buttons:vis?[...p.querySelectorAll('button')].filter(b=>b.offsetWidth>0).map(b=>({label:b.innerText.trim(),disabled:b.disabled})):[],revokeRow:(function(){var r=document.getElementById('botRevokeRow');return !!r&&!r.hidden&&r.getBoundingClientRect().height>0;})()};})()");

  for (const [w, h] of [[390, 844], [768, 1024]]) {
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
    await c.send('Page.navigate', { url: BASE + '/' });
    await sleep(2600);
    const opened = await unlockAndOpenBot();
    ok(opened, w + ': محادثة البوت اتفتحت');
    const s1 = await panelState();
    console.log(w, 'new user panel', JSON.stringify(s1));
    ok(s1.visible, w + ': البانل ظاهر لحساب لسه ماوافقش');
    ok(/ZYNEX/.test(s1.text) && /محادثت/.test(s1.text) && /ملف/.test(s1.text) && s1.text.length < 120, w + ': النص سطر واحد قصير وبيقول المحادثة والملفات (' + s1.text.length + ' حرف)');
    ok(s1.buttons.length === 1 && s1.buttons[0].label === 'أوافق', w + ': زرار واحد «أوافق»');
    console.log('shot', await c.shot('bot-new-' + w));

    // الدوسة على «أوافق»
    await c.evaluate("(function(){var b=document.getElementById('botConsentAccept'); if(b) b.click(); return true;})()");
    await sleep(1500);
    const s2 = await panelState();
    console.log(w, 'after accept', JSON.stringify(s2));
    ok(!s2.visible, w + ': بعد «أوافق» البانل اختفى');
    await c.evaluate("(function(){var el=document.getElementById('botRevokeRow'); if(el) el.scrollIntoView({block:'center'}); return true;})()");
    await sleep(600);
    console.log('shot', await c.shot('bot-consented-' + w));
  }

  // الإعدادات: سطر الإلغاء للي وافق — بالعرضين
  for (const [w, h] of [[390, 844], [768, 1024]]) {
    await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 });
    await c.send('Page.navigate', { url: BASE + '/?tab=settings' });
    await sleep(3000);
    await c.evaluate("(async function(){ window.__consented = true; try { if (typeof loadBotRevoke === 'function') loadBotRevoke(); } catch (e) {} return true; })()");
    await sleep(1500);
    const rv = await c.evaluate("(function(){var r=document.getElementById('botRevokeRow');return {exists:!!r,visible:!!r&&!r.hidden&&r.getBoundingClientRect().height>0,label:r?r.innerText.trim():''};})()");
    console.log('settings ' + w + ' revoke row', JSON.stringify(rv));
    ok(rv.visible, 'الإعدادات ' + w + ': سطر إلغاء الموافقة ظاهر للي وافق');
    // نفس شكل صفوف الإعدادات التانية: مربع أيقونة 40×40، سهم، نفس الارتفاع ونفس حد اليمين
    const parity = await c.evaluate(`(function(){
      const row=document.getElementById('botRevokeRow');
      const sum=row&&row.querySelector('.set-sum');
      const theme=document.querySelector('#themeSettings .set-sum');
      if(!sum||!theme) return {ok:false,why:'row missing'};
      const ico=sum.querySelector('.set-ico'), chev=sum.querySelector('.set-chev');
      const r=(el)=>el.getBoundingClientRect();
      return {ok:true, ico:!!ico&&Math.round(r(ico).width)===40&&Math.round(r(ico).height)===40, chev:!!chev,
        h:[Math.round(r(sum).height),Math.round(r(theme).height)],
        rightEdge:[Math.round(r(sum).right-r(chev).right),Math.round(r(theme).right-r(theme.querySelector('.set-chev')).right)]};
    })()`);
    console.log('settings ' + w + ' row parity', JSON.stringify(parity));
    ok(parity.ok && parity.ico && parity.chev, w + ': صف الإلغاء فيه أيقونة 40×40 وسهم');
    ok(parity.h[0] === parity.h[1], w + ': نفس ارتفاع صف المظهر (' + parity.h.join('=') + ')');
    ok(parity.rightEdge[0] === parity.rightEdge[1], w + ': السهم على نفس حد اليمين (' + parity.rightEdge.join('=') + ')');
    await c.evaluate("(function(){var r=document.getElementById('botRevokeRow'); if(r) r.scrollIntoView({block:'center'}); return true;})()");
    await sleep(500);
    console.log('shot', await c.shot('bot-settings-' + w));
  }
  c.close(); b.close();
} catch (e) {
  console.error('failed: ' + (e && e.stack || e));
  failures++;
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) server.kill('SIGTERM');
  await sleep(300);
  try { rmSync(DATA_DIR, { recursive: true, force: true }); } catch (e) {}
}
console.log(failures ? 'FAILURES ' + failures : 'ALL PASS');
process.exit(failures ? 1 : 0);
