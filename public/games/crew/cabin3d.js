import * as THREE from '/vendor/three.module.js';

const ANCHOR_IDS = [
  'seat-1', 'seat-2', 'seat-3', 'seat-4', 'seat-5', 'seat-6',
  'seat-7', 'seat-8', 'seat-9', 'seat-10', 'seat-11', 'seat-12',
  'galley', 'door', 'aisle-front', 'aisle-back',
];
const ALARM_TYPES = ['fire', 'leak', 'help'];
const SHIRTS = [0xd85b4a, 0x367db2, 0xd6a938, 0x7356a8, 0x398d69, 0xc7793c];
const SKINS = [0xf0c69d, 0xd9a77d, 0xa96f4d, 0xe5b88a, 0x79513d, 0xf2d0b0];

let root = null;
let anchors = null;
let alarmMarkers = null;
let alarmList = null;
let elapsed = 0;
let disposed = true;

function mat(color, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({ color, roughness });
}

function addBox(group, geometry, material, position, scale, shadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  group.add(mesh);
  return mesh;
}

function addAnchorPoint(map, id, x, y, z) {
  map[id] = new THREE.Vector3(x, y, z);
}

export function init(scene) {
  if (root) dispose();
  root = new THREE.Group();
  root.name = 'wasla-cabin-cross-section';
  anchors = Object.create(null);
  alarmMarkers = Object.create(null);
  alarmList = [];
  elapsed = 0;
  disposed = false;

  const materials = {
    floor: mat(0x52647a), floorEdge: mat(0x27384b), aisle: mat(0x71839a),
    wall: mat(0xd8e4ec), trim: mat(0x2c6795), ceiling: mat(0xf1f5f7),
    seat: mat(0x28689a), seatSide: mat(0x194c75), seatAccent: mat(0x9cc2d9),
    galley: mat(0xc7d4dc), galleyDark: mat(0x455c70), door: mat(0x316a91),
    window: mat(0x72b6d3), metal: mat(0xaab8c3),
  };

  // Main floor slab: its dark vertical edge makes the dollhouse cutaway legible.
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.floorEdge, [0, -0.11, 0], [5.2, 0.34, 12.4]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.floor, [0, 0.075, 0], [5.08, 0.08, 12.25]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.aisle, [0, 0.125, 0], [1.12, 0.025, 11.65], false);

  // Low side walls and end bulkheads keep the view open from above and the near side.
  for (const side of [-1, 1]) {
    addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.wall, [side * 2.48, 1.1, 0], [0.16, 2.25, 12.25]);
    addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.trim, [side * 2.38, 0.7, 0], [0.07, 0.13, 12.0]);
    for (let row = 0; row < 6; row++) {
      const z = 4.55 - row * 1.82;
      addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.window, [side * 2.385, 1.48, z], [0.025, 0.48, 0.78], false);
      addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.metal, [side * 2.36, 1.48, z], [0.04, 0.055, 0.88], false);
    }
  }
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.wall, [0, 1.12, -6.05], [5.0, 2.25, 0.16]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.wall, [0, 1.12, 6.05], [5.0, 2.25, 0.16]);
  // Ceiling is partial and lifted to emphasize the open cutaway.
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.ceiling, [0, 2.55, 0], [4.95, 0.12, 9.8], false);

  // Twelve repeated seats: six rows, one either side of the central aisle.
  const seatGeometry = new THREE.BoxGeometry(0.78, 0.22, 0.76);
  const backGeometry = new THREE.BoxGeometry(0.78, 0.72, 0.2);
  const seatMesh = new THREE.InstancedMesh(seatGeometry, materials.seat, 12);
  const backMesh = new THREE.InstancedMesh(backGeometry, materials.seat, 12);
  seatMesh.name = 'instanced-cabin-seats';
  backMesh.name = 'instanced-seat-backs';
  seatMesh.castShadow = seatMesh.receiveShadow = true;
  backMesh.castShadow = backMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const passengerPositions = [];
  let seatIndex = 0;
  for (let row = 0; row < 6; row++) {
    const z = 4.55 - row * 1.82;
    for (const side of [-1, 1]) {
      const x = side * 1.42;
      dummy.position.set(x, 0.43, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatMesh.setMatrixAt(seatIndex, dummy.matrix);
      dummy.position.set(x, 0.88, z - 0.27);
      dummy.updateMatrix();
      backMesh.setMatrixAt(seatIndex, dummy.matrix);
      passengerPositions.push([x, z]);
      addAnchorPoint(anchors, `seat-${seatIndex + 1}`, x, 1.15, z);
      seatIndex++;
    }
  }
  seatMesh.instanceMatrix.needsUpdate = true;
  backMesh.instanceMatrix.needsUpdate = true;
  root.add(seatMesh, backMesh);

  // Each seated passenger uses instanced torso and low-poly sphere head meshes.
  const torsoGeometry = new THREE.BoxGeometry(0.46, 0.58, 0.38);
  const headGeometry = new THREE.SphereGeometry(0.205, 8, 6);
  const torsoMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  const headMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const torsos = new THREE.InstancedMesh(torsoGeometry, torsoMaterial, 12);
  const heads = new THREE.InstancedMesh(headGeometry, headMaterial, 12);
  torsos.name = 'instanced-passenger-torsos';
  heads.name = 'instanced-passenger-heads';
  torsos.castShadow = torsos.receiveShadow = true;
  heads.castShadow = heads.receiveShadow = true;
  for (let i = 0; i < 12; i++) {
    const [x, z] = passengerPositions[i];
    dummy.position.set(x, 0.88, z + 0.12);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    torsos.setMatrixAt(i, dummy.matrix);
    torsos.setColorAt(i, new THREE.Color(SHIRTS[i % SHIRTS.length]));
    dummy.position.set(x, 1.29, z + 0.1);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);
    heads.setColorAt(i, new THREE.Color(SKINS[i % SKINS.length]));
  }
  torsos.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  if (torsos.instanceColor) torsos.instanceColor.needsUpdate = true;
  if (heads.instanceColor) heads.instanceColor.needsUpdate = true;
  root.add(torsos, heads);

  // A compact galley at the rear of the cabin.
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.galley, [-1.78, 1.0, -5.02], [1.05, 1.72, 1.38]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.galleyDark, [-1.78, 1.18, -4.30], [0.92, 0.16, 0.08]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.metal, [-1.78, 0.37, -4.24], [0.9, 0.09, 0.1]);
  addAnchorPoint(anchors, 'galley', -1.78, 1.04, -4.88);

  // Cabin door, frame, viewport and handle at the rear bulkhead.
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.door, [1.62, 1.15, -5.94], [1.12, 1.96, 0.12]);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.metal, [1.62, 1.55, -5.86], [0.42, 0.5, 0.035], false);
  addBox(root, new THREE.BoxGeometry(1, 1, 1), materials.metal, [1.24, 1.0, -5.84], [0.07, 0.28, 0.06], false);
  addAnchorPoint(anchors, 'door', 1.62, 1.1, -5.72);
  addAnchorPoint(anchors, 'aisle-front', 0, 0.2, 5.35);
  addAnchorPoint(anchors, 'aisle-back', 0, 0.2, -5.35);

  // Bright, soft-filled interior; only the directional key light casts a 1024² shadow map.
  const hemi = new THREE.HemisphereLight(0xf3f8ff, 0x788697, 1.8);
  hemi.name = 'cabin-hemisphere-light';
  root.add(hemi);
  const key = new THREE.DirectionalLight(0xfff3df, 2.1);
  key.name = 'cabin-key-light';
  key.position.set(-4.5, 8.5, 5.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -7;
  key.shadow.camera.right = 7;
  key.shadow.camera.top = 7;
  key.shadow.camera.bottom = -7;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 22;
  key.shadow.bias = -0.0005;
  key.shadow.radius = 3;
  root.add(key);

  // One marker set per anchor, created up front; toggling and animation allocate nothing.
  const markerGeometry = new THREE.SphereGeometry(0.17, 8, 6);
  const ringGeometry = new THREE.TorusGeometry(0.25, 0.035, 5, 12);
  const alarmMaterials = {
    fire: new THREE.MeshBasicMaterial({ color: 0xff412b, transparent: true, opacity: 0.96 }),
    leak: new THREE.MeshBasicMaterial({ color: 0x38c9ff, transparent: true, opacity: 0.96 }),
    help: new THREE.MeshBasicMaterial({ color: 0xffd447, transparent: true, opacity: 0.96 }),
  };
  const ringMaterials = {
    fire: new THREE.MeshBasicMaterial({ color: 0xff8a45, transparent: true, opacity: 0.75 }),
    leak: new THREE.MeshBasicMaterial({ color: 0x7ce2ff, transparent: true, opacity: 0.75 }),
    help: new THREE.MeshBasicMaterial({ color: 0xffef8a, transparent: true, opacity: 0.75 }),
  };
  for (const id of ANCHOR_IDS) {
    const position = anchors[id];
    for (const type of ALARM_TYPES) {
      const marker = new THREE.Group();
      marker.name = `alarm-${type}-${id}`;
      marker.position.set(position.x, position.y + 0.38, position.z);
      marker.visible = false;
      const orb = new THREE.Mesh(markerGeometry, alarmMaterials[type]);
      const ring = new THREE.Mesh(ringGeometry, ringMaterials[type]);
      ring.rotation.x = Math.PI / 2;
      orb.castShadow = false;
      ring.castShadow = false;
      marker.add(orb, ring);
      marker.userData.ring = ring;
      marker.userData.phase = (ANCHOR_IDS.indexOf(id) * 3 + ALARM_TYPES.indexOf(type) * 7) % 19;
      root.add(marker);
      alarmMarkers[`${id}:${type}`] = marker;
      alarmList.push(marker);
    }
  }

  scene.add(root);
  return root;
}

