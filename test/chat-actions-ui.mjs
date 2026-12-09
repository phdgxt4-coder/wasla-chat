// Checks the chat action UI: in-app confirm instead of the browser prompt, tap-to-jump on a quoted reply,
// and the edit bar showing the message being edited. Static checks on the shipped front end files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = readFileSync(join(ROOT, 'public', 'app.js'), 'utf8');
const html = readFileSync(join(ROOT, 'public', 'index.html'), 'utf8');
const css = readFileSync(join(ROOT, 'public', 'redesign.css'), 'utf8');

assert.doesNotMatch(app, /window\.confirm\(/, 'delete and hide use the in-app confirm, not the browser prompt');
assert.match(app, /function askConfirm\(text, yesLabel\)/, 'an in-app confirm helper exists');
assert.match(app, /askConfirm\('تمسح الرسالة دي عند الكل؟', 'امسح عند الكل'\)/, 'delete for all asks first');
assert.match(app, /askConfirm\('تمسح الرسالة دي عندك بس؟/, 'delete for me asks first');
assert.match(html, /id="confDlg"[^>]*role="alertdialog"/, 'the confirm dialog markup exists');
assert.match(html, /id="confYes"/, 'the confirm has a yes button');
assert.match(html, /id="confNo"/, 'the confirm has a cancel button');
assert.match(app, /class: 'quote jump'[^\n]*onclick: e => \{ e\.stopPropagation\(\); jumpToMsg\(m\.replyTo\); \}/, 'a quoted reply jumps to the original');
assert.match(app, /function jumpToMsg\(id\)/, 'the jump helper exists');
assert.match(app, /'بتعدّل: ' \+ snippetOf\(m\)/, 'the edit bar shows the message being edited');
assert.match(css, /\.row\.flash \.bubble/, 'the jumped-to message gets a short highlight');
console.log('PASS chat action UI checks');
