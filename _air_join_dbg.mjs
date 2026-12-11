import { BASE, sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
import { readFileSync } from 'node:fs';
const A = JSON.parse(readFileSync('/tmp/acct-a.json'));
const H = { Cookie: A.cookie, 'Content-Type': 'application/json' };
// fresh room through the API so we know the code
const room = await (await fetch(BASE + '/api/games/airlines/room', { method: 'POST', headers: H, body: '{}' })).json();
console.log('room', room.code, room.status);
const c = await openBrowser(A, '/tmp/airlocal', 'j1');
await c.evaluate("(() => { const s = document.createElement('script'); s.src = '/games/airlines/air.js?50'; document.head.appendChild(s); })()");
for (let i = 0; i < 10; i++) { if (await c.evaluate('!!window.WaslaAirlines')) break; await sleep(600); }
await c.evaluate("(() => { if (window.WaslaAirlines) window.WaslaAirlines.open(); })()");
await sleep(600);
await c.evaluate("(() => { const b = Array.from(document.querySelectorAll('#arRoot button')).find(x => (x.textContent||'').trim() === 'العب مع صاحبك'); if (b) b.click(); })()");
await sleep(700);
const has = await c.evaluate("(() => !!document.getElementById('arCode'))()");
console.log('input present', has);
const r = await c.evaluate(`(() => { const i = document.getElementById('arCode'); if (!i) return 'no-input'; i.value = ${JSON.stringify(room.code)}; i.dispatchEvent(new Event('input', { bubbles: true })); const b = Array.from(document.querySelectorAll('#arRoot button')).find(x => (x.textContent||'').trim() === 'ادخل بالكود'); if (!b) return 'no-button'; b.click(); return 'clicked'; })()`);
console.log('join click', r);
await sleep(2500);
const st = await c.evaluate("(() => { const S = window.WaslaAirlines._S; return { screen: S.screen, code: S.room && S.room.code, status: S.room && S.room.status, txt: (document.querySelector('#arRoot .ar-body')||{}).innerText }; })()");
console.log('state', JSON.stringify(st).slice(0, 220));
try { c.proc.kill(); } catch (e) {}
