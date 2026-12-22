import * as THREE from 'three';
import type { PlayerShipId } from './types';
import type { ProceduralTextureSet } from './textures';

export interface SharedShipMaterials {
  alliedHull: THREE.MeshStandardMaterial;
  enemyHull: THREE.MeshStandardMaterial;
  stealthHull: THREE.MeshStandardMaterial;
  darkFrame: THREE.MeshStandardMaterial;
  steelTrim: THREE.MeshStandardMaterial;
  canopyGlass: THREE.MeshStandardMaterial;
  engineCyan: THREE.MeshBasicMaterial;
  engineEmerald: THREE.MeshBasicMaterial;
  engineViolet: THREE.MeshBasicMaterial;
  engineAmber: THREE.MeshBasicMaterial;
  engineRed: THREE.MeshBasicMaterial;
  hangarGlow: THREE.MeshBasicMaterial;
  enemyGlow: THREE.MeshBasicMaterial;
  accentOrange: THREE.MeshStandardMaterial;
  accentRed: THREE.MeshStandardMaterial;
  accentCyan: THREE.MeshStandardMaterial;
  accentEmerald: THREE.MeshStandardMaterial;
  accentGold: THREE.MeshStandardMaterial;
  accentViolet: THREE.MeshStandardMaterial;
  turretCore: THREE.MeshBasicMaterial;
  beamBlue: THREE.MeshBasicMaterial;
  beamRed: THREE.MeshBasicMaterial;
  beamCore: THREE.MeshBasicMaterial;
  shieldDome: THREE.ShaderMaterial;
  dispose: () => void;
}

