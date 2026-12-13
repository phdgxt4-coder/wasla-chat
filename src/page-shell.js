'use strict';
// Keep approved design sources unchanged. Embed their exact bytes in cascade
// order so first paint does not wait on five competing stylesheet requests.
const fs = require('fs');
const path = require('path');
function pageShell(dir) {
  let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  for (const name of ['tokens', 'redesign', 'modern', 'perf', 'entry', 'intro', 'look']) {
    const css = fs.readFileSync(path.join(dir, name + '.css'), 'utf8');
    if (/<\/style/i.test(css)) throw new Error('unsafe stylesheet content');
    html = html.replace('<link rel="stylesheet" href="/' + name + '.css">', '<style data-source="/' + name + '.css">' + css + '</style>');
  }
  // theme.js stays an external same-origin script: the page's CSP is script-src 'self'
  // with no nonce/hash, so an inlined copy is blocked and the saved mode never applies.
  return html;
}
module.exports = { pageShell };
