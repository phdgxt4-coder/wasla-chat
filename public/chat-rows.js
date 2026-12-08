(function (root) {
  'use strict';

  // A chat opens with only the newest rows drawn; older rows are drawn as the member scrolls up.
  // Drawing a whole long thread at once made every chat switch slow.
  const WINDOW = 60;
  const STEP = 40;
  // Index of the first message to draw, given how many messages exist and how many should be drawn.
  function windowStart(total, shown) {
    return Math.max(0, total - Math.max(0, shown));
  }

  const api = { windowStart, WINDOW, STEP };
  root.WaslaChatRows = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
