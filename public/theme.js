/* Apply the saved appearance before the page paints; app.js wires the settings controls. */
(() => {
  let theme = 'dark';
  try {
    if (localStorage.getItem('wasla-theme') === 'dark') theme = 'dark';
  } catch (e) {
    // Storage can be unavailable in private browsing; the approved dark theme remains the fallback.
  }
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const color = theme === 'dark' ? '#09111E' : '#F4F1EA';
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const schemeMeta = document.querySelector('meta[name="color-scheme"]');
  if (themeMeta) themeMeta.content = color;
  if (schemeMeta) schemeMeta.content = theme;
})();
