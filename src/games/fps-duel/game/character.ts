import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PlayerState } from '../shared/sim';
import type { Vec3Tuple } from '../shared/weapons';

const UP = new THREE.Vector3(0, 1, 0);
const _vecA = new THREE.Vector3();
const _vecD = new THREE.Vector3();

const mat = (
  color: number,
  roughness = 0.85,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function createCamoTexture(colors: string[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = colors[0];
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) {
    g.fillStyle = colors[1 + (i % (colors.length - 1))];
    g.beginPath();
    g.ellipse(
      Math.random() * 256,
      Math.random() * 256,
      4 + Math.random() * 18,
      3 + Math.random() * 9,
      Math.random() * 3,
      0,
      Math.PI * 2,
    );
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(20, 15, 10, 0.55)');
  grad.addColorStop(0.55, 'rgba(20, 15, 10, 0.25)');
  grad.addColorStop(1, 'rgba(20, 15, 10, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  castShadow = true,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function addLimb(
  parent: THREE.Object3D,
  a: Vec3Tuple,
  b: Vec3Tuple,
  r: number,
  material: THREE.Material,
  castShadow = true,
): THREE.Mesh {
  _vecA.set(a[0], a[1], a[2]);
  _vecD.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = _vecD.length();
  const m = addMesh(parent, new THREE.CapsuleGeometry(r, len, 4, 10), material, 0, 0, 0, castShadow);
  m.position.copy(_vecA).addScaledVector(_vecD, 0.5);
  m.quaternion.setFromUnitVectors(UP, _vecD.normalize());
  return m;
}

const box = (
  p: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  r = 0.025,
) => addMesh(p, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)), m, x, y, z);

const ball = (
  p: THREE.Object3D,
  r: number,
  m: THREE.Material,
  x: number,
  y: number,
  z: number,
  phiStart?: number,
  phiLength?: number,
  thetaStart?: number,
  thetaLength?: number,
) =>
  addMesh(
    p,
    new THREE.SphereGeometry(r, 14, 10, phiStart, phiLength, thetaStart, thetaLength),
    m,
    x,
    y,
    z,
  );

export interface CharacterController {
  group: THREE.Group;
  flash: () => void;
  update: (p: PlayerState, dt: number) => void;
}

export function createCharacter(accent = 0xd9822b): CharacterController {
  const camoTex = createCamoTexture(['#8a7a55', '#5d5a3c', '#a89871', '#4a4330']);
  const cloth = mat(0xffffff, 0.95, 0, { map: camoTex });
  const vest = mat(0x3b3f30, 0.85, 0.05);
  const dark = mat(0x171717, 0.7, 0.1);
  const skin = mat(0xb98564, 0.65, 0);
  const steel = mat(0x222426, 0.32, 0.82);
  const lens = mat(0x221a10, 0.08, 0.9);
  const band = mat(accent, 0.55, 0, { emissive: accent, emissiveIntensity: 0.3 });

  const flashMaterials = [cloth, vest, dark, skin, steel];
  const root = new THREE.Group();
  const body = new THREE.Group();
  const upper = new THREE.Group();
  root.add(body);

  // Soft ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.58, 24);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: createContactShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.018;
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  // 脚（股関節と膝を分けて歩行アニメ）
  const legs = [-1, 1].map((s) => {
    const hip = new THREE.Group();
    const knee = new THREE.Group();
    hip.position.set(s * 0.13, 0.94, 0);
    knee.position.y = -0.44;
    hip.add(knee);
    body.add(hip);
    addLimb(hip, [0, 0, 0], [0, -0.42, 0], 0.1, cloth);
    addLimb(knee, [0, 0, 0], [0, -0.36, 0], 0.08, cloth);
    box(knee, 0.14, 0.13, 0.07, dark, 0, 0, -0.08);
    box(knee, 0.16, 0.15, 0.3, dark, 0, -0.42, -0.05, 0.06);
    box(knee, 0.17, 0.04, 0.32, steel, 0, -0.485, -0.05);
    box(hip, 0.07, 0.17, 0.13, vest, s * 0.11, -0.2, 0);
    return { hip, knee };
  });

  upper.position.y = 0.94;
  body.add(upper);
  const t = new THREE.Group();
  t.position.y = -0.94;
  upper.add(t); // 以下は足元基準の座標

  addLimb(t, [0, 1.04, 0], [0, 1.34, 0], 0.19, cloth).scale.z = 0.72;
  box(t, 0.42, 0.4, 0.32, vest, 0, 1.27, 0, 0.08);
  box(t, 0.4, 0.09, 0.29, dark, 0, 0.98, 0);
  for (const x of [-0.12, 0, 0.12]) {
    box(t, 0.1, 0.15, 0.07, vest, x, 1.14, -0.19);
    box(t, 0.1, 0.035, 0.08, dark, x, 1.22, -0.19);
  }
  box(t, 0.3, 0.34, 0.15, cloth, 0, 1.28, 0.23, 0.06);
  box(t, 0.07, 0.12, 0.05, dark, -0.13, 1.4, -0.17);
  addLimb(t, [0, 1.47, 0], [0, 1.56, 0], 0.07, dark);
  ball(t, 0.125, dark, 0, 1.65, 0);
  box(t, 0.15, 0.055, 0.04, skin, 0, 1.665, -0.11);
  box(t, 0.2, 0.065, 0.04, lens, 0, 1.715, -0.135);
  ball(t, 0.15, vest, 0, 1.71, 0.01, 0, Math.PI * 2, 0, Math.PI * 0.5);
  addMesh(t, new THREE.TorusGeometry(0.145, 0.016, 8, 28), dark, 0, 1.71, 0.01).rotation.x =
    Math.PI / 2;
  for (const s of [-1, 1]) {
    box(t, 0.05, 0.1, 0.08, dark, s * 0.14, 1.65, 0.01);
    ball(t, 0.11, cloth, s * 0.24, 1.41, 0);
  }

  // 両手で拳銃を構える腕
  addLimb(t, [0.25, 1.4, 0], [0.3, 1.18, -0.18], 0.075, cloth);
  addLimb(t, [0.3, 1.18, -0.18], [0.07, 1.37, -0.45], 0.058, cloth);
  addLimb(t, [-0.25, 1.4, 0], [-0.26, 1.17, -0.24], 0.075, cloth);
  addLimb(t, [-0.26, 1.17, -0.24], [-0.01, 1.34, -0.45], 0.058, cloth);
  addLimb(t, [0.27, 1.34, -0.05], [0.285, 1.29, -0.09], 0.083, band);
  ball(t, 0.062, dark, 0.045, 1.38, -0.48);
  ball(t, 0.058, dark, 0, 1.36, -0.48);
  box(t, 0.04, 0.05, 0.2, steel, 0.025, 1.44, -0.55, 0.008);
  box(t, 0.038, 0.12, 0.055, dark, 0.025, 1.37, -0.48, 0.01);

  let lx = 0;
  let lz = 0;
  let phase = 0;
  let fall = 0;
  let hitFlash = 0;
  let initialized = false;

  return {
    group: root,
    flash() {
      hitFlash = 0.09;
    },
    update(p: PlayerState, dt: number) {
      if (!initialized) {
        lx = p.x;
        lz = p.z;
        initialized = true;
      }
      const safeDt = Math.max(dt, 1e-4);
      const speed = Math.min(Math.hypot(p.x - lx, p.z - lz) / safeDt, 5);
      lx = p.x;
      lz = p.z;
      phase += speed * dt * 2.2;
      root.position.set(p.x, p.y, p.z);
      root.rotation.y = p.yaw;
      const c = p.crouch ? 1 : 0;
      legs.forEach(({ hip, knee }, i) => {
        const s = (Math.sin(phase + i * Math.PI) * speed) / 5;
        hip.rotation.x = s * 0.7 + c * 1.1;
        knee.rotation.x = -Math.max(0, -s) * 0.9 - c * 1.9;
      });
      body.position.y = -c * 0.34 + Math.abs(Math.sin(phase)) * speed * 0.008;
      upper.rotation.x = p.pitch * 0.6;
      fall = p.hp > 0 ? 0 : Math.min(1, fall + dt * 2.5);
      body.rotation.x = fall * fall * 1.5;
      contactShadow.visible = p.y < 0.8;

      if (hitFlash > 0) {
        hitFlash = Math.max(0, hitFlash - dt);
        const intensity = hitFlash > 0 ? 0.65 : 0;
        for (const m of flashMaterials) {
          m.emissive.setHex(0xffe0b0);
          m.emissiveIntensity = intensity;
        }
      }
    },
  };
}
