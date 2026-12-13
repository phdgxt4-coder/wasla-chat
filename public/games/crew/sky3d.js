// منظر الطيران من برّه (٣D): سما وبحر وطيارة وكاميرا وراها. عرض بس، ومفيش حساب نتيجة هنا.
import * as THREE from '/vendor/three.module.js';
import { createFlight, stepFlight } from '/games/crew/flight.js?v=1';

const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, o || {}));

function buildPlane() {
  const g = new THREE.Group();
  const white = mat(0xf4f7fb), blue = mat(0x2f7fd0), dark = mat(0x27313c), glass = mat(0x8fc9f2);
  const blueTop = mat(0x4f9bea), blueBot = mat(0x1d5b9c);
  const wingMats = [blue, blue, blueTop, blueBot, blue, blue];
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 13.5, 16), white);
  fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 10), white);
  nose.scale.set(1, 1, 1.7); nose.position.z = -6.75; g.add(nose);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5.4, 16), white);
  cone.rotation.x = Math.PI / 2; cone.position.z = 9.3; g.add(cone);
  [1, -1].forEach((sx) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 9.4), dark);
    band.position.set(sx * 1.5, 0.34, -0.3); g.add(band);
  });
  const wind = new THREE.Mesh(new THREE.SphereGeometry(1.15, 12, 8), glass);
  wind.scale.set(1, 0.55, 0.9); wind.position.set(0, 0.62, -6.0); g.add(wind);
  const fans = [];
  [1, -1].forEach((sx) => {
    const w = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.62, 3.0), wingMats);
    w.position.set(sx * 6.0, -0.55, 0.9);
    w.rotation.y = sx * 0.16; w.rotation.z = sx * 0.045;
    g.add(w);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.25, 1.7), blue);
    tip.position.set(sx * 11.4, 0.05, 1.9); tip.rotation.z = sx * 0.1; g.add(tip);
    const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.62, 3.0, 12), white);
    eng.rotation.x = Math.PI / 2; eng.position.set(sx * 4.6, -1.35, 0.2); g.add(eng);
    const inlet = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.35, 12), dark);
    inlet.rotation.x = Math.PI / 2; inlet.position.set(sx * 4.6, -1.35, -1.35); g.add(inlet);
    const fan = new THREE.Group(); fan.position.set(sx * 4.6, -1.35, -1.45);
    fan.add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.09, 0.09), dark));
    fan.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.1, 0.09), dark));
    g.add(fan); fans.push(fan);
    const hs = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 1.5), wingMats);
    hs.position.set(sx * 2.6, 0.15, 8.2); hs.rotation.y = sx * 0.2; g.add(hs);
  });
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.4, 2.6), blue);
  fin.position.set(0, 1.85, 8.4); fin.rotation.x = -0.12; g.add(fin);
  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 1.1), white);
  finTip.position.set(0, 3.5, 8.9); g.add(finTip);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.53, 1.53, 13.2, 16, 1, true), blue);
  stripe.rotation.x = Math.PI / 2; stripe.position.y = -0.55; g.add(stripe);
  g.userData.fans = fans;
  return g;
}

