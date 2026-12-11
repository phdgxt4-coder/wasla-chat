import { sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
import { readFileSync } from 'node:fs';
const a = JSON.parse(readFileSync('/tmp/acct-a.json'));
const c = await openBrowser(a, '/tmp/airlocal', 'e3');
await c.evaluate("(() => { const s = document.createElement('script'); s.src = '/games/airlines/air.js?32'; document.head.appendChild(s); })()");
for (let i = 0; i < 10; i++) { if (await c.evaluate('!!window.WaslaAirlines')) break; await sleep(600); }
const err = await c.evaluate("(() => { try { window.WaslaAirlines.open(); return 'ok'; } catch (e) { return (e && e.message) + ' || ' + ((e && e.stack) || '').split('\\n').slice(0, 4).join(' <- '); } })()");
console.log('open', err);
await sleep(500);
const info = await c.evaluate("(() => { const r = document.querySelector('#arRoot'); return { n: r ? r.childElementCount : -1, txt: r ? r.innerText.slice(0, 80) : '' }; })()");
console.log('root', JSON.stringify(info));
try { c.proc.kill(); } catch (e) {}
