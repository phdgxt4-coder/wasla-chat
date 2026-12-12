// كابينة «رحلة وصلة» ٣D — كل الأجسام مولّدة بالكود (low-poly) ومفيش أي أصل خارجي.
// المشهد full-bleed ورا واجهة شفافة. الملف طبقة عرض بس: بياخد حالة السيرفر ويرسمها.
import * as THREE from '/vendor/three.module.js';

const C = {
  wallTop: 0xf2f7fc, wall: 0xe3edf8, band: 0x2f6fb0, bandDark: 0x1d4f86,
  carpet: 0x274a76, carpetLine: 0x3d6796, ceiling: 0xf7fbff,
  bin: 0xeef4fb, binEdge: 0x2f6fb0,
  seat: 0x2f6fb0, seatDark: 0x1b3f66, seatTrim: 0xf2f7fc,
  skin: 0xf1c9a5, skin2: 0xd9a877, skin3: 0xa9744c,
  captain: 0x1c3f6e, captainTrim: 0xe8c34a,
  engineer: 0xe07b2a, engineerHat: 0xf2b53c,
  attendant: 0x1f8f7a, attendantTrim: 0xf2f7fc,
  panel: 0x172433, panelFace: 0x1e3048, panelEdge: 0x3d6ea8,
  dial: 0x0b1420, ok: 0x3ddc84, info: 0x5aa9ff, warn: 0xffc857, bad: 0xff4d4d,
  curtain: 0x4b8ad0, bag1: 0xd94f4f, bag2: 0x2f6fb0, bag3: 0xe8c34a,
};

const lam = (color, opts) => new THREE.MeshLambertMaterial(Object.assign({ color }, opts || {}));
const basic = (color) => new THREE.MeshBasicMaterial({ color });

function box(w, h, d, color, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat || lam(color));
}
function cyl(rt, rb, h, seg, color) {
  return new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 10), lam(color));
}
function sph(r, color, seg) {
  return new THREE.Mesh(new THREE.SphereGeometry(r, seg || 12, (seg || 12) - 2), lam(color));
}

function makePerson(uniform, trim, skin, hatColor, seated) {
  const g = new THREE.Group();
  const torso = box(0.36, 0.5, 0.26, uniform); torso.position.y = 0.44; g.add(torso);
  const trimStrip = box(0.37, 0.08, 0.27, trim); trimStrip.position.y = 0.6; g.add(trimStrip);
  const head = sph(0.14, skin, 10); head.position.y = 0.82; g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x2a2118));
  hair.position.y = 0.83; g.add(hair);
  if (hatColor) {
    const hat = box(0.3, 0.08, 0.28, hatColor); hat.position.y = 0.95; g.add(hat);
    const brim = box(0.34, 0.03, 0.12, hatColor); brim.position.set(0, 0.92, -0.16); g.add(brim);
  }
  const armL = box(0.1, 0.36, 0.11, uniform); armL.position.set(-0.24, 0.44, 0); g.add(armL);
  const armR = box(0.1, 0.36, 0.11, uniform); armR.position.set(0.24, 0.44, 0); g.add(armR);
  const legColor = 0x233246;
  const legL = box(0.13, 0.36, 0.13, legColor); legL.position.set(-0.09, 0.16, 0); g.add(legL);
  const legR = box(0.13, 0.36, 0.13, legColor); legR.position.set(0.09, 0.16, 0); g.add(legR);
  if (seated) { legL.rotation.x = -Math.PI / 2; legL.position.set(-0.09, 0.3, -0.18); legR.rotation.x = -Math.PI / 2; legR.position.set(0.09, 0.3, -0.18); }
  g.userData = { armL, armR, head, hair };
  return g;
}

