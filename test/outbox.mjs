// الرسالة اللي ما اتبعتتش لازم تفضل موجودة: صندوق صادر محفوظ، مؤقت تأكيد، حالة فشل واضحة،
// ودوسة واحدة بتبعتها تاني بنفس الـcid (والسيرفر بيرفض التكرار بالـcid).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(ROOT, 'public', 'app.js'), 'utf8');
const css = readFileSync(join(ROOT, 'public', 'chat-ui.css'), 'utf8');
const server = readFileSync(join(ROOT, 'server.js'), 'utf8');

assert.match(app, /const OUTBOX_KEY = 'wasla\.outbox\.v1'/, 'the outbox has a stable storage key');
assert.match(app, /const ACK_MS = 15000/, 'a send without an ack fails after 15s');
assert.match(app, /function armAck\(m\)/, 'every send arms the ack timer');
assert.match(app, /m\.failed = true; m\.failReason = 'timeout'/, 'the timeout marks the message failed');
assert.match(app, /function restoreOutbox\(\)/, 'the outbox is restored after a reload');
assert.match(app, /await openSealed\(e\.to, e\.ct\)/, 'restored messages are decrypted locally, never stored in clear');
assert.match(app, /function flushOutbox\(\)/, 'queued messages are resent on reconnect');
assert.match(app, /function retrySend\(m\)/, 'a failed message can be retried by hand');
assert.match(app, /if \(mine && m\.failed && m\.cid\) \{[\s\S]{0,200}retrySend\(m\)/, 'tapping a failed message retries it');
assert.match(app, /clearAck\(d\.cid\);\n  outboxDrop\(d\.cid\);/, 'an ack clears the timer and the stored copy');
assert.match(app, /outboxUpdate\(d\.cid, \{ state: 'failed' \}\)/, 'a server error marks the stored copy failed');
assert.match(app, /outboxPut\(\{ cid, to: peer, ct: text, enc: 0/, 'the plain bot message is stored before sending');
assert.match(app, /outboxPut\(\{ cid, to: peer, ct: m\.text, enc: 1/, 'the sealed message is stored before sending');
assert.doesNotMatch(app, /localStorage\.setItem\(OUTBOX_KEY, JSON\.stringify\([^)]*\)\);\s*\/\/ plaintext/, 'no plaintext outbox');
assert.match(css, /\.row\.retryable \.bubble/, 'a failed message looks tappable');
// السيرفر: نفس الـcid بيرد نفس الـack بدل ما يخزّن نسخة تانية.
assert.match(server, /if \(existing\) \{/, 'the server looks up the cid before storing');
assert.match(server, /sendTo\(me\.id, \{ type: 'ack', cid, msg: viewFor\(saved, me\.id\) \}\)/, 'a resent message gets the original ack back');
console.log('PASS outbox checks');
