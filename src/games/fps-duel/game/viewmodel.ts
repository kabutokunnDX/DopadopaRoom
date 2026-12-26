import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { addMesh, addLimb } from './character';
import type { WeaponDef, Vec3Tuple } from '../shared/weapons';
import type { PlayerState } from '../shared/sim';

export interface ViewModelController {
  root: THREE.Group;
  shoot: () => void;
  setWeapon: (def: WeaponDef) => void;
  update: (p: PlayerState, moving: boolean, dt: number) => void;
  dispose: () => void;
}

const gltfCache = new Map<string, THREE.Group>();
const gltfLoader = new GLTFLoader();

export function createGrenadeMesh(): THREE.Group {
  const g = new THREE.Group();
  const olive = new THREE.MeshStandardMaterial({ color: 0x4b5a3c, roughness: 0.65, metalness: 0.15 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.85 });
  const band = new THREE.MeshStandardMaterial({ color: 0xd9a13b, roughness: 0.45, metalness: 0.25 });

  // Body
  const body = addMesh(g, new THREE.SphereGeometry(0.055, 10, 8), olive, 0, 0, 0, false);
  body.scale.set(0.86, 1.18, 0.86);
  // Subtle ribbed band
  addMesh(g, new THREE.TorusGeometry(0.049, 0.006, 5, 12), band, 0, 0.008, 0, false).rotation.x =
    Math.PI / 2;
  // Fuse cap
  addMesh(g, new THREE.CylinderGeometry(0.018, 0.022, 0.026, 8), steel, 0, 0.068, 0, false);
  // Spoon lever
  const lever = addMesh(g, new THREE.BoxGeometry(0.014, 0.095, 0.008), steel, 0, 0.032, 0.048, false);
  lever.rotation.x = -0.22;
  // Pull ring
  addMesh(g, new THREE.TorusGeometry(0.014, 0.0025, 4, 10), steel, 0.024, 0.072, 0.006, false);
  return g;
}

function buildFallbackModel(def: WeaponDef): THREE.Group {
  const grp = new THREE.Group();
  const slideMat = new THREE.MeshStandardMaterial({ color: 0x2f3439, roughness: 0.36, metalness: 0.78 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1e21, roughness: 0.72, metalness: 0.12 });
  if (def.fallbackType === 'rifle') {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7b4c28, roughness: 0.78, metalness: 0.05 });
    // Receiver
    addMesh(grp, new THREE.BoxGeometry(0.042, 0.065, 0.32), slideMat, 0, 0.0, -0.06, false);
    // Barrel & gas tube
    addMesh(grp, new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), slideMat, 0, 0.012, -0.35, false).rotation.x =
      Math.PI / 2;
    addMesh(grp, new THREE.BoxGeometry(0.034, 0.04, 0.18), woodMat, 0, 0.0, -0.24, false);
    // Front sight
    addMesh(grp, new THREE.BoxGeometry(0.01, 0.038, 0.012), slideMat, 0, 0.035, -0.44, false);
    // Curved mag
    const mag = addMesh(grp, new THREE.BoxGeometry(0.03, 0.15, 0.055), frameMat, 0, -0.095, -0.1, false);
    mag.rotation.x = -0.3;
    // Pistol grip
    const grip = addMesh(grp, new THREE.BoxGeometry(0.028, 0.1, 0.038), woodMat, 0, -0.065, 0.05, false);
    grip.rotation.x = 0.28;
    // Stock
    addMesh(grp, new THREE.BoxGeometry(0.034, 0.078, 0.24), woodMat, 0, -0.018, 0.2, false);
  } else if (def.fallbackType === 'knife') {
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.28, metalness: 0.88 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.85, metalness: 0.08 });
    // Handle
    addMesh(grp, new THREE.BoxGeometry(0.022, 0.03, 0.11), gripMat, 0, -0.004, 0.055, false);
    // Guard
    addMesh(grp, new THREE.BoxGeometry(0.028, 0.068, 0.014), slideMat, 0, 0.0, -0.004, false);
    // Blade body
    addMesh(grp, new THREE.BoxGeometry(0.006, 0.034, 0.145), bladeMat, 0, 0.002, -0.082, false);
    // Blade tip
    const tip = addMesh(grp, new THREE.ConeGeometry(0.018, 0.055, 4), bladeMat, 0, 0.002, -0.18, false);
    tip.rotation.x = -Math.PI / 2;
    tip.scale.set(0.24, 1, 1);
  } else {
    addMesh(grp, new THREE.BoxGeometry(0.028, 0.032, 0.17), slideMat, 0, 0.015, -0.02, false);
    addMesh(grp, new THREE.BoxGeometry(0.024, 0.02, 0.155), frameMat, 0, -0.008, -0.015, false);
    const grip = addMesh(grp, new THREE.BoxGeometry(0.024, 0.09, 0.038), frameMat, 0, -0.05, 0.04, false);
    grip.rotation.x = 0.22;
  }
  return grp;
}

