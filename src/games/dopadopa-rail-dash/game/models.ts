import * as THREE from 'three';
import { ProceduralTextures } from './textures';

export interface MaterialPalette {
  boxGeo: THREE.BoxGeometry;
  coinGeo: THREE.CylinderGeometry;
  sphereGeo: THREE.SphereGeometry;
  coneGeo: THREE.ConeGeometry;
  wheelGeo: THREE.CylinderGeometry;
  getMat: (
    color: number,
    opts?: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number },
  ) => THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createMaterialPalette(): MaterialPalette {
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const coinGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.09, 18);
  coinGeo.rotateZ(Math.PI / 2);
  const sphereGeo = new THREE.SphereGeometry(1, 12, 10);
  const coneGeo = new THREE.ConeGeometry(1, 1, 6);
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14);
  wheelGeo.rotateZ(Math.PI / 2);

  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const getMat = (
    color: number,
    opts?: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number },
  ): THREE.MeshStandardMaterial => {
    const r = opts?.roughness ?? 0.62;
    const m = opts?.metalness ?? 0.08;
    const e = opts?.emissive ?? 0x000000;
    const ei = opts?.emissiveIntensity ?? 0;
    const key = `${color}_${r}_${m}_${e}_${ei}`;
    let mat = cache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness: r,
        metalness: m,
        emissive: e,
        emissiveIntensity: ei,
      });
      cache.set(key, mat);
    }
    return mat;
  };

  return {
    boxGeo,
    coinGeo,
    sphereGeo,
    coneGeo,
    wheelGeo,
    getMat,
    dispose: () => {
      boxGeo.dispose();
      coinGeo.dispose();
      sphereGeo.dispose();
      coneGeo.dispose();
      wheelGeo.dispose();
      cache.forEach((m) => m.dispose());
      cache.clear();
    },
  };
}

export function makePart(
  pal: MaterialPalette,
  w: number,
  h: number,
  d: number,
  color: number,
  x = 0,
  y = 0,
  z = 0,
  opts?: { roughness?: number; metalness?: number; emissive?: number; emissiveIntensity?: number; castShadow?: boolean },
): THREE.Mesh {
  const m = new THREE.Mesh(pal.boxGeo, pal.getMat(color, opts));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (opts?.castShadow) {
    m.castShadow = true;
  }
  return m;
}

export interface PlayerRig {
  root: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  muzzleFlash: THREE.Mesh;
}

