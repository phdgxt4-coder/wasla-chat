// فحص المقاسات: بيفتح اللعبة على كل المقاسات المطلوبة، بياخد سكرين شوت، وبيتأكد إن مفيش سكرول أفقي
// وإن عناصر الواجهة كلها جوه الشاشة. المقاس ٣٧٥ مش في قايمة الفحص القديمة في المشروع، فبنغطيه هنا.
// Viewport audit: opens the game at every requested width, screenshots it, and checks there is no
// horizontal scroll and no HUD element hangs outside the screen.
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { launch, chromeBin } from './cdp.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = 'file://' + join(HERE, '..', 'preview.html') + '?solo=1&tut=0';
const OUT = process.env.RLG_SHOT_DIR || '/tmp/rlg-shots';

const SIZES = [
  [320, 640, '320'], [360, 740, '360'], [375, 812, '375'], [390, 844, '390'], [430, 932, '430'],
  [768, 1024, '768'], [1024, 768, '1024'], [1280, 800, '1280'], [844, 390, '844x390'],
];

let fails = 0;
function ok(cond, label, extra) {
  if (cond) console.log('PASS ' + label);
  else { fails++; console.log('FAIL ' + label + (extra ? '  ' + extra : '')); }
}

if (!chromeBin()) {
  console.log('viewport audit: skipped (no Chromium)');
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });

const b = await launch();
try {
  for (const [w, h, tag] of SIZES) {
    await b.viewport(w, h, w < 700);
    await b.goto(PAGE);
    await b.wait(3600);
    await b.evaluate(`(() => { const cv=document.getElementById('rlgCv'); if (cv) cv.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,clientX:${Math.round(w / 2)},clientY:${Math.round(h * 0.8)},bubbles:true})); return 1; })()`);
    await b.wait(1400);
    const m = await b.evaluate(`(() => {
      const de = document.documentElement;
      const cv = document.getElementById('rlgCv');
      const rect = e => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
      const out = [];
      for (const sel of ['#rlgBadge', '#rlgPlay .rlg-alive', '#rlgProg', '#rlgStam', '#rlgAccuse']) {
        const e = document.querySelector(sel);
        if (!e) continue;
        const rc = rect(e);
        const visible = getComputedStyle(e).display !== 'none';
        if (visible && (rc.l < -1 || rc.r > innerWidth + 1 || rc.b > innerHeight + 1)) out.push(sel + ' ' + JSON.stringify(rc));
      }
      return {
        scrollW: de.scrollWidth, innerW: innerWidth, scrollH: de.scrollHeight, innerH: innerHeight,
        cv: cv ? { w: Math.round(cv.getBoundingClientRect().width), h: Math.round(cv.getBoundingClientRect().height) } : null,
        out: out,
        playing: !!(window.WaslaRlg && window.WaslaRlg._S && window.WaslaRlg._S.match),
        meP: window.WaslaRlg && window.WaslaRlg._S.match ? +window.WaslaRlg._S.match.players[0].progress.toFixed(2) : -1,
      };
    })()`);
    const shot = join(OUT, 'rlg-' + tag + '.png');
    await b.shot(shot);
    ok(m.playing, tag + ': اللعبة شغالة');
    ok(m.scrollW <= m.innerW + 1, tag + ': مفيش سكرول أفقي', 'scrollW ' + m.scrollW + ' > ' + m.innerW);
    ok(m.cv && Math.abs(m.cv.w - m.innerW) <= 1 && Math.abs(m.cv.h - m.innerH) <= 1, tag + ': الكانفس على قد الشاشة', m.cv && JSON.stringify(m.cv));
    ok(m.out.length === 0, tag + ': كل عناصر الواجهة جوه الشاشة', m.out.join(' | '));
    console.log('     → ' + shot + '  (تقدّمي ' + m.meP + ')');
  }
} finally {
  await b.close();
}
console.log(fails ? '\nFAILURES: ' + fails : '\nALL VIEWPORT CHECKS PASSED — screenshots in ' + OUT);
process.exit(fails ? 1 : 0);
