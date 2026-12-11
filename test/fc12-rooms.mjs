// غرف الماتش الأونلاين: اتنين بس، والسيرفر هو اللي بيلعب ويحسب النتيجة.
// الاختبار ده على السيرفر نفسه من غير متصفح ومن غير سوكيت حقيقي.
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rooms = require(join(ROOT, 'src/fc12-rooms.js'));

let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

const A = { userId: 11, username: 'ahmed' };
const B = { userId: 22, username: 'mona' };
const C = { userId: 33, username: 'tarek' };

// 1) إنشاء غرفة: كود قصير من حروف واضحة
const made = rooms.create(A, 1000);
ok(!!made.room, 'الغرفة بتتعمل');
const code = made.room.code;
ok(typeof code === 'string' && code.length === rooms.CODE_LEN, 'الكود قصير: ' + code);
ok(/^[2-9A-HJ-NP-Z]+$/.test(code), 'الكود من غير حروف بتتلخبط (0/O/1/I)');
ok(rooms.create(C, 1001).room.code !== code, 'كل غرفة ليها كود مختلف');

// 2) الانضمام
ok(rooms.join('ZZZZ', B, 1002).error === 'no_room', 'كود غلط بيترفض');
const joined = rooms.join(code.toLowerCase(), B, 1003);
ok(joined.side === 1 && joined.room.started, 'اللاعب التاني بيدخل والغرفة بتبدأ (الكود بيقبل حروف صغيرة)');
ok(rooms.join(code, C, 1004).error === 'full', 'الغرفة اتنين بس، والتالت بيترفض');
ok(rooms.join(code, A, 1005).side === 0, 'صاحب الغرفة لو رجع لنفس الغرفة مش بياخد مكان تاني');

// 3) الماتش شغّال على السيرفر: ٢٢ لاعب والساعة بتعدّ
const room = rooms.join(code, A, 1006).room;
ok(room.state.team.length === 11 && room.state.foes.length === 11, 'السيرفر لعب ٢٢ لاعب');
ok(room.state.twoHuman === true, 'الطرفين بيتحكموا بلاعبين حقيقيين');
const t0 = room.state.time;
rooms.tick(1000 + 3000);
ok(room.state.time < t0, 'الساعة بتنقص على السيرفر: ' + Math.round(t0) + ' → ' + Math.round(room.state.time));

// 4) المدخلات بتوصل: كل طرف بيحرك لاعبه هو
const zA0 = room.state.you.z, zB0 = room.state.you2.z;
rooms.setInput(code, A.userId, { jz: -1 });
rooms.setInput(code, B.userId, { jz: 1 });
let now = 4000;
for (let i = 0; i < 40; i++) { now += 50; rooms.tick(now); }
ok(room.state.you.z < zA0, 'لاعب صاحب الغرفة اتحرك في اتجاه العصا');
ok(room.state.you2.z > zB0, 'لاعب الخصم اتحرك في اتجاه عصاه');
rooms.setInput(code, A.userId, {});
rooms.setInput(code, B.userId, {});

// 5) الشوت بيتنفّذ مرة واحدة بس من غير ما يتكرر
const shotsBefore = room.state.stats.shots;
rooms.setInput(code, A.userId, { shoot: 1 });
for (let i = 0; i < 6; i++) { now += 50; rooms.tick(now); }
ok(room.inputs[0].shoot === 0, 'الشوت اتنفّذ واتصفّر من المدخلات');

// 6) النتيجة ملك السيرفر: جول بيتحسب على السيرفر وبعدها الماتش بيخلص
const before = room.state.score.you;
room.state.ball.x = 0; room.state.ball.y = 0.42; room.state.ball.z = -19.9;
room.state.ball.vx = 0; room.state.ball.vy = 0; room.state.ball.vz = -16;
room.state.owner = null; room.state.noc = 1;
let sawGoal = false;
for (let i = 0; i < 10; i++) { now += 50; const out = rooms.tick(now); if (room.state.score.you > before) sawGoal = true; }
ok(sawGoal, 'الجول بيتحسب على السيرفر');
ok(room.state.score.you > before, 'نتيجة صاحب الغرفة زادت على السيرفر');
// خلّي الساعة تخلص بسرعة واتأكد إن النتيجة النهائية بتيجي من السيرفر
room.state.time = 0.05;
let endMsg = null;
for (let i = 0; i < 20 && !endMsg; i++) { now += 50; for (const e of rooms.tick(now)) if (e.data && e.data.t === 'fc12:end') endMsg = e.data; }
ok(!!endMsg, 'السيرفر بيبعت رسالة نهاية الماتش');
ok(!!room.result && room.result.s0 === room.state.score.you && room.result.s1 === room.state.score.ai, 'النتيجة المحفوظة هي نفس نتيجة السيرفر');
ok(endMsg && endMsg.c === code && Array.isArray(endMsg.sc), 'رسالة النهاية فيها الكود والنتيجة');

// 7) مفيش طريقة من المدخلات تغيّر النتيجة
rooms.setInput(code, B.userId, { jz: 0, score: 99, you: 5 });
ok(room.state.score.ai === room.result.s1, 'المدخلات مابتغيّرش نتيجة الخصم');

// 8) الخروج
const left = rooms.leave(code, B.userId);
ok(left && left.sides[1] === null, 'الخروج بيفضّي مكان اللاعب');
ok(rooms.sideOf(left, B.userId) === -1, 'اللاعب اللي خرج مش في الغرفة');
rooms.leave(code, A.userId);
rooms.tick(Date.now() + 60000);
ok(!rooms._rooms.has(code), 'الغرفة الفاضية بتتشال');

// ٩) مفيش مقاعد يتيمة: نفس اللاعب مبيحجزش أكتر من مكان (إنشاء أو دخول بيسيب الغرف القديمة)
const E = { userId: 55, username: 'eman' };
const F = { userId: 66, username: 'farida' };
const G = { userId: 77, username: 'gamal' };
const roomE1 = rooms.create(E, 30000).room;
const roomE2 = rooms.create(E, 30001);
ok(Array.isArray(roomE2.left) && roomE2.left.some(l => l.code === roomE1.code), 'فتح غرفة جديدة بيسيب الغرفة القديمة لنفس اللاعب');
ok(roomE1.sides[0] === null, 'المكان القديم اتحرر');
const roomF = rooms.create(F, 30002).room;
rooms.join(roomE2.room.code, F, 30003);
ok(rooms.sideOf(roomE2.room, F.userId) === 1, 'الجايست دخل غرفة صاحب الغرفة');
const roomF2 = rooms.create(F, 30004);
ok(Array.isArray(roomF2.left) && roomF2.left.some(l => l.code === roomE2.room.code), 'الجايست اللي فتح غرفة ساب الغرفة اللي كان فيها');
ok(roomE2.room.sides[1] === null, 'مكان الجايست القديم اتحرر');
const roomG = rooms.create(G, 30005).room;
const moved = rooms.join(roomG.code, F, 30006);
ok(moved.side === 1 && Array.isArray(moved.left) && moved.left.some(l => l.code === roomF2.room.code), 'اللي كان واقف في غرفة وسابها لما دخل غيرها');
ok(roomF2.room.sides[0] === null, 'الغرفة اللي سابها اتحررت');
const re = rooms.join(roomG.code, F, 30007);
ok(re.side === 1, 'الرجوع لنفس الغرفة بيرجع لنفس المكان');

console.log(failures ? `FAILURES: ${failures}` : 'fc12-rooms: ok');
process.exit(failures ? 1 : 0);
