import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const recovery = require('../public/chat-recovery.js');
const root = new URL('../public/', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const sw = readFileSync(new URL('sw.js', root), 'utf8');
const responsive = readFileSync(new URL('responsive.css', root), 'utf8');

const readable = {
  selected: true, tab: 'chat', pageVisible: true, chatOpen: true,
  atBottom: true, gateOpen: false,
};
assert.equal(recovery.canMarkRead(readable), true, 'a visible open conversation at the bottom may be marked read');
assert.equal(recovery.canMarkRead({ ...readable, tab: 'explore' }), false, 'another tab must not mark chat messages read');
assert.equal(recovery.canMarkRead({ ...readable, pageVisible: false }), false, 'a hidden page must not mark messages read');
assert.equal(recovery.canMarkRead({ ...readable, atBottom: false }), false, 'messages outside the visible end must remain unread');
assert.equal(recovery.canMarkRead({ ...readable, chatOpen: false }), false, 'a closed conversation must not mark messages read');
assert.equal(recovery.canMarkRead({ ...readable, gateOpen: true }), false, 'the greeting gate must not mark messages read');
assert.equal(recovery.canMarkRead({ ...readable, selected: false }), false, 'a conversation outside the selected pane must not be marked read');

const fetched = [
  { id: 101, cid: 'stored-101', text: 'server version' },
  { id: 102, cid: 'stored-102', text: 'newer server row' },
];
const current = [
  { id: 1, cid: 'old-page-1', text: 'older page' },
  { id: 101, cid: 'stored-101', text: 'stale copy' },
  { id: 103, cid: 'live-103', text: 'arrived during fetch' },
  { cid: 'stored-102', ts: 4, text: 'pending copy of a saved message' },
  { cid: 'pending-104', ts: 5, text: 'still sending' },
];
const merged = recovery.mergeHistory(fetched, current, new Set([1, 101]));
assert.deepEqual(merged.map(m => m.id || m.cid), [1, 101, 102, 103, 'pending-104'], 'history keeps older pages, the latest server snapshot, live arrivals, and unsent messages exactly once');
assert.equal(merged.find(m => m.id === 101).text, 'server version', 'the server copy replaces stale state for the same message ID');

const queue = [JSON.stringify({ type: 'message', cid: 'already-queued' })];
const pending = [
  { cid: 'already-queued', wire: { type: 'message', cid: 'already-queued' } },
  { cid: 'lost-ack', wire: { type: 'message', cid: 'lost-ack', text: 'ciphertext' } },
  { cid: 'failed', failed: true, wire: { type: 'message', cid: 'failed' } },
  { id: 9, cid: 'confirmed', wire: { type: 'message', cid: 'confirmed' } },
];
assert.equal(recovery.queuePending(queue, pending), 1, 'only an unconfirmed message absent from the queue is retried');
assert.equal(recovery.queuePending(queue, pending), 0, 'reconnection retries are idempotently deduplicated');
assert.deepEqual(queue.map(x => JSON.parse(x).cid), ['already-queued', 'lost-ack'], 'the retry queue preserves its existing messages');

assert.equal((html.match(/id="attachBtn"/g) || []).length, 1, 'the chat composer has one attachment button');
assert.doesNotMatch(html, /id="photoBtn"/, 'the old duplicate photo button is absent');
// ممكن يبقى فيه سكربتات تانية بينهم (زي بوابة التحديث)، المهم الترتيب: الاسترجاع قبل التطبيق
// app.js بيتحمّل بـ?v=... لكسر الكاش، فالنسخة مش ثابتة: بنقبل أي نسخة بعد اسم الملف.
assert.match(html, /<script src="\/chat-recovery\.js(?:\?[^"]*)?" defer><\/script>[\s\S]*?<script src="\/app\.js(?:\?[^"]*)?" defer><\/script>/, 'the recovery helper loads before the chat app');
assert.ok(Number((sw.match(/const V = 'wasla-v(\d+)';/) || [])[1]) >= 62, 'the service worker cache version is v62 or newer');
assert.match(sw, /'\/chat-recovery\.js'/, 'the recovery helper is included in the offline shell');

const touchRules = responsive.slice(responsive.indexOf('/* أهداف لمس موحّدة'));
assert.match(touchRules, /@media \(max-width: 1279px\)/, 'chat touch target rules cover phones and tablets');
assert.match(touchRules, /#chatCol \.chat-head \.icon-btn[\s\S]*?width: 44px !important;[\s\S]*?min-height: 44px !important;/, 'private chat header controls meet the 44px touch target despite the stronger legacy selector');
assert.match(touchRules, /\.grp-bar \.icon-btn[\s\S]*?width: 44px !important;[\s\S]*?min-height: 44px !important;/, 'group chat header controls meet the 44px touch target');
assert.match(touchRules, /\.composer \.mic:not\(\.rec\)[\s\S]*?width: 44px !important;[\s\S]*?min-height: 44px !important;/, 'voice recording controls meet the 44px touch target');

console.log('all chat recovery checks passed');
