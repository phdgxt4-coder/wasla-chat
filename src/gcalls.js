'use strict';
// مكالمات صوتية جماعية في الجروب: شبكة مباشرة بين الأجهزة (mesh) لحد ٦ أشخاص.
// السيرفر بيوصّل رسايل الاتفاق (SDP و ICE) بين المشاركين بس؛ الصوت مابيعدّيش من عنده.
// كل رسالة بتتأكد إن صاحبها عضو فعلي في الجروب ومشارك في نفس المكالمة.

const MAX_PEERS = 6;

function mount({ db, sockets }) {
  const rooms = new Map(); // groupId -> Map<userId, { ws, username, name, joinedAt }>
  const byWs = new Map();  // ws -> groupId

  const activeMember = (groupId, userId) => !!db.get('SELECT 1 AS x FROM group_members WHERE group_id = ? AND user_id = ? AND pending = 0', groupId, userId);
  const say = (ws, msg) => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); } catch (_) { /* اتقفل */ } };
  const gid = (v) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

  function roster(groupId) {
    const r = rooms.get(groupId);
    return r ? [...r.values()].map((p) => ({ username: p.username, name: p.name })) : [];
  }
  function tellRoom(groupId, msg, exceptUserId) {
    const r = rooms.get(groupId);
    if (!r) return;
    for (const [uid, p] of r) if (uid !== exceptUserId) say(p.ws, msg);
  }
  // باقي أعضاء الجروب (اللي مش في المكالمة) بيعرفوا إن فيه مكالمة شغالة عشان يقدروا ينضموا.
  function tellMembers(groupId, msg) {
    const r = rooms.get(groupId);
    const ids = db.all('SELECT user_id FROM group_members WHERE group_id = ? AND pending = 0', groupId).map((x) => x.user_id);
    for (const uid of ids) {
      if (r && r.has(uid)) continue;
      const set = sockets.get(uid);
      if (set) for (const w of set) say(w, msg);
    }
  }

  function leave(ws, reason) {
    const groupId = byWs.get(ws);
    if (!groupId) return;
    byWs.delete(ws);
    const r = rooms.get(groupId);
    if (!r) return;
    let who = null;
    for (const [uid, p] of r) if (p.ws === ws) { who = { uid, p }; break; }
    if (!who) return;
    r.delete(who.uid);
    tellRoom(groupId, { type: 'gcall_left', groupId, username: who.p.username, reason: reason || 'left' });
    if (!r.size) { rooms.delete(groupId); tellMembers(groupId, { type: 'gcall_state', groupId, active: false, count: 0 }); }
    else tellMembers(groupId, { type: 'gcall_state', groupId, active: true, count: r.size });
  }

  function handle(ws, me, data) {
    const t = data.type;
    const groupId = gid(data.groupId);
    if (!groupId) return say(ws, { type: 'gcall_error', code: 'bad_group' });

    if (t === 'gcall_state') {
      if (!activeMember(groupId, me.id)) return say(ws, { type: 'gcall_error', groupId, code: 'not_member' });
      const r = rooms.get(groupId);
      return say(ws, { type: 'gcall_state', groupId, active: !!(r && r.size), count: r ? r.size : 0, peers: roster(groupId) });
    }

    if (t === 'gcall_join') {
      if (!activeMember(groupId, me.id)) return say(ws, { type: 'gcall_error', groupId, code: 'not_member' });
      const cur = byWs.get(ws);
      if (cur && cur !== groupId) leave(ws, 'switched');
      let r = rooms.get(groupId);
      if (!r) { r = new Map(); rooms.set(groupId, r); }
      const existing = r.get(me.id);
      if (existing && existing.ws !== ws) { byWs.delete(existing.ws); say(existing.ws, { type: 'gcall_ended', groupId, reason: 'other_device' }); r.delete(me.id); }
      if (!r.has(me.id) && r.size >= MAX_PEERS) return say(ws, { type: 'gcall_error', groupId, code: 'full', max: MAX_PEERS });
      const peers = roster(groupId).filter((p) => p.username !== me.username);
      r.set(me.id, { ws, username: me.username, name: me.name, joinedAt: Date.now() });
      byWs.set(ws, groupId);
      // اللي دخل جديد هو اللي بيبدأ الاتفاق مع كل واحد موجود (offer)، فمفيش تصادم.
      say(ws, { type: 'gcall_joined', groupId, peers, max: MAX_PEERS });
      tellRoom(groupId, { type: 'gcall_peer', groupId, username: me.username, name: me.name }, me.id);
      if (r.size === 1) tellMembers(groupId, { type: 'gcall_ring', groupId, from: me.username, fromName: me.name });
      tellMembers(groupId, { type: 'gcall_state', groupId, active: true, count: r.size });
      return;
    }

    if (t === 'gcall_leave') return leave(ws, 'left');

    if (t === 'gcall_signal') {
      if (byWs.get(ws) !== groupId) return;
      // لو اتشال من الجروب وهو في المكالمة، بيخرج فوراً
      if (!activeMember(groupId, me.id)) { say(ws, { type: 'gcall_ended', groupId, reason: 'removed' }); return leave(ws, 'removed'); }
      const r = rooms.get(groupId);
      const to = typeof data.to === 'string' ? data.to : '';
      let target = null;
      for (const p of r.values()) if (p.username === to) { target = p; break; }
      if (!target || target.ws === ws) return;
      const d = data.data;
      if (!d || typeof d !== 'object') return;
      if (d.sdp && typeof d.sdp === 'object' && typeof d.sdp.sdp === 'string' && d.sdp.sdp.length <= 20000 && (d.sdp.type === 'offer' || d.sdp.type === 'answer')) {
        return say(target.ws, { type: 'gcall_signal', groupId, from: me.username, sdp: { type: d.sdp.type, sdp: d.sdp.sdp } });
      }
      if (typeof d.candidate === 'string' && d.candidate.length <= 2000) {
        const mid = typeof d.sdpMid === 'string' ? d.sdpMid.slice(0, 64) : null;
        const idx = typeof d.sdpMLineIndex === 'number' && isFinite(d.sdpMLineIndex) ? Math.max(0, Math.min(99, Math.round(d.sdpMLineIndex))) : null;
        return say(target.ws, { type: 'gcall_signal', groupId, from: me.username, candidate: d.candidate, sdpMid: mid, sdpMLineIndex: idx });
      }
      return;
    }

    if (t === 'gcall_mute') {
      if (byWs.get(ws) !== groupId) return;
      return tellRoom(groupId, { type: 'gcall_mute', groupId, username: me.username, muted: !!data.muted }, me.id);
    }
  }

  // عضو اتشال من الجروب أو ساب: بيخرج من المكالمة على طول.
  function dropMember(groupId, userId) {
    const r = rooms.get(groupId);
    const p = r && r.get(userId);
    if (p) { say(p.ws, { type: 'gcall_ended', groupId, reason: 'removed' }); leave(p.ws, 'removed'); }
  }

  return { handle, leave, dropMember, stats: () => ({ rooms: rooms.size, peers: [...rooms.values()].reduce((n, r) => n + r.size, 0) }) };
}

module.exports = { mount, MAX_PEERS };