export function createSharedShipMaterials(
  tex: ProceduralTextureSet,
  _isSoftwareGl: boolean
): SharedShipMaterials {
  // Crisp bright titanium-white/pearl hull for Allied Fleet (instant readability!)
  const alliedHull = new THREE.MeshStandardMaterial({
    color: 0xd8e8f8,
    map: tex.hullAlbedo,
    normalMap: tex.hullNormal,
    normalScale: new THREE.Vector2(1.35, 1.35),
    roughnessMap: tex.hullRoughness,
    emissive: new THREE.Color(0x5ecfff),
    emissiveMap: tex.hullEmissive,
    emissiveIntensity: 0.72,
    roughness: 0.36,
    metalness: 0.68,
  });

  // Dark obsidian-charcoal crimson-tinted armor for Enemy Fleet & Bosses
  const enemyHull = new THREE.MeshStandardMaterial({
    color: 0x351e26,
    map: tex.hullAlbedo,
    normalMap: tex.hullNormal,
    normalScale: new THREE.Vector2(1.65, 1.65),
    roughnessMap: tex.hullRoughness,
    emissive: new THREE.Color(0xff3848),
    emissiveMap: tex.hullEmissive,
    emissiveIntensity: 1.05,
    roughness: 0.5,
    metalness: 0.78,
  });

  const stealthHull = new THREE.MeshStandardMaterial({
    color: 0x263248,
    map: tex.hullAlbedo,
    normalMap: tex.hullNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    emissive: new THREE.Color(0x8866ff),
    emissiveMap: tex.hullEmissive,
    emissiveIntensity: 0.45,
    roughness: 0.28,
    metalness: 0.86,
  });

  const darkFrame = new THREE.MeshStandardMaterial({
    color: 0x171d28,
    roughness: 0.62,
    metalness: 0.64,
  });

  const steelTrim = new THREE.MeshStandardMaterial({
    color: 0xc4d8eb,
    roughness: 0.22,
    metalness: 0.9,
  });

  const canopyGlass = new THREE.MeshStandardMaterial({
    color: 0x1c4a6b,
    roughness: 0.08,
    metalness: 0.88,
    transparent: true,
    opacity: 0.86,
  });

  const engineCyan = new THREE.MeshBasicMaterial({
    color: 0x7fd8ff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const engineEmerald = new THREE.MeshBasicMaterial({
    color: 0x52ffbf,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const engineViolet = new THREE.MeshBasicMaterial({
    color: 0xc084fc,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const engineAmber = new THREE.MeshBasicMaterial({
    color: 0xffb35c,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const engineRed = new THREE.MeshBasicMaterial({
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const hangarGlow = new THREE.MeshBasicMaterial({
    color: 0x52d6ff,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const enemyGlow = new THREE.MeshBasicMaterial({
    color: 0xff2e44,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const accentOrange = new THREE.MeshStandardMaterial({
    color: 0xd98028,
    roughness: 0.45,
    metalness: 0.3,
  });

  const accentRed = new THREE.MeshStandardMaterial({
    color: 0xd42632,
    emissive: new THREE.Color(0x55080f),
    emissiveIntensity: 0.55,
    roughness: 0.42,
    metalness: 0.35,
  });

  const accentCyan = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0c4a6e),
    emissiveIntensity: 0.65,
    roughness: 0.32,
    metalness: 0.45,
  });

  const accentEmerald = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: new THREE.Color(0x065f46),
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.4,
  });

  const accentGold = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: new THREE.Color(0x78350f),
    emissiveIntensity: 0.45,
    roughness: 0.32,
    metalness: 0.58,
  });

  const accentViolet = new THREE.MeshStandardMaterial({
    color: 0xc084fc,
    emissive: new THREE.Color(0x581c87),
    emissiveIntensity: 0.6,
    roughness: 0.3,
    metalness: 0.5,
  });

  const turretCore = new THREE.MeshBasicMaterial({
    color: 0xff5a36,
  });

  const beamBlue = new THREE.MeshBasicMaterial({
    color: 0x3ec8ff,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const beamRed = new THREE.MeshBasicMaterial({
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.76,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const beamCore = new THREE.MeshBasicMaterial({
    color: 0xf8fbff,
    transparent: true,
    opacity: 0.96,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Crimson-amber shield dome clearly identifies Enemy Boss fortifications
  const shieldDome = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xff4c3b) },
      uOpacity: { value: 0.34 },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(1.0 - max(0.0, dot(viewDir, vNormal)), 2.5);
        float scan = 0.5 + 0.5 * sin(vLocalPos.y * 0.6 - uTime * 3.8);
        float alpha = clamp((fresnel * 1.25 + scan * 0.09) * uOpacity, 0.0, 0.85);
        gl_FragColor = vec4(uColor * (0.85 + fresnel * 1.2), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  return {
    alliedHull,
    enemyHull,
    stealthHull,
    darkFrame,
    steelTrim,
    canopyGlass,
    engineCyan,
    engineEmerald,
    engineViolet,
    engineAmber,
    engineRed,
    hangarGlow,
    enemyGlow,
    accentOrange,
    accentRed,
    accentCyan,
    accentEmerald,
    accentGold,
    accentViolet,
    turretCore,
    beamBlue,
    beamRed,
    beamCore,
    shieldDome,
    dispose: () => {
      alliedHull.dispose();
      enemyHull.dispose();
      stealthHull.dispose();
      darkFrame.dispose();
      steelTrim.dispose();
      canopyGlass.dispose();
      engineCyan.dispose();
      engineEmerald.dispose();
      engineViolet.dispose();
      engineAmber.dispose();
      engineRed.dispose();
      hangarGlow.dispose();
      enemyGlow.dispose();
      accentOrange.dispose();
      accentRed.dispose();
      accentCyan.dispose();
      accentEmerald.dispose();
      accentGold.dispose();
      accentViolet.dispose();
      turretCore.dispose();
      beamBlue.dispose();
      beamRed.dispose();
      beamCore.dispose();
      shieldDome.dispose();
    },
  };
}

function makeGlowSprite(
  tex: THREE.Texture,
  color: number,
  scale: number,
  opacity = 0.9
): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  return sprite;
}

function scaleUVs(geo: THREE.BufferGeometry, factor: number): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * factor, uv.getY(i) * factor);
  }
  uv.needsUpdate = true;
}

/**
 * Hero player starfighter supporting 4 genuinely distinct silhouettes & faction trim.
 * Forward direction is -Z.
 */
export function buildPlayerFighter(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet,
  variant: PlayerShipId = 'aegis'
): { group: THREE.Group; flames: THREE.Mesh[]; flares: THREE.Sprite[] } {
  const group = new THREE.Group();
  const flames: THREE.Mesh[] = [];
  const flares: THREE.Sprite[] = [];

  const isValkyrie = variant === 'valkyrie';
  const isTitan = variant === 'titan';
  const isPhantom = variant === 'phantom';

  const hullMat = isPhantom ? mats.stealthHull : mats.alliedHull;
  const accentMat = isValkyrie
    ? mats.accentEmerald
    : isTitan
      ? mats.accentGold
      : isPhantom
        ? mats.accentViolet
        : mats.accentCyan;
  const engineMat = isValkyrie
    ? mats.engineEmerald
    : isTitan
      ? mats.engineAmber
      : isPhantom
        ? mats.engineViolet
        : mats.engineCyan;
  const flareHex = isValkyrie
    ? 0x52ffbf
    : isTitan
      ? 0xffc857
      : isPhantom
        ? 0xc084fc
        : 0x8be2ff;

  // Primary wing silhouette unique per ship variant
  const wingShape = new THREE.Shape();
  if (isValkyrie) {
    // Sleek forward-swept needle interceptor
    wingShape.moveTo(0, -3.9);
    wingShape.lineTo(0.65, -1.6);
    wingShape.lineTo(3.45, -0.35);
    wingShape.lineTo(3.2, 0.55);
    wingShape.lineTo(1.2, 0.4);
    wingShape.lineTo(1.0, 2.15);
    wingShape.lineTo(-1.0, 2.15);
    wingShape.lineTo(-1.2, 0.4);
    wingShape.lineTo(-3.2, 0.55);
    wingShape.lineTo(-3.45, -0.35);
    wingShape.lineTo(-0.65, -1.6);
  } else if (isTitan) {
    // Broad twin-boom armored gunship
    wingShape.moveTo(0, -2.6);
    wingShape.lineTo(1.3, -1.8);
    wingShape.lineTo(3.55, 0.4);
    wingShape.lineTo(3.55, 2.35);
    wingShape.lineTo(2.0, 2.35);
    wingShape.lineTo(1.4, 1.5);
    wingShape.lineTo(1.1, 2.55);
    wingShape.lineTo(-1.1, 2.55);
    wingShape.lineTo(-1.4, 1.5);
    wingShape.lineTo(-2.0, 2.35);
    wingShape.lineTo(-3.55, 2.35);
    wingShape.lineTo(-3.55, 0.4);
    wingShape.lineTo(-1.3, -1.8);
  } else if (isPhantom) {
    // Razor diamond stealth blade
    wingShape.moveTo(0, -3.7);
    wingShape.lineTo(1.05, -1.0);
    wingShape.lineTo(3.35, 1.25);
    wingShape.lineTo(1.7, 2.1);
    wingShape.lineTo(0.8, 1.55);
    wingShape.lineTo(0, 2.35);
    wingShape.lineTo(-0.8, 1.55);
    wingShape.lineTo(-1.7, 2.1);
    wingShape.lineTo(-3.35, 1.25);
    wingShape.lineTo(-1.05, -1.0);
  } else {
    // Classic Aegis swept-wing interceptor
    wingShape.moveTo(0, -3.2);
    wingShape.lineTo(0.72, -1.2);
    wingShape.lineTo(2.95, 1.5);
    wingShape.lineTo(2.75, 2.2);
    wingShape.lineTo(1.2, 1.85);
    wingShape.lineTo(0.75, 2.3);
    wingShape.lineTo(-0.75, 2.3);
    wingShape.lineTo(-1.2, 1.85);
    wingShape.lineTo(-2.75, 2.2);
    wingShape.lineTo(-2.95, 1.5);
    wingShape.lineTo(-0.72, -1.2);
  }
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: isTitan ? 0.34 : isPhantom ? 0.16 : 0.22,
    bevelEnabled: true,
    bevelThickness: isTitan ? 0.1 : 0.07,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);
  wingGeo.center();
  scaleUVs(wingGeo, 0.22);
  const wings = new THREE.Mesh(wingGeo, hullMat);
  wings.position.set(0, -0.05, 0.2);
  group.add(wings);

  // Tapered main fuselage spine
  const fuseGeo = new THREE.CylinderGeometry(
    isTitan ? 0.56 : 0.32,
    isTitan ? 0.92 : 0.68,
    isValkyrie ? 5.2 : 4.6,
    8
  );
  fuseGeo.rotateX(Math.PI / 2);
  fuseGeo.scale(isTitan ? 1.3 : 1.12, isPhantom ? 0.52 : 0.66, 1);
  const fuse = new THREE.Mesh(fuseGeo, hullMat);
  fuse.position.set(0, 0.08, -0.25);
  group.add(fuse);

  // Nose cone needle
  const noseGeo = new THREE.ConeGeometry(isTitan ? 0.52 : 0.36, isValkyrie ? 2.2 : 1.7, isPhantom ? 4 : 6);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1.1, isPhantom ? 0.48 : 0.62, 1);
  const nose = new THREE.Mesh(noseGeo, mats.steelTrim);
  nose.position.set(0, 0.04, isValkyrie ? -3.7 : -3.25);
  group.add(nose);

  // Glazed cockpit canopy
  const canopyGeo = new THREE.SphereGeometry(isTitan ? 0.5 : 0.42, 12, 10);
  canopyGeo.scale(0.85, isPhantom ? 0.42 : 0.56, isValkyrie ? 2.6 : 2.3);
  const canopy = new THREE.Mesh(canopyGeo, mats.canopyGlass);
  canopy.position.set(0, isPhantom ? 0.34 : 0.4, -0.85);
  group.add(canopy);

  // Titan twin heavy forward cannons + missile pods
  if (isTitan) {
    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 4.4), mats.darkFrame);
      boom.position.set(side * 2.15, 0.0, 0.4);
      group.add(boom);

      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.46, 1.8), accentMat);
      pod.position.set(side * 2.85, 0.28, 1.15);
      group.add(pod);

      const heavyGun = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, 2.8, 8).rotateX(Math.PI / 2),
        mats.steelTrim
      );
      heavyGun.position.set(side * 2.15, 0.02, -2.5);
      group.add(heavyGun);
    }
  }

  // Valkyrie sleek canards
  if (isValkyrie) {
    for (const side of [-1, 1]) {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.45), accentMat);
      canard.position.set(side * 0.9, 0.02, -2.25);
      canard.rotation.y = side * 0.4;
      group.add(canard);
    }
  }

  // Squadron stripes, tail fins, wingtip guns & engines
  const engineOffsets = isTitan ? [-1.0, 0, 1.0] : [-0.68, 0.68];
  for (const side of [-1, 1]) {
    const stripeGeo = new THREE.BoxGeometry(isPhantom ? 1.25 : 0.95, 0.09, 0.44);
    const stripe = new THREE.Mesh(stripeGeo, accentMat);
    stripe.position.set(side * (isTitan ? 1.55 : 1.65), 0.16, isValkyrie ? -0.1 : 0.72);
    stripe.rotation.y = side * (isValkyrie ? 0.35 : -0.58);
    group.add(stripe);

    // Tail stabilizers
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(1.2, 0);
    finShape.lineTo(1.45, isPhantom ? 1.15 : 0.95);
    finShape.lineTo(0.8, isPhantom ? 1.15 : 0.95);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    finGeo.rotateY(Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, isPhantom ? accentMat : mats.steelTrim);
    fin.position.set(side * (isTitan ? 1.35 : 0.95), 0.18, 2.05);
    fin.rotation.z = side * (isPhantom ? -0.78 : -0.28);
    group.add(fin);

    // Wingtip laser cannon pods
    const gunX = isValkyrie ? 3.2 : isTitan ? 3.35 : isPhantom ? 2.85 : 2.7;
    const gunGeo = new THREE.CylinderGeometry(0.06, 0.09, 2.4, 6);
    gunGeo.rotateX(Math.PI / 2);
    const gun = new THREE.Mesh(gunGeo, mats.darkFrame);
    gun.position.set(side * gunX, -0.04, isValkyrie ? -0.3 : 0.65);
    group.add(gun);

    const muzzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.25, 6).rotateX(Math.PI / 2),
      mats.steelTrim
    );
    muzzle.position.set(side * gunX, -0.04, isValkyrie ? -1.5 : -0.55);
    group.add(muzzle);
  }

  for (const ex of engineOffsets) {
    const nacelleGeo = new THREE.CylinderGeometry(0.32, 0.36, 2.15, 10);
    nacelleGeo.rotateX(Math.PI / 2);
    const nacelle = new THREE.Mesh(nacelleGeo, mats.darkFrame);
    nacelle.position.set(ex, 0.0, 1.48);
    group.add(nacelle);

    const nozzleRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.3, 0.055, 8, 12),
      mats.steelTrim
    );
    nozzleRing.position.set(ex, 0.0, 2.52);
    group.add(nozzleRing);

    const flameGeo = new THREE.ConeGeometry(0.24, isValkyrie ? 3.2 : 2.6, 8);
    flameGeo.rotateX(Math.PI / 2);
    flameGeo.translate(0, 0, isValkyrie ? 1.6 : 1.3);
    const flame = new THREE.Mesh(flameGeo, engineMat);
    flame.position.set(ex, 0.0, 2.45);
    group.add(flame);
    flames.push(flame);

    const flare = makeGlowSprite(tex.glowTexture, flareHex, isTitan ? 1.9 : 1.65, 0.92);
    flare.position.set(ex, 0.0, 2.65);
    group.add(flare);
    flares.push(flare);
  }

  return { group, flames, flares };
}

