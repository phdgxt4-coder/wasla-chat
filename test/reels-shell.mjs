import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const code = readFileSync(new URL('../public/reels.js', import.meta.url), 'utf8');
let count = 0;
function check(value, label) { assert.ok(value, label); console.log('PASS ' + label); count++; }
function classes(initial) { const set = new Set(initial); return { contains: x => set.has(x), add: x => set.add(x), remove: x => set.delete(x), toggle: (x, on) => on ? set.add(x) : set.delete(x) }; }
const listeners = {}, messages = [], events = {};
const home = { appendChild() {} };
const tabbar = { parentElement: home, nextSibling: null, offsetParent: {}, offsetHeight: 58, classList: classes([]) };
const root = { classList: classes(['hidden']), appendChild(x) { x.parentElement = this; }, querySelector() { return tabbar; }, contains() { return false; } };
const frame = { dataset: {}, style: {}, contentWindow: { postMessage(data, origin) { messages.push({data, origin}); } } };
const ids = { reels: root, reelsFrame: frame };
for (const id of ['reelsBtn','reelsClose','reelsPost']) ids[id] = { addEventListener(t, fn) { events[id + ':' + t] = fn; } };
let stopped = 0, publishType = null;
const document = { getElementById: id => ids[id], querySelector: () => tabbar, querySelectorAll: () => [], body: {style:{}}, documentElement:{clientHeight:844}, addEventListener() {} };
const window = { addEventListener(t, f) { listeners[t] = f; }, removeEventListener(){}, WaslaAudio:{stopAll(){stopped++;}}, WaslaPublish:{open(t){publishType=t;}}, WaslaApp:{state:{tab:'chat'}} };
vm.runInNewContext(code, { window, document, location:{origin:'https://wasla.test'}, Number });
check(!frame.src, 'shell does not load reels until opened');
window.WaslaReels.open();
check(frame.src === '/reels?embed=1', 'shell uses the shared standalone renderer');
check(frame.style.height === '786px', 'frame preserves room for the tabbar');
window.WaslaReels.close();
check(root.classList.contains('hidden') && messages.at(-1).data.wasla === 'stop', 'closing hides reels and stops iframe audio');
window.WaslaReels.open();
check(messages.at(-1).data.wasla === 'resume', 'reopening resumes the existing renderer');
window.WaslaReels.openAt(123);
check(messages.at(-1).data.wasla === 'reel' && messages.at(-1).data.id === 123, 'openAt targets the shared renderer');
events['reelsPost:click']();
check(publishType === 'reel', 'reel publishing always uses the publish overlay');
listeners.message({origin:'https://wasla.test',source:{},data:{wasla:'audio'}});
check(stopped === 1, 'messages from unrelated frames are ignored');
listeners.message({origin:'https://wasla.test',source:frame.contentWindow,data:{wasla:'audio'}});
check(stopped === 2, 'renderer audio stops shell audio');
check(!/createElement|api\/videos|api\/posts|function slide|function render/.test(code), 'shell has no duplicate renderer or upload path');
const page = readFileSync(new URL('../public/reels-page.js', import.meta.url),'utf8');
check(page.includes('d.wasla==="resume"') && page.includes('e.source!==window.parent'), 'shared renderer accepts resume only from its parent');
console.log(count + ' PASS, 0 FAIL');

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
check(html.includes('.reels.embedded>:not(#reelsFrame):not(.tabbar):not(#reelsClose):not(#reelsPost)'), 'embedded reels keeps close and publish controls visible');
check(html.includes('id="reelsClose"') && html.includes('id="reelsPost"'), 'the retained overlay controls remain present in the shell');
check(/\.reels-post\{[^}]*env\(safe-area-inset-top/.test(html) && /\.reels-post\{[^}]*inset-inline-end:60px/.test(html), 'publish control respects safe area and does not overlap close');

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
check(/function showTab\(name\) \{[\s\S]{0,500}if \(name === 'reels'\)/.test(app), 'direct reels links use the overlay instead of an absent pane');
check(app.includes("showTab(wantTab)"), 'entry honors the requested tab');
