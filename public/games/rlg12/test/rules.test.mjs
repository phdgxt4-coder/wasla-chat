// اختبارات قواعد «الضوء الأحمر»: ثبات الجدول من البذرة، الحكم على التأخير، صحة الاتهام، ترتيب النهاية،
// وإن البوت مابيشوفش الجدول. مفيش متصفح ولا سيرفر هنا — القواعد لوحدها.
// Rules tests: schedule determinism from a seed, late-stop judgement, accusation correctness, finish
// order, and that a bot never sees the schedule. No browser, no server.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const rules = require(join(HERE, '..', 'rules.js'));

let fails = 0;
function ok(cond, label, extra) {
  if (cond) { console.log('PASS ' + label); }
  else { fails++; console.log('FAIL ' + label + (extra ? '  ' + extra : '')); }
}
function eq(a, b, label) { ok(JSON.stringify(a) === JSON.stringify(b), label, 'got ' + JSON.stringify(a)); }

// ---------- ١) جدول النور ثابت من البذرة ----------
{
  const a = rules.makeLight(12345), b = rules.makeLight(12345), c = rules.makeLight(999);
  eq(a, b, 'نفس البذرة بتطلع نفس جدول النور');
  ok(JSON.stringify(a) !== JSON.stringify(c), 'بذرة مختلفة بتطلع جدول مختلف');
  ok(a.length >= 60, 'الجدول طويل كفاية لماتش كامل');
  ok(a[0].state === 'green' && a[1].state === 'red', 'الجدول بيبدأ أخضر وبعده أحمر');
  const greens0 = a.filter(p => p.state === 'green');
  ok(greens0.every(p => p.warnMs > 0), 'كل أخضر قبله إنذار (مفيش أحمر بييجي من غير إشارة)');
  ok(greens0[0].warnMs === 400 && greens0[5].warnMs === 320 && greens0[10].warnMs === 250,
    'الإنذار بيقصر مع الوقت: ٤٠٠ ← ٣٢٠ ← ٢٥٠',
    JSON.stringify(greens0.slice(0, 12).map(p => p.warnMs)));
  const reds = a.filter(p => p.state === 'red').map(p => p.ms);
  ok(reds.every(ms => ms >= 1100 && ms <= 2200), 'كل الأحمر بين ١.١ و٢.٢ ثانية');
  const greens = a.filter(p => p.state === 'green').map(p => p.ms);
  ok(greens.every(ms => ms >= 3000 && ms <= 5500), 'كل الأخضر بين ٣ و٥.٥ ثانية');
  const p1 = rules.makePuddles(777), p2 = rules.makePuddles(777);
  eq(p1, p2, 'البِرَك ثابتة من بذرتها');
  ok(p1.length >= 5 && p1.length <= 8, 'عدد البِرَك بين ٥ و٨');
  ok(rules.makePuddles(1) !== null && JSON.stringify(rules.makePuddles(1)) !== JSON.stringify(rules.makePuddles(2)), 'بذرة البِرَك مختلفة عن بذرة النور');
}

// ---------- ٢) الحكم على التأخير ----------
// بنمشي الماتش خطوة ٥٠ مللي، واللاعب بيسيب بعد «رد» مللي من بداية الأحمر.
function lateStopRun(releaseAfterMs, graceMs) {
  const m = rules.newMatch({ seed: 4242, graceMs: graceMs, players: [{ name: 'p' }, { name: 'q' }] });
  let redAt = -1;
  let releaseAt = Infinity;
  for (let i = 0; i < 2000 && !m.over; i++) {
    if (m.light === 'red' && redAt < 0) { redAt = m.t; releaseAt = redAt + releaseAfterMs; }
    if (m.light === 'green') redAt = -1;
    const run = m.t < releaseAt ? 1 : 0;
    rules.step(m, 50, { 0: { run: run, lane: 1 }, 1: { run: 0, lane: 1 } });
    if (m.light === 'green' && redAt >= 0) break;
  }
  return m.players[0];
}
{
  const g = rules.GRACE_MS;
  const safe = lateStopRun(g - 200, g);
  ok(!safe.out, 'اللي بيسيب قبل نهاية السماحية بـ٢٠٠ مللي بيفضل', safe.why);
  const late = lateStopRun(g + 200, g);
  ok(late.out && late.why === 'moved', 'اللي بيسيب بعد السماحية بـ٢٠٠ مللي بيخرج', late.why);
  const edgeIn = lateStopRun(g - 60, g);
  ok(!edgeIn.out, 'جوّه السماحية بـ٦٠ مللي بيفضل');
  const edgeOut = lateStopRun(g + 60, g);
  ok(edgeOut.out, 'برّه السماحية بـ٦٠ مللي بيخرج');
}

