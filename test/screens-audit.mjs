// مكالمة صوتية جماعية بين ٣ على كروميوم حقيقي: الجرس، الانضمام، الصوت المباشر بين كل اتنين، الميك، الخروج.
// السيرفر بيشتغل مؤقت على قاعدة بيانات في /tmp.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('screens-audit: skipped (no Chromium)');
  process.exit(0);
}
const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-audit-'));
const PASS = 'test1234pass';
const PORT = 49000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = process.env.VC_SHOT_DIR || '';
let server = null, chrome = null;
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => { console.error('screens-audit: timed out'); process.exit(1); }, 900000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const on = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', on);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 20000).unref();
  });
}
function stopServer() {
  return new Promise(resolve => {
    if (!server) return resolve();
    const child = server; server = null;
    child.once('exit', resolve);
    child.kill('SIGTERM');
    setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) {} }, 3000).unref();
  });
}
function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('browser did not start')), 20000).unref();
  });
}
function connect(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const exceptions = [];
  ws.on('message', m => {
    const d = JSON.parse(String(m));
    if (d.method === 'Runtime.exceptionThrown') exceptions.push(d.params.exceptionDetails.exception?.description || 'page error');
    if (d.id && pending.has(d.id)) {
      const { res, rej } = pending.get(d.id);
      pending.delete(d.id);
      if (d.error) rej(new Error(d.error.message)); else res(d.result);
    }
  });
  const opened = new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  const send = (method, params = {}) => {
    const i = ++id;
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((res, rej) => pending.set(i, { res, rej }));
  };
  const evaluate = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page script failed: ' + (r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };
  const shot = async name => {
    if (!SHOTS) return null;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    const p = join(SHOTS, name + '.png');
    writeFileSync(p, Buffer.from(r.data, 'base64'));
    return p;
  };
  return { opened, send, evaluate, exceptions, shot, close: () => ws.close() };
}
async function waitFor(c, expr, ms) {
  const end = Date.now() + (ms || 8000);
  while (Date.now() < end) {
    if (await c.evaluate(expr).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
}
async function signup(name) {
  const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name, email: String(name) + '@test.local', name, password: PASS }) });
  assert.equal(r.status, 201, 'account ' + name + ' created');
  completeTestGreetings(DATA_DIR);
  const m = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/);
  assert.ok(m, 'session for ' + name);
  return m[0];
}
async function openTab(browserWs, cookie, url, label, size) {
  const ver = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/version'))).json();
  const b = connect(ver.webSocketDebuggerUrl);
  await b.opened;
  // كل تاب في سياق متصفح لوحده، وإلا الكوكي بتاعة آخر حساب بتغطي على اللي قبلها
  const ctx = await b.send('Target.createBrowserContext', {});
  const t = await b.send('Target.createTarget', { url: 'about:blank', browserContextId: ctx.browserContextId });
  await sleep(300);
  const list = await (await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'))).json();
  const target = list.find(x => x.id === t.targetId);
  assert.ok(target && target.webSocketDebuggerUrl, label + ' tab is up');
  const c = connect(target.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: cookie.split('=')[1], url: BASE + '/', path: '/' });
  const vp = size || { width: 390, height: 844 };
  await c.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: true });
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await c.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await c.send('Page.navigate', { url });
  await waitFor(c, "document.readyState === 'complete'", 15000);
  c.browser = b;
  return c;
}

