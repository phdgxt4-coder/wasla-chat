// منظر الطيران من برّه (٣D): سما وبحر وطيارة وكاميرا وراها. عرض بس، ومفيش حساب نتيجة هنا.
import * as THREE from '/vendor/three.module.js';
import { createFlight, stepFlight } from '/games/crew/flight.js?v=1';

const mat = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, o || {}));

function buildPlane() {
  const g = new THREE.Group();
  const body = mat(0x2f8fd8), white = mat(0xf2f4f8), dark = mat(0x2b333d);
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.2, 16, 12), white); fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.7, 4, 12), body); nose.rotation.x = -Math.PI / 2; nose.position.z = -10; g.add(nose);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(26, 0.55, 4.6), body); wing.position.set(0, -0.3, -0.6); g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(9, 0.4, 2.6), body); tail.position.set(0, 0.3, 7.2); g.add(tail);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4, 2.8), body); fin.position.set(0, 2.2, 7.2); g.add(fin);
  const cock = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), mat(0x9fd4ff)); cock.scale.set(1, 0.8, 1.7); cock.position.set(0, 1.3, -3.4); g.add(cock);
  const prop = new THREE.Group(); prop.position.z = -12.2; prop.add(new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 0.3), dark)); g.add(prop);
  g.userData.prop = prop;
  return g;
}

export function createSky(container, opts) {
  const o = Object.assign({ reduce: false, onFps: null }, opts || {});
  const renderer = new THREE.WebGLRenderer({ antialias: !o.reduce, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, o.reduce ? 1 : 1.5));
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const clear = new THREE.Color(0x8ec9f2), storm = new THREE.Color(0x4a5a72);
  scene.background = clear.clone();
  scene.fog = new THREE.Fog(0xbfe0f5, 420, 1700);
  const camera = new THREE.PerspectiveCamera(62, 1, 1, 3200);
  scene.add(new THREE.HemisphereLight(0xdff0ff, 0x4d6b55, 0.95));
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.0); sun.position.set(-300, 500, 200); scene.add(sun);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000), mat(0x2f86c9, { flatShading: false }));
  sea.rotation.x = -Math.PI / 2; scene.add(sea);

  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const N = o.reduce ? 120 : 240, SPAN = 2600;
  const marks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), N);
  const info = [], dummy = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < N; i++) {
    info.push({ x: (rnd() - 0.5) * SPAN, z: (rnd() - 0.5) * SPAN, s: 14 + rnd() * 40, h: 6 + rnd() * 52 });
    col.setHSL(0.08 + rnd() * 0.5, 0.35, 0.55 + rnd() * 0.2); marks.setColorAt(i, col);
  }
  scene.add(marks);
  const wrap = (v, c) => ((v - c) % SPAN + SPAN * 1.5) % SPAN - SPAN / 2 + c;
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  const clouds = [];
  for (let i = 0; i < 24; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), cloudMat);
    c.scale.set(40 + rnd() * 60, 12 + rnd() * 10, 30 + rnd() * 40);
    c.userData = { x: (rnd() - 0.5) * SPAN, z: (rnd() - 0.5) * SPAN, y: 170 + rnd() * 200 };
    scene.add(c); clouds.push(c);
  }
  const plane = buildPlane(); scene.add(plane);

  const f = createFlight({ minSpeed: 55, maxSpeed: 150, agility: 1 });
  const input = { x: 0, y: 0, throttle: 0.5 };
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
    stepFlight(f, input, dt);
    plane.position.set(f.x, f.y, f.z);
    plane.rotation.set(f.pitch, f.yaw, f.roll, 'YXZ');
    plane.userData.prop.rotation.z += dt * (20 + f.speed * 0.4);
    const back = 34 + (f.speed - 55) * 0.14;
    target.set(f.x + Math.sin(f.yaw) * back, f.y + 10 - f.pitch * 6, f.z + Math.cos(f.yaw) * back);
    if (first) { camPos.copy(target); first = false; }
    camPos.lerp(target, 1 - Math.exp(-5 * dt));
    camera.position.copy(camPos);
    look.set(f.x - Math.sin(f.yaw) * 30, f.y + 2, f.z - Math.cos(f.yaw) * 30);
    camera.lookAt(look);
    camera.rotation.z += -f.roll * 0.2;
    camera.fov = 60 + (f.speed - 55) * 0.08; camera.updateProjectionMatrix();
    sea.position.set(f.x, 0, f.z);
    for (let i = 0; i < N; i++) {
      const m = info[i];
      dummy.position.set(wrap(m.x, f.x), m.h / 2, wrap(m.z, f.z)); dummy.scale.set(m.s, m.h, m.s); dummy.updateMatrix(); marks.setMatrixAt(i, dummy.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
    for (const c of clouds) c.position.set(wrap(c.userData.x, f.x), c.userData.y, wrap(c.userData.z, f.z));
    renderer.render(scene, camera);
    window.__crewFlight = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: f.pitch, roll: f.roll, speed: f.speed };
    frames++;
    if (now - fpsAt >= 500) { if (o.onFps) o.onFps(Math.round(frames * 1000 / (now - fpsAt))); frames = 0; fpsAt = now; }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    setInput(x, y, thr) { input.x = x; input.y = y; if (thr != null) input.throttle = thr; },
    update(v) {
      const evs = (v && v.events) || [];
      const s = evs.some((e) => e.kind === 'weather');
      if (s !== stormy) { stormy = s; scene.background.copy(s ? storm : clear); scene.fog.color.copy(s ? storm : new THREE.Color(0xbfe0f5)); }
    },
    flight: f,
    dispose() {
      disposed = true; if (raf) cancelAnimationFrame(raf); if (ro) ro.disconnect();
      scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) { (Array.isArray(n.material) ? n.material : [n.material]).forEach((m) => m.dispose()); } });
      renderer.dispose(); if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
