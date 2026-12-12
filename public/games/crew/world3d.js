// Procedural flight-simulator world. Reuses the repo's existing Three.js module.
import * as THREE from '/vendor/three.module.js';

const TAU = Math.PI * 2;
const world = new THREE.Group();
const ownedGeometries = new Set();
const ownedMaterials = new Set();
const animatedClouds = [];
let cloudMesh = null;
let hemisphereLight = null;
let directionalLight = null;
const skyUniforms = { time: { value: 0 } };
const scratch = new THREE.Object3D();
let activeScene = null;
let elapsed = 0;
let isInitialized = false;

function geometry(g) { ownedGeometries.add(g); return g; }
function material(m) { ownedMaterials.add(m); return m; }
function basic(color, extra) { return material(new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {}))); }
function lambert(color, extra) { return material(new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {}))); }
function instanced(geo, mat, count, name) {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = name;
  mesh.frustumCulled = true;
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  world.add(mesh);
  return mesh;
}
function setTransform(target, index, x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0) {
  scratch.position.set(x, y, z);
  scratch.rotation.set(rx, ry, rz);
  scratch.scale.set(sx, sy, sz);
  scratch.updateMatrix();
  target.setMatrixAt(index, scratch.matrix);
}

function makeSky() {
  const skyGeometry = geometry(new THREE.SphereGeometry(480, 24, 14));
  const skyMaterial = material(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `varying vec3 vDirection; void main(){ vDirection=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      uniform float time; varying vec3 vDirection;
      void main(){
        float h=clamp(vDirection.y*0.5+0.5,0.0,1.0);
        float day=0.5+0.5*cos(time*0.035);
        vec3 nightTop=vec3(0.035,0.075,0.19), nightHorizon=vec3(0.12,0.22,0.36);
        vec3 dayTop=vec3(0.11,0.43,0.83), dayHorizon=vec3(0.72,0.87,0.96);
        vec3 duskTop=vec3(0.29,0.20,0.42), duskHorizon=vec3(0.98,0.49,0.29);
        float dusk=pow(max(0.0,1.0-abs(day-0.5)*4.0),2.0);
        vec3 top=mix(nightTop,dayTop,day); vec3 horizon=mix(nightHorizon,dayHorizon,day);
        top=mix(top,duskTop,dusk*0.8); horizon=mix(horizon,duskHorizon,dusk);
        float band=smoothstep(0.02,0.95,h);
        vec3 col=mix(horizon,top,band);
        float stars=step(0.9985,fract(sin(dot(floor(vDirection.xz*1200.0),vec2(12.9898,78.233)))*43758.5453));
        col+=stars*(1.0-day)*smoothstep(0.22,0.75,h)*0.75;
        gl_FragColor=vec4(col,1.0);
      }`
  }));
  const dome = new THREE.Mesh(skyGeometry, skyMaterial);
  dome.name = 'crew-world-sky';
  dome.frustumCulled = false;
  world.add(dome);
}

function makeIslands() {
  const islandMat = lambert(0x478653);
  const shoreMat = lambert(0xd9c38a);
  const rockMat = lambert(0x536f73);
  const islandGeo = geometry(new THREE.SphereGeometry(1, 18, 10));
  const shoreGeo = geometry(new THREE.SphereGeometry(1, 18, 8));
  const rockGeo = geometry(new THREE.ConeGeometry(1, 1, 7, 1));
  const locations = [
    { x: 0, z: -18, sx: 34, sz: 24, sy: 4.3 },
    { x: -73, z: -84, sx: 24, sz: 19, sy: 3.5 },
    { x: 82, z: -112, sx: 29, sz: 22, sy: 3.9 }
  ];
  const land = new THREE.Group(); land.name = 'three-islands'; world.add(land);
  for (let i = 0; i < locations.length; i++) {
    const p = locations[i];
    const shore = new THREE.Mesh(shoreGeo, shoreMat);
    shore.position.set(p.x, -0.35, p.z); shore.scale.set(p.sx * 1.07, p.sy * 0.68, p.sz * 1.07); land.add(shore);
    const island = new THREE.Mesh(islandGeo, islandMat);
    island.position.set(p.x, 0.25, p.z); island.scale.set(p.sx, p.sy, p.sz); land.add(island);
    if (i > 0) {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(p.x + (i ? -4 : 0), p.sy * 0.6, p.z - 2);
      rock.scale.set(9, 12, 8); rock.rotation.z = 0.11; land.add(rock);
    }
  }
}