/**
 * Enemy Interceptor: agile swept-wing arrowhead fighter (+Z is forward for easy lookAt, wait:
 * THREE.Object3D.lookAt aims +Z toward target! Let's build enemies facing +Z so lookAt(player) faces player naturally.)
 */
export function buildEnemyInterceptor(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): THREE.Group {
  const group = new THREE.Group();

  const shape = new THREE.Shape();
  shape.moveTo(0, 2.8);
  shape.lineTo(0.55, 1.0);
  shape.lineTo(2.4, -1.2);
  shape.lineTo(1.9, -1.9);
  shape.lineTo(0.7, -1.35);
  shape.lineTo(0, -1.8);
  shape.lineTo(-0.7, -1.35);
  shape.lineTo(-1.9, -1.9);
  shape.lineTo(-2.4, -1.2);
  shape.lineTo(-0.55, 1.0);
  shape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 1,
  });
  bodyGeo.rotateX(Math.PI / 2);
  bodyGeo.center();
  const body = new THREE.Mesh(bodyGeo, mats.enemyHull);
  group.add(body);

  // Dorsal spine ridge
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.42, 2.7), mats.darkFrame);
  ridge.position.set(0, 0.2, -0.15);
  group.add(ridge);

  // Crimson squadron stripes
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 1.4), mats.accentRed);
    stripe.position.set(side * 1.15, 0.16, -0.35);
    stripe.rotation.y = side * 0.4;
    group.add(stripe);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 1.65, 6).rotateX(-Math.PI / 2),
      mats.engineRed
    );
    flame.position.set(side * 0.55, 0, -2.3);
    group.add(flame);
  }

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.6), mats.engineAmber);
  visor.position.set(0, 0.34, 0.85);
  group.add(visor);

  const flare = makeGlowSprite(tex.glowTexture, 0xff7846, 1.5, 0.85);
  flare.position.set(0, 0, -1.9);
  group.add(flare);

  return group;
}

/**
 * Enemy Corvette Gunship: heavy twin-hull broadside cruiser (+Z forward)
 */
export function buildEnemyCorvette(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; chargeGlow: THREE.Sprite } {
  const group = new THREE.Group();

  // Main armored hull block
  const core = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.45, 7.6), mats.enemyHull);
  group.add(core);

  // Twin side armored sponsons
  for (const side of [-1, 1]) {
    const sponson = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 5.4), mats.darkFrame);
    sponson.position.set(side * 1.85, -0.1, -0.2);
    group.add(sponson);

    const armorPlate = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.24, 4.4), mats.steelTrim);
    armorPlate.position.set(side * 1.85, 0.42, 0.1);
    group.add(armorPlate);

    const noseBarrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.18, 2.2, 8).rotateX(Math.PI / 2),
      mats.darkFrame
    );
    noseBarrel.position.set(side * 1.15, 0.05, 4.0);
    group.add(noseBarrel);

    const exhaust = makeGlowSprite(tex.glowTexture, 0xffa64d, 2.4, 0.9);
    exhaust.position.set(side * 0.95, 0, -4.15);
    group.add(exhaust);
  }

  // Command bridge tower
  const tower = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.1, 2.1), mats.enemyHull);
  tower.position.set(0, 1.15, -1.2);
  group.add(tower);

  const bridgeBand = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.22, 0.5), mats.accentRed);
  bridgeBand.position.set(0, 1.35, -0.2);
  group.add(bridgeBand);

  // Recessed cyan hangar glow on underside flank
  const hangar = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.6), mats.hangarGlow);
  hangar.position.set(0, -0.76, 0.4);
  hangar.rotation.x = Math.PI / 2;
  group.add(hangar);

  // Charged plasma windup telegraph flare on bow
  const chargeGlow = makeGlowSprite(tex.glowTexture, 0xffbf55, 0.1, 0.95);
  chargeGlow.position.set(0, 0.05, 4.6);
  group.add(chargeGlow);

  return { group, chargeGlow };
}

