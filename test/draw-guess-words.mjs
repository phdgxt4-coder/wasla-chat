// بنك كلمات «ارسم وخمّن» والتلميحات وإشارة «قربت»: فحص على المحرّك نفسه اللي بيشتغل في السيرفر والمتصفح.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../public/games/dg/engine.js');
let failures = 0;
const ok = (c, l) => { console.log((c ? 'PASS ' : 'FAIL ') + l); if (!c) failures++; };

// ---------- البنك ----------
ok(E.WORDS.length >= 200, 'the bank is big enough that repeats are rare: ' + E.WORDS.length + ' words');
const cats = new Set(E.WORDS.map(w => w.cat));
ok(cats.size >= 8, 'the words span several categories: ' + cats.size + ' (' + Array.from(cats).join('، ') + ')');

const seen = new Map();
let dupes = 0, badChars = 0, badLen = 0;
for (const { w } of E.WORDS) {
  const k = E.norm(w);
  if (seen.has(k)) dupes++;
  seen.set(k, w);
  if (!/^[\u0621-\u064A ]+$/.test(w)) { badChars++; console.log('  odd word: ' + w); }
  const bare = w.replace(/ /g, '');
  if (bare.length < 2 || bare.length > 12) { badLen++; console.log('  length: ' + w); }
}
ok(dupes === 0, 'no word repeats across categories (after normalising)');
ok(badChars === 0, 'every word is Arabic letters only, no digits or punctuation');
ok(badLen === 0, 'every word is drawable length: 2 to 12 letters');
const shortOnes = E.WORDS.filter(x => x.w.replace(/ /g, '').length < 3).map(x => x.w);
ok(shortOnes.length <= 3, 'only a couple of two letter words, the rest are longer: ' + (shortOnes.join('، ') || 'none'));

// كلمات بالعامية المصرية اللي الناس بتقولها فعلًا
for (const w of ['كشري', 'توك توك', 'كوبايه', 'طعميه', 'عيش', 'ميكروباص', 'استغمايه']) {
  ok(E.inBank(w), 'the bank speaks Egyptian: «' + w + '»');
}
ok(!E.inBank('ثلاجة فريزر'), 'a made up phrase is not in the bank');

// كل كلمة لازم تبقى قابلة للتخمين: تطبيع متساوي مع نفسها ومع «ال» في الأول
let normBad = 0;
for (const { w } of E.WORDS) {
  if (!E.isCorrect(w, w)) normBad++;
  if (!E.isCorrect('ال' + w, w)) normBad++;
}
ok(normBad === 0, 'every word accepts itself and its «ال» form as a correct guess');

// ---------- التلميحات ----------
let hintBad = 0;
for (const { w } of E.WORDS) {
  const max = E.maxHints(w);
  if (max < 1 || max > 4) hintBad++;
  let revealed = [];
  const total = w.split('').filter(c => c !== ' ').length;
  for (let i = 0; i < max; i++) {
    const r = E.revealNext(w, revealed);
    revealed = r.revealed;
    const mask = E.maskWord(w, revealed);
    const shown = mask.split('').filter(c => c !== ' ' && c !== '_').length;
    if (shown !== revealed.length) hintBad++;
    if (mask.replace(/ /g, '').length !== total) hintBad++;
  }
  if (E.maskWord(w, []) !== w.split('').map(c => (c === ' ' ? ' ' : '_')).join('')) hintBad++;
}
ok(hintBad === 0, 'hints open one real letter at a time and never change the length of the word');

// التلميح الأول بيبدأ من نص الكلمة، مش من أول حرف
const firstHint = E.revealNext('كشري', []);
ok(firstHint.revealedNow > 0 && firstHint.revealedNow < 3, 'the first hint opens a middle letter, not the first: index ' + firstHint.revealedNow);

// ---------- «قربت» ----------
ok(E.closeness('كشري', 'كشري') === 0, 'the right answer is not "close", it is correct');
ok(E.closeness('كشرى', 'كشري') === 0, 'the same word with an alef maqsura is still correct, not close');
ok(E.closeness('كتشي', 'كشري') >= 2, 'one letter off counts as "قربت": ' + E.closeness('كتشي', 'كشري'));
ok(E.closeness('كشريا', 'كشري') >= 2, 'one extra letter counts as "قربت"');
ok(E.closeness('فول', 'كشري') === 0, 'a different word is not "قربت"');
ok(E.closeness('عربيه', 'عربيات') >= 2, 'the same word with a different ending counts as "قربت"');
ok(E.isClose('كوبايه', 'كوبايات') === true, 'close words are flagged as close');
ok(E.isClose('مكرونه', 'ملوخيه') === false, 'unrelated words are not flagged');

// ---------- الخصم بيلعب من البنك الجديد ----------
let planBad = 0, emptyPlans = 0;
for (const { w } of E.WORDS.slice(0, 60)) {
  const plan = E.aiGuessPlan(w, 'normal', { duration: 60000, revealed: [], rng: () => 0.5 });
  if (!plan.length) emptyPlans++;
  for (const step of plan) {
    if (step.at < 0 || step.at > 60000) planBad++;
    if (!E.inBank(step.text)) planBad++;
  }
}
ok(planBad === 0, 'every AI guess is a real bank word, inside the round time');
ok(emptyPlans === 0, 'the AI always has a guess plan for the new words');

const choice = E.wordChoices(3, {}, () => 0.3);
ok(choice.length === 3 && new Set(choice).size === 3, 'the drawer is offered three different words: ' + choice.join('، '));

console.log(failures ? ('FAILURES: ' + failures) : 'draw-guess-words: ok');
process.exit(failures ? 1 : 0);