export function createSky(container, opts) {
  const o = Object.assign({ reduce: false, onFps: null, onReport: null, onHud: null, onQuality: null, pilot: false, route: null, start: null }, opts || {});
  const renderer = new THREE.WebGLRenderer({ antialias: !o.reduce, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.reduce ? 1 : 1.5));
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const clear = new THREE.Color(0x8ec9f2), storm = new THREE.Color(0x4a5a72);
  scene.background = clear.clone();
  const HAZE = 0xbfe0f5;
  scene.fog = new THREE.Fog(HAZE, 360, 2000);
  const camera = new THREE.PerspectiveCamera(62, 1, 1, 3200);
  scene.add(new THREE.HemisphereLight(0xdff0ff, 0x4d6b55, 0.95));
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.0); sun.position.set(-300, 500, 200); scene.add(sun);
  // أرض بدل بحر مفلطح
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x3d8fd8) }, bot: { value: new THREE.Color(HAZE) } },
    vertexShader: 'varying float hh; void main(){ hh = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying float hh; uniform vec3 top; uniform vec3 bot; void main(){ gl_FragColor = vec4(mix(bot, top, smoothstep(-0.01, 0.9, hh)), 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 16, 12), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);
  const lcv = document.createElement('canvas'); lcv.width = lcv.height = 64;
  const lcx = lcv.getContext('2d');
  for (let i = 0; i < 64 * 64; i++) { const v = 118 + Math.floor(Math.random() * 46); lcx.fillStyle = 'rgb(' + v + ',' + (v + 16) + ',' + (v - 34) + ')'; lcx.fillRect(i % 64, (i / 64) | 0, 1, 1); }
  const ltex = new THREE.CanvasTexture(lcv); ltex.wrapS = ltex.wrapT = THREE.RepeatWrapping; ltex.repeat.set(260, 260);
  const land = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 72, 72), mat(0x9fb27a, { flatShading: false, map: ltex }));
  land.rotation.x = -Math.PI / 2; land.position.y = -0.2; scene.add(land);

  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const N = o.reduce ? 120 : 240, SPAN = 2600;
  const wcv = document.createElement('canvas'); wcv.width = 32; wcv.height = 64;
  const wcx = wcv.getContext('2d');
  wcx.fillStyle = '#e8eef5'; wcx.fillRect(0, 0, 32, 64);
  for (let r = 1; r < 63; r += 4) for (let cc = 1; cc < 31; cc += 4) { wcx.fillStyle = (r % 8 === 1) ? '#3d5068' : '#5d7893'; wcx.fillRect(cc, r, 3, 3); }
  const wtex = new THREE.CanvasTexture(wcv); wtex.wrapS = wtex.wrapT = THREE.RepeatWrapping;
  const bg = new THREE.BoxGeometry(1, 1, 1);
  { const pos = bg.attributes.position, nor = bg.attributes.normal, vc = [];
    for (let i = 0; i < pos.count; i++) { const ny = nor.getY(i); const sh = ny > 0.5 ? 1.0 : (ny < -0.5 ? 0.5 : (Math.abs(nor.getX(i)) > 0.5 ? 0.66 : 0.86)); vc.push(sh, sh, sh); }
    bg.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3)); }
  wtex.repeat.set(3, 5);
  const marks = new THREE.InstancedMesh(bg, mat(0xffffff, { vertexColors: true, map: wtex }), N);
  marks.frustumCulled = false;
  const info = [], dummy = new THREE.Object3D(), col = new THREE.Color();
  dummy.rotation.order = 'YXZ';
  const hub = [];
  for (let i = 0; i < 6; i++) hub.push({ x: (rnd() - 0.5) * SPAN * 0.8, z: (rnd() - 0.5) * SPAN * 0.8, r: 160 + rnd() * 220 });
  for (let i = 0; i < N; i++) {
    let x, z;
    if (rnd() < 0.78) {
      const c = hub[(i % hub.length)];
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * c.r;
      x = c.x + Math.cos(a) * r; z = c.z + Math.sin(a) * r;
      const tall = rnd() < 0.3;
      info.push({ x, z, s: 26 + rnd() * 34, h: tall ? 90 + rnd() * 110 : 34 + rnd() * 56 });
    } else {
      x = (rnd() - 0.5) * SPAN; z = (rnd() - 0.5) * SPAN;
      info.push({ x, z, s: 24 + rnd() * 30, h: 30 + rnd() * 60 });
    }
    col.setHSL(0.57 + rnd() * 0.06, 0.08 + rnd() * 0.1, 0.46 + rnd() * 0.16); marks.setColorAt(i, col);
  }
  scene.add(marks);
  // بقع حقول على الأرض
  const NF = o.reduce ? 34 : 64;
  const fields = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 6, 6), new THREE.MeshLambertMaterial({ color: 0xffffff }), NF);
  fields.frustumCulled = false;
  const fInfo = [];
  for (let i = 0; i < NF; i++) {
    fInfo.push({ x: (rnd() - 0.5) * SPAN, z: (rnd() - 0.5) * SPAN, s: 110 + rnd() * 340 });
    col.setHSL(0.18 + rnd() * 0.12, 0.3 + rnd() * 0.2, 0.3 + rnd() * 0.24);
    fields.setColorAt(i, col);
  }
  scene.add(fields);
  // طرق رفيعة على الأرض
  const NR = o.reduce ? 10 : 20;
  const roads = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 2, 14), new THREE.MeshLambertMaterial({ color: 0x8f959c }), NR);
  roads.frustumCulled = false;
  const rInfo = [];
  for (let i = 0; i < NR; i++) rInfo.push({ x: (rnd() - 0.5) * SPAN, z: (rnd() - 0.5) * SPAN, w: 5 + rnd() * 6, along: i % 2 === 0, a: rnd() * Math.PI });
  scene.add(roads);
  // خطوط سرعة حوالين الكاميرا
  const NS = o.reduce ? 24 : 50;
  const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22 }), NS);
  const sInfo = [];
  for (let i = 0; i < NS; i++) sInfo.push({ x: (rnd() - 0.5) * 150, y: (rnd() - 0.5) * 70, z: rnd() * 300 });
  scene.add(streaks);
  const wrap = (v, c) => ((v - c) % SPAN + SPAN * 1.5) % SPAN - SPAN / 2 + c;
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff, transparent: true, opacity: 0.5, depthWrite: false });
  const clouds = [];
  for (let i = 0; i < 24; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cloudMat);
    c.scale.set(40 + rnd() * 60, 12 + rnd() * 10, 30 + rnd() * 40);
    c.userData = { x: (rnd() - 0.5) * SPAN, z: (rnd() - 0.5) * SPAN, y: 520 + rnd() * 380 };
    scene.add(c); clouds.push(c);
  }
  const plane = buildPlane(); scene.add(plane);
  const gateMeshes = [];
  const gateGeo = new THREE.TorusGeometry(1, 0.035, 10, 40);
  if (o.route) {
    for (const g of o.route.gates) {
      const grp = new THREE.Group();
      const m = new THREE.Mesh(gateGeo, new THREE.MeshBasicMaterial({ color: 0x3aa0ff, fog: false, depthTest: false, depthWrite: false }));
      m.renderOrder = 12;
      const halo = new THREE.Mesh(gateGeo, new THREE.MeshBasicMaterial({ color: 0x3aa0ff, fog: false, depthTest: false, depthWrite: false, transparent: true, opacity: 0.16 }));
      halo.renderOrder = 11; halo.scale.setScalar(1.1); halo.position.z = -0.5;
      m.scale.setScalar(g.r); grp.add(halo, m);
      grp.position.set(g.x, g.y, g.z); scene.add(grp);
      m.userData.halo = halo; gateMeshes.push(m);
    }
    const rw = o.route.runway;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(70, 1.5, 900), mat(0x3a4250)); slab.position.set(rw.x, 0.8, rw.z); scene.add(slab);
    for (let k = -4; k <= 4; k++) { const st = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 40), mat(0xf5f5f5)); st.position.set(rw.x, 1.7, rw.z + k * 100); scene.add(st); }
    const beacon = new THREE.Mesh(gateGeo, new THREE.MeshBasicMaterial({ color: 0x43d17c, fog: false })); beacon.scale.setScalar(rw.r * 0.5); beacon.position.set(rw.x, 60, rw.z + 450); scene.add(beacon); gateMeshes.push(beacon);
  }
  const server = { x: 0, y: 90, z: 0, yaw: 0, speed: 100, at: performance.now(), gate: 0, landed: '', auto: true };

  const f = createFlight({ minSpeed: 55, maxSpeed: 150, agility: 1 });
  const input = { x: 0, y: 0, throttle: 0.5 };
  if (o.start) { f.x = o.start.x; f.y = o.start.y; f.z = o.start.z; f.yaw = o.start.yaw || 0; f.speed = o.start.speed || 100; f.throttle = o.start.throttle == null ? 0.5 : o.start.throttle; input.throttle = f.throttle; }
  let lowQ = false, slow = 0, lastReport = 0, prevYaw = f.yaw;
  const camPos = new THREE.Vector3(), target = new THREE.Vector3(), look = new THREE.Vector3();
  let first = true, last = performance.now(), raf = 0, frames = 0, fpsAt = last, disposed = false, stormy = false;

  function resize() {
    const w = Math.max(200, container.clientWidth || 390), h = Math.max(200, container.clientHeight || 600);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = window.ResizeObserver ? new ResizeObserver(resize) : null; if (ro) ro.observe(container); resize();

  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (o.pilot) {
      stepFlight(f, input, dt);
      if (o.onReport && now - lastReport >= 500) { lastReport = now; o.onReport({ x: f.x, y: f.y, z: f.z, yaw: f.yaw, speed: f.speed, throttle: f.throttle }); }
    } else {
      // الطيار الآلي أو طيار تاني: بنمشي ورا حالة السيرفر مع تقدير الحركة بين التحديثات
      const age = Math.min(1.4, (now - server.at) / 1000);
      const tx = server.x - Math.sin(server.yaw) * server.speed * age, tz = server.z - Math.cos(server.yaw) * server.speed * age;
      const k = 1 - Math.exp(-6 * dt);
      f.x += (tx - f.x) * k; f.z += (tz - f.z) * k; f.y += (server.y - f.y) * k; f.speed += (server.speed - f.speed) * k;
      let dy = server.yaw - f.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      f.yaw += dy * k; f.roll += (Math.max(-0.7, Math.min(0.7, -dy * 2.2)) - f.roll) * k;
      f.pitch += (Math.max(-0.4, Math.min(0.4, (server.y - f.y) / 120)) - f.pitch) * k;
    }
    if (!window.__gateDbg) { window.__gateDbg = 1;
      const gm0 = gateMeshes[0];
      if (gm0) console.log('GATEDBG', JSON.stringify({ gy: gm0.position.y, dist: +gm0.position.distanceTo(camera.position).toFixed(1), r: +gm0.scale.x.toFixed(1), near: camera.near, far: camera.far, fog: gm0.material.fog, vis: gm0.visible, order: gm0.renderOrder }));
    }
    for (let i = 0; i < gateMeshes.length; i++) {
      const gm = gateMeshes[i];
      const c = i < server.gate ? 0x43d17c : i === server.gate ? 0xffd24f : 0x3aa0ff;
      gm.material.color.setHex(c);
      if (gm.userData.halo) gm.userData.halo.material.color.setHex(c);
      // الحلقة عمرها ما تاخد أكتر من ٣٤٪ من ارتفاع الشاشة، عشان متبلعش اللوحة ولا كارت المهمة
      const grp = gm.parent;
      if (grp && o.route.gates[i]) {
        const base = o.route.gates[i].r;
        const d = grp.position.distanceTo(camera.position);
        const maxAng = 0.34 * 2 * Math.tan(camera.fov * Math.PI / 360);
        let want = base;
        if (d > 1 && (2 * want) / d > maxAng) want = (maxAng * d) / 2;
        grp.scale.setScalar(want / base);
      }
      if (i === server.gate) { gm.rotation.z += dt * 1.2; if (gm.userData.halo) gm.userData.halo.rotation.z = gm.rotation.z; }
    }
    if (o.onHud && o.route) {
      const tgt = server.gate < o.route.gates.length ? o.route.gates[server.gate] : o.route.runway;
      const dx = tgt.x - f.x, dz = tgt.z - f.z;
      let rel = Math.atan2(-dx, -dz) - f.yaw; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
      o.onHud({ dist: Math.round(Math.hypot(dx, dz)), rel, dy: Math.round(tgt.y - f.y), runway: server.gate >= o.route.gates.length });
    }
    plane.position.set(f.x, f.y, f.z);
    plane.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
    if (plane.userData.fans) plane.userData.fans.forEach((fan) => { fan.rotation.z += dt * (26 + f.speed * 0.5); });
    const back = 15 + (f.speed - 55) * 0.04;
    target.set(f.x + Math.sin(f.yaw) * back, f.y + 8.8 - f.pitch * 2.4, f.z + Math.cos(f.yaw) * back);
    if (first) { camPos.copy(target); first = false; }
    camPos.lerp(target, 1 - Math.exp(-4.5 * dt));
    camera.position.copy(camPos);
    look.set(f.x - Math.sin(f.yaw) * 7, f.y + 0.6, f.z - Math.cos(f.yaw) * 7);
    camera.lookAt(look);
    camera.rotation.z += -f.roll * 0.12;
    camera.fov = 55 + (f.speed - 55) * 0.05; camera.updateProjectionMatrix();
    land.position.set(f.x, -0.2, f.z);
    sky.position.set(f.x, 0, f.z);
    fields.position.set(f.x, 0.12, f.z);
    for (let i = 0; i < NF; i++) {
      const q = fInfo[i];
      dummy.position.set(wrap(q.x, f.x), 0.12, wrap(q.z, f.z));
      dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(q.s, q.s, 1); dummy.updateMatrix();
      fields.setMatrixAt(i, dummy.matrix);
    }
    fields.instanceMatrix.needsUpdate = true;
    roads.position.set(f.x, 0.16, f.z);
    for (let i = 0; i < NR; i++) {
      const q = rInfo[i];
      dummy.position.set(wrap(q.x, f.x), 0.16, wrap(q.z, f.z));
      dummy.rotation.set(-Math.PI / 2, q.a, 0); dummy.scale.set(q.w, 900, 1); dummy.updateMatrix();
      roads.setMatrixAt(i, dummy.matrix);
    }
    roads.instanceMatrix.needsUpdate = true;
    const tnow = performance.now() * 0.001;
    for (let i = 0; i < NS; i++) {
      const q = sInfo[i];
      const zz = ((q.z + tnow * (55 + f.speed) * 1.6) % 300) - 150;
      dummy.position.set(f.x + q.x, f.y + q.y * 0.6, f.z + zz);
      dummy.rotation.set(0, f.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    streaks.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < N; i++) {
      const m = info[i];
      dummy.position.set(wrap(m.x, f.x), m.h / 2, wrap(m.z, f.z)); dummy.scale.set(m.s, m.h, m.s); dummy.updateMatrix(); marks.setMatrixAt(i, dummy.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
    for (const c of clouds) c.position.set(wrap(c.userData.x, f.x), c.userData.y, wrap(c.userData.z, f.z));
    renderer.render(scene, camera);
    window.__crewFlight = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: f.pitch, roll: f.roll, speed: f.speed };
    frames++;
    if (now - fpsAt >= 500) {
      const fps = Math.round(frames * 1000 / (now - fpsAt)); if (o.onFps) o.onFps(fps, lowQ); frames = 0; fpsAt = now;
      slow = fps < 30 ? slow + 1 : 0;
      if (!lowQ && slow >= 4) { setLow(); }
    }
    raf = requestAnimationFrame(frame);
  }
  function setLow() {
    lowQ = true; renderer.setPixelRatio(1); resize();
    marks.count = Math.floor(N / 2);
    clouds.forEach((c, i) => { c.visible = i % 2 === 0; });
    scene.fog.near = 250; scene.fog.far = 1100; camera.far = 1500; camera.updateProjectionMatrix();
    if (o.onQuality) o.onQuality('low');
  }
  raf = requestAnimationFrame(frame);

  return {
    setLow, isLow: () => lowQ,
    resync(fl) { if (fl) { f.x = fl.x; f.y = fl.y; f.z = fl.z; f.yaw = fl.yaw; } },
    setInput(x, y, thr) { input.x = x; input.y = y; if (thr != null) input.throttle = thr; },
    update(v) {
      if (v && v.flight) { Object.assign(server, { x: v.flight.x, y: v.flight.y, z: v.flight.z, yaw: v.flight.yaw, speed: v.flight.speed, gate: v.flight.gate, landed: v.flight.landed, auto: v.flight.auto, at: performance.now() }); }
      const evs = (v && v.events) || [];
      const s = evs.some((e) => e.kind === 'weather');
      if (s !== stormy) {
        stormy = s;
        const fogC = s ? storm : new THREE.Color(HAZE);
        scene.background.copy(s ? storm : clear);
        scene.fog.color.copy(fogC);
        skyMat.uniforms.bot.value.copy(fogC);
      }
    },
    flight: f,
    dispose() {
      disposed = true; if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect();
      scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) { (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => m.dispose()); } });
      renderer.dispose(); if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