export function buildPlayerRig(pal: MaterialPalette, textures: ProceduralTextures): PlayerRig {
  const root = new THREE.Group();

  // Ground contact shadow beneath character
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.03;
  root.add(shadowPlane);

  const limb = (x: number, y: number, z: number, children: THREE.Object3D[]): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    children.forEach((c) => g.add(c));
    return g;
  };

  const cloth = { roughness: 0.78, metalness: 0.04, castShadow: true };
  const leather = { roughness: 0.42, metalness: 0.12, castShadow: true };
  const metal = { roughness: 0.25, metalness: 0.85, castShadow: true };
  const skin = { roughness: 0.65, metalness: 0.0, castShadow: true };

  const legL = limb(-0.17, 0.7, 0, [
    makePart(pal, 0.26, 0.5, 0.28, 0x2b3a67, 0, -0.25, 0, cloth),
    makePart(pal, 0.28, 0.18, 0.4, 0x1a1c22, 0, -0.6, -0.06, leather),
    makePart(pal, 0.29, 0.05, 0.41, 0xf2f4f8, 0, -0.66, -0.06, { roughness: 0.5, metalness: 0.05 }),
  ]);

  const legR = limb(0.17, 0.7, 0, [
    makePart(pal, 0.26, 0.5, 0.28, 0x2b3a67, 0, -0.25, 0, cloth),
    makePart(pal, 0.28, 0.18, 0.4, 0x1a1c22, 0, -0.6, -0.06, leather),
    makePart(pal, 0.29, 0.05, 0.41, 0xf2f4f8, 0, -0.66, -0.06, { roughness: 0.5, metalness: 0.05 }),
  ]);

  const armL = limb(-0.46, 1.42, 0, [
    makePart(pal, 0.2, 0.58, 0.22, 0xd23a30, 0, -0.29, 0, cloth),
    makePart(pal, 0.18, 0.18, 0.2, 0xffd2a8, 0, -0.65, 0, skin),
  ]);

  const muzzleFlash = new THREE.Mesh(
    pal.sphereGeo,
    new THREE.MeshBasicMaterial({ color: 0xffe478, transparent: true, opacity: 0.9 }),
  );
  muzzleFlash.scale.set(0.18, 0.18, 0.35);
  muzzleFlash.position.set(0, -1.32, 0);
  muzzleFlash.visible = false;

  const armR = limb(0.46, 1.42, 0, [
    makePart(pal, 0.2, 0.5, 0.22, 0xd23a30, 0, -0.25, 0, cloth),
    makePart(pal, 0.18, 0.18, 0.2, 0xffd2a8, 0, -0.56, 0, skin),
    // Blaster rifle body + metallic barrel + sight
    makePart(pal, 0.13, 0.56, 0.18, 0x202530, 0, -0.84, 0, metal),
    makePart(pal, 0.08, 0.2, 0.09, 0x7a869a, 0, -1.16, 0, metal),
    makePart(pal, 0.09, 0.14, 0.07, 0xffb703, 0, -0.92, -0.1, {
      roughness: 0.3,
      metalness: 0.4,
      emissive: 0xffa200,
      emissiveIntensity: 0.45,
    }),
    muzzleFlash,
  ]);
  armR.rotation.x = 1.45;

  // Torso, belt, collar, head, baseball cap, eyes, backpack
  root.add(
    legL,
    legR,
    armL,
    armR,
    makePart(pal, 0.72, 0.8, 0.4, 0xe8453c, 0, 1.05, 0, cloth),
    makePart(pal, 0.75, 0.1, 0.43, 0x262930, 0, 0.68, 0, leather),
    makePart(pal, 0.16, 0.11, 0.06, 0xffcc33, 0, 0.68, -0.21, metal),
    makePart(pal, 0.48, 0.1, 0.48, 0xffcf33, 0, 1.5, 0, cloth),
    makePart(pal, 0.42, 0.42, 0.42, 0xffd2a8, 0, 1.74, 0, skin),
    makePart(pal, 0.46, 0.17, 0.46, 0x2255cc, 0, 1.96, 0, cloth),
    makePart(pal, 0.42, 0.05, 0.26, 0x1b45a8, 0, 1.9, -0.3, cloth),
    makePart(pal, 0.07, 0.09, 0.03, 0x111111, -0.1, 1.76, -0.22, { roughness: 0.2 }),
    makePart(pal, 0.07, 0.09, 0.03, 0x111111, 0.1, 1.76, -0.22, { roughness: 0.2 }),
    makePart(pal, 0.5, 0.6, 0.25, 0x6b4a2a, 0, 1.1, 0.32, leather),
    makePart(pal, 0.44, 0.14, 0.06, 0xd8a657, 0, 1.24, 0.45, metal),
  );

  return { root, legL, legR, armL, armR, muzzleFlash };
}

const TRAIN_COLORS = [0xd9433a, 0x2f7de1, 0x2fa36b, 0xe0a526];

