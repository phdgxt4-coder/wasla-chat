// شوارع «توصيلية» ٣D — كل الأجسام مولّدة بالكود (low-poly) من نفس خريطة اللعبة.
// طبقة عرض بس: بتاخد عربية اللاعب والهدف من منطق اللعبة وترسمهم، ومش بتحسب فيزياء ولا نتيجة.
import * as THREE from '/vendor/three.module.js';

const COL = {
  asphalt: 0x3b4657, line: 0xffe27a, kerb: 0xc3ccd8, walk: 0xa2adba, grass: 0x3f7d4c,
  van: 0xe0563f, vanBox: 0x2fbf6b, glass: 0x1d2b3a, wheel: 0x161c24, hub: 0xb9c3cd,
  lamp: 0xfff6c2, tail: 0xff5a4a, pickup: 0xffc857, drop: 0x43d17c,
};

// بند ٧: أرقام الجودة التلقائية في مكان واحد. القاعدة اللي الاختبار بيحرسها:
// عتبة إطفاء الظلال الحقيقية لازم تفضل تحت الأرضية اللي بنوعد بيها (٣٠ إطار) عشان جهاز
// بيجري على ٢٨ مايفقدش الظلال، ومش أقل بكتير عشان الأجهزة الضعيفة مانسخنهاش.
// الظل البيضاوي تحت العربية والعربيات والشجر بيفضل شغال في كل الحالات، فالمنظر مايبقاش طاير.
export const QUALITY = {
  shadowOffFps: 26,      // تحت كده ٣ نوافذ ورا بعض = نقفل الظلال الحقيقية
  pixelRatioOffFps: 20,  // تحت كده ٦ نوافذ = نقلل كثافة البكسل
  windowMs: 500,         // طول نافذة القياس
  shadowStreak: 3,       // نوافذ متتالية قبل إطفاء الظلال
  pixelStreak: 6,        // نوافذ متتالية قبل تقليل الدقة
};

const lam = (c, o) => new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
const pho = (c, o) => new THREE.MeshPhongMaterial(Object.assign({ color: c, shininess: 40, specular: 0x334455 }, o || {}));
const bas = (c, o) => new THREE.MeshBasicMaterial(Object.assign({ color: c }, o || {}));

function windowTexture(repeatX, repeatY, base) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 64, 128);
  for (let y = 8; y < 124; y += 18) {
    for (let x = 6; x < 62; x += 16) {
      g.fillStyle = Math.random() < 0.32 ? '#ffe6a0' : '#7fa4c0';
      g.fillRect(x, y, 9, 11);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  return t;
}

function blobShadow(size, alpha) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(0,0,0,' + alpha + ')');
  grd.addColorStop(0.55, 'rgba(0,0,0,' + alpha * 0.45 + ')');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

function buildVan() {
  const van = new THREE.Group();
  const body = pho(COL.van);
  const boxMat = pho(COL.vanBox, { shininess: 55 });
  const dark = pho(0x2b333d);

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(36, 8, 20), dark);
  chassis.position.y = 8;
  van.add(chassis);

  const cargo = new THREE.Mesh(new THREE.BoxGeometry(20, 18, 21), boxMat);
  cargo.position.set(-8, 21, 0);
  van.add(cargo);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(21, 2, 22), body);
  roof.position.set(-8, 30.5, 0);
  van.add(roof);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(14, 13, 20), body);
  cab.position.set(11, 18.5, 0);
  van.add(cab);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 19), body);
  hood.position.set(19, 13, 0);
  van.add(hood);

  // زجاج أمامي مائل + شبابيك جانبية
  const wind = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8, 16), pho(COL.glass, { shininess: 90, specular: 0x88bbdd }));
  wind.position.set(17.4, 21.5, 0);
  wind.rotation.z = 0.22;
  van.add(wind);
  [-1, 1].forEach((s) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.8), pho(COL.glass, { shininess: 90 }));
    sw.position.set(9, 20, s * 10.2);
    van.add(sw);
    const bw = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 0.8), pho(COL.glass, { shininess: 90 }));
    bw.position.set(-14, 22, s * 10.2);
    van.add(bw);
  });

  // صدامات ولمبات
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 20), pho(0x3b444f));
  bumper.position.set(22, 8, 0); van.add(bumper);
  const bumper2 = bumper.clone(); bumper2.position.x = -19; van.add(bumper2);
  [[1, 7], [1, -7]].forEach(([, z]) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(1.4, 3, 4), bas(COL.lamp));
    h.position.set(22.2, 12, z); van.add(h);
  });
  [[1, 7], [1, -7]].forEach(([, z]) => {
    const t = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3, 4), bas(COL.tail));
    t.position.set(-19.2, 12, z); van.add(t);
  });

  // عجلات + طاسات
  const tyre = new THREE.CylinderGeometry(7.2, 7.2, 5.2, 12);
  const hubGeo = new THREE.CylinderGeometry(3.2, 3.2, 5.6, 8);
  [[-11, 11], [13, 11], [-11, -11], [13, -11]].forEach(([wx, wz]) => {
    const w = new THREE.Mesh(tyre, pho(COL.wheel, { shininess: 12 }));
    w.rotation.x = Math.PI / 2;
    w.position.set(wx, 7.2, wz);
    van.add(w);
    const hub = new THREE.Mesh(hubGeo, pho(COL.hub, { shininess: 80 }));
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, 7.2, wz);
    van.add(hub);
  });
  return van;
}

