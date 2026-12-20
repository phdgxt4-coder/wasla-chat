// توصيلية بند ٦: هوية الصوت — كل صوت متولّد في المتصفح، ومفيش أي ملف صوتي أو خدمة بفلوس.
// اللي بيتحرس هنا: كل حدث في اللعبة ليه صوت واحد ثابت، وكل الأصوات بتعدي على ماستر واحد،
// وكتم الصوت بيقفل كل حاجة، ومفيش اعتماد على ملف خارجي أو مكتبة صوت.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
let fails = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) fails++; };
const src = readFileSync(join(ROOT, 'public', 'games', 'delivery', 'drive.js'), 'utf8');

// ١) مصدر الصوت الوحيد هو WebAudio، مفيش ملفات ولا مكتبات
ok(/new \(window\.AudioContext \|\| window\.webkitAudioContext\)/.test(src), 'audio comes from WebAudio only');
ok(!/new Audio\(|\.mp3|\.ogg|\.wav|\.m4a/i.test(src), 'the game ships no audio files and no external player');
ok(!/howler|tone\.js|soundfont/i.test(src), 'no audio library is pulled in');

// ٢) ماستر واحد لكل الأصوات، وكتم الصوت بيقفل الكل
ok(/let masterGain = null/.test(src), 'there is a single master gain');
ok(/function master\(a\)/.test(src) && /masterGain\.connect\(a\.destination\)/.test(src), 'every voice routes through the master gain');
ok((src.match(/if \(!S\.sound\) return;/g) || []).length >= 3, 'the mute switch is checked before playing');

// ٣) كل حدث ليه صوت باسمه (مش beep سايب في نص الحدث)
const voices = ['sfxPickup', 'sfxDrop', 'sfxCrash', 'sfxUi', 'sfxTick', 'sfxEnd'];
voices.forEach((v) => {
  ok(new RegExp('function ' + v + '\\s*\\(').test(src), 'voice exists: ' + v);
  ok(new RegExp(v + '\\(\\)?;|' + v + '\\([^)]*\\);').test(src.replace(new RegExp('function ' + v, 'g'), '')), 'voice is wired to an event: ' + v);
});

// ٤) المحرك عنده أكتر من صوت وفلتر بيتحرك مع السرعة = إحساس تعشيق
ok(/engine = \{ o: o1, o2: o2, g: g, f: f \}/.test(src), 'the engine voice is two oscillators plus a filter');
ok(/setTargetAtTime\(56 \+ v \* 1\.7/.test(src) && /engine\.f\.frequency\.setTargetAtTime/.test(src), 'engine pitch and filter follow the speed');

// ٥) عدّ التصفير في آخر ١٠ ثواني، وحاد في آخر ٣
ok(/secLeft <= 10 && secLeft !== S\.lastTickSec/.test(src), 'the last ten seconds tick once per second');
ok(/sfxTick\(secLeft <= 3\)/.test(src), 'the last three seconds tick harder');

// ٦) كتم الصوت من الـHUD بيوقف المحرك فورًا
ok(/if \(!S\.sound\) engineStop\(\); else engineStart\(\);/.test(src), 'muting from the HUD stops the engine immediately');

console.log(fails ? 'delivery-sound: ' + fails + ' failed' : 'delivery-sound: all passed');
process.exit(fails ? 1 : 0);
