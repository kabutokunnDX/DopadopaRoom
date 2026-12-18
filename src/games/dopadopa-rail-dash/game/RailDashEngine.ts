import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RailAudio } from './audio';
import {
  buildBarrierGroup,
  buildCrateGroup,
  buildFallbackTreeGroup,
  buildPlayerRig,
  buildTrainGroup,
  createMaterialPalette,
  makePart,
  MaterialPalette,
  PlayerRig,
} from './models';
import { createProceduralTextures, ProceduralTextures } from './textures';
import { loadTreeSmall02Template, LoadedTreeTemplate } from './treeAsset';
import {
  BannerEvent,
  GamePhase,
  HudSnapshot,
  LANE_WIDTH,
  SpeedMode,
  STORAGE_BEST_KEY,
} from './types';

type EntityType = 'train' | 'crate' | 'barrier' | 'coin';

interface WorldEntity {
  m: THREE.Object3D;
  t: EntityType;
  x: number;
  y: number;
  z: number;
  v: number;
  hp: number;
  fl: number;
  ch: number;
  tr: WorldEntity | null;
  dead: boolean;
}

interface Bullet {
  m: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  dead: boolean;
}

interface Particle {
  m: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  l: number;
}

interface ShockwaveFx {
  m: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  l: number;
  z: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBanner: (banner: BannerEvent) => void;
  onContextLost?: (lost: boolean) => void;
}

