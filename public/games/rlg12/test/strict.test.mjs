// اختبارات صارمة على مسار الأونلاين الحقيقي: rooms.handle + rooms.tick (مش rules لوحده).
// اللي بيتأكد: إطار ناقص البيانات بيترفض، توكن مش رقم بيترفض، إدخال قديم بره نافذة الصلاحية مابيمشيش اللاعب،
// عميل ساكت مابيتقدمش ومابيتشالش، واللي يقف ثم يجري في نفس الأحمر بيتشال على الدليل الجديد.
// Strict online-path tests driven through the real room handler, not the rules module alone.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const rooms = require(join(HERE, '..', 'rooms.js'));
const rules = require(join(HERE, '..', 'rules.js'));

let fails = 0;
function ok(cond, label, extra) {
  if (cond) console.log('PASS ' + label);
  else { fails++; console.log('FAIL ' + label + (extra !== undefined ? '  ' + JSON.stringify(extra) : '')); }
}

function fakeWs() {
  return { readyState: 1, sent: [], send(raw) { try { this.sent.push(JSON.parse(String(raw))); } catch (e) { /* ignore */ } } };
}

let clock = 1_000_000;
function step(ms) {
  const n = Math.max(1, Math.round(ms / 50));
  for (let i = 0; i < n; i++) { clock += 50; rooms.tick(clock); }
}

let seqBase = 100;
// غرفة جديدة بلاعبين جاهزين وجولة شغالة
function freshRoom(tag) {
  const wsA = fakeWs(), wsB = fakeWs();
  const uA = { id: 900 + seqBase, username: 'a' + tag, name: 'A' + tag };
  const uB = { id: 950 + seqBase, username: 'b' + tag, name: 'B' + tag };
  seqBase += 1;
  rooms.handle(wsA, uA, { type: 'rlg:create' });
  const code = wsA.rlg;
  assert.ok(code, 'room created');
  rooms.handle(wsB, uB, { type: 'rlg:join', code: code });
  rooms.handle(wsA, uA, { type: 'rlg:ready', ready: true });
  rooms.handle(wsB, uB, { type: 'rlg:ready', ready: true });
  rooms.handle(wsA, uA, { type: 'rlg:start' });
  const room = rooms._reg.byCode(code);
  assert.ok(room && room.match, 'match started');
  // الساعة في الاختبار مزيفة، فبنخلي العدّ التنازلي يخلص على ساعة الاختبار
  room.startAt = clock;
  step(200);                                   // العدّ التنازلي خلص → play
  return { room, m: room.match, wsA, wsB, uA, uB, code, slotA: room.input[0] };
}

// نور أحمر ثابت من غير ما الجدول يقلب
function forceRed(r) {
  const m = r.m;
  m.light = 'red';
  m.redAt = m.t;
  m.redToken = (m.redToken || 0) + 1;
  m.phaseLeft = 1e9;
  for (const p of m.players) { p.stopCreditedThisRed = false; p.stopCreditedSeq = 0; p.runEvidenceSeq = 0; p.runEvidence = null; p.movedDuringRed = false; p.evidence = null; }
  return m.redToken;
}
function forceGreen(r) {
  const m = r.m;
  m.light = 'green';
  m.redAt = -1;
  m.phaseLeft = 1e9;
}

// ---------- ١) إطار من غير بيانات ----------
{
  const r = freshRoom('m1');
  forceGreen(r);
  const before = r.m.players[0].progress;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1 });
  ok(r.slotA.seq === 0 && r.slotA.run === 0, 'إطار من غير id/seq/tok بيترفض ومابيغيّرش الحالة', { seq: r.slotA.seq, run: r.slotA.run });
  step(1000);
  ok(r.m.players[0].progress === before, 'واللاعب مابيتقدّمش بسببه', { before, after: r.m.players[0].progress });
}