function makeCityAndRunway() {
  const boxGeo = geometry(new THREE.BoxGeometry(1, 1, 1));
  const buildingMat = lambert(0xd5d0c5);
  const buildings = instanced(boxGeo, buildingMat, 88, 'city-buildings-instanced');
  const facadeColors = [0xd8c9a5, 0xd8e0df, 0xe8dccb, 0x9bb2bd, 0xf0e8d8, 0xc3c6b5];
  let n = 0;
  // Compact town around the inland edges of the runway.
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 11; col++) {
      const side = row < 2 ? -1 : 1;
      const lane = row % 2;
      const x = -30 + col * 6.0 + lane * 2.0;
      const z = side * (18 + lane * 8);
      const height = 8 + ((col * 7 + row * 11) % 5) * 3.8;
      const width = 4.7 + (col % 3) * 0.8;
      const depth = 5.0 + ((col + row) % 3) * 0.7;
      setTransform(buildings, n, x, height * 0.5, z, width, height, depth, (col % 2) * 0.05);
      buildings.setColorAt(n, new THREE.Color(facadeColors[(col * 3 + row) % facadeColors.length]));
      n++;
    }
  }
  buildings.count = n; buildings.instanceMatrix.needsUpdate = true;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;

  const runwayMat = lambert(0x343b43);
  const runway = new THREE.Mesh(geometry(new THREE.BoxGeometry(25, 0.35, 176)), runwayMat);
  runway.name = 'island-runway'; runway.position.set(0, 0.18, -5); world.add(runway);
  const apron = new THREE.Mesh(geometry(new THREE.BoxGeometry(39, 0.22, 42)), lambert(0x777c7c));
  apron.name = 'airport-apron'; apron.position.set(0, 0.16, 74); world.add(apron);
  const stripeGeo = geometry(new THREE.BoxGeometry(1.35, 0.08, 9));
  const stripeMat = basic(0xf6f2d5);
  const stripes = instanced(stripeGeo, stripeMat, 15, 'runway-centerline-instanced');
  for (let i = 0; i < 15; i++) setTransform(stripes, i, 0, 0.4, -76 + i * 10, 1, 1, 1);
  stripes.instanceMatrix.needsUpdate = true;
  const edgeGeo = geometry(new THREE.BoxGeometry(1.1, 0.08, 1.2));
  const edgeLights = instanced(edgeGeo, basic(0xf7e8a0), 40, 'runway-edge-markers-instanced');
  let e = 0;
  for (let i = 0; i < 20; i++) {
    const z = -91 + i * 9.1;
    setTransform(edgeLights, e++, -12.8, 0.38, z, 1, 1, 1);
    setTransform(edgeLights, e++, 12.8, 0.38, z, 1, 1, 1);
  }
  edgeLights.instanceMatrix.needsUpdate = true;
}

