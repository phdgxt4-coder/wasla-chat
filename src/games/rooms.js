'use strict';
// ---------- غرف الألعاب المشتركة ----------
// كل الألعاب في مركز الألعاب بتستخدم نفس الغرفة: كود قصير يتقري على التليفون، مقاعد بعدد محدود،
// صاحب غرفة واحد، ومهلة للاعب اللي الاتصال بتاعه قطع قبل ما مقعده يتشال.
// Shared game-room registry used by every game in the Games Center: short readable codes, capped seats,
// one host, and a grace window for a player whose connection dropped.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // من غير 0/O و1/I

function makeRegistry(opts) {
  const o = Object.assign({
    codeLen: 4,
    maxRooms: 200,
    maxPlayers: 8,
    emptyTtlMs: 60000,      // غرفة فاضية (محدش موصول) بتتشال بعد دقيقة
    roomTtlMs: 45 * 60000,  // غرفة قديمة بتتشال بعد ٤٥ دقيقة
    seatGraceMs: 60000,     // اللاعب اللي قطع مقعده بيفضل دقيقة
  }, opts || {});

  const rooms = new Map(); // code -> room

  function newCode() {
    for (let attempt = 0; attempt < 400; attempt++) {
      let code = '';
      for (let i = 0; i < o.codeLen; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
    return null;
  }

  function sweep(now) {
    const t = now || Date.now();
    for (const [code, room] of rooms) {
      const anyOnline = room.players.some(p => p.connected);
      if (!anyOnline && t - room.updatedAt > o.emptyTtlMs) rooms.delete(code);
      else if (t - room.createdAt > o.roomTtlMs) rooms.delete(code);
    }
  }

  function create(host, extra) {
    sweep();
    if (rooms.size >= o.maxRooms) return { error: 'busy' };
    const code = newCode();
    if (!code) return { error: 'busy' };
    const now = Date.now();
    const room = Object.assign({
      code, createdAt: now, updatedAt: now,
      hostId: host.userId,
      players: [],
    }, extra || {});
    room.players.push(makePlayer(host, 0));
    rooms.set(code, room);
    return { room };
  }

  function makePlayer(user, seat) {
    return {
      userId: user.userId,
      username: user.username,
      name: user.name || user.username,
      seat,
      ws: user.ws || null,
      connected: true,
      joinedAt: Date.now(),
      leftAt: 0,
    };
  }

  function byCode(code) {
    return rooms.get(String(code || '').toUpperCase()) || null;
  }

  function playerIn(room, userId) {
    if (!room) return null;
    for (const p of room.players) if (p.userId === userId) return p;
    return null;
  }

  function roomOfUser(userId) {
    for (const room of rooms.values()) if (playerIn(room, userId)) return room;
    return null;
  }

  // الدخول: نفس اللاعب رجع -> بنرجّعه لمقعده. لاعب جديد -> مقعد جديد لو فيه مكان.
  function join(code, user) {
    const room = byCode(code);
    if (!room) return { error: 'no_room' };
    const back = playerIn(room, user.userId);
    if (back) {
      back.ws = user.ws || back.ws;
      back.connected = true;
      back.leftAt = 0;
      room.updatedAt = Date.now();
      return { room, player: back, rejoin: true };
    }
    if (room.players.length >= o.maxPlayers) return { error: 'full' };
    const seat = room.players.length;
    const player = makePlayer(user, seat);
    room.players.push(player);
    room.updatedAt = Date.now();
    return { room, player, rejoin: false };
  }

  function leave(code, userId) {
    const room = byCode(code);
    if (!room) return null;
    const p = playerIn(room, userId);
    if (!p) return room;
    p.connected = false;
    p.ws = null;
    p.leftAt = Date.now();
    room.updatedAt = Date.now();
    return room;
  }

  function drop(code, userId) {
    const room = byCode(code);
    if (!room) return null;
    const i = room.players.findIndex(p => p.userId === userId);
    if (i < 0) return room;
    const [gone] = room.players.splice(i, 1);
    room.players.forEach((p, idx) => { p.seat = idx; });
    if (room.hostId === gone.userId) room.hostId = room.players.length ? room.players[0].userId : 0;
    room.updatedAt = Date.now();
    if (!room.players.length) rooms.delete(code);
    return room;
  }

  function close(code) { rooms.delete(String(code || '').toUpperCase()); }

  return { opts: o, rooms, create, join, leave, drop, close, byCode, playerIn, roomOfUser, sweep, newCode };
}

module.exports = { makeRegistry, ALPHABET };
