// قواعد إشعار المكالمة في service worker: بيتعرض لما مفيش تاب ظاهر، وبيتسكت لما التطبيق قدام
// المستخدم (الشيت جواه)، و«قفل المكالمة» بيقفل الإشعار اللي على الشاشة.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = readFileSync(join(ROOT, 'public', 'sw.js'), 'utf8');
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

function load(env) {
  const handlers = {};
  const shown = [];
  const closed = [];
  const ctx = {
    console,
    URL,
    Promise,
    setTimeout,
    clearTimeout,
    Response,
    Request,
    Headers,
    fetch: async () => new Response('', { status: 200 }),
    caches: { open: async () => ({ put: async () => {}, match: async () => null, keys: async () => [], delete: async () => true }), match: async () => null, keys: async () => [], delete: async () => true },
    self: {
      addEventListener: (t, f) => { handlers[t] = f; },
      location: { origin: 'https://wasla.test' },
      registration: {
        showNotification: async (title, opts) => { shown.push({ title, ...opts }); },
        getNotifications: async () => (env.notifications || []).map((n) => ({ tag: n.tag, close: () => closed.push(n.tag) })),
        scope: 'https://wasla.test/',
      },
      clients: {
        matchAll: async () => (env.clients || []),
        openWindow: async () => {},
      },
      skipWaiting: async () => {},
      addEventListener_: null,
    },
    registration: null,
    clients: null,
  };
  ctx.self.clients = ctx.self.clients;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { push: handlers.push, shown, closed };
}

async function fire(h, data) {
  let p = Promise.resolve();
  h.push({ data: { json: () => data }, waitUntil: (x) => { p = x; } });
  await p;
  return p;
}

// ١) مكالمة ومفيش تاب ظاهر: الإشعار بيتعرض بخصائص المكالمة
{
  const h = load({ clients: [] });
  await fire(h, { title: 'مها', body: 'بيتصل بيك… مكالمة صوتية', call: true, tag: 'call:c1', url: '/?ring=c1' });
  ok(h.shown.length === 1, 'مكالمة من غير تاب ظاهر: إشعار واحد اتعرض');
  ok(h.shown[0] && h.shown[0].requireInteraction === true && Array.isArray(h.shown[0].vibrate), 'الإشعار بيفضل على الشاشة ويهز');
  ok(h.shown[0] && h.shown[0].tag === 'call:c1', 'الإشعار بنفس الـtag');
}

// ٢) مكالمة والتطبيق قدام المستخدم: مفيش إشعار (الشيت جوه الصفحة)
{
  const h = load({ clients: [{ visibilityState: 'visible' }, { visibilityState: 'hidden' }] });
  await fire(h, { title: 'مها', body: 'بيتصل بيك… مكالمة صوتية', call: true, tag: 'call:c2' });
  ok(h.shown.length === 0, 'مكالمة وتاب ظاهر: مفيش إشعار زيادة');
}

// ٣) تاب في الخلفية بس: الإشعار بيتعرض
{
  const h = load({ clients: [{ visibilityState: 'hidden' }] });
  await fire(h, { title: 'مها', body: 'بيتصل بيك… مكالمة صوتية', call: true, tag: 'call:c3' });
  ok(h.shown.length === 1, 'تاب في الخلفية: الإشعار بيتعرض');
}

// ٤) قفل المكالمة: بيقفل إشعار الرنين ومش بيعرض حاجة
{
  const h = load({ notifications: [{ tag: 'call:c4' }, { tag: 'wasla' }] });
  await fire(h, { t: 'call_end', call: 'c4', tag: 'call:c4' });
  ok(h.shown.length === 0, 'قفل المكالمة: مفيش إشعار جديد');
  ok(h.closed.length === 1 && h.closed[0] === 'call:c4', 'قفل المكالمة: إشعار الرنين اتقفل بس');
}

// ٥) رسالة عادية: بتتعرض زي الأول
{
  const h = load({ clients: [{ visibilityState: 'visible' }] });
  await fire(h, { title: 'مها', body: 'رسالة جديدة', tag: 'wasla' });
  ok(h.shown.length === 1, 'رسالة عادية: الإشعار بيتعرض حتى والتطبيق مفتوح');
}

console.log(failures ? ('FAILURES ' + failures) : 'ALL PASS');
process.exit(failures ? 1 : 0);
