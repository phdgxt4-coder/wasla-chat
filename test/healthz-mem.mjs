// /healthz لازم يقول الذاكرة والبروسيسور: الأرقام دي هي اللي بتحدد تكلفة Railway.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const srv = readFileSync(join(ROOT, 'server.js'), 'utf8');
assert.match(srv, /function procState\(\)/, 'there is a process snapshot helper');
assert.match(srv, /rssMB: Math\.round\(m\.rss \/ 1048576\)/, 'RSS is reported in MB');
assert.match(srv, /peakRssMB/, 'the peak RSS since boot is kept');
assert.match(srv, /cpuPct:/, 'average CPU since boot is reported');
assert.match(srv, /ok: true, build: BUILD, mem: procState\(\)/, '/healthz returns it');
console.log('PASS healthz memory checks');
