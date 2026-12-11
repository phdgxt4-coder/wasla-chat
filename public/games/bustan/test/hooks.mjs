// توصيل الهوكس في نسخة محلية للتجربة بس. الباتش مابيلمسش أي ملف مشترك؛ الملف ده بيعمل التعديلات
// الستة اللي في README مؤقتًا، وبيتراجع عنها بـrevert(). مابيتشغّلش في التطبيق.
// Local rehearsal of the six shared hooks. The patch never touches these files; this applies them
// temporarily and revert() puts every byte back.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..', '..', '..', '..');

const HOOKS = [
  {
    file: 'src/db.js',
    why: 'الجداول بتتعمل في المكان الوحيد اللي بيعمل جداول في التطبيق',
    find: "  db.exec('CREATE INDEX IF NOT EXISTS game_results_user ON game_results(user_id, game, created_at DESC)');\n",
    add: "  require('./games/bustan/schema').install(db);\n",
  },
  {
    file: 'server.js',
    why: 'موديول اللعبة لازم يتحمّل مع باقي الألعاب',
    find: "const redLight = require('./public/games/rlg12/rooms.js');\n",
    add: "const bustan = require('./src/games/bustan');\n",
  },
  {
    file: 'server.js',
    why: 'المسارات بتتركب بـrequireUser، وده اللي بيحط req.me',
    find: "require('./src/routes/notifications').mount(app, { db, requireUser, userBrief });\n",
    add: "const bustanGame = bustan.mount(app, { db, requireUser, log });\n",
  },
  {
    file: 'server.js',
    why: 'رسايل السوكيت بتتوزّع بالمقدمة في مكان واحد',
    find: "    const rlgMsg = !!data && typeof data.type === 'string' && data.type.indexOf('rlg:') === 0;\n",
    add: "    const bustanMsg = !!data && typeof data.type === 'string' && data.type.indexOf('bustan:') === 0;\n",
  },
  {
    file: 'server.js',
    why: 'التوصيل نفسه في سلسلة الإرسال',
    find: "    if (rlgMsg) { try { redLight.handle(ws, me, data); } catch (e) {",
    before: true,
    add: "    if (bustanMsg) { try { bustanGame.challenge.handle(ws, me, data); } catch (e) { /* الغرفة بتتنظف لوحدها */ } return; }\n",
  },
  {
    file: 'server.js',
    why: 'المقعد بيتعلّم إنه اتقطع عند قفل السوكيت',
    find: "    try { redLight.leaveRoom(ws, me.id, 'closed'); } catch (e) {",
    before: true,
    add: "    try { bustanGame.challenge.leaveRoom(ws, me.id, 'closed'); } catch (e) { /* ignore */ }\n",
  },
  {
    file: 'public/app.js',
    why: 'قايمة GAMES هي السجل الوحيد اللي شاشة الألعاب بتقراه',
    find: 'const GAMES = [\n',
    add: `const GAMES = [
  {
    id: 'bustan',
    name: 'بستان',
    desc: 'مزرعتك: ازرع واسقي واحصد وبيع، وزور صاحبك، وتحدّاه في ٣ دقايق',
    icon: '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M6 20V9l6-5 6 5v11"/><path d="M10 20v-5h4v5"/></svg>',
    open: () => loadGameScript('/games/bustan/farm.js').then(() => { if (!window.WaslaBustan) throw new Error('bustan missing'); window.WaslaBustan.open(); }),
  },
`,
  },
];

export function applyHooks(root) {
  const base = root || ROOT;
  const originals = [];
  for (const h of HOOKS) {
    const p = join(base, h.file);
    const text = readFileSync(p, 'utf8');
    if (text.indexOf(h.add) >= 0) continue; // already applied (whole insertion, not its first line)
    const at = text.indexOf(h.find);
    if (at < 0) throw new Error('hook anchor missing in ' + h.file + ': ' + h.find.slice(0, 60));
    const cut = h.before ? at : at + h.find.length;
    const next = text.slice(0, cut) + h.add + text.slice(cut);
    originals.push({ p, text });
    writeFileSync(p, next);
  }
  return function revert() { for (const o of originals.reverse()) writeFileSync(o.p, o.text); };
}

export default { applyHooks, HOOKS, ROOT };
