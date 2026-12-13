// محاكي الطيران — كابينة بمشي حر: منظور ثالث قريب بيتبع اللاعب ويميل معاه.
// (اتصحّح بعد مواصفة وي بلاي v2: مش إيزومتريك ثابت — كاميرا تالتة قريبة، بتتقهقر لفوق في الممرات.)
// السيرفر لسه هو اللي بيحكم على النتيجة: المشهد بيبعت فعل للـcrew.js واللي بدوره بينادي الـAPI.
import * as THREE from '/vendor/three.module.js';
import { GLTFLoader } from '/vendor/GLTFLoader.js';
import { clone as skClone } from '/vendor/SkeletonUtils.js';
import { mergeGeometries } from '/vendor/BufferGeometryUtils.js';

const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;

// أبعاد الكابينة (متر). المحور Z طول الكابينة: - أمام (القمرة) و+ مؤخرة.
const CAB = { hw: 1.20, z0: -4.70, z1: 4.70, h: 2.30 };
const ROWS = [3.15, 2.20, 1.25, 0.30, -0.65, -1.60];
const SEAT_X = [0.52, 0.98];
const AISLE = 0.30;
const GALLEY_Z = -1.95;          // بداية منطقة الجاليه الأمامية
const CABINET = { x: -1.02, z: -2.55 };

