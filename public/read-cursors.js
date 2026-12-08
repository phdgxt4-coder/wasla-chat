(function (root) {
  'use strict';

  function create() {
    const byPeer = new Map();
    return {
      get(peer) {
        return byPeer.get(String(peer)) || 0;
      },
      advance(peer, value) {
        const key = String(peer);
        const current = byPeer.get(key) || 0;
        const next = Number(value);
        if (!key || !Number.isSafeInteger(next) || next < 0) return current;
        const advanced = Math.max(current, next);
        byPeer.set(key, advanced);
        return advanced;
      },
    };
  }

  const api = { create };
  root.WaslaReadCursors = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