export function buildTrainGroup(pal: MaterialPalette, textures: ProceduralTextures): THREE.Group {
  const livery = TRAIN_COLORS[(Math.random() * TRAIN_COLORS.length) | 0];
  const g = new THREE.Group();

  const bodyMat = { roughness: 0.32, metalness: 0.38, castShadow: true };
  const trimMat = { roughness: 0.22, metalness: 0.8, castShadow: true };
  const darkMat = { roughness: 0.72, metalness: 0.25 };
  const glassMat = { roughness: 0.08, metalness: 0.2 };

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 10.6),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  g.add(shadow);

  // Undercarriage & bogies + steel wheels
  g.add(makePart(pal, 1.56, 0.24, 9.7, 0x262a33, 0, 0.24, 0, darkMat));
  for (const wz of [-3.6, -2.5, 2.5, 3.6]) {
    for (const wx of [-0.66, 0.66]) {
      const wheel = new THREE.Mesh(pal.wheelGeo, pal.getMat(0x525866, trimMat));
      wheel.position.set(wx, 0.24, wz);
      g.add(wheel);
    }
  }

  // Main painted carriage hull + white express stripe + silver roof deck + AC unit
  g.add(
    makePart(pal, 1.8, 1.28, 10.0, livery, 0, 0.88, 0, bodyMat),
    makePart(pal, 1.84, 0.24, 10.03, 0xf2f4f7, 0, 0.62, 0, { roughness: 0.35, metalness: 0.15 }),
    makePart(pal, 1.56, 0.09, 9.65, 0x9aa3ad, 0, 1.55, 0, trimMat),
    makePart(pal, 0.92, 0.14, 2.2, 0x6f7885, 0, 1.66, -1.4, darkMat),
    makePart(pal, 0.92, 0.14, 2.2, 0x6f7885, 0, 1.66, 1.8, darkMat),
    // Front cab windshield + destination LED + glowing twin headlights
    makePart(pal, 1.64, 0.48, 0.06, 0x161f2c, 0, 1.08, 5.02, glassMat),
    makePart(pal, 0.8, 0.14, 0.07, 0xff9f1c, 0, 1.38, 5.02, {
      roughness: 0.2,
      emissive: 0xff8800,
      emissiveIntensity: 0.8,
    }),
    makePart(pal, 0.32, 0.2, 0.07, 0xfff3b0, -0.56, 0.44, 5.03, {
      roughness: 0.15,
      emissive: 0xffe484,
      emissiveIntensity: 1.2,
    }),
    makePart(pal, 0.32, 0.2, 0.07, 0xfff3b0, 0.56, 0.44, 5.03, {
      roughness: 0.15,
      emissive: 0xffe484,
      emissiveIntensity: 1.2,
    }),
    // Front bumper / cowcatcher
    makePart(pal, 1.76, 0.14, 0.24, 0x2d333d, 0, 0.26, 5.06, trimMat),
  );

  // Side passenger windows
  for (let wz = -3.4; wz <= 3.4; wz += 1.7) {
    g.add(makePart(pal, 1.83, 0.36, 1.05, 0x1b2434, 0, 1.06, wz, glassMat));
  }

  return g;
}

export function buildCrateGroup(pal: MaterialPalette, textures: ProceduralTextures): THREE.Group {
  const g = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.crateWood,
    roughness: 0.85,
    metalness: 0.05,
  });
  const core = new THREE.Mesh(pal.boxGeo, crateMat);
  core.scale.set(1.36, 1.36, 1.36);
  core.position.set(0, 0.7, 0);
  core.castShadow = true;

  const frameOpt = { roughness: 0.78, metalness: 0.06 };
  const metalOpt = { roughness: 0.28, metalness: 0.82 };
  g.add(
    core,
    makePart(pal, 1.44, 0.14, 1.44, 0x6e4a22, 0, 0.18, 0, frameOpt),
    makePart(pal, 1.44, 0.14, 1.44, 0x6e4a22, 0, 1.22, 0, frameOpt),
    makePart(pal, 0.14, 1.44, 1.44, 0x6e4a22, 0, 0.7, 0, frameOpt),
    makePart(pal, 1.48, 0.16, 0.16, 0x3b424c, 0, 1.32, 0.68, metalOpt),
    makePart(pal, 1.48, 0.16, 0.16, 0x3b424c, 0, 0.08, 0.68, metalOpt),
  );

  // Dispose custom material when group is removed if needed (registered on userData)
  g.userData.customMaterials = [crateMat];
  return g;
}

