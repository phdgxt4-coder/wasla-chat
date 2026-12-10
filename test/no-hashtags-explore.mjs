// Feature 3 of the launch list: no hashtag UI in posts or Explore, and no "people you may know" block in Explore.
// Static checks only: the stored hashtags and the server API (trends, tag pages) stay as they are.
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

// 1. The tag page script is gone and nothing loads or caches it.
assert.equal(existsSync(join(ROOT, 'public/tags.js')), false, 'public/tags.js must be removed');
assert.doesNotMatch(read('public/index.html'), /tags\.js/, 'index.html must not load tags.js');
const sw = read('public/sw.js');
assert.doesNotMatch(sw, /tags\.js/, 'the service worker shell must not list tags.js');
assert.ok(Number((sw.match(/const V = 'wasla-v(\d+)';/) || [])[1]) >= 62, 'the service worker cache version is v62 or newer');

// 2. Links: URLs still link, hashtags no longer become buttons.
const links = read('public/links.js');
assert.doesNotMatch(links, /tag-lnk|tagNode|WaslaTags/, 'links.js must not build hashtag buttons');
assert.doesNotMatch(links, /\\p\{L\}/, 'links.js must not match #hashtags');
assert.match(links, /https\?:/, 'links.js still links full web addresses');
assert.match(links, /window\.WaslaLinks = \{ nodes: nodes, set: set, html: html \};/, 'links.js keeps its exported API');

// 3. No hashtag UI anywhere in the front end (other than the old downloaded bundle).
const jsFiles = walk(join(ROOT, 'public')).filter((f) => ['.js', '.mjs', '.html', '.css'].includes(extname(f)));
for (const f of jsFiles) {
  const src = readFileSync(f, 'utf8');
  const rel = f.slice(ROOT.length + 1);
  assert.doesNotMatch(src, /WaslaTags/, `${rel} must not reference the tag page`);
  assert.doesNotMatch(src, /tag-lnk|tag-chip|tag-row|tag-screen|tag-feed|tag-bar\b/, `${rel} must not use hashtag UI classes`);
  assert.doesNotMatch(src, /\/api\/tags\//, `${rel} must not call the hashtag API`);
}
assert.doesNotMatch(read('public/app.js'), /WaslaTags/, 'app.js must not call the tag page');

// 4. Explore: no people-suggestion block and no call to the suggestion API.
const explore = read('public/explore.js');
const indexHtml = read('public/index.html');
for (const words of ['أشخاص مقترحين', 'ممكن تعرفهم', 'ممكن تعرف', 'أشخاص ممكن']) {
  assert.equal(explore.includes(words) || indexHtml.includes(words), false, `Explore must not show "${words}"`);
}
assert.doesNotMatch(explore, /explore\/people/, 'explore.js must not call the people suggestions');
assert.doesNotMatch(indexHtml, /explore\/people/, 'index.html must not call the people suggestions');

// 5. The server keeps the stored data and the hashtag API as they are.
const server = read('server.js');
assert.match(server, /app\.get\('\/api\/tags\/trends'/, 'server keeps the trends route');
assert.match(server, /app\.get\('\/api\/tags\/:tag'/, 'server keeps the tag page route');

console.log('no-hashtags-explore: ok');
