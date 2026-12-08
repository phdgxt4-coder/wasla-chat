import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Checks the chat window: a long thread draws only its newest rows on open, and older rows are drawn as the member scrolls up.
// Run: node test/chat-rows.mjs
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { windowStart, WINDOW, STEP } = require('../public/chat-rows.js');

// Only the newest rows are drawn on open; the rest are drawn as the member scrolls up.
assert.equal(windowStart(339, WINDOW), 339 - WINDOW, 'a long thread draws only its newest rows');
assert.equal(windowStart(340, WINDOW), 340 - WINDOW, 'a new message keeps the same number of rows drawn');
assert.equal(windowStart(10, WINDOW), 0, 'a short thread draws everything');
assert.equal(windowStart(0, WINDOW), 0, 'an empty thread is fine');
assert.equal(windowStart(100, 0), 100, 'a window of zero rows draws nothing');
assert.ok(STEP > 0 && STEP < WINDOW, 'each scroll step reveals a few rows');

const app = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
const start = app.indexOf('function renderMessages(scrollEnd)');
const end = app.indexOf('function sendTextNow()', start);
assert.ok(start > 0 && end > start, 'renderMessages found in app.js');
const body = app.slice(start, end);
assert.ok(/windowStart\(all\.length/.test(body), 'renderMessages draws only the window');
assert.ok(body.includes('all[all.length - list.length - 1]'), 'the first drawn row gets its day label from the row before it');

assert.ok(app.includes('function revealOlderRows()'), 'scrolling up reveals drawn-but-hidden rows first');
assert.ok(/if \(box\.scrollTop <= 80\) \{\s*const all = S\.msgs\.get\(S\.chat\) \|\| \[\];\s*if \(\(S\.win\.get\(S\.chat\) \|\| WaslaChatRows\.WINDOW\) < all\.length\) revealOlderRows\(\);\s*else loadOlder\(S\.chat\);\s*\}/.test(app),
  'onMsgsScroll reveals local rows before asking the server');
assert.ok(app.includes('function rowForMsg(id)') && app.includes('const node = rowForMsg(id);'),
  'the pinned-message jump can reach a row that is not drawn yet');
assert.ok(app.includes('S.win.delete(peer);'), 'opening a chat starts again from the newest rows');

console.log('all chat window checks passed');
