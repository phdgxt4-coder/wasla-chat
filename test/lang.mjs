// Language: English is offered in settings, the default follows the phone's language, a saved choice wins,
// and every translated label in the page has both an Arabic and an English entry.
// lang.js runs in a small sandbox (no browser needed). Run: node test/lang.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const LANG_JS = read('public/lang.js');

function sandbox(language, saved) {
  const store = new Map(saved ? [['wasla-lang', saved]] : []);
  const root = { lang: 'ar', dir: 'rtl' };
  const labels = { langCurrent: { textContent: '' } };
  const doc = {
    documentElement: root,
    readyState: 'complete',
    addEventListener() {},
    dispatchEvent() { return true; },
    querySelectorAll() { return []; },
    getElementById(id) { return labels[id] || null; }
  };
  const ctx = {
    document: doc,
    navigator: { language },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(LANG_JS, ctx);
  return { lang: ctx.window.WaslaLang, root, store, labels };
}

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// Default from the phone's language.
let s = sandbox('en-US');
ok(s.lang.current() === 'en' && s.root.lang === 'en' && s.root.dir === 'ltr', 'English phone with nothing saved opens in English (left to right)');
s = sandbox('ar-EG');
ok(s.lang.current() === 'ar' && s.root.lang === 'ar' && s.root.dir === 'rtl', 'Arabic phone opens in Arabic (right to left)');
s = sandbox('fr-FR');
ok(s.lang.current() === 'ar', 'a phone in another language falls back to Arabic');
s = sandbox('en-GB');
ok(s.lang.tag() === 'en-GB', 'English dates use the English locale');

// A saved choice wins over the phone.
s = sandbox('en-US', 'ar');
ok(s.lang.current() === 'ar' && s.root.dir === 'rtl', 'a saved Arabic choice wins over an English phone');
s = sandbox('ar-EG', 'en');
ok(s.lang.current() === 'en' && s.root.lang === 'en', 'a saved English choice wins over an Arabic phone');
s = sandbox('ar-EG', 'xx');
ok(s.lang.current() === 'ar', 'an unknown saved value is ignored and the phone decides');

// Switching in settings applies, saves, and updates the picker label.
s = sandbox('ar-EG');
s.lang.set('en');
ok(s.store.get('wasla-lang') === 'en', 'choosing English saves it on this device');
ok(s.root.lang === 'en' && s.root.dir === 'ltr', 'choosing English turns the page to English and left to right');
ok(s.lang.t('tab.chat') === 'Chats' && s.lang.tag() === 'en-GB', 'after switching, labels and dates are English');
ok(s.labels.langCurrent.textContent === 'English', 'the language picker shows the current choice');
s.lang.set('ar');
ok(s.store.get('wasla-lang') === 'ar' && s.lang.t('tab.chat') === 'الشات' && s.root.dir === 'rtl', 'switching back restores Arabic');

// Static checks on the page wiring.
const html = read('public/index.html');
const app = read('public/app.js');
const sw = read('public/sw.js');
ok(html.indexOf('/lang.js') > -1 && html.indexOf('/lang.js') < html.indexOf('/app.js'), 'index.html loads lang.js before app.js');
ok(/data-lang-choice="en"/.test(html) && /data-lang-choice="ar"/.test(html), 'settings offers Arabic and English');
ok(/id="langSettings"/.test(html) && /id="langCurrent"/.test(html), 'the language picker sits in settings next to appearance');
ok(/\[data-lang-choice\]/.test(app) && /WaslaLang\.set\(/.test(app), 'app.js wires the language buttons');
ok(!/toLocale\w*String\('ar-EG'/.test(app), 'app.js dates no longer hard-code the Arabic locale');
ok(sw.includes("'/lang.js'"), 'the service worker shell caches lang.js');

// Every translated label in the page has an English entry, and its Arabic text matches the dictionary.
const en = sandbox('en-US').lang;
const arDict = sandbox('ar-EG').lang;
const pairs = [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)</g)];
ok(pairs.length >= 10, `the page has translated labels (${pairs.length} found)`);
for (const [, key, text] of pairs) {
  ok(en.t(key) !== key, `English exists for ${key}`);
  ok(text === arDict.t(key), `Arabic text on the page matches the dictionary for ${key}`);
}

if (failures) { console.error(`lang: ${failures} failed`); process.exitCode = 1; }
else console.log('lang: ok');