// سحابة واحدة كخامة شفافة: مجموعات بقع ناعمة فوق بعضها، بتتحط على sprites في السما.
// sprite بيقابل الكاميرا دايمًا، فالسحابة بتبان كتلة مش مستطيل مايل.
function cloudTexture() {
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const puff = (x, y, r, a) => {
    const grd = g.createRadialGradient(x, y, r * 0.1, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,' + a + ')');
    grd.addColorStop(0.5, 'rgba(250,252,255,' + (a * 0.8) + ')');
    grd.addColorStop(1, 'rgba(246,250,255,0)');
    g.fillStyle = grd;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };
  for (let k = 0; k < 7; k++) {
    puff(58 + Math.random() * 140, 54 + Math.random() * 34, 24 + Math.random() * 26, 0.55 + Math.random() * 0.35);
  }
  for (let k = 0; k < 5; k++) {
    puff(70 + Math.random() * 116, 44 + Math.random() * 18, 16 + Math.random() * 16, 0.7 + Math.random() * 0.3);
  }
  const grd = g.createLinearGradient(0, H * 0.55, 0, H * 0.95);
  grd.addColorStop(0, 'rgba(150,176,208,0.22)');
  grd.addColorStop(1, 'rgba(150,176,208,0)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = grd; g.fillRect(0, H * 0.5, W, H * 0.5);
  g.globalCompositeOperation = 'source-over';
  return new THREE.CanvasTexture(c);
}

// هالة الشمس: خامة صغيرة بتتحط في اتجاه الشمس عشان السما يبقى فيها مصدر نور
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,250,225,0.95)');
  grd.addColorStop(0.25, 'rgba(255,238,190,0.55)');
  grd.addColorStop(0.6, 'rgba(255,226,170,0.16)');
  grd.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// نجيلة ورصيف بخامات: النجيلة الخضرا الفلات هي أول حاجة بتقول «لعبة رخيصة»
function grassTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a7c46'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, r = 8 + Math.random() * 30;
    const v = Math.random();
    g.fillStyle = v < 0.5 ? 'rgba(58,104,54,.55)' : (v < 0.8 ? 'rgba(96,132,72,.45)' : 'rgba(126,120,72,.35)');
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = 'rgba(' + (40 + Math.random() * 60 | 0) + ',' + (80 + Math.random() * 60 | 0) + ',40,.5)';
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(26, 26);
  return t;
}

function pavementTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#a8b1bb'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) {
    for (let x = 0; x < 128; x += 32) {
      const v = 158 + Math.random() * 34;
      g.fillStyle = 'rgb(' + (v | 0) + ',' + (v + 6 | 0) + ',' + (v + 14 | 0) + ')';
      g.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  return t;
}

// أسفلت بخامة: نقط وحبيبات صغيرة بدل لون واحد مسطح
function asphaltTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#3b4657'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const v = 40 + Math.random() * 60;
    g.fillStyle = 'rgba(' + v + ',' + (v + 8) + ',' + (v + 18) + ',.5)';
    g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(12, 12);
  return t;
}

