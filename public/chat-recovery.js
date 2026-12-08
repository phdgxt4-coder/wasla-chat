(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.WaslaChatRecovery = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function canMarkRead(state) {
    state = state || {};
    return !!(state.selected && state.tab === 'chat' && state.pageVisible && state.chatOpen && state.atBottom && !state.gateOpen);
  }

  // Keep older pages that were already loaded and live messages that arrived while
  // the HTTP snapshot was being decoded. The server snapshot wins for duplicate IDs.
  function mergeHistory(fetched, current, idsAtStart) {
    fetched = Array.isArray(fetched) ? fetched : [];
    current = Array.isArray(current) ? current : [];
    idsAtStart = idsAtStart instanceof Set ? idsAtStart : new Set(idsAtStart || []);

    var serverById = new Map();
    var serverCids = new Set();
    for (var i = 0; i < fetched.length; i++) {
      var row = fetched[i];
      if (!row || !Number.isFinite(Number(row.id))) continue;
      serverById.set(Number(row.id), row);
      if (row.cid) serverCids.add(String(row.cid));
    }
    var serverIds = new Set(serverById.keys());
    var minId = serverIds.size ? Math.min.apply(null, Array.from(serverIds)) : null;
    var keep = [];
    for (var j = 0; j < current.length; j++) {
      var item = current[j];
      if (!item) continue;
      if (item.id != null && Number.isFinite(Number(item.id))) {
        var id = Number(item.id);
        if (serverIds.has(id)) continue;
        if ((minId != null && id < minId) || !idsAtStart.has(id)) keep.push(item);
      } else if (!item.cid || !serverCids.has(String(item.cid))) {
        keep.push(item);
      }
    }

    var saved = Array.from(serverById.values());
    var seenIds = new Set(serverIds);
    var pending = [];
    for (var k = 0; k < keep.length; k++) {
      var old = keep[k];
      if (old.id != null && Number.isFinite(Number(old.id))) {
        var oldId = Number(old.id);
        if (seenIds.has(oldId)) continue;
        seenIds.add(oldId);
        saved.push(old);
      } else {
        pending.push(old);
      }
    }
    saved.sort(function (a, b) { return Number(a.id) - Number(b.id); });
    pending.sort(function (a, b) { return (Number(a.ts) || 0) - (Number(b.ts) || 0); });
    return saved.concat(pending);
  }

  function queuePending(queue, messages) {
    if (!Array.isArray(queue) || !Array.isArray(messages)) return 0;
    var known = new Set();
    for (var i = 0; i < queue.length; i++) {
      try {
        var queued = JSON.parse(queue[i]);
        if (queued && queued.cid) known.add(String(queued.cid));
      } catch (_) { /* leave unrelated queue entries untouched */ }
    }
    var added = 0;
    for (var j = 0; j < messages.length; j++) {
      var message = messages[j];
      if (!message || message.id || message.failed || !message.cid || !message.wire) continue;
      var cid = String(message.cid);
      if (known.has(cid) || message.wire.type !== 'message' || String(message.wire.cid) !== cid) continue;
      queue.push(JSON.stringify(message.wire));
      known.add(cid);
      added++;
    }
    return added;
  }

  return Object.freeze({ canMarkRead: canMarkRead, mergeHistory: mergeHistory, queuePending: queuePending });
});