export function buildBarrierGroup(pal: MaterialPalette, textures: ProceduralTextures): THREE.Group {
  const g = new THREE.Group();
  const stripeMat = new THREE.MeshStandardMaterial({
    map: textures.hazardStripe,
    roughness: 0.45,
    metalness: 0.18,
  });

  const bar = new THREE.Mesh(pal.boxGeo, stripeMat);
  bar.scale.set(1.88, 0.34, 0.22);
  bar.position.set(0, 0.64, 0);
  bar.castShadow = true;

  const postOpt = { roughness: 0.35, metalness: 0.7 };
  g.add(
    bar,
    makePart(pal, 1.82, 0.22, 0.16, 0x22262e, 0, 0.26, 0, { roughness: 0.7, metalness: 0.2 }),
    makePart(pal, 0.14, 0.88, 0.14, 0x7c8492, -0.8, 0.44, 0, postOpt),
    makePart(pal, 0.14, 0.88, 0.14, 0x7c8492, 0.8, 0.44, 0, postOpt),
    makePart(pal, 0.28, 0.08, 0.32, 0x454a54, -0.8, 0.04, 0, { roughness: 0.9 }),
    makePart(pal, 0.28, 0.08, 0.32, 0x454a54, 0.8, 0.04, 0, { roughness: 0.9 }),
    makePart(pal, 0.14, 0.14, 0.18, 0xff3b30, -0.8, 0.92, 0.04, {
      roughness: 0.2,
      emissive: 0xff2a1f,
      emissiveIntensity: 0.9,
    }),
    makePart(pal, 0.14, 0.14, 0.18, 0xff3b30, 0.8, 0.92, 0.04, {
      roughness: 0.2,
      emissive: 0xff2a1f,
      emissiveIntensity: 0.9,
    }),
  );

  g.userData.customMaterials = [stripeMat];
  return g;
}

export function buildFallbackTreeGroup(pal: MaterialPalette): THREE.Group {
  const g = new THREE.Group();
  const h = 3.6 + Math.random() * 1.4;

  // Trunk & branching boughs (grounded at y = 0)
  const barkOpt = { roughness: 0.92, metalness: 0.02 };
  g.add(
    makePart(pal, 0.34, 1.45, 0.34, 0x5c3e26, 0, 0.72, 0, barkOpt),
    makePart(pal, 0.44, 0.25, 0.44, 0x4b3320, 0, 0.12, 0, barkOpt),
  );
  const b1 = makePart(pal, 0.14, 0.85, 0.14, 0x5c3e26, -0.35, 1.55, 0.1, barkOpt);
  b1.rotation.z = 0.55;
  const b2 = makePart(pal, 0.14, 0.85, 0.14, 0x5c3e26, 0.35, 1.7, -0.1, barkOpt);
  b2.rotation.z = -0.55;
  g.add(b1, b2);

  // Multi-clustered foliage canopy
  const leafColors = [0x2d6b38, 0x367d43, 0x26592f];
  const clusters: Array<[number, number, number, number, number]> = [
    [0, 2.3 + h * 0.28, 0, 1.35, 0],
    [-0.65, 2.0 + h * 0.18, 0.25, 0.95, 1],
    [0.65, 2.1 + h * 0.2, -0.2, 0.92, 2],
    [0.1, 2.95 + h * 0.35, 0.15, 0.88, 1],
  ];
  for (const [cx, cy, cz, r, ci] of clusters) {
    const crown = new THREE.Mesh(
      pal.sphereGeo,
      pal.getMat(leafColors[ci], { roughness: 0.84, metalness: 0.02 }),
    );
    crown.scale.set(r * 1.15, r * 0.92, r * 1.1);
    crown.position.set(cx, cy, cz);
    g.add(crown);
  }

  return g;
}