// فحص الشاشات: كل شاشة رئيسية على ٨ عروض، فاتح وغامق. بيعدّ:
// سكرول بالعرض، كلام إنجليزي ظاهر، زراير أصغر من 44، وخانات كتابة خطها أقل من 16 (بيعمل زووم على آيفون).
// كل عنصر يا إما عرض بس (الطول بيتحسب) يا إما «عرض×طول» للوضع العرضي، زي 844x390 (موبايل نايم) و1024x768 (تابلت نايم).
const SIZES = (process.env.AUDIT_WIDTHS || '320,360,390,430,768,1024,1280,1920,844x390,1024x768').split(',').map(v => {
  const [w, h] = v.split('x').map(Number);
  return { w, h: h || (w >= 1024 ? 900 : (w >= 768 ? 1024 : 844)), land: !!h, tag: h ? w + 'x' + h : String(w) };
});
const WIDTHS = SIZES.map(z => z.w);
const THEMES = (process.env.AUDIT_THEMES || 'light,dark').split(',');
const PROBE = `(() => {
  const vw = window.innerWidth;
  const out = { overflow: 0, english: [], small: [], tinyInput: [] };
  const se = document.scrollingElement;
  if (se.scrollWidth > vw + 1) out.overflow = se.scrollWidth - vw;
  const vis = (n) => { const r = n.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false; return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < vw; };
  const desc = (n) => (n.id ? '#' + n.id : n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : ''));
  // كلام إنجليزي: أي كلمة لاتيني ٣ حروف أو أكتر في نص ظاهر، ماعدا اليوزرنيم واللينكات والأماكن اللي متعلمة ltr
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = tw.nextNode())) {
    const s = t.nodeValue.replace(/[\u2066-\u2069\u200e\u200f]/g, '').trim();
    if (!s || !/[A-Za-z]{3,}/.test(s)) continue;
    const p = t.parentElement;
    if (!p || p.closest('script,style,noscript,.ltr,[dir="ltr"],code,kbd,.username,.uname,.dev-name,svg,[translate="no"]')) continue;
    if (/^@?[a-z0-9_.]+$/i.test(s) || /^https?:/.test(s) || /^[\\w.+-]+@[\\w.-]+$/.test(s)) continue;
    if (!vis(p)) continue;
    out.english.push(desc(p) + ': ' + s.slice(0, 40));
  }
  for (const b of document.querySelectorAll('button, a[href], [role="button"], input[type="checkbox"], input[type="radio"], select')) {
    if (!vis(b)) continue;
    const r = b.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) {
      // الزرار الصغير بيعدّي لو مساحة اللمس الحقيقية حواليه (padding/::before) ≥ 44؛ مابنقدرش نقيس ::before هنا فبنسجّل وبس
      out.small.push(desc(b) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  for (const i of document.querySelectorAll('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="hidden"]), textarea, select')) {
    if (!vis(i)) continue;
    const fs = parseFloat(getComputedStyle(i).fontSize);
    if (fs < 16) out.tinyInput.push(desc(i) + ' ' + fs + 'px');
  }
  // تباين: كل نص ظاهر لازم يتشاف على الخلفية اللي تحته فعلًا (أقل من 3:1 يعني تقريبًا مختفي).
  // بنمشي لفوق لحد أول خلفية مليانة؛ لو قابلنا صورة/تدرج/فيديو بنسيب العنصر (مانقدرش نحسب).
  out.contrast = [];
  // أي صيغة لون (rgb/oklab/color-mix/color()) بتتحوّل لـ rgb عن طريق canvas، وبعدين الشفافية من القيمة نفسها
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true });
  const alphaOf = (s) => { const m = s.match(/\\/\\s*([\\d.]+%?)\\s*\\)$/) || s.match(/^rgba\\([^,]+,[^,]+,[^,]+,\\s*([\\d.]+)\\)$/); if (!m) return s === 'transparent' ? 0 : 1; return m[1].endsWith('%') ? parseFloat(m[1]) / 100 : parseFloat(m[1]); };
  const pc = (s) => { if (!s) return null; const a = alphaOf(s.trim()); if (a === 0) return { r: 0, g: 0, b: 0, a: 0 }; cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = s; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return { r: d[0], g: d[1], b: d[2], a: Math.min(1, a) }; };
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
      if (/^(VIDEO|IMG|CANVAS|IFRAME)$/.test(n.tagName) || cs.backdropFilter && cs.backdropFilter !== 'none' && n !== el) return null;
      if (Number(cs.opacity) < 1) return null;
      const c = pc(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 0.999) break; }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    const root = pc(getComputedStyle(document.documentElement).backgroundColor);
    if (layers.length === 0 || layers[layers.length - 1].a < 0.999) { if (root && root.a > 0.99) base = root; else return null; }
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };
  const seenC = new Set();
  const tw2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let t2;
  while ((t2 = tw2.nextNode())) {
    const s = t2.nodeValue.trim(); if (!s) continue;
    const p = t2.parentElement; if (!p || seenC.has(p) || p.closest('script,style,noscript,svg,[aria-hidden="true"]')) continue;
    seenC.add(p); if (!vis(p)) continue;
    const cs = getComputedStyle(p);
    if (cs.webkitBackgroundClip === 'text' || cs.backgroundClip === 'text' || (cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color)) continue;
    let fg = pc(cs.color); if (!fg || fg.a < 0.05) continue;
    const bg = bgOf(p); if (!bg) continue;
    if (fg.a < 1) fg = over(fg, bg);
    const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    if (ratio < 3) out.contrast.push(desc(p) + ' ' + ratio.toFixed(2) + ' «' + s.slice(0, 18) + '» ' + [fg, bg].map(c => 'rgb(' + [c.r, c.g, c.b].map(Math.round).join(',') + ')').join(' on '));
  }
  out.contrast = [...new Set(out.contrast)].slice(0, 12);
  out.english = [...new Set(out.english)].slice(0, 12);
  out.small = [...new Set(out.small)].slice(0, 20);
  return out;
})()`;

