// كورة وصلة: اللعبة بتتحمّل بس لما حد يفتحها من شاشة الألعاب، والملعب بيتعرض فعلًا (مش كانفس فاضي)،
// والتحكم باللمس على الشاشة، والجول بيتحسب، والرجوع بيرجّع التطبيق زي ما كان.
// بيشتغل على كروميوم حقيقي (SwiftShader للـWebGL) على سيرفر مؤقت بقاعدة بيانات لوحدها.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { completeTestGreetings } from './greeting-fixture.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN || ['/usr/bin/chromium', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].find(p => existsSync(p));
if (!CHROME || !existsSync(CHROME)) {
  console.log('football-game: skipped (no Chromium)');
  process.exit(0);
}

const DATA_DIR = mkdtempSync(join(tmpdir(), 'wasla-test-'));
const PASS = 'test1234pass';
const PORT = 48000 + Math.floor(Math.random() * 1000);
const BASE = `http://127.0.0.1:${PORT}`;
let server = null;
let chrome = null;
const timer = setTimeout(() => { console.error('football-game: timed out'); process.exit(1); }, 200000);
timer.unref();

function startServer() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR, UPLOAD_DIR: join(DATA_DIR, 'uploads'), BOT_ENABLED: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', BREVO_API_KEY: '', MAIL_FROM: '', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
    server = spawn(process.execPath, [join(ROOT, 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const onData = d => { out += d; if (out.includes('شغالة')) resolve(); };
    server.stdout.on('data', onData);
    server.stderr.on('data', d => { out += d; });
    server.on('exit', code => { if (code !== null && code !== 0 && code !== 143) reject(new Error('server exited ' + code)); });
    setTimeout(() => reject(new Error('server did not start')), 15000);
  });
}

