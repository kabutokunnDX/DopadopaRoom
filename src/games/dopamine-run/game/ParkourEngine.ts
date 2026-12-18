import * as THREE from 'three';
import { createGameTextures, GameTextureLibrary } from './textures';
import { ParkourAudio } from './audio';

export interface ActionState {
  crouching: boolean;
  sliding: boolean;
  wallRunning: boolean;
  jumpPressed: boolean;
  slidePressed: boolean;
}

export interface EngineCallbacks {
  onMetricsUpdate: (time: number, distance: number, gates: number) => void;
  onActionStateChange: (state: ActionState) => void;
  onPauseRequest: () => void;
  onGatePass: (gateIndex: number) => void;
  onFallRespawn: () => void;
}

interface BoxCollider {
  x: number;
  z: number;
  y0: number;
  y1: number;
  hw: number;
  hd: number;
  c: number;
  s: number;
  boundR: number;
}

interface ChunkItem {
  m: THREE.Mesh;
  b: BoxCollider | null;
}

interface Chunk {
  i: number;
  x: number;
  z: number;
  r: number;
  items: ChunkItem[];
}

interface DecorGroup {
  x: number;
  z: number;
  r: number;
  top: number;
  ch: number;
  dead?: boolean;
  items: ChunkItem[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const hash3 = (x: number, y: number, z: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

const _spawnVec = new THREE.Vector3(0, 1.9, 0);
const _colAmber = new THREE.Color(0xff7b3d);
const _colVerdigris = new THREE.Color(0x64f0cb);
const _colLightAmber = new THREE.Color(0xff8647);
const _colLightMint = new THREE.Color(0x5be8c4);

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function applyTriplanarBoxUVs(geo: THREE.BufferGeometry, tileSize: number): void {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  if (!pos || !norm || !uv) return;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (ny >= nx && ny >= nz) {
      uv.setXY(i, x / tileSize, z / tileSize);
    } else if (nx >= nz) {
      uv.setXY(i, z / tileSize, y / tileSize);
    } else {
      uv.setXY(i, x / tileSize, y / tileSize);
    }
  }
  uv.needsUpdate = true;
}

function scaleCylinderUVs(geo: THREE.BufferGeometry, r: number, h: number, tileSize: number): void {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const repeatU = Math.max(1, Math.round((2 * Math.PI * r) / tileSize));
  const repeatV = Math.max(1, h / tileSize);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatU, uv.getY(i) * repeatV);
  }
  uv.needsUpdate = true;
}

