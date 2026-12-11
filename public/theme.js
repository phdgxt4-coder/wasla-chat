/* Apply the saved appearance before the page paints; app.js wires the settings controls.
   data-scheme (light/dark) is what the CSS keys structural rules on; data-theme picks the palette. */
(() => {
  // لون شريط المتصفح = خلفية الثيم من جدول التصميم المعتمد
  const MODES = { light: '#F2F7F6', dark: '#0A1112', gold: '#0D0B07', ocean: '#08111F', emerald: '#07120D', rose: '#140A10' };
  const LIGHT_MODES = { light: 1 };
  // الافتراضي لأي حد عمره ماختار ثيم: داكن تيل. اللي اختار ثيم قبل كده بيفضل على اختياره.
  let theme = 'dark';
  try {
    const saved = localStorage.getItem('wasla-theme');
    if (saved && MODES[saved]) theme = saved;
  } catch (e) {
    // Storage can be unavailable in private browsing; the approved dark teal mode remains the fallback.
  }
  try {
    const asked = new URLSearchParams(location.search).get('theme');
    if (asked && MODES[asked]) theme = asked;
  } catch (e) { /* no URLSearchParams: keep the saved mode */ }
  const root = document.documentElement;
  const sync = () => {
    const t = MODES[root.dataset.theme] ? root.dataset.theme : 'dark';
    const scheme = LIGHT_MODES[t] ? 'light' : 'dark';
    if (root.dataset.scheme !== scheme) root.dataset.scheme = scheme;
    root.style.colorScheme = scheme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    const schemeMeta = document.querySelector('meta[name="color-scheme"]');
    if (themeMeta) themeMeta.content = MODES[t];
    if (schemeMeta) schemeMeta.content = scheme;
  };
  root.dataset.theme = theme;
  sync();
  // أي كود (أو اختبار) بيغيّر data-theme مباشرة، data-scheme بيتظبط معاه
  try { new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) { /* old engines: app.js sets both */ }
  document.addEventListener('DOMContentLoaded', sync);
})();