function makeTrees() {
  const count = 96;
  const trunkGeo = geometry(new THREE.CylinderGeometry(0.38, 0.58, 4.2, 6, 1));
  const crownGeo = geometry(new THREE.ConeGeometry(2.45, 6.5, 7, 1));
  const trunks = instanced(trunkGeo, lambert(0x71543a), count, 'island-trees-trunks-instanced');
  const crowns = instanced(crownGeo, lambert(0x317044), count, 'island-trees-crowns-instanced');
  let written = 0;
  for (let i = 0; i < count; i++) {
    const island = i < 58 ? 0 : (i < 77 ? 1 : 2);
    const base = island === 0 ? { x: 0, z: -18, rx: 25, rz: 17 } : island === 1 ? { x: -73, z: -84, rx: 15, rz: 11 } : { x: 82, z: -112, rx: 19, rz: 13 };
    const k = i < 58 ? i : i < 77 ? i - 58 : i - 77;
    const a = k * 2.399963229728653;
    const radius = Math.sqrt((k + 0.5) / (island === 0 ? 58 : 19));
    const x = base.x + Math.cos(a) * base.rx * radius;
    const z = base.z + Math.sin(a) * base.rz * radius;
    if (island === 0 && Math.abs(x) < 17 && z > -93 && z < 83) continue;
    const scale = 0.72 + (i % 5) * 0.09;
    const y = 2.7 + (island === 0 ? 0 : 1.2);
    setTransform(trunks, written, x, y, z, scale, scale, scale, a * 0.1);
    setTransform(crowns, written, x, y + 4.3 * scale, z, scale, scale, scale, a * 0.1);
    crowns.setColorAt(written, new THREE.Color([0x286a3e, 0x367a45, 0x43824a, 0x2d754d][i % 4]));
    written++;
  }
  trunks.count = written; crowns.count = written;
  trunks.instanceMatrix.needsUpdate = true; crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
}

function makeSea() {
  const sea = new THREE.Mesh(geometry(new THREE.PlaneGeometry(1200, 1200, 1, 1)), lambert(0x187fa0));
  sea.name = 'open-sea'; sea.rotation.x = -Math.PI / 2; sea.position.y = -1.8; world.add(sea);
  const glintGeo = geometry(new THREE.PlaneGeometry(2.2, 0.55));
  const glints = instanced(glintGeo, basic(0x91d9d9, { transparent: true, opacity: 0.26, depthWrite: false }), 220, 'sea-glints-instanced');
  for (let i = 0; i < 220; i++) {
    const x = ((i * 73) % 500) - 250;
    const z = -((i * 137) % 420) - 25;
    setTransform(glints, i, x, -1.74 + (i % 3) * 0.006, z, 0.65 + (i % 5) * 0.25, 0.7, 0.7 + (i % 7) * 0.12, (i * 0.73) % TAU, -Math.PI / 2);
  }
  glints.instanceMatrix.needsUpdate = true;
}

function makeClouds() {
  // Eight low-poly lobes per cloud, with one shared instanced mesh for every lobe.
  const cloudCount = 22;
  const puffsPerCloud = 7;
  const total = cloudCount * puffsPerCloud;
  const puffGeo = geometry(new THREE.SphereGeometry(1, 8, 5));
  const puffMat = lambert(0xf7fbff);
  const puffs = instanced(puffGeo, puffMat, total, 'cloud-puffs-instanced');
  cloudMesh = puffs;
  const cluster = [
    [-1.5, 0.0, 0.0, 2.0, 0.8, 1.2], [-0.65, 0.45, 0.2, 2.2, 1.3, 1.5],
    [0.5, 0.35, -0.1, 2.45, 1.45, 1.7], [1.65, 0.0, 0.1, 1.85, 0.85, 1.2],
    [-0.1, -0.18, 0.3, 2.6, 0.72, 1.55], [0.9, 0.55, 0.35, 1.65, 1.0, 1.3],
    [-1.9, -0.12, -0.18, 1.4, 0.72, 0.9]
  ];
  for (let c = 0; c < cloudCount; c++) {
    const angle = c * 2.399963229728653;
    const orbit = 145 + (c % 5) * 34;
    const x = Math.cos(angle) * orbit;
    const z = -45 - ((c * 61) % 280);
    const y = 48 + (c % 6) * 8;
    const wind = 0.55 + (c % 4) * 0.12;
    for (let p = 0; p < puffsPerCloud; p++) {
      const t = cluster[p]; const idx = c * puffsPerCloud + p;
      setTransform(puffs, idx, x + t[0] * 1.5, y + t[1] * 1.5, z + t[2] * 1.5, t[3], t[4], t[5]);
    }
    animatedClouds.push({ x, y, z, wind, start: c * 8.1, scale: 1.5, index: c });
  }
  puffs.instanceMatrix.needsUpdate = true;
  puffs.userData.cluster = cluster;
  puffs.userData.perCloud = puffsPerCloud;
  puffs.userData.mesh = puffs;
}

