import * as THREE from 'three';
import { addMesh } from './character';
import { BOXES, SOLIDS, type SolidAABB } from '../shared/layout';

const R = Math.random;

function createTexture(
  base: string,
  draw: (g: CanvasRenderingContext2D) => void,
  maxAniso: number,
  grainCount = 3000,
): THREE.CanvasTexture {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  draw(g);
  for (let i = 0; i < grainCount; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? '60,40,20' : '255,245,220'},${R() * 0.16})`;
    const s = R() * 2.5 + 0.8;
    g.fillRect(R() * S, R() * S, s, s);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

const blocks = (bw: number, bh: number, hue: number) => (g: CanvasRenderingContext2D) => {
  for (let y = 0; y < 256; y += bh) {
    for (let x = -(((y / bh) % 2) * bw) / 2; x < 256; x += bw) {
      g.fillStyle = `hsl(${hue + R() * 6},${28 + R() * 12}%,${56 + R() * 14}%)`;
      g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
    }
  }
};

const std = (map: THREE.CanvasTexture, roughness = 0.92, bump = 1.5) =>
  new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map,
    roughness,
    bumpMap: map,
    bumpScale: bump,
  });

export interface MapAssets {
  solids: SolidAABB[];
  sun: THREE.DirectionalLight;
  dust: THREE.Points;
}

export function createMap(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): MapAssets {
  const maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const brick = std(createTexture('#9b855f', blocks(64, 32, 34), maxAniso), 0.95, 2.5);
  const stone = std(createTexture('#8d7c60', blocks(51, 51, 36), maxAniso), 0.9, 2.5);
  const plaster = std(
    createTexture(
      '#d8c39b',
      (g) => {
        for (let i = 0; i < 40; i++) {
          g.fillStyle = `rgba(150,115,75,${R() * 0.12})`;
          g.beginPath();
          g.arc(R() * 256, R() * 256, R() * 34, 0, Math.PI * 2);
          g.fill();
        }
      },
      maxAniso,
    ),
  );
  const wood = std(
    createTexture(
      '#8a5a30',
      (g) => {
        for (let x = 0; x < 256; x += 43) {
          g.fillStyle = `hsl(28,48%,${28 + R() * 12}%)`;
          g.fillRect(x + 2, 0, 40, 256);
        }
        g.strokeStyle = '#4d3018';
        g.lineWidth = 22;
        g.strokeRect(11, 11, 234, 234);
        g.beginPath();
        g.moveTo(15, 241);
        g.lineTo(241, 15);
        g.stroke();
      },
      maxAniso,
    ),
    0.75,
    1.8,
  );
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3632, metalness: 0.85, roughness: 0.4 });
  const sack = new THREE.MeshStandardMaterial({ color: 0x9c8a5c, roughness: 1 });

  function block(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: THREE.Material,
    uv = 3,
  ) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (uv) {
      const a = geo.attributes.uv;
      const dims: Array<[number, number]> = [
        [d, h],
        [d, h],
        [w, d],
        [w, d],
        [w, h],
        [w, h],
      ];
      for (let i = 0; i < 24; i++) {
        const [u, v] = dims[i >> 2];
        a.setXY(i, (a.getX(i) * u) / uv, (a.getY(i) * v) / uv);
      }
    }
    return addMesh(scene, geo, material, x, y + h / 2, z);
  }

  // Shared transform helpers for instancing
  const mx = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const scale = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const tint = new THREE.Color();

  // Courtyard floor + extended desert terrain apron so nothing floats over void
  block(34, 0.2, 48, 0, -0.2, 0, stone);
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 220),
    new THREE.MeshStandardMaterial({ color: 0xcab58f, roughness: 0.98, metalness: 0 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.18;
  apron.receiveShadow = true;
  scene.add(apron);

  const mats: Partial<Record<string, THREE.Material>> = { brick, stone, plaster, wood };
  const sandMatrices: THREE.Matrix4[] = [];
  for (const b of BOXES) {
    const m = mats[b.mat];
    if (m) block(b.w, b.h, b.d, b.x, b.y, b.z, m, b.mat === 'wood' ? 0 : 3);
    if (b.mat === 'sand') {
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < 3 - (r % 2); i++) {
          const x = b.x - 0.8 + i * 0.8 + (r % 2) * 0.4;
          const y = 0.16 + r * 0.29;
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
          sandMatrices.push(
            new THREE.Matrix4().compose(new THREE.Vector3(x, y, b.z), q, new THREE.Vector3(1, 1, 1)),
          );
        }
      }
    }
  }
  if (sandMatrices.length > 0) {
    const sandGeo = new THREE.CapsuleGeometry(0.17, 0.4, 4, 10);
    const sandInst = new THREE.InstancedMesh(sandGeo, sack, sandMatrices.length);
    sandMatrices.forEach((m, i) => sandInst.setMatrixAt(i, m));
    sandInst.computeBoundingSphere();
    sandInst.castShadow = true;
    sandInst.receiveShadow = true;
    scene.add(sandInst);
  }

  // 中央の塔の屋根と旗
  block(2.8, 0.3, 2.8, 0, 3.4, 0, brick);
  const cone = addMesh(scene, new THREE.ConeGeometry(1.8, 1.2, 4), wood, 0, 4.3, 0);
  cone.rotation.y = Math.PI / 4;
  for (const s of [-1, 1]) {
    block(
      0.9,
      2,
      0.04,
      0,
      1,
      s * 1.23,
      new THREE.MeshStandardMaterial({ color: s > 0 ? 0x9b2f22 : 0x24527a, roughness: 1 }),
    );
  }

  // 瓦礫（InstancedMesh）
  const rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.09), stone, 180);
  for (let i = 0; i < 180; i++) {
    euler.set(R() * 3, R() * 3, R() * 3);
    quat.setFromEuler(euler);
    scale.set(0.3 + R(), 0.2 + R() * 0.5, 0.3 + R());
    pos.set((R() < 0.5 ? -1 : 1) * (13.5 + R() * 1.4), 0.02, (R() - 0.5) * 44);
    mx.compose(pos, quat, scale);
    rock.setMatrixAt(i, mx);
    const v = 0.85 + R() * 0.28;
    tint.setRGB(v, v * 0.98, v * 0.94);
    rock.setColorAt(i, tint);
  }
  rock.computeBoundingSphere();
  rock.receiveShadow = true;
  scene.add(rock);

  // Shared prop geometries
  const potProfile = [
    [0, 0],
    [0.22, 0],
    [0.38, 0.35],
    [0.3, 0.65],
    [0.14, 0.8],
    [0.2, 0.9],
  ].map(([px, py]) => new THREE.Vector2(px, py));
  const potGeo = new THREE.LatheGeometry(potProfile, 14);
  const potMat = new THREE.MeshStandardMaterial({
    color: 0xa85a32,
    roughness: 0.7,
    side: THREE.DoubleSide,
  });

  const barrelPts = [0, 0.25, 0.5, 0.75, 1].map(
    (u) => new THREE.Vector2(0.42 + Math.sin(u * Math.PI) * 0.11, u * 1.15),
  );
  const barrelGeo = new THREE.LatheGeometry(barrelPts, 14);
  const barrelLidGeo = new THREE.CircleGeometry(0.42, 14);
  barrelLidGeo.rotateX(-Math.PI / 2);

  const hoopGeo = new THREE.TorusGeometry(0.5, 0.022, 5, 16);
  hoopGeo.rotateX(Math.PI / 2);
  const hoopMatrices: THREE.Matrix4[] = [];

  const trunkSegGeo = new THREE.CylinderGeometry(0.19, 0.23, 0.6, 8);
  const trunkMatrices: THREE.Matrix4[] = [];

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x4f7a2a,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const leafGeo = new THREE.PlaneGeometry(0.8, 3.2, 1, 7);
  {
    const lp = leafGeo.attributes.position;
    for (let j = 0; j < lp.count; j++) {
      const u = (lp.getY(j) + 1.6) / 3.2;
      lp.setXYZ(
        j,
        lp.getX(j) * Math.sin(u * 3 + 0.1) * (j % 2 ? 1 : 0.6),
        Math.sin(u * 2.6) * 0.8 - u * u * 1.1,
        -u * 3,
      );
    }
    leafGeo.computeVertexNormals();
  }
  const leafMatrices: THREE.Matrix4[] = [];

  const signGeo = new THREE.PlaneGeometry(1.8, 1.8);
  const poleGeo = new THREE.CylinderGeometry(0.055, 0.055, 2.52, 8);

  for (const s of [-1, 1]) {
    block(1.3, 0.3, 46, s * 15.4, 6, 0, stone);
    block(32, 0.3, 1.3, 0, 6, s * 23, stone);
    block(8.3, 0.25, 1.3, s * 11, 3.4, s * 4, stone);
    block(9.3, 0.25, 1.3, s * -9, 3.6, s * 16, stone);

    // 日よけの布と柱（目線の高さからも見える厚みと垂れ幕付き）
    const cloth = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createTexture(
        s > 0 ? '#b5402c' : '#2c6a78',
        (g) => {
          g.fillStyle = '#e8d9b0';
          for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 32, 256);
        },
        maxAniso,
        1200,
      ),
      side: THREE.DoubleSide,
      roughness: 1,
    });
    const awning = addMesh(scene, new THREE.BoxGeometry(3.6, 0.08, 2.5), cloth, s * 13.6, 2.88, s * 17);
    awning.rotation.z = s * 0.24;
    addMesh(scene, new THREE.BoxGeometry(0.08, 0.36, 2.52), cloth, s * 11.95, 2.38, s * 17);
    for (const dz of [-1.1, 1.1]) {
      addMesh(scene, poleGeo, wood, s * 12, 1.26, s * 17 + dz);
    }

    // 壺
    for (const [x, z, k] of [
      [-14.3, 19, 1],
      [-13.6, 19.8, 0.7],
      [4, 13.5, 0.8],
      [14.2, 2, 1],
    ]) {
      addMesh(scene, potGeo, potMat, s * x, 0, s * z).scale.setScalar(k);
    }

    // 樽（フープはInstancedMeshで一括描画）
    for (const [x, z] of [
      [-13.8, 12],
      [-13.8, 13.2],
      [-12.7, 12.6],
    ]) {
      addMesh(scene, barrelGeo, wood, s * x, 0, s * z);
      addMesh(scene, barrelLidGeo, wood, s * x, 1.15, s * z);
      for (const [y, r] of [
        [0.12, 0.47],
        [0.35, 0.52],
        [0.8, 0.52],
        [1.03, 0.47],
      ]) {
        const sc = r / 0.5;
        hoopMatrices.push(
          new THREE.Matrix4().compose(
            new THREE.Vector3(s * x, y, s * z),
            new THREE.Quaternion(),
            new THREE.Vector3(sc, 1, sc),
          ),
        );
      }
    }

    // 外側の建物と窓
    for (let i = -2; i <= 2; i++) {
      const h = 8 + R() * 4;
      const x = s * 19.5;
      const z = i * 9;
      block(7, h, 7.5, x, 0, z, plaster);
      block(7.5, 0.35, 8, x, h, z, brick);
      for (const dz of [-2, 2]) {
        for (let y = 6.7; y < h - 1; y += 2.2) {
          block(0.15, 1.4, 1.1, s * 15.95, y, z + dz, iron);
          block(0.3, 0.15, 1.4, s * 15.9, y - 0.15, z + dz, stone);
        }
      }
    }

    // サイト表示
    const sign = createTexture(
      '#cdb58a',
      (g) => {
        g.fillStyle = '#a8321f';
        g.font = 'bold 200px sans-serif';
        g.textAlign = 'center';
        g.fillText(s > 0 ? 'A' : 'B', 128, 200);
      },
      maxAniso,
      800,
    );
    const signMat = std(sign);
    signMat.polygonOffset = true;
    signMat.polygonOffsetFactor = -1;
    signMat.polygonOffsetUnits = -1;
    addMesh(scene, signGeo, signMat, s * 11, 1.9, s * 4 + s * 0.51).rotation.y =
      s > 0 ? 0 : Math.PI;

    // ヤシの木（幹・葉ともInstancedMeshで一括描画）
    for (let i = 0; i < 10; i++) {
      trunkMatrices.push(
        new THREE.Matrix4().makeTranslation(s * 13 + s * i * i * -0.006, 0.3 + i * 0.58, -s * 19),
      );
    }
    for (let i = 0; i < 11; i++) {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, i * 0.571, 0));
      leafMatrices.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(s * 12.5, 5.9, -s * 19),
          q,
          new THREE.Vector3(1, 1, 1),
        ),
      );
    }
  }

  const hoopsInst = new THREE.InstancedMesh(hoopGeo, iron, hoopMatrices.length);
  hoopMatrices.forEach((m, i) => hoopsInst.setMatrixAt(i, m));
  hoopsInst.computeBoundingSphere();
  hoopsInst.receiveShadow = true;
  scene.add(hoopsInst);

  const trunkInst = new THREE.InstancedMesh(trunkSegGeo, wood, trunkMatrices.length);
  trunkMatrices.forEach((m, i) => trunkInst.setMatrixAt(i, m));
  trunkInst.computeBoundingSphere();
  trunkInst.castShadow = true;
  trunkInst.receiveShadow = true;
  scene.add(trunkInst);

  const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, leafMatrices.length);
  leafMatrices.forEach((m, i) => leafInst.setMatrixAt(i, m));
  leafInst.computeBoundingSphere();
  leafInst.castShadow = true;
  leafInst.receiveShadow = true;
  scene.add(leafInst);

  // アーチ
  const arch = new THREE.Shape();
  arch.moveTo(-5, 0);
  arch.lineTo(-3, 0);
  arch.lineTo(-3, 2.6);
  arch.absarc(0, 2.6, 3, Math.PI, 0, true);
  arch.lineTo(3, 0);
  arch.lineTo(5, 0);
  arch.lineTo(5, 6.4);
  arch.lineTo(-5, 6.4);
  const ag = new THREE.ExtrudeGeometry(arch, {
    depth: 1,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    curveSegments: 20,
  });
  const am = plaster.clone();
  am.map = plaster.map!.clone();
  am.map.repeat.set(0.3, 0.3);
  am.bumpMap = am.map;
  am.map.needsUpdate = true;
  addMesh(scene, ag, am, 0, 0, -0.5);

  // 電飾（75個を1回のドローコールに集約）
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe0a0,
    emissive: 0xffb850,
    emissiveIntensity: 4.5,
  });
  const bulbGeo = new THREE.SphereGeometry(0.055, 6, 5);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x222222 });
  const bulbMatrices: THREE.Matrix4[] = [];
  for (const z of [-12, -2, 11]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const x = -15 + i * 1.25;
      const y = 5.6 - Math.sin((i / 24) * Math.PI) * 0.9;
      pts.push(new THREE.Vector3(x, y, z));
      bulbMatrices.push(new THREE.Matrix4().makeTranslation(x, y - 0.08, z));
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
  }
  const bulbsInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbMatrices.length);
  bulbMatrices.forEach((m, i) => bulbsInst.setMatrixAt(i, m));
  bulbsInst.computeBoundingSphere();
  scene.add(bulbsInst);

  // 空と太陽
  const sunDir = new THREE.Vector3(0.45, 0.75, 0.3).normalize();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(110, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { sun: { value: sunDir } },
      vertexShader:
        'varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sun;varying vec3 v;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){float y=max(v.y,0.);vec3 c=mix(vec3(.82,.75,.62),vec3(.18,.4,.75),pow(y,.55));
      vec2 p=v.xz/(y+.15)*2.;float cl=n(p)*.55+n(p*2.7)*.3+n(p*7.)*.15;
      c=mix(c,vec3(1.,.96,.9),smoothstep(.52,.8,cl)*smoothstep(.02,.2,y));
      float s=max(dot(v,sun),0.);c+=vec3(1.,.8,.5)*(pow(s,800.)*8.+pow(s,8.)*.2);gl_FragColor=vec4(c,1.);}`,
    }),
  );

  const envScene = new THREE.Scene();
  envScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  scene.add(sky);

  scene.background = new THREE.Color(0xd8c7a5);
  scene.fog = new THREE.Fog(0xd8c7a5, 32, 115);

  const sun = new THREE.DirectionalLight(0xffe2b5, 3.1);
  sun.position.copy(sunDir).multiplyScalar(45);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, far: 100 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new THREE.HemisphereLight(0xbcd4ff, 0x9a7b52, 0.72));

  // 漂う砂ぼこり（軽量化: 180粒）
  const dustCount = 180;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustPos.length; i++) {
    dustPos[i] = i % 3 === 1 ? R() * 6 : (R() - 0.5) * (i % 3 ? 44 : 30);
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(
    dg,
    new THREE.PointsMaterial({
      color: 0xffe8c0,
      size: 0.032,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );
  scene.add(dust);

  return { solids: SOLIDS, sun, dust };
}