// ---------- ٢) توكن مش رقم ----------
{
  const r = freshRoom('m2');
  forceGreen(r);
  const before = r.m.players[0].progress;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 5, seq: 5, tok: 'abc', ts: Date.now() });
  ok(r.slotA.seq === 0, 'توكن مش رقم بيترفض', { seq: r.slotA.seq });
  step(1000);
  ok(r.m.players[0].progress === before, 'ومابيمشيش اللاعب', { before, after: r.m.players[0].progress });
  // وتوكن رقم قديم برضه بيترفض
  const tokNow = r.m.redToken;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 6, seq: 6, tok: tokNow - 1, ts: Date.now() });
  ok(r.slotA.seq === 0, 'توكن رقم بس قديم بيترفض كمان', { seq: r.slotA.seq });
}

// ---------- ٣) إطار مقبول ثم سكوت: الإدخال بيفقد صلاحيته ----------
{
  const r = freshRoom('m3');
  forceGreen(r);
  const p = r.m.players[0];
  const tok = r.m.redToken;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 10, seq: 10, tok: tok, ts: Date.now() });
  ok(r.slotA.seq === 10, 'إطار كامل مقبول', { seq: r.slotA.seq });
  const p0 = p.progress;
  step(300);
  const p1 = p.progress;
  ok(p1 > p0, 'وهو طازة اللاعب بيتقدّم', { p0, p1 });
  step(1200);                                  // سكوت أطول من النافذة (٦٠٠ مللي)
  const p2 = p.progress;
  step(1000);
  const p3 = p.progress;
  ok(p3 === p2, 'بعد نافذة الصلاحية الإدخال القديم مابيمشيش اللاعب', { p2, p3 });
  // لو كان كمّل جري لحد آخر الاختبار كان هيبقى ~٠.١؛ الفرق هنا أقل من ٠.٠٤٥ (٠.٣ ثانية طازة + النافذة)
  ok(p3 - p0 < 0.045, 'والتقدّم وقف عند حدود النافذة مش كمل', { p0, p3, staleMs: rules.STALE_MS });
}

// ---------- ٤) عميل ساكت خالص: مابيتقدمش ومابيتشالش ----------
{
  const r = freshRoom('m4');
  forceRed(r);
  const p = r.m.players[0];
  step(2500);
  ok(p.progress === 0, 'الساكت مابيتقدّمش', { progress: p.progress });
  ok(p.out === false, 'والسكوت مش دليل فمابيتشالش', { out: p.out, why: p.why });
  const outs = r.wsA.sent.filter(x => x.type === 'rlg:out');
  ok(outs.length === 0, 'ومفيش رسالة خروج اتبعتت', outs);
}

// ---------- ٥) وقف ثم جري في نفس الأحمر ----------
{
  const r = freshRoom('m5');
  const tok = forceRed(r);
  const p = r.m.players[0];
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 0, lane: 1, id: 20, seq: 20, tok: tok, ts: Date.now() });
  step(100);
  ok(p.stopCreditedThisRed === true, 'الوقفة اتعمدت جوه السماحية', { creditedSeq: p.stopCreditedSeq });
  const safe = r.wsA.sent.filter(x => x.type === 'rlg:safe');
  ok(safe.length === 1 && safe[0].tok === tok, 'وrlg:safe اتبعتت بالتوكن الصح', safe[0]);
  step(800);
  ok(p.out === false, 'اللي وقف مابيتشالش وهو واقف', { out: p.out, why: p.why });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 21, seq: 21, tok: tok, ts: Date.now() });
  step(100);
  ok(p.out === true && p.why === 'moved', 'بعدين جري تاني في نفس الأحمر → بيخرج', { out: p.out, why: p.why });
  const out = r.wsA.sent.filter(x => x.type === 'rlg:out').pop();
  ok(!!out && out.ev && out.ev.kind === 'run' && out.ev.seq === 21 && out.ev.tok === tok, 'والدليل هو إطار الجري الجديد', out && out.ev);
}