function buildArms(def: WeaponDef): THREE.Group {
  const grp = new THREE.Group();
  const glove = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.75 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x6b603f, roughness: 0.95 });
  const arms: Array<[Vec3Tuple, Vec3Tuple]> =
    def.fallbackType === 'rifle'
      ? [
          [
            [0.015, -0.06, 0.06],
            [0.14, -0.18, 0.34],
          ],
          [
            [-0.015, -0.04, -0.18],
            [-0.18, -0.2, 0.16],
          ],
        ]
      : def.fallbackType === 'knife'
        ? [
            [
              [0.01, -0.015, 0.065],
              [0.12, -0.15, 0.28],
            ],
          ]
        : [
            [
              [0.012, -0.04, 0.055],
              [0.12, -0.17, 0.3],
            ],
            [
              [-0.018, -0.05, 0.045],
              [-0.17, -0.19, 0.24],
            ],
          ];
  for (const [hand, elbow] of arms) {
    addMesh(grp, new THREE.SphereGeometry(0.027, 12, 10), glove, hand[0], hand[1], hand[2], false).scale.set(
      1,
      1.25,
      1.2,
    );
    const mid: Vec3Tuple = [
      hand[0] + (elbow[0] - hand[0]) * 0.35,
      hand[1] + (elbow[1] - hand[1]) * 0.35,
      hand[2] + (elbow[2] - hand[2]) * 0.35,
    ];
    addLimb(grp, hand, mid, 0.023, glove, false);
    addLimb(grp, mid, elbow, 0.036, sleeve, false);
    for (let i = 0; i < 3; i++) {
      addLimb(
        grp,
        [hand[0] - 0.018, hand[1] + 0.014 - i * 0.018, hand[2] - 0.02],
        [hand[0] + 0.012, hand[1] + 0.012 - i * 0.018, hand[2] - 0.033],
        0.0085,
        glove,
        false,
      );
    }
  }
  return grp;
}

function applyBasisAndMaterial(m: THREE.Group, def: WeaponDef): void {
  m.position.set(...def.offset);
  const basisMatrix = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(...def.basis[0]),
    new THREE.Vector3(...def.basis[1]),
    new THREE.Vector3(...def.basis[2]),
  );
  m.quaternion.setFromRotationMatrix(basisMatrix);
  if (def.gunmetalOverride) {
    m.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const gm = new THREE.MeshStandardMaterial({
          color: 0x3b4046,
          metalness: 0.72,
          roughness: 0.38,
          side: THREE.DoubleSide,
        });
        obj.material = gm;
      }
    });
  }
}

