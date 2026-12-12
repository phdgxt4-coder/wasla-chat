// شوارع «توصيلية» ٣D — كل الأجسام مولّدة بالكود (low-poly) من نفس خريطة اللعبة.
// طبقة عرض بس: بتاخد عربية اللاعب والهدف من منطق اللعبة وترسمهم، ومش بتحسب فيزياء ولا نتيجة.
import * as THREE from '/vendor/three.module.js';

const C = {
  asphalt: 0x2b3440, asphaltLine: 0xd8c98a, sidewalk: 0x8d97a4, kerb: 0xb9c2cc,
  grass: 0x2f5b3d, wall: 0x2b3b52, wall2: 0x3a4a63, wall3: 0x4a3b52,
  roof: 0x1d2733, van: 0xf0f3f7, vanBox: 0x43d17c, glass: 0x9fd8ff,
  wheel: 0x141a22, lamp: 0xfff2b0, pickup: 0xffc857, drop: 0x43d17c,
};

const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
const basic = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, o || {}));

export function createStreet(container, world, opts) {
  const onFps = (opts && opts.onFps) || function () {};
  const reduce = !!(opts && opts.reduce);
  const size = () => ({
    w: Math.max(120, container.clientWidth || 320),
    h: Math.max(120, container.clientHeight || 400),
  });
  let { w: W, h: H } = size();

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(W, H, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd0f0);
  scene.fog = new THREE.Fog(0x9fd0f0, 320, 620);

  const camera = new THREE.PerspectiveCamera(62, W / H, 0.5, 900);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x51606e, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75);
  sun.position.set(120, 220, 90);
  scene.add(sun);

  const SPAN = world.roads.length ? world.roads[world.roads.length - 1] : 1500;
  const MAP = SPAN + 250;

  // الأرض
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP, MAP), lam(C.grass));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(SPAN / 2, -0.05, SPAN / 2);
  scene.add(ground);

  // الأسفلت + الخطوط
  const roadMat = lam(C.asphalt);
  const lineMat = basic(C.asphaltLine);
  const roadW = (opts && opts.road) || Math.max(40, (world.roads[1] - world.roads[0]) * 0.25);
  for (const r of world.roads) {
    const hRoad = new THREE.Mesh(new THREE.PlaneGeometry(MAP, roadW), roadMat);
    hRoad.rotation.x = -Math.PI / 2;
    hRoad.position.set(SPAN / 2, 0, r);
    scene.add(hRoad);
    const vRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadW, MAP), roadMat);
    vRoad.rotation.x = -Math.PI / 2;
    vRoad.position.set(r, 0.005, SPAN / 2);
    scene.add(vRoad);
    // خطوط متقطعة
    for (let t = 40; t < SPAN; t += 90) {
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(34, 3), lineMat);
      hl.rotation.x = -Math.PI / 2;
      hl.position.set(t, 0.02, r);
      scene.add(hl);
      const vl = new THREE.Mesh(new THREE.PlaneGeometry(3, 34), lineMat);
      vl.rotation.x = -Math.PI / 2;
      vl.position.set(r, 0.02, t);
      scene.add(vl);
    }
  }

  // الأرصفة والعمارات
  const wallMats = [lam(C.wall), lam(C.wall2), lam(C.wall3)];
  for (const b of world.buildings) {
    const hgt = 34 + Math.round(b.tone * 90);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, hgt, b.h), wallMats[Math.floor(b.tone * 3) % 3]);
    mesh.position.set(b.x + b.w / 2, hgt / 2, b.y + b.h / 2);
    scene.add(mesh);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 3, 3, b.h + 3), lam(C.roof));
    roof.position.set(b.x + b.w / 2, hgt + 1.5, b.y + b.h / 2);
    scene.add(roof);
    // نوافذ مضيئة على وش واحد (اقتصاد في الأجسام)
    const win = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(6, b.w - 12), Math.max(6, hgt - 20)), basic(0x8fd6ff, { transparent: true, opacity: 0.18 }));
    win.position.set(b.x + b.w / 2, hgt / 2, b.y - 0.6);
    win.rotation.y = Math.PI;
    scene.add(win);
  }

  // عربية التوصيل
  const van = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(34, 16, 22), lam(C.van)); body.position.y = 12; van.add(body);
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(20, 18, 22), lam(C.vanBox)); cargo.position.set(-8, 20, 0); van.add(cargo);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(12, 12, 20), lam(C.van)); cabin.position.set(12, 18, 0); van.add(cabin);
  const wind = new THREE.Mesh(new THREE.BoxGeometry(2, 8, 16), basic(C.glass)); wind.position.set(18.2, 20, 0); van.add(wind);
  const wheelGeo = new THREE.CylinderGeometry(7, 7, 5, 10);
  [[-10, 12], [12, 12], [-10, -12], [12, -12]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(wheelGeo, lam(C.wheel));
    w.rotation.x = Math.PI / 2;
    w.position.set(wx, 7, wz);
    van.add(w);
  });
  const head = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 4), basic(C.lamp)); head.position.set(19, 12, 6); van.add(head);
  const head2 = head.clone(); head2.position.z = -6; van.add(head2);
  van.scale.setScalar(0.5);
  scene.add(van);

  // علامة الهدف: شعاع + حلقة
  const marker = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(14, 20, 90, 12, 1, true), basic(C.pickup, { transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
  beam.position.y = 45;
  marker.add(beam);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(20, 2.6, 6, 20), basic(C.pickup));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 1.5;
  marker.add(ring);
  scene.add(marker);

  let raf = 0, disposed = false, frames = 0, fpsAt = performance.now(), last = performance.now(), fps = 0;
  let camPos = new THREE.Vector3(0, 60, 0);
  let shake = 0, targetKind = 'pickup', camReady = false, dbgTick = 0;

  function update(car, target, info) {
    if (!car) return;
    const a = car.a || 0;
    van.position.set(car.x, 0, car.y);
    van.rotation.y = -a;
    if (target) {
      marker.position.set(target.x, 0, target.y);
      marker.visible = true;
      if (target.kind !== targetKind) {
        targetKind = target.kind;
        const col = target.kind === 'pickup' ? C.pickup : C.drop;
        beam.material.color.setHex(col);
        ring.material.color.setHex(col);
      }
    } else marker.visible = false;
    if (info && info.crash) shake = 1;
  }

  function frame(now) {
    if (disposed) return;
    const car = van.position;
    const a = van.rotation.y;
    const back = 80, up = 38;
    const fx = Math.cos(a), fz = Math.sin(a);
    const desired = new THREE.Vector3(car.x - fx * back, up, car.z - fz * back);
    if (!camReady) { camPos.copy(desired); camReady = true; }
    const k = reduce ? 1 : 0.18;
    camPos.lerp(desired, k);
    if (!reduce && shake > 0.01) {
      camPos.x += (Math.random() - 0.5) * 6 * shake;
      camPos.z += (Math.random() - 0.5) * 6 * shake;
      shake *= 0.9;
    }
    camera.position.copy(camPos);
    camera.lookAt(car.x + fx * 115, 9, car.z + fz * 115);

    if (!reduce && marker.visible) {
      ring.rotation.z = now / 600;
      const s = 1 + Math.sin(now / 380) * 0.06;
      ring.scale.set(s, s, s);
    }
    renderer.render(scene, camera);
    if (!dbgTick || now - dbgTick > 400) {
      dbgTick = now;
      try {
        container.dataset.dbg = 'cam=' + camPos.toArray().map(Math.round).join(',') +
          ' van=' + van.position.toArray().map(Math.round).join(',') +
          ' sc=' + van.scale.x + ' back=' + back + ' up=' + up + ' asp=' + camera.aspect.toFixed(2) +
          ' fov=' + camera.fov + ' n=' + scene.children.length;
      } catch (e) {}
    }

    frames++;
    if (now - fpsAt >= 500) {
      fps = Math.round((frames * 1000) / (now - fpsAt));
      frames = 0; fpsAt = now;
      onFps(fps);
    }
    raf = requestAnimationFrame(frame);
  }

  // أول لقطة كاميرا جوه العربية
  camPos.set(0, 52, 78);
  if (reduce) { renderer.render(scene, camera); onFps(0); }
  else raf = requestAnimationFrame(frame);

  function resize() {
    const s = size();
    W = s.w; H = s.h;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    if (reduce) renderer.render(scene, camera);
  }
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }

  return {
    update,
    fps: () => fps,
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
