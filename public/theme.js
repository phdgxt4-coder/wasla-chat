/* Apply the saved appearance before the page paints; app.js wires the settings controls. */
(() => {
  const MODES = { light: '#F4F1EA', dark: '#09111E', gold: '#0D0B07', ocean: '#0A1A2F', emerald: '#F1F7F3', rose: '#FFF4F2' };
  const LIGHT_MODES = { light: 1, emerald: 1, rose: 1 };
  let theme = 'dark';
  try {
    const saved = localStorage.getItem('wasla-theme');
    if (saved && MODES[saved]) theme = saved;
  } catch (e) {
    // Storage can be unavailable in private browsing; the approved dark theme remains the fallback.
  }
  try {
    const asked = new URLSearchParams(location.search).get('theme');
    if (asked && MODES[asked]) theme = asked;
  } catch (e) { /* no URLSearchParams: keep the saved mode */ }
  document.documentElement.dataset.theme = theme;
  const scheme = LIGHT_MODES[theme] ? 'light' : 'dark';
  document.documentElement.style.colorScheme = scheme;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const schemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (themeMeta) themeMeta.content = MODES[theme];
  if (schemeMeta) schemeMeta.content = scheme;
})();
