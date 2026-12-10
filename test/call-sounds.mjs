// أصوات المكالمة: الطالعة والداخلة والمشغول لازم يبقوا مختلفين، والرنة الداخلة بتهز، والاهتزاز بيقف مع الرنة.
// بيشغّل الدوال الحقيقية من public/app.js على AudioContext وهمي ويعدّ النغمات.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const start = src.indexOf('function ringAC()'), end = src.indexOf('function showCallSheet(');
assert.ok(start > 0 && end > start, 'دوال الصوت موجودة');
const tones = [], vib = [], timers = [];
class Osc { constructor() { this.frequency = {}; } connect() {} start() { tones.push(this.frequency.value); } stop() {} }
class Gain { constructor() { this.gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }; } connect() {} }
class AC { constructor() { this.state = 'suspended'; this.currentTime = 0; this.destination = {}; } resume() { this.state = 'running'; } createOscillator() { return new Osc(); } createGain() { return new Gain(); } }
const ctx = { window: { AudioContext: AC }, navigator: { vibrate: p => { vib.push(p); return true; } },
  setInterval: (f, ms) => { timers.push(ms); return timers.length; }, clearInterval() {}, ringCtx: null, ringTimer: null };
vm.createContext(ctx);
vm.runInContext('let ringCtx = null, ringTimer = null;\n' + src.slice(start, end) + '\nthis.api = { ringStart, ringStop, busyTone, get ctx() { return ringCtx; } };', ctx);
const { api } = ctx;
let fails = 0; const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
api.ringStart('out');
ok(tones.join() === '425' && timers.at(-1) === 5000, 'الطالعة: 425Hz كل ٥ ثواني ' + tones.join());
ok(api.ctx.state === 'running', 'الـAudioContext المعلّق اتعمله resume');
ok(vib.length === 0 || vib.every(v => v === 0), 'الطالعة من غير اهتزاز');
tones.length = 0; api.ringStart('in');
ok(tones.join() === '784,659' && timers.at(-1) === 2000, 'الداخلة: نغمتين كل ثانيتين ' + tones.join());
ok(vib.some(v => Array.isArray(v) && v.length === 3), 'الداخلة بتهز');
vib.length = 0; api.ringStop();
ok(vib.includes(0), 'وقف الرنة بيوقف الاهتزاز');
tones.length = 0; api.busyTone();
ok(tones.length === 4 && tones.every(t => t === 425), 'المشغول: ٤ نغمات 425Hz');
ok(/case 'call_declined'[\s\S]{0,160}busyTone\(\)/.test(src), 'الرفض بيشغّل نغمة المشغول');
ok(/d\.code === 'busy'\) busyTone\(\)/.test(src), 'خطأ «مشغول» بيشغّل نغمة المشغول');
if (fails) { console.error('call-sounds: ' + fails + ' failed'); process.exit(1); }
console.log('call-sounds: ok');