// ---------- ٦) العكس: جري ثم وقف في نفس الأحمر مابيخرجش ----------
{
  const r = freshRoom('m6');
  const tok = forceRed(r);
  const p = r.m.players[0];
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 30, seq: 30, tok: tok, ts: Date.now() });
  step(100);
  ok(p.movedDuringRed === true, 'إطار جري في الأحمر اتسجل دليل', { seq: p.runEvidenceSeq });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 0, lane: 1, id: 31, seq: 31, tok: tok, ts: Date.now() });
  step(900);
  ok(p.out === false, 'اللي جري ثم وقف جوه السماحية مابيخرجش', { out: p.out, why: p.why, creditedSeq: p.stopCreditedSeq, runSeq: p.runEvidenceSeq });
}

// ---------- ٧) ترتيب أقدم من اللي اتقبل بيترفض ----------
{
  const r = freshRoom('m7');
  forceGreen(r);
  const tok = r.m.redToken;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 40, seq: 40, tok: tok, ts: Date.now() });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 0, lane: 1, id: 41, seq: 41, tok: tok, ts: Date.now() });
  ok(r.slotA.seq === 41 && r.slotA.run === 0, 'الترتيب الأحدث اتعلم', { seq: r.slotA.seq, run: r.slotA.run });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 39, seq: 39, tok: tok, ts: Date.now() });
  ok(r.slotA.seq === 41 && r.slotA.run === 0, 'إطار بترتيب أقدم اترفض', { seq: r.slotA.seq, run: r.slotA.run });
}


// ---------- ٨) اتهام على إطار أخضر متأخر (توكن قديم): مفيش خروج، واللي اتهم بيتحاسب ----------
{
  const r = freshRoom('m8');
  const tok = forceRed(r);
  const target = r.m.players[0];
  const accuser = r.m.players[1];
  // إطار جري بتوكن الأخضر اللي قبله = إطار متأخر، بيترفض أصلاً
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 50, seq: 50, tok: tok - 1, ts: Date.now() });
  ok(r.slotA.seq === 0, 'إطار بتوكن قديم اترفض', { seq: r.slotA.seq });
  r.wsB.sent.length = 0;
  rooms.handle(r.wsB, r.uB, { type: 'rlg:accuse', to: 0 });
  ok(r.wsB.sent.some(m => m.type === 'rlg:judge' && m.pending === true), 'الاتهام رجع معلّق', r.wsB.sent.filter(m => m.type === 'rlg:judge'));
  step(900);
  ok(target.out === false, 'هدف إطاره الأخضر المتأخر مابيخرجش بالاتهام', { out: target.out, why: target.why });
  ok(accuser.frozenUntil > r.m.t && accuser.run === 0, 'واللي اتهم اتحاسب بنفس عقوبة الاتهام الغلط', { frozenUntil: accuser.frozenUntil, t: r.m.t });
  ok(r.wsB.sent.some(m => m.type === 'rlg:judge' && m.ok === false && m.reason === 'wrong'), 'ووصله حكم اتهام غلط', r.wsB.sent.filter(m => m.type === 'rlg:judge'));
}

// ---------- ٩) اتهام على لاعب وقفته جوه السماحية ولسه الحكم ما بانش ----------
{
  const r = freshRoom('m9');
  const tok = forceRed(r);
  const target = r.m.players[0];
  const accuser = r.m.players[1];
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 0, lane: 1, id: 60, seq: 60, tok: tok, ts: Date.now() });
  step(50);
  ok(target.stopCreditedThisRed === true, 'الوقفة اتعمدت', { seq: target.stopCreditedSeq });
  rooms.handle(r.wsB, r.uB, { type: 'rlg:accuse', to: 0 });
  step(50);                                    // لسه قبل انتهاء السماحية
  ok(target.out === false, 'الاتهام مابيخرجش قبل الحكم', { out: target.out });
  step(900);
  ok(target.out === false, 'وبعد السماحية الحكم لقي وقفة معتمدة فمخرجوش', { out: target.out, why: target.why });
  ok(accuser.frozenUntil > r.m.t, 'واللي اتهم اتحاسب', { frozenUntil: accuser.frozenUntil, t: r.m.t });
}