export class ParkourEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isTouch: boolean;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: GameTextureLibrary;
  private audio: ParkourAudio;

  private skyDome: THREE.Mesh;
  private dustPoints: THREE.Points;
  private dustPositions: Float32Array;

  // Pre-allocated Gate Pass VFX Rig (zero per-frame GC)
  private gateShockwave1: THREE.Mesh;
  private gateShockwave2: THREE.Mesh;
  private gateBurstPoints: THREE.Points;
  private gateBurstPositions: Float32Array;
  private gateBurstVel: Float32Array;
  private gateFlashLight: THREE.PointLight;
  private gateFxActive = false;
  private gateFxTime = 0;

  // Shared lightweight materials (never cloned per building!)
  private rockMat: THREE.MeshLambertMaterial;
  private roadMat: THREE.MeshLambertMaterial;
  private wallRunMat: THREE.MeshLambertMaterial;
  private buildingMats: THREE.MeshLambertMaterial[];
  private buildingTrimMat: THREE.MeshLambertMaterial;
  private gateGeo: THREE.TorusGeometry;
  private sharedMats: THREE.Material[];

  // World generation state
  private colliders: BoxCollider[] = [];
  private decorGroups: DecorGroup[] = [];
  private gates: THREE.Mesh[] = [];
  private chunks: Chunk[] = [];
  private curItems: ChunkItem[] = [];
  private seed = 1;
  private genState = {
    x: 0,
    y: 0,
    z: 0,
    dir: 0,
    pw: 14,
    pd: 14,
    i: 0,
    mode: 'j' as 'j' | 'c',
    left: 0,
    k: 0,
  };

  // Player physics state
  private pos = _spawnVec.clone();
  private vel = new THREE.Vector3();
  private sp = _spawnVec.clone();
  private lowestGroundedY = _spawnVec.y;
  private yaw = 0;
  private pitch = 0;
  private ground = false;
  private wasGround = false;
  private coy = 0;
  private jb = 0;
  private nextGate = 0;
  private elapsed = 0;
  private running = false;
  private wt = 0;
  private wn: { x: number; z: number } | null = null;
  private wcd = 0;
  private roll = 0;
  private dist = 0;
  private cpi = 0;
  private sliding = false;
  private boost = 0;
  private exposurePulse = 0;
  private brightness = 1.0;
  private slideY = 0;
  private ht = 0.15;
  private crouch = false;

  // Input state
  private keys: Record<string, boolean> = {};
  private joy = { x: 0, y: 0 };
  private slideBtn = false;
  private jumpBtn = false;
  private isMouseDragging = false;
  private activeTouches: Record<number, { x: number; y: number; m: 'j' | 'l' | 's' | 'jb' }> = {};
  private lastActionState: ActionState = {
    crouching: false,
    sliding: false,
    wallRunning: false,
    jumpPressed: false,
    slidePressed: false,
  };

  // Loop & lifecycle
  private frameId = 0;
  private lastTime = performance.now();
  private hudTimer = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, isTouch: boolean) {
    this.container = container;
    this.callbacks = callbacks;
    this.isTouch = isTouch;
    this.isSoftwareGl = detectSoftwareGl();
    this.audio = new ParkourAudio();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isTouch,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.getBaseExposure();
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isTouch ? 1.25 : 1.5)
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    const fogColor = 0x56777a;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(fogColor);
    this.scene.fog = new THREE.Fog(fogColor, 22, 185);

    this.camera = new THREE.PerspectiveCamera(
      80,
      window.innerWidth / window.innerHeight,
      0.15,
      380
    );
    this.camera.rotation.order = 'YXZ';

    this.textures = createGameTextures(this.renderer);

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(340, 16, 12);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.textures.sky,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyDome);

    // Desolate overcast lighting rig (fast, crisp, zero shadow-pass doubling)
    const hemiLight = new THREE.HemisphereLight(0xa7cdce, 0x16292c, 0.98);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xcfe8e7, 1.15);
    sunLight.position.set(55, 82, -38);
    this.scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x4c858b, 0.55);
    rimLight.position.set(-55, 34, 65);
    this.scene.add(rimLight);

    // Drifting desolate mist motes (80 lightweight particles)
    const dustCount = 80;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 48;
      this.dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 20;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      map: this.textures.particle,
      size: 0.38,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      color: 0xb7d9d6,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // Pre-allocated Gate Pass Shockwave & Resonance Particle Pool
    this.gateShockwave1 = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.14, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0xff7b3d,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.gateShockwave1.visible = false;
    this.scene.add(this.gateShockwave1);

    this.gateShockwave2 = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.075, 6, 32),
      new THREE.MeshBasicMaterial({
        color: 0x7ef2d2,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this.gateShockwave2.visible = false;
    this.scene.add(this.gateShockwave2);

    const burstCount = 28;
    this.gateBurstPositions = new Float32Array(burstCount * 3);
    this.gateBurstVel = new Float32Array(burstCount * 3);
    const burstColors = new Float32Array(burstCount * 3);
    const colA = new THREE.Color(0xff7f40);
    const colB = new THREE.Color(0x69f0cb);
    for (let i = 0; i < burstCount; i++) {
      const c = i % 2 === 0 ? colA : colB;
      burstColors[i * 3] = c.r;
      burstColors[i * 3 + 1] = c.g;
      burstColors[i * 3 + 2] = c.b;
    }
    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this.gateBurstPositions, 3));
    burstGeo.setAttribute('color', new THREE.BufferAttribute(burstColors, 3));
    const burstMat = new THREE.PointsMaterial({
      map: this.textures.particle,
      size: 0.85,
      transparent: true,
      opacity: 0,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gateBurstPoints = new THREE.Points(burstGeo, burstMat);
    this.gateBurstPoints.visible = false;
    this.gateBurstPoints.frustumCulled = false;
    this.scene.add(this.gateBurstPoints);

    this.gateFlashLight = new THREE.PointLight(0xff8647, 0, 38, 1.4);
    this.scene.add(this.gateFlashLight);

    // Lightweight Lambert Materials in blue-green palette
    this.rockMat = new THREE.MeshLambertMaterial({
      map: this.textures.rock,
      vertexColors: true,
      flatShading: true,
    });

    this.roadMat = new THREE.MeshLambertMaterial({
      map: this.textures.road,
      vertexColors: true,
    });

    this.wallRunMat = new THREE.MeshLambertMaterial({
      map: this.textures.wallRun,
      vertexColors: true,
    });

    this.buildingMats = [0xd6e6e4, 0xc0d5d4, 0xebefee].map(
      (tint) =>
        new THREE.MeshLambertMaterial({
          map: this.textures.building,
          color: tint,
        })
    );

    this.buildingTrimMat = new THREE.MeshLambertMaterial({
      map: this.textures.buildingTrim,
    });

    this.gateGeo = new THREE.TorusGeometry(2.8, 0.26, 8, 28);
    this.sharedMats = [
      this.rockMat,
      this.roadMat,
      this.wallRunMat,
      this.buildingTrimMat,
      ...this.buildingMats,
    ];

    this.seed = this.createRandomSeed();
    this.initCourse();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTime = performance.now();
    this.scheduleTick();
  }

  private createRandomSeed(): number {
    let s = 1 + Math.floor(Math.random() * 2147483645);
    // Advance Park-Miller LCG a few steps to avoid correlation on the first random draw
    for (let i = 0; i < 6; i++) {
      s = (s * 16807) % 2147483647;
    }
    return s;
  }

  private rnd = (): number => {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  };

  private put(m: THREE.Mesh): THREE.Mesh {
    this.scene.add(m);
    this.curItems.push({ m, b: null });
    return m;
  }

  private slabGeo(w: number, h: number, d: number, up: boolean): THREE.BufferGeometry {
    const g = new THREE.BoxGeometry(
      w,
      h,
      d,
      Math.max(1, Math.round(w / 5)),
      1,
      Math.max(1, Math.round(d / 5))
    );
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    const q = new THREE.Color();

    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const top = y > h / 2 - 0.01;
      const n =
        Math.sin(x * 0.9 + z * 0.4 + y * 0.3) * 0.5 +
        Math.sin(z * 1.3 - y * 0.8) * 0.3 +
        Math.sin(y * 1.7 + x * 0.5) * 0.2;
      const bi = Math.floor((y + h / 2) * 1.2);
      if (Math.abs(x) > w / 2 - 0.01) x += Math.sign(x) * n * 0.35;
      if (Math.abs(z) > d / 2 - 0.01) z += Math.sign(z) * n * 0.35;
      if (y < -h / 2 + 0.01) y += (up ? 1 : -1) * (n + 1) * 0.8;
      p.setXYZ(i, x, y, z);

      const light = clamp(
        0.74 +
          0.14 * hash3(bi, 1, 2) +
          (top ? 0.1 + 0.06 * hash3(Math.round(x * 0.7), 1, Math.round(z * 0.7)) : 0) -
          n * 0.05,
        0.56,
        1.0
      );
      q.setHSL(0.49 + 0.02 * hash3(bi, 2, 5), 0.14 + 0.08 * hash3(bi, 4, 1), light);
      c[i * 3] = q.r;
      c[i * 3 + 1] = q.g;
      c[i * 3 + 2] = q.b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    applyTriplanarBoxUVs(g, 6);
    return g;
  }

  private addBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    solid = true,
    r = 0,
    kind: 'box' | 'road' | 'wall' | 'rockRoof' | 'bld' | 'bldTrim' = 'road',
    bldMatIdx = 0
  ): void {
    let geo: THREE.BufferGeometry;
    let mat: THREE.Material;

    if (kind === 'road' || kind === 'wall' || kind === 'rockRoof') {
      geo = this.slabGeo(w, h, d, kind === 'rockRoof');
      mat = kind === 'wall' ? this.wallRunMat : kind === 'rockRoof' ? this.rockMat : this.roadMat;
    } else if (kind === 'bld' || kind === 'bldTrim') {
      geo = new THREE.BoxGeometry(w, h, d);
      applyTriplanarBoxUVs(geo, kind === 'bld' ? 14 : 6);
      mat =
        kind === 'bld'
          ? this.buildingMats[bldMatIdx % this.buildingMats.length]
          : this.buildingTrimMat;
    } else {
      geo = new THREE.BoxGeometry(w, h, d);
      applyTriplanarBoxUVs(geo, 8);
      mat = this.roadMat;
    }

    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.y = r;
    this.scene.add(m);

    let b: BoxCollider | null = null;
    if (solid) {
      const hw = w / 2;
      const hd = d / 2;
      b = {
        x,
        z,
        y0: y - h / 2,
        y1: y + h / 2,
        hw,
        hd,
        c: Math.cos(r),
        s: Math.sin(r),
        boundR: hw + hd,
      };
      this.colliders.push(b);
    }
    this.curItems.push({ m, b });
  }

  private makeRock(r: number, h: number, top: number): THREE.Mesh {
    const g = new THREE.CylinderGeometry(r * top, r, h, 7, 8);
    scaleCylinderUVs(g, r, h, 10);
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    const q = new THREE.Color();

    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const u = y / h + 0.5;
      const bi = Math.floor(u * 10);
      const a = Math.atan2(z, x);
      const n =
        Math.sin(a * 3 + y * 0.21) * 0.5 +
        Math.sin(a * 7 - y * 0.43) * 0.3 +
        Math.sin(a * 13 + y * 0.9) * 0.12;
      const s = (1 + n * 0.22) * (1 + 0.4 * (hash3(bi, 7, 3) - 0.5));
      x *= s;
      z *= s;
      if (u > 0.99) y += (hash3(x, 0, z) - 0.4) * r * 0.6;
      p.setXYZ(i, x, y, z);

      const lum = clamp(0.66 + 0.2 * hash3(bi, 1, 2) + 0.1 * u - n * 0.06, 0.5, 1.0);
      q.setHSL(0.49 + 0.025 * hash3(bi, 2, 5), 0.15 + 0.1 * hash3(bi, 4, 1), lum);
      c[i * 3] = q.r;
      c[i * 3 + 1] = q.g;
      c[i * 3 + 2] = q.b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.computeVertexNormals();
    return new THREE.Mesh(g, this.rockMat);
  }

  private addGate(px: number, py: number, pz: number, d: number, i: number): void {
    const mat = new THREE.MeshLambertMaterial({
      color: 0x627c7e,
      emissive: 0x000000,
      emissiveIntensity: 0,
    });
    const m = new THREE.Mesh(this.gateGeo, mat);
    m.position.set(px, py, pz);
    m.rotation.y = Math.PI - d;
    m.userData.sp = new THREE.Vector3(px, py - 2.8 + 1.9, pz);
    m.userData.i = i;
    this.put(m);
    this.gates.push(m);
  }

  private addBuilding(cx: number, by: number, cz: number, q: number, h: number, r: number): void {
    const bldIdx = Math.floor(this.rnd() * this.buildingMats.length);
    const qd = q * (0.7 + this.rnd() * 0.6);
    const H = h + 40;
    const f = Math.min(4, Math.round(H / 20));

    this.addBox(cx, by + H / 2, cz, q, H, qd, false, r, 'bld', bldIdx);
    this.addBox(cx, by + H * 0.35, cz, q * 1.25, H * 0.08, qd * 1.25, false, r, 'bld', bldIdx);
    for (let j = 1; j < f; j++) {
      this.addBox(cx, by + (j * H) / f, cz, q + 0.4, 2.4, qd + 0.4, false, r, 'bldTrim');
    }
    this.addBox(cx + q * 0.25, by + H + 3, cz, q * 0.42, 6, qd * 0.48, false, r + 0.25, 'bld', bldIdx);
  }

  private addTunnel(P: { x: number; y: number; z: number; D: number }, w: number): void {
    const rx = Math.cos(P.D);
    const rz = Math.sin(P.D);
    this.addBox(P.x, P.y + 6.3, P.z, w + 4, 10, 6, true, -P.D, 'rockRoof');

    let m = this.makeRock(5.5, 14, 0.5);
    m.rotation.y = this.rnd() * 6;
    m.position.set(P.x, P.y + 11.5, P.z);
    this.put(m);

    for (const k of [-1, 1]) {
      m = this.makeRock(4.5, 10, 0.5);
      m.rotation.y = this.rnd() * 6;
      m.position.set(P.x + rx * k * (w / 2 + 6), P.y + 2, P.z + rz * k * (w / 2 + 6));
      this.put(m);
    }
  }

  private addPlatform(
    w: number,
    d: number,
    turn: number,
    gap: number,
    dy: number,
    wl: boolean
  ): { x: number; y: number; z: number; D: number; r: number } {
    const st = this.genState;
    const px = st.x;
    const pz = st.z;
    const od = st.dir;
    st.dir = clamp(od + turn, -2.7, 2.7);
    const D = st.dir;
    const sx = px + Math.sin(od) * (st.pd / 2);
    const sz = pz - Math.cos(od) * (st.pd / 2);
    const e = gap + d / 2;
    st.x = sx + Math.sin(D) * e;
    st.z = sz - Math.cos(D) * e;
    st.y = clamp(st.y + dy - st.y * 0.03, -24, 28);
    const x = st.x;
    const y = st.y;
    const z = st.z;
    const r = -D;

    if (wl) {
      const mx = sx + (Math.sin(D) * gap) / 2;
      const mz = sz - (Math.cos(D) * gap) / 2;
      const sd = (st.i % 8 === 2 ? 1 : -1) * 4.5;
      this.addBox(mx + Math.cos(D) * sd, y + 3, mz + Math.sin(D) * sd, 1.2, 16, gap + 10, true, r, 'wall');
    }

    this.addBox(x, y - 1.5, z, w, 3, d, true, r, 'road');

    const nh = Math.ceil(d / 14);
    for (let j = 0; j < nh; j++) {
      const hh = 12 + this.rnd() * 10;
      const hr = this.makeRock(Math.max(w, 6) * 0.65, hh, 0.3);
      const t = ((j + 0.5) * d) / nh - d / 2;
      hr.rotation.x = Math.PI;
      hr.rotation.y = this.rnd() * 6;
      hr.position.set(x + Math.sin(D) * t, y - 3 - hh / 2 + 0.5, z - Math.cos(D) * t);
      this.put(hr);
    }

    for (const o of this.decorGroups) {
      if (!o.dead && o.top > y - 6 && Math.hypot(o.x - x, o.z - z) < o.r + Math.hypot(w, d) / 2 + 4) {
        o.dead = true;
        for (const it of o.items) {
          this.disposeItem(it);
        }
      }
    }

    st.pw = w;
    st.pd = d;
    return { x, y, z, D, r: Math.hypot(w, d) / 2 + 2 };
  }

  private generateChunk(): void {
    const st = this.genState;
    const i = ++st.i;
    this.curItems = [];
    let P: { x: number; y: number; z: number; D: number; r: number };

    if (st.left <= 0) {
      st.mode = st.mode === 'j' ? 'c' : 'j';
      st.left = st.mode === 'c' ? 2 + ((this.rnd() * 2) | 0) : 4 + ((this.rnd() * 3) | 0);
      st.k =
        (st.dir > 1.2 ? -1 : st.dir < -1.2 ? 1 : this.rnd() < 0.5 ? -1 : 1) *
        (0.45 + this.rnd() * 0.55);
    }
    st.left--;

    if (st.mode === 'c') {
      const w = 6.2 + this.rnd() * 1.4;
      const d = 18 + this.rnd() * 8;
      P = this.addPlatform(w, d, st.k * (0.55 + this.rnd() * 0.45), -1, (this.rnd() - 0.5) * 2.2, false);
      for (const s of [-1, 1]) {
        this.addBox(
          P.x + Math.cos(P.D) * s * (w / 2 - 0.4),
          P.y + 0.45,
          P.z + Math.sin(P.D) * s * (w / 2 - 0.4),
          0.8,
          0.9,
          d,
          true,
          -P.D,
          'road'
        );
      }
      if (i % 5 && this.rnd() < 0.5) this.addTunnel(P, w);
    } else {
      const wl = i % 4 === 2;
      const k = 1 - (Math.min(i, 70) / 70) * 0.3;
      const w = wl ? 4 : (4 + this.rnd() * 4) * k;
      const d = wl ? 5 : (4 + this.rnd() * 4) * k;
      P = this.addPlatform(
        w,
        d,
        st.k * (0.25 + this.rnd() * 0.3) + (this.rnd() - 0.5) * 0.2,
        2.5 + this.rnd() * 3 + Math.min(i * 0.06, 3) + (wl ? 5 : 0),
        wl ? 0 : (this.rnd() - 0.5) * 1.8,
        wl
      );
      if (i % 3 === 0 && !wl) {
        this.addBox(
          P.x + Math.cos(P.D) * (w / 2 - 0.8),
          P.y + 1.5,
          P.z + Math.sin(P.D) * (w / 2 - 0.8),
          1.6,
          3,
          1.6,
          true,
          -P.D,
          'road'
        );
      }
    }

    if (i % 5 === 0) this.addGate(P.x, P.y + 2.8, P.z, P.D, i);
    this.chunks.push({ i, x: P.x, z: P.z, r: P.r, items: this.curItems });

    for (let n = 0; n < 4; n++) {
      const s = n % 2 ? 1 : -1;
      const q = 8 + this.rnd() * 14;
      const h = 15 + this.rnd() * 115;
      const o = s * (q * 1.3 + 8 + this.rnd() * 28);
      const t = (this.rnd() - 0.5) * 16;
      const cx = P.x + Math.cos(P.D) * o + Math.sin(P.D) * t;
      const cz = P.z + Math.sin(P.D) * o - Math.cos(P.D) * t;
      const by = P.y - 40;
      const rr = q * 1.3;
      if (this.chunks.some((c) => c.i !== i && Math.hypot(c.x - cx, c.z - cz) < rr + c.r + 4)) {
        continue;
      }
      const n0 = this.curItems.length;
      if (this.rnd() < 0.6) {
        const m = this.makeRock(q, h + 40, 0.3 + this.rnd() * 0.35);
        m.rotation.y = this.rnd() * 6;
        m.position.set(cx, by + (h + 40) / 2, cz);
        this.put(m);
      } else {
        this.addBuilding(cx, by, cz, q, h, -P.D + (this.rnd() - 0.5) * 0.4);
      }
      this.decorGroups.push({
        x: cx,
        z: cz,
        r: rr,
        top: P.y + h,
        ch: i,
        items: this.curItems.slice(n0),
      });
    }

    {
      const q = 10 + this.rnd() * 10;
      const o = (this.rnd() - 0.5) * 46;
      const t = (this.rnd() - 0.5) * 16;
      const m = this.makeRock(q, 110, 0.4);
      const n0 = this.curItems.length;
      m.rotation.y = this.rnd() * 6;
      m.position.set(
        P.x + Math.cos(P.D) * o + Math.sin(P.D) * t,
        P.y - 70,
        P.z + Math.sin(P.D) * o - Math.cos(P.D) * t
      );
      this.put(m);
      this.decorGroups.push({
        x: m.position.x,
        z: m.position.z,
        r: q * 1.3,
        top: P.y - 12,
        ch: i,
        items: this.curItems.slice(n0),
      });
    }
  }

  private disposeItem(it: ChunkItem): void {
    this.scene.remove(it.m);
    if (it.m.geometry !== this.gateGeo) {
      it.m.geometry.dispose();
    }
    const mat = it.m.material;
    if (!Array.isArray(mat) && !this.sharedMats.includes(mat)) {
      mat.dispose();
    }
    if (it.b) {
      const idx = this.colliders.indexOf(it.b);
      if (idx !== -1) this.colliders.splice(idx, 1);
    }
  }

  private streamCourse(maxGenPerFrame = 1): void {
    let generated = 0;
    while (
      generated < maxGenPerFrame &&
      Math.hypot(this.pos.x - this.genState.x, this.pos.z - this.genState.z) < 190
    ) {
      this.generateChunk();
      generated++;
    }
    while (
      this.chunks.length > 5 &&
      this.chunks[0].i < this.cpi - 3 &&
      Math.hypot(this.pos.x - this.chunks[0].x, this.pos.z - this.chunks[0].z) > 175
    ) {
      const c = this.chunks.shift()!;
      this.decorGroups = this.decorGroups.filter((o) => o.ch > c.i);
      for (const o of c.items) {
        this.disposeItem(o);
      }
    }
  }

  private initCourse(): void {
    this.genState.mode = this.rnd() < 0.5 ? 'j' : 'c';
    this.curItems = [];
    this.addBox(0, -1.5, 0, 14, 3, 14, true, 0, 'road');
    this.chunks.push({ i: 0, x: 0, z: 0, r: 10, items: this.curItems });
    this.resetPlayer();
    this.streamCourse(32);
    this.updateGateVisuals();
  }

  private updateGateVisuals(): void {
    this.gates.forEach((g, idx) => {
      const mat = g.material as THREE.MeshLambertMaterial;
      if (idx < this.nextGate) {
        mat.color.setHex(0x47a882);
        mat.emissive.setHex(0x1f5c45);
        mat.emissiveIntensity = 0.4;
      } else if (idx === this.nextGate) {
        mat.color.setHex(0xe8541e);
        mat.emissive.setHex(0xe8541e);
        mat.emissiveIntensity = 0.65;
      } else {
        mat.color.setHex(0x627c7e);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    });
  }

  public resetPlayer(): void {
    this.pos.copy(_spawnVec);
    this.sp.copy(_spawnVec);
    this.lowestGroundedY = _spawnVec.y;
    this.vel.set(0, 0, 0);
    this.yaw = 0;
    this.pitch = 0;
    this.nextGate = 0;
    this.elapsed = 0;
    this.dist = 0;
    this.cpi = 0;
    this.crouch = false;
    this.sliding = false;
    this.boost = 0;
    this.exposurePulse = 0;
    this.gateFxActive = false;
    this.gateShockwave1.visible = false;
    this.gateShockwave2.visible = false;
    this.gateBurstPoints.visible = false;
    this.gateFlashLight.intensity = 0;
    this.renderer.toneMappingExposure = this.getBaseExposure();
    this.ht = 0.15;
    this.roll = 0;
    this.slideY = 0;
    this.camera.fov = 80;
    this.camera.updateProjectionMatrix();
    this.clearTouchInputs();
    this.updateGateVisuals();
    this.emitMetrics();
    this.emitActionState(true);
  }

  public fullReset(): void {
    for (const c of this.chunks) {
      for (const o of c.items) {
        this.disposeItem(o);
      }
    }
    this.chunks = [];
    this.decorGroups = [];
    this.colliders = [];
    this.gates = [];
    this.seed = this.createRandomSeed();
    this.genState = {
      x: 0,
      y: 0,
      z: 0,
      dir: 0,
      pw: 14,
      pd: 14,
      i: 0,
      mode: 'j',
      left: 0,
      k: 0,
    };
    this.initCourse();
  }

  public start(): void {
    this.clearTouchInputs();
    this.running = true;
    this.audio.start();
    if (!this.isTouch && this.renderer.domElement.requestPointerLock) {
      try {
        this.renderer.domElement.requestPointerLock();
      } catch {
        // Ignore pointer lock rejection
      }
    }
  }

  public pause(): void {
    this.running = false;
    this.clearTouchInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private clearTouchInputs(): void {
    this.joy.x = 0;
    this.joy.y = 0;
    this.slideBtn = false;
    this.jumpBtn = false;
    this.activeTouches = {};
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  private getBaseExposure(): number {
    return 1.05 * this.brightness;
  }

  public setBrightness(brightness: number): void {
    this.brightness = clamp(brightness, 0.5, 2.0);
    this.renderer.toneMappingExposure = this.getBaseExposure() + this.exposurePulse;
  }

  public triggerJump(): void {
    this.jb = 0.12;
    this.jumpBtn = true;
    this.emitActionState();
    window.setTimeout(() => {
      this.jumpBtn = false;
      this.emitActionState();
    }, 140);
  }

  public setSlidePressed(pressed: boolean): void {
    this.slideBtn = pressed;
    this.emitActionState();
  }

  private loc(b: BoxCollider, X: number, Z: number): [number, number] {
    const dx = X - b.x;
    const dz = Z - b.z;
    return [dx * b.c - dz * b.s, dx * b.s + dz * b.c];
  }

  private inBox(b: BoxCollider, X: number, Z: number, r = 0.35): boolean {
    const dx = X - b.x;
    const dz = Z - b.z;
    const lim = b.boundR + r;
    if (dx > lim || dx < -lim || dz > lim || dz < -lim) return false;
    const l = dx * b.c - dz * b.s;
    const m = dx * b.s + dz * b.c;
    return Math.abs(l) < b.hw + r && Math.abs(m) < b.hd + r;
  }

  private col(dx = 0, dz = 0, r = 0.35): BoxCollider | undefined {
    const X = this.pos.x + dx;
    const Z = this.pos.z + dz;
    const yTop = this.pos.y + this.ht;
    const yBot = this.pos.y - 1.7;
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (
        yTop > b.y0 &&
        yBot < b.y1 &&
        ((!dx && !dz) || b.y1 > this.pos.y + 0.5) &&
        this.inBox(b, X, Z, r)
      ) {
        return b;
      }
    }
    return undefined;
  }

  private pushOut(): void {
    for (let it = 0; it < 2; it++) {
      const yTop = this.pos.y + this.ht;
      const yBot = this.pos.y - 1.7;
      for (let i = 0; i < this.colliders.length; i++) {
        const b = this.colliders[i];
        if (!(yTop > b.y0 && yBot < b.y1)) continue;
        const dx = this.pos.x - b.x;
        const dz = this.pos.z - b.z;
        const lim = b.boundR + 0.35;
        if (dx > lim || dx < -lim || dz > lim || dz < -lim) continue;

        const l = dx * b.c - dz * b.s;
        const m = dx * b.s + dz * b.c;
        const px = b.hw + 0.35 - Math.abs(l);
        const pz = b.hd + 0.35 - Math.abs(m);
        if (px <= 0 || pz <= 0) continue;

        const up = b.y1 - yBot;
        if (up > 0 && up < 0.7 && this.vel.y <= 0.1) {
          this.pos.y = b.y1 + 1.701;
          continue;
        }
        const nx = px < pz ? Math.sign(l) || 1 : 0;
        const nz = px < pz ? 0 : Math.sign(m) || 1;
        const wx = nx * b.c + nz * b.s;
        const wz = -nx * b.s + nz * b.c;
        const d = Math.min(px, pz);
        this.pos.x += wx * d;
        this.pos.z += wz * d;
        const vn = this.vel.x * wx + this.vel.z * wz;
        if (vn < 0) {
          this.vel.x -= vn * wx;
          this.vel.z -= vn * wz;
        }
      }
    }
  }

  private step(dt: number): void {
    this.elapsed += dt;
    let f =
      (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0) -
      (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0) -
      this.joy.y;
    let s =
      (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) -
      (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0) +
      this.joy.x;
    const m = Math.hypot(f, s);
    if (m > 1) {
      f /= m;
      s /= m;
    }

    const hv = Math.hypot(this.vel.x, this.vel.z);
    const wc = !!(this.keys.KeyC || this.keys.ControlLeft || this.slideBtn);
    let cr = wc && (this.ground || this.crouch);
    if (!cr && this.crouch) {
      this.ht = 0.15;
      if (this.col(0, 0, 0.3)) cr = true;
    }
    this.crouch = cr;
    this.ht = this.crouch ? -0.65 : 0.15;
    this.sliding = this.ground && hv > 7 && this.crouch && wc;
    this.boost = this.sliding
      ? Math.min(9, this.boost + 14 * dt)
      : Math.max(0, this.boost - (this.ground ? 4 : 1.5) * dt);

    const spd =
      (this.keys.ShiftLeft || this.keys.ShiftRight ? 14 : 11) *
        (this.crouch && !this.sliding ? 0.5 : 1) +
      this.boost;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const a = Math.min(1, (this.sliding ? 1.5 : this.ground ? 14 : 4) * dt);
    let wx = (-sy * f + cy * s) * spd;
    let wz = (-cy * f - sy * s) * spd;
    if (this.sliding && m < 0.1 && hv > 0.001) {
      wx = (this.vel.x / hv) * spd;
      wz = (this.vel.z / hv) * spd;
    }
    this.vel.x += (wx - this.vel.x) * a;
    this.vel.z += (wz - this.vel.z) * a;

    this.vel.y -= 30 * dt;
    this.coy = this.ground ? 0.12 : this.coy - dt;
    this.jb -= dt;
    this.wcd -= dt;
    this.wn = null;

    if (this.ground) {
      this.wt = 0;
    } else if (this.wcd <= 0 && f > 0.3 && this.wt < 1.8 && Math.hypot(this.vel.x, this.vel.z) > 5) {
      const dirs: [number, number][] = [
        [0.55, 0],
        [-0.55, 0],
        [0, 0.55],
        [0, -0.55],
        [0.4, 0.4],
        [-0.4, 0.4],
        [0.4, -0.4],
        [-0.4, -0.4],
      ];
      for (const [ax, az] of dirs) {
        const b = this.col(ax, az);
        if (b) {
          const [l, mm] = this.loc(b, this.pos.x, this.pos.z);
          const ex = Math.abs(l) - b.hw;
          const ez = Math.abs(mm) - b.hd;
          const nx = ex > ez ? Math.sign(l) : 0;
          const nz = ex > ez ? 0 : Math.sign(mm);
          this.wn = { x: nx * b.c + nz * b.s, z: -nx * b.s + nz * b.c };
          break;
        }
      }
    }

    if (this.wn) {
      this.wt += dt;
      const fx = -sy;
      const fz = -cy;
      const dd = fx * this.wn.x + fz * this.wn.z;
      let tx = fx - dd * this.wn.x;
      let tz = fz - dd * this.wn.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const hs = Math.max(12, Math.hypot(this.vel.x, this.vel.z));
      const q = Math.min(1, 8 * dt);
      this.vel.x += (tx * hs - this.wn.x * 2 - this.vel.x) * q;
      this.vel.z += (tz * hs - this.wn.z * 2 - this.vel.z) * q;
      this.vel.y += 26 * dt;
      if (this.vel.y < -2) this.vel.y = -2;
      if (this.jb > 0) {
        this.vel.x = this.wn.x * 8.5 + tx * hs;
        this.vel.z = this.wn.z * 8.5 + tz * hs;
        this.vel.y = 10.5;
        this.jb = 0;
        this.wt = 0;
        this.wcd = 0.3;
        this.wn = null;
        this.audio.playJump(true);
      }
    } else if (this.jb > 0 && this.coy > 0) {
      this.vel.y = 11;
      this.coy = 0;
      this.jb = 0;
      this.audio.playJump(false);
    }

    this.wasGround = this.ground;
    this.ground = false;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pushOut();

    {
      const oy = this.pos.y;
      this.pos.y += this.vel.y * dt;
      const b = this.col(0, 0, 0.3);
      if (b) {
        if (this.vel.y < 0 && oy - 1.7 >= b.y1 - 0.35) {
          this.ground = true;
          this.pos.y = b.y1 + 1.701;
          this.lowestGroundedY = Math.min(this.lowestGroundedY, this.pos.y);
          if (!this.wasGround && this.vel.y < -6) {
            this.audio.playLand();
          }
          this.vel.y = 0;
        } else if (this.vel.y > 0 && oy + this.ht <= b.y0 + 0.35) {
          this.pos.y = b.y0 - this.ht - 0.001;
          this.vel.y = 0;
        } else {
          this.pos.y = oy;
        }
      }
    }

    if (this.pos.y < Math.min(this.sp.y, this.lowestGroundedY) - 28) {
      this.pos.copy(this.sp);
      this.lowestGroundedY = this.sp.y;
      this.vel.set(0, 0, 0);
      this.callbacks.onFallRespawn();
    }

    const g = this.gates[this.nextGate];
    if (g && this.pos.distanceTo(g.position) < 3.8) {
      this.sp.copy(g.userData.sp as THREE.Vector3);
      this.lowestGroundedY = this.sp.y;
      this.cpi = g.userData.i as number;
      this.nextGate++;
      this.updateGateVisuals();
      this.triggerGateEffect(g);
      this.audio.playCheckpoint(this.nextGate);
      this.callbacks.onGatePass(this.nextGate);
    }

    this.dist = Math.max(this.dist, Math.hypot(this.pos.x, this.pos.z));
    this.streamCourse(1);

    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    this.audio.updateWind(horizSpeed, true);

    const fov = 80 + Math.min(14, horizSpeed * 0.7);
    this.camera.fov += (fov - this.camera.fov) * 0.1;
    this.camera.updateProjectionMatrix();
  }

  private triggerGateEffect(gateMesh: THREE.Mesh): void {
    this.exposurePulse = 0.24;

    this.gateShockwave1.position.copy(gateMesh.position);
    this.gateShockwave1.rotation.copy(gateMesh.rotation);
    this.gateShockwave1.scale.setScalar(1);
    (this.gateShockwave1.material as THREE.MeshBasicMaterial).color.copy(_colAmber);
    (this.gateShockwave1.material as THREE.MeshBasicMaterial).opacity = 0.92;
    this.gateShockwave1.visible = true;

    this.gateShockwave2.position.copy(gateMesh.position);
    this.gateShockwave2.rotation.copy(gateMesh.rotation);
    this.gateShockwave2.scale.setScalar(0.92);
    (this.gateShockwave2.material as THREE.MeshBasicMaterial).opacity = 0.85;
    this.gateShockwave2.visible = true;

    this.gateFlashLight.position.copy(gateMesh.position);
    this.gateFlashLight.color.copy(_colLightAmber);
    this.gateFlashLight.intensity = 14;

    const cosY = Math.cos(gateMesh.rotation.y);
    const sinY = Math.sin(gateMesh.rotation.y);
    const burstCount = this.gateBurstPositions.length / 3;
    for (let i = 0; i < burstCount; i++) {
      const a = (i / burstCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const rad = 2.6 + Math.random() * 0.45;
      const lx = Math.cos(a) * rad;
      const ly = Math.sin(a) * rad;
      const wx = gateMesh.position.x + lx * cosY;
      const wy = gateMesh.position.y + ly;
      const wz = gateMesh.position.z - lx * sinY;

      this.gateBurstPositions[i * 3] = wx;
      this.gateBurstPositions[i * 3 + 1] = wy;
      this.gateBurstPositions[i * 3 + 2] = wz;

      const radialSpeed = 5.5 + Math.random() * 7.5;
      const rx = Math.cos(a) * cosY;
      const ry = Math.sin(a);
      const rz = -Math.cos(a) * sinY;
      this.gateBurstVel[i * 3] = rx * radialSpeed + this.vel.x * 0.42;
      this.gateBurstVel[i * 3 + 1] = ry * radialSpeed + 1.4;
      this.gateBurstVel[i * 3 + 2] = rz * radialSpeed + this.vel.z * 0.42;
    }
    this.gateBurstPoints.geometry.attributes.position.needsUpdate = true;
    (this.gateBurstPoints.material as THREE.PointsMaterial).opacity = 0.95;
    this.gateBurstPoints.visible = true;

    this.gateFxTime = 0;
    this.gateFxActive = true;
  }

  private updateGateEffect(dt: number, now: number): void {
    const nextG = this.gates[this.nextGate];
    if (nextG) {
      const mat = nextG.material as THREE.MeshLambertMaterial;
      mat.emissiveIntensity = 0.65 + Math.sin(now * 0.0045) * 0.22;
    }

    const baseExposure = this.getBaseExposure();
    if (this.exposurePulse > 0.001) {
      this.exposurePulse = Math.max(0, this.exposurePulse - 0.52 * dt);
      this.renderer.toneMappingExposure = baseExposure + this.exposurePulse;
    } else if (this.renderer.toneMappingExposure !== baseExposure) {
      this.renderer.toneMappingExposure = baseExposure;
    }

    if (!this.gateFxActive) return;

    this.gateFxTime += dt;
    const dur = 0.85;
    const p = Math.min(1, this.gateFxTime / dur);
    const easeOut = 1 - Math.pow(1 - p, 3);

    const m1 = this.gateShockwave1.material as THREE.MeshBasicMaterial;
    this.gateShockwave1.scale.setScalar(1 + easeOut * 2.8);
    m1.opacity = (1 - p) * 0.88;
    m1.color.copy(_colAmber).lerp(_colVerdigris, Math.min(1, p * 1.4));

    const p2 = Math.min(1, Math.max(0, (this.gateFxTime - 0.06) / (dur * 0.85)));
    const ease2 = 1 - Math.pow(1 - p2, 2.6);
    const m2 = this.gateShockwave2.material as THREE.MeshBasicMaterial;
    this.gateShockwave2.scale.setScalar(0.92 + ease2 * 3.5);
    m2.opacity = (1 - p2) * 0.72;

    this.gateFlashLight.intensity = 14 * Math.pow(1 - p, 2);
    this.gateFlashLight.color.copy(_colLightAmber).lerp(_colLightMint, Math.min(1, p * 1.5));

    const drag = Math.exp(-2.8 * dt);
    const burstCount = this.gateBurstPositions.length / 3;
    for (let i = 0; i < burstCount; i++) {
      this.gateBurstVel[i * 3] *= drag;
      this.gateBurstVel[i * 3 + 1] = this.gateBurstVel[i * 3 + 1] * drag - 3.2 * dt;
      this.gateBurstVel[i * 3 + 2] *= drag;
      this.gateBurstPositions[i * 3] += this.gateBurstVel[i * 3] * dt;
      this.gateBurstPositions[i * 3 + 1] += this.gateBurstVel[i * 3 + 1] * dt;
      this.gateBurstPositions[i * 3 + 2] += this.gateBurstVel[i * 3 + 2] * dt;
    }
    this.gateBurstPoints.geometry.attributes.position.needsUpdate = true;
    (this.gateBurstPoints.material as THREE.PointsMaterial).opacity = (1 - p) * 0.95;

    if (p >= 1) {
      this.gateFxActive = false;
      this.gateShockwave1.visible = false;
      this.gateShockwave2.visible = false;
      this.gateBurstPoints.visible = false;
      this.gateFlashLight.intensity = 0;
    }
  }

  private emitMetrics(): void {
    this.callbacks.onMetricsUpdate(this.elapsed, Math.floor(this.dist), this.nextGate);
  }

  private emitActionState(force = false): void {
    const jumpPressed = this.jumpBtn || !!this.keys.Space;
    const slidePressed = this.slideBtn || !!this.keys.KeyC || !!this.keys.ControlLeft;
    const wallRunning = !!this.wn;
    if (
      force ||
      this.lastActionState.crouching !== this.crouch ||
      this.lastActionState.sliding !== this.sliding ||
      this.lastActionState.wallRunning !== wallRunning ||
      this.lastActionState.jumpPressed !== jumpPressed ||
      this.lastActionState.slidePressed !== slidePressed
    ) {
      this.lastActionState = {
        crouching: this.crouch,
        sliding: this.sliding,
        wallRunning,
        jumpPressed,
        slidePressed,
      };
      this.callbacks.onActionStateChange(this.lastActionState);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.running) {
      this.step(dt);
      this.hudTimer += dt;
      if (this.hudTimer >= 0.05) {
        this.hudTimer = 0;
        this.emitMetrics();
      }
      this.emitActionState();
    } else {
      this.audio.updateWind(0, false);
    }

    const targetRoll = this.wn
      ? -0.14 * Math.sign(this.wn.x * Math.cos(this.yaw) - this.wn.z * Math.sin(this.yaw))
      : 0;
    this.roll += (targetRoll - this.roll) * 0.12;
    this.slideY += ((this.crouch ? -0.8 : 0) - this.slideY) * 0.2;

    this.camera.position.set(this.pos.x, this.pos.y + this.slideY, this.pos.z);
    this.camera.rotation.set(this.pitch, this.yaw, this.roll);

    this.skyDome.position.copy(this.camera.position);
    this.updateGateEffect(dt, now);

    this.dustPoints.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.dustPoints.rotation.y += dt * 0.025;

    this.renderer.render(this.scene, this.camera);
    this.scheduleTick();
  };

  private onResize = (): void => {
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  };

  private onBlur = (): void => {
    this.clearTouchInputs();
    this.keys = {};
    this.isMouseDragging = false;
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys[e.code] = true;
    if (e.code === 'Space') {
      this.jb = 0.12;
      e.preventDefault();
    }
    this.emitActionState();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
    this.emitActionState();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (this.running && !this.isTouch && e.button === 0) {
      this.isMouseDragging = true;
      if (
        document.pointerLockElement !== this.renderer.domElement &&
        this.renderer.domElement.requestPointerLock
      ) {
        try {
          this.renderer.domElement.requestPointerLock();
        } catch {
          // Fallback to drag look
        }
      }
    }
  };

  private onMouseUp = (): void => {
    this.isMouseDragging = false;
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (document.pointerLockElement === this.renderer.domElement) {
      this.yaw -= e.movementX * 0.0022;
      this.pitch = clamp(this.pitch - e.movementY * 0.0022, -1.5, 1.5);
    } else if (this.running && this.isMouseDragging) {
      this.yaw -= e.movementX * 0.003;
      this.pitch = clamp(this.pitch - e.movementY * 0.003, -1.5, 1.5);
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  private onContextRestored = (): void => {
    this.lastTime = performance.now();
    this.scheduleTick();
  };

  private onPointerLockChange = (): void => {
    if (!this.isTouch && document.pointerLockElement !== this.renderer.domElement && this.running) {
      this.isMouseDragging = false;
      this.running = false;
      this.callbacks.onPauseRequest();
    }
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (!this.running) return;

    let handled = false;
    for (const q of Array.from(e.changedTouches)) {
      const target = q.target as HTMLElement | null;
      if (target?.closest('[data-action="jump"]')) {
        handled = true;
        this.triggerJump();
        this.activeTouches[q.identifier] = { x: q.clientX, y: q.clientY, m: 'jb' };
        continue;
      }
      if (target?.closest('[data-action="slide"]')) {
        handled = true;
        this.slideBtn = true;
        this.activeTouches[q.identifier] = { x: q.clientX, y: q.clientY, m: 's' };
        this.emitActionState();
        continue;
      }
      if (target?.closest('button, a')) {
        continue;
      }
      handled = true;
      this.activeTouches[q.identifier] = {
        x: q.clientX,
        y: q.clientY,
        m: q.clientX < window.innerWidth * 0.45 ? 'j' : 'l',
      };
    }

    if (handled && e.cancelable) {
      e.preventDefault();
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (!this.running) return;
    let handled = false;
    for (const q of Array.from(e.changedTouches)) {
      const s = this.activeTouches[q.identifier];
      if (!s) continue;
      handled = true;
      if (s.m === 'j') {
        this.joy.x = clamp((q.clientX - s.x) / 50, -1, 1);
        this.joy.y = clamp((q.clientY - s.y) / 50, -1, 1);
      } else if (s.m === 'l') {
        this.yaw -= (q.clientX - s.x) * 0.005;
        this.pitch = clamp(this.pitch - (q.clientY - s.y) * 0.005, -1.5, 1.5);
        s.x = q.clientX;
        s.y = q.clientY;
      }
    }
    if (handled && e.cancelable) {
      e.preventDefault();
    }
  };

  private onTouchEnd = (e: TouchEvent): void => {
    let handled = false;
    for (const q of Array.from(e.changedTouches)) {
      const s = this.activeTouches[q.identifier];
      if (!s) continue;
      handled = true;
      if (s.m === 'j') {
        this.joy.x = 0;
        this.joy.y = 0;
      }
      if (s.m === 's') {
        this.slideBtn = false;
        this.emitActionState();
      }
      delete this.activeTouches[q.identifier];
    }
    if (handled && e.cancelable) {
      e.preventDefault();
    }
  };

  private preventBrowserZoom = (e: Event): void => {
    if (e.cancelable) {
      e.preventDefault();
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('touchstart', this.onTouchStart, { passive: false });
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('touchend', this.onTouchEnd, { passive: false });
    window.addEventListener('touchcancel', this.onTouchEnd, { passive: false });
    document.addEventListener('gesturestart', this.preventBrowserZoom, { passive: false });
    document.addEventListener('gesturechange', this.preventBrowserZoom, { passive: false });
    document.addEventListener('gestureend', this.preventBrowserZoom, { passive: false });
    document.addEventListener('dblclick', this.preventBrowserZoom, { passive: false });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore pointer lock exit errors
      }
    }

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
    window.removeEventListener('touchcancel', this.onTouchEnd);
    document.removeEventListener('gesturestart', this.preventBrowserZoom);
    document.removeEventListener('gesturechange', this.preventBrowserZoom);
    document.removeEventListener('gestureend', this.preventBrowserZoom);
    document.removeEventListener('dblclick', this.preventBrowserZoom);

    for (const c of this.chunks) {
      for (const o of c.items) {
        this.disposeItem(o);
      }
    }
    this.gateGeo.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    this.gateShockwave1.geometry.dispose();
    (this.gateShockwave1.material as THREE.Material).dispose();
    this.gateShockwave2.geometry.dispose();
    (this.gateShockwave2.material as THREE.Material).dispose();
    this.gateBurstPoints.geometry.dispose();
    (this.gateBurstPoints.material as THREE.Material).dispose();
    for (const m of this.sharedMats) {
      m.dispose();
    }
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
