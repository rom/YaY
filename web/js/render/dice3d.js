// 3D dice renderer (three.js). Uses the same DiceSim as the 2D view, so a
// roll looks the same in both views and switching view mid-game is seamless.
//
// The simulation frame (x right, y towards the player, z up) is left-handed
// as seen on screen; three.js is right-handed, so positions map as
// (x, y, z) -> (x, z, y) and rotations are mirrored accordingly.

import * as THREE from '../../vendor/three.module.min.js';
import { PIPS } from './dicesim.js';
import { skin, mix } from './diceskins.js';

// BoxGeometry material order: +X, -X, +Y, -Y, +Z, -Z  -> die values
const FACE_VALUES = [2, 5, 1, 6, 3, 4];

function roundedCube(size = 1, radius = 0.12, seg = 6) {
  const g = new THREE.BoxGeometry(size, size, size, seg, seg, seg);
  const p = g.attributes.position;
  const h = size / 2, inner = h - radius;
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-inner, Math.min(inner, v.x)), Math.max(-inner, Math.min(inner, v.y)), Math.max(-inner, Math.min(inner, v.z)));
    v.sub(c).normalize().multiplyScalar(radius).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function faceTexture(value, sk, numbers, size = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(size * 0.4, size * 0.38, size * 0.05, size / 2, size / 2, size * 0.75);
  grd.addColorStop(0, mix(sk.body, '#ffffff', 0.12));
  grd.addColorStop(0.7, sk.body);
  grd.addColorStop(1, mix(sk.body, sk.shade, 0.45));
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  if (sk.wood) {
    g.globalAlpha = 0.22; g.strokeStyle = sk.shade; g.lineWidth = 3;
    for (let i = 0; i < 14; i++) { g.beginPath(); g.moveTo(0, i * 20 + 4); g.bezierCurveTo(size * 0.3, i * 20 + 14, size * 0.6, i * 20 - 8, size, i * 20 + 6); g.stroke(); }
    g.globalAlpha = 1;
  }
  const col = value === 1 || (value === 4 && sk === skin('ivory')) ? sk.one : sk.pip;
  if (numbers) {
    g.fillStyle = col;
    g.font = `bold ${size * 0.6}px Georgia, "Times New Roman", serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(value), size / 2, size * 0.54);
    if (value === 6) g.fillRect(size * 0.36, size * 0.82, size * 0.28, size * 0.04);
  } else {
    const pr = (value === 1 ? 0.12 : 0.085) * size;
    for (const [px, py] of PIPS[value]) {
      const x = size / 2 + px * size, y = size / 2 + py * size;
      const pg = g.createRadialGradient(x + pr * 0.3, y + pr * 0.35, pr * 0.1, x, y, pr);
      pg.addColorStop(0, mix(col, '#000000', 0.4));
      pg.addColorStop(0.8, col);
      pg.addColorStop(1, mix(col, sk.shade, 0.6));
      g.fillStyle = pg;
      g.beginPath(); g.arc(x, y, pr, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function noiseTexture(base, accent, size = 512, kind = 'felt') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  const d = img.data;
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * (kind === 'felt' ? 22 : 10);
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  if (kind === 'wood') {
    g.globalAlpha = 0.18; g.strokeStyle = accent; g.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const y = rnd() * size;
      g.beginPath(); g.moveTo(0, y);
      g.bezierCurveTo(size * 0.3, y + (rnd() - 0.5) * 30, size * 0.7, y + (rnd() - 0.5) * 30, size, y + (rnd() - 0.5) * 10);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Dice3D {
  constructor(canvas, sim) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    this.table = new THREE.Group();
    this.scene.add(this.table);
    this.skinId = 'ivory';
    this.numbers = false;
    this.focus = -1;
    this.hint = null;
    this.colors = { felt: '#1f6b3f', wood: '#5a3520', light: '#fff3dc' };
    this.ray = new THREE.Raycaster();
    this.rect = { x: 0, y: 0, w: 100, h: 100 };
    this.size = { w: 100, h: 100, dpr: 1 };
    this.dieGeo = roundedCube(1, 0.13, 7);

    const hemi = new THREE.HemisphereLight(0xfff6e8, 0x2a2018, 0.9);
    this.scene.add(hemi);
    this.key = new THREE.DirectionalLight(0xffffff, 2.3);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0004;
    this.key.shadow.radius = 4;
    this.scene.add(this.key, this.key.target);
    this.fill = new THREE.PointLight(0xffd9a0, 18, 40, 2);
    this.scene.add(this.fill);
    this.setSim(sim);
  }

  setSim(sim) {
    this.sim = sim;
    for (const m of this.meshes || []) { this.scene.remove(m.root); }
    this.meshes = sim.dice.map(() => {
      const root = new THREE.Group();
      const mesh = new THREE.Mesh(this.dieGeo, []);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.8, 48), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.8, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.012;
      ring.visible = false;
      root.add(mesh);
      this.scene.add(root, ring);
      return { root, mesh, ring };
    });
    this.buildMaterials();
    this.buildTable();
  }

  setSkin(id) { this.skinId = id; this.buildMaterials(); }
  setNumbers(b) { this.numbers = b; this.buildMaterials(); }
  setColors(c) { Object.assign(this.colors, c); this.buildTable(); this.key.color.set(this.colors.light || '#ffffff'); }

  buildMaterials() {
    const sk = skin(this.skinId);
    if (this.mats) for (const m of this.mats) { m.map.dispose(); m.dispose(); }
    this.mats = FACE_VALUES.map((v) => new THREE.MeshPhysicalMaterial({
      map: faceTexture(v, sk, this.numbers),
      roughness: 0.42 - sk.gloss * 0.25,
      clearcoat: sk.gloss,
      clearcoatRoughness: 0.18,
      sheen: sk.wood ? 0.3 : 0,
      transmission: sk.translucent ? 0.18 : 0,
      thickness: sk.translucent ? 0.8 : 0,
      emissive: sk.glow ? new THREE.Color(sk.pip) : new THREE.Color(0x000000),
      emissiveIntensity: sk.glow ? 0.05 : 0,
    }));
    for (const m of this.meshes) m.mesh.material = this.mats;
  }

  buildTable() {
    const { W, H } = this.sim;
    for (const c of this.table.children.slice()) { this.table.remove(c); c.geometry.dispose(); }
    const felt = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, H + 0.6), new THREE.MeshStandardMaterial({
      map: noiseTexture(this.colors.felt, '#000', 256, 'felt'), roughness: 0.95, metalness: 0,
    }));
    felt.material.map.repeat.set(W / 3, H / 3);
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.table.add(felt);
    const woodMat = new THREE.MeshStandardMaterial({ map: noiseTexture(this.colors.wood, '#1a0d05', 256, 'wood'), roughness: 0.45, metalness: 0.05 });
    const rim = 0.45, rh = 0.55;
    const parts = [
      [W + 0.6 + rim * 2, rh, rim, 0, -(H / 2 + 0.3 + rim / 2)],
      [W + 0.6 + rim * 2, rh * 0.6, rim, 0, H / 2 + 0.3 + rim / 2],
      [rim, rh, H + 0.6, -(W / 2 + 0.3 + rim / 2), 0],
      [rim, rh, H + 0.6, W / 2 + 0.3 + rim / 2, 0],
    ];
    for (const [w, h, d, x, z] of parts) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
      b.position.set(x, h / 2 - 0.02, z);
      b.castShadow = true; b.receiveShadow = true;
      this.table.add(b);
    }
  }

  resize(w, h, dpr, rect) {
    this.size = { w, h, dpr };
    this.rect = rect;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const { W, H } = this.sim;
    this.buildTable();
    // camera: look at the tray from the player's side, framing it into rect
    const aspect = w / h;
    this.camera.aspect = aspect;
    const elev = 0.95; // radians above the table
    const target = new THREE.Vector3(0, 0, 0.15 * H);
    // distance so the tray width fills rect.w on screen
    const fovV = THREE.MathUtils.degToRad(this.camera.fov);
    const fovH = 2 * Math.atan(Math.tan(fovV / 2) * aspect);
    const needW = (W + 1.6) / (rect.w / w);
    const needH = (H * Math.sin(elev) + 1.6) / (rect.h / h);
    const dist = Math.max(needW / 2 / Math.tan(fovH / 2), needH / 2 / Math.tan(fovV / 2));
    this.camera.position.set(0, Math.sin(elev) * dist, target.z + Math.cos(elev) * dist);
    this.camera.lookAt(target);
    // shift the projection so the table centre lands on the rect centre
    const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
    this.camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    this.camera.updateProjectionMatrix();
    this.key.position.set(-W * 0.35, 14, -H * 0.6);
    this.key.target.position.set(0, 0, 0);
    const sc = this.key.shadow.camera;
    sc.left = -W; sc.right = W; sc.top = H * 1.5; sc.bottom = -H * 1.5; sc.near = 1; sc.far = 40;
    sc.updateProjectionMatrix();
    this.fill.position.set(W * 0.4, 6, H);
  }

  render(t) {
    const { W, H } = this.sim;
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    this.sim.dice.forEach((d, i) => {
      const m = this.meshes[i];
      if (!m) return;
      m.root.visible = d.visible;
      m.root.position.set(d.x - W / 2, d.z, d.y - H / 2);
      m.root.quaternion.set(-d.q[1], -d.q[3], -d.q[2], d.q[0]);
      for (const mat of this.mats) { mat.transparent = d.alpha < 1; }
      m.mesh.scale.setScalar(1);
      const hinted = this.hint && this.hint[i] && !d.held;
      m.ring.visible = !!(d.visible && (d.held || i === this.focus || hinted));
      m.ring.position.set(d.x - W / 2, 0.012, d.y - H / 2);
      m.ring.material.color.set(i === this.focus ? 0xffffff : hinted ? 0x7dffaa : 0xffc94a);
      m.ring.material.opacity = 0.55 + 0.35 * pulse;
    });
    this.renderer.render(this.scene, this.camera);
  }

  pick(px, py) {
    const v = new THREE.Vector2((px / this.size.w) * 2 - 1, -(py / this.size.h) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hits = this.ray.intersectObjects(this.meshes.map((m) => m.mesh), false);
    if (!hits.length) return -1;
    return this.meshes.findIndex((m) => m.mesh === hits[0].object);
  }

  dispose() {
    this.renderer.dispose();
  }
}