function refreshCloudMatrices() {
  const puffs = cloudMesh;
  if (!puffs) return;
  const cluster = puffs.userData.cluster;
  const perCloud = puffs.userData.perCloud;
  for (let c = 0; c < animatedClouds.length; c++) {
    const cloud = animatedClouds[c];
    const phase = (elapsed * cloud.wind * 0.012 + cloud.start) % 1;
    const x = ((cloud.x + elapsed * cloud.wind * 0.8 + 220) % 440) - 220;
    const z = cloud.z + Math.sin(elapsed * 0.06 + cloud.start) * 2.5;
    for (let p = 0; p < perCloud; p++) {
      const t = cluster[p];
      setTransform(puffs, c * perCloud + p,
        x + t[0] * cloud.scale + phase * 0.4,
        cloud.y + t[1] * cloud.scale + Math.sin(elapsed * 0.7 + cloud.start) * 0.35,
        z + t[2] * cloud.scale, t[3] * cloud.scale, t[4] * cloud.scale, t[5] * cloud.scale);
    }
  }
  puffs.instanceMatrix.needsUpdate = true;
}

/** Add the flight world to an existing THREE.Scene. Safe to call once per module instance. */
export function init(scene) {
  if (isInitialized) dispose();
  activeScene = scene;
  elapsed = 0;
  cloudMesh = null;
  animatedClouds.length = 0;
  makeSky();
  makeSea();
  makeIslands();
  makeCityAndRunway();
  makeTrees();
  makeClouds();
  hemisphereLight = new THREE.HemisphereLight(0xd9efff, 0x365542, 1.35);
  hemisphereLight.name = 'crew-world-hemisphere-light';
  directionalLight = new THREE.DirectionalLight(0xfff1d2, 1.15);
  directionalLight.name = 'crew-world-directional-light';
  directionalLight.position.set(-110, 180, 90);
  world.add(hemisphereLight, directionalLight);
  scene.add(world);
  isInitialized = true;
  return world;
}

/** Advance the sky cycle and cloud drift; no temporary objects are allocated per frame. */
export function update(dt) {
  if (!isInitialized) return;
  elapsed += Math.max(0, Math.min(0.1, Number(dt) || 0));
  skyUniforms.time.value = elapsed;
  refreshCloudMatrices();
}

/** Detach the world and explicitly release every geometry, material, and any owned textures. */
export function dispose() {
  if (activeScene) activeScene.remove(world);
  if (hemisphereLight) world.remove(hemisphereLight);
  if (directionalLight) world.remove(directionalLight);
  hemisphereLight = null;
  directionalLight = null;
  world.traverse((object) => {
    if (object.geometry) ownedGeometries.add(object.geometry);
    const mats = object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : [];
    for (const mat of mats) {
      if (!mat) continue;
      for (const key of Object.keys(mat)) {
        const value = mat[key];
        if (value && value.isTexture) value.dispose();
      }
      ownedMaterials.add(mat);
    }
  });
  for (const g of ownedGeometries) g.dispose();
  for (const m of ownedMaterials) m.dispose();
  ownedGeometries.clear();
  ownedMaterials.clear();
  animatedClouds.length = 0;
  cloudMesh = null;
  while (world.children.length) world.remove(world.children[world.children.length - 1]);
  activeScene = null;
  isInitialized = false;
}