function startChrome() {
  return new Promise((resolve, reject) => {
    chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--hide-scrollbars', '--remote-debugging-port=0',
      `--user-data-dir=${join(DATA_DIR, 'chrome')}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    chrome.stderr.on('data', d => {
      err += d;
      const m = err.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('browser did not start')), 15000);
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
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  return { opened, send, evaluate, exceptions, sleep, close: () => ws.close() };
}

async function waitFor(c, expr, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await c.evaluate(expr).catch(() => false)) return true;
    await c.sleep(150);
  }
  return false;
}

// أطراف شاشة اللعبة: الكانفس والعصا وزرار الشوط لازم يكونوا جوه الشاشة.
function layoutProbe() {
  const box = el => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  const inside = r => !!r && r.l >= -1 && r.t >= -1 && r.r <= vw + 1 && r.b <= vh + 1 && r.w > 0 && r.h > 0;
  const canvas = document.querySelector('#fbCanvas');
  const joy = box(document.querySelector('#fbJoy')), shoot = box(document.querySelector('#fbShoot'));
  return {
    vw, vh,
    canvas: box(canvas),
    canvasFills: !!canvas && canvas.getBoundingClientRect().width >= vw - 1 && canvas.getBoundingClientRect().height >= vh - 1,
    joy, shoot,
    joyInside: inside(joy), shootInside: inside(shoot),
    shootBig: !!shoot && shoot.w >= 44 && shoot.h >= 44,
    scoreText: (document.querySelector('.fb-score') || {}).textContent || '',
  };
}

// يلعب شوية: بيحرّك العصا ناحية الكورة وبيشوط لما يقرب، ويرجّع اللي حصل.
async function play(c, ms) {
  const end = Date.now() + ms;
  let last = null;
  while (Date.now() < end) {
    const raw = await c.evaluate(`(() => {
      const s = window.WaslaFootball.state(); if (!s) return 'null';
      const dx = s.ball.x - s.you.x, dz = s.ball.z - s.you.z, d = Math.hypot(dx, dz) || 1;
      s.joy.x = dx / d; s.joy.z = dz / d;
      if (d < 2.2) { s.charging = true; s.charge = 1; } else if (s.charging) s.charging = false;
      return JSON.stringify({ y: s.score.you, a: s.score.ai, t: Math.round(s.time), d: Math.round(d * 10) / 10,
        ball: [Math.round(s.ball.x * 10) / 10, Math.round(s.ball.y * 10) / 10, Math.round(s.ball.z * 10) / 10] });
    })()`);
    last = raw && raw !== 'null' ? JSON.parse(raw) : last;
    if (last && (last.y > 0 || last.a > 0)) return last;
    await c.sleep(120);
  }
  return last;
}

async function run() {
  await startServer();
  const user = 'fb' + Math.random().toString(36).slice(2, 8);
  const signup = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: user, email: String(user) + '@test.local', name: 'اختبار', password: PASS }),
  });
  assert.equal(signup.status, 201, 'test account is created');
  completeTestGreetings(DATA_DIR);
  const sid = (signup.headers.get('set-cookie') || '').match(/wasla_sid=([^;]+)/);
  assert.ok(sid, 'test account gets a session');

  const browserWs = await startChrome();
  const http = await fetch(browserWs.replace('ws://', 'http://').replace(/\/devtools\/browser\/.*$/, '/json/list'));
  const page = (await http.json()).find(t => t.type === 'page');
  const c = connect(page.webSocketDebuggerUrl);
  await c.opened;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  await c.send('Network.enable');
  await c.send('Network.setCookie', { name: 'wasla_sid', value: sid[1], url: BASE + '/', path: '/' });
  const setSize = (w, h, mobile) => c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await setSize(390, 844, true);
  await c.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  await c.send('Page.navigate', { url: BASE + '/?tab=games' });
  await waitFor(c, "document.readyState === 'complete'", 10000);
  if (await c.evaluate("!!document.querySelector('#unlock:not(.hidden)')")) {
    await c.evaluate(`document.getElementById('unlockPass').value = ${JSON.stringify(PASS)}; document.getElementById('unlockGo').click();`);
  }
  assert.ok(await waitFor(c, "!document.getElementById('app').classList.contains('hidden')", 15000), 'the app opens');
  await waitFor(c, "document.querySelector('#paneGames.on') && document.querySelector('#gamesGrid .game-card')", 8000);

  // 1) اللعبة ظاهرة ككارت في شاشة الألعاب، وكودها لسه مش محمّل.
  const card = await c.evaluate(`(() => {
    // كارت FC 1/2 بيتلاقى بالاسم مش بالترتيب، لأن شاشة الألعاب فيها كروت لينكات كمان
    const all = [...document.querySelectorAll('#gamesGrid .game-card')];
    const b = all.find(x => ((x.querySelector('b') || {}).textContent || '').trim() === 'FC 1/2') || all[0];
    if (!b) return null;
    const sm = b.querySelector('small');
    return { name: (b.querySelector('b') || {}).textContent || '', desc: sm ? sm.textContent : '', aria: b.getAttribute('aria-label') };
  })()`);
  assert.ok(card, 'the games screen shows a game card');
  assert.equal(card.name, 'FC 1/2', 'the card is FC 1/2, written with the slash');
  // الكارت بقى بيوصف اللعبة لقارئ الشاشة (aria-label + title): الاسم في الأول، والوصف بعده.
  // الفحص بيحرس الشكلين مع بعض، فلو حد شال الوصف أو غيّر الاسم بيتكشف.
  assert.ok(String(card.aria || '').startsWith('FC 1/2'), 'the card is named for screen readers: ' + card.aria);
  assert.ok(/ماتش كورة|٢٢ لاعب/.test(String(card.aria || '')), 'the card still carries the spoken description: ' + card.aria);
  assert.equal(await c.evaluate('typeof window.WaslaFootball'), 'undefined', 'the game code is not loaded before anyone opens it');
  assert.equal(await c.evaluate("!!document.querySelector('script[src=\"/games/fc12/football.js\"]')"), false, 'no game script tag in the page before opening');

  // 2) دوس الكارت: الكود يتحمّل واللعبة تفتح بملعب حقيقي.
  await c.evaluate(`[...document.querySelectorAll('#gamesGrid .game-card')].find(x => ((x.querySelector('b') || {}).textContent || '').trim() === 'FC 1/2').click()`);
  assert.ok(await waitFor(c, "!!document.querySelector('#fbOverlay') && !!window.WaslaFootball && !!window.WaslaFootball.state()", 10000), 'the game opens and starts a match');
  assert.equal(await c.evaluate('typeof window.WaslaFootball.snapshot'), 'function', 'the game is loaded by the games screen');
  await c.sleep(500);
  const glOk = await c.evaluate("(() => { const c = document.querySelector('#fbCanvas'); return !!(c && (c.getContext('webgl') || c.getContext('experimental-webgl'))); })()");
  assert.equal(glOk, true, 'the canvas has a real WebGL context');

  const green = p => p[1] > p[0] + 5 && p[1] > p[2] + 3;
  // أول كام فريم بيفضلوا فاضيين على WebGL بالبرمجيات، فبنستنى لحد ما الملعب يظهر
  let px = null;
  for (let i = 0; i < 14; i++) {
    px = await c.evaluate("window.WaslaFootball.snapshot([[0.1,0.7],[0.9,0.65],[0.5,0.8],[0.5,0.55]])");
    if (Array.isArray(px) && px.filter(green).length >= 2) break;
    await c.sleep(250);
  }
  assert.ok(Array.isArray(px) && px.length === 4, 'the game renders a frame');
  const greens = px.filter(green).length;
  assert.ok(greens >= 2, 'the screen shows the green pitch, not an empty canvas: ' + JSON.stringify(px));

  const lay390 = await c.evaluate(`(${layoutProbe.toString()})()`);
  assert.equal(lay390.canvasFills, true, 'the pitch canvas fills the 390x844 screen');
  assert.equal(lay390.joyInside, true, 'the joystick is fully on screen at 390');
  assert.equal(lay390.shootInside, true, 'the shoot button is fully on screen at 390');
  assert.equal(lay390.shootBig, true, 'the shoot button is a real tap target (44px or more)');
  assert.match(lay390.scoreText, /0/, 'the score board starts at 0');

  // 2b) 11 ضد 11: 22 لاعب على الملعب، كل فريق 11، ومنتشرين مش واقفين في مكان واحد.
  const squads = await c.evaluate(`(() => {
    const s = window.WaslaFootball.state();
    const all = s.team.concat(s.foes);
    const zs = all.map(p => p.z);
    return { you: s.team.length, foes: s.foes.length, gk: all.filter(p => p.role === 'gk').length,
      spread: Math.round(Math.max(...zs) - Math.min(...zs)), owner: s.owner !== undefined };
  })()`);
  assert.equal(squads.you, 11, 'the user team has 11 players');
  assert.equal(squads.foes, 11, 'the computer team has 11 players');
  assert.equal(squads.gk, 2, 'each team has a goalkeeper');
  assert.ok(squads.spread > 25, 'the two teams are spread over the pitch, not stacked: ' + squads.spread);

  // 3) ماتش حقيقي: الكورة بتتحرك والنتيجة بتتغير.
  let played = await play(c, 20000);
  if (!played || played.y + played.a === 0) {
    // لو الكمبيوتر ماجابش جول لوحده: بنعمل اللي بيعمله اللاعب — بنوقف ورا الكورة قصاد الجول ونشوط.
    await c.evaluate(`(() => {
      const s = window.WaslaFootball.state();
      s.you.x = 0; s.you.z = -16.5; s.you.face = Math.PI; s.joy.x = 0; s.joy.z = -1;
      s.ball.x = 0; s.ball.y = 0.42; s.ball.z = -17.6; s.ball.vx = 0; s.ball.vy = 0; s.ball.vz = 0;
      s.owner = null; s.noc = 1; s.charging = true; s.charge = 1;
      // The match sim gives the goalkeeper a random chance to save even a hard shot.
      // Move him out of this scripted open-goal shot so the score assertion is deterministic.
      const keeper = s.foes.find(p => p.role === 'gk');
      if (keeper) { keeper.x = 10.5; keeper.vx = 0; keeper.vz = 0; }
    })()`);
    await c.sleep(200);
    await c.evaluate('(() => { const s = window.WaslaFootball.state(); s.charging = false; window.WaslaFootball.shoot(); })()');
    // الماتش بيعدّ بساعة اللعب؛ على ريندرر سوفتوير الثانية الحقيقية أبطأ بكتير، فبنستنى الجول نفسه
    const goalBy = Date.now() + 30000;
    while (Date.now() < goalBy) {
      const sc = JSON.parse(await c.evaluate("JSON.stringify(window.WaslaFootball.state().score)"));
      if (sc.you + sc.ai > 0) break;
      await c.sleep(500);
    }
    played = JSON.parse(await c.evaluate("JSON.stringify((() => { const s = window.WaslaFootball.state(); return { y: s.score.you, a: s.score.ai, t: Math.round(s.time) }; })())"));
  }
  assert.ok(played, 'the match keeps running');
  assert.ok(played.t < 120, 'the match clock is counting down: ' + played.t);
  assert.ok(played.y + played.a > 0, 'a goal is scored in the match: ' + JSON.stringify(played));
  const hud = await c.evaluate("(() => ({ you: document.querySelector('#fbYou').textContent, ai: document.querySelector('#fbAI').textContent, flash: document.querySelector('#fbFlash').textContent }))()");
  assert.equal(hud.you, String(played.y), 'the on-screen score matches the game state');
  assert.equal(hud.ai, String(played.a), 'the computer score matches the game state');

  // 3b) أونلاين: واحد يعمل غرفة ويطلع كود، صاحبه يدخل بالكود، والماتش بيتلعب على السيرفر.
  const u2 = 'fb' + Math.random().toString(36).slice(2, 8);
  const signup2 = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: u2, email: String(u2) + '@test.local', name: 'اختبار', password: PASS }),
  });
  assert.equal(signup2.status, 201, 'the second test account is created');
  completeTestGreetings(DATA_DIR);
  const sid2 = (signup2.headers.get('set-cookie') || '').match(/wasla_sid=([^;]+)/);
  assert.ok(sid2, 'the second account gets a session');

  await c.evaluate("document.querySelector('#fbNetBtn').click()");
  assert.equal(await c.evaluate("document.querySelector('#fbNetP').classList.contains('hidden')"), false, 'the online panel opens');
  await c.evaluate("document.querySelector('#fbCreate').click()");
  assert.ok(await waitFor(c, "window.WaslaFootball.online().code.length === 4", 12000), 'the host gets a room code');
  const roomCode = await c.evaluate("window.WaslaFootball.online().code");
  assert.match(roomCode, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/, 'the code is four characters from the room alphabet: ' + roomCode);
  assert.equal(await c.evaluate("document.querySelector('#fbCodeEl').textContent"), roomCode, 'the code is shown on screen for the host');

  const ws2 = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws', { headers: { Cookie: 'wasla_sid=' + sid2[1] } });
  const got2 = [];
  ws2.on('message', d => { try { got2.push(JSON.parse(d.toString())); } catch (e) { /* ignore */ } });
  await new Promise((res, rej) => { ws2.on('open', res); ws2.on('error', rej); });
  ws2.send(JSON.stringify({ type: 'fc12:join', code: roomCode }));
  assert.ok(await waitFor(c, "window.WaslaFootball.online().online === true", 12000), 'the match starts on the host phone when the guest joins');
  const hostNet = await c.evaluate('window.WaslaFootball.online()');
  assert.equal(hostNet.side, 0, 'the host plays side 0');
  assert.equal(await c.evaluate("document.querySelector('#fbNetP').classList.contains('hidden')"), true, 'the online panel closes when the match starts');
  await c.sleep(600);
  const room2 = got2.filter(m => m.type === 'fc12:room').pop();
  const start2 = got2.filter(m => m.type === 'fc12:start').pop();
  assert.ok(room2 && room2.side === 1, 'the guest is side 1');
  assert.ok(start2 && start2.code === roomCode, 'the guest is told the match started');

  // الضيف بيحرّك ويجري، والسيرفر بيبعت سنابشوت للاتنين
  for (let i = 0; i < 12; i++) { ws2.send(JSON.stringify({ type: 'fc12:input', i: { jx: 1, jz: 0, sprint: 1 } })); await c.sleep(100); }
  const snaps = got2.filter(m => m.t === 'fc12:snap');
  assert.ok(snaps.length >= 5, 'the guest receives server snapshots: ' + snaps.length);
  const lastSnap = snaps[snaps.length - 1];
  assert.equal(lastSnap.p.length, 66, 'a snapshot carries all 22 players');
  assert.ok(Array.isArray(lastSnap.sc) && lastSnap.sc.length === 2, 'a snapshot carries the score');
  assert.ok(lastSnap.tm <= 120 && lastSnap.tm > 0, 'a snapshot carries the match clock: ' + lastSnap.tm);
  const t0 = lastSnap.tm;
  await c.sleep(2000);
  const t1 = got2.filter(m => m.t === 'fc12:snap').pop().tm;
  assert.ok(t1 < t0, 'the server is running the match clock down: ' + t0 + ' -> ' + t1);
  const hudNet = await c.evaluate("(() => ({ y: document.querySelector('#fbYou').textContent, a: document.querySelector('#fbAI').textContent, st: window.WaslaFootball.state() }))()");
  const liveSnap = got2.filter(m => m.t === 'fc12:snap').pop();
  assert.equal(hudNet.y, String(liveSnap.sc[0]), 'the host screen shows the server score');
  assert.equal(hudNet.a, String(liveSnap.sc[1]), 'the host screen shows the guest score');
  assert.equal(hudNet.st.team.length, 11, 'the host still has 11 players on the pitch online');
  assert.equal(hudNet.st.foes.length, 11, 'the host still faces 11 players online');
  ws2.close();
  // الخروج من الغرفة بيرجّع ماتش محلي عادي
  await c.evaluate("document.querySelector('#fbNetBtn').click()");
  await c.sleep(200);
  await c.evaluate("document.querySelector('#fbLeave').click()");
  await c.sleep(400);
  const afterLeave = await c.evaluate("(() => ({ net: window.WaslaFootball.online(), panel: document.querySelector('#fbNetP').classList.contains('hidden'), st: window.WaslaFootball.state() }))()");
  assert.equal(afterLeave.net.online, false, 'leaving the room ends the online match');
  assert.equal(afterLeave.panel, true, 'the online panel closes when the player leaves');
  assert.equal(afterLeave.st.team.length + afterLeave.st.foes.length, 22, 'a normal 11 v 11 match is back after leaving the room');

  // 4) الرجوع يقفل اللعبة ويسيب التطبيق شغال.
  await c.evaluate("document.querySelector('#fbOverlay .fb-back').click()");
  assert.ok(await waitFor(c, "!document.querySelector('#fbOverlay')", 4000), 'the back button closes the game');
  assert.equal(await c.evaluate("!!document.querySelector('#fbCanvas')"), false, 'the game canvas is gone, nothing keeps drawing');
  await c.evaluate("document.querySelector('[data-tab=\"chat\"]').click()");
  await c.sleep(400);
  assert.equal(await c.evaluate("document.querySelector('#paneChat').classList.contains('on')"), true, 'the chat screen still opens after playing');

  // 5) نفس الحاجة على شاشة 768.
  await setSize(768, 900, false);
  await c.sleep(300);
  await c.evaluate("document.querySelector('#gamesBtn').click()");
  await waitFor(c, "document.querySelector('#paneGames.on')", 4000);
  await c.evaluate(`[...document.querySelectorAll('#gamesGrid .game-card')].find(x => ((x.querySelector('b') || {}).textContent || '').trim() === 'FC 1/2').click()`);
  assert.ok(await waitFor(c, "!!document.querySelector('#fbOverlay') && !!window.WaslaFootball.state()", 8000), 'the game opens again at 768');
  await c.sleep(500);
  // 6) الأصول: الموديلات والنجيلة والأصوات بتوصل، واللعبة بالعرض.
  const assets = await c.evaluate('window.WaslaFootball.assets()');
  assert.equal(assets.goal, true, 'the goal model loads from the game folder');
  assert.equal(assets.ball, true, 'the ball model loads from the game folder');
  assert.equal(assets.grass, true, 'the grass texture loads');
  assert.deepEqual(assets.sounds, ['kick', 'whistle-kickoff', 'whistle-fulltime', 'cheer'], 'all four sounds load');
  // اللاعب المجسّم: عضم وحركة جري حقيقية على الملعب
  const pl = await c.evaluate('window.WaslaFootball.player()');
  assert.equal(pl.loaded, true, 'the rigged player model loads');
  assert.ok(pl.tris >= 3000, 'the rigged player is a real mesh, not a box: ' + pl.tris + ' triangles');
  assert.equal(pl.joints, 24, 'the rigged player has the 24-bone skeleton');
  assert.ok(Math.abs(pl.dur - 0.8333) < 0.05, 'the run clip is the real Run_03 cycle: ' + pl.dur + 's');
  assert.ok(pl.keys >= 20, 'the run clip animates most of the skeleton: ' + pl.keys + ' nodes');
  const sk = await c.evaluate('window.WaslaFootball.skinDebug()');
  const finite = v => typeof v === 'number' && isFinite(v);
  assert.ok(sk.mn.every(finite) && sk.mx.every(finite), 'the skinned pose has real numbers, not NaN');
  const hgt = sk.mx[1] - sk.mn[1];
  assert.ok(hgt > 1.1 && hgt < 2, 'the posed player is human sized: ' + hgt.toFixed(2) + ' m');
  assert.ok(sk.mx[2] - sk.mn[2] > 0.5, 'the run pose has the legs apart, so the clip is applied: ' + (sk.mx[2] - sk.mn[2]).toFixed(2));
  const lay768 = await c.evaluate(`(${layoutProbe.toString()})()`);
  assert.equal(lay768.canvasFills, true, 'the pitch canvas fills the 768x900 screen');
  assert.equal(lay768.joyInside, true, 'the joystick is fully on screen at 768');
  assert.equal(lay768.shootInside, true, 'the shoot button is fully on screen at 768');
  let px768 = null;
  for (let i = 0; i < 14; i++) {
    px768 = await c.evaluate("window.WaslaFootball.snapshot([[0.1,0.72],[0.9,0.68],[0.5,0.82]])");
    if (Array.isArray(px768) && px768.filter(green).length >= 2) break;
    await c.sleep(250);
  }
  assert.ok(px768 && px768.filter(green).length >= 2, 'the pitch renders at 768 too: ' + JSON.stringify(px768));
  await c.evaluate("document.querySelector('#fbOverlay .fb-back').click()");
  assert.ok(await waitFor(c, "!document.querySelector('#fbOverlay')", 4000), 'the game closes at 768');

  assert.deepEqual(c.exceptions, [], 'no page errors');
  c.close();
}

let code = 0;
try {
  await run();
  console.log('football-game: ok');
} catch (e) {
  code = 1;
  console.error('football-game: FAILED', e.message);
} finally {
  if (chrome) chrome.kill('SIGKILL');
  if (server) { server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 300)); }
  rmSync(DATA_DIR, { recursive: true, force: true });
}
process.exit(code);
