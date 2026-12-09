/* Turns URLs in text into real links. Text is only ever added as text nodes (never as HTML), so it stays safe.
   Hashtags are not links any more: the hashtag UI was removed, so #words show as plain text. */
(function () {
  var RE = /((?:https?:\/\/|www\.)[^\s<>"'‏‎]+)/gi;
  var TRAIL = /[.,!?;:)\]}،؛؟'"]+$/;
  function nodes(text) {
    var s = String(text == null ? '' : text), out = [], last = 0, m;
    RE.lastIndex = 0;
    while ((m = RE.exec(s))) {
      var raw = m[1], tail = '';
      var t = raw.match(TRAIL); if (t) { tail = t[0]; raw = raw.slice(0, raw.length - tail.length); }
      if (!raw || !/[a-z0-9]\.[a-z]|:\/\/[^/]/i.test(raw)) continue;
      if (m.index > last) out.push(document.createTextNode(s.slice(last, m.index)));
      var a = document.createElement('a');
      a.className = 'lnk'; a.textContent = raw;
      a.href = /^www\./i.test(raw) ? 'https://' + raw : raw;
      a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc';
      a.addEventListener('click', function (e) { e.stopPropagation(); });
      out.push(a);
      if (tail) out.push(document.createTextNode(tail));
      last = m.index + m[1].length;
    }
    if (last < s.length) out.push(document.createTextNode(s.slice(last)));
    return out;
  }
  function set(node, text) { node.replaceChildren.apply(node, nodes(text)); return node; }
  function html(escaped) {
    // for places that build an already-escaped HTML string (story captions)
    return String(escaped).replace(/((?:https?:\/\/|www\.)[^\s<>"'‏‎]+?)((?:[.,!?;:)\]}،؛؟]*)(?=\s|$))/gi, function (all, u, tail) {
      var href = /^www\./i.test(u) ? 'https://' + u : u;
      return '<a class="lnk" href="' + href.replace(/"/g, '&quot;') + '" target="_blank" rel="noopener noreferrer nofollow ugc">' + u + '</a>' + tail;
    });
  }
  window.WaslaLinks = { nodes: nodes, set: set, html: html };
})();