async function main() {
  await startServer();
  const ck = await signup('audit_me');
  const browserWs = await startChrome();
  const report = [];
  const SCREENS = [
    { name: 'auth', signedOut: true, path: '/' },
    { name: 'notfound', signedOut: true, path: '/no-such-page-here' },
    { name: 'help', signedOut: true, names: true, path: '/help.html' },
    { name: 'privacy', signedOut: true, names: true, path: '/privacy.html' },
    { name: 'about', signedOut: true, names: true, path: '/about' },
    { name: 'chat', tab: 'chat', expect: "(() => { const b = document.querySelector('#chatStart'); if (!b) return false; const r = b.getBoundingClientRect(); return r.height >= 44 && getComputedStyle(b).display !== 'none'; })()" },
    { name: 'groups', tab: 'chat', js: "document.querySelector('[data-pane=\"groups\"], #segGroups, .seg button:nth-child(2)') && document.querySelector('[data-pane=\"groups\"], #segGroups, .seg button:nth-child(2)').click()" },
    { name: 'explore', tab: 'explore' },
    { name: 'games', tab: 'games', expect: "document.querySelectorAll('#gamesGrid .game-card').length >= 3 && [...document.querySelectorAll('#gamesGrid .game-card')].every(c => { const nm = ((c.querySelector('.game-name') || {}).textContent || '').trim(); const al = (c.getAttribute('aria-label') || '').trim(); const sk = c.dataset.game === 'million' && c.hidden; return al.length > nm.length + 2 && al.startsWith(nm) && (c.getAttribute('title') || '').trim() && (sk || c.getBoundingClientRect().height >= 44); })" },
    { name: 'me', tab: 'me' },
    { name: 'settings', tab: 'settings', expect: "document.querySelector('#acctName').textContent.trim().length > 0 && document.querySelector('#setAv').textContent.trim().length > 0 && document.querySelectorAll('#paneSettings .set-group-t').length === 4 && document.querySelectorAll('#paneSettings .set-list').length === 4" },
    { name: 'reels', tab: 'reels' },
  ];
  const tab = await openTab(browserWs, ck, BASE + '/', 'audit', { width: 390, height: 844 });
  let unlocked = false;
  for (const sc of SCREENS) {
    for (const th of THEMES) {
      for (const z of SIZES) {
        const w = z.w, h = z.h;
        await tab.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1024 || (z.land && h < 500) });
        if (sc.signedOut) await tab.send('Network.clearBrowserCookies');
        else await tab.send('Network.setCookie', { name: 'wasla_sid', value: ck.split('=')[1], url: BASE + '/', path: '/' });
        await tab.send('Page.navigate', { url: BASE + (sc.path || '/') + '?theme=' + th });
        await waitFor(tab, "document.readyState === 'complete'", 15000);
        if (!sc.signedOut) {
          if (await waitFor(tab, "!!document.querySelector('#unlock') && !document.querySelector('#unlock').classList.contains('hidden')", unlocked ? 1500 : 8000)) {
            await tab.evaluate("document.querySelector('#unlockPass').value = " + JSON.stringify(PASS) + "; document.querySelector('#unlockGo').click()");
            await waitFor(tab, "document.querySelector('#unlock').classList.contains('hidden')", 20000);
            unlocked = true;
          }
          await waitFor(tab, "!!window.WaslaApp", 10000);
          await tab.evaluate("try { window.WaslaApp.showTab(" + JSON.stringify(sc.tab) + ") } catch (e) {} ; true");
          if (sc.js) await tab.evaluate(sc.js + '; true').catch(() => {});
        }
        await sleep(700);
        if (sc.expect) ok(await waitFor(tab, sc.expect, 4000), sc.name + ' ' + th + ' ' + z.tag + ': المحتوى الأساسي ظاهر');
        if (sc.name === 'games' && await tab.evaluate("!!document.querySelector('#gamesGrid [data-game=million]') && document.querySelector('#gamesGrid [data-game=million]').hidden").catch(() => false)) console.log('SKIP ' + th + ' ' + z.tag + ': ارتفاع كارت المليون (مخفي لأن البنك مش جاهز في السيرفر ده)');
        const r = await tab.evaluate(PROBE).catch((e) => ({ error: String(e) }));
        if (SHOTS && (w === 390 || w === 1280 || z.land)) await tab.shot(sc.name + '-' + th + '-' + z.tag);
        report.push({ screen: sc.name, theme: th, width: z.tag, ...r });
      }
    }
  }
  // عنوان التحية في الستة ثيمات: لازم يبقى كلام متلوّن (background-clip:text)، مش مستطيل لون من غير كلام
  await tab.send('Network.clearBrowserCookies');
  for (const th of ['light', 'dark', 'gold', 'ocean', 'emerald', 'rose']) {
    await tab.send('Page.navigate', { url: BASE + '/?theme=' + th });
    await waitFor(tab, "document.readyState === 'complete'", 15000);
    const g = await tab.evaluate(`(() => {
      const card = document.createElement('div'); card.className = 'greet-card neon';
      const h = document.createElement('h1'); h.className = 'greet-title'; h.textContent = 'تجربة';
      card.appendChild(h); document.body.appendChild(card);
      const cs = getComputedStyle(h);
      const bare = document.createElement('h1'); bare.className = 'greet-title'; document.body.appendChild(bare);
      const out = { clip: cs.webkitBackgroundClip || cs.backgroundClip, fill: cs.webkitTextFillColor, bare: getComputedStyle(bare).color };
      card.remove(); bare.remove(); return out;
    })()`).catch(e => ({ error: String(e) }));
    ok(g.clip === 'text', 'عنوان التحية كلام متلوّن في ثيم ' + th + ': ' + JSON.stringify(g));
    ok(g.bare === 'rgb(246, 249, 255)', 'عنوان التحية العادي فاتح على المشهد الغامق في ثيم ' + th + ': ' + g.bare);
  }
  // صفحات الخصوصية والمساعدة وعن وصلة لازم تسمّي الخدمات الخارجية باسمها (Google, Firebase, Railway...)؛ دي أسماء مش واجهة
  const NAMES = new Set(SCREENS.filter((x) => x.names).map((x) => x.name));
  for (const r of report) if (NAMES.has(r.screen)) r.english = [];
  const bad = report.filter((r) => r.overflow || (r.english && r.english.length) || (r.tinyInput && r.tinyInput.length));
  for (const r of report) {
    const flags = [];
    if (r.overflow) flags.push('overflow+' + r.overflow);
    if (r.english && r.english.length) flags.push('EN ' + JSON.stringify(r.english));
    if (r.tinyInput && r.tinyInput.length) flags.push('input<16 ' + JSON.stringify(r.tinyInput));
    if (r.contrast && r.contrast.length) flags.push('contrast ' + JSON.stringify(r.contrast));
    if (process.env.AUDIT_SMALL && r.small && r.small.length) flags.push('small ' + JSON.stringify(r.small));
    if (r.error) flags.push('ERR ' + r.error);
    console.log((flags.length ? 'FLAG ' : 'OK   ') + r.screen + ' ' + r.theme + ' ' + r.width + (flags.length ? ' ' + flags.join(' | ') : ''));
  }
  if (process.env.AUDIT_JSON) writeFileSync(process.env.AUDIT_JSON, JSON.stringify(report, null, 1));
  ok(tab.exceptions.length === 0, 'مفيش أخطاء في الصفحات: ' + tab.exceptions.slice(0, 3).join(' | '));
  ok(bad.every((r) => !r.overflow), 'مفيش سكرول بالعرض في أي شاشة');
  ok(bad.every((r) => !(r.tinyInput && r.tinyInput.length)), 'كل خانات الكتابة خطها 16 أو أكتر');
  ok(bad.every((r) => !(r.english && r.english.length)), 'مفيش كلام إنجليزي ظاهر');
  ok(report.every((r) => !(r.contrast && r.contrast.length)), 'كل نص ظاهر واضح على خلفيته (تباين 3:1 على الأقل) في كل الثيمات');
  try { tab.close(); tab.browser.close(); } catch (e) { /* ignore */ }
  try { chrome.kill('SIGKILL'); } catch (e) { /* ignore */ }
  await stopServer();
  await sleep(400);
  try { rmSync(DATA_DIR, { recursive: true, force: true, maxRetries: 5 }); } catch (e) { /* ignore */ }
  console.log(failures ? failures + ' FAILED' : 'screens-audit: all checks passed');
  process.exit(failures ? 1 : 0);
}
main().catch(async (e) => { console.error(e); try { chrome && chrome.kill('SIGKILL'); } catch (_) {} await stopServer(); process.exit(1); });
