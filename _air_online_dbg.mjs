import { sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
import { readFileSync } from 'node:fs';
const a = JSON.parse(readFileSync('/tmp/acct-a.json'));
const c = await openBrowser(a, '/tmp/airlocal', 'e2');
await c.evaluate("(() => { const s = document.createElement('script'); s.src = '/games/airlines/air.js?31'; document.head.appendChild(s); })()");
for (let i = 0; i < 10; i++) { if (await c.evaluate('!!window.WaslaAirlines')) break; await sleep(600); }
await c.evaluate("(() => { if (window.WaslaAirlines) window.WaslaAirlines.open(); })()");
await sleep(600);
const r = await c.evaluate("(() => { try { const b = Array.from(document.querySelectorAll('#arRoot button')).find(x => (x.textContent||'').trim() === 'العب مع صاحبك'); if (!b) return 'no-button'; b.click(); return 'clicked'; } catch (e) { return 'err:' + e.message; } })()");
console.log('click', r);
await sleep(800);
const ui = await c.evaluate("(() => { const S = window.WaslaAirlines._S; return { screen: S.screen, html: (document.querySelector('#arRoot')||{}).innerHTML ? document.querySelector('#arRoot').innerHTML.length : 0, txt: (document.querySelector('#arRoot')||{}).innerText }; })()");
console.log('ui', JSON.stringify(ui).slice(0, 300));
const errs = c.evs.slice(-3).map((e) => JSON.stringify(e.params && e.params.exceptionDetails && e.params.exceptionDetails.text));
console.log('errors', JSON.stringify(errs));
try { c.proc.kill(); } catch (e) {}