// Pre-allocated math helpers outside render loop (zero GC)
const _dummyMatrix = new THREE.Matrix4();
const _dummyPos = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function loadBestScore(): number {
  try {
    const raw = localStorage.getItem(STORAGE_BEST_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  try {
    localStorage.setItem(STORAGE_BEST_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export class RailDashEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private audio = new RailAudio();

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envTexture: THREE.Texture;
  private textures: ProceduralTextures;
  private palette: MaterialPalette;
  private player: PlayerRig;

  // Scrolling scenery
  private sleepersMesh: THREE.InstancedMesh;
  private sleeperBaseOffsets: number[] = [];
  private sleeperLaneX: number[] = [];
  private buildings: Array<{ m: THREE.Mesh; base: number; mat: THREE.MeshStandardMaterial; tex: THREE.Texture }> = [];
  private trees: Array<{ g: THREE.Group; base: number }> = [];
  private treeTemplate: LoadedTreeTemplate | null = null;
  private gantries: Array<{ g: THREE.Group; base: number }> = [];
  private clouds: THREE.Group[] = [];

  // Dynamic entities
  private objs: WorldEntity[] = [];
  private bullets: Bullet[] = [];
  private parts: Particle[] = [];
  private fx: ShockwaveFx[] = [];
  private bulletGeo: THREE.BoxGeometry;
  private bulletMat: THREE.MeshBasicMaterial;
  private coinMat: THREE.MeshStandardMaterial;

  // Game state
  private phase: GamePhase = 'ready';
  private dist = 0;
  private coins = 0;
  private bonus = 0;
  private boxes = 0;
  private kills = 0;
  private level = 1;
  private mul = 1;
  private tmul = 1;
  private speedMode: SpeedMode = 'normal';
  private phaseTimer = 8;
  private speed = 16;
  private lane = 0;
  private px = 0;
  private py = 0;
  private vy = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private scrollOffset = 0;
  private spawnTimer = 5;
  private fireCooldown = 0;
  private fireHeld = false;
  private elapsed = 0;
  private bestScore = loadBestScore();
  private shake = 0;
  private camRoll = 0;
  private combo = 0;
  private comboTimer = 0;
  private maxChain = 0;
  private bannerId = 0;

  // Loop & lifecycle
  private frameId = 0;
  private lastTime = 0;
  private hudSyncAcc = 0;
  private disposed = false;
  private contextLost = false;

  private onResizeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 420);

    // Studio environment reflections for metallic rails & train trims
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    this.scene.environment = this.envTexture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.palette = createMaterialPalette();

    this.bulletGeo = new THREE.BoxGeometry(0.15, 0.15, 0.68);
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe46b });
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xffcc22,
      roughness: 0.2,
      metalness: 0.85,
      emissive: 0xff9900,
      emissiveIntensity: 0.25,
    });

    this.scene.background = this.textures.sky;
    this.scene.fog = new THREE.Fog(0xf5c090, 48, 225);

    this.setupLighting();
    this.sleepersMesh = this.setupEnvironment();
    this.player = buildPlayerRig(this.palette, this.textures);
    this.scene.add(this.player.root);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    void this.loadExternalTreeModel(maxAniso);

    this.onResizeBound = () => this.handleResize();
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      if (this.phase === 'play') {
        this.pause();
      }
      this.callbacks.onContextLost?.(true);
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.callbacks.onContextLost?.(false);
    };

    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.emitHud();
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight(0xffe8d0, 0x4a4458, 1.05);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd8a8, 1.15);
    keyLight.position.set(8, 14, 9);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 65;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7c98e8, 0.45);
    rimLight.position.set(-6, 7, -14);
    this.scene.add(rimLight);
  }

  private setupEnvironment(): THREE.InstancedMesh {
    // Sun & atmospheric glow
    const sun = new THREE.Mesh(
      new THREE.CircleGeometry(22, 32),
      new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false }),
    );
    sun.position.set(-30, 12, -300);
    this.scene.add(sun);

    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(76, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffa860,
        transparent: true,
        opacity: 0.3,
        fog: false,
        depthWrite: false,
      }),
    );
    glow.position.set(-30, 12, -301);
    this.scene.add(glow);

    // Drifting clouds
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffd9cc,
      transparent: true,
      opacity: 0.75,
      fog: false,
    });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      for (let j = 0; j < 3; j++) {
        const m = new THREE.Mesh(this.palette.sphereGeo, cloudMat);
        m.scale.set(10 + Math.random() * 6, 3 + Math.random() * 2, 4);
        m.position.set(j * 9 - 9, Math.random() * 2, 0);
        g.add(m);
      }
      g.position.set(-200 + i * 50, 28 + Math.random() * 20, -250);
      this.scene.add(g);
      this.clouds.push(g);
    }

    // Ground & railway bed (offset on Y to prevent Z-fighting)
    const ground = makePart(this.palette, 180, 0.2, 280, 0x3f5c3b, 0, -0.18, -100, { roughness: 0.95, metalness: 0 });
    ground.receiveShadow = true;
    const roadbed = makePart(this.palette, 11.4, 0.16, 280, 0x4a4a52, 0, -0.09, -100, { roughness: 0.9, metalness: 0.05 });
    roadbed.receiveShadow = true;
    this.scene.add(ground, roadbed);

    // Distant mountain ridge
    for (let i = 0; i < 14; i++) {
      const h = 14 + Math.random() * 30;
      const m = new THREE.Mesh(this.palette.coneGeo, this.palette.getMat(0x5a5f96, { roughness: 0.92 }));
      m.scale.set(32 + Math.random() * 20, h, 32);
      m.position.set(-220 + i * 34, h / 2 - 0.1, -175);
      this.scene.add(m);
    }

    // 3 tracks: ballast beds, brushed steel rails, and instanced sleepers
    const ballastMat = new THREE.MeshStandardMaterial({
      map: this.textures.ballast,
      roughness: 0.92,
      metalness: 0.02,
    });
    const railMat = this.palette.getMat(0xbec6d0, { roughness: 0.22, metalness: 0.88 });
    const wireMat = this.palette.getMat(0x23262e, { roughness: 0.4, metalness: 0.7 });

    for (let l = -1; l <= 1; l++) {
      const x = l * LANE_WIDTH;
      const bed = new THREE.Mesh(this.palette.boxGeo, ballastMat);
      bed.scale.set(1.92, 0.05, 280);
      bed.position.set(x, 0.01, -100);
      bed.receiveShadow = true;

      const railL = new THREE.Mesh(this.palette.boxGeo, railMat);
      railL.scale.set(0.08, 0.12, 280);
      railL.position.set(x - 0.55, 0.09, -100);

      const railR = new THREE.Mesh(this.palette.boxGeo, railMat);
      railR.scale.set(0.08, 0.12, 280);
      railR.position.set(x + 0.55, 0.09, -100);

      const wire = new THREE.Mesh(this.palette.boxGeo, wireMat);
      wire.scale.set(0.04, 0.04, 280);
      wire.position.set(x, 5.6, -100);

      this.scene.add(bed, railL, railR, wire);
    }

    // 90 instanced sleepers (30 per lane)
    const sleeperGeo = new THREE.BoxGeometry(1.82, 0.08, 0.3);
    const sleeperMat = this.palette.getMat(0x5b4636, { roughness: 0.88, metalness: 0.04 });
    const sleepersMesh = new THREE.InstancedMesh(sleeperGeo, sleeperMat, 90);
    sleepersMesh.frustumCulled = false;
    sleepersMesh.receiveShadow = true;

    let idx = 0;
    for (let l = -1; l <= 1; l++) {
      const x = l * LANE_WIDTH;
      for (let k = 0; k < 30; k++) {
        const base = k * 4;
        this.sleeperLaneX.push(x);
        this.sleeperBaseOffsets.push(base);
        _dummyPos.set(x, 0.05, -110 + base);
        _dummyMatrix.makeTranslation(_dummyPos.x, _dummyPos.y, _dummyPos.z);
        sleepersMesh.setMatrixAt(idx++, _dummyMatrix);
      }
    }
    sleepersMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(sleepersMesh);

    // City apartment buildings flanking the rail corridor
    const bColors = [0xbfc6d8, 0xd8bfbf, 0xbfd8cc, 0xd0d0e0];
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 12; k++) {
        const h = 8 + Math.random() * 20;
        const tex = this.textures.windowFacade.clone();
        tex.needsUpdate = true;
        tex.repeat.set(2, h / 4);
        const mat = new THREE.MeshStandardMaterial({
          map: tex,
          color: bColors[k % 4],
          roughness: 0.72,
          metalness: 0.1,
        });
        const m = new THREE.Mesh(this.palette.boxGeo, mat);
        m.scale.set(6, h, 7);
        m.position.set(s * (13.2 + Math.random() * 3.8), h / 2 - 0.08, 0);
        this.scene.add(m);
        this.buildings.push({ m, base: k * 10 + (s > 0 ? 5 : 0), mat, tex });
      }
    }

    // Roadside trees (composite fallback immediately; hot-swapped if FBX model is populated)
    for (let s = -1; s <= 1; s += 2) {
      for (let k = 0; k < 14; k++) {
        const g = buildFallbackTreeGroup(this.palette);
        g.position.x = s * (7.6 + Math.random() * 2.2);
        g.rotation.y = Math.random() * Math.PI * 2;
        this.scene.add(g);
        this.trees.push({ g, base: k * 8.57 + (s > 0 ? 4 : 0) });
      }
    }

    // Overhead catenary gantries
    for (let k = 0; k < 7; k++) {
      const g = new THREE.Group();
      const steelOpt = { roughness: 0.35, metalness: 0.72 };
      g.add(
        makePart(this.palette, 0.25, 7, 0.25, 0x4b5160, -5.6, 3.5, 0, steelOpt),
        makePart(this.palette, 0.25, 7, 0.25, 0x4b5160, 5.6, 3.5, 0, steelOpt),
        makePart(this.palette, 11.4, 0.22, 0.22, 0x4b5160, 0, 6.6, 0, steelOpt),
        makePart(this.palette, 0.16, 0.45, 0.16, 0x8b93a3, -LANE_WIDTH, 5.9, 0, steelOpt),
        makePart(this.palette, 0.16, 0.45, 0.16, 0x8b93a3, 0, 5.9, 0, steelOpt),
        makePart(this.palette, 0.16, 0.45, 0.16, 0x8b93a3, LANE_WIDTH, 5.9, 0, steelOpt),
      );
      this.scene.add(g);
      this.gantries.push({ g, base: k * 18 });
    }

    return sleepersMesh;
  }

  public start(): void {
    this.audio.unlock();
    this.clearDynamicEntities();
    this.shake = 0;
    this.dist = 0;
    this.coins = 0;
    this.bonus = 0;
    this.boxes = 0;
    this.kills = 0;
    this.level = 1;
    this.mul = 1;
    this.tmul = 1;
    this.speedMode = 'normal';
    this.phaseTimer = 8;
    this.lane = 0;
    this.px = 0;
    this.py = 0;
    this.vy = 0;
    this.grounded = true;
    this.coyoteTimer = 0;
    this.spawnTimer = 5;
    this.speed = 16;
    this.fireCooldown = 0;
    this.fireHeld = false;
    this.combo = 0;
    this.comboTimer = 0;
    this.maxChain = 0;
    this.camRoll = 0;
    this.phase = 'play';
    this.emitHud();
  }

  public pause(): void {
    if (this.phase === 'play') {
      this.phase = 'paused';
      this.fireHeld = false;
      this.emitHud();
    }
  }

  public resume(): void {
    if (this.phase === 'paused' && !this.contextLost) {
      this.phase = 'play';
      this.lastTime = performance.now();
      this.emitHud();
    }
  }

  public togglePause(): void {
    if (this.phase === 'play') this.pause();
    else if (this.phase === 'paused') this.resume();
  }

  public toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public moveLane(dir: -1 | 1): void {
    if (this.phase !== 'play') return;
    const next = Math.max(-1, Math.min(1, this.lane + dir));
    if (next !== this.lane) {
      this.lane = next;
      this.camRoll = -dir * 0.045;
    }
  }

  public jump(): void {
    if (this.phase !== 'play') return;
    if (this.grounded || this.coyoteTimer > 0) {
      this.vy = 13.5;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.audio.play('jump');
    }
  }

  public setFireHeld(held: boolean): void {
    this.fireHeld = held;
    if (held) {
      this.audio.unlock();
    }
  }

  public getScore(): number {
    return Math.floor(this.dist / 2) + this.coins * 10 + this.bonus;
  }

  private emitBanner(text: string, color: string): void {
    this.bannerId += 1;
    this.callbacks.onBanner({ id: this.bannerId, text, color });
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate({
      phase: this.phase,
      score: this.getScore(),
      bestScore: this.bestScore,
      coins: this.coins,
      boxes: this.boxes,
      kills: this.kills,
      dist: Math.floor(this.dist),
      level: this.level,
      maxChain: this.maxChain,
      speedMode: this.speedMode,
      speedKmh: Math.round(this.speed * 3.6),
      muted: this.audio.isMuted(),
    });
  }

  private removeEntity(o: WorldEntity): void {
    if (o.dead) return;
    o.dead = true;
    this.scene.remove(o.m);
    const customMats = o.m.userData?.customMaterials as THREE.Material[] | undefined;
    if (customMats) {
      customMats.forEach((m) => m.dispose());
    }
  }

  private removeBullet(b: Bullet): void {
    if (b.dead) return;
    b.dead = true;
    this.scene.remove(b.m);
  }

  private clearDynamicEntities(): void {
    for (const o of this.objs) {
      this.scene.remove(o.m);
      const customMats = o.m.userData?.customMaterials as THREE.Material[] | undefined;
      customMats?.forEach((m) => m.dispose());
    }
    for (const b of this.bullets) this.scene.remove(b.m);
    for (const p of this.parts) this.scene.remove(p.m);
    for (const f of this.fx) {
      this.scene.remove(f.m);
      f.mat.dispose();
    }
    this.objs = [];
    this.bullets = [];
    this.parts = [];
    this.fx = [];
  }

  private spawnCoin(x: number, y: number, z: number, v: number, tr: WorldEntity | null = null): void {
    const m = new THREE.Mesh(this.palette.coinGeo, this.coinMat);
    m.position.set(x, y, z);
    this.scene.add(m);
    this.objs.push({ m, t: 'coin', x, y, z, v, hp: 1, fl: 0, ch: 0, tr, dead: false });
  }

  private spawnTrain(laneIdx: number, v: number): void {
    const g = buildTrainGroup(this.palette, this.textures);
    const x = laneIdx * LANE_WIDTH;
    const z = -100;
    g.position.set(x, 0, z);
    this.scene.add(g);

    const trainEntity: WorldEntity = {
      m: g,
      t: 'train',
      x,
      y: 0,
      z,
      v,
      hp: 3,
      fl: 0,
      ch: 0,
      tr: null,
      dead: false,
    };
    this.objs.push(trainEntity);

    if (Math.random() < 0.8) {
      for (let i = -3; i <= 3; i++) {
        this.spawnCoin(x, 2.3, z + i * 1.3, v, trainEntity);
      }
    }
  }

  private spawnCrate(laneIdx: number): void {
    const g = buildCrateGroup(this.palette, this.textures);
    const x = laneIdx * LANE_WIDTH;
    g.position.set(x, 0, -100);
    this.scene.add(g);
    this.objs.push({
      m: g,
      t: 'crate',
      x,
      y: 0,
      z: -100,
      v: 0,
      hp: 1,
      fl: 0,
      ch: 0,
      tr: null,
      dead: false,
    });
  }

  private spawnBarrier(laneIdx: number): void {
    const g = buildBarrierGroup(this.palette, this.textures);
    const x = laneIdx * LANE_WIDTH;
    g.position.set(x, 0, -100);
    this.scene.add(g);
    this.objs.push({
      m: g,
      t: 'barrier',
      x,
      y: 0,
      z: -100,
      v: 0,
      hp: 1,
      fl: 0,
      ch: 0,
      tr: null,
      dead: false,
    });
  }

  private spawnRow(): void {
    const L = [-1, 0, 1].sort(() => Math.random() - 0.5);
    const r = Math.random();
    const two = Math.random() < 0.5;

    if (r < 0.4) {
      this.spawnTrain(L[0], 9);
      if (two) {
        if (Math.random() < 0.5) this.spawnTrain(L[1], 10);
        else this.spawnCrate(L[1]);
      }
    } else if (r < 0.55) {
      this.spawnCrate(L[0]);
      if (two) this.spawnCrate(L[1]);
      if (Math.random() < 0.12) this.spawnCrate(L[2]);
    } else if (r < 0.62) {
      this.spawnBarrier(L[0]);
      if (two) this.spawnBarrier(L[1]);
    } else if (r < 0.7) {
      for (let i = 0; i < 8; i++) {
        this.spawnCoin(L[0] * LANE_WIDTH, 0.9, -100 - i * 2, 0);
      }
    } else if (r < 0.9) {
      this.spawnTrain(L[0], 9);
      this.spawnTrain(L[1], 12);
    } else {
      this.spawnTrain(-1, 9);
      this.spawnTrain(0, 9);
      this.spawnTrain(1, 9);
    }
  }

  private burst(x: number, y: number, z: number, color: number, count = 10, scale = 1): void {
    const mat = this.palette.getMat(color, { roughness: 0.45 });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.palette.boxGeo, mat);
      const s = 0.18 * scale;
      m.scale.set(s, s, s);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.parts.push({
        m,
        vx: (Math.random() - 0.5) * 6 * scale,
        vy: Math.random() * 5 * scale,
        vz: (Math.random() - 0.5) * 6 * scale,
        l: 0.6 + scale * 0.2,
      });
    }
  }

  private boom(x: number, z: number): void {
    this.audio.play('boom');
    this.burst(x, 1.2, z, 0xff8a1f, 24, 2.2);
    this.burst(x, 1.5, z, 0xffd23f, 18, 1.8);
    this.burst(x, 1.0, z, 0x444444, 14, 2.5);

    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb040,
      transparent: true,
      opacity: 0.95,
    });
    const m = new THREE.Mesh(this.palette.sphereGeo, mat);
    m.position.set(x, 1.4, z);
    this.scene.add(m);
    this.fx.push({ m, mat, l: 0.55, z });
    this.shake = 0.7;
  }

  private killTrain(o: WorldEntity): void {
    if (o.dead) return;
    this.removeEntity(o);

    if (this.comboTimer > 0) this.combo += 1;
    else this.combo = 1;
    this.comboTimer = 1.2;
    this.maxChain = Math.max(this.maxChain, this.combo);
    this.bonus += 300 * this.combo;
    this.kills += 1;

    if (this.combo > 1) {
      this.emitBanner(`CHAIN x${this.combo}!`, '#ff9f1c');
    }

    this.boom(o.x, o.z + 4);

    for (const c of this.objs) {
      if (c.tr === o) {
        c.tr = null;
        c.y = 0.9;
        c.v = 0;
        c.m.position.y = 0.9;
      } else if (
        c.t === 'train' &&
        !c.dead &&
        c.ch <= 0 &&
        Math.hypot(c.x - o.x, Math.max(0, Math.abs(c.z - o.z) - 10)) < 7
      ) {
        c.ch = 0.22;
      }
    }
  }

  private triggerCrash(): void {
    this.phase = 'over';
    this.fireHeld = false;
    this.audio.play('crash');
    this.burst(this.px, 1.0, 0, 0xe8453c, 22, 1.3);
    this.shake = 0.55;
    const sc = this.getScore();
    if (sc > this.bestScore) {
      this.bestScore = sc;
      saveBestScore(sc);
    }
    this.emitHud();
  }

  private stepGameplay(dt: number): void {
    const newLevel = 1 + Math.floor(this.getScore() / 500);
    if (newLevel > this.level) {
      this.level = newLevel;
      this.audio.play('level');
      this.emitBanner(`LEVEL ${this.level}!`, '#ffe066');
    }

    this.comboTimer -= dt;
    this.phaseTimer -= dt;
    if (this.phaseTimer <= 0) {
      const r = Math.random();
      if (this.tmul !== 1) {
        this.tmul = 1;
        this.speedMode = 'normal';
        this.phaseTimer = 7 + Math.random() * 6;
      } else if (r < 0.5) {
        this.tmul = 1.4;
        this.speedMode = 'dash';
        this.phaseTimer = 4 + Math.random() * 2;
        this.emitBanner('DASH!!', '#ff7a59');
      } else if (r < 0.75) {
        this.tmul = 0.7;
        this.speedMode = 'slow';
        this.phaseTimer = 3 + Math.random() * 1.5;
        this.emitBanner('SLOW', '#8fd3ff');
      } else {
        this.phaseTimer = 5 + Math.random() * 4;
      }
    }

    this.mul = THREE.MathUtils.damp(this.mul, this.tmul, 2.2, dt);
    this.speed = Math.min(54, (14 + Math.min(this.level, 14) * 2.2) * this.mul);
    this.dist += this.speed * dt;
    this.scrollOffset += this.speed * dt;
    this.px = THREE.MathUtils.damp(this.px, this.lane * LANE_WIDTH, 14, dt);

    this.spawnTimer -= this.speed * dt;
    if (this.spawnTimer <= 0) {
      this.spawnRow();
      this.spawnTimer = this.speed * Math.max(0.55, 1.05 - this.level * 0.04) * (1 + Math.random() * 0.4);
    }

    for (const o of this.objs) {
      o.z += (this.speed + o.v) * dt;
      o.m.position.z = o.z;
      if (o.t === 'coin') {
        o.m.rotation.y += dt * 5;
      }
      if (o.fl > 0) {
        o.fl -= dt;
        if (o.fl <= 0) o.m.scale.set(1, 1, 1);
      }
      if (o.ch > 0) {
        o.ch -= dt;
        if (o.ch <= 0) this.killTrain(o);
      }
    }

    let supportY = 0;
    for (const o of this.objs) {
      if (o.dead) continue;
      const dx = Math.abs(o.x - this.px);
      const az = Math.abs(o.z);

      if (o.t === 'train') {
        if (dx < 1.2 && az < 5.4) {
          if (this.py >= 1.1) {
            supportY = 1.55;
          } else {
            this.triggerCrash();
            return;
          }
        }
      } else if (o.t === 'crate') {
        if (dx < 1.0 && az < 0.9 && this.py < 1.35) {
          this.triggerCrash();
          return;
        }
      } else if (o.t === 'barrier') {
        if (dx < 1.0 && az < 0.6 && this.py < 0.7) {
          this.triggerCrash();
          return;
        }
      } else if (dx < 0.95 && az < 0.95 && Math.abs(o.y - (this.py + 0.9)) < 1.15) {
        this.removeEntity(o);
        this.coins += 1;
        this.audio.play('coin');
        this.burst(o.x, o.y, o.z, 0xffd23f, 5, 0.55);
      }
    }

    this.vy -= 32 * dt;
    this.py += this.vy * dt;
    if (this.py <= supportY && this.vy <= 0) {
      this.py = supportY;
      this.vy = 0;
      this.grounded = true;
      this.coyoteTimer = 0.09;
    } else {
      this.grounded = false;
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Firing & bullets
    this.fireCooldown -= dt;
    if (this.fireHeld && this.fireCooldown <= 0) {
      this.fireCooldown = 0.22;
      this.audio.play('shot');
      const m = new THREE.Mesh(this.bulletGeo, this.bulletMat);
      m.position.set(this.px + 0.35, this.py + 1.1, -0.8);
      this.scene.add(m);
      this.bullets.push({ m, x: this.px + 0.35, y: this.py + 1.1, z: -0.8, dead: false });
    }
    this.player.muzzleFlash.visible = this.fireCooldown > 0.15;

    for (const b of this.bullets) {
      b.z -= 72 * dt;
      b.m.position.z = b.z;
      for (const o of this.objs) {
        if (o.dead || b.dead) continue;
        const dx = Math.abs(o.x - b.x);
        if (o.t === 'crate' && dx < 0.88 && Math.abs(b.z - o.z) < 1.6) {
          this.removeEntity(o);
          this.removeBullet(b);
          this.bonus += 50;
          this.boxes += 1;
          this.audio.play('hit');
          this.burst(o.x, 0.7, o.z, 0xa8753d, 10, 1.0);
        } else if (o.t === 'train' && dx < 1.05 && b.y < 1.65 && b.z < o.z + 5 && b.z > o.z - 5) {
          this.removeBullet(b);
          this.burst(b.x, b.y, b.z, 0xffe066, 5, 0.85);
          this.audio.play('hit');
          o.fl = 0.08;
          o.m.scale.set(1.04, 1.04, 1);
          o.hp -= 1;
          if (o.hp <= 0) {
            this.killTrain(o);
          }
        } else if (o.t === 'barrier' && dx < 1.0 && b.y < 1.3 && Math.abs(b.z - o.z) < 1.0) {
          this.removeBullet(b);
          this.removeEntity(o);
          this.bonus += 20;
          this.audio.play('hit');
          this.burst(o.x, 0.5, o.z, 0xffc400, 8, 0.9);
        }
      }
      if (b.z < -120) this.removeBullet(b);
    }

    this.objs = this.objs.filter((o) => {
      if (!o.dead && o.z > 20) this.removeEntity(o);
      return !o.dead;
    });
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  private updateVisuals(dt: number): void {
    const activeSpeed = this.phase === 'play' ? this.speed : this.phase === 'ready' ? 6 : 0;

    if (this.phase === 'ready') {
      this.scrollOffset += 6 * dt;
    }

    if (this.phase !== 'paused') {
      for (const p of this.parts) {
        p.l -= dt;
        p.m.position.x += p.vx * dt;
        p.m.position.y += p.vy * dt;
        p.m.position.z += (p.vz + activeSpeed) * dt;
        p.vy -= 14 * dt;
        if (p.l <= 0) this.scene.remove(p.m);
      }
      this.parts = this.parts.filter((p) => p.l > 0);

      for (const f of this.fx) {
        f.l -= dt;
        const k = 1 - f.l / 0.55;
        f.m.scale.setScalar(1 + k * 6);
        f.mat.opacity = Math.max(0, 0.95 * (1 - k));
        f.z += activeSpeed * dt;
        f.m.position.z = f.z;
        if (f.l <= 0) {
          this.scene.remove(f.m);
          f.mat.dispose();
        }
      }
      this.fx = this.fx.filter((f) => f.l > 0);
      this.shake = Math.max(0, this.shake - dt * 1.5);
    }

    // Update instanced sleepers
    for (let i = 0; i < 90; i++) {
      const z = -110 + ((this.sleeperBaseOffsets[i] + this.scrollOffset) % 120);
      _dummyPos.set(this.sleeperLaneX[i], 0.05, z);
      _dummyMatrix.makeTranslation(_dummyPos.x, _dummyPos.y, _dummyPos.z);
      this.sleepersMesh.setMatrixAt(i, _dummyMatrix);
    }
    this.sleepersMesh.instanceMatrix.needsUpdate = true;

    for (const b of this.buildings) {
      b.m.position.z = -110 + ((b.base + this.scrollOffset) % 126);
    }
    for (const tr of this.trees) {
      tr.g.position.z = -110 + ((tr.base + this.scrollOffset) % 120);
    }
    for (const gn of this.gantries) {
      gn.g.position.z = -110 + ((gn.base + this.scrollOffset) % 126);
    }
    for (const cl of this.clouds) {
      cl.position.x += dt * 1.5;
      if (cl.position.x > 230) cl.position.x = -230;
    }

    // Player kinematics
    const isPlaying = this.phase === 'play';
    const runSwing = isPlaying && this.grounded ? Math.sin(this.elapsed * 16) : 0;
    const isAir = isPlaying && !this.grounded;
    this.player.legL.rotation.x = isAir ? 0.7 : runSwing * 0.9;
    this.player.legR.rotation.x = isAir ? -0.5 : -runSwing * 0.9;
    this.player.armL.rotation.x = isAir ? -2.4 : -runSwing * 0.8;
    this.player.armR.rotation.x = 1.45 - (this.fireCooldown > 0.14 ? 0.22 : 0);
    this.player.root.position.set(this.px, this.py, 0);
    this.player.root.visible = this.phase !== 'over';

    // Camera choreography: smooth FOV widening + lane roll damping + head bob + shake
    const targetFov = 65 + (isPlaying ? Math.min(14, Math.max(0, this.speed - 16) * 0.55) : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }

    this.camRoll = THREE.MathUtils.damp(this.camRoll, 0, 8, dt);
    const bob = isPlaying && this.grounded ? Math.sin(this.elapsed * 14) * 0.04 : 0;
    const jx = (Math.random() - 0.5) * this.shake;
    const jy = (Math.random() - 0.5) * this.shake;

    this.camera.position.set(
      this.px * 0.6 + jx,
      4.3 + Math.max(0, this.py - 1) * 0.5 + bob + jy,
      7.5,
    );
    _lookTarget.set(this.px * 0.35, 1.4, -12);
    this.camera.lookAt(_lookTarget);
    this.camera.rotation.z += this.camRoll;
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.contextLost) {
      if (this.phase !== 'paused') {
        this.elapsed += dt;
      }
      if (this.phase === 'play') {
        this.stepGameplay(dt);
        this.hudSyncAcc += dt;
        if (this.hudSyncAcc >= 0.06) {
          this.hudSyncAcc = 0;
          this.emitHud();
        }
      }
      this.updateVisuals(dt);
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.clearDynamicEntities();
    this.buildings.forEach((b) => {
      b.mat.dispose();
      b.tex.dispose();
    });
    this.sleepersMesh.geometry.dispose();
    this.bulletGeo.dispose();
    this.bulletMat.dispose();
    this.coinMat.dispose();
    this.envTexture.dispose();
    this.treeTemplate?.dispose();
    this.textures.dispose();
    this.palette.dispose();
    this.audio.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private async loadExternalTreeModel(maxAniso: number): Promise<void> {
    const loaded = await loadTreeSmall02Template(maxAniso);
    if (!loaded || this.disposed) {
      loaded?.dispose();
      return;
    }
    this.treeTemplate = loaded;
    for (const entry of this.trees) {
      const oldGroup = entry.g;
      const clone = loaded.template.clone();
      clone.position.copy(oldGroup.position);
      clone.rotation.y = oldGroup.rotation.y;
      const s = 0.88 + Math.random() * 0.28;
      clone.scale.setScalar(s);
      this.scene.remove(oldGroup);
      this.scene.add(clone);
      entry.g = clone;
    }
  }
}
