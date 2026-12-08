import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const page = readFileSync(new URL('../public/reels-page.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/reels.html', import.meta.url), 'utf8');
let count = 0;
function check(value, label) {
  assert.ok(value, label);
  console.log('PASS ' + label);
  count++;
}

check(page.includes('data-a="retry"') && page.includes('player-message'), 'uploaded reels expose accessible loading/error status and retry control');
check(page.includes("['loadstart','waiting','stalled']") && page.includes("['loadeddata','canplay','playing']") && page.includes("feed.addEventListener('error'"), 'native video loading, ready and error events update player state');
check(page.includes("feed.addEventListener('timeupdate'") && page.includes('role="progressbar"') && page.includes("scaleX('+ratio+')") && page.includes('var nv=vid(i);if(nv)updateProgress(nv)'), 'active reel progress updates visually, accessibly and immediately after a switch');
check(page.includes("if(k===\"retry\")") && page.includes("rv.load()"), 'retry action reloads failed native video');
check(page.includes("v.dataset.resumeTime=String(v.currentTime||0)") && page.includes("v.removeAttribute('src')") && page.includes('delete v.dataset.resumeTime'), 'distant native video sources are released and playback position is restored on return');
check(page.includes("'https://www.tiktok.com/player/v1/'") && page.includes('<iframe title="تيك توك" data-src='), 'TikTok remains on its official iframe without native-upload player controls');
check(html.includes('.player-state.loading,.player-state.error') && html.includes('.player-state.error button') && html.includes('@keyframes player-spin'), 'loading/error states have visible styling and a spinner');
// الموضع بيتقاس بالعلاقة مش برقم ثابت: البار لازم يقع بالظبط على حرف الناف بار، والكابشن فوقه.
// نفس السلكتور ممكن يتكرر في أكتر من بلوك، فبنجيب آخر بلوك فيه حسابات المسافة السفلية.
function bottomOffset(sel) {
  let i = -1, at = NaN, j;
  while ((j = html.indexOf(sel + '{', i + 1)) >= 0) {
    i = j;
    const body = html.slice(i, html.indexOf('}', i));
    const m = body.match(/env\(safe-area-inset-bottom,0px\) \+ (\d+)px/);
    if (m) at = Number(m[1]);
  }
  return at;
}
const navH = bottomOffset('.nav');
const barB = bottomOffset('.bar');
const infoB = bottomOffset('.info');
check(html.includes('.player-time.show') && html.includes('.bg,.player-spinner{animation:none}')
  && Number.isFinite(navH) && Number.isFinite(barB) && Number.isFinite(infoB)
  && barB === navH && infoB > barB,
  'time and progress placement respects navigation and reduced-motion settings');

console.log(count + ' PASS, 0 FAIL');