/**
 * Enemy Heavy Frigate: chunky mid-size escort warship (~26 units long, +Z forward)
 * with broad armored shoulders, tiered crimson bridge, missile pods, and triple thrusters.
 */
export function buildEnemyFrigate(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; chargeGlow: THREE.Sprite } {
  const group = new THREE.Group();

  // Main armored wedge hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(7.6, 3.8, 22.0), mats.enemyHull);
  group.add(hull);

  // Tapered armored prow ram
  const prow = new THREE.Mesh(
    new THREE.ConeGeometry(5.2, 8.2, 4).rotateX(Math.PI / 2),
    mats.darkFrame
  );
  prow.scale.set(1.1, 0.58, 1);
  prow.position.set(0, -0.2, 14.2);
  group.add(prow);

  // Broad side armored nacelles, missile pods, crimson runner strips & bow cannons
  for (const side of [-1, 1]) {
    const flank = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.8, 14.8), mats.darkFrame);
    flank.position.set(side * 5.2, -0.2, -1.2);
    group.add(flank);

    const pod = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 6.2), mats.accentRed);
    pod.position.set(side * 5.4, 1.85, -3.5);
    group.add(pod);

    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.6, 15.5), mats.enemyGlow);
    strip.position.set(side * 6.95, 0.25, -1.0);
    group.add(strip);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.55, 8.5), mats.enemyHull);
    wing.position.set(side * 8.4, -0.4, -4.5);
    wing.rotation.z = side * -0.22;
    group.add(wing);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.38, 6.0, 8).rotateX(Math.PI / 2),
      mats.steelTrim
    );
    barrel.position.set(side * 2.8, 0.35, 11.8);
    group.add(barrel);
  }

  // Tiered command bridge tower
  const towerBase = new THREE.Mesh(new THREE.BoxGeometry(5.0, 2.6, 7.6), mats.enemyHull);
  towerBase.position.set(0, 3.0, -4.2);
  group.add(towerBase);

  const bridgeTop = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.3, 3.0), mats.accentRed);
  bridgeTop.position.set(0, 4.9, -4.6);
  group.add(bridgeTop);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.52, 0.4), mats.enemyGlow);
  visor.position.set(0, 4.9, -3.0);
  group.add(visor);

  // Triple rear heavy thrusters & crimson exhaust cones
  for (const ex of [-2.4, 0, 2.4]) {
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.25, 2.8, 8).rotateX(Math.PI / 2),
      mats.darkFrame
    );
    bell.position.set(ex, 0, -12.0);
    group.add(bell);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 6.8, 8).rotateX(-Math.PI / 2),
      mats.engineRed
    );
    flame.position.set(ex, 0, -15.6);
    group.add(flame);

    const exhaust = makeGlowSprite(tex.glowTexture, 0xff4238, 5.2, 0.9);
    exhaust.position.set(ex, 0, -13.0);
    group.add(exhaust);
  }

  // Bow broadside charge telegraph flare
  const chargeGlow = makeGlowSprite(tex.glowTexture, 0xff4238, 0.1, 0.95);
  chargeGlow.position.set(0, 0.35, 15.8);
  group.add(chargeGlow);

  return { group, chargeGlow };
}

/**
 * Enemy Assault Drone: angular rammer spearhead (+Z forward)
 */
export function buildEnemyDrone(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): THREE.Group {
  const group = new THREE.Group();

  const spear = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 4.0, 4).rotateX(Math.PI / 2),
    mats.darkFrame
  );
  spear.scale.set(1.3, 0.62, 1);
  group.add(spear);

  for (const side of [-1, 1]) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.16, 1.3), mats.accentRed);
    blade.position.set(side * 1.15, 0, -0.65);
    blade.rotation.y = side * -0.5;
    group.add(blade);
  }

  const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), mats.engineAmber);
  eye.position.set(0, 0.12, 1.15);
  group.add(eye);

  const flare = makeGlowSprite(tex.glowTexture, 0xff5a36, 1.8, 0.9);
  flare.position.set(0, 0, -2.0);
  group.add(flare);

  return group;
}

/**
 * Monumental Capital Dreadnought Warship (inspired directly by reference art!)
 * Built with tiered armored hull, bridge citadel, lit cyan hangar bay, dual railgun prow,
 * warm amber engine cluster, and flank broadside plates.
 */
