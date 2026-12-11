import { BASE, sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
const u = 'rushx' + Math.random().toString(36).slice(2, 5);
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, name: u, password: 'test1234pass', email: u + '@t.local' }) });
const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const H = { Cookie: cookie, 'Content-Type': 'application/json' };
const g = await (await fetch(BASE + '/api/greeting', { headers: H })).json();
if (g.pending) {
  await fetch(BASE + '/api/greeting/' + g.pending.id + '/start', { method: 'POST', headers: H, body: '{}' });
  await sleep(22000);
  await fetch(BASE + '/api/greeting/' + g.pending.id + '/complete', { method: 'POST', headers: H, body: JSON.stringify({ posMs: 21000, durMs: 21000 }) });
  console.log('greet done');
}
const c = await openBrowser({ cookie, PASS: 'test1234pass' }, '/tmp/airlocal', 'p1');
await c.evaluate("(() => { const s = document.createElement('script'); s.src = '/games/foodrush/rush.js?90'; document.head.appendChild(s); })()");
for (let i = 0; i < 10; i++) { if (await c.evaluate('!!window.WaslaFoodRush')) break; await sleep(600); }
await c.evaluate("(() => { if (window.WaslaFoodRush) window.WaslaFoodRush.open(); })()");
await sleep(900);
const info = await c.evaluate("(() => { const t = document.querySelector('.fr-tut'); return { tut: !!t, txt: t ? t.innerText.slice(0, 200) : '', buttons: Array.from(document.querySelectorAll('#frRoot button')).map(b => (b.textContent||'').trim()) }; })()");
console.log('tut', JSON.stringify(info).slice(0, 400));
console.log('shot', await c.shot('/tmp/airshots', 'rush-tut'));
const after = await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#frRoot button')).find(x => (x.textContent||'').trim() === 'فهمت'); if (b) b.click(); return 1; })()");
await sleep(700);
const info2 = await c.evaluate("(() => ({ tut: !!document.querySelector('.fr-tut'), saved: localStorage.getItem('wasla.rush.tut') }))()");
console.log('after', JSON.stringify(info2));
try { c.proc.kill(); } catch (e) {}