function skyTexture(weather) {
  const cv = document.createElement('canvas');
  cv.width = 96; cv.height = 96;
  const g = cv.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 96);
  if (weather) { grad.addColorStop(0, '#2c3d5c'); grad.addColorStop(1, '#0f1725'); }
  else { grad.addColorStop(0, '#4aa8f0'); grad.addColorStop(.55, '#a8d8ff'); grad.addColorStop(1, '#eef8ff'); }
  g.fillStyle = grad; g.fillRect(0, 0, 96, 96);
  if (!weather) {
    g.fillStyle = 'rgba(255,255,255,.9)';
    [[26, 62, 12], [40, 66, 15], [54, 64, 11]].forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = 'rgba(255,255,255,.5)'; g.beginPath(); g.arc(70, 30, 9, 0, Math.PI * 2); g.fill();
  } else {
    g.strokeStyle = 'rgba(190,215,255,.85)'; g.lineWidth = 2;
    for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo(i * 6, (i * 13) % 96); g.lineTo(i * 6 - 5, ((i * 13) % 96) + 12); g.stroke(); }
  }
  const tex = new THREE.CanvasTexture(cv);
  return tex;
}

export function createCabin(container, opts) {
  const reduce = !!(opts && opts.reduce);
  const onFps = (opts && opts.onFps) || function () {};

  const size = () => ({
    w: Math.max(200, container.clientWidth || window.innerWidth || 360),
    h: Math.max(200, container.clientHeight || window.innerHeight || 600),
  });
  let { w: W, h: H } = size();

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(W, H, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8ecbf7);
  const camera = new THREE.PerspectiveCamera(82, W / H, 0.08, 70);
  const camBase = new THREE.Vector3(0, 1.98, 2.7);
  camera.position.copy(camBase);
  camera.lookAt(0, 1.34, -2.2);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x6f8bab, 1.35));
  scene.add(new THREE.AmbientLight(0xffffff, 0.38));
  const dir = new THREE.DirectionalLight(0xffffff, 0.85); dir.position.set(-2.5, 4.5, 2.5);
  dir.castShadow = true; dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.camera.left = -3; dir.shadow.camera.right = 3;
  dir.shadow.camera.top = 3; dir.shadow.camera.bottom = -3;
  dir.shadow.camera.near = 0.5; dir.shadow.camera.far = 14;
  scene.add(dir);
  const warm = new THREE.PointLight(0xffd9a8, 0.55, 9, 2);
  warm.position.set(0, 1.95, -1.1);
  scene.add(warm);
  const fill = new THREE.DirectionalLight(0xdcecff, 0.35); fill.position.set(2.5, 2, -3); scene.add(fill);

  const cabin = new THREE.Group();
  scene.add(cabin);

  // ---- هيكل الكابينة ----
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(1.62, 1.62, 10.4, 20, 1, true, Math.PI * 0.1, Math.PI * 1.8),
    new THREE.MeshBasicMaterial({ color: C.wall, side: THREE.BackSide })
  );
  shell.rotation.x = Math.PI / 2; shell.position.set(0, 1.4, -0.8); cabin.add(shell);

  const prims = [];            // مجسمات بدائية بتتشال لما الـGLB يتحمّل
  // شريط أزرق على الحيطة + خط أبيض
  for (let side = -1; side <= 1; side += 2) {
    const band = box(0.06, 0.5, 9.6, C.band);
    band.position.set(side * 1.46, 1.02, -0.6); band.rotation.z = side * 0.06; cabin.add(band); prims.push(band);
    const line = box(0.05, 0.06, 9.6, C.seatTrim);
    line.position.set(side * 1.47, 1.3, -0.6); cabin.add(line); prims.push(line);
  }

  const floor = box(2.6, 0.14, 10.2, C.carpet); floor.position.set(0, 0.34, -0.8); cabin.add(floor); prims.push(floor);
  for (let i = 0; i < 7; i++) {
    const st = box(2.5, 0.012, 0.12, C.carpetLine); st.position.set(0, 0.42, 2.2 - i * 1.4); cabin.add(st); prims.push(st);
  }
  const aisle = box(0.95, 0.02, 9.8, 0x35608f); aisle.position.set(0, 0.43, -0.8); cabin.add(aisle); prims.push(aisle);

  // سقف + لمبات
  const ceil = box(2.7, 0.1, 10.2, C.ceiling); ceil.position.set(0, 2.86, -0.8); cabin.add(ceil);
  for (let i = 0; i < 5; i++) {
    const lamp = box(0.46, 0.05, 0.2, 0xfff8e2, basic(0xfff6d8));
    lamp.position.set(0, 2.8, 2.4 - i * 1.6); cabin.add(lamp);
  }

  // رفوف + كراتين
  for (let side = -1; side <= 1; side += 2) {
    const bin = box(0.46, 0.34, 5.4, C.bin); bin.position.set(side * 1.2, 2.32, -0.2); cabin.add(bin);
    const edge = box(0.48, 0.05, 5.4, C.binEdge); edge.position.set(side * 1.2, 2.14, -0.2); cabin.add(edge);
    for (let i = 0; i < 3; i++) {
      const bag = box(0.26, 0.2, 0.3, [C.bag1, C.bag2, C.bag3][i % 3]);
      bag.position.set(side * 1.2, 2.16, 1.6 - i * 1.7); cabin.add(bag);
    }
  }

  // شبابيك + ستائر
  const winMat = new THREE.MeshBasicMaterial({ map: skyTexture(false) });
  const curtains = [];
  const winPlanes = [];
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 4; i++) {
      const z = 1.9 - i * 1.5;
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.46), winMat);
      w.position.set(side * 1.34, 1.62, z);
      w.rotation.y = side * -Math.PI / 2.35;
      cabin.add(w); winPlanes.push({ m: w, side, z });
      const cur = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.62), lam(C.curtain, { side: THREE.DoubleSide }));
      cur.position.set(side * 1.3, 1.62, z - 0.42);
      cur.rotation.y = side * -Math.PI / 2.35;
      cabin.add(cur); prims.push(cur);
      curtains.push(cur);
    }
  }

  // ---- كراسي وركاب ----
  const passengers = [];
  const seatSpots = [];
  const shirt = [0xd94f4f, 0x2f6fb0, 0xe8c34a, 0x7a4fbf, 0x2f9e6b, 0xd97b2f];
  for (let side = -1; side <= 1; side += 2) {
    for (let row = 0; row < 3; row++) {
      const z = 0.9 - row * 1.35;
      const frame = box(0.66, 0.5, 0.66, C.seatDark); frame.position.set(side * 0.78, 0.62, z); cabin.add(frame); prims.push(frame); seatSpots.push({ x: side * 0.78, z });
      const cush = box(0.6, 0.16, 0.58, C.seat); cush.position.set(side * 0.78, 0.9, z); cabin.add(cush); prims.push(cush);
      const back = box(0.6, 0.52, 0.16, C.seat); back.position.set(side * 0.78, 1.14, z - 0.28); cabin.add(back); prims.push(back);
      const head = box(0.42, 0.14, 0.14, C.seatTrim); head.position.set(side * 0.78, 1.42, z - 0.3); cabin.add(head); prims.push(head);
      const p = makePerson(shirt[(row + (side > 0 ? 3 : 0)) % shirt.length], 0xffffff, row % 3 === 0 ? C.skin3 : (row % 2 ? C.skin2 : C.skin), null, true);
      p.position.set(side * 0.78, 0.86, z + 0.02);
      p.scale.setScalar(0.92);
      cabin.add(p);
      passengers.push(p);
    }
  }

  // ---- الطاقم ----
  const captain = makePerson(C.captain, C.captainTrim, C.skin, 0x16325a, true);
  captain.position.set(-0.62, 0.62, -2.35); captain.rotation.y = 0.25; cabin.add(captain);
  const engineer = makePerson(C.engineer, 0xf7f0e2, C.skin2, C.engineerHat, false);
  engineer.position.set(0.92, 0.5, -1.55); engineer.rotation.y = -0.75; cabin.add(engineer);
  const attendant = makePerson(C.attendant, C.attendantTrim, C.skin3, null, false);
  attendant.position.set(0.44, 0.5, 0.6); cabin.add(attendant);

  // ---- شخصيات حقيقية من كيت Kenney المتحرك (CC0) بدل المكعبات ----
  const mixers = [];
  import('/vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    import('/vendor/SkeletonUtils.js').then((SU) => {
      new GLTFLoader().load('/games/crew/models/person-a.glb', (g) => {
        try {
          const proto = g.scene;
          const sc = 0.278;                      // person-a: نفس طول person-c بعد المعايرة
          const clips = g.animations || [];
          const idle = clips.find((c) => /Armature\|Idle$/i.test(c.name)) || clips.find((c) => /idle/i.test(c.name)) || clips[0] || null;
          const sit = clips.find((c) => /SitIdle/i.test(c.name)) || clips.find((c) => /Sitting/i.test(c.name)) || idle;
          const place = (px, py, pz, ry, seated) => {
            const c2 = SU.clone(proto);
            c2.scale.setScalar(sc);
            c2.position.set(px, py, pz);
            c2.rotation.y = ry;
            c2.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
            cabin.add(c2);
            const clip = seated ? sit : idle;
            if (clip) {
              const mx = new THREE.AnimationMixer(c2);
              const act = mx.clipAction(clip);
              act.timeScale = seated ? 0.8 : 1;
              act.play();
              act.time = (px * 3 + pz) % Math.max(0.2, clip.duration || 1);
              mixers.push(mx);
            }
            return c2;
          };
          passengers.forEach((pp, i) => {
            pp.visible = false;
            const side = pp.position.x < 0 ? -1 : 1;
            place(pp.position.x, 0, pp.position.z + 0.06, Math.PI, true);
          });
          [captain, engineer, attendant].forEach((c3) => { c3.visible = false; });
          place(-0.78, 0, -1.95, Math.PI * 0.94, true);
          place(0.86, 0, -1.75, Math.PI * 1.22, false);
          place(0.44, 0, 0.6, Math.PI * 1.05, false);
          const badge = container.querySelector('.cr-fps');
          if (badge) badge.dataset.glb = 'ok:' + (g.animations || []).length;
        } catch (e) {
          const badge = container.querySelector('.cr-fps');
          if (badge) badge.dataset.glb = 'err:' + ((e && e.message) || e);
        }
      }, undefined, () => {
        const badge = container.querySelector('.cr-fps');
        if (badge) badge.dataset.glb = 'fetchfail';
      });
    }).catch((e) => { const b = container.querySelector('.cr-fps'); if (b) b.dataset.glb = 'su:' + (e && e.message); });
  }).catch((e) => { const b = container.querySelector('.cr-fps'); if (b) b.dataset.glb = 'gl:' + (e && e.message); });


  // ---- كابينة GLB (كرسي، حيطان، أرضية، رفوف): CC0 من Grab3D، بتتحمّل lazy وبتشيل المكعبات لما تجهز ----
  import('/vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const ld = (n) => new Promise((res, rej) => new GLTFLoader().load('/games/crew/models/cabin/' + n + '.glb', res, undefined, rej));
    Promise.all([ld('seat'), ld('wall'), ld('floor'), ld('locker')]).then(([seat, wall, flr, locker]) => {
      if (disposed) return;
      const meshOf = (g) => { let m = null; g.scene.traverse((o) => { if (o.isMesh && !m) m = o; }); return m; };
      const prep = (obj, shadow) => obj.traverse((o) => { if (o.isMesh) { o.castShadow = !!shadow; o.receiveShadow = true; if (o.material && o.material.map) o.material.map.anisotropy = 4; } });
      const glb = new THREE.Group(); cabin.add(glb);
      // كراسي: mesh واحد instanced (draw call واحد) على أماكن الركاب
      const sm = meshOf(seat);
      if (sm && seatSpots.length) {
        const inst = new THREE.InstancedMesh(sm.geometry, sm.material, seatSpots.length);
        const o3 = new THREE.Object3D();
        seatSpots.forEach((sp, i) => { o3.position.set(sp.x, 0.42, sp.z + 0.12); o3.rotation.set(0, Math.PI, 0); o3.scale.setScalar(1.0); o3.updateMatrix(); inst.setMatrixAt(i, o3.matrix); });
        inst.castShadow = true; inst.receiveShadow = true; glb.add(inst);
      }
      // أرضية: بلاطات instanced
      const fm = meshOf(flr);
      if (fm) {
        const tiles = []; for (let col = -1; col <= 1; col += 2) for (let r = 0; r < 8; r++) tiles.push([col * 0.65, 3.2 - r * 1.3]);
        const inst = new THREE.InstancedMesh(fm.geometry, fm.material, tiles.length);
        const o3 = new THREE.Object3D();
        tiles.forEach((t, i) => { o3.position.set(t[0], 0.36, t[1]); o3.rotation.set(0, 0, 0); o3.scale.set(0.65, 1, 0.65); o3.updateMatrix(); inst.setMatrixAt(i, o3.matrix); });
        inst.receiveShadow = true; glb.add(inst);
      }
      // حيطان: لوح على كل جنب (بنكرر نفس الـGLB)
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0; i < 6; i++) {
          const w = wall.scene.clone(true);
          w.scale.setScalar(0.85);
          w.position.set(side * 1.5, 0.4, 3.0 - i * 1.7);
          w.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
          prep(w, false); glb.add(w);
        }
      }
      // رفين رفوف (lockers) قدّام عند لوحة العدادات
      for (let side = -1; side <= 1; side += 2) {
        const l = locker.scene.clone(true); l.scale.setScalar(0.95);
        l.position.set(side * 1.12, 0.4, -2.05); l.rotation.y = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        prep(l, true); glb.add(l);
      }
      // شبابيك: إطار + السما ورا لوح الحيطة بين الصفوف
      winPlanes.forEach((wp) => { wp.m.position.x = wp.side * 1.36; wp.m.rotation.y = wp.side * -Math.PI / 2; wp.m.scale.set(1.05, 1.0, 1); wp.m.position.y = 1.62; });
      prims.forEach((o) => { o.visible = false; });
      // PBR: إضاءة محيط بسيطة + ظل ناعم (renderer.shadowMap PCFSoft مفعّل فوق)
      scene.environment = null;
      const gl = container.querySelector('.cr-fps'); if (gl) gl.dataset.cabin = 'glb';
    }).catch((e) => { const gl = container.querySelector('.cr-fps'); if (gl) gl.dataset.cabin = 'err:' + ((e && e.message) || e); });
  }).catch(() => {});

  // ---- لوحة العدادات (كبيرة وبارزة في مقدمة الكابينة) ----
  const panel = new THREE.Group();
  panel.position.set(0, 1.6, -2.5);
  panel.rotation.x = -0.08;
  cabin.add(panel);
  const board = box(3.0, 1.42, 0.12, C.panel); panel.add(board);
  const boardFace = box(2.9, 1.32, 0.02, C.panelFace); boardFace.position.z = 0.08; panel.add(boardFace);
  const topEdge = box(3.1, 0.08, 0.16, C.panelEdge); topEdge.position.y = 0.75; panel.add(topEdge);
  const botEdge = box(3.1, 0.08, 0.16, C.panelEdge); botEdge.position.y = -0.75; panel.add(botEdge);

  const dials = [];
  const DIALC = [C.ok, C.info, C.warn];
  for (let i = 0; i < 3; i++) {
    const x = -0.95 + i * 0.95;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 26),
      new THREE.MeshPhongMaterial({ color: DIALC[i], shininess: 90, specular: 0xffffff, emissive: DIALC[i], emissiveIntensity: 0.25 }));
    ring.position.set(x, 0.24, 0.12); panel.add(ring);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.375, 0.02, 6, 26),
      new THREE.MeshPhongMaterial({ color: 0xb9c6d6, shininess: 120, specular: 0xffffff }));
    bezel.position.set(x, 0.24, 0.125); panel.add(bezel);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.33, 24),
      new THREE.MeshPhongMaterial({ color: C.dial, shininess: 60, specular: 0x557799 }));
    face.position.set(x, 0.24, 0.11); panel.add(face);
    // منطقة الخطر (قوس أحمر آخر المؤشر)
    const danger = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.022, 4, 14, Math.PI * 0.42),
      new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    danger.position.set(x, 0.24, 0.118);
    danger.rotation.z = Math.PI * 0.75 - Math.PI * 0.42;
    panel.add(danger);
    // زجاج فوق العدّاد
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24),
      new THREE.MeshPhongMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.12, shininess: 140, specular: 0xffffff }));
    glass.position.set(x, 0.24, 0.135); panel.add(glass);
    // علامات
    for (let k = 0; k < 9; k++) {
      const tick = box(0.02, 0.07, 0.01, 0x9fb6cc);
      const a = Math.PI * 0.75 + (k / 8) * Math.PI * 1.5;
      tick.position.set(x + Math.cos(a) * 0.27, 0.24 + Math.sin(a) * 0.27, 0.125);
      tick.rotation.z = a - Math.PI / 2;
      panel.add(tick);
    }
    const needle = box(0.032, 0.26, 0.012, 0xffffff);
    needle.geometry.translate(0, 0.13, 0);
    needle.position.set(x, 0.24, 0.14);
    panel.add(needle);
    dials.push(needle);
  }

  const lamps = [];
  for (let i = 0; i < 4; i++) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.05), basic(0x24303d));
    lamp.position.set(-1.05 + i * 0.7, -0.42, 0.14);
    panel.add(lamp);
    lamps.push(lamp);
  }
  // شريط الخطر الأحمر
  const hazard = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 0.05),
    new THREE.MeshPhongMaterial({ color: 0x3a1620, emissive: 0x000000, shininess: 60 }));
  hazard.position.set(0, -0.62, 0.14);
  panel.add(hazard);
  const hazardLeds = [];
  for (let i = 0; i < 7; i++) {
    const led = new THREE.Mesh(new THREE.CircleGeometry(0.035, 10), basic(0x2a0d12));
    led.position.set(-1.05 + i * 0.35, -0.62, 0.17);
    panel.add(led); hazardLeds.push(led);
  }

  // شرارات
  const sparks = new THREE.Group();
  sparks.position.set(0.95, 1.05, -2.15);
  cabin.add(sparks);
  const sparkMeshes = [];
  for (let i = 0; i < 10; i++) {
    const s = sph(0.05, 0xff8a3d, 6); s.visible = false; sparks.add(s); sparkMeshes.push(s);
  }

  // ---- بروبس: باب، شاشات، حاجز ----
  const door = box(0.9, 1.9, 0.1, C.panelEdge); door.position.set(0.98, 1.3, -3.05); cabin.add(door);
  const doorWin = box(0.34, 0.5, 0.04, 0x1b2c3f); doorWin.position.set(0.98, 1.72, -3.12); cabin.add(doorWin);
  const handle = box(0.06, 0.22, 0.06, 0xc9d4e2); handle.position.set(0.6, 1.2, -3.12); cabin.add(handle);
  for (let side = -1; side <= 1; side += 2) {
    const scr = box(0.5, 0.34, 0.05, 0x101a26);
    scr.position.set(side * 1.12, 2.0, -2.2); scr.rotation.y = side * -0.5; cabin.add(scr);
    const scrGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.28),
      new THREE.MeshBasicMaterial({ color: side > 0 ? 0x2f8fd8 : 0x36b37e, transparent: true, opacity: 0.85 }));
    scrGlow.position.set(side * 1.12, 2.0, -2.17); scrGlow.rotation.y = side * -0.5; cabin.add(scrGlow);
  }
  const rail = box(0.08, 0.08, 6.2, C.binEdge); rail.position.set(0.62, 1.62, -0.6); cabin.add(rail);

  // ---- الحالة ----
  let raf = 0, frames = 0, fpsAt = performance.now(), last = performance.now(), disposed = false;
  let fpsShown = 0, weatherNow = false, danger = false, shake = 0;
  let view = { fuel: 100, integrity: 100, cabin: 100, events: [] };

  function applyView(v) {
    if (!v) return;
    view = v;
    const evs = v.events || [];
    const has = (k) => evs.some((e) => e.kind === k);
    const weather = has('weather');
    const turb = has('turbulence');
    if (weather !== weatherNow) {
      weatherNow = weather;
      winMat.map = skyTexture(weather);
      winMat.needsUpdate = true;
      scene.background = new THREE.Color(weather ? 0x3a4c66 : 0x8ecbf7);
    }
    const vals = [v.fuel || 0, v.integrity || 0, v.cabin || 0];
    for (let i = 0; i < 3; i++) {
      const pct = Math.max(0, Math.min(100, vals[i])) / 100;
      dials[i].rotation.z = Math.PI * 0.75 - pct * Math.PI * 1.5;
    }
    const on = [has('engine_fire') || has('bird'), has('fuel_leak'), has('hungry') || has('unruly'), weather || turb];
    for (let i = 0; i < 4; i++) lamps[i].material.color.setHex(on[i] ? C.bad : 0x24303d);
    danger = evs.some((e) => e.leftMs < 6000) || (v.integrity || 100) < 30;
    hazard.material.color.setHex(danger ? C.bad : 0x3a1620);
    if (hazardLeds.length) hazardLeds.forEach((l, i) => l.material.color.setHex(danger ? (i % 2 ? 0xff5a4a : 0xffd24f) : 0x2a0d12));
    shake = turb ? 1 : 0;
    const fire = has('engine_fire');
    sparkMeshes.forEach((s) => { s.visible = fire && !reduce; });
  }

  function frame(now) {
    if (disposed) return;
    const t = now / 1000;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduce) mixers.forEach((mx) => mx.update(dt));

    if (!reduce) {
      // كاميرا: ميلان مع الجو + اهتزاز مع المطبات + تنفّس خفيف
      const roll = (weatherNow ? Math.sin(t * 0.7) * 0.05 : Math.sin(t * 0.35) * 0.012);
      const jx = shake ? Math.sin(t * 26) * 0.03 : Math.sin(t * 1.3) * 0.006;
      const jy = shake ? Math.cos(t * 31) * 0.024 : Math.sin(t * 0.9) * 0.005;
      camera.position.set(camBase.x + jx, camBase.y + jy, camBase.z);
      camera.rotation.z = roll;
      camera.lookAt(0, 1.34 + jy * 0.4, -2.2);

      // الطاقم والركاب
      if (!attendant.visible) { /* الشخصية الـGLB ماخدة مكانها */ } else attendant.position.z = 0.7 + Math.sin(t * 0.55) * 1.35;
      attendant.position.x = 0.44 + Math.sin(t * 0.55 + 1.1) * 0.08;
      attendant.position.y = 0.5 + Math.abs(Math.sin(t * 2.9)) * 0.035;
      attendant.rotation.y = Math.sin(t * 0.55) * 0.45;
      captain.userData.armR.rotation.x = Math.sin(t * 1.7) * 0.28;
      engineer.rotation.y = -0.75 + Math.sin(t * 2.1) * 0.16;
      engineer.userData.armL.rotation.x = -0.3 + Math.sin(t * 3.1) * 0.5;
      // راكب بيقف ويرجع يقعد
      const p0 = passengers[1];
      const cyc = (Math.sin(t * 0.45) + 1) / 2;
      p0.position.y = 0.86 + Math.max(0, cyc - 0.72) * 1.1;
      passengers.forEach((p, i) => {
        if (p === p0) return;
        p.rotation.y = Math.sin(t * 0.8 + i) * 0.09;
        p.userData.head.rotation.y = Math.sin(t * 0.6 + i * 1.7) * 0.3;
      });
      sparkMeshes.forEach((s, i) => {
        if (!s.visible) return;
        const ph = (now / 600 + i * 0.13) % 1;
        s.position.set(Math.sin(ph * 13) * 0.2, 0.1 + ph * 0.5, Math.cos(ph * 9) * 0.18);
        s.scale.setScalar(0.6 + ph * 1.3);
      });
      if (danger) {
        const k = 0.5 + 0.5 * Math.sin(now / 170);
        hazard.material.color.setRGB(0.85, 0.16 + 0.1 * k, 0.2);
      }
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
  raf = requestAnimationFrame(frame);

  function resize() {
    const s = size();
    W = s.w; H = s.h;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.filmOffset = W > H && H <= 600 ? camera.getFilmWidth() * 0.15 : 0;
    camera.updateProjectionMatrix();
  }
  resize();
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }

  return {
    update: applyView,
    fps: () => fpsShown,
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) { const m = o.material; if (m.map) m.map.dispose(); m.dispose(); }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