export function createViewModel(
  scene: THREE.Scene,
  initialDef: WeaponDef,
  onError?: (err: unknown) => void,
): ViewModelController {
  const root = new THREE.Group();
  scene.add(root);

  const weaponPivot = new THREE.Group();
  root.add(weaponPivot);

  // 一人称グレネード構えモデル（G/グレネードボタン長押し時に表示）
  const grenadeHold = new THREE.Group();
  const heldGrenade = createGrenadeMesh();
  heldGrenade.scale.setScalar(1.1);
  grenadeHold.add(heldGrenade);
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.75 });
  addMesh(grenadeHold, new THREE.SphereGeometry(0.034, 12, 10), gloveMat, 0.02, -0.04, 0.03, false);
  grenadeHold.position.set(0.14, -0.14, -0.32);
  grenadeHold.visible = false;
  scene.add(grenadeHold);

  let disposed = false;
  let currentDef = initialDef;
  let kick = 0;
  let slash = 0;
  let time = 0;
  let adsBlend = 0;
  let grenadeBlend = 0;
  let activeLoadToken = 0;

  function clearPivot() {
    while (weaponPivot.children.length > 0) {
      const child = weaponPivot.children[0];
      weaponPivot.remove(child);
    }
  }

  function loadWeapon(def: WeaponDef) {
    currentDef = def;
    const token = ++activeLoadToken;
    clearPivot();
    weaponPivot.scale.setScalar(def.viewScale);
    weaponPivot.add(buildArms(def));

    const cached = gltfCache.get(def.model);
    if (cached) {
      const clone = cached.clone(true);
      applyBasisAndMaterial(clone, def);
      weaponPivot.add(clone);
      return;
    }

    const fallback = buildFallbackModel(def);
    weaponPivot.add(fallback);

    gltfLoader.load(
      def.model,
      ({ scene: m }) => {
        if (!gltfCache.has(def.model)) {
          gltfCache.set(def.model, m);
        }
        if (disposed || token !== activeLoadToken) return;
        fallback.visible = false;
        const clone = m.clone(true);
        applyBasisAndMaterial(clone, def);
        weaponPivot.add(clone);
      },
      undefined,
      (err) => {
        if (!disposed && token === activeLoadToken) onError?.(err);
      },
    );
  }

  loadWeapon(initialDef);

  return {
    root: weaponPivot,
    shoot() {
      if (currentDef.melee) {
        slash = 1;
      } else {
        kick = currentDef.recoil;
      }
    },
    setWeapon(def: WeaponDef) {
      if (def.id === currentDef.id) return;
      kick = 0;
      slash = 0;
      adsBlend = 0;
      loadWeapon(def);
    },
    update(p: PlayerState, moving: boolean, dt: number) {
      time += dt * (moving ? 10 : 1.5);
      kick *= Math.exp(-dt * (p.ads ? 18 : 14));
      slash = Math.max(0, slash - dt * 3.8);
      const targetAds = !currentDef.melee && p.ads && p.reload <= 0 && !p.grenadeHeld ? 1 : 0;
      adsBlend += (targetAds - adsBlend) * (1 - Math.exp(-dt * 18));
      const targetGrenade = p.grenadeHeld && p.hp > 0 ? 1 : 0;
      grenadeBlend += (targetGrenade - grenadeBlend) * (1 - Math.exp(-dt * 16));

      const bob = (moving ? 0.006 : 0.0015) * (1 - adsBlend * 0.82);
      const r =
        !currentDef.melee && p.reload > 0 && currentDef.reload > 0
          ? Math.sin(Math.PI * (1 - p.reload / currentDef.reload))
          : 0;
      const [hx, hy, hz] = currentDef.viewPos;
      const [ax, ay, az] = currentDef.adsPos;
      const px = hx + (ax - hx) * adsBlend;
      const py = hy + (ay - hy) * adsBlend - grenadeBlend * 0.28;
      const pz = hz + (az - hz) * adsBlend;

      if (currentDef.melee) {
        const swing = Math.sin(Math.PI * (1 - slash));
        weaponPivot.position.set(
          px - swing * 0.14 + Math.cos(time / 2) * bob * 1.4,
          py - swing * 0.05 + Math.sin(time) * bob * 1.4,
          pz - swing * 0.06,
        );
        weaponPivot.rotation.set(
          -0.12 - swing * 0.45 - grenadeBlend * 0.5,
          0.22 + swing * 0.95,
          -0.18 - swing * 0.55,
        );
      } else {
        const kickZ = kick * (0.042 - adsBlend * 0.02);
        const kickRot = kick * (0.18 - adsBlend * 0.09);
        weaponPivot.position.set(
          px + Math.cos(time / 2) * bob,
          py + Math.sin(time) * bob - r * 0.1,
          pz + kickZ,
        );
        weaponPivot.rotation.set(
          kickRot - r * 0.5 - grenadeBlend * 0.55,
          0.02 * (1 - adsBlend),
          r * 0.8,
        );
      }
      weaponPivot.visible = p.hp > 0 && grenadeBlend < 0.92;

      grenadeHold.visible = p.hp > 0 && grenadeBlend > 0.08;
      grenadeHold.position.set(
        0.15 + Math.cos(time / 2) * 0.004,
        -0.28 + grenadeBlend * 0.17 + Math.sin(time) * 0.004,
        -0.31 - grenadeBlend * 0.04,
      );
      grenadeHold.rotation.set(0.15 - grenadeBlend * 0.22, -0.35, -0.18);
    },
    dispose() {
      disposed = true;
      weaponPivot.removeFromParent();
      grenadeHold.removeFromParent();
      grenadeHold.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    },
  };
}
