import { BASE, sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
const u = 'airx' + Math.random().toString(36).slice(2, 6);
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, name: u, password: 'test1234pass', email: u + '@t.local' }) });
const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
console.log('signup', r.status);
const a = { cookie, PASS: 'test1234pass' };
const g0 = await (await fetch(BASE + '/api/greeting', { headers: { Cookie: cookie } })).json();
if (g0.pending) { await fetch(BASE + '/api/greeting/' + g0.pending.id + '/start', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' }); await sleep(22000); await fetch(BASE + '/api/greeting/' + g0.pending.id + '/complete', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ posMs: 21000, durMs: 21000 }) }); console.log('greet done'); }
const c = await openBrowser(a, '/tmp/airlocal', 'x1');
await c.evaluate("(() => { const s = document.createElement('script'); s.src = '/games/airlines/air.js'; document.head.appendChild(s); })()");
for (let i = 0; i < 10; i++) { if (await c.evaluate('!!window.WaslaAirlines')) break; await sleep(600); }
console.log('loaded', await c.evaluate('!!window.WaslaAirlines'));
await c.evaluate("(() => { if (window.WaslaAirlines) window.WaslaAirlines.open(); })()");
await sleep(600);
await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#arRoot button')).find(x => (x.textContent||'').trim() === 'اقلع'); if (b) b.click(); })()");
await sleep(400);
await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#arRoot button')).find(x => (x.textContent||'').trim() === 'فهمت'); if (b) b.click(); })()");
await c.evaluate(`(() => {
  const S = window.WaslaAirlines._S;
  S.log = [];
  const orig = window.requestAnimationFrame;
  window.__ap = setInterval(() => {
    if (S.screen !== 'fly') { clearInterval(window.__ap); return; }
    const g = S.gates.find(x => !x.hit && !x.runway && x.x - S.x > 20);
    const tgt = g ? g.cy : (S.gates[S.gates.length - 1].cy - 30);
    S.hold = S.y > tgt;
    if (S.log.length < 400) S.log.push([Math.round(S.x), Math.round(S.y), g ? Math.round(g.x) : -1, g ? Math.round(g.cy) : -1, g ? g.gap : -1]);
  }, 25);
  return 'on';
})()`);
await sleep(1500); console.log('shot', await c.shot('/tmp/airshots', 'art-local'));
let last = null, done = false;
for (let i = 0; i < 60 && !done; i++) {
  await sleep(300);
  const st = await c.evaluate("(() => { const S = window.WaslaAirlines._S; return { e: S.screen, score: S.score, gates: S.passed, y: Math.round(S.y), why: S.why }; })()");
  last = st;
  if (st.e === 'over') done = true;
}
console.log('flight', JSON.stringify(last));
const log = await c.evaluate("(() => { const S = window.WaslaAirlines._S; return (S.log||[]).slice(-25); })()");
console.log('trace', JSON.stringify(log));
try { c.proc.kill(); } catch (e) {}
