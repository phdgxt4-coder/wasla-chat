// Presence and read receipts are gone from the front end: no double or blue ticks, no read state,
// no online/offline dot or classes, no last-seen text. The single sent tick and the three-dot menus stay.
// Static checks only (files are read, not run). Run: node test/presence-ui.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'download') walk(p, out); }
    else out.push(p);
  }
  return out;
}

const clientFiles = walk(join(ROOT, 'public')).filter((f) => ['.js', '.html', '.css'].includes(extname(f)));
const rel = (f) => f.slice(ROOT.length + 1);

// 1. The read-cursor module is gone and nothing loads or caches it.
assert.equal(existsSync(join(ROOT, 'public/read-cursors.js')), false, 'public/read-cursors.js must be removed');
assert.equal(existsSync(join(ROOT, 'test/read-cursors.mjs')), false, 'test/read-cursors.mjs must be removed');
for (const f of clientFiles) {
  const src = readFileSync(f, 'utf8');
  assert.doesNotMatch(src, /read-cursors|WaslaReadCursors/, `${rel(f)} must not use the read-cursor module`);
  assert.doesNotMatch(src, /readUpTo/, `${rel(f)} must not keep a read position`);
  assert.doesNotMatch(src, /group_read/, `${rel(f)} must not handle group read events`);
}

// 2. Ticks: only the sent tick, the pending clock and the failed mark remain. No read state.
for (const f of clientFiles) {
  const src = readFileSync(f, 'utf8');
  assert.doesNotMatch(src, /tick\.read\b/, `${rel(f)} must not style a read tick`);
  assert.doesNotMatch(src, /tick\s*read|'read'\s*:\s*\{\s*t:/, `${rel(f)} must not build a read tick`);
  assert.doesNotMatch(src, /✓✓/, `${rel(f)} must not show a double tick`);
  assert.doesNotMatch(src, /اتقريت/, `${rel(f)} must not show the read label`);
  assert.doesNotMatch(src, /isRead\(/, `${rel(f)} must not check read state`);
}
const app = read('public/app.js');
assert.match(app, /function ticksFor\(m\) \{[\s\S]*?return \{ t: '✓', c: 'sent' \};/, 'app.js keeps a single sent tick for my messages');
const groups = read('public/groups.js');
assert.match(groups, /: \{ t: '✓', c: 'sent' \};/, 'groups.js keeps a single sent tick for my messages');
const chatCss = read('public/chat-ui.css');
assert.match(chatCss, /\.tick\.sent\{color:#94A3B8\}/, 'chat-ui.css keeps the sent tick style');
assert.match(chatCss, /\.tick\.fail\{/, 'chat-ui.css keeps the failed tick style');

// 3. No green or online dot next to names, and no online/offline state on the chat head.
for (const f of clientFiles) {
  const src = readFileSync(f, 'utf8');
  assert.doesNotMatch(src, /peerState\.(online|offline)/, `${rel(f)} must not style an online peer line`);
  assert.doesNotMatch(src, /classList\.(add|remove|toggle)\(\s*'(online|offline)'/, `${rel(f)} must not toggle an online or offline class`);
  assert.doesNotMatch(src, /presence-dot|online-dot|status-dot|green-dot|active-dot/i, `${rel(f)} must not render a presence dot`);
}
assert.doesNotMatch(app, /renderChatHead[\s\S]*?online/, 'the chat head does not compute an online state');

// 4. No last-seen text or field in the front end (the admin panel too).
// صفحة الخصوصية مستثناة بقصد: لعبة «بستان» فعلاً بتحفظ last_seen_at لكل حساب
// (src/games/bustan/schema.js)، فالسياسة لازم تقول كده. اللي ممنوع هو إن الواجهة
// تعرض «آخر ظهور» لحد تاني، مش إن السياسة تذكر إننا بنحفظه.
for (const f of clientFiles.filter((x) => !/(privacy|terms)\.html$/.test(x))) {
  const src = readFileSync(f, 'utf8');
  assert.doesNotMatch(src, /last_seen|lastSeen|آخر ظهور/, `${rel(f)} must not show last seen`);
}

// 5. Kept on purpose: the three-dot menus are untouched, and the unread counter is still used.
const html = read('public/index.html');
assert.match(app, /unread/, 'app.js still reads the unread counter');
assert.match(read('public/index.html') + read('public/app.js'), /markChatViewed|\/read/, 'the mark-as-read call that feeds the unread counter stays');
assert.equal(existsSync(join(ROOT, 'public/modes.css')), true, 'modes.css stays');
assert.match(app, /function msgActions\(/, 'the message three-dot menu code is still there (not touched)');

console.log('presence-ui: ok');