// ---------- ٣) الاتهام ----------
{
  // اتهام صح: واحد بيتحرك والنور أحمر
  const m = rules.newMatch({ seed: 9, players: [{ name: 'a' }, { name: 'b' }] });
  while (m.light !== 'red') rules.step(m, 50, { 0: { run: 0, lane: 1 }, 1: { run: 0, lane: 1 } });
  const before = m.players[0].progress;
  const res = rules.accuse(m, 0, 1);
  ok(!res.ok && res.reason === 'wrong', 'اتهام واحد واقف = اتهام غلط');
  ok(m.players[0].frozenUntil > m.t, 'الاتهام الغلط بيجمّد اللي اتهم');
  ok(m.players[1].out === false, 'المتهم البريء مابيخرجش');

  const m2 = rules.newMatch({ seed: 9, players: [{ name: 'a' }, { name: 'b' }] });
  while (m2.light !== 'red') rules.step(m2, 50, { 0: { run: 0, lane: 1 }, 1: { run: 1, lane: 1 } });
  const p0 = m2.players[0].progress;
  const r2 = rules.accuse(m2, 0, 1);
  ok(r2.ok === true, 'اتهام واحد بيتحرك = صح');
  ok(m2.players[1].out && m2.players[1].why === 'accused', 'المتهم اللي بيتحرك بيخرج');
  ok(m2.players[0].progress > p0, 'الاتهام الصح بيدّي تقدّم هدية');
  const again = rules.accuse(m2, 0, 1);
  ok(!again.ok, 'مش مسموح باتنين اتهام في نفس الأحمر');

  const m3 = rules.newMatch({ seed: 9, players: [{ name: 'a' }, { name: 'b' }] });
  const green = rules.accuse(m3, 0, 1);
  ok(!green.ok && green.reason === 'not_red', 'مفيش اتهام والنور أخضر');
}

// ---------- ٤) ترتيب النهاية ----------
{
  const m = rules.newMatch({ seed: 31, players: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] });
  // لاعب كويس: بيجري والنور أخضر، وبيسيب بعد ١٠٠ مللي من الأحمر
  let redAt = -1;
  let guard = 0;
  while (!m.over && guard++ < 6000) {
    if (m.light === 'red' && redAt < 0) redAt = m.t;
    if (m.light === 'green') redAt = -1;
    const running = m.light === 'green' || (redAt >= 0 && m.t < redAt + 100);
    rules.step(m, 50, {
      0: { run: running ? 1 : 0, lane: 1 },
      1: { run: running ? 1 : 0, lane: 1 },
      2: { run: 0, lane: 1 },
    });
  }
  ok(m.over, 'الماتش بيخلص');
  const res = rules.results(m);
  eq(res.map(r => r.seat), [0, 1, 2], 'الترتيب: اللي جري بسرعة الأول، واللي وقف الأخير');
  ok(res[0].timeMs > 0 && res[0].place === 1, 'الأول له وقت ومركز أول');
  ok(res[2].out === false && res[2].timeMs === -1, 'اللي ماخلصش لسه مركزه آخر');
}

// ---------- ٥) البوت مابيشوفش الجدول ----------
{
  // بنلف على الماتش ونراقب: البوت بيسيب الأحمر بعد رد فعله هو، مش قبل بداية الأحمر أبدًا
  const m = rules.newMatch({ seed: 55, players: [{ name: 'me' }, { name: 'bot', bot: true, level: 'hard' }] });
  let lastLight = m.light, reds = 0, lateRuns = 0, preStopped = 0;
  for (let i = 0; i < 3000 && !m.over; i++) {
    const inp = { 0: { run: 0, lane: 1 } };
    inp[1] = rules.botInput(m.players[1], m);
    if (m.light !== lastLight) {
      if (m.light === 'red') {
        reds++;
        // لحظة ما النور بيبقى أحمر: البوت لازم يكون لسه بيجري (مش وقف قبلها لأنه شاف الجدول)
        if (inp[1].run === 0 && m.players[1].stamina > 35) preStopped++;
      }
      lastLight = m.light;
    }
    if (m.light === 'red' && inp[1].run === 1) lateRuns++;
    rules.step(m, 50, inp);
  }
  ok(reds >= 1, 'البوت عاش أحمر واحد على الأقل', 'reds ' + reds);
  ok(lateRuns > 0, 'البوت بيكمل شوية بعد الأحمر (رد فعل) — مش بيقف قبلها');
  ok(preStopped === 0, 'البوت مابيوقفش قبل الأحمر (مش شايف الجدول)', 'pre ' + preStopped);
  // ضمانة هيكلية: كود البوت مابيقراش الجدول ولا مواعيده
  const src = String(rules.botInput);
  ok(!/phases|phaseLeft|redAt|schedule|makeLight/i.test(src), 'كود البوت مابيلمسش جدول النور خالص');
  ok(!/rubber|catchUp|lack/i.test(src), 'كود البوت مفيهوش أي لحاق');
}