export function buildCapitalShip(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet,
  faction: 'allied' | 'enemy',
  length = 110
): THREE.Group {
  const group = new THREE.Group();
  const s = length / 110;
  const isAllied = faction === 'allied';
  const hullMat = isAllied ? mats.alliedHull : mats.enemyHull;
  const stripMat = isAllied ? mats.hangarGlow : mats.enemyGlow;
  const accentMat = isAllied ? mats.accentCyan : mats.accentRed;
  const trimColor = isAllied ? 0x4fd4ff : 0xff3048;
  const engineMat = isAllied ? mats.engineCyan : mats.engineRed;
  const engineHex = isAllied ? 0x62d4ff : 0xff4238;

  // Tapered main armored hull profile via ExtrudeGeometry
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-13 * s, -48 * s);
  hullShape.lineTo(13 * s, -48 * s);
  hullShape.lineTo(16.5 * s, -14 * s);
  hullShape.lineTo(14.5 * s, 26 * s);
  hullShape.lineTo(9.5 * s, 56 * s);
  hullShape.lineTo(3.8 * s, 58 * s);
  hullShape.lineTo(2.8 * s, 32 * s);
  hullShape.lineTo(-2.8 * s, 32 * s);
  hullShape.lineTo(-3.8 * s, 58 * s);
  hullShape.lineTo(-9.5 * s, 56 * s);
  hullShape.lineTo(-14.5 * s, 26 * s);
  hullShape.lineTo(-16.5 * s, -14 * s);
  hullShape.closePath();

  const keelGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 9.2 * s,
    bevelEnabled: true,
    bevelThickness: 1.6 * s,
    bevelSize: 1.2 * s,
    bevelSegments: 2,
  });
  keelGeo.rotateX(Math.PI / 2);
  keelGeo.center();
  scaleUVs(keelGeo, 0.032 / s);
  const keel = new THREE.Mesh(keelGeo, hullMat);
  group.add(keel);

  // Armored side rib buttresses & unmistakable faction runner lights
  for (const side of [-1, 1]) {
    for (const rz of [-34, -18, 0, 18, 36]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.4 * s, 9.6 * s, 2.2 * s), mats.darkFrame);
      rib.position.set(side * 15.2 * s, 0, rz * s);
      group.add(rib);
    }
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.65 * s, 0.8 * s, 58 * s),
      stripMat
    );
    strip.position.set(side * 16.0 * s, 2.4 * s, 4 * s);
    group.add(strip);

    // Aggressive crimson dorsal fin blades on enemy warships only!
    if (!isAllied) {
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(3.2 * s, 24 * s, 4).rotateZ(side * -0.9),
        mats.accentRed
      );
      spike.position.set(side * 19.5 * s, 5.5 * s, -12 * s);
      group.add(spike);
    }
  }

  // Allied forward launch bay runway channel for player sortie cutscene!
  if (isAllied) {
    const bayFloor = new THREE.Mesh(new THREE.BoxGeometry(8.2 * s, 0.4 * s, 30 * s), mats.darkFrame);
    bayFloor.position.set(0, -1.6 * s, 44 * s);
    group.add(bayFloor);

    for (const side of [-1, 1]) {
      const runwayLight = new THREE.Mesh(new THREE.BoxGeometry(0.55 * s, 0.55 * s, 28 * s), mats.hangarGlow);
      runwayLight.position.set(side * 3.6 * s, 0.8 * s, 44 * s);
      group.add(runwayLight);
    }
    const launchBeacon = makeGlowSprite(tex.glowTexture, 0x52e0ff, 22 * s, 0.55);
    launchBeacon.position.set(0, 0.2 * s, 48 * s);
    group.add(launchBeacon);
  }

  // Dark inner structural core strip between railgun prongs
  const innerCore = new THREE.Mesh(new THREE.BoxGeometry(10 * s, 6.4 * s, 72 * s), mats.darkFrame);
  innerCore.position.set(0, 0.2 * s, -4 * s);
  group.add(innerCore);

  // Stepped upper armored citadel deck
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-9.2 * s, -40 * s);
  deckShape.lineTo(9.2 * s, -40 * s);
  deckShape.lineTo(10.5 * s, 14 * s);
  deckShape.lineTo(6.2 * s, 44 * s);
  deckShape.lineTo(-6.2 * s, 44 * s);
  deckShape.lineTo(-10.5 * s, 14 * s);
  deckShape.closePath();
  const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
    depth: 3.6 * s,
    bevelEnabled: true,
    bevelThickness: 0.9 * s,
    bevelSize: 0.7 * s,
    bevelSegments: 1,
  });
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.center();
  scaleUVs(deckGeo, 0.036 / s);
  const deck = new THREE.Mesh(deckGeo, hullMat);
  deck.position.set(0, 6.8 * s, -4 * s);
  group.add(deck);

  // Dorsal twin-barrel gun battery turrets lining the bow deck
  for (const [bx, bz] of [
    [-4.8, 22],
    [4.8, 22],
    [-5.6, 4],
    [5.6, 4],
    [0, 14],
  ]) {
    const bat = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 1.9 * s, 4.4 * s), mats.darkFrame);
    bat.position.set(bx * s, 9.5 * s, bz * s);
    group.add(bat);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.6 * s, 0.7 * s, 3.6 * s), hullMat);
    cap.position.set(bx * s, 10.6 * s, bz * s);
    group.add(cap);
    for (const barOff of [-0.65, 0.65]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2 * s, 0.28 * s, 5.2 * s, 6).rotateX(Math.PI / 2),
        mats.steelTrim
      );
      barrel.position.set((bx + barOff) * s, 9.6 * s, (bz + 4.0) * s);
      group.add(barrel);
    }
  }

  // Forward armored bow sponsons & bold faction war-stripe plates
  for (const side of [-1, 1]) {
    const bowPlate = new THREE.Mesh(new THREE.BoxGeometry(2.4 * s, 5.4 * s, 26 * s), mats.darkFrame);
    bowPlate.position.set(side * 12.2 * s, 1.2 * s, 34 * s);
    bowPlate.rotation.y = side * -0.14;
    group.add(bowPlate);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.8 * s, 1.8 * s, 30 * s), accentMat);
    stripe.position.set(side * 15.9 * s, 4.2 * s, 16 * s);
    group.add(stripe);
  }

  // Forward railgun accelerator glow cavity
  const maw = makeGlowSprite(tex.glowTexture, trimColor, 22 * s, 0.92);
  maw.position.set(0, 1.0 * s, 52 * s);
  group.add(maw);

  // Tiered command bridge tower
  const superBase = new THREE.Mesh(new THREE.BoxGeometry(10.2 * s, 5.2 * s, 22 * s), hullMat);
  superBase.position.set(0, 11.2 * s, -22 * s);
  group.add(superBase);

  const bridgeMid = new THREE.Mesh(new THREE.BoxGeometry(6.8 * s, 6.8 * s, 10.5 * s), mats.darkFrame);
  bridgeMid.position.set(0, 16.5 * s, -26 * s);
  group.add(bridgeMid);

  const bridgeTop = new THREE.Mesh(
    new THREE.BoxGeometry(isAllied ? 13.8 * s : 16.0 * s, 2.2 * s, 4.8 * s),
    isAllied ? mats.steelTrim : mats.accentRed
  );
  bridgeTop.position.set(0, 20.6 * s, -26 * s);
  group.add(bridgeTop);

  // Bridge visor clearly colored cyan (Allied) vs glowing crimson (Enemy)
  const bridgeVisor = new THREE.Mesh(
    new THREE.BoxGeometry(9.6 * s, 0.72 * s, 0.55 * s),
    isAllied ? mats.hangarGlow : mats.enemyGlow
  );
  bridgeVisor.position.set(0, 20.6 * s, -23.4 * s);
  group.add(bridgeVisor);

  // Comms masts
  for (const side of [-1, 1]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.32 * s, 8.5 * s, 5), mats.steelTrim);
    mast.position.set(side * 3.2 * s, 25 * s, -26 * s);
    group.add(mast);
  }

  // Side hangar bays colored distinctly per faction
  for (const side of [-1, 1]) {
    const bayBack = new THREE.Mesh(new THREE.PlaneGeometry(19 * s, 4.2 * s), stripMat);
    bayBack.position.set(side * 16.9 * s, 0.0, -14 * s);
    bayBack.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(bayBack);

    const bayGlow = makeGlowSprite(tex.glowTexture, trimColor, 16 * s, 0.48);
    bayGlow.position.set(side * 18.2 * s, 0, -14 * s);
    group.add(bayGlow);

    for (let r = -1; r <= 1; r++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1 * s, 5.4 * s, 1.0 * s), mats.darkFrame);
      rib.position.set(side * 17.1 * s, 0, (-14 + r * 6.5) * s);
      group.add(rib);
    }
  }

  // Rear armored thruster bank colored sky-blue (Allied) vs molten crimson (Enemy)
  const enginePositions: [number, number][] = [
    [-7.2, 2.5],
    [-2.4, 2.5],
    [2.4, 2.5],
    [7.2, 2.5],
    [-4.8, -2.5],
    [4.8, -2.5],
  ];
  for (const [ex, ey] of enginePositions) {
    const bell = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3 * s, 3.0 * s, 7.5 * s, 10).rotateX(Math.PI / 2),
      mats.darkFrame
    );
    bell.position.set(ex * s, ey * s, -52 * s);
    group.add(bell);

    const coreFlame = new THREE.Mesh(
      new THREE.ConeGeometry(1.9 * s, 18 * s, 8).rotateX(-Math.PI / 2),
      engineMat
    );
    coreFlame.position.set(ex * s, ey * s, -61 * s);
    group.add(coreFlame);

    const flare = makeGlowSprite(tex.glowTexture, engineHex, 15 * s, 0.9);
    flare.position.set(ex * s, ey * s, -56 * s);
    group.add(flare);
  }

  return group;
}

/**
 * Giant Orbital Earth-like Planet with clouds, night city lights, Fresnel blue atmospheric limb,
 * and sweeping dusty planetary ring!
 */