function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function carpetTex() {
  const [c, g] = canvas2d(128, 128);
  g.fillStyle = '#1b3557'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = i % 3 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)';
    g.fillRect((i * 37) % 128, (i * 53) % 128, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function aisleTex() {
  const [c, g] = canvas2d(64, 64);
  g.fillStyle = '#2a4f7d'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,.07)';
  for (let i = 0; i < 8; i++) g.fillRect(0, i * 8, 64, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function wallTex() {
  const [c, g] = canvas2d(256, 256);
  g.fillStyle = '#cddcec'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 4; i++) g.fillRect(0, i * 64, 256, 2);
  g.fillStyle = 'rgba(120,150,180,.18)';
  for (let i = 0; i < 4; i++) g.fillRect(0, i * 64 + 60, 256, 3);
  g.fillStyle = '#2f6fb0'; g.fillRect(0, 226, 256, 10);
  g.fillStyle = 'rgba(47,111,176,.22)'; g.fillRect(0, 212, 256, 6);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(4, 1);
  return t;
}

function signsTex() {
  const [c, g] = canvas2d(512, 128);
  g.fillStyle = '#d3e2f0'; g.fillRect(0, 0, 512, 128);
  // لوحات إعلانات + أرقام صفوف على طول الحيطة
  const posters = [
    ['#2f6fb0', '#ffffff', 'WASLA'],
    ['#e8c34a', '#1b2a3a', 'SKY'],
    ['#2f9e6b', '#ffffff', 'TRIP'],
    ['#c62828', '#ffffff', 'SAFE'],
  ];
  for (let i = 0; i < 4; i++) {
    const x = 18 + i * 128;
    g.fillStyle = posters[i][0];
    g.fillRect(x, 26, 92, 62);
    g.fillStyle = posters[i][1];
    g.font = 'bold 20px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(posters[i][2], x + 46, 57);
    g.fillStyle = '#5b7794';
    g.font = 'bold 15px system-ui, sans-serif';
    g.fillText(String(3 + i * 2) + ' · ' + String(4 + i * 2), x + 46, 104);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function skyTex() {
  const [c, g] = canvas2d(256, 128);
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#2f7fd0'); grad.addColorStop(.55, '#8fc9f5'); grad.addColorStop(1, '#dff1ff');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 128);
  g.fillStyle = 'rgba(255,255,255,.92)';
  [[30, 82, 16], [52, 88, 20], [74, 84, 14], [150, 40, 13], [170, 45, 17], [190, 42, 12], [232, 96, 15]].forEach(([x, y, r]) => {
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

function hazardTex() {
  const [c, g] = canvas2d(64, 16);
  g.fillStyle = '#f2c231'; g.fillRect(0, 0, 64, 16);
  g.fillStyle = '#1a1a1a';
  for (let i = -1; i < 8; i++) { g.beginPath(); g.moveTo(i * 10, 16); g.lineTo(i * 10 + 6, 16); g.lineTo(i * 10 + 14, 0); g.lineTo(i * 10 + 8, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function iconTex(kind) {
  const [c, g] = canvas2d(64, 64);
  g.fillStyle = 'rgba(10,18,28,.86)';
  g.beginPath(); g.arc(32, 32, 29, 0, TAU); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.stroke();
  g.fillStyle = kind === 'warn' ? '#ff6b5a' : '#ffffff';
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 4; g.lineCap = 'round';
  if (kind === 'food') {
    g.beginPath(); g.arc(32, 30, 13, Math.PI, TAU); g.fill();
    g.fillRect(17, 32, 30, 4);
  } else if (kind === 'drink') {
    g.beginPath(); g.moveTo(22, 20); g.lineTo(42, 20); g.lineTo(39, 46); g.lineTo(25, 46); g.closePath(); g.fill();
  } else if (kind === 'blanket') {
    g.fillRect(18, 22, 28, 22);
    g.fillStyle = 'rgba(10,18,28,.86)'; g.fillRect(22, 30, 20, 3);
  } else if (kind === 'help') {
    g.beginPath(); g.arc(32, 26, 7, 0, TAU); g.fill();
    g.fillRect(28, 34, 8, 16);
  } else if (kind === 'fire') {
    g.beginPath(); g.moveTo(32, 12); g.quadraticCurveTo(48, 30, 42, 44); g.quadraticCurveTo(36, 54, 32, 54);
    g.quadraticCurveTo(28, 54, 22, 44); g.quadraticCurveTo(16, 30, 32, 12); g.fill();
  } else {
    g.beginPath(); g.moveTo(32, 14); g.lineTo(46, 34); g.lineTo(32, 50); g.lineTo(18, 34); g.closePath(); g.fill();
  }
  return new THREE.CanvasTexture(c);
}

// فقاعة طلب الراكب: شكل فقاعة كلام + أيقونة العنصر + اسمه
const BUBBLE_CACHE = {};
function bubbleTex(item) {
  if (BUBBLE_CACHE[item]) return BUBBLE_CACHE[item];
  const [c, g] = canvas2d(160, 200);
  const r = 26;
  g.fillStyle = '#ffffff';
  g.strokeStyle = '#2f6fb0';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(r, 8); g.lineTo(160 - r, 8); g.quadraticCurveTo(152, 8, 152, 8 + r);
  g.lineTo(152, 132 - r); g.quadraticCurveTo(152, 132, 152 - r, 132);
  g.lineTo(96, 132); g.lineTo(80, 168); g.lineTo(66, 132);
  g.lineTo(r, 132); g.quadraticCurveTo(8, 132, 8, 132 - r);
  g.lineTo(8, 8 + r); g.quadraticCurveTo(8, 8, r, 8);
  g.closePath(); g.fill(); g.stroke();
  const IC = { food: ['#e8892b', 'برجر'], drink: ['#2f8fd8', 'مشروب'], blanket: ['#7a4fbf', 'بطانية'], help: ['#c62828', 'مساعدة'] };
  const [col, label] = IC[item] || IC.help;
  g.fillStyle = col;
  g.beginPath(); g.arc(80, 66, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  if (item === 'food') {
    g.beginPath(); g.arc(80, 62, 20, Math.PI, 0); g.fill();
    g.fillRect(60, 64, 40, 6);
    g.fillRect(64, 74, 32, 5);
  } else if (item === 'drink') {
    g.beginPath(); g.moveTo(64, 46); g.lineTo(96, 46); g.lineTo(90, 86); g.lineTo(70, 86); g.closePath(); g.fill();
    g.fillRect(94, 42, 5, 26);
  } else if (item === 'blanket') {
    g.fillRect(60, 50, 40, 30);
    g.fillStyle = col; g.fillRect(64, 60, 32, 4); g.fillRect(64, 68, 32, 4);
  } else {
    g.beginPath(); g.arc(80, 56, 11, 0, Math.PI * 2); g.fill();
    g.fillRect(72, 70, 16, 24);
  }
  g.fillStyle = '#12202e';
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, 80, 112);
  const t = new THREE.CanvasTexture(c);
  BUBBLE_CACHE[item] = t;
  return t;
}

function flameTex() {
  const [c, g] = canvas2d(64, 64);
  const grad = g.createRadialGradient(32, 40, 2, 32, 40, 30);
  grad.addColorStop(0, 'rgba(255,246,200,.95)');
  grad.addColorStop(.35, 'rgba(255,170,40,.85)');
  grad.addColorStop(.7, 'rgba(230,60,20,.45)');
  grad.addColorStop(1, 'rgba(180,20,0,0)');
  g.fillStyle = grad; g.beginPath(); g.arc(32, 40, 30, 0, TAU); g.fill();
  return new THREE.CanvasTexture(c);
}

function labelTex(text) {
  const [c, g] = canvas2d(256, 64);
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(text).width + 28);
  g.fillStyle = 'rgba(8,14,22,.78)';
  g.beginPath();
  const r = 16, x0 = (256 - w) / 2;
  g.moveTo(x0 + r, 8); g.lineTo(x0 + w - r, 8); g.quadraticCurveTo(x0 + w, 8, x0 + w, 8 + r);
  g.lineTo(x0 + w, 48 - r); g.quadraticCurveTo(x0 + w, 48, x0 + w - r, 48);
  g.lineTo(x0 + r, 48); g.quadraticCurveTo(x0, 48, x0, 48 - r);
  g.lineTo(x0, 8 + r); g.quadraticCurveTo(x0, 8, x0 + r, 8); g.fill();
  g.fillStyle = '#eaf4ff'; g.fillText(text, 128, 29);
  return new THREE.CanvasTexture(c);
}

export function createIso(container, opts) {
  const o = opts || {};
  const reduce = !!o.reduce;
  const onFps = o.onFps || function () {};
  const onAct = o.onAct || function () {};
  const onNear = o.onNear || function () {};

  const size = () => ({
    w: Math.max(240, container.clientWidth || window.innerWidth || 360),
    h: Math.max(320, container.clientHeight || window.innerHeight || 640),
  });
  let { w: W, h: H } = size();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setSize(W, H, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fd0f2);

  // ---- كاميرا تالتة قريبة (third-person follow) ----
  const camera = new THREE.PerspectiveCamera(58, W / H, 0.06, 60);
  let camYaw = Math.PI, camUp = 1.95, camBack = 4.1, roll = 0;
  const camLook = new THREE.Vector3(0, 0.9, 0);
  const camPos = new THREE.Vector3(0, camUp, -2);
  function fit() {
    camera.aspect = W / H;
    camera.fov = W / H < 0.7 ? 60 : 54;
    camera.updateProjectionMatrix();
    renderer.setSize(W, H, false);
  }

  // ---- إضاءة ----
  scene.add(new THREE.HemisphereLight(0xdceeff, 0x2a3a4f, 1.15));
  const amb = new THREE.AmbientLight(0xffffff, 0.32); scene.add(amb);
  const key = new THREE.DirectionalLight(0xfff3dc, 1.05);
  key.position.set(4.2, 7.5, 3.0);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.left = -3.4; key.shadow.camera.right = 3.4;
  key.shadow.camera.top = 6.0; key.shadow.camera.bottom = -6.0;
  key.shadow.camera.near = 1; key.shadow.camera.far = 22;
  key.shadow.bias = -0.0012; key.shadow.radius = 2.2;
  scene.add(key); scene.add(key.target);
  const warm = new THREE.PointLight(0xffd9a8, 12, 9, 2);
  warm.position.set(0, 2.0, 0.4); scene.add(warm);
  const fireLight = new THREE.PointLight(0xff5a1e, 0, 6, 2);
  fireLight.position.set(0, 0.8, -3.2); scene.add(fireLight);

  const world = new THREE.Group(); scene.add(world);
  const lamp = (c, p) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, p || {}));
  const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const M = {
    wall: new THREE.MeshLambertMaterial({ map: wallTex() }),
    wallDark: lamp(0xc3d3e4), trim: lamp(0x2f6fb0),
    bin: lamp(0xd7e4f2), binEdge: lamp(0x2f6fb0), metal: lamp(0xb9c6d4),
    floor: new THREE.MeshLambertMaterial({ map: carpetTex() }),
    aisle: new THREE.MeshLambertMaterial({ map: aisleTex() }),
    hazard: new THREE.MeshLambertMaterial({ map: hazardTex() }),
    ceil: lamp(0xf7fbff),
  };
  M.floor.map.repeat.set(3, 8); M.aisle.map.repeat.set(1, 10); M.hazard.map.repeat.set(4, 1);

  // ---- الأرضية ----
  const LEN = CAB.z1 - CAB.z0, CZ = (CAB.z0 + CAB.z1) / 2;
  const flr = new THREE.Mesh(new THREE.PlaneGeometry(CAB.hw * 2, LEN), M.floor);
  flr.rotation.x = -Math.PI / 2; flr.position.set(0, 0, CZ); flr.receiveShadow = true; world.add(flr);
  const aisle = new THREE.Mesh(new THREE.PlaneGeometry(AISLE * 2, LEN), M.aisle);
  aisle.rotation.x = -Math.PI / 2; aisle.position.set(0, 0.006, CZ); aisle.receiveShadow = true; world.add(aisle);

  // ---- الحيطة البعيدة: سما ورا فتحات الشبابيك + ألواح ----
  const sky = skyTex();
  const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(LEN, CAB.h), new THREE.MeshBasicMaterial({ map: sky }));
  skyPlane.rotation.y = Math.PI / 2; skyPlane.position.set(-CAB.hw - 0.10, CAB.h / 2, CZ); world.add(skyPlane);
  const WIN_Z = [2.62, 1.05, -0.52, -2.09];
  const WIN_W = 0.64, SILL = 0.96, HEAD = 1.70;
  const wx = -CAB.hw + 0.04;
  const seg = (y0, y1, z0, z1, mat) => {
    const b = box(0.09, y1 - y0, z1 - z0, mat || M.wall);
    b.position.set(wx, (y0 + y1) / 2, (z0 + z1) / 2); b.receiveShadow = true; world.add(b); return b;
  };
  seg(0, SILL, CAB.z0, CAB.z1);
  seg(HEAD, CAB.h, CAB.z0, CAB.z1);
  const marks = [];
  WIN_Z.slice().sort((a, b) => a - b).forEach((zc) => marks.push([zc - WIN_W / 2, zc + WIN_W / 2]));
  let prev = CAB.z0;
  marks.forEach(([a, b]) => { if (a > prev) seg(SILL, HEAD, prev, a); prev = b; });
  if (prev < CAB.z1) seg(SILL, HEAD, prev, CAB.z1);
  // إطار أزرق حوالين كل شباك + خط تحت الشبابيك
  marks.forEach(([a, b]) => {
    const fr = [[(b - a) + 0.06, 0.05, 0.06, 0, HEAD + 0.02, (a + b) / 2], [(b - a) + 0.06, 0.05, 0.06, 0, SILL - 0.02, (a + b) / 2]];
    fr.forEach(([w, h, d, x, y, z]) => {
      const m = box(0.10, h, d, M.trim);
      m.position.set(wx, y, z); world.add(m);
      const m2 = box(0.10, HEAD - SILL, 0.05, M.trim);
      m2.position.set(wx, (SILL + HEAD) / 2, a - 0.02); world.add(m2);
      const m3 = box(0.10, HEAD - SILL, 0.05, M.trim);
      m3.position.set(wx, (SILL + HEAD) / 2, b + 0.02); world.add(m3);
    });
  });
  // رفوف فوقية على الحيطة البعيدة
  const bin = box(0.34, 0.30, LEN - 0.5, M.bin);
  bin.position.set(-CAB.hw + 0.20, 1.70, CZ); bin.castShadow = true; bin.receiveShadow = true; world.add(bin);
  const binEdge = box(0.36, 0.05, LEN - 0.5, M.binEdge);
  binEdge.position.set(-CAB.hw + 0.20, 1.53, CZ); world.add(binEdge);

  // ---- الحيطة القريبة: مقطوعة على ٢٦ سم عشان نشوف جوّه ----
  const nearW = box(0.09, 0.26, LEN, M.wallDark);
  nearW.position.set(CAB.hw + 0.02, 0.13, CZ); nearW.receiveShadow = true; world.add(nearW);
  const nearTop = box(0.10, 0.06, LEN, M.trim);
  nearTop.position.set(CAB.hw + 0.02, 0.29, CZ); world.add(nearTop);

  // ---- حواجز أمامية/خلفية ----
  const frontW = box(CAB.hw * 2 + 0.2, CAB.h, 0.1, M.wall);
  frontW.position.set(0, CAB.h / 2, CAB.z0 - 0.05); frontW.receiveShadow = true; world.add(frontW);
  const backW = box(CAB.hw * 2 + 0.2, CAB.h, 0.1, M.wall);
  backW.position.set(0, CAB.h / 2, CAB.z1 + 0.05); backW.receiveShadow = true; world.add(backW);
  const hz1 = box(CAB.hw * 2, 0.09, 0.02, M.hazard);
  hz1.position.set(0, 0.05, CAB.z0 + 0.01); world.add(hz1);
  const hz2 = box(CAB.hw * 2, 0.09, 0.02, M.hazard);
  hz2.position.set(0, 0.05, CAB.z1 - 0.01); world.add(hz2);

  // ---- جاليه أمامية: كاونتر + خزانة أدوات + لوحة وقود ----
  M.dark = lamp(0x1b2733); M.warm = lamp(0xd9a05b); M.white = lamp(0xf2f7fc); M.steel = lamp(0x8fa4b8);
  for (let side = -1; side <= 1; side += 2) {
    const ctr = box(0.5, 0.92, 1.7, M.metal);
    ctr.position.set(side * (CAB.hw - 0.28), 0.46, -3.75); ctr.castShadow = true; ctr.receiveShadow = true; world.add(ctr);
    const top = box(0.56, 0.06, 1.76, M.wallDark);
    top.position.set(side * (CAB.hw - 0.28), 0.95, -3.75); world.add(top);
    // أفران تحت الكاونتر (باب زجاج + مقبض)
    for (let k = 0; k < 2; k++) {
      const z = -3.25 - k * 0.62;
      const glass = box(0.03, 0.34, 0.44, M.dark);
      glass.position.set(side * (CAB.hw - 0.54), 0.55, z); world.add(glass);
      const hnd = box(0.05, 0.05, 0.34, M.warm);
      hnd.position.set(side * (CAB.hw - 0.57), 0.74, z); world.add(hnd);
    }
    // تلاجة عالية في آخر الجاليه
    const fr = box(0.46, 1.55, 0.62, M.white);
    fr.position.set(side * (CAB.hw - 0.30), 0.78, -4.35); fr.castShadow = true; world.add(fr);
    const frLine = box(0.03, 1.4, 0.03, M.steel);
    frLine.position.set(side * (CAB.hw - 0.53), 0.78, -4.35); world.add(frLine);
    // ماكينة قهوة على الكاونتر
    const cm = box(0.26, 0.34, 0.26, M.warm);
    cm.position.set(side * (CAB.hw - 0.30), 1.14, -3.10); world.add(cm);
    // عربات مرصوصة تحت
    const st = box(0.34, 0.42, 0.5, M.steel);
    st.position.set(side * (CAB.hw - 0.30), 0.24, -3.20); world.add(st);
  }
  // باب خروج في الحاجز الأمامي بحواف خطر + شباك
  const exitD = box(0.72, 1.75, 0.06, M.metal);
  exitD.position.set(0.62, 0.90, CAB.z0 + 0.06); world.add(exitD);
  const exitW = box(0.30, 0.42, 0.03, M.dark);
  exitW.position.set(0.62, 1.42, CAB.z0 + 0.10); world.add(exitW);
  const exitH = box(0.06, 0.20, 0.06, M.trim);
  exitH.position.set(0.32, 0.95, CAB.z0 + 0.10); world.add(exitH);
  const exitFrame = box(0.86, 0.10, 0.05, M.hazard);
  exitFrame.position.set(0.62, 1.80, CAB.z0 + 0.09); world.add(exitFrame);
  const cabBody = box(0.34, 1.30, 0.60, M.wallDark);
  cabBody.position.set(CABINET.x, 1.15, CABINET.z); cabBody.castShadow = true; world.add(cabBody);
  const cabDoor = box(0.04, 1.16, 0.52, lamp(0x8a2b2b));
  cabDoor.position.set(CABINET.x + 0.18, 1.15, CABINET.z); world.add(cabDoor);

  // ---- لوحات وأرقام صفوف فوق الشبابيك ----
  (function signs() {
    const t = signsTex();
    t.repeat.set(2, 1);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(LEN - 2.4, 0.26), new THREE.MeshLambertMaterial({ map: t }));
    p.rotation.y = Math.PI / 2;
    p.position.set(-CAB.hw + 0.40, 1.70, CZ);
    world.add(p);
    // شريط إضاءة تحت الرفوف
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, LEN - 0.8), new THREE.MeshBasicMaterial({ color: 0xfff3d0 }));
    strip.position.set(-CAB.hw + 0.10, 1.56, CZ);
    world.add(strip);
  })();

  // ---- لافتة «منطقة الألعاب» + سهم توجيه ----
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.24), lamp(0x2f6fb0));
  sign.rotation.y = Math.PI / 2; sign.position.set(-CAB.hw + 0.05, 2.06, 1.6); world.add(sign);

  // ---- دمج الأشكال الثابتة: mesh واحد لكل مادة بدل عشرات ----
  (function mergeStatic() {
    const byMat = new Map();
    const rest = [];
    world.children.slice().forEach((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.children.length || o.isSprite) { rest.push(o); return; }
      const k = o.material;
      if (!byMat.has(k)) byMat.set(k, []);
      byMat.get(k).push(o);
    });
    byMat.forEach((list, mat) => {
      if (list.length < 2) { rest.push(list[0]); return; }
      const geos = [];
      let cast = false, recv = false;
      list.forEach((m) => {
        m.updateMatrix();
        const g = m.geometry.clone();
        g.applyMatrix4(m.matrix);
        geos.push(g);
        cast = cast || m.castShadow; recv = recv || m.receiveShadow;
        world.remove(m);
      });
      const merged = mergeGeometries(geos, false);
      if (!merged) { rest.push(...list); return; }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = cast; mesh.receiveShadow = recv;
      world.add(mesh);
    });
  })();

  // ---- كراسي (GLB) + ركاب ----
  const seats = [];   // {x,z,side,row}
  ROWS.forEach((z, r) => {
    for (let side = -1; side <= 1; side += 2) {
      SEAT_X.forEach((sx, k) => seats.push({ x: side * sx, z, side, row: r, win: k === 1 }));
    }
  });
  const paxSeats = seats.filter((s) => s.win);
  const pax = [];     // {seat, obj, mixer, icon}
  const ICONS = { food: iconTex('food'), drink: iconTex('drink'), blanket: iconTex('blanket'), help: iconTex('help'), fire: iconTex('fire') };

  const satDots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.045, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), ROWS.length);
  (function () {
    const o3 = new THREE.Object3D();
    ROWS.forEach((z, r) => {
      o3.position.set(-CAB.hw + 0.09, 1.32, z);
      o3.rotation.set(0, Math.PI / 2, 0);
      o3.updateMatrix(); satDots.setMatrixAt(r, o3.matrix);
      satDots.setColorAt(r, new THREE.Color(0x3ddc84));
    });
    world.add(satDots);
  })();

  // ---- هندسة الكابينة (low-poly مبني بالكود: كراسي وركاب) ----
  // الميزانية: الكرسي ~٧٠ مثلث ×٢٤ instanced = draw call واحد، والراكب ~١٦٠ مثلث ×١٢ = اتنين.
  const loader = new GLTFLoader();
  const load = (n) => new Promise((res, rej) => loader.load('/games/crew/models/' + n, res, undefined, rej));
  let ready = false;
  const badge = () => (container.parentNode || container).querySelector('.cr-fps');

  function personHeight(root) {
    let lo = 1e9, hi = -1e9;
    root.updateMatrixWorld(true);
    root.traverse((n) => {
      if (n.isBone) {
        const v = new THREE.Vector3().setFromMatrixPosition(n.matrixWorld);
        lo = Math.min(lo, v.y); hi = Math.max(hi, v.y);
      }
    });
    return hi > lo ? hi - lo : 0;
  }

  function prep(root, shadow) {
    root.traverse((n) => {
      if (n.isMesh || n.isSkinnedMesh) {
        n.castShadow = !!shadow; n.receiveShadow = true;
        n.frustumCulled = false;
        const mm = n.material;
        if (mm && mm.map) { mm.map.anisotropy = 4; mm.map.colorSpace = THREE.SRGBColorSpace; }
      }
    });
  }

  function mergeBoxes(specs) {
    const gs = specs.map(([w, h, d, x, y, z, rx]) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx) g.rotateX(rx);
      g.translate(x, y, z);
      return g;
    });
    return mergeGeometries(gs, false);
  }

  // كرسي طيارة: قاعدة + وسادة + مسند + مسند رأس + دراعات
  const SEAT_GEO = (() => {
    const parts = [
      [0.44, 0.10, 0.50, 0, 0.34, 0.00],        // قاعدة
      [0.42, 0.09, 0.44, 0, 0.42, 0.00],        // وسادة
      [0.42, 0.44, 0.09, 0, 0.66, -0.21],       // مسند
      [0.34, 0.16, 0.11, 0, 0.94, -0.22],       // مسند رأس
      [0.07, 0.09, 0.40, -0.22, 0.54, 0.02],    // دراع شمال
      [0.07, 0.09, 0.40, 0.22, 0.54, 0.02],     // دراع يمين
      [0.06, 0.32, 0.06, -0.16, 0.16, -0.16],   // رجل
      [0.06, 0.32, 0.06, 0.16, 0.16, -0.16],
      [0.36, 0.035, 0.24, 0, 0.52, 0.02],       // حزام على الحضن
      [0.32, 0.02, 0.02, 0, 0.60, -0.27],       // طاولة مطوية على ضهر الكرسي
      [0.28, 0.13, 0.02, 0, 0.48, -0.27],       // جيب المجلة
      [0.05, 0.13, 0.10, -0.18, 0.93, -0.16],   // جناح مسند الراس
      [0.05, 0.13, 0.10, 0.18, 0.93, -0.16],
    ];
    return mergeBoxes(parts);
  })();

  // جسم راكب قاعد (رجليه للأمام) — لونه بيتغيّر per-instance
  const BODY_GEO = (() => {
    const parts = [
      [0.34, 0.38, 0.24, 0, 0.74, 0.00],        // صدر
      [0.42, 0.11, 0.25, 0, 0.96, 0.00],        // كتفين
      [0.09, 0.07, 0.09, 0, 1.03, 0.00],        // رقبة
      [0.11, 0.34, 0.12, -0.235, 0.76, 0.01],   // دراع شمال
      [0.11, 0.34, 0.12, 0.235, 0.76, 0.01],    // دراع يمين
      [0.14, 0.34, 0.14, -0.09, 0.34, 0.19, -Math.PI / 2],  // فخذ
      [0.14, 0.34, 0.14, 0.09, 0.34, 0.19, -Math.PI / 2],
      [0.13, 0.30, 0.13, -0.09, 0.20, 0.36],    // سمانة
      [0.13, 0.30, 0.13, 0.09, 0.20, 0.36],
    ];
    return mergeBoxes(parts);
  })();
  // جسم واقف
  const STAND_GEO = (() => {
    const parts = [
      [0.34, 0.40, 0.24, 0, 0.74, 0.00],
      [0.42, 0.11, 0.25, 0, 0.96, 0.00],
      [0.09, 0.07, 0.09, 0, 1.03, 0.00],
      [0.11, 0.34, 0.12, -0.235, 0.76, 0.01],
      [0.11, 0.34, 0.12, 0.235, 0.76, 0.01],
      [0.14, 0.46, 0.14, -0.09, 0.25, 0],
      [0.14, 0.46, 0.14, 0.09, 0.25, 0],
    ];
    return mergeBoxes(parts);
  })();
  const HEAD_GEO = new THREE.SphereGeometry(0.115, 8, 6);

  const MAT_SKIN = new THREE.MeshLambertMaterial({ color: 0xe8b48a });
  const SHIRTS = [0xd94f4f, 0x2f6fb0, 0xe8c34a, 0x7a4fbf, 0x2f9e6b, 0xd97b2f, 0x3d9fd8, 0xc2568f];

  function seatMesh() {
    const inst = new THREE.InstancedMesh(SEAT_GEO, new THREE.MeshLambertMaterial({ color: 0x2f6fb0 }), seats.length);
    const d3 = new THREE.Object3D();
    seats.forEach((s, i) => {
      d3.position.set(s.x, 0, s.z + 0.06);
      d3.rotation.set(0, Math.PI, 0);
      d3.scale.setScalar(1);
      d3.updateMatrix(); inst.setMatrixAt(i, d3.matrix);
    });
    inst.castShadow = false; inst.receiveShadow = true;
    world.add(inst);
    return inst;
  }

  // ---- مجسمات GLB (اللاعب المتحرك + خزانة الأدوات بس) ----
  let playerProto = null, npcIdleClip = null;

  let player = null, pWalk = null, aWalk = null, aIdle = null;

  // الكراسي: draw call واحد لكل ٢٤ كرسي
  seatMesh();

  // الركاب: موديل بشري GLB حقيقي (person-c) مدموج في mesh واحد بلون لكل راكب
  const paxList = paxSeats.filter((x, i) => i % 2 === 0).slice(0, 8);
  let humanReady = false;
  const paxHosts = [], paxMixers = [];
  function bakeHuman(gltf, shirtHex) {
    const geos = [];
    let skel = null, bind = null;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((n) => {
      if (!n.isSkinnedMesh) return;
      if (/eyes|socks/i.test((n.material && n.material.name) || '')) return;
      if (!skel) { skel = n.skeleton; bind = n.bindMatrix.clone(); }
      const g = n.geometry.index ? n.geometry.toNonIndexed() : n.geometry.clone();
      for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) if (!g.getAttribute(k)) return;
      if (!g.getAttribute('uv')) {
        const n2 = g.getAttribute('position').count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n2 * 2), 2));
      }
      const col = new THREE.Color(n.material && n.material.color ? n.material.color.getHex() : 0xffffff);
      const nm = (n.material && n.material.name) || '';
      if (shirtHex && /shirt|torso|body/i.test(nm)) col.setHex(shirtHex);
      const n3 = g.getAttribute('position').count;
      const arr = new Float32Array(n3 * 3);
      for (let i = 0; i < n3; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      geos.push(g);
    });
    if (!geos.length) return null;
    const merged = mergeGeometries(geos, false);
    if (!merged) return null;
    // نشيل الـ٦ meshes الأصلية ونسيب الهيكل (العظام) في المشهد ونحط mesh واحد مكانها
    const root = gltf.scene;
    const old = [];
    root.traverse((n) => { if (n.isSkinnedMesh) old.push(n); });
    old.forEach((n) => { if (n.parent) n.parent.remove(n); });
    const mesh = new THREE.SkinnedMesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true }));
    mesh.frustumCulled = false;
    mesh.bind(skel, bind || new THREE.Matrix4());
    root.add(mesh);
    return root;
  }
  const PAX_TINTS = [0xd94f4f, 0x2f6fb0, 0xe8c34a, 0x7a4fbf, 0x2f9e6b, 0xd97b2f];
  function placeHumans(proto, scale, seated) {
    const o3 = new THREE.Object3D();
    paxList.forEach((s, i) => {
      if (i >= 12) return;
      const c = skClone(proto);
      c.scale.setScalar(scale);
      c.rotation.y = Math.PI;
      c.position.set(s.x, 0, s.z + 0.02);
      c.traverse((n) => { if (n.isSkinnedMesh || n.isMesh) { n.castShadow = false; n.receiveShadow = true; n.frustumCulled = false; } });
      world.add(c);
      paxHosts.push(c);
      if (!pax[i]) {
        const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: ICONS.help, transparent: true, depthTest: false }));
        spr.scale.setScalar(0.3);
        spr.position.set(s.x, 1.5, s.z + 0.02);
        spr.visible = false; world.add(spr);
        pax.push({ seat: s, obj: c, mixer: null, icon: spr });
      }
    });
  }
  // موديلات الركاب: ٣ نسخ بلون قميص مختلف من نفس الموديل، وكل راكب بياخد نسخة
  Promise.all([load('person-c.glb'), load('person-c.glb'), load('person-c.glb'), load('person-c.glb')]).then((arr) => {
    if (disposed) return;
    const protos = [];
    let sitClip = null, walkClip = null, idleClip = null;
    arr.forEach((g, i) => {
      const clips = g.animations || [];
      if (!sitClip) sitClip = clips.find((c) => /SitIdle|Sitting/i.test(c.name)) || null;
      if (!walkClip) walkClip = clips.find((c) => /Walking/i.test(c.name)) || null;
      if (!idleClip) idleClip = clips.find((c) => /Idle$/i.test(c.name)) || clips[0] || null;
      const p = bakeHuman(g, PAX_TINTS[i % PAX_TINTS.length]);
      if (p) protos.push(p);
    });
    let hRaw = 5.4;
    try {
      const bb = new THREE.Box3().setFromObject(protos[0]);
      const hh = bb.max.y - bb.min.y;
      if (hh > 0.001) hRaw = hh;
    } catch (e) {}
    const playerProtoH = protos.length ? protos[protos.length - 1] : null;
    const paxProtos = protos.slice(0, Math.max(1, protos.length - 1));
    // اللاعب من نفس العائلة
    if (playerProtoH) {
      if (fallbackPlayer && fallbackPlayer.parent) fallbackPlayer.parent.remove(fallbackPlayer);
      const pl = skClone(playerProtoH);
      pl.scale.setScalar(1.55 / hRaw);
      pl.rotation.y = Math.PI;
      pl.traverse((n) => { if (n.isSkinnedMesh || n.isMesh) { n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false; } });
      pl.position.set(0, 0, -1.90);
      world.add(pl);
      player = pl;
      pWalk = new THREE.AnimationMixer(pl);
      if (walkClip) { aWalk = pWalk.clipAction(walkClip); aWalk.play(); aWalk.weight = 0; }
      if (idleClip) { aIdle = pWalk.clipAction(idleClip); aIdle.play(); aIdle.weight = 1; }
      ready = true;
      setCrew(crewList);
    }
    if (!protos.length) return;
    let sc = 1;
    try {
      const bb = new THREE.Box3().setFromObject(protos[0]);
      const h = bb.max.y - bb.min.y;
      if (h > 0.001) sc = 1.55 / h;
    } catch (e) {}
    paxList.forEach((s, i) => {
      if (i >= 12) return;
      const c = skClone(paxProtos[i % paxProtos.length]);
      c.scale.setScalar(sc);
      c.rotation.y = Math.PI;
      c.position.set(s.x, 0.06, s.z + 0.02);
      c.traverse((n) => { if (n.isSkinnedMesh || n.isMesh) { n.castShadow = false; n.receiveShadow = true; n.frustumCulled = false; } });
      world.add(c);
      paxHosts.push(c);
      if (sitClip) {
        const mx = new THREE.AnimationMixer(c);
        const a = mx.clipAction(sitClip);
        a.play(); a.time = (i * 0.31) % Math.max(0.4, sitClip.duration || 1);
        paxMixers.push(mx);
      }
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: bubbleTex('help'), transparent: true, depthTest: false }));
      spr.scale.set(0.24, 0.30, 1);
      spr.position.set(s.x, 1.60, s.z + 0.02);
      spr.visible = false; world.add(spr);
      pax.push({ seat: s, obj: c, mixer: null, icon: spr });
    });
    humanReady = true;

  }).catch(() => {});

  function makeChar(tint) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(STAND_GEO, new THREE.MeshLambertMaterial({ color: tint || 0x2f6fb0 }));
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    const head = new THREE.Mesh(HEAD_GEO, MAT_SKIN);
    head.position.y = 1.12; head.castShadow = true; g.add(head);
    return g;
  }
  const CHAR_SCALE = 1.18;
  // لاعب احتياطي بالكود: بيظهر فورًا وبيتبدّل بـperson-a لما يوصل
  player = makeChar(0x2f6fb0);
  player.scale.setScalar(CHAR_SCALE);
  player.position.set(0, 0, -1.90);
  player.rotation.y = Math.PI;
  world.add(player);
  const fallbackPlayer = player;

  function loadPlayerLegacy(perG) {
    try { window.__paxThen = (window.__paxThen || 0) + 1; window.__paxDisposed = disposed; } catch (x) {}
    if (disposed) return;
    playerProto = perG.scene;
    const clips = perG.animations || [];
    const pick = (re) => clips.find((c) => c.name && re.test(c.name)) || null;
    const walkClip = pick(/Walking/i), idleClip = pick(/Idle$/i) || clips[0];
    npcIdleClip = idleClip;
    let sc = 0.278;
    try {
      const probe = skClone(playerProto);
      probe.updateMatrixWorld(true);
      const h0 = personHeight(probe);
      if (h0 > 0.0001) sc = 1.52 / h0;
    } catch (e) { /* نرجع للمعايرة القديمة */ }
    if (fallbackPlayer && fallbackPlayer.parent) fallbackPlayer.parent.remove(fallbackPlayer);
    player = skClone(playerProto);
    player.scale.setScalar(sc);
    player.rotation.y = Math.PI;
    prep(player, true);
    player.position.set(0, 0, -1.90);
    world.add(player);
    pWalk = new THREE.AnimationMixer(player);
    if (walkClip) { aWalk = pWalk.clipAction(walkClip); aWalk.play(); aWalk.weight = 0; }
    if (idleClip) { aIdle = pWalk.clipAction(idleClip); aIdle.play(); aIdle.weight = 1; }
    ready = true;
    setCrew(crewList);
    const b = badge(); if (b) b.dataset.iso = 'ok:' + clips.length;
  }


  // ---- لهب + دخان + علامات الأهداف ----
  // طيور برّه الشبابيك (تظهر مع حدث سرب الطيور)
  const birdSprites = [];
  (function () {
    const [c, g] = canvas2d(64, 32);
    g.fillStyle = '#1b2a3a';
    g.beginPath(); g.moveTo(4, 20); g.quadraticCurveTo(18, 4, 32, 18); g.quadraticCurveTo(46, 4, 60, 20);
    g.quadraticCurveTo(46, 14, 32, 26); g.quadraticCurveTo(18, 14, 4, 20); g.fill();
    const t = new THREE.CanvasTexture(c);
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, opacity: 0.9 }));
      sp.scale.set(0.5, 0.25, 1);
      sp.position.set(-CAB.hw - 0.9, 1.3 + (i % 3) * 0.25, 3.0 - i * 1.3);
      sp.visible = false;
      world.add(sp); birdSprites.push(sp);
    }
  })();

  const ftex = flameTex();
  const flames = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ftex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    s.scale.setScalar(0.55); s.visible = false; world.add(s); flames.push(s);
  }
  const smokePuffs = [];
  for (let i = 0; i < 2; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ftex, color: 0x30343a, transparent: true, opacity: 0.35, depthWrite: false }));
    s.scale.setScalar(0.9); s.visible = false; world.add(s); smokePuffs.push(s);
  }
  // ---- عربة الطعام ----
  const CART_PARK = { x: 0.62, z: -2.30 };
  const cartGeo = mergeBoxes([
    [0.42, 0.62, 0.72, 0, 0.55, 0],       // جسم
    [0.46, 0.05, 0.76, 0, 0.88, 0],       // سطح
    [0.44, 0.04, 0.70, 0, 0.62, 0],       // رف وسط
    [0.40, 0.06, 0.66, 0, 0.20, 0],       // قاعدة
    [0.04, 0.30, 0.04, -0.18, 0.96, -0.34], // يد
    [0.04, 0.30, 0.04, 0.18, 0.96, -0.34],
    [0.04, 0.30, 0.04, -0.18, 0.96, 0.34],
    [0.04, 0.30, 0.04, 0.18, 0.96, 0.34],
    [0.10, 0.10, 0.10, -0.18, 0.10, -0.28], // عجل
    [0.10, 0.10, 0.10, 0.18, 0.10, -0.28],
    [0.10, 0.10, 0.10, -0.18, 0.10, 0.28],
    [0.10, 0.10, 0.10, 0.18, 0.10, 0.28],
  ]);
  const cart = new THREE.Mesh(cartGeo, new THREE.MeshLambertMaterial({ color: 0x7f96b0 }));
  cart.position.set(CART_PARK.x, 0, CART_PARK.z);
  cart.castShadow = true; cart.receiveShadow = true;
  world.add(cart);
  const trayGeo = mergeBoxes([[0.30, 0.05, 0.20, 0, 0.93, -0.16], [0.30, 0.05, 0.20, 0, 0.93, 0.16], [0.30, 0.05, 0.20, 0, 0.67, 0]]);
  const trays = new THREE.Mesh(trayGeo, new THREE.MeshLambertMaterial({ color: 0xe8892b }));
  trays.position.copy(cart.position);
  world.add(trays);
  let cartLoaded = 0;

  const ringGeo = new THREE.RingGeometry(0.30, 0.40, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const markerInst = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }), 5);
  markerInst.frustumCulled = false;
  (function () { const o = new THREE.Object3D(); o.scale.setScalar(0); o.updateMatrix(); for (let i = 0; i < 5; i++) { markerInst.setMatrixAt(i, o.matrix); markerInst.setColorAt(i, new THREE.Color(0x4ee087)); } })();
  world.add(markerInst);
  const markers = { inst: markerInst, set(i, t) {}, pulse() {} };
  const tipSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: ICONS.help, transparent: true, depthTest: false }));
  tipSprite.scale.setScalar(0.38); tipSprite.visible = false; world.add(tipSprite);

  // أماكن الأخذ: حلقة بيضا مضيئة حوالين كل عنصر قابل للأخذ
  const TAKE = [
    { id: 'ext', x: CABINET.x + 0.5, z: CABINET.z },
    { id: 'wrench', x: -0.75, z: -3.0 },
    { id: 'food', x: 0.75, z: -3.6 },
  ];
  // لوحة الأدوات الحائطية: كماشة + مفك + مفتاح + جركن (كل واحد يتاخد لوحده)
  const BOARD = { x: -CAB.hw + 0.16, z: -1.05 };
  const BOARD_ITEMS = [
    { id: 'pliers', label: 'كماشة', color: 0x9aa7b4, dy: 0.12 },
    { id: 'driver', label: 'مفك', color: 0x2f6fb0, dy: 0.02 },
    { id: 'wrench2', label: 'مفتاح', color: 0xe8c34a, dy: -0.08 },
    { id: 'jerry', label: 'جركن', color: 0xc62828, dy: -0.18 },
  ];
  const boardMeshes = {};
  (function buildBoard() {
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.9), new THREE.MeshLambertMaterial({ color: 0x1e3048 }));
    back.position.set(BOARD.x - 0.04, 1.28, BOARD.z);
    world.add(back);
    BOARD_ITEMS.forEach((it) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.1), new THREE.MeshLambertMaterial({ color: it.color }));
      m.position.set(BOARD.x + 0.03, 1.28 + it.dy + 0.16, BOARD.z);
      m.castShadow = true;
      world.add(m);
      boardMeshes[it.id] = m;
    });
  })();
  const ringGeos = TAKE.map((t) => {
    const g = new THREE.RingGeometry(0.24, 0.31, 20);
    g.rotateX(-Math.PI / 2); g.translate(t.x, 0.02, t.z);
    return g;
  });
  const takeRings = [new THREE.Mesh(mergeGeometries(ringGeos, false), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide }))];
  world.add(takeRings[0]);
  // طفاية في إيد اللاعب لما ياخدها
  let extMesh = null, handMesh = null;
  function buildExt() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.3, 10), new THREE.MeshLambertMaterial({ color: 0xc62828 }));
    body.position.y = 0.15; g.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8), new THREE.MeshLambertMaterial({ color: 0x2b2b2b }));
    neck.position.y = 0.33; g.add(neck);
    return g;
  }

  // ---- الحالة ----
  let view = {}, targets = [], evSeat = {}, crewList = [];
  let px = 0, pz = -1.90, face = Math.PI, moving = 0;
  let mvx = 0, mvy = 0, dashing = false, held = null, holdT = 0, near = null, hasExt = false, inHand = null;
  let shake = 0, fireOn = false, alarmOn = false, disposed = false, fpsShown = 0, frames = 0, fpsAt = performance.now(), last = performance.now();
  let npcs = [];

  const ACT_OF = { hungry: 'hand', unruly: 'hand', engine_fire: 'spray', fuel_leak: 'wrench', bird: 'wrench', weather: 'hand', turbulence: 'hand', power: 'wrench', fall: 'hand' };
  const ACT_ICON = { hand: ICONS.food, spray: ICONS.fire, wrench: ICONS.help };

  function seatForEvent(id) {
    if (evSeat[id] !== undefined) return evSeat[id];
    const used = Object.keys(evSeat).map((k) => evSeat[k]);
    let idx = -1;
    for (let i = 0; i < pax.length; i++) { if (used.indexOf(i) < 0) { idx = i; break; } }
    if (idx < 0) idx = (parseInt(String(id).replace(/\D/g, ''), 10) || 0) % Math.max(1, pax.length);
    evSeat[id] = idx;
    return idx;
  }

  function buildTargets(v) {
    const list = [];
    const evs = (v && v.events) || [];
    const seen = {};
    evs.forEach((ev) => {
      const act = ACT_OF[ev.kind] || 'hand';
      let x = 0, z = -3.2, seat = null;
      if (ev.kind === 'hungry' || ev.kind === 'unruly') {
        const i = seatForEvent(ev.id);
        seat = pax[i];
        if (seat) { x = seat.seat.x * 0.5; z = seat.seat.z; }
      } else if (ev.kind === 'engine_fire') { x = 0; z = -3.15; }
      else if (ev.kind === 'fuel_leak') { x = -0.45; z = -4.05; }
      else if (ev.kind === 'bird') { x = 0.45; z = -3.95; }
      else if (ev.kind === 'weather') { x = 0; z = -4.25; }
      else if (ev.kind === 'turbulence') { x = 0.3; z = -4.25; }
      else if (ev.kind === 'power') { x = BOARD.x + 0.55; z = BOARD.z; }
      else if (ev.kind === 'fall') { x = 0.62; z = -4.18; }
      seen[ev.id] = 1;
      list.push({ id: ev.id, kind: 'event', act, x, z, label: ev.label, ev, seat });
    });
    // راكب هيسقط: بنطلّع راكب من أقرب كرسي للباب ويفضل مايل برّه لحد ما الحدث يتحل
    (function hangPax() {
      const fev = evs.find((e) => e.kind === 'fall');
      if (!pax.length) return;
      let p = null;
      pax.forEach((x) => { if (x.obj && (!p || x.seat.z < p.seat.z)) p = x; });
      if (!p) return;
      if (fev) {
        p.obj.position.set(0.6, 0, -4.02);
        p.obj.rotation.y = Math.PI * 0.55;
        p.hanging = true;
      } else if (p.hanging) {
        p.obj.position.set(p.seat.x, 0, p.seat.z + 0.02);
        p.obj.rotation.y = Math.PI;
        p.hanging = false;
      }
    })();

    const mine = (v && v.me && v.me.role) || '';
    const T = [
      { id: 'tk_repair', kind: 'task', task: 'repair', act: 'wrench', x: 0.0, z: -4.15, label: 'إصلاح', role: 'engineer' },
      { id: 'tk_refuel', kind: 'task', task: 'refuel', act: 'wrench', x: 0.55, z: -3.9, label: 'وقود', role: 'engineer' },
      { id: 'tk_snack', kind: 'task', task: 'snack', act: 'hand', x: 0.0, z: -2.35, label: 'خدمة', role: 'attendant' },
      { id: 'tk_trim', kind: 'task', task: 'trim', act: 'hand', x: -0.4, z: -4.3, label: 'توفير', role: 'captain' },
    ];
    T.forEach((t) => { if (t.role === mine) list.push(t); });
    list.push({ id: 'cabinet', kind: 'cabinet', act: 'hand', x: CABINET.x + 0.5, z: CABINET.z, label: 'خزانة الأدوات' });
    if (cartLoaded === 0) list.push({ id: 'cart', kind: 'cart', act: 'hand', x: 0.20, z: CART_PARK.z + 0.55, label: 'عربة الطعام' });
    BOARD_ITEMS.forEach((it) => {
      if (boardMeshes[it.id] && boardMeshes[it.id].visible) {
        list.push({ id: 'take_' + it.id, kind: 'take', item: it.id, act: 'hand', x: BOARD.x + 0.45, z: BOARD.z, label: 'لوحة الأدوات · ' + it.label });
      }
    });
    targets = list;
    // علامات
    (function placeMarkers() {
      const o = new THREE.Object3D();
      for (let i = 0; i < 5; i++) {
        const t = list[i];
        if (!t) { o.scale.setScalar(0); } else {
          o.position.set(t.x, 0.02, t.z); o.scale.setScalar(1);
          markerInst.setColorAt(i, new THREE.Color(t.kind === 'cabinet' ? 0xffc857 : (t.act === 'spray' ? 0xff6b5a : 0x4ee087)));
        }
        o.updateMatrix(); markerInst.setMatrixAt(i, o.matrix);
      }
      markerInst.instanceMatrix.needsUpdate = true;
      if (markerInst.instanceColor) markerInst.instanceColor.needsUpdate = true;
    })();
    // أيقونات فوق الركاب
    pax.forEach((p) => { if (p.icon) p.icon.visible = false; });
    list.forEach((t) => {
      if (t.seat && t.seat.icon) {
        const item = t.ev.kind === 'unruly' ? 'help' : (t.ev.kind === 'hungry' ? (String(t.ev.id).replace(/\D/g, '') % 2 ? 'food' : 'drink') : 'help');
        t.seat.icon.visible = true;
        t.seat.icon.material.map = bubbleTex(item);
        t.seat.icon.material.needsUpdate = true;
        t.item = item;
      }
    });
    // إضاءة طوارئ حمرا + طيور
    const critical = list.some((t) => t.ev && (t.ev.kind === 'engine_fire' || t.ev.kind === 'bird' || t.ev.kind === 'power'));
    alarmOn = critical;
    amb.color.setHex(critical ? 0xff8a7a : 0xffffff);
    amb.intensity = critical ? 0.55 : 0.32;
    key.color.setHex(critical ? 0xffb3a0 : 0xfff3dc);
    const birds = list.some((t) => t.ev && t.ev.kind === 'bird');
    birdSprites.forEach((b) => { b.visible = birds; });
    // لهب
    const fire = list.find((t) => t.ev && t.ev.kind === 'engine_fire');
    fireOn = !!fire;
    if (fire) { flames.forEach((f) => { f.visible = true; }); smokePuffs.forEach((s) => { s.visible = true; }); fireLight.position.set(fire.x, 0.7, fire.z); }
    else { flames.forEach((f) => { f.visible = false; }); smokePuffs.forEach((s) => { s.visible = false; }); }
    // مؤشرات الرضا
    const cab = (v && v.cabin) || 0;
    const kk = cl(cab / 100, 0, 1);
    const col = new THREE.Color(1 - kk * 0.75, 0.25 + kk * 0.6, 0.25);
    for (let r = 0; r < ROWS.length; r++) satDots.setColorAt(r, col);
    if (satDots.instanceColor) satDots.instanceColor.needsUpdate = true;
  }

  // ---- لافتات أسماء اللاعبين + شخصيات الطاقم التانية ----
  const npcGroup = new THREE.Group(); world.add(npcGroup);
  let myNameSpr = null;
  const STATION = { captain: [0, -4.35], engineer: [0.55, -3.05], attendant: [0, 0.75], copilot: [-0.55, -3.05] };
  function setCrew(list) {
    crewList = list || [];
    if (!ready || !playerProto) return;
    while (npcGroup.children.length) {
      const c = npcGroup.children.pop();
      if (c.material && c.material.map) c.material.map.dispose();
      npcGroup.remove(c);
    }
    npcs = [];
    const me = (view && view.me && view.me.username) || '';
    crewList.forEach((m) => {
      const uname = m.username || m.name || '';
      const nm = m.name || m.username || '';
      if (uname && uname === me) {
        if (!myNameSpr) {
          myNameSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(nm), transparent: true, depthTest: false }));
          myNameSpr.scale.set(0.44, 0.11, 1); myNameSpr.position.y = 1.63; world.add(myNameSpr);
        }
        return;
      }
      const st = STATION[m.role] || [0, 0];
      const c = makeChar(SHIRTS[(npcGroup.children.length / 2) % SHIRTS.length]);
      c.scale.setScalar(CHAR_SCALE);
      c.position.set(st[0], 0, st[1]);
      c.rotation.y = Math.PI;
      npcGroup.add(c);
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(nm), transparent: true, depthTest: false }));
      spr.scale.set(0.42, 0.105, 1); spr.position.set(st[0], 1.65, st[1]);
      npcGroup.add(spr);
      npcs.push({ obj: c, mixer: null, z: st[1] });
    });
  }

  // ---- الإدخال ----
  function setMove(x, y) { mvx = cl(x || 0, -1, 1); mvy = cl(y || 0, -1, 1); }
  function setDash(on) { dashing = !!on; }
  function hold(a) { held = a; holdT = 0; }
  function release() { held = null; holdT = 0; }

  function nearest(act) {
    let best = null, bd = 1e9;
    targets.forEach((t) => {
      if (act && t.act !== act) return;
      if (t.kind === 'cabinet' && hasExt) return;
      const d = Math.hypot(t.x - px, t.z - pz);
      if (d < bd) { bd = d; best = t; }
    });
    const rad = (best && (best.kind === 'cart' || best.kind === 'cabinet')) ? 1.45 : 0.95;
    return bd <= rad ? best : null;
  }

  // تيَكستشر شعاع ضوء: سطوع في النص وتلاشي على الحواف ومن تحت
  function shaftTex() {
    const c = document.createElement('canvas'); c.width = 32; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, 'rgba(214,244,255,0.85)');
    grd.addColorStop(0.5, 'rgba(190,234,255,0.34)');
    grd.addColorStop(1, 'rgba(170,224,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 128);
    const img = g.getImageData(0, 0, 32, 128);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 32; x++) {
        const f = Math.sin((x / 31) * Math.PI);
        const i = (y * 32 + x) * 4 + 3;
        img.data[i] = Math.round(img.data[i] * f * f);
      }
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // دمج أكتر من BufferGeometry في واحدة (موقع + نورمال + إندكس)
  function mergeGeos(list) {
    let vc = 0, ic = 0;
    list.forEach(function (g) { vc += g.attributes.position.count; ic += g.index ? g.index.count : 0; });
    const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3);
    const uv = new Float32Array(vc * 2);
    let hasUv = false;
    const idx = new Uint32Array(ic);
    let vo = 0, io = 0;
    list.forEach(function (g) {
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      pos.set(p, vo * 3); nor.set(n, vo * 3);
      if (g.attributes.uv && uv) { uv.set(g.attributes.uv.array, vo * 2); hasUv = true; }
      const gi = g.index.array;
      for (let i = 0; i < gi.length; i++) idx[io + i] = gi[i] + vo;
      vo += g.attributes.position.count; io += gi.length;
      g.dispose();
    });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (hasUv) out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(idx, 1));
    return out;
  }

  // ---- مشهد التحطم تحت الماء (خسارة): الكابينة بتغرق، فقاعات صغيرة كتير، أشعة ضوء، إضاءة زرقا مخضرة ----
  const CRASH_SEC = 1.5;
  let crashT = -1, crashDone = null, crashFx = null;
  const crashDummy = new THREE.Object3D();
  const crashCol = new THREE.Color();
  function crashInit() {
    if (crashFx) return crashFx;
    const waterMat = new THREE.MeshLambertMaterial({ color: 0x1f6a6e, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    // فقاعات الطلبات والعلامات مش مكانها وهي بتغرق (وبتوفر نداءات رسم)
    pax.forEach(function (p) { if (p.icon) p.icon.visible = false; });
    markerInst.visible = false;
    takeRings.forEach(function (r) { r.visible = false; });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), waterMat);
    water.rotation.x = -Math.PI / 2; water.position.y = 2.2; water.renderOrder = 2;
    scene.add(water);
    // شعاعين ضوء ناعمين (تيَكستشر متدرّج، additive) — من غير أي حدّة هندسية
    const rayMat = new THREE.MeshBasicMaterial({ map: shaftTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const parts = [];
    const a = new THREE.PlaneGeometry(2.4, 7.5);
    a.rotateZ(0.1); a.translate(-2.3, 2.3, -1.2);
    parts.push(a);
    const b2 = new THREE.PlaneGeometry(2.0, 7.5);
    b2.rotateZ(-0.14); b2.translate(2.7, 2.3, -3.6);
    parts.push(b2);
    const rays = new THREE.Mesh(mergeGeos(parts), rayMat);
    scene.add(rays);
    const N = 130;
    const bub = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.02, 0),
      new THREE.MeshLambertMaterial({ color: 0xeaf7ff, transparent: true, opacity: 0.42, depthWrite: false }),
      N
    );
    bub.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    bub.frustumCulled = false;
    scene.add(bub);
    crashFx = {
      water, waterMat, rays, rayMat, bub,
      seed: Array.from({ length: N }, function (_, i) {
        return {
          x: (Math.random() - 0.5) * 4.6,
          z: -5.0 + Math.random() * 8.2,
          sp: 0.9 + Math.random() * 1.7,
          sz: 0.45 + Math.random() * 1.5,
          ph: (i * 0.077) % 1,
        };
      }),
      amb0: amb.intensity, key0: key.intensity,
    };
    return crashFx;
  }
  function applyCrash(dt) {
    if (crashT < 0) return;
    crashT += dt;
    const fx = crashInit();
    const p = Math.min(1, crashT / CRASH_SEC);
    // المية تنزل بسرعة في أول ثلث المشهد وتغرق الكابينة
    fx.water.position.y = 2.2 - Math.min(1, p / 0.3) * 2.5;
    fx.waterMat.opacity = Math.min(0.62, 0.18 + p * 0.55);
    crashCol.setHex(0x9fd0f2).lerp(new THREE.Color(0x123c46), p);
    scene.background = crashCol;
    if (!scene.fog) scene.fog = new THREE.FogExp2(0x123c46, 0);
    scene.fog.color.copy(crashCol);
    scene.fog.density = p * 0.22;
    amb.intensity = fx.amb0 * (1 - p * 0.5);
    key.intensity = fx.key0 * (1 - p * 0.7);
    fx.rayMat.opacity = 0.5 * p;
    fx.seed.forEach(function (b, i) {
      const y = (crashT * b.sp + b.ph) % 1;
      crashDummy.position.set(b.x + Math.sin(crashT * 3 + i) * 0.05, 0.06 + y * 1.85, b.z);
      crashDummy.scale.setScalar((0.55 + y * 0.5) * b.sz);
      crashDummy.updateMatrix();
      fx.bub.setMatrixAt(i, crashDummy.matrix);
    });
    fx.bub.instanceMatrix.needsUpdate = true;
    fx.bub.material.opacity = 0.42 * p;
    // ميل بسيط بس: الكابينة تفضل مقروءة
    camera.position.y -= p * 0.5;
    camera.up.set(Math.sin(0.26 * p), Math.cos(0.26 * p), 0);
    camera.lookAt(camLook.x, camLook.y + 0.35 * p, camLook.z);
    shake = Math.max(shake, 1.2 * (1 - p) + 0.1);
    if (p >= 1 && crashDone) { const d = crashDone; crashDone = null; d(); }
  }

  function step(dt, now) {
    // حركة
    let vx = mvx, vz = -mvy;
    const len = Math.hypot(vx, vz);
    if (len > 1) { vx /= len; vz /= len; }
    const mag = Math.min(1, len);
    moving += ((mag > 0.12 ? mag : 0) - moving) * Math.min(1, dt * 9);
    if (mag > 0.12) {
      const sp = (dashing ? 3.7 : 2.15) * (held ? 0.35 : 1);
      px += vx * sp * dt; pz += vz * sp * dt;
      const want = Math.atan2(vx, vz);
      let d = ((want - face + Math.PI * 3) % TAU) - Math.PI;
      face += d * Math.min(1, dt * 12);
    }
    pz = cl(pz, CAB.z0 + 0.6, CAB.z1 - 0.55);
    if (pz > GALLEY_Z && pz < 3.55) px = cl(px, -0.21, 0.21);
    else px = cl(px, -(CAB.hw - 0.55), CAB.hw - 0.55);
    if (player) { player.position.set(px, 0, pz); player.rotation.y = face; }

    // أنيميشن المشي
    if (aWalk) aWalk.weight = reduce ? 0 : moving;
    if (aIdle) aIdle.weight = reduce ? 1 : 1 - moving * 0.9;
    if (pWalk) pWalk.update(dt * (0.7 + moving * 0.75));
    if (!reduce) paxMixers.forEach((mx) => mx.update(dt));
    npcs.forEach((n) => { if (n.mixer) n.mixer.update(dt); });

    // الهدف القريب
    const nAct = held || null;
    const nt = nearest(nAct);
    if ((nt && nt.id) !== (near && near.id)) { near = nt; onNear(nt); }
    else if (!nt && near) { near = null; onNear(null); }

    // الضغط المستمر
    if (held) {
      const t = nearest(held);
      if (t) {
        if (held === 'spray' && !hasExt) { holdT = 0; }
        else {
          const need = held === 'spray' ? 1.5 : 0.95;
          holdT += dt / need;
          if (holdT >= 1) {
            holdT = 0;
            if (t.kind === 'cabinet') { hasExt = true; onAct('cabinet', null); }
            else if (t.kind === 'take') { inHand = t.item; if (boardMeshes[t.item]) boardMeshes[t.item].visible = false; onAct('take', null); }
            else if (t.kind === 'cart') { cartLoaded = 3; onAct('cart', null); }
            else {
              const needsCart = t.ev && (t.ev.kind === 'hungry');
              if (needsCart && cartLoaded <= 0) { holdT = 0; }
              else { if (needsCart) cartLoaded = Math.max(0, cartLoaded - 1); onAct(held, t); }
            }
            if (held === 'spray') hasExt = false;
          }
        }
      } else holdT = Math.max(0, holdT - dt * 2);
    }

    // كاميرا: ورا اللاعب وبتلف معاه ببطء، وبتعلى لما تتزنق في آخر الكابينة
    let dyaw = ((face - camYaw + Math.PI * 3) % TAU) - Math.PI;
    camYaw += dyaw * Math.min(1, dt * 3.2);
    const back = 2.9, baseUp = 1.75;
    let cx = px - Math.sin(camYaw) * back, cz = pz - Math.cos(camYaw) * back;
    const cx2 = cl(cx, -CAB.hw + 0.34, CAB.hw - 0.34), cz2 = cl(cz, CAB.z0 + 0.42, CAB.z1 - 0.42);
    const squash = Math.hypot(cx2 - cx, cz2 - cz);
    const wantUp = baseUp + Math.min(0.5, squash * 0.3);
    camUp += (wantUp - camUp) * Math.min(1, dt * 3);
    camPos.set(cx2, camUp, cz2);
    if (shake > 0.01) {
      camPos.x += Math.sin(now / 41) * 0.06 * shake;
      camPos.y += Math.cos(now / 33) * 0.05 * shake;
    }
    camera.position.lerp(camPos, Math.min(1, dt * 9));
    const ahead = 1.15 * (1 - Math.min(0.95, squash * 0.42));
    const lookAtZ = pz + Math.cos(camYaw) * ahead, lookAtX = px + Math.sin(camYaw) * ahead;
    camLook.lerp(new THREE.Vector3(lookAtX, 1.05, lookAtZ), Math.min(1, dt * 9));
    const wantRoll = reduce ? 0 : (-vx * 0.045 + Math.sin(now / 1400) * 0.012);
    roll += (wantRoll - roll) * Math.min(1, dt * 4);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.lookAt(camLook);

    // لهب ودخان
    if (fireOn) {
      const ft = targets.find((t) => t.ev && t.ev.kind === 'engine_fire');
      if (ft) flames.forEach((f, i) => {
        const ph = ((now / 520) + i * 0.21) % 1;
        f.position.set(ft.x + Math.sin(ph * 11 + i) * 0.18, 0.15 + ph * 0.75, ft.z + Math.cos(ph * 8 + i) * 0.16);
        f.scale.setScalar(0.32 + (1 - ph) * 0.42);
        f.material.opacity = 0.55 + (1 - ph) * 0.4;
      });
      smokePuffs.forEach((s, i) => {
        const ph = ((now / 2600) + i * 0.2) % 1;
        s.position.set((ft ? ft.x : 0) + Math.sin(ph * 6 + i) * 0.3, 1.0 + ph * 1.4, (ft ? ft.z : -3) + Math.cos(ph * 5 + i) * 0.25);
        s.scale.setScalar(0.5 + ph * 1.3);
        s.material.opacity = 0.3 * (1 - ph);
      });
      fireLight.intensity = 5 + Math.sin(now / 90) * 2.5;
    } else fireLight.intensity = 0;

    // أداة في الإيد
    if (player) {
      if (!handMesh) { handMesh = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.2, 0.07), new THREE.MeshLambertMaterial({ color: 0xffffff })); handMesh.position.set(0.22, 0.6, 0.1); player.add(handMesh); }
      const it = BOARD_ITEMS.find((b) => b.id === inHand);
      handMesh.visible = !!it;
      if (it) handMesh.material.color.setHex(it.color);
    }
    // طفاية في الإيد
    if (player) {
      if (!extMesh) { extMesh = buildExt(); player.add(extMesh); extMesh.position.set(0.26, 0.55, 0.08); }
      extMesh.visible = hasExt;
    }
    // حلقات الأخذ: تختفي لما العنصر يتاخد
    takeRings.forEach((r) => { r.material.opacity = 0.45 + Math.sin(now / 380) * 0.25; });
    // العربة: بتتبع اللاعب في الممر لما تكون محمّلة
    if (cartLoaded > 0) {
      const cx = px + Math.sin(face) * 0.45 + Math.cos(face) * 0.80;
      const cz = pz + Math.cos(face) * 0.45 - Math.sin(face) * 0.80;
      cart.position.set(cx, 0, cz); cart.rotation.y = face;
      trays.position.copy(cart.position); trays.rotation.y = face;
      trays.visible = true;
    } else {
      cart.position.set(CART_PARK.x, 0, CART_PARK.z); cart.rotation.y = 0;
      trays.position.copy(cart.position); trays.rotation.y = 0; trays.visible = false;
    }
    if (alarmOn) birdSprites.forEach((b, i) => { b.position.z = 3.0 - ((now / 900 + i * 1.7) % 6.0); });
    // فقاعات الطلبات: تتنطط خفيف
    pax.forEach((p, i) => { if (p.icon && p.icon.visible) p.icon.position.y = 1.60 + Math.sin(now / 420 + i) * 0.035; });
    // نبض العلامات
    markerInst.material.opacity = 0.55 + Math.sin(now / 260) * 0.3;

    applyCrash(dt);
  }

  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt, now);
    if (myNameSpr && player) myNameSpr.position.set(player.position.x, 1.63, player.position.z);
    if (sky) sky.offset.x = (now / 90000) % 1;
    renderer.render(scene, camera);
    frames++;
    if (now - fpsAt >= 500) {
      fpsShown = Math.round((frames * 1000) / (now - fpsAt));
      frames = 0; fpsAt = now;
      try {
        const ri = renderer.info;
        window.__perf = { fps: fpsShown, calls: ri.render.calls, tris: ri.render.triangles, geos: ri.memory.geometries, texs: ri.memory.textures, progs: ri.programs ? ri.programs.length : 0 };
      } catch (e) { /* قياس بس */ }
      onFps(fpsShown);
    }
    raf = requestAnimationFrame(frame);
  }

  // ---- مقاس + إرجاع الواجهة ----
  function resize() { const s = size(); W = s.w; H = s.h; fit(); }
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }
  resize();

  const tmpV = new THREE.Vector3();
  function playerScreen() {
    tmpV.set(px, 1.12, pz).project(camera);
    return { x: (tmpV.x * 0.5 + 0.5) * W, y: (-tmpV.y * 0.5 + 0.5) * H };
  }

  let raf = requestAnimationFrame(frame);

  return {
    update(v) {
      view = v || {};
      buildTargets(view);
      setCrew(view.crew || []);
      shake = ((view.events || []).some((e) => e.kind === 'turbulence')) ? 1 : 0;
    },
    setMove, setDash, hold, release, setCrew,
    crash(done) { crashT = 0; crashDone = done || null; },
    fps: () => fpsShown,
    state() {
      const n = nearest(held);
      return {
        near: n ? { id: n.id, kind: n.kind, act: n.act, label: n.label } : null,
        hold: holdT, hasExt, inHand, cartLoaded, px, pz, moving,
        needExt: (!!held && held === 'spray' && !hasExt) || (!!held && held === 'hand' && !!(near && near.ev && near.ev.kind === 'hungry') && cartLoaded <= 0),
        screen: playerScreen(),
        smoke: fireOn ? 0.22 : 0,
      };
    },
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      scene.traverse((ob) => {
        if (ob.geometry) ob.geometry.dispose();
        if (ob.material) { const m = ob.material; if (m.map) m.map.dispose(); m.dispose(); }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