// ---------- ٦) الستامينا والبِرَك ----------
{
  const m = rules.newMatch({ seed: 77, players: [{ name: 'a' }] });
  for (let i = 0; i < 100; i++) rules.step(m, 50, { 0: { run: 1, lane: 1 } });
  ok(m.players[0].stamina < 100, 'الستامينا بتنقص وإنت بتجري');
  const low = m.players[0].stamina;
  for (let i = 0; i < 40; i++) rules.step(m, 50, { 0: { run: 0, lane: 1 } });
  ok(m.players[0].stamina > low, 'الستامينا بترجع وإنت واقف');
  ok(m.players[0].stamina <= rules.STAMINA_MAX, 'الستامينا مابتعديش الحد');
}


// ---------- الحكم بالإثبات: توكن الأحمر + ترتيب الإطار + تقييد طابع الوقت ----------
{
  // (أ) تقييد الطابع: وقفة بتقول إنها قديمة ٥ ثواني بتتحسب على الأرضية، مش على الوقت المدّعى
  ok(rules.STOP_CREDIT_MS === 400, 'رصيد طابع الوقت ٤٠٠ مللي');
  eq(rules.clampStopClaim(10000, 9500, 5000), 9600, 'ادعاء قديم ٥ ثواني بيتحسب على الأرضية (الاستلام - الرصيد)');
  eq(rules.clampStopClaim(10000, 9900, 9000), 9900, 'ادعاء قبل الأحمر بيتحسب عند لحظة الأحمر نفسها');
  eq(rules.clampStopClaim(10000, 9500, 9800), 9800, 'ادعاء جوه الرصيد بيتقبل زي ما هو');
  eq(rules.clampStopClaim(10000, 9500, 12000), 10000, 'ادعاء في المستقبل بيتقيد بلحظة الاستلام');

  // (ب) إطار أخضر وصل متأخر أثناء الأحمر: مالوش توكن الأحمر، فمش دليل خروج
  // online: true عشان الحكم الصارم المشترك (توكن + ترتيب) هو اللي بيتجرّب هنا
  const m = rules.newMatch({ seed: 4242, players: [{ name: 'a' }], online: true });
  let redTok = 0;
  for (let i = 0; i < 400 && !redTok; i++) {
    const evs = rules.step(m, 50, { 0: { run: 1, lane: 1, tok: 0, seq: i + 1, recvM: m.t } });
    const red = evs.find(e => e.kind === 'light' && e.state === 'red');
    if (red) redTok = red.tok;
  }
  ok(redTok > 0, 'الأحمر جاي بتوكن', String(redTok));
  // أول إطار بعد الأحمر: توكن قديم (أخضر) => مش دليل
  rules.step(m, 50, { 0: { run: 1, lane: 1, tok: redTok - 1, seq: 500, recvM: m.t } });
  ok(m.players[0].movedDuringRed === false, 'إطار أخضر وصل متأخر أثناء الأحمر مش دليل خروج');
  // نفس الإطار بالتوكن الحالي => دليل
  rules.step(m, 50, { 0: { run: 1, lane: 1, tok: redTok, seq: 501, recvM: m.t } });
  ok(m.players[0].movedDuringRed === true, 'إطار بتوكن الأحمر الحالي و run=1 هو دليل الخروج');
  const ev = m.players[0].evidence || {};
  ok(ev.tok === redTok && ev.seq === 501 && typeof ev.recvM === 'number' && typeof ev.redAt === 'number',
    'الدليل مسجّل بالتوكن والترتيب ووقت الاستلام نسبة للأحمر', JSON.stringify(ev));
  // إطار بترتيب أقدم مابيتقبلش
  rules.step(m, 50, { 0: { run: 0, lane: 1, tok: redTok, seq: 400, stopClaimM: m.t, recvM: m.t } });
  ok(m.players[0].stopCreditedThisRed === false, 'إطار بترتيب أقدم من اللي قبله مابيتقبلش كوقفة');

  // (ج) السكوت مش دليل: لاعب مابعتش ولا إطار مش بيخرج
  const m2 = rules.newMatch({ seed: 99, players: [{ name: 'a' }] });
  for (let i = 0; i < 200; i++) rules.step(m2, 50, {});
  ok(m2.players[0].out === false, 'لاعب مابعتش ولا إطار مابيخرجش بالسكوت');
}

console.log(fails ? '\nFAILURES: ' + fails : '\nALL RULES TESTS PASSED');
process.exit(fails ? 1 : 0);