export function buildOrbitalPlanet(tex: ProceduralTextureSet): {
  group: THREE.Group;
  planetMesh: THREE.Mesh;
  cloudMesh: THREE.Mesh;
} {
  const group = new THREE.Group();
  const radius = 360;

  const planetMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.planetColor,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: tex.planetEmissive,
    emissiveIntensity: 0.9,
    roughness: 0.85,
    metalness: 0.05,
  });
  const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 28), planetMat);
  planetMesh.rotation.y = 2.4;
  planetMesh.rotation.z = 0.25;
  group.add(planetMesh);

  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.planetClouds,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    roughness: 0.95,
    metalness: 0,
  });
  const cloudMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.012, 32, 24), cloudMat);
  cloudMesh.rotation.y = 2.4;
  group.add(cloudMesh);

  // Atmospheric Fresnel Halo (crisp ice-blue glowing limb exactly like the reference!)
  const atmosMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(-0.78, 0.35, 0.5).normalize() },
      uGlowColor: { value: new THREE.Color(0x66c4ff) },
    },
    vertexShader: `
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uGlowColor;
      varying vec3 vNormalWorld;
      varying vec3 vWorldPos;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float rim = pow(clamp(1.0 - max(0.0, dot(viewDir, vNormalWorld)), 0.0, 1.0), 4.0);
        float sunMask = smoothstep(-0.35, 0.65, dot(vNormalWorld, uSunDir));
        float intensity = rim * (0.28 + sunMask * 1.35);
        gl_FragColor = vec4(uGlowColor * intensity, intensity * 0.92);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const atmosMesh = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.045, 32, 24), atmosMat);
  group.add(atmosMesh);

  // Sweeping Planetary Ring (with radial UVs matching ringTexture)
  const innerR = radius * 1.24;
  const outerR = radius * 1.88;
  const ringGeo = new THREE.RingGeometry(innerR, outerR, 64, 1);
  const pos = ringGeo.attributes.position;
  const uv = ringGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const t = (r - innerR) / (outerR - innerR);
    uv.setXY(i, t, 0.5);
  }
  const ringMat = new THREE.MeshBasicMaterial({
    map: tex.ringTexture,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.rotation.x = Math.PI * 0.44;
  ringMesh.rotation.y = -0.35;
  group.add(ringMesh);

  return { group, planetMesh, cloudMesh };
}

/**
 * Distant Orbital Ring/Spoke Station silhouette matching upper-right of the reference image
 */
export function buildOrbitalStation(mats: SharedShipMaterials): THREE.Group {
  const group = new THREE.Group();

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(11, 14, 72, 12), mats.enemyHull);
  group.add(hub);

  const hubCapTop = new THREE.Mesh(new THREE.CylinderGeometry(6, 12, 14, 10), mats.darkFrame);
  hubCapTop.position.y = 42;
  group.add(hubCapTop);

  const hubCapBot = new THREE.Mesh(new THREE.CylinderGeometry(12, 6, 16, 10), mats.darkFrame);
  hubCapBot.position.y = -43;
  group.add(hubCapBot);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(42, 4.8, 10, 32), mats.enemyHull);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(42, 1.1, 6, 32), mats.hangarGlow);
  ringGlow.rotation.x = Math.PI / 2;
  ringGlow.position.y = -3.8;
  group.add(ringGlow);

  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(24, 3.2, 8, 24), mats.darkFrame);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.y = 14;
  group.add(innerRing);

  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(84, 3.8, 5.2), mats.darkFrame);
    spoke.rotation.y = (i * Math.PI) / 4;
    group.add(spoke);
  }

  for (const y of [-22, 22]) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 4.2, 16), mats.enemyHull);
    disc.position.y = y;
    group.add(disc);
  }

  return group;
}

/**
 * Destructible glowing turret hardpoint mounted on the Boss Dreadnought
 */
export function buildBossTurret(mats: SharedShipMaterials, tex: ProceduralTextureSet): {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  flare: THREE.Sprite;
} {
  const group = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.2, 2.6, 8), mats.darkFrame);
  group.add(base);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 4.8), mats.enemyHull);
  housing.position.y = 2.0;
  group.add(housing);

  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffa63d });
  const reactor = new THREE.Mesh(new THREE.SphereGeometry(1.75, 12, 10), coreMat);
  reactor.position.set(0, 2.2, 1.5);
  group.add(reactor);

  const flare = makeGlowSprite(tex.glowTexture, 0xffaa44, 7.5, 0.9);
  flare.position.set(0, 2.2, 1.6);
  group.add(flare);

  return { group, coreMat, flare };
}

/**
 * Colossal Orbital Ring Citadel Boss — massive rotating dark-crimson ring station
 * with radial armored spokes and blazing central reactor core!
 */
export function buildBossRingCitadel(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; spinPart: THREE.Group } {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  group.add(spinPart);

  // Giant outer armored torus facing player (+Z)
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(60, 8.2, 14, 48), mats.enemyHull);
  spinPart.add(outerRing);

  const glowRing = new THREE.Mesh(new THREE.TorusGeometry(60, 1.8, 8, 48), mats.enemyGlow);
  glowRing.position.z = 6.2;
  spinPart.add(glowRing);

  const rearGlowRing = new THREE.Mesh(new THREE.TorusGeometry(60, 1.6, 8, 48), mats.enemyGlow);
  rearGlowRing.position.z = -6.2;
  spinPart.add(rearGlowRing);

  // Armored outer hull blocks / buttresses around the ring perimeter
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const block = new THREE.Mesh(new THREE.BoxGeometry(12, 19, 18), mats.darkFrame);
    block.position.set(Math.cos(a) * 60, Math.sin(a) * 60, 0);
    block.rotation.z = a;
    spinPart.add(block);
    if (i % 2 === 0) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(7, 11, 20), mats.accentRed);
      cap.position.set(Math.cos(a) * 68, Math.sin(a) * 68, 0);
      cap.rotation.z = a;
      spinPart.add(cap);
    }
  }

  // 6 heavy radial spokes connecting outer ring to inner reactor hub
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(108, 6.2, 9.5), mats.darkFrame);
    spoke.rotation.z = a;
    spinPart.add(spoke);
  }

  // Inner armored collar ring
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(26, 4.4, 10, 32), mats.enemyHull);
  group.add(innerRing);

  // Blazing central crimson reactor core
  const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(14, 24, 18), mats.enemyGlow);
  group.add(coreSphere);
  const coreShell = new THREE.Mesh(new THREE.SphereGeometry(17.5, 16, 12), mats.darkFrame);
  coreShell.scale.set(1, 0.36, 1);
  group.add(coreShell);
  const coreFlare = makeGlowSprite(tex.glowTexture, 0xff3b4c, 58, 0.9);
  group.add(coreFlare);

  // Forward superlaser emitter prong ring
  const emitter = new THREE.Mesh(new THREE.TorusGeometry(9, 1.4, 8, 20), mats.accentRed);
  emitter.position.z = 16;
  group.add(emitter);

  return { group, spinPart };
}

/**
 * Colossal Death Star-style Battle Sphere Boss — armored obsidian globe with deep equatorial
 * trench, concave glowing superlaser dish, meridian plating ribs, and polar spires!
 */
export function buildBossBattleSphere(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; spinPart: THREE.Group } {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  group.add(spinPart);

  const radius = 52;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 36, 28), mats.enemyHull);
  group.add(sphere);

  // Deep equatorial armored trench belt
  const trenchRing = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.6, 4.6, 10, 48), mats.darkFrame);
  trenchRing.rotation.x = Math.PI / 2;
  group.add(trenchRing);

  const trenchGlow = new THREE.Mesh(new THREE.TorusGeometry(radius + 1.8, 1.15, 6, 48), mats.enemyGlow);
  trenchGlow.rotation.x = Math.PI / 2;
  group.add(trenchGlow);

  // Meridian armored ribs wrapping the globe
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.35, 1.5, 6, 40), mats.darkFrame);
    rib.rotation.y = (i / 6) * Math.PI;
    group.add(rib);
  }

  // Iconic concave superlaser focus dish on the upper-front face (+Z facing player!)
  const dishGroup = new THREE.Group();
  dishGroup.position.set(0, 15, radius - 5.5);
  dishGroup.rotation.x = -0.28;
  group.add(dishGroup);

  const dishRim = new THREE.Mesh(new THREE.TorusGeometry(19.5, 2.8, 10, 32), mats.accentRed);
  dishGroup.add(dishRim);

  const dishInner = new THREE.Mesh(
    new THREE.SphereGeometry(18.5, 24, 16, 0, Math.PI * 2, 0, 1.15),
    mats.darkFrame
  );
  dishInner.rotation.x = -Math.PI / 2;
  dishInner.position.z = -12;
  dishGroup.add(dishInner);

  const dishCore = new THREE.Mesh(new THREE.SphereGeometry(4.5, 16, 12), mats.enemyGlow);
  dishCore.position.z = 1.5;
  dishGroup.add(dishCore);

  const dishFlare = makeGlowSprite(tex.glowTexture, 0xff4238, 42, 0.95);
  dishFlare.position.z = 4.0;
  dishGroup.add(dishFlare);

  // Rotating orbital armor ring girdle around the sphere for epic silhouette motion
  const girdle = new THREE.Mesh(new THREE.TorusGeometry(radius + 13, 2.4, 8, 48), mats.darkFrame);
  girdle.rotation.x = Math.PI * 0.44;
  spinPart.add(girdle);
  const girdleGlow = new THREE.Mesh(new THREE.TorusGeometry(radius + 13, 0.7, 6, 48), mats.accentRed);
  girdleGlow.rotation.x = Math.PI * 0.44;
  spinPart.add(girdleGlow);

  // Polar command spires
  for (const sign of [-1, 1]) {
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 6.2, 22, 8), mats.darkFrame);
    spire.position.y = sign * (radius + 6);
    if (sign < 0) spire.rotation.x = Math.PI;
    group.add(spire);
    const beacon = makeGlowSprite(tex.glowTexture, 0xff3b4c, 16, 0.8);
    beacon.position.y = sign * (radius + 16);
    group.add(beacon);
  }

  return { group, spinPart };
}

/**
 * Colossal Pyramid Fortress Boss (Obelisk) — hovering dark-obsidian stepped pyramid monolith
 * with glowing crimson rune bands, orbiting armor pylon shards, and blazing front lens core.
 */
export function buildBossPyramidObelisk(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; spinPart: THREE.Group } {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  group.add(spinPart);

  // Main upper pyramid hull (4-sided obsidian monolith)
  const upperCone = new THREE.Mesh(new THREE.ConeGeometry(54, 72, 4), mats.enemyHull);
  upperCone.rotation.y = Math.PI / 4;
  upperCone.position.y = 22;
  group.add(upperCone);

  // Inverted lower keel pyramid for imposing floating diamond-obelisk silhouette
  const lowerCone = new THREE.Mesh(new THREE.ConeGeometry(54, 34, 4), mats.darkFrame);
  lowerCone.rotation.y = Math.PI / 4;
  lowerCone.rotation.x = Math.PI;
  lowerCone.position.y = -31;
  group.add(lowerCone);

  // Stepped glowing crimson rune bands around the pyramid tiers
  for (const [r, y, thick] of [
    [55.5, -14, 1.8],
    [40.5, 6, 1.5],
    [25.5, 26, 1.3],
  ]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(r * 1.44, thick, r * 1.44), mats.enemyGlow);
    band.position.y = y;
    group.add(band);
  }

  // Armored corner buttress ribs wrapping the four slopes
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(5.5, 86, 5.5), mats.darkFrame);
    rib.position.set(Math.cos(a) * 26, 14, Math.sin(a) * 26);
    rib.lookAt(0, 62, 0);
    group.add(rib);

    const tipFin = new THREE.Mesh(new THREE.BoxGeometry(10, 4.5, 24), mats.accentRed);
    tipFin.position.set(Math.cos(a) * 44, -14, Math.sin(a) * 44);
    tipFin.rotation.y = -a + Math.PI / 2;
    group.add(tipFin);
  }

  // Forward superlaser lens embedded on lower front face (+Z)
  const lensRim = new THREE.Mesh(new THREE.TorusGeometry(10.5, 2.0, 8, 24), mats.accentRed);
  lensRim.position.set(0, -6, 38.5);
  group.add(lensRim);
  const lensCore = new THREE.Mesh(new THREE.SphereGeometry(5.8, 16, 12), mats.enemyGlow);
  lensCore.position.set(0, -6, 38.5);
  group.add(lensCore);
  const lensFlare = makeGlowSprite(tex.glowTexture, 0xff3b4c, 36, 0.92);
  lensFlare.position.set(0, -6, 44);
  group.add(lensFlare);

  // Orbiting crimson armor pylon ring spinning around the monolith
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const pylon = new THREE.Mesh(new THREE.OctahedronGeometry(7.2, 0), mats.enemyHull);
    pylon.scale.set(0.75, 2.4, 0.75);
    pylon.position.set(Math.cos(a) * 62, -6 + (i % 2 === 0 ? 10 : -8), Math.sin(a) * 62);
    spinPart.add(pylon);
    const pylonCore = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 0), mats.enemyGlow);
    pylonCore.position.set(Math.cos(a) * 62, -6 + (i % 2 === 0 ? 10 : -8), Math.sin(a) * 62);
    spinPart.add(pylonCore);
  }

  // Floating apex crown spire
  const apex = new THREE.Mesh(new THREE.OctahedronGeometry(8.5, 0), mats.enemyGlow);
  apex.scale.set(0.7, 1.9, 0.7);
  apex.position.y = 70;
  spinPart.add(apex);
  const apexFlare = makeGlowSprite(tex.glowTexture, 0xff4238, 30, 0.85);
  apexFlare.position.y = 70;
  group.add(apexFlare);

  return { group, spinPart };
}

/**
 * Colossal Assault Carrier Boss (Leviathan) — massive twin-hull catamaran carrier
 * with twin crimson flight decks, central arch bridge gantry, rotating radar array,
 * and sweeping dark-obsidian fins.
 */
export function buildBossAssaultCarrier(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; spinPart: THREE.Group } {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  spinPart.position.set(0, 26, -10);
  group.add(spinPart);

  // Twin parallel armored carrier hulls
  for (const side of [-1, 1]) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(28, 16, 128), mats.enemyHull);
    hull.position.set(side * 29, 0, 0);
    group.add(hull);

    // Armored prow wedge
    const prow = new THREE.Mesh(new THREE.ConeGeometry(16, 30, 4).rotateX(Math.PI / 2), mats.darkFrame);
    prow.scale.set(1.15, 0.65, 1);
    prow.position.set(side * 29, 0, 74);
    group.add(prow);

    // Crimson illuminated runway flight deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 114), mats.darkFrame);
    deck.position.set(side * 29, 8.6, 2);
    group.add(deck);
    const runway = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 108), mats.enemyGlow);
    runway.position.set(side * 29, 8.8, 2);
    group.add(runway);

    // Flank hangar bay strips
    const bay = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4.8, 68), mats.enemyGlow);
    bay.position.set(side * 43.2, -1.0, 0);
    group.add(bay);

    // Aggressive outward stabilizer wings
    const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 3.0, 46), mats.accentRed);
    wing.position.set(side * 52, -1.5, -18);
    wing.rotation.z = side * -0.18;
    group.add(wing);

    // Twin heavy rear thruster bells & molten crimson exhaust plumes per hull
    for (const ex of [-6.5, 6.5]) {
      const bell = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 5.2, 12, 10).rotateX(Math.PI / 2),
        mats.darkFrame
      );
      bell.position.set(side * 29 + ex, 0, -68);
      group.add(bell);
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(3.6, 26, 8).rotateX(-Math.PI / 2),
        mats.engineRed
      );
      flame.position.set(side * 29 + ex, 0, -82);
      group.add(flame);
      const flare = makeGlowSprite(tex.glowTexture, 0xff3b3b, 20, 0.85);
      flare.position.set(side * 29 + ex, 0, -72);
      group.add(flare);
    }
  }

  // Central cross-hull reactor bridge & dramatic overhead gantry arch
  const midDeck = new THREE.Mesh(new THREE.BoxGeometry(38, 10, 44), mats.darkFrame);
  midDeck.position.set(0, -1, -10);
  group.add(midDeck);

  const gantry = new THREE.Mesh(new THREE.BoxGeometry(62, 10, 18), mats.enemyHull);
  gantry.position.set(0, 18, -10);
  group.add(gantry);

  const bridgeBand = new THREE.Mesh(new THREE.BoxGeometry(48, 2.2, 1.2), mats.enemyGlow);
  bridgeBand.position.set(0, 19, -0.8);
  group.add(bridgeBand);

  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(10, 18, 16), mats.darkFrame);
    pillar.position.set(side * 25, 9, -10);
    group.add(pillar);
  }

  // Forward central chasm superlaser core
  const coreSphere = new THREE.Mesh(new THREE.SphereGeometry(8.5, 16, 12), mats.enemyGlow);
  coreSphere.position.set(0, 2, 22);
  group.add(coreSphere);
  const mawFlare = makeGlowSprite(tex.glowTexture, 0xff4238, 42, 0.92);
  mawFlare.position.set(0, 2, 52);
  group.add(mawFlare);

  // Rotating twin command radar array above gantry arch
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(38, 2.4, 3.8), mats.accentRed);
  radarBar.position.y = 4;
  spinPart.add(radarBar);
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.8, 10, 8), mats.darkFrame);
  spinPart.add(radarMast);

  return { group, spinPart };
}

/**
 * Colossal Polyhedral Core Boss (Apocalypse) — monumental icosahedral molten reactor
 * inside a spinning outer armored gimbal ring with 6 radial floating shields.
 */
export function buildBossPrismCore(
  mats: SharedShipMaterials,
  tex: ProceduralTextureSet
): { group: THREE.Group; spinPart: THREE.Group } {
  const group = new THREE.Group();
  const spinPart = new THREE.Group();
  group.add(spinPart);

  // Central blazing crimson icosahedron core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(24, 0), mats.enemyGlow);
  group.add(core);

  // Faceted obsidian armored cage framing the reactor core
  const cage = new THREE.Mesh(
    new THREE.IcosahedronGeometry(30, 0),
    new THREE.MeshBasicMaterial({
      color: 0xff3b4c,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
    })
  );
  group.add(cage);

  const coreFlare = makeGlowSprite(tex.glowTexture, 0xff3b4c, 68, 0.92);
  group.add(coreFlare);

  // Tilted fixed inner containment ring
  const innerGyro = new THREE.Mesh(new THREE.TorusGeometry(42, 3.4, 8, 36), mats.darkFrame);
  innerGyro.rotation.x = Math.PI * 0.35;
  innerGyro.rotation.y = Math.PI * 0.2;
  group.add(innerGyro);
  const innerGlow = new THREE.Mesh(new THREE.TorusGeometry(42, 0.95, 6, 36), mats.accentRed);
  innerGlow.rotation.x = Math.PI * 0.35;
  innerGlow.rotation.y = Math.PI * 0.2;
  group.add(innerGlow);

  // Giant spinning outer gimbal ring carrying 6 radial armored shield petals + turrets
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(62, 4.8, 10, 48), mats.enemyHull);
  spinPart.add(outerRing);
  const outerGlow = new THREE.Mesh(new THREE.TorusGeometry(62, 1.35, 6, 48), mats.enemyGlow);
  outerGlow.position.z = 4.2;
  spinPart.add(outerGlow);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.BoxGeometry(16, 26, 12), mats.enemyHull);
    petal.position.set(Math.cos(a) * 62, Math.sin(a) * 62, 0);
    petal.rotation.z = a;
    spinPart.add(petal);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(11, 8, 16), mats.accentRed);
    blade.position.set(Math.cos(a) * 74, Math.sin(a) * 74, 0);
    blade.rotation.z = a;
    spinPart.add(blade);
  }

  // Forward focusing aperture ring (+Z)
  const aperture = new THREE.Mesh(new THREE.TorusGeometry(13, 2.2, 8, 24), mats.accentRed);
  aperture.position.z = 31;
  group.add(aperture);

  // Sharp top/bottom axial energy spires
  for (const sign of [-1, 1]) {
    const spire = new THREE.Mesh(new THREE.ConeGeometry(7.5, 34, 6), mats.darkFrame);
    spire.position.y = sign * 50;
    if (sign < 0) spire.rotation.x = Math.PI;
    group.add(spire);
    const tip = makeGlowSprite(tex.glowTexture, 0xff4238, 20, 0.85);
    tip.position.y = sign * 67;
    group.add(tip);
  }

  return { group, spinPart };
}

/**
 * Railgun capital-ship beam connecting two 3D points (outer plasma sheath + white-hot core)
 */
export function buildRailgunBeam(mats: SharedShipMaterials, isEnemy = false): {
  group: THREE.Group;
  outer: THREE.Mesh;
  core: THREE.Mesh;
} {
  const group = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.35, 1, 8, 1, true).rotateX(Math.PI / 2),
    isEnemy ? mats.beamRed : mats.beamBlue
  );
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 1, 6, 1, true).rotateX(Math.PI / 2),
    mats.beamCore
  );
  group.add(outer);
  group.add(core);
  return { group, outer, core };
}

export function orientBeamBetween(
  beam: THREE.Group,
  start: THREE.Vector3,
  end: THREE.Vector3,
  thickness = 1
): void {
  beam.position.copy(start).add(end).multiplyScalar(0.5);
  const dist = Math.max(0.01, start.distanceTo(end));
  beam.lookAt(end);
  beam.scale.set(thickness, thickness, dist);
}
