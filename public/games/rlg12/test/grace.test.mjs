// قياس «السماحية» (grace) تحت تأخير الشبكة وفقدان الحزم — على استراتيجيتين:
//   • حريص: بيسيب أول ما ييجي الإنذار (الحَكَم بيقول «واحد، اتنين، تلاتة» قبل ما يلف).
//   • مغامر: بيكمّل لحد ما النور يبقى أحمر وبعدين بيسيب.
// الحكم في الاتنين على وقت وصول الرسالة للسيرفر، ومفيش أي وقت بتيجي من المتصفح.
// Grace measurement under latency and loss for two strategies: stop at the caller's warning (safe), or
// keep running until the light turns red (gamble). Judgement is on the server's receive time only.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const rules = require(join(HERE, '..', 'rules.js'));

const HEARTBEAT_MS = 250;   // نبضة المدخلات
const LEAD_MS = rules.WARN_MS;  // قد الإنذار في أول الماتش (أطول حالة)
const DELAYS = [0, 80, 150, 250];
const LOSSES = [0, 1, 3, 5];
const TRIALS = 4000;

const rnd = () => Math.random();

// زمن رد الفعل: أغلب الناس ١٧٠–٢٦٠ مللي على «سيب صباعك»، وفيه ٥٪ غفلة
function reactionMs() {
  if (rnd() < 0.05) return 400 + rnd() * 400;
  return 170 + rnd() * 90;
}

// الحزمة بتوصل بعد delay نازل + رد الفعل + delay طالع، وكل حزمة ضايعة بتأخّرها نبضة
function receiptFor(delay, lossPct, cueAtMs, reaction) {
  let receipt = delay + reaction + delay;
  let p = lossPct / 100;
  while (rnd() < p) { receipt += HEARTBEAT_MS; p *= 0.5; }
  return cueAtMs + receipt;
}

function runCombo(delay, lossPct, graceMs) {
  let safeOk = 0, safeUnfair = 0, safeNormal = 0;
  let gamOk = 0, gamUnfair = 0, gamNormal = 0;
  for (let i = 0; i < TRIALS; i++) {
    const R = reactionMs();
    const safe = receiptFor(delay, lossPct, -LEAD_MS, R) <= graceMs;
    const gam = receiptFor(delay, lossPct, 0, R) <= graceMs;
    if (safe) safeOk++;
    if (gam) gamOk++;
    if (R <= 260) {
      safeNormal++; if (!safe) safeUnfair++;
      gamNormal++; if (!gam) gamUnfair++;
    }
  }
  return {
    safe: (safeOk / TRIALS) * 100, safeUnfair: (safeUnfair / safeNormal) * 100,
    gam: (gamOk / TRIALS) * 100, gamUnfair: (gamUnfair / gamNormal) * 100,
  };
}

const grace = Number(process.env.RLG_GRACE || rules.GRACE_MS);
console.log('grace = ' + grace + 'ms   إنذار = ' + LEAD_MS + 'ms   نبضة = ' + HEARTBEAT_MS + 'ms   تجارب/خلية = ' + TRIALS + '\n');
console.log('تأخير\tفقدان\tحريص نجا%\tحريص ظلم%\tمغامر نجا%\tمغامر ظلم%');
const rows = [];
for (const d of DELAYS) {
  for (const l of LOSSES) {
    const r = runCombo(d, l, grace);
    rows.push({ d, l, ...r });
    console.log(d + '\t' + l + '%\t' + r.safe.toFixed(1) + '\t\t' + r.safeUnfair.toFixed(1) + '\t\t' + r.gam.toFixed(1) + '\t\t' + r.gamUnfair.toFixed(1));
  }
}
console.log('\nتكلفة الحرص: ' + LEAD_MS + ' مللي من الجري في كل أحمر = ' +
  ((rules.SPEED * LEAD_MS / 1000) * 100).toFixed(1) + '% من الخط تقريبًا');

const worst = rows.reduce((a, b) => (b.safeUnfair > a.safeUnfair ? b : a), rows[0]);
console.log('أسوأ خسارة ظلم للحرص في الجدول: ' + worst.safeUnfair.toFixed(1) + '% عند ' + worst.d + 'ms/' + worst.l + '%');

const normal = rows.find(r => r.d === 80 && r.l === 1);
const worstNet = rows.find(r => r.d === 250 && r.l === 5);
const badNet = rows.find(r => r.d === 0 && r.l === 0);

const a1 = normal && normal.safeUnfair <= 2;
const a2 = worstNet && worstNet.safeUnfair <= 8;
const a3 = badNet && badNet.gam >= 95;
const a4 = worstNet && worstNet.gam < worstNet.safe;

console.log('\n' + (a1 ? 'PASS' : 'FAIL') + ' شبكة عادية (٨٠ مللي، ١٪): خسارة ظلم للحرص ' + (normal ? normal.safeUnfair.toFixed(1) : '?') + '% (الحد ٢٪)');
console.log((a2 ? 'PASS' : 'FAIL') + ' شبكة سيئة (٢٥٠ مللي، ٥٪): خسارة ظلم للحرص ' + (worstNet ? worstNet.safeUnfair.toFixed(1) : '?') + '% (الحد ٨٪)');
console.log((a3 ? 'PASS' : 'FAIL') + ' من غير تأخير: المغامرة بتنجح ' + (badNet ? badNet.gam.toFixed(1) : '?') + '% (الحد ٩٥٪)');
console.log((a4 ? 'PASS' : 'FAIL') + ' على شبكة سيئة: الحرص أأمن من المغامرة (' +
  (worstNet ? worstNet.safe.toFixed(1) + '% مقابل ' + worstNet.gam.toFixed(1) + '%' : '?') + ')');
process.exit(a1 && a2 && a3 && a4 ? 0 : 1);
