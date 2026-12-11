import { BASE, sleep, openBrowser } from '/tmp/wt-skip/_w_local.mjs';
const u = 'gcard' + Math.random().toString(36).slice(2, 5);
const r = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, name: u, password: 'test1234pass', email: u + '@t.local' }) });
const cookie = (r.headers.get('set-cookie') || '').match(/wasla_sid=[^;]+/)[0];
const c = await openBrowser({ cookie, PASS: 'test1234pass' }, '/tmp/airlocal', 'm1');
await sleep(1500);
await c.evaluate("(() => { const t = document.querySelector('[data-tab=\"games\"], #tabGames'); if (t) t.click(); })()");
await sleep(2000);
const info = await c.evaluate(`(() => {
  const card = document.querySelector('.game-card[data-game="draw"]');
  const b = card && card.querySelector('b');
  const ico = card && card.querySelector('.game-ico');
  const cb = card && card.getBoundingClientRect();
  const bb = b && b.getBoundingClientRect();
  const ib = ico && ico.getBoundingClientRect();
  const cs = b && getComputedStyle(b);
  return {
    card: cb && { x: Math.round(cb.x), w: Math.round(cb.width), h: Math.round(cb.height) },
    title: bb && { x: Math.round(bb.x), w: Math.round(bb.width), h: Math.round(bb.height) },
    ico: ib && { x: Math.round(ib.x), w: Math.round(ib.width) },
    css: cs && { dir: cs.direction, ws: cs.whiteSpace, ov: cs.overflow, align: cs.textAlign, font: cs.fontSize, display: cs.display, width: cs.width },
    scrollW: document.documentElement.scrollWidth,
  };
})()`);
console.log('draw', JSON.stringify(info));
await c.evaluate("(() => { const el = document.querySelector('.game-card'); if (el) el.scrollIntoView({ block: 'start' }); })()");
await sleep(500);
console.log('shot', await c.shot('/tmp/airshots', 'card-debug'));
try { c.proc.kill(); } catch (e) {}