export function update(dt) {
  if (disposed || !alarmMarkers) return;
  elapsed += Number.isFinite(dt) ? dt : 0;
  for (let i = 0; i < alarmList.length; i++) {
    const marker = alarmList[i];
    if (!marker.visible) continue;
    const phase = elapsed * 4.2 + marker.userData.phase;
    const pulse = 0.88 + (Math.sin(phase) + 1) * 0.13;
    marker.scale.setScalar(pulse);
    marker.userData.ring.rotation.z = phase * 0.18;
  }
}

export function setAlarm(id, type, on) {
  if (disposed || !alarmMarkers || !anchors[id] || !ALARM_TYPES.includes(type)) return;
  const marker = alarmMarkers[`${id}:${type}`];
  if (marker) marker.visible = !!on;
}

export function getAnchorPoint(id) {
  if (!anchors || !anchors[id] || !root) return null;
  root.updateWorldMatrix(true, false);
  return root.localToWorld(anchors[id].clone());
}

export function dispose() {
  if (!root) return;
  const parent = root.parent;
  if (parent) parent.remove(root);

  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) {
      const list = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of list) {
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value && value.isTexture) textures.add(value);
        }
      }
    }
    if (object.isLight && object.shadow && object.shadow.map) {
      object.shadow.map.dispose();
      object.shadow.map = null;
    }
  });
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();

  root = null;
  anchors = null;
  alarmMarkers = null;
  alarmList = null;
  disposed = true;
}