// ---------- ١٠) اتهام على دليل أحمر حقيقي: الحكم بيخرّجه واللي اتهم بياخد الهدية ----------
{
  const r = freshRoom('m10');
  const tok = forceRed(r);
  const target = r.m.players[0];
  const accuser = r.m.players[1];
  const before = accuser.progress;
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 70, seq: 70, tok: tok, ts: Date.now() });
  ok(target.runEvidenceSeq === 0, 'الدليل مابيتسجلش غير بعد الخطوة', { seq: target.runEvidenceSeq });
  rooms.handle(r.wsB, r.uB, { type: 'rlg:accuse', to: 0 });
  step(50);
  ok(target.out === false, 'الاتهام لوحده مابيخرجش', { out: target.out });
  step(800);
  ok(target.out === true && target.why === 'moved', 'الحكم خرّجه على دليل جري', { out: target.out, why: target.why });
  const out = r.wsA.sent.filter(m => m.type === 'rlg:out').pop();
  ok(!!out && out.ev && out.ev.kind === 'run' && out.ev.seq === 70 && out.ev.tok === tok, 'والدليل متسجل بالإطار الصح', out && out.ev);
  ok(accuser.progress - before > 0.01 && accuser.progress - before < 0.02, 'واللي اتهم خد التقدّم الهدية', { before, after: accuser.progress });
  ok(r.wsB.sent.some(m => m.type === 'rlg:judge' && m.ok === true && m.reason === 'confirmed'), 'ووصله تأكيد الاتهام', r.wsB.sent.filter(m => m.type === 'rlg:judge'));
}

// ---------- ١١) توكن null / سلسلة فاضية / سلسلة رقم: كلهم بيترفضوا من غير تحويل ----------
{
  const r = freshRoom('m11');
  const tok = forceRed(r);
  const before = r.m.players[0].progress;
  const cases = [null, '', String(tok), true, undefined];
  let seq = 80;
  for (const bad of cases) {
    rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: seq, seq: seq, tok: bad, ts: Date.now() });
    seq += 1;
  }
  ok(r.slotA.seq === 0, 'مفيش إطار بتوكن مش رقم اتقبل (null / فاضي / نص / منطقي / ناقص)', { seq: r.slotA.seq, tok: r.slotA.tok });
  step(900);
  ok(r.m.players[0].progress === before, 'ومحدش منهم مشّى اللاعب', { before, after: r.m.players[0].progress });
  // نفس الشيء على الترتيب ورقم الإطار
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: '91', seq: 91, tok: tok, ts: Date.now() });
  ok(r.slotA.seq === 0, 'رقم إطار نص بيترفض', { seq: r.slotA.seq });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 92, seq: '92', tok: tok, ts: Date.now() });
  ok(r.slotA.seq === 0, 'ترتيب نص بيترفض', { seq: r.slotA.seq });
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 93, seq: 93, tok: tok, ts: '123' });
  ok(r.slotA.seq === 93, 'ts نص بيتجاهل والوقفة بتتحسب على الاستلام', { seq: r.slotA.seq, stopClaimM: r.slotA.stopClaimM });
}

// ---------- ١٢) التقدّم أونلاين مابيتوهبش والنور أحمر ----------
{
  const r = freshRoom('m12');
  const tok = forceRed(r);
  const p = r.m.players[0];
  rooms.handle(r.wsA, r.uA, { type: 'rlg:in', run: 1, lane: 1, id: 95, seq: 95, tok: tok, ts: Date.now() });
  step(200);
  ok(p.progress === 0, 'جري في الأحمر مابيديش أرض', { progress: p.progress });
  ok(p.runEvidenceSeq === 95, 'بس الإطار نفسه اتسجل دليل', { seq: p.runEvidenceSeq });
}

console.log(fails ? ('\n' + fails + ' FAILED') : '\nALL STRICT TESTS PASSED');
process.exit(fails ? 1 : 0);
