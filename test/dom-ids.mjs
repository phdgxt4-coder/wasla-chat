// أي $('#id').addEventListener / .onclick من غير حماية في app.js لازم الـ id يكون موجود في index.html
// أو بيتعمل في الكود نفسه. لو اتشال عنصر من الصفحة وفضل ربطه، التطبيق كله بيقف عند فحص الجلسة.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const js = readFileSync(join(ROOT, 'public/app.js'), 'utf8');
const html = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
// عناصر بتتعمل من الكود
for (const m of js.matchAll(/\bid:\s*'([^']+)'/g)) ids.add(m[1]);
for (const m of js.matchAll(/\.id\s*=\s*'([^']+)'/g)) ids.add(m[1]);
for (const m of js.matchAll(/id="([^"$]+)"/g)) ids.add(m[1]);

const missing = [];
for (const m of js.matchAll(/\$\('#([A-Za-z][\w-]*)'\)\.(addEventListener|onclick|oninput|onchange|onsubmit|onkeydown)\b/g)) {
  if (!ids.has(m[1])) missing.push(m[1]);
}
assert.deepEqual([...new Set(missing)], [], 'ربط مباشر لعناصر مش موجودة في الصفحة: ' + missing.join(', '));
console.log('dom-ids: ok');
