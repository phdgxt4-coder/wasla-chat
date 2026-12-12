// كابينة «رحلة وصلة» ٣D — كل الأجسام مولّدة بالكود (low-poly) ومفيش أي أصل خارجي.
// الملف ده طبقة عرض بس: بياخد حالة السيرفر ويرسمها، ومش بيحسب أي حاجة من نفسه.
import * as THREE from '/vendor/three.module.js';

const COL = {
  wall: 0xe6ecf4, wallIn: 0xe4ecf6, floor: 0x3f5a78, floorLine: 0x516f8e,
  seat: 0x2c4a72, seatTrim: 0x1d3556, skin: 0xf0c9a6,
  captain: 0x22406e, engineer: 0xc96a2b, attendant: 0x1f7a6b,
  panel: 0x1b2836, panelEdge: 0x2b3f55, dial: 0x0e1722,
  ok: 0x3ddc84, warn: 0xffb703, bad: 0xff4d4d,
};

function mat(color, opts) {
  return new THREE.MeshLambertMaterial(Object.assign({ color }, opts || {}));
}

function box(w, h, d, color) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  return m;
}

function cyl(rt, rb, h, seg, color) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), mat(color));
}

function sphere(r, color, seg) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, seg || 12, seg || 10), mat(color));
}

function personMesh(uniform, hatColor) {
  const g = new THREE.Group();
  const body = box(0.34, 0.5, 0.24, uniform); body.position.y = 0.42; g.add(body);
  const head = sphere(0.13, COL.skin, 10); head.position.y = 0.78; g.add(head);
  if (hatColor) { const hat = box(0.28, 0.07, 0.26, hatColor); hat.position.y = 0.9; g.add(hat); }
  const armL = box(0.09, 0.34, 0.1, uniform); armL.position.set(-0.22, 0.44, 0); g.add(armL);
  const armR = box(0.09, 0.34, 0.1, uniform); armR.position.set(0.22, 0.44, 0); g.add(armR);
  const legL = box(0.12, 0.34, 0.12, 0x1d2b3f); legL.position.set(-0.09, 0.12, 0); g.add(legL);
  const legR = box(0.12, 0.34, 0.12, 0x1d2b3f); legR.position.set(0.09, 0.12, 0); g.add(legR);
  g.userData.arms = [armL, armR];
  return g;
}

function skyTexture(weather) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  if (weather) { grad.addColorStop(0, '#2b3a57'); grad.addColorStop(1, '#0e1622'); }
  else { grad.addColorStop(0, '#8fd0ff'); grad.addColorStop(.6, '#cbe8ff'); grad.addColorStop(1, '#f3f8ff'); }
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  if (!weather) {
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath(); g.arc(18, 42, 9, 0, Math.PI * 2); g.arc(28, 44, 11, 0, Math.PI * 2); g.arc(38, 43, 8, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = 'rgba(190,215,255,.8)'; g.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(i * 6, (i * 11) % 64); g.lineTo(i * 6 - 4, ((i * 11) % 64) + 9); g.stroke(); }
  }
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

