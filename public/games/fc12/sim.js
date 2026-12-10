// محرّك ماتش FC 1/2 من غير أي رسم: نفس الكود بيشتغل في المتصفح وفي السيرفر.
// FC 1/2 match engine with no rendering: the same code runs in the browser and on the server.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaslaFc12Sim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const PW = 11, PL = 20, GW = 7.4, GH = 2.45, BR = 0.42, PR = 0.62, GRAV = 15.5;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  let H = { snd: function () {} };
  // ١١ ضد ١١: كل لاعب عنده دوره ومكانه في الخطة، والفريق كله بيتحرك مع الكورة.
  const FORM = [
    { role: 'gk', x: 0, f: 0.03 },
    { role: 'def', x: -8.5, f: 0.24 }, { role: 'def', x: -3, f: 0.30 }, { role: 'def', x: 3, f: 0.30 }, { role: 'def', x: 8.5, f: 0.24 },
    { role: 'mid', x: -7, f: 0.52 }, { role: 'mid', x: -2.5, f: 0.58 }, { role: 'mid', x: 2.5, f: 0.58 }, { role: 'mid', x: 7, f: 0.52 },
    { role: 'att', x: -3.5, f: 0.78 }, { role: 'att', x: 3.5, f: 0.78 },
  ];
  function mkPlayer(team, i) {
    const f = FORM[i];
    return { team, idx: i, role: f.role, x: f.x, z: 0, vx: 0, vz: 0, face: team ? 0 : Math.PI, home: { x: f.x, z: 0 }, cd: 0 };
  }
  function homeOf(p, ball) {
    const f = FORM[p.idx];
    // team 0 بيدافع على جول +z وبيهاجم -z، وteam 1 العكس
    const dir = p.team === 0 ? 1 : -1;
    let z = dir * (PL - 2 * PL * f.f);
    let x = f.x * (p.team === 0 ? 1 : -1);
    // الفريق كله بيميل ناحية الكورة
    z += clamp(ball.z * 0.42, -9, 9);
    x += clamp(ball.x * 0.22, -4, 4);
    return { x: clamp(x, -PW + 1, PW - 1), z: clamp(z, -PL + 1.5, PL - 1.5) };
  }
  function newState() {
    const you = [], foe = [];
    for (let i = 0; i < 11; i++) { you.push(mkPlayer(0, i)); foe.push(mkPlayer(1, i)); }
    return {
      team: you, foes: foe, you: you[9], me: 9, you2: foe[9], twoHuman: false, joy2: { x: 0, z: 0 }, sprint2: false, stamina2: 1,
      ball: { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 },
      score: { you: 0, ai: 0 }, time: 120, over: false, freeze: 0, flash: '', flashT: 0,
      charge: 0, charging: false, joy: { x: 0, z: 0 }, lastTouch: 0, sprint: false, stamina: 1,
      owner: null, noc: 0, stats: { shots: 0, passes: 0, goals: 0 }, log: [],
    };
  }
  function kickoff(s, toYou) {
    s.ball = { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0 };
    for (const p of s.team.concat(s.foes)) {
      const h = homeOf(p, s.ball);
      p.x = h.x; p.z = h.z; p.vx = 0; p.vz = 0; p.cd = 0;
      p.face = p.team === 0 ? Math.PI : 0;
    }
    s.you = s.team[s.me];
    s.charge = 0; s.charging = false; s.owner = null;
    s.ball.vz = toYou ? 1.5 : -1.5;
    H.snd('whistle-kickoff', 0.45);
  }
  function movePlayer(p, ix, iz, dt, speed) {
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    p.vx = lerp(p.vx, ix * speed, 1 - Math.pow(0.0016, dt));
    p.vz = lerp(p.vz, iz * speed, 1 - Math.pow(0.0016, dt));
    // محدش يطلع بره الملعب: اللاعب بيفضل جوّه الخطوط طول الوقت.
    p.x = clamp(p.x + p.vx * dt, -PW + PR * 0.6, PW - PR * 0.6);
    p.z = clamp(p.z + p.vz * dt, -PL + PR * 0.6, PL - PR * 0.6);
    if (Math.hypot(ix, iz) > 0.08) p.face = Math.atan2(ix, iz);
  }
  function goalOf(team) { return team === 0 ? -PL : PL; }   // الجول اللي الفريق بيهاجمه
  function ownGoalOf(team) { return team === 0 ? PL : -PL; }
  function step(s, dt) {
    if (s.over) return;
    s.time = Math.max(0, s.time - dt);
    if (s.time === 0) { s.over = true; H.snd('whistle-fulltime', 0.7); return; }
    if (s.flashT > 0) s.flashT -= dt;
    if (s.freeze > 0) { s.freeze -= dt; if (s.freeze <= 0) kickoff(s, false); return; }
    const b = s.ball, all = s.team.concat(s.foes);

    // أنت: الجري بيزوّد السرعة وبيسحب من اللياقة
    const moving = Math.hypot(s.joy.x, s.joy.z) > 0.15;
    const sprinting = s.sprint && moving && s.stamina > 0.02;
    s.stamina = clamp(s.stamina + (sprinting ? -0.42 : 0.26) * dt, 0, 1);
    movePlayer(s.you, s.joy.x, s.joy.z, dt, sprinting ? 10.4 : 7.6);
    // أونلاين: الخصم كمان بيتحرك بمقود لاعب حقيقي
    if (s.twoHuman && s.you2) {
      const m2 = Math.hypot(s.joy2.x, s.joy2.z) > 0.15;
      const sp2 = s.sprint2 && m2 && s.stamina2 > 0.02;
      s.stamina2 = clamp(s.stamina2 + (sp2 ? -0.42 : 0.26) * dt, 0, 1);
      movePlayer(s.you2, s.joy2.x, s.joy2.z, dt, sp2 ? 10.4 : 7.6);
    }

    // مين ماسك الكورة؟
    let nearest = null, nd = 1e9;
    for (const q of all) {
      const d = Math.hypot(b.x - q.x, b.z - q.z);
      if (d < nd) { nd = d; nearest = q; }
    }
    if (s.noc > 0) s.noc -= dt;
    if (s.owner && Math.hypot(b.x - s.owner.x, b.z - s.owner.z) > 2.2) s.owner = null;
    const bSpeed = Math.hypot(b.vx, b.vz);
    if (!s.owner && nearest && b.y < 1.35) {
      // الحارس بيمسك الكور البطيئة بس؛ الشوتات القوية بتعدّي منه
      // الحارس بيمسك الكور البطيئة، والكورة السريعة بيسعفها أحيانًا بس
      const gkSave = nearest.role === 'gk' && nd < 1.15 && (bSpeed < 9 || Math.random() < dt * 0.8);
      if (gkSave || (s.noc <= 0 && nd < 1.05 && bSpeed < 13)) { s.owner = nearest; s.owner.cd = 0.25; }
    }
    const o = s.owner;
    // التحام: أي خصم قريب من الكورة ممكن ياخدها
    if (o) {
      for (const q of all) {
        if (q.team === o.team || q.role === 'gk') continue;
        if (Math.hypot(b.x - q.x, b.z - q.z) < 0.95 && Math.random() < dt * 2.2) {
          const nx = (b.x - q.x) || 0.01, nz = (b.z - q.z) || 0.01, nl = Math.hypot(nx, nz);
          s.owner = q; q.cd = 0.3;
          b.vx = nx / nl * 2.4; b.vz = nz / nl * 2.4;
          break;
        }
      }
    }

    // كل لاعب مش ماسك الكورة: يرجع لمكانه، أو يضغط على اللي ماسكها
    for (const team of [s.team, s.foes]) {
      const ownerIsMate = s.owner && s.owner.team === team[0].team;
      let press = null, pd = 1e9;
      for (const q of team) {
        if (q === s.you || q === s.owner || q.role === 'gk' || (s.twoHuman && q === s.you2)) continue;
        const d = Math.hypot(b.x - q.x, b.z - q.z);
        if (d < pd) { pd = d; press = q; }
      }
      for (const q of team) {
        if (q === s.you || q === s.owner || (s.twoHuman && q === s.you2)) continue;
        if (q.cd > 0) q.cd -= dt;
        const h = homeOf(q, b);
        q.home.x = h.x; q.home.z = h.z;
        const gzOwn = ownGoalOf(q.team), gz = goalOf(q.team);
        if (q.role === 'gk') {
          const tx = clamp(b.x * 0.45, -GW / 2 + 0.7, GW / 2 - 0.7);
          const tz = gzOwn - Math.sign(gzOwn) * 1.1;
          const dd = Math.hypot(b.x - q.x, b.z - q.z);
          if (dd < 1.25 && !s.owner && Math.hypot(b.vx, b.vz) < 9) {
            // الحارس بيطلّع الكورة بعيد لفريقه
            const dir = q.team === 0 ? -1 : 1;
            b.vx = (Math.random() - 0.5) * 8; b.vz = dir * 16; b.vy = 5;
            s.owner = null; s.lastTouch = q.team === 0 ? 1 : 2;
            H.snd('kick', 0.5);
          }
          const dx = tx - q.x, dz = tz - q.z, dl = Math.hypot(dx, dz) || 1;
          if (dl > 0.2) movePlayer(q, dx / dl, dz / dl, dt, 6.4); else movePlayer(q, 0, 0, dt, 6.4);
          continue;
        }
        if (q === press && (!ownerIsMate || !s.owner)) {
          // يضغط على الكورة من الناحية اللي جوه الملعب
          const dx = b.x - q.x, dz = b.z - q.z, dl = Math.hypot(dx, dz) || 1;
          movePlayer(q, dx / dl, dz / dl, dt, 7.1);
          continue;
        }
        // مركزه في الخطة، وميل بسيط ناحية الكورة
        let tx = h.x, tz = h.z;
        if (ownerIsMate && q.role === 'att') tz += (gz > 0 ? 2.5 : -2.5);
        const dx = tx - q.x, dz = tz - q.z, dl = Math.hypot(dx, dz) || 1;
        if (dl > 0.3) movePlayer(q, dx / dl, dz / dl, dt, 6.6);
        else movePlayer(q, 0, 0, dt, 6.6);
      }
    }

    // اللي ماسك الكورة: بيسوقها كل فريم، وكل شوية يقرر يمرر أو يشوط
    if (s.owner && s.owner !== s.you && !(s.twoHuman && s.owner === s.you2)) {
      const p = s.owner, gz = goalOf(p.team);
      p.cd -= dt;
      if (p.cd <= 0) {
        p.cd = 0.42;
        const distGoal = Math.hypot(b.x - 0, b.z - gz);
        if (p.role === 'gk') {
          const dir = p.team === 0 ? -1 : 1;
          b.vx = (Math.random() - 0.5) * 8; b.vz = dir * 16; b.vy = 5;
          s.owner = null; p.mx = 0; p.mz = 0; s.noc = 0.5; H.snd('kick', 0.5);
        } else {
          let best = null, bs = -1e9;
          for (const m of (p.team === 0 ? s.team : s.foes)) {
            if (m === p || m.role === 'gk') continue;
            const d = Math.hypot(m.x - b.x, m.z - b.z);
            if (d < 4 || d > 26) continue;
            const forward = (gz > 0 ? m.z - b.z : b.z - m.z);
            let sc = forward * 0.55 - d * 0.32;
            for (const e of (p.team === 0 ? s.foes : s.team)) {
              if (Math.hypot(e.x - m.x, e.z - m.z) < 2.2) { sc -= 2.5; break; }
            }
            if (m === s.you) sc += 2.5;
            if (sc > bs) { bs = sc; best = m; }
          }
          // مسافة الأقرب من الخصوم: لو متغطي بيمرر، لو فاضي بيسوق
          let oppD = 99, aheadOpp = 99;
          for (const e of (p.team === 0 ? s.foes : s.team)) {
            const d = Math.hypot(e.x - p.x, e.z - p.z);
            if (d < oppD) oppD = d;
            if ((gz > 0 ? e.z > p.z : e.z < p.z) && Math.abs(e.x - p.x) < 3.2) aheadOpp = Math.min(aheadOpp, d);
          }
          const canShoot = distGoal < 15 || (distGoal < 24 && Math.random() < 0.22);
          const wantDribble = aheadOpp > 3.6 && oppD > 2.6;
          if (canShoot && Math.random() < 0.88) {
            const aimX = clamp((Math.random() - 0.5) * (GW / 2), -GW / 2 + 0.6, GW / 2 - 0.6);
            const dx = aimX - b.x, dz = gz - b.z, dl = Math.hypot(dx, dz) || 1;
            const sp = 17 + Math.random() * 5;
            b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = 1.0 + Math.random() * 1.4;
            s.owner = null; p.mx = 0; p.mz = 0; s.lastTouch = p.team === 0 ? 1 : 2; s.noc = 0.45;
            if (s.stats) s.stats.shots++;
            if (s.log) { s.log.push(['shot', p.team, Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10, Math.round(aimX * 10) / 10]); if (s.log.length > 40) s.log.shift(); }
            H.snd('kick', 0.6);
          } else if (best && bs > -2 && (!wantDribble || oppD < 2.4)) {
            const tx = best.x + best.vx * 0.3, tz = best.z + best.vz * 0.3;
            const dx = tx - b.x, dz = tz - b.z, dl = Math.hypot(dx, dz) || 1;
            const sp = Math.min(21, 7 + dl * 0.75);
            b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = 0.5 + dl * 0.04;
            s.owner = null; p.mx = 0; p.mz = 0; s.lastTouch = p.team === 0 ? 1 : 2; s.noc = 0.45;
            if (s.stats) s.stats.passes++;
            H.snd('kick', 0.45);
          } else {
            // يسوق ناحية المرمى، وبيلف حوالين أقرب خصم، ومش بيروح على الخط
            const gx = clamp(b.x * 0.25, -GW / 2 + 1, GW / 2 - 1);
            let ax = gx - p.x, az = gz - p.z, al = Math.hypot(ax, az) || 1;
            ax /= al; az /= al;
            let near = null, nd2 = 5;
            for (const e of (p.team === 0 ? s.foes : s.team)) {
              const d = Math.hypot(e.x - p.x, e.z - p.z);
              if (d < nd2) { nd2 = d; near = e; }
            }
            if (near) {
              const sx = p.x - near.x, sz = p.z - near.z, sl = Math.hypot(sx, sz) || 1;
              ax += sx / sl * 0.9; az += sz / sl * 0.25;
            }
            if (p.x > PW - 3) ax -= 1.2;
            if (p.x < -PW + 3) ax += 1.2;
            const l2 = Math.hypot(ax, az) || 1;
            p.mx = ax / l2; p.mz = az / l2;
          }
        }
      }
      if (s.owner === p) movePlayer(p, p.mx || 0, p.mz || 0, dt, 7.9);
    }
    // تصادم اللاعبين
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], c = all[j];
      const dx = a.x - c.x, dz = a.z - c.z, d2 = dx * dx + dz * dz;
      if (d2 > 0.0001 && d2 < (PR * 2) * (PR * 2)) {
        const d = Math.sqrt(d2), push = (PR * 2 - d) / 2, nx = dx / d, nz = dz / d;
        a.x += nx * push; a.z += nz * push; c.x -= nx * push; c.z -= nz * push;
      }
    }

    // الكورة: لو في حد ماسكها بتبقى قدامه، ولو سايبة بتطير وتنطط
    if (s.owner) {
      const p = s.owner, fx = Math.sin(p.face), fz = Math.cos(p.face);
      const tx = p.x + fx * (PR + BR + 0.1), tz = p.z + fz * (PR + BR + 0.1);
      const k = Math.min(1, dt * 16);
      b.x += (tx - b.x) * k; b.z += (tz - b.z) * k;
      b.x = clamp(b.x, -PW + BR, PW - BR); b.z = clamp(b.z, -PL + BR, PL - BR);
      b.y = BR; b.vx = p.vx * 0.85; b.vz = p.vz * 0.85; b.vy = 0;
    } else {
      b.vy -= GRAV * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.y < BR) {
        b.y = BR;
        if (b.vy < -0.6) { b.vy = -b.vy * 0.52; b.vx *= 0.86; b.vz *= 0.86; }
        else { b.vy = 0; }
        const k = Math.pow(0.55, dt);
        b.vx *= k; b.vz *= k;
      } else { b.vx *= Math.pow(0.99, dt * 60); b.vz *= Math.pow(0.99, dt * 60); }
      if (Math.abs(b.z) > PL - BR) {
        const inMouth = Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH;
        if (!inMouth) { b.z = Math.sign(b.z) * (PL - BR); b.vz = -b.vz * 0.55; }
        else if (Math.abs(b.z) > PL + 1.5) { b.z = Math.sign(b.z) * (PL + 1.5); b.vz = -b.vz * 0.2; }
      }
      if (Math.abs(b.x) > PW - BR) {
        const inGoalMouth = Math.abs(b.z) > PL - 2.1 && Math.abs(b.x) < GW / 2;
        if (!inGoalMouth) { b.x = Math.sign(b.x) * (PW - BR); b.vx = -b.vx * 0.55; }
      }
    }
    // جول؟ فريقك بيهاجم جول -z (goalOf(0))، والكمبيوتر بيهاجم +z
    if (b.z < -PL + BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.you++; if (s.stats) s.stats.goals++; if (s.log) s.log.push(['goal-you', Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
      s.flash = 'goal'; s.flashT = 1.8; s.freeze = 1.6; s.owner = null;
      H.snd('cheer', 0.85); return;
    }
    if (b.z > PL - BR * 0.4 && Math.abs(b.x) < GW / 2 - BR * 0.2 && b.y < GH) {
      s.score.ai++; if (s.log) s.log.push(['goal-ai', Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10]);
      s.flash = 'conceded'; s.flashT = 1.8; s.freeze = 1.6; s.owner = null;
      H.snd('cheer', 0.6); return;
    }
  }
  // شوطة زي بيس: امسك تجمّع قوة، سيب تشوط — القوة بتزوّد السرعة والارتفاع
  function shootFor(s, p) {
    const b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.4) { s.charge = 0; s.charging = false; return; }
    const gz = goalOf(0);
    const toGoal = Math.atan2(0 - b.x, gz - b.z);
    const da = Math.atan2(Math.sin(toGoal - p.face), Math.cos(toGoal - p.face));
    const aim = Math.abs(da) < 1.15 ? p.face + da * 0.75 : p.face;
    const pw = 0.35 + s.charge * 0.65;
    b.vx = Math.sin(aim) * (13 + 12 * pw);
    b.vz = Math.cos(aim) * (13 + 12 * pw);
    b.vy = 0.6 + s.charge * 3.4;
    s.owner = null; s.lastTouch = 1; s.noc = 0.45;
    s.charge = 0; s.charging = false;
    H.snd('kick', 0.5 + s.charge * 0.4);
  }
  // اختيار الزميل زي بيس: العصا بتحدد الاتجاه، ولو العصا في النص بنختار الأحسن قدام
  function pickMate(s, p) {
    const b = s.ball;
    const jx = s.joy.x, jz = s.joy.z, jl = Math.hypot(jx, jz);
    const useStick = jl > 0.25;
    let best = null, bs = -1e9;
    for (const m of s.team) {
      if (m === p || m.role === 'gk') continue;
      const dx = m.x - b.x, dz = m.z - b.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < 3.5) continue;
      let sc;
      if (useStick) {
        // زاوية العصا أهم من المسافة: أقرب زميل في اتجاه العصا
        const dot = (dx * jx + dz * jz) / (d * jl);
        if (dot < 0.2) continue;
        sc = dot * 4 - d * 0.06;
      } else {
        const forward = -PL - m.z;
        sc = forward * 0.5 - d * 0.8;
      }
      if (sc > bs) { bs = sc; best = m; }
    }
    return best;
  }
  function kickTo(s, b, tx, tz, sp, vy) {
    const dx = tx - b.x, dz = tz - b.z, dl = Math.hypot(dx, dz) || 1;
    b.vx = dx / dl * sp; b.vz = dz / dl * sp; b.vy = vy;
    s.owner = null; s.lastTouch = 1; s.noc = 0.45;
    H.snd('kick', 0.5);
  }
  // تمرير أرضي لأقرب زميل في اتجاه العصا
  function passFor(s, p) {
    const b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.8) return;
    const m = pickMate(s, p);
    const tx = m ? m.x + m.vx * 0.25 : 0;
    const tz = m ? m.z + m.vz * 0.25 : -PL;
    const d = Math.hypot(tx - b.x, tz - b.z);
    kickTo(s, b, tx, tz, Math.min(20, 8 + d * 0.7), 0.35 + d * 0.03);
  }
  // بينية: كورة في المساحة قدام الزميل اللي في اتجاه العصا
  function throughFor(s, p) {
    const b = s.ball;
    if (Math.hypot(b.x - p.x, b.z - p.z) > 2.8) return;
    const m = pickMate(s, p);
    const lead = 8;
    const tx = m ? m.x + m.vx * 0.4 + (m.x - b.x) * 0.15 : 0;
    const tz = m ? m.z + m.vz * 0.4 - lead : -PL - 4;
    const d = Math.hypot(tx - b.x, tz - b.z);
    kickTo(s, b, tx, tz, Math.min(23, 12 + d * 0.5), 0.3);
  }

  return {
    create: function () { return newState(); },
    kickoff: function (s, toYou, hooks) { if (hooks) H = hooks; kickoff(s, toYou); },
    step: function (s, dt, hooks) { if (hooks) H = hooks; step(s, dt); },
    shoot: function (s, hooks) { if (hooks) H = hooks; shootFor(s, s.you); },
    pass: function (s, hooks) { if (hooks) H = hooks; passFor(s, s.you); },
    through: function (s, hooks) { if (hooks) H = hooks; throughFor(s, s.you); },
    // side: 0 = فريقك (s.you)، 1 = الخصم (s.you2) — بيستخدمه السيرفر في الماتش الأونلاين
    kick: function (s, side, kind, hooks) {
      if (hooks) H = hooks;
      const p = side === 1 ? s.you2 : s.you;
      if (kind === 'shoot') shootFor(s, p); else if (kind === 'pass') passFor(s, p); else throughFor(s, p);
    },
    consts: { PW: PW, PL: PL, GW: GW, GH: GH, BR: BR, PR: PR },
  };
});
