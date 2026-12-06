'use strict';
// Keep approved design sources unchanged. Embed their exact bytes in cascade
// order so first paint does not wait on five competing stylesheet requests.
const fs = require('fs');
const path = require('path');
function pageShell(dir) {
  let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  for (const name of ['redesign', 'modern', 'perf', 'entry', 'intro']) {
    const css = fs.readFileSync(path.join(dir, name + '.css'), 'utf8');
    if (/<\/style/i.test(css)) throw new Error('unsafe stylesheet content');
    html = html.replace('<link rel="stylesheet" href="/' + name + '.css">', '<style data-source="/' + name + '.css">' + css + '</style>');
  }
  const theme = fs.readFileSync(path.join(dir, 'theme.js'), 'utf8');
  if (/<\/script/i.test(theme)) throw new Error('unsafe theme content');
  return html.replace('<script src="/theme.js"></script>', '<script>' + theme + '</script>');
}
module.exports = { pageShell };