export function createStreet(container, world, opts) {
  opts = opts || {};
  const onFps = opts.onFps || function () {};
  const reduce = !!opts.reduce;
  const size = () => ({
    w: Math.max(120, container.clientWidth || 320),
    h: Math.max(120, container.clientHeight || 400),
  });
  let { w: W, h: H } = size();

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.setSize(W, H, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  // ضباب بعيد وخفيف: القريب منه كان بيحوّل المباني لأبيض باهت
  scene.fog = new THREE.Fog(0xd6e8f7, 900, 1700);

  const camera = new THREE.PerspectiveCamera(52, W / H, 0.5, 900);

  // سماء متدرجة: التدرّج مربوط بالأفق نفسه مش بنصف قطر الكرة، عشان الشريحة اللي
  // اللاعب شايفها في آخر الشارع تبان متدرجة فعلًا (فوق: أزرق، عند الأفق: باهت زي الضباب).
  const FOG_HEX = 0xd6e8f7;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(760, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new THREE.Color(0x2f74d0) },
        mid: { value: new THREE.Color(0x8cc4ee) },
        bot: { value: new THREE.Color(0xdcecfb) },
        haze: { value: new THREE.Color(FOG_HEX) },
      },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 haze; varying vec3 vP;' +
        'void main(){ vec3 d = normalize(vP); float h = clamp(d.y, -1.0, 1.0); float up = clamp(h, 0.0, 1.0);' +
        'vec3 c = mix(bot, mid, smoothstep(0.0, 0.13, up)); c = mix(c, top, smoothstep(0.08, 0.55, up));' +
        'c = mix(haze, c, smoothstep(-0.015, 0.045, h));' +
        'gl_FragColor = vec4(c,1.0); }',
    })
  );
  scene.add(sky);

  // سحاب: sprites على ارتفاع ١٠٥–٢٦٠ وعلى مسافة ٣٦٠–٦٥٠ من الكاميرا، يعني في نفس
  // الشريحة اللي اللاعب شايفها فوق سطوح العمارة. طبقتين (قريب واضح / بعيد باهت) للعمق.
  const cloudTex = cloudTexture();
  const clouds = new THREE.Group();
  const addCloud = (dist, y, scale, opacity, ang) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTex, transparent: true, opacity, depthWrite: false, fog: false,
    }));
    sp.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
    sp.scale.set(scale, scale * 0.46, 1);
    clouds.add(sp);
  };
  // التوزيع على الزاوية بالتساوي (مع رجّة صغيرة) مش عشوائي بالكامل: كل اتجاه في المدينة
  // لازم يبقى فيه سحاب قدام اللاعب، وإلا نص اللقطات تطلع سما فاضية.
  const cloudRing = (count, dist, yA, yB, sA, sB, oA, oB) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      addCloud(dist(), yA + Math.random() * (yB - yA), sA + Math.random() * (sB - sA), oA + Math.random() * (oB - oA), ang);
    }
  };
  cloudRing(12, () => 350 + Math.random() * 100, 100, 190, 150, 245, 0.5, 0.76);
  cloudRing(14, () => 510 + Math.random() * 140, 145, 270, 190, 330, 0.3, 0.5);
  scene.add(clouds);

  // هالة الشمس في نفس اتجاه ضوء الشمس، بتتحرك مع الكاميرا زي السما
  const SUN_DIR = new THREE.Vector3(-0.52, 0.5, 0.69).normalize();
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending, fog: false, opacity: 0.75,
  }));
  sunGlow.scale.set(420, 420, 1);
  scene.add(sunGlow);

  scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a52, 0.95));
  const sun = new THREE.DirectionalLight(0xfff2d8, 1.15);
  sun.position.set(-140, 210, 120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 520;
  sun.shadow.camera.left = -130;
  sun.shadow.camera.right = 130;
  sun.shadow.camera.top = 130;
  sun.shadow.camera.bottom = -130;
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x9fc3e8, 0.35);
  fill.position.set(160, 90, -140);
  scene.add(fill);

  const SPAN = world.roads.length ? world.roads[world.roads.length - 1] : 1500;
  const MAP = SPAN + 260;
  const roadW = opts.road || Math.max(40, (world.roads[1] - world.roads[0]) * 0.25);

  // أرضية + رصيف
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP, MAP), lam(0xffffff, { map: grassTexture() }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(SPAN / 2, -0.06, SPAN / 2);
  ground.receiveShadow = true;
  scene.add(ground);

  const roadMat = lam(0xffffff, { map: asphaltTexture() });
  const lineMat = bas(COL.line);
  const walkMat = lam(0xffffff, { map: pavementTexture() });
  const kerbMat = lam(COL.kerb);
  const procRoadGroup = new THREE.Group();
  scene.add(procRoadGroup);
  const procBldGroup = new THREE.Group();
  scene.add(procBldGroup);
  for (const r of world.roads) {
    const hRoad = new THREE.Mesh(new THREE.PlaneGeometry(MAP, roadW), roadMat);
    hRoad.rotation.x = -Math.PI / 2; hRoad.position.set(SPAN / 2, 0, r); procRoadGroup.add(hRoad);
    const vRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadW, MAP), roadMat);
    vRoad.rotation.x = -Math.PI / 2; vRoad.position.set(r, 0.004, SPAN / 2); procRoadGroup.add(vRoad);
    for (const s of [-1, 1]) {
      const walk = new THREE.Mesh(new THREE.PlaneGeometry(MAP, 12), walkMat);
      walk.rotation.x = -Math.PI / 2;
      walk.position.set(SPAN / 2, 0.012, r + s * (roadW / 2 + 6));
      procRoadGroup.add(walk);
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(MAP, 2.2, 2), kerbMat);
      kerb.position.set(SPAN / 2, 1.1, r + s * (roadW / 2 + 0.4));
      procRoadGroup.add(kerb);
    }
    for (let t = 40; t < SPAN; t += 96) {
      const hl = new THREE.Mesh(new THREE.PlaneGeometry(38, 3.2), lineMat);
      hl.rotation.x = -Math.PI / 2; hl.position.set(t, 0.02, r); procRoadGroup.add(hl);
      const vl = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 38), lineMat);
      vl.rotation.x = -Math.PI / 2; vl.position.set(r, 0.02, t); procRoadGroup.add(vl);
    }
  }

  // عمارات بخامات نوافذ
  const texA = windowTexture(2, 4, '#3a4a60');
  const texB = windowTexture(3, 6, '#46506b');
  const texC = windowTexture(2, 5, '#4d4258');
  const mats = [
    new THREE.MeshLambertMaterial({ map: texA }),
    new THREE.MeshLambertMaterial({ map: texB }),
    new THREE.MeshLambertMaterial({ map: texC }),
  ];
  const roofMat = lam(0x28323e);
  for (const b of world.buildings) {
    const hgt = 30 + Math.round(b.tone * 105);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, hgt, b.h), mats[Math.floor(b.tone * 3) % 3]);
    mesh.position.set(b.x + b.w / 2, hgt / 2, b.y + b.h / 2);
    procBldGroup.add(mesh);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 3, 3, b.h + 3), roofMat);
    roof.position.set(b.x + b.w / 2, hgt + 1.5, b.y + b.h / 2);
    procBldGroup.add(roof);
  }

  // ---- مدينة Kenney (CC0): مباني حقيقية + إشارات + شجر + أثاث شارع ----
  const treeShadowTex = blobShadow(1, 0.55).material.map;
  const cityGroup = new THREE.Group();
  scene.add(cityGroup);
  const CITY_MODELS = [
    ['models/city/Big Building.glb', 'bld'],
    ['models/city/Brown Building.glb', 'bld'],
    ['models/city/Building Red Corner.glb', 'bld'],
    ['models/city/Building Green.glb', 'bld'],
    ['models/city/Tree.glb', 'tree'],
    ['models/city/light-square.glb', 'lamp'],
    ['models/city/traffic-light-object-horizontal.glb', 'signal'],
    ['models/city/road-sign-stop.glb', 'sign'],
    ['models/city/Pizza Corner.glb', 'bld'],
    ['models/city/Building Red.glb', 'bld'],
    ['models/city/Bus Stop.glb', 'prop'],
    ['models/city/Bench.glb', 'prop'],
    ['models/city/car-a.glb', 'car'],
    ['models/city/car-b.glb', 'car'],
    ['models/city/car-c.glb', 'car'],
  ];
  import('/vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    const gl = new GLTFLoader();
    Promise.all(CITY_MODELS.map(([url, kind]) => new Promise((res) => {
      gl.load(new URL(url, import.meta.url).href, (g) => {
        const m = g.scene;
        m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        const bb = new THREE.Box3().setFromObject(m);
        const sz = bb.getSize(new THREE.Vector3());
        res({ kind, m, sz });
      }, undefined, () => res(null));
    }))).then((list) => {
      const models = list.filter(Boolean);
      if (disposed || !models.length) return;
      const blds = models.filter((x) => x.kind === 'bld');
      const trees = models.filter((x) => x.kind === 'tree');
      const lamps = models.filter((x) => x.kind === 'lamp');
      const signals = models.filter((x) => x.kind === 'signal');
      const signs = models.filter((x) => x.kind === 'sign');
      const props = models.filter((x) => x.kind === 'prop');
      const cars = models.filter((x) => x.kind === 'car');
      if (blds.length) {
        world.buildings.forEach((b, i) => {
          if (i % 11 === 7) return;                       // بلوك فاضي (ساحة/جراج)
          const src = blds[i % blds.length];
          const m = src.m.clone(true);
          const k = Math.min((b.w * 0.74) / src.sz.x, (b.h * 0.74) / src.sz.z) * (0.85 + ((i * 7) % 5) * 0.09);
          m.scale.setScalar(k);
          // المبنى اللي جاي من الموديل من غير خامة بيفضل صندوق فاضي:
          // بنكسيه خامة شبابيك مكررة بمقاس يتناسب مع حجمه
          m.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            const mat = o.material;
            if (!mat.color) return;
            // خامة بدون صورة (أو صورة فشلت) = مبنى لون واحد فاتح في وسط المدينة
            const hasArt = !!(mat.map && mat.map.image);
            if (hasArt) return;
            const lum = (mat.color.r + mat.color.g + mat.color.b) / 3;
            if (lum < 0.28) return;
            o.material = mat.clone();
            // لون واجهة مختلف لكل مبنى: نفس الشكل بلون واحد كان بيبان كأنه نسخة مكررة
            const tones = ['#7d6a5c', '#8d7566', '#6f6a63', '#96806a', '#6b6f74', '#8a6f60'];
            const tone = tones[(b.x + b.y) % tones.length | 0];
            o.material.map = windowTexture(Math.max(2, Math.round(b.w / 24)), Math.max(2, Math.round(b.h / 20)), tone);
            o.material.color.setHex(0xffffff);
            o.material.needsUpdate = true;
          });
          const bb2 = new THREE.Box3().setFromObject(m);
          const c2 = bb2.getCenter(new THREE.Vector3());
          m.position.set(b.x + b.w / 2 - c2.x, -bb2.min.y, b.y + b.h / 2 - c2.z);
          cityGroup.add(m);
        });
        procBldGroup.visible = false;
      }
      // إشارات مرور على التقاطعات + لمبات شارع + لافتات
      if (signals.length || lamps.length || signs.length) {
        let k = 0;
        world.roads.forEach((rx) => {
          world.roads.forEach((ry) => {
            const src = signals.length ? signals[k % signals.length] : null;
            if (src) {
              const m = src.m.clone(true);
              const sc = 14 / Math.max(0.05, src.sz.y);
              m.scale.setScalar(sc);
              m.position.set(rx + roadW * 0.55, 0, ry + roadW * 0.55);
              m.rotation.y = k % 2 ? Math.PI / 2 : 0;
              cityGroup.add(m);
            }
            if (lamps.length && k % 2 === 0) {
              const lp = lamps[k % lamps.length];
              const m2 = lp.m.clone(true);
              const sc2 = 26 / Math.max(0.05, lp.sz.y);
              m2.scale.setScalar(sc2);
              m2.position.set(rx - roadW * 0.6, 0, ry + roadW * 0.6);
              cityGroup.add(m2);
            }
            if (signs.length && k % 3 === 0) {
              const sg = signs[k % signs.length];
              const m3 = sg.m.clone(true);
              const k3 = Math.min(2.5, 10 / Math.max(2, sg.sz.y || 0));
            if (!isFinite(k3) || k3 <= 0) return;
            m3.scale.setScalar(k3);
              m3.position.set(rx + roadW * 0.5, 0, ry - roadW * 0.6);
              cityGroup.add(m3);
            }
            k++;
          });
        });
      }
      // شجر على الأرصفة
      if (trees.length) {
        let n = 0;
        world.roads.forEach((ry) => {
          for (let t = 30; t < SPAN - 30; t += 95) {
            const src = trees[n % trees.length];
            const m = src.m.clone(true);
            // الشجر بييجي أبيض من الموديل: بنلوّن الورق أخضر والجذع بنّي
            m.traverse((o) => {
              if (!o.isMesh || !o.material || !o.material.color) return;
              o.material = o.material.clone();
              const c = o.material.color;
              const lum = (c.r + c.g + c.b) / 3;
              o.material.color.setHex(lum > 0.45 ? 0x4b8b3b : 0x6b4a2f);
            });
            const k = Math.min(3.5, 30 / Math.max(2, src.sz.y || 0));
            if (!isFinite(k) || k <= 0) return;
            m.scale.setScalar(k);
            m.position.set(t, 0, ry + roadW / 2 + 11);
            // ظل بيضاوي تحت الشجرة: مش معتمد على shadowMap، فالشجر مش بيبان طاير
            const ts = new THREE.Mesh(new THREE.PlaneGeometry(26 * k, 26 * k), new THREE.MeshBasicMaterial({ map: treeShadowTex, transparent: true, depthWrite: false, opacity: 0.5 }));
            ts.rotation.x = -Math.PI / 2;
            ts.position.set(t, 0.25, ry + roadW / 2 + 11);
            cityGroup.add(ts);
            cityGroup.add(m);
            n++;
          }
        });
      }
      // عربيات متوقفة على جانب الطريق
      if (cars.length) {
        let n = 0;
        world.roads.forEach((ry) => {
          for (let t = 90; t < SPAN - 90; t += 260) {
            const src = cars[n % cars.length];
            const m = src.m.clone(true);
            const k = 14 / Math.max(0.05, Math.max(src.sz.x, src.sz.z));
            m.scale.setScalar(k);
            const side = n % 2 === 0 ? 1 : -1;
            m.position.set(t, 0, ry + side * (roadW / 2 - roadW * 0.18));
            m.rotation.y = side > 0 ? 0 : Math.PI;
            cityGroup.add(m);
            n++;
          }
        });
      }
      // أثاث: محطة باص وبنش قريبين من بعض التقاطعات
      if (props.length) {
        world.roads.forEach((ry, i) => {
          const src = props[i % props.length];
          const m = src.m.clone(true);
          // المقياس من أكبر بُعد أفقي مش من الارتفاع: محطة الباص عريضة وواطية،
          // فالقسمة على الارتفاع كانت بتضخّمها لدرجة إنها تغطي الكاميرا
          const widest = Math.max(src.sz.x || 0, src.sz.z || 0, 1);
          const k = Math.min(1.4, 14 / widest);
          if (!isFinite(k) || k <= 0) return;
          m.scale.setScalar(k);
          m.position.set(world.roads[Math.min(i + 2, world.roads.length - 1)], 0, ry + roadW / 2 + 10);
          cityGroup.add(m);
        });
      }
    }).catch(() => {});
  }).catch(() => {});

  // العربية: موديل GLB حقيقي (CC0) ولو لسه بيتحمّل بيبان الشكل البدائي مكانه
  const van = buildVan();
  van.scale.setScalar(0.62);
  scene.add(van);
  // موديل GLB حقيقي (Kenney CC0). لو المحمّل فشل لأي سبب، الشكل البدائي بيفضل مكانه
  // ومش بنكسر المشهد: التحميل جوه try وديناميكي.
  import('/vendor/GLTFLoader.js').then(({ GLTFLoader }) => {
    new GLTFLoader().load(
      new URL('models/delivery-flat.glb', import.meta.url).href,
      (g) => {
        try {
          if (disposed) return;
          const m = g.scene;
          // الموديل بييجي أبيض بالكامل، فبنلوّن الأجزاء الفاتحة بلون العربية
          // (الكاوتش والشبابيك الغامقة بتفضل زي ما هي)
          m.traverse((o) => {
            if (!o.isMesh) return;
            o.castShadow = true;
            if (!o.material) return;
            o.material.side = THREE.FrontSide;
            const c = o.material.color;
            if (c && (c.r + c.g + c.b) / 3 > 0.55) {
              o.material = o.material.clone();
              o.material.color.setHex(0xd94f3d);
            }
          });
          const box = new THREE.Box3().setFromObject(m);
          const size = box.getSize(new THREE.Vector3());
          const longest = Math.max(size.x, size.z) || 1;
          m.scale.setScalar(26 / longest);
          const box2 = new THREE.Box3().setFromObject(m);
          const c2 = box2.getCenter(new THREE.Vector3());
          m.position.set(-c2.x, -box2.min.y, -c2.z);
          m.rotation.y = size.x >= size.z ? Math.PI : Math.PI / 2;
          van.clear();
          van.add(m);
          glbLoaded = true;
        } catch (e) {}
      },
      undefined,
      () => {}
    );
  }).catch(() => {});

  const shadow = blobShadow(52, 0.8);
  scene.add(shadow);

  // عربيات في الشارع: قليل ورخيص. كل عربية جسم + كابينة + عجل، بتمشي في حارة وبتلف على
  // الشبكة (wrap) بدل ما تختفي. مالهاش تصادم مع اللاعب — منظر بس.
  const traffic = [];
  {
    const bodyMats = [0x2f6fb5, 0xd8b13a, 0x9aa3ad, 0x2f8f5b, 0xb5482f, 0x6d5bb5].map((c) => pho(c, { shininess: 55 }));
    const glassMat = pho(0x22303f, { shininess: 90 });
    const tyreMat = lam(0x161c24);
    const roads = (world && world.roads && world.roads.length) ? world.roads : [250, 500];
    const lane = roadW * 0.22;
    const makeCar = (i, axis, road, dir) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(9, 3.4, 20), bodyMats[i % bodyMats.length]);
      body.position.y = 4.2; body.castShadow = true; g.add(body);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(8, 3.2, 9), glassMat);
      cab.position.set(0, 7.2, -1.5); cab.castShadow = true; g.add(cab);
      [[-4.6, 6.4], [4.6, 6.4], [-4.6, -6.4], [4.6, -6.4]].forEach(([wx, wz]) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(1.6, 3.4, 3.4), tyreMat);
        w.position.set(wx, 1.7, wz); g.add(w);
      });
      // ظل بيضاوي تحت كل عربية: مش بيعتمد على shadowMap، فبيفضل موجود على الأجهزة الضعيفة
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), new THREE.MeshBasicMaterial({ map: blobShadow(1, 0.55).material.map, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.35; g.add(sh);
      g.rotation.y = axis === 'x' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      const t = 0; // بتتحدد بعدين بالتوزيع المتساوي
      if (axis === 'x') g.position.set(t, 0, road + dir * lane);
      else g.position.set(road + dir * lane, 0, t);
      scene.add(g);
      const entry = { g, axis, road, dir, lane, t, speed: 34 + Math.random() * 26 };
      traffic.push(entry);
      return entry;
    };
    // توزيع متساوي على طول الطريق: كل مسافة ١٨٠ وحدة فيها عربية، فأي لقطة فيها حركة
    const NX = 8, NZ = 8;
    for (let i = 0; i < NX; i++) {
      const c = makeCar(i, 'x', roads[i % roads.length], i % 2 ? 1 : -1);
      c.t = (i + 0.5) * (SPAN / NX);
    }
    for (let i = 0; i < NZ; i++) {
      const c = makeCar(i + NX, 'z', roads[(i + 1) % roads.length], i % 2 ? -1 : 1);
      c.t = (i + 0.5) * (SPAN / NZ);
    }
  }

  // مشاة على الرصيف: نفس فكرة العربيات بس أبطأ وعلى الرصيف، وكل واحد له ظل بيضاوي بسيط
  const walkers = [];
  {
    const shirtMats = [0xd9e3ee, 0xe8b6a0, 0x9fc4a8, 0xf0d59a, 0xb9c0e0].map((c) => lam(c));
    const skinMat = lam(0xd9a982);
    const shadowTex = blobShadow(12, 0.5).material.map;   // نفس خامة ظل الهدف
    const roads = (world && world.roads && world.roads.length) ? world.roads : [250, 500];
    const side = roadW / 2 + 21;
    const makeWalker = (i, axis, road, dir) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 2.7, 11, 8), shirtMats[i % shirtMats.length]);
      body.position.y = 8; body.castShadow = true; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(2.3, 8, 6), skinMat);
      head.position.y = 15; g.add(head);
      g.scale.setScalar(0.62);   // مقاس إنسان بالنسبة لعربية طولها ٢٠ وحدة
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.y = 0.3; g.add(sh);
      const t = (i + 0.5) * (SPAN / 8);
      if (axis === 'x') g.position.set(t, 0, road + dir * side);
      else g.position.set(road + dir * side, 0, t);
      scene.add(g);
      walkers.push({ g, axis, road, dir, side, t, speed: 7 + Math.random() * 7 });
    };
    for (let i = 0; i < 8; i++) makeWalker(i, 'x', roads[i % roads.length], i % 2 ? 1 : -1);
    for (let i = 0; i < 8; i++) makeWalker(i + 8, 'z', roads[(i + 1) % roads.length], i % 2 ? -1 : 1);
  }

  // علامة الهدف
  // إشارات المرور: عمود + ٣ لمبات، ولونها بيتغير من حالة اللعبة كل فريم
  const lights = [];
  (world && world.lights ? world.lights : []).forEach((l) => {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 26, 6), pho(0x39424f, { shininess: 20 }));
    pole.position.y = 13;
    g.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(5.6, 13, 4.2), pho(0x1b2028, { shininess: 8 }));
    head.position.y = 30;
    g.add(head);
    const lamps = [0xff5a5a, 0xffcf5a, 0x63e07a].map((c, i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1.7, 10, 8), bas(c, 0.25));
      m.position.set(0, 35 - i * 4.6, 2.3);
      m.material.transparent = true;
      m.material.opacity = 0.28;
      g.add(m);
      return m;
    });
    // الإشارة بتتحط على ركن التقاطع وبمقاس صغير عشان ما تسدّش الكاميرا
    g.scale.setScalar(0.4);
    g.position.set(l.x + 26, 0, l.y + 26);
    scene.add(g);
    lights.push({ g: g, lamps: lamps, x: l.x, y: l.y });
  });

  // الماشي وقت استلام الطلب
  const ped = new THREE.Group();
  const pedBody = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.0, 11, 10), bas(0xf2f5f7));
  pedBody.position.y = 8;
  ped.add(pedBody);
  const pedHead = new THREE.Mesh(new THREE.SphereGeometry(3.2, 10, 8), bas(0xffd7b0));
  pedHead.position.y = 15;
  ped.add(pedHead);
  ped.scale.setScalar(0.55);
  ped.visible = false;
  scene.add(ped);

  const marker = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(13, 21, 110, 14, 1, true),
    bas(COL.pickup, { transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 55;
  marker.add(beam);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(19, 2.4, 8, 22), bas(COL.pickup));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 1.6;
  marker.add(ring);
  const disc = blobShadow(56, 0.3);
  disc.position.y = 0.6;
  marker.add(disc);
  scene.add(marker);

  let disposed = false, glbLoaded = false, frames = 0, fpsAt = performance.now(), fps = 0, dbgTick = 0;
  let lowStreak = 0, qualityStep = 0;
  const camPos = new THREE.Vector3(0, 60, 0);
  let shake = 0, camReady = false, targetKind = 'pickup';

  function update(car, target, info, now) {
    if (!car || disposed) return;
    van.position.set(car.x, 0, car.y);
    van.rotation.y = -car.a;
    shadow.position.set(car.x, 0.05, car.y);
    if (target) {
      marker.visible = true;
      marker.position.set(target.x, 0, target.y);
      if (target.kind !== targetKind) {
        targetKind = target.kind;
        const col = target.kind === 'pickup' ? COL.pickup : COL.drop;
        beam.material.color.setHex(col);
        ring.material.color.setHex(col);
      }
    } else marker.visible = false;
    if (info && info.crash && !reduce) shake = 1;
    if (info && info.lights) {
      for (let i = 0; i < lights.length && i < info.lights.length; i++) {
        const st = info.lights[i];          // 0 = أحمر للاتجاه ده، 1 = أخضر
        const L = lights[i];
        if (L.lamps[0]) { L.lamps[0].material.opacity = st ? 0.16 : 0.95; }
        if (L.lamps[2]) { L.lamps[2].material.opacity = st ? 0.95 : 0.16; }
      }
    }
    if (info && info.ped) {
      ped.visible = true;
      ped.position.set(info.ped.x, 0, info.ped.y);
      if (!reduce) ped.rotation.y = (now / 600) % (Math.PI * 2);
    } else ped.visible = false;
    frame(now);
  }

  const BACK = 74, UP = 30, AHEAD = 118, LOOK_Y = 7;

  const desired = new THREE.Vector3();
  let lastFrameAt = 0;
  function frame(now) {
    if (disposed) return;
    const dt = lastFrameAt ? Math.min(0.05, (now - lastFrameAt) / 1000) : 0;
    lastFrameAt = now;
    const a = van.rotation.y;
    const fx = Math.cos(a), fz = -Math.sin(a); // اتجاه أنف العربية في العالم
    const car = van.position;
    desired.set(car.x - fx * BACK, UP, car.z - fz * BACK);
    if (!camReady) { camPos.copy(desired); camReady = true; }
    camPos.lerp(desired, reduce ? 1 : 0.16);
    if (!reduce && shake > 0.01) {
      camPos.x += (Math.random() - 0.5) * 7 * shake;
      camPos.z += (Math.random() - 0.5) * 7 * shake;
      shake *= 0.9;
    }
    camera.position.copy(camPos);
    camera.lookAt(car.x + fx * AHEAD, LOOK_Y, car.z + fz * AHEAD);
    sun.position.set(car.x - 110, 190, car.z + 100);
    sun.target.position.set(car.x, 0, car.z);
    sun.target.updateMatrixWorld();
    // المشاة: بيمشوا على الرصيف ويرجعوا من الأول لما يوصلوا الآخر
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      w.t += w.dir * w.speed * dt;
      if (w.t > SPAN - 30) w.t = 30; else if (w.t < 30) w.t = SPAN - 30;
      if (w.axis === 'x') w.g.position.set(w.t, 0, w.road + w.dir * w.side);
      else w.g.position.set(w.road + w.dir * w.side, 0, w.t);
      w.g.rotation.y = w.axis === 'x' ? (w.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (w.dir > 0 ? 0 : Math.PI);
    }
    // حركة العربيات: نفس الحارة، وبتلف لبداية الطريق لما توصل الآخر
    for (let i = 0; i < traffic.length; i++) {
      const c = traffic[i];
      c.t += c.dir * c.speed * dt;
      if (c.t > SPAN - 40) c.t = 40; else if (c.t < 40) c.t = SPAN - 40;
      if (c.axis === 'x') c.g.position.set(c.t, 0, c.road + c.dir * c.lane);
      else c.g.position.set(c.road + c.dir * c.lane, 0, c.t);
    }
    sky.position.copy(camPos);
    // السحاب بيلف حوالين الكاميرا ببطء شديد (دوران المجموعة نفسها، مفيش حساب لكل سحابة)
    clouds.position.copy(camPos);
    clouds.rotation.y = now * 0.000008;
    sunGlow.position.copy(camPos).addScaledVector(SUN_DIR, 620);

    if (!reduce && marker.visible) {
      ring.rotation.z = now / 700;
      const s = 1 + Math.sin(now / 400) * 0.07;
      ring.scale.set(s, s, s);
    }
    renderer.render(scene, camera);

    if (now - dbgTick > 400) {
      dbgTick = now;
      try {
        container.dataset.dbg = 'cam=' + camPos.toArray().map(Math.round).join(',') +
          ' van=' + car.toArray().map(Math.round).join(',') +
          ' rotY=' + a.toFixed(2) + ' d=' + Math.round(camPos.distanceTo(car)) +
          ' asp=' + camera.aspect.toFixed(2) + ' kids=' + scene.children.length + ' glb=' + (glbLoaded ? 1 : 0);
      } catch (e) {}
    }

    frames++;
    if (now - fpsAt >= QUALITY.windowMs) {
      fps = Math.round((frames * 1000) / (now - fpsAt));
      frames = 0; fpsAt = now;
      onFps(fps);
      // جودة تلقائية: لو الإطارات واطية نشيل الظلال الأول وبعدها نقلل الدقة
      if (fps > 0 && fps < QUALITY.shadowOffFps) lowStreak++; else lowStreak = 0;
      if (lowStreak >= QUALITY.shadowStreak && qualityStep === 0) {
        qualityStep = 1;
        renderer.shadowMap.enabled = false;
        scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { m.needsUpdate = true; }); } });
      } else if (lowStreak >= QUALITY.pixelStreak && qualityStep === 1) {
        qualityStep = 2;
        renderer.setPixelRatio(1);
        resize();
      }
    }
  }

  function resize() {
    const s = size();
    W = s.w; H = s.h;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
  }
  let ro = null;
  if (window.ResizeObserver) { ro = new ResizeObserver(resize); ro.observe(container); }

  return {
    update,
    fps: () => fps,
    quality: () => ({ ...QUALITY, step: qualityStep, shadows: !!renderer.shadowMap.enabled }),
    dispose() {
      disposed = true;
      if (ro) ro.disconnect();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
    },
  };
}