export function createCabin(container, opts) {
  const reduce = !!(opts && opts.reduce);
  const onFps = (opts && opts.onFps) || function () {};
  const W = Math.max(160, container.clientWidth || 360);
  const H = Math.max(140, container.clientHeight || 198);

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(W, H, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9ed3f7);
  const camera = new THREE.PerspectiveCamera(72, W / H, 0.1, 60);
  camera.position.set(0, 1.3, 3.15);
  camera.lookAt(0, 1.12, -2.4);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x33465c, 1.05));
  const dir = new THREE.DirectionalLight(0xffffff, 0.75);
  dir.position.set(-2.4, 4, 2.2);
  scene.add(dir);

  // ---- جسم الطيارة من جوه ----
  const cabin = new THREE.Group();
  scene.add(cabin);

  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 9.2, 18, 1, true, Math.PI * 0.12, Math.PI * 1.76),
    new THREE.MeshLambertMaterial({ color: COL.wallIn, side: THREE.BackSide })
  );
  shell.rotation.x = Math.PI / 2;
  shell.position.set(0, 1.35, -0.6);
  cabin.add(shell);

  const floor = box(2.5, 0.12, 9.2, COL.floor);
  floor.position.set(0, 0.36, -0.6);
  cabin.add(floor);

  const aisle = box(0.92, 0.02, 9.0, COL.floorLine);
  aisle.position.set(0, 0.44, -0.6);
  cabin.add(aisle);

  // إضاءة السقف
  for (let i = 0; i < 4; i++) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.16), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }));
    lamp.position.set(0, 2.78, 1.4 - i * 1.4);
    cabin.add(lamp);
  }
  // رفوف فوق الكراسي
  for (let side = -1; side <= 1; side += 2) {
    const bin = box(0.42, 0.3, 4.6, 0xdbe5f1);
    bin.position.set(side * 1.16, 2.2, -0.2);
    cabin.add(bin);
  }
  // شرايط الأرضية
  for (let i = 0; i < 6; i++) {
    const st = box(2.3, 0.01, 0.1, 0x516f8e);
    st.position.set(0, 0.43, 1.5 - i * 1.5);
    cabin.add(st);
  }

  // شبابيك
  const winMat = new THREE.MeshBasicMaterial({ map: skyTexture(false) });
  const windows = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.42), winMat);
      w.position.set(side * 1.28, 1.5, 0.9 - i * 1.35);
      w.rotation.y = side * -Math.PI / 2.4;
      cabin.add(w);
      windows.push(w);
    }
  }

  // كراسي وركاب
  const passengers = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let row = 0; row < 3; row++) {
      const z = 0.5 - row * 1.25;
      const seat = box(0.62, 0.55, 0.6, COL.seat);
      seat.position.set(side * 0.72, 0.66, z);
      cabin.add(seat);
      const back = box(0.62, 0.5, 0.12, COL.seatTrim);
      back.position.set(side * 0.72, 0.98, z - 0.26);
      cabin.add(back);
      const p = new THREE.Group();
      const head = sphere(0.115, COL.skin, 8); head.position.y = 1.06; p.add(head);
      const torso = box(0.3, 0.3, 0.24, row % 2 ? 0x8a6d3b : 0x5d7f9b); torso.position.y = 0.86; p.add(torso);
      p.position.set(side * 0.72, 0, z);
      p.userData.base = 1.06;
      cabin.add(p);
      passengers.push(p);
    }
  }

  // الطاقم
  const captain = personMesh(COL.captain, 0x1f3b6b);
  captain.position.set(-0.6, 0.5, -2.5);
  cabin.add(captain);
  const engineer = personMesh(COL.engineer, 0xe0a33a);
  engineer.position.set(0.86, 0.44, -1.5);
  cabin.add(engineer);
  const attendant = personMesh(COL.attendant, 0x123f38);
  attendant.position.set(0.34, 0.44, 1.1);
  cabin.add(attendant);

  // ---- لوحة العدادات ٣D في المقدمة ----
  const panel = new THREE.Group();
  panel.position.set(0, 1.12, -2.95);
  cabin.add(panel);
  const board = box(2.35, 1.15, 0.1, COL.panel);
  panel.add(board);
  const boardEdge = box(2.45, 0.06, 0.12, COL.panelEdge);
  boardEdge.position.y = 0.6;
  panel.add(boardEdge);

  const dials = [];
  const DIAL_COLORS = [COL.ok, 0x5aa9ff, 0xffc857];
  for (let i = 0; i < 3; i++) {
    const x = -0.78 + i * 0.78;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.038, 6, 22), mat(DIAL_COLORS[i]));
    ring.position.set(x, 0.18, 0.06);
    panel.add(ring);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.245, 18), mat(COL.dial));
    face.position.set(x, 0.18, 0.055);
    panel.add(face);
    const needle = box(0.026, 0.2, 0.01, 0xffffff);
    needle.position.set(x, 0.18, 0.07);
    needle.geometry.translate(0, 0.1, 0);
    panel.add(needle);
    dials.push(needle);
  }

  const lamps = [];
  for (let i = 0; i < 4; i++) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.13, 0.05), new THREE.MeshBasicMaterial({ color: 0x1f2a36 }));
    lamp.position.set(-0.9 + i * 0.6, -0.34, 0.07);
    panel.add(lamp);
    lamps.push(lamp);
  }

  // شرارات/دخان للمحرك
  const sparks = new THREE.Group();
  sparks.position.set(0.9, 1.0, -2.4);
  cabin.add(sparks);
  const sparkMeshes = [];
  for (let i = 0; i < 12; i++) {
    const s = sphere(0.045, 0xff8a3d, 6);
    s.visible = false;
    sparks.add(s);
    sparkMeshes.push(s);
  }

  // ---- حلقة الرسم ----
  let raf = 0, frames = 0, fpsAt = performance.now(), last = performance.now(), disposed = false;
  let view = { fuel: 100, integrity: 100, cabin: 100, events: [], progress: 0 };
  let fpsShown = 0;

  function applyView(v) {
    if (!v) return;
    view = v;
    const evs = v.events || [];
    const has = (k) => evs.some((e) => e.kind === k);
    const weather = has('weather') || has('turbulence');
    if (weather !== weatherNow) {
      weatherNow = weather;
      winMat.map = skyTexture(weather);
      winMat.needsUpdate = true;
      scene.background = new THREE.Color(weather ? 0x33465f : 0x9ed3f7);
    }
    // عدادات: الزاوية من ١٣٥ لـ٤٠٥ درجة
    const vals = [v.fuel || 0, v.integrity || 0, v.cabin || 0];
    for (let i = 0; i < 3; i++) {
      const pct = Math.max(0, Math.min(100, vals[i])) / 100;
      dials[i].rotation.z = Math.PI * 0.75 - pct * Math.PI * 1.5;
    }
    // لمبات: محرك، وقود، ركاب، طقس
    const on = [has('engine_fire') || has('bird'), has('fuel_leak'), has('hungry') || has('unruly'), weather];
    for (let i = 0; i < 4; i++) {
      lamps[i].material.color.setHex(on[i] ? COL.bad : 0x1f2a36);
    }
    // شرارات المحرك
    const fire = has('engine_fire');
    sparkMeshes.forEach((s, i) => {
      s.visible = fire && !reduce;
      if (s.visible) s.userData.phase = i * 0.7;
    });
    danger = evs.some((e) => e.leftMs < 6000) || (v.integrity || 100) < 30;
  }
  let weatherNow = false;
  let danger = false;

  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = reduce ? 0 : now / 1000;

    // حركة الطاقم والركاب
    captain.position.y = 0.5 + Math.sin(t * 1.6) * 0.012;
    attendant.position.z = reduce ? 0.4 : 0.5 + Math.sin(t * 0.55) * 1.0;
    attendant.position.x = reduce ? 0.34 : 0.3 + Math.sin(t * 0.55 + 1.2) * 0.1;
    attendant.position.y = 0.44 + (reduce ? 0 : Math.abs(Math.sin(t * 2.6)) * 0.03);
    attendant.rotation.y = reduce ? 0 : Math.sin(t * 0.55) * 0.5;
    const jig = (view.events || []).some((e) => e.kind === 'turbulence') && !reduce;
    passengers.forEach((p, i) => {
      p.position.y = jig ? Math.sin(t * 14 + i) * 0.03 : 0;
    });
    engineer.rotation.y = reduce ? -0.5 : -0.5 + Math.sin(t * 2.2) * 0.12;
    // شرارات
    if (!reduce) {
      sparkMeshes.forEach((s) => {
        if (!s.visible) return;
        const ph = (now / 620 + (s.userData.phase || 0)) % 1;
        s.position.set((Math.sin(ph * 12) * 0.18), 0.1 + ph * 0.42, (Math.cos(ph * 9) * 0.16));
        s.scale.setScalar(0.7 + ph * 1.2);
      });
    }
    // خطر: نبض أحمر خفيف
    if (danger) {
      const k = reduce ? 0.5 : (0.5 + 0.5 * Math.sin(now / 160));
      scene.background.setRGB(0.16 + 0.1 * k, 0.18, 0.24);
    }
    renderer.render(scene, camera);

    frames++;
    if (now - fpsAt >= 500) {
      fpsShown = Math.round((frames * 1000) / (now - fpsAt));
      frames = 0; fpsAt = now;
      onFps(fpsShown);
    }
    raf = requestAnimationFrame(frame);
  }

  applyView(view);
  if (reduce) { renderer.render(scene, camera); onFps(0); }
  else raf = requestAnimationFrame(frame);

  function resize() {
    const w = Math.max(160, container.clientWidth || W), hh = Math.max(140, container.clientHeight || H);
    renderer.setSize(w, hh, false);
    camera.aspect = w / hh;
    camera.updateProjectionMatrix();
    if (reduce) renderer.render(scene, camera);
  }
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }

  return {
    update: (v) => { applyView(v); if (reduce) renderer.render(scene, camera); },
    fps: () => fpsShown,
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const m = o.material;
          if (m.map) m.map.dispose();
          m.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
