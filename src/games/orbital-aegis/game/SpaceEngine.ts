import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SpaceAudio } from './audio';
import {
  buildBossAssaultCarrier,
  buildBossBattleSphere,
  buildBossPrismCore,
  buildBossPyramidObelisk,
  buildBossRingCitadel,
  buildBossTurret,
  buildCapitalShip,
  buildEnemyCorvette,
  buildEnemyDrone,
  buildEnemyFrigate,
  buildEnemyInterceptor,
  buildOrbitalPlanet,
  buildOrbitalStation,
  buildPlayerFighter,
  buildRailgunBeam,
  createSharedShipMaterials,
  orientBeamBetween,
  type SharedShipMaterials,
} from './models';
import {
  applyDamageToPlayer,
  applyKillScore,
  ARCHETYPE_BASE_HP,
  BASE_MAX_HULL,
  BASE_MAX_SHIELD,
  BEST_SCORE_KEY,
  BOSS_VARIANTS,
  CAMPAIGN_WAVES,
  clampDt,
  clampInsideArena,
  computeAutoTrackScore,
  computeBodyState,
  computeIterativeLeadPoint,
  computeOffscreenIndicatorAngle,
  computeRadarRelative,
  decayComboTimer,
  DEFAULT_SETTINGS,
  getPlayerShipSpec,
  getWaveConfig,
  isProjectedInFront,
  pickEnemyArchetype,
  pushoutFromLocalBox,
  sanitizeSettings,
  segmentHitsLocalBox,
  segmentHitsSphere,
  segmentSphereDistanceSq,
  SETTINGS_KEY,
  stepPlayerShieldRegen,
  wrapAngleDelta,
  type PlayerVitalState,
} from './rules';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  AllyMarker,
  BossVariant,
  CapitalMarker,
  EnemyArchetype,
  GameMode,
  GameSettings,
  HudSnapshot,
  LeadIndicator,
  LocalBoxBounds,
  PlayerShipId,
  PlayerShipSpec,
  RadarBlip,
  RunSummary,
  TargetBracket,
} from './types';

// Reusable scratch math objects (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _localP0 = new THREE.Vector3();
const _localP1 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _invQuat = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const ARENA_CENTER = { x: 0, y: 12, z: -180 };
const ARENA_RADIUS = 800;

interface CapitalCollider {
  group: THREE.Group;
  boxes: LocalBoxBounds[];
  isFriendly: boolean;
  isBoss: boolean;
}

interface EnemyEntity {
  id: number;
  archetype: EnemyArchetype;
  mesh: THREE.Group;
  chargeGlow?: THREE.Sprite;
  coreMat?: THREE.MeshBasicMaterial;
  turretFlare?: THREE.Sprite;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  maxHp: number;
  radius: number;
  age: number;
  phase: number;
  orbitSign: number;
  fireCooldown: number;
  telegraphTimer: number;
  hitFlash: number;
  dyingTimer: number; // > 0 means KO tumble/dissolve
  isBossPart: boolean;
  turretOnSpinPart?: boolean;
  localOffset?: THREE.Vector3;
}

interface ProjectileEntity {
  active: boolean;
  isPlayer: boolean;
  isAlly: boolean;
  isMissile: boolean;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  life: number;
  radius: number;
  targetId: number;
}

interface AllyFighterEntity {
  id: number;
  callsign: string;
  mesh: THREE.Group;
  flames: THREE.Mesh[];
  flares: THREE.Sprite[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  targetId: number;
  fireCooldown: number;
  formationOffset: THREE.Vector3;
  phase: number;
  orbitSign: number;
}

interface ParticleItem {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  grow: number;
  color: THREE.Color;
  sprite: THREE.Sprite;
}

interface AmbientFighter {
  group: THREE.Group;
  phase: number;
  speed: number;
  radiusX: number;
  radiusY: number;
  radiusZ: number;
  center: THREE.Vector3;
}

interface AmbientBeam {
  group: THREE.Group;
  start: THREE.Vector3;
  end: THREE.Vector3;
  timer: number;
  duration: number;
  interval: number;
  cooldown: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunEnd: (mode: 'victory' | 'gameover', summary: RunSummary) => void;
  onContextLost?: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SpaceEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private mats: SharedShipMaterials;
  private audio = new SpaceAudio();

  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;
  private hudEmitAccum = 0;
  private worldTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;

  // Game state
  private mode: GameMode = 'title';
  private endless = false;
  private score = 0;
  private bestScore = 0;
  private combo = 0;
  private comboTimer = 0;
  private wave = 1;
  private kills = 0;
  private waveKills = 0;
  private waveTarget = 8;
  private waveBanner = '';
  private waveBannerTimer = 0;
  private elapsedTime = 0;
  private spawnTimer = 0;
  private nextEntityId = 1;
  private autoFire = true;
  private autoTrack = true;
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private isTouchDevice = false;

  // Player 3D free-flight & selectable ship variant state
  private currentShipId: PlayerShipId = 'aegis';
  private currentShipSpec: PlayerShipSpec = getPlayerShipSpec('aegis');
  private playerGroup: THREE.Group;
  private playerFlames: THREE.Mesh[] = [];
  private playerFlares: THREE.Sprite[] = [];
  private playerPos = new THREE.Vector3(0, -1, 0);
  private playerVel = new THREE.Vector3(0, 0, -34);
  private playerYaw = 0;
  private playerPitch = 0;
  private playerRoll = 0;
  private playerYawRate = 0;
  private playerPitchRate = 0;
  private playerSpeed = 34;
  private launchCutsceneTimer = 0;
  private readonly launchCutsceneDuration = 2.65;
  private launchOrigin = new THREE.Vector3();
  private launchDir = new THREE.Vector3(0, 0, -1);
  private launchYaw = 0;
  private launchPitch = 0;
  private hullCollisionCooldown = 0;
  private trackedTargetId = -1;
  private trackedLeadWorld = new THREE.Vector3();
  private trackedLeadDist = 0;
  private trackedHasLead = false;
  private assistBlend = 0;
  private dustPoints!: THREE.Points;
  private dustPositions!: Float32Array;
  private vitals: PlayerVitalState = {
    hull: BASE_MAX_HULL,
    maxHull: BASE_MAX_HULL,
    shield: BASE_MAX_SHIELD,
    maxShield: BASE_MAX_SHIELD,
    timeSinceHit: 5,
    damageTaken: 0,
  };
  private hullGhost = BASE_MAX_HULL;
  private boostEnergy = 100;
  private boosting = false;
  // Barrel-roll evasion state
  private dodgeTimer = 0; // > 0 while spinning & invulnerable
  private readonly dodgeDuration = 0.56;
  private dodgeCooldown = 0; // > 0 until next dodge available
  private dodgeCooldownMax = 1.5;
  private dodgeDir = 1; // -1 left, +1 right
  private dodgeNextAutoDir = 1;
  private lastTapKeyCode = '';
  private lastTapKeyMs = 0;
  private fireCooldown = 0;
  private fireBarrelFlip = 1;
  private missileCount = 4;
  private maxMissiles = 4;
  private missileRecharge = 0;
  private lockedTargetIds: number[] = [];
  private damageFlash = 0;
  private hitMarker = 0;
  private hitMarkerKill = false;
  private defeatBeatTimer = 0;
  private pendingExplosions: { pos: THREE.Vector3; scale: number; delay: number }[] = [];

  // Input state
  private keys = new Set<string>();
  private pointerNormX = 0.5;
  private pointerNormY = 0.45;
  private mouseFireDown = false;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFireDown = false;

  // World & Scenic objects
  private planetMesh!: THREE.Mesh;
  private cloudMesh!: THREE.Mesh;
  private starPoints!: THREE.Points;
  private alliedDreadnought!: THREE.Group;
  private enemySceneryShip!: THREE.Group;
  private capitalColliders: CapitalCollider[] = [];
  private debrisInstanced!: THREE.InstancedMesh;
  private ambientFighters: AmbientFighter[] = [];
  private ambientBeams: AmbientBeam[] = [];

  // Active Allied Mothership combat state
  private alliedBeamMesh: { group: THREE.Group; outer: THREE.Mesh; core: THREE.Mesh } | null = null;
  private alliedBeamTimer = 0;
  private alliedBeamCooldown = 1.8;
  private alliedBeamTargetId = -1;
  private alliedBeamTargetPos = new THREE.Vector3();
  private mothershipSalvoTimer = 0.9;

  // Boss Warship / Ring / Battle Sphere state
  private bossGroup: THREE.Group | null = null;
  private bossSpinPart: THREE.Group | null = null;
  private bossVariant: BossVariant = 'dreadnought';
  private bossCollider: CapitalCollider | null = null;
  private bossShieldMesh: THREE.Mesh | null = null;
  private bossPos = new THREE.Vector3(0, 18, -320);
  private bossHp = 0;
  private bossMaxHp = 2950;
  private bossTurretTotal = 4;
  private bossShieldActive = false;
  private bossBeamMesh: { group: THREE.Group; outer: THREE.Mesh; core: THREE.Mesh } | null = null;
  private bossBeamTimer = 0;
  private bossBeamCooldown = 11.5;
  private bossBeamLockedTarget = new THREE.Vector3();
  private bossBeamOrigin = new THREE.Vector3();
  private bossBeamWarning = false;
  private bossCarrierSpawnTimer = 8.5;

  // Dynamic pools
  private enemies: EnemyEntity[] = [];
  private allies: AllyFighterEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private particles: ParticleItem[] = [];
  private particleCursor = 0;

  // Shared projectile geometries & materials
  private playerBoltGeo: THREE.CylinderGeometry;
  private enemyBoltGeo: THREE.SphereGeometry;
  private missileGeo: THREE.ConeGeometry;
  private playerBoltMat: THREE.MeshBasicMaterial;
  private allyBoltMat: THREE.MeshBasicMaterial;
  private enemyBoltMat: THREE.MeshBasicMaterial;
  private missileMat: THREE.MeshBasicMaterial;

  // Bound listeners
  private resizeObserver: ResizeObserver;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;
  private onContextMenuBound: (e: MouseEvent) => void;
  private onBlurBound: () => void;
  private onVisibilityBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onPreventZoomBound: (e: Event) => void;
  private onTouchEndZoomGuardBound: (e: TouchEvent) => void;
  private lastTouchEndMs = 0;

  // Live canvas rect for screen-to-world aiming
  private viewWidth = 1280;
  private viewHeight = 720;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        window.innerWidth <= 900);

    try {
      const saved = localStorage.getItem(BEST_SCORE_KEY);
      if (saved) this.bestScore = Math.max(0, parseInt(saved, 10) || 0);
      const savedSettings = localStorage.getItem(SETTINGS_KEY);
      if (savedSettings) {
        this.settings = sanitizeSettings(JSON.parse(savedSettings));
      }
    } catch {
      // ignore storage errors
    }
    this.autoFire = this.settings.autoFire;
    this.autoTrack = this.settings.autoTrackStrength !== 'off';
    this.audio.setVolume(this.settings.sfxVolume);

    const rect = container.getBoundingClientRect();
    this.viewWidth = Math.max(1, rect.width || window.innerWidth);
    this.viewHeight = Math.max(1, rect.height || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    const dprCap = this.settings.quality === 'low' ? 1.0 : this.isTouchDevice ? 1.25 : 1.5;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(this.viewWidth, this.viewHeight);
    // Keep shadow maps off in orbital space combat for silky 60+ FPS across laptops & mobile
    this.renderer.shadowMap.enabled = false;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x06101d, 0.00028);

    this.camera = new THREE.PerspectiveCamera(62, this.viewWidth / this.viewHeight, 0.4, 5800);
    this.camera.position.set(0, 6.5, 22);

    // Mandatory studio environment map for crisp metallic hull reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.scene.background = this.textures.nebulaTexture;

    this.mats = createSharedShipMaterials(this.textures, this.isSoftwareGl);

    // Shared projectile resources
    this.playerBoltGeo = new THREE.CylinderGeometry(0.11, 0.14, 3.8, 6).rotateX(Math.PI / 2);
    this.enemyBoltGeo = new THREE.SphereGeometry(0.42, 8, 6);
    this.missileGeo = new THREE.ConeGeometry(0.24, 1.85, 6).rotateX(Math.PI / 2);
    this.playerBoltMat = new THREE.MeshBasicMaterial({
      color: 0x90e4ff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.allyBoltMat = new THREE.MeshBasicMaterial({
      color: 0x52ffbf,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.enemyBoltMat = new THREE.MeshBasicMaterial({
      color: 0xffaa42,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    this.missileMat = new THREE.MeshBasicMaterial({
      color: 0xfff0c0,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });

    this.setupLighting();
    this.setupEnvironment();

    // Player hero starfighter (respecting saved ship variant!)
    this.currentShipSpec = getPlayerShipSpec(this.settings.selectedShip);
    this.currentShipId = this.currentShipSpec.id;
    this.maxMissiles = this.currentShipSpec.maxMissiles;
    this.dodgeCooldownMax = this.currentShipSpec.dodgeCooldown;
    const built = buildPlayerFighter(this.mats, this.textures, this.currentShipId);
    this.playerGroup = built.group;
    this.playerFlames = built.flames;
    this.playerFlares = built.flares;
    this.scene.add(this.playerGroup);

    this.initPools();

    // Direct ACESFilmic WebGL pass with additive glow sprites for locked high FPS across GPUs
    this.composer = null;
    this.renderer.compile(this.scene, this.camera);

    // Bind events
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();
    this.onBlurBound = this.clearHeldInputs.bind(this);
    this.onVisibilityBound = () => {
      if (document.hidden) this.clearHeldInputs();
    };
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };
    this.onPreventZoomBound = (e: Event) => {
      e.preventDefault();
    };
    this.onTouchEndZoomGuardBound = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.closest('.overlay-scroll'))) return;
      const now = performance.now();
      if (now - this.lastTouchEndMs < 360) {
        e.preventDefault();
      }
      this.lastTouchEndMs = now;
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    document.addEventListener('gesturestart', this.onPreventZoomBound, { passive: false });
    document.addEventListener('gesturechange', this.onPreventZoomBound, { passive: false });
    document.addEventListener('gestureend', this.onPreventZoomBound, { passive: false });
    document.addEventListener('dblclick', this.onPreventZoomBound, { passive: false });
    document.addEventListener('touchend', this.onTouchEndZoomGuardBound, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Mirror state to body
    document.body.dataset.state = computeBodyState(this.mode);
    this.emitHud();

    // Check ?autostart=1 for rapid testing
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        this.startNewGame(false, false);
      }
    } catch {
      // ignore
    }

    this.lastTimestamp = performance.now();
    // Draw first frame immediately so title screen shows live orbital fleet from t=0ms
    if (this.mode === 'title') {
      this.updateTitleCamera(0);
    } else {
      this.updateCameraRig(0.016);
    }
    this.updateScenery(0.016);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  private setupLighting(): void {
    // Warm sunlight from left-rear hitting the Earth-like planet and armored hulls
    const sunKey = new THREE.DirectionalLight(0xffe6c4, 2.75);
    sunKey.position.set(-220, 140, 180);
    this.scene.add(sunKey);

    // Cool orbital bounce fill (planet-shine blue from upper-right vs deep space floor)
    const hemi = new THREE.HemisphereLight(0x7ac0ff, 0x101826, 0.68);
    this.scene.add(hemi);

    // Cyan atmospheric rim light from planet side
    const rim = new THREE.DirectionalLight(0x69c6ff, 1.35);
    rim.position.set(240, 80, -280);
    this.scene.add(rim);
  }

  private setupEnvironment(): void {
    // 1. Giant Earth-like planet looming far in upper-right for vast orbital scale
    const planet = buildOrbitalPlanet(this.textures);
    planet.group.position.set(960, 380, -1920);
    planet.group.scale.setScalar(2.35);
    this.planetMesh = planet.planetMesh;
    this.cloudMesh = planet.cloudMesh;
    this.scene.add(planet.group);

    // 2. Distant orbital ring station silhouette near planet limb
    const station = buildOrbitalStation(this.mats);
    station.position.set(560, 210, -1040);
    station.rotation.set(0.22, -0.45, -0.18);
    station.scale.setScalar(1.9);
    this.scene.add(station);

    // 3. Multi-depth twinkling starfield enveloping the massive arena
    const starCount = 2400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 1250 + Math.random() * 2400;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const b = 0.62 + Math.random() * 0.38;
      const tint = Math.random();
      if (tint > 0.72) _color.setRGB(0.75 * b, 0.88 * b, 1.0 * b);
      else if (tint < 0.16) _color.setRGB(1.0 * b, 0.84 * b, 0.65 * b);
      else _color.setRGB(b, b, b * 1.02);
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = new THREE.PointsMaterial({
      size: 9.2,
      map: this.textures.glowTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starPoints);

    // 4. Allied Dreadnought (left flank framing the grand orbital war across vast space)
    this.alliedDreadnought = buildCapitalShip(this.mats, this.textures, 'allied', 155);
    this.alliedDreadnought.position.set(-185, -52, -260);
    this.alliedDreadnought.rotation.set(-0.08, 0.56, 0.1);
    this.scene.add(this.alliedDreadnought);
    this.capitalColliders.push({
      group: this.alliedDreadnought,
      isFriendly: true,
      isBoss: false,
      boxes: [
        { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 24.8, halfY: 11.0, halfZ: 76 },
        { offsetX: 0, offsetY: 18, offsetZ: -33, halfX: 9.7, halfY: 10.3, halfZ: 15.5 },
      ],
    });

    // 5. Distant Enemy Cruiser (right flank exchanging long-range railgun lances)
    this.enemySceneryShip = buildCapitalShip(this.mats, this.textures, 'enemy', 140);
    this.enemySceneryShip.position.set(240, 48, -540);
    this.enemySceneryShip.rotation.set(0.08, -2.35, -0.1);
    this.scene.add(this.enemySceneryShip);
    this.capitalColliders.push({
      group: this.enemySceneryShip,
      isFriendly: false,
      isBoss: false,
      boxes: [
        { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 22.4, halfY: 9.9, halfZ: 68.5 },
        { offsetX: 0, offsetY: 16, offsetZ: -30, halfX: 8.7, halfY: 9.3, halfZ: 14.0 },
      ],
    });

    // Third distant silhouette dreadnought left-back for fleet depth
    const backCruiser = buildCapitalShip(this.mats, this.textures, 'allied', 110);
    backCruiser.position.set(-430, 96, -680);
    backCruiser.rotation.set(0.04, 0.95, 0.06);
    this.scene.add(backCruiser);
    this.capitalColliders.push({
      group: backCruiser,
      isFriendly: true,
      isBoss: false,
      boxes: [
        { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 17.6, halfY: 7.8, halfZ: 54.0 },
        { offsetX: 0, offsetY: 12.7, offsetZ: -24, halfX: 7.0, halfY: 7.3, halfZ: 11.0 },
      ],
    });

    // Fourth distant allied frigate far right flank for grand theater depth
    const rightEscort = buildCapitalShip(this.mats, this.textures, 'allied', 95);
    rightEscort.position.set(440, -68, -420);
    rightEscort.rotation.set(-0.04, -0.62, -0.05);
    this.scene.add(rightEscort);
    this.capitalColliders.push({
      group: rightEscort,
      isFriendly: true,
      isBoss: false,
      boxes: [
        { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 15.2, halfY: 6.7, halfZ: 46.6 },
        { offsetX: 0, offsetY: 11, offsetZ: -20.7, halfX: 6.1, halfY: 6.3, halfZ: 9.5 },
      ],
    });

    // Ambient railgun exchange beams (Allied = CYAN, Enemy = CRIMSON)
    const beam1 = buildRailgunBeam(this.mats, false);
    beam1.group.visible = false;
    this.scene.add(beam1.group);
    this.ambientBeams.push({
      group: beam1.group,
      start: new THREE.Vector3(-145, -42, -210),
      end: new THREE.Vector3(195, 38, -490),
      timer: 1.4,
      duration: 1.45,
      interval: 3.4,
      cooldown: 0.4,
    });

    const beam2 = buildRailgunBeam(this.mats, true);
    beam2.group.visible = false;
    this.scene.add(beam2.group);
    this.ambientBeams.push({
      group: beam2.group,
      start: new THREE.Vector3(192, 34, -485),
      end: new THREE.Vector3(-140, -40, -215),
      timer: 0,
      duration: 1.15,
      interval: 4.1,
      cooldown: 1.6,
    });

    // Dedicated active combat railgun beam fired by the player's Allied Mothership!
    this.alliedBeamMesh = buildRailgunBeam(this.mats, false);
    this.alliedBeamMesh.group.visible = false;
    this.scene.add(this.alliedBeamMesh.group);

    // 6. Vast instanced dark slate asteroid & hull-debris belt spread widely across the orbital theater
    const rockCount = 140;
    const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x3b4450,
      roughness: 0.92,
      metalness: 0.12,
    });
    this.debrisInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < rockCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 155 + Math.random() * 640;
      const x = ARENA_CENTER.x + Math.cos(angle) * dist;
      const z = ARENA_CENTER.z + Math.sin(angle) * dist;
      const y = ARENA_CENTER.y + (Math.random() - 0.5) * 420;
      const sc = 1.6 + Math.random() * 8.2;
      dummy.position.set(x, y, z);
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      dummy.scale.set(sc * (0.75 + Math.random() * 0.6), sc * (0.65 + Math.random() * 0.55), sc);
      dummy.updateMatrix();
      this.debrisInstanced.setMatrixAt(i, dummy.matrix);
      const shade = 0.55 + Math.random() * 0.45;
      _color.setRGB(shade * 0.82, shade * 0.88, shade * 0.96);
      this.debrisInstanced.setColorAt(i, _color);
    }
    this.debrisInstanced.instanceMatrix.needsUpdate = true;
    if (this.debrisInstanced.instanceColor) this.debrisInstanced.instanceColor.needsUpdate = true;
    this.debrisInstanced.computeBoundingSphere();
    this.scene.add(this.debrisInstanced);

    // 7. Ambient allied starfighter squadron sweeping wide across the expanded battle vista
    for (let i = 0; i < 10; i++) {
      const fighter = buildPlayerFighter(this.mats, this.textures).group;
      fighter.scale.setScalar(0.9 + (i % 3) * 0.22);
      this.scene.add(fighter);
      this.ambientFighters.push({
        group: fighter,
        phase: (i / 10) * Math.PI * 2,
        speed: 0.24 + (i % 3) * 0.06,
        radiusX: 160 + (i % 3) * 85,
        radiusY: 45 + (i % 2) * 42,
        radiusZ: 150 + (i % 3) * 75,
        center: new THREE.Vector3((i % 2 === 0 ? -1 : 1) * 90, 12 + (i % 3) * 28, -240 - i * 48),
      });
    }
  }

  private initPools(): void {
    // Wider 3D star-dust field surrounding player for vivid speed & vast 3D spatial sensation
    const dustCount = 220;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 240;
      this.dustPositions[i * 3 + 1] = (Math.random() - 0.5) * 150;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 240;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xaedcff,
      size: 1.25,
      map: this.textures.glowTexture,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // Projectile pool sized for player + allied wingmen + enemy crossfire
    for (let i = 0; i < 96; i++) {
      const mesh = new THREE.Mesh(this.playerBoltGeo, this.playerBoltMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        isPlayer: true,
        isAlly: false,
        isMissile: false,
        mesh,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        damage: 0,
        life: 0,
        radius: 0.6,
        targetId: -1,
      });
    }

    // Zero-GC pooled particle sprites (96 high-impact sprites)
    for (let i = 0; i < 96; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        size: 1,
        grow: 1,
        color: new THREE.Color(0xffffff),
        sprite,
      });
    }
  }

  private spawnParticle(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    size: number,
    grow: number,
    maxLife: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.size = size;
    p.grow = grow;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color.setHex(colorHex);
    p.sprite.visible = true;
    p.sprite.position.copy(pos);
    p.sprite.scale.set(size, size, 1);
    const mat = p.sprite.material as THREE.SpriteMaterial;
    mat.color.copy(p.color);
    mat.opacity = 1;
  }

  private spawnExplosion(pos: THREE.Vector3, scale = 1): void {
    // Blue-white plasma flash core (matches reference art explosions!)
    this.spawnParticle(pos, _v3.set(0, 0, 0), 0xd8f0ff, 5.5 * scale, 18 * scale, 0.22);
    this.spawnParticle(pos, _v3.set(0, 0, 0), 0x6ea8ff, 8.5 * scale, 12 * scale, 0.34);

    // Golden-amber incandescent fireballs
    const count = Math.min(20, Math.round(9 + scale * 6));
    for (let i = 0; i < count; i++) {
      _v3.set(
        (Math.random() - 0.5) * 26 * scale,
        (Math.random() - 0.5) * 26 * scale,
        (Math.random() - 0.5) * 26 * scale
      );
      const col = i % 3 === 0 ? 0xffdd88 : i % 3 === 1 ? 0xff8c33 : 0x80c8ff;
      this.spawnParticle(
        pos,
        _v3,
        col,
        (2.4 + Math.random() * 2.8) * scale,
        (6 + Math.random() * 8) * scale,
        0.35 + Math.random() * 0.42
      );
    }
    this.audio.playExplosion(scale);
  }

  private spawnSparkBurst(pos: THREE.Vector3, colorHex: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      _v3.set((Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28);
      this.spawnParticle(pos, _v3, colorHex, 1.3 + Math.random() * 1.1, 1.2, 0.16 + Math.random() * 0.14);
    }
  }

  private rebuildPlayerFighterMesh(shipId: PlayerShipId): void {
    const spec = getPlayerShipSpec(shipId);
    this.currentShipSpec = spec;
    this.currentShipId = spec.id;
    this.maxMissiles = spec.maxMissiles;
    this.dodgeCooldownMax = spec.dodgeCooldown;

    const prevPos = this.playerGroup.position.clone();
    const prevQuat = this.playerGroup.quaternion.clone();
    const prevVisible = this.playerGroup.visible;
    this.scene.remove(this.playerGroup);

    const built = buildPlayerFighter(this.mats, this.textures, spec.id);
    this.playerGroup = built.group;
    this.playerFlames = built.flames;
    this.playerFlares = built.flares;
    this.playerGroup.position.copy(prevPos);
    this.playerGroup.quaternion.copy(prevQuat);
    this.playerGroup.visible = prevVisible;
    this.scene.add(this.playerGroup);
  }

  public skipLaunchCutscene(): void {
    if (this.launchCutsceneTimer <= 0) return;
    this.launchCutsceneTimer = 0;
    this.playerSpeed = 62;
    this.spawnAlliedSquad();
    this.emitHud();
  }

  // Public API for React UI
  public startNewGame(endless = false, unlockAudio = true): void {
    if (unlockAudio) this.audio.unlock();
    this.clearCombatEntities();
    this.endless = endless;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.wave = endless ? 5 : 1;
    this.kills = 0;
    this.elapsedTime = 0;

    // Ensure fighter mesh & stats match selected ship
    const spec = getPlayerShipSpec(this.settings.selectedShip);
    if (this.currentShipId !== spec.id) {
      this.rebuildPlayerFighterMesh(spec.id);
    } else {
      this.currentShipSpec = spec;
      this.maxMissiles = spec.maxMissiles;
      this.dodgeCooldownMax = spec.dodgeCooldown;
    }

    // Position player inside the allied mothership's illuminated cyan launch bay for the sortie cutscene!
    this.alliedDreadnought.updateMatrixWorld(true);
    const localOrigin = new THREE.Vector3(0, 1.2, 46);
    localOrigin.applyMatrix4(this.alliedDreadnought.matrixWorld);
    this.launchOrigin.copy(localOrigin);
    this.launchDir.set(0, 0, 1).applyQuaternion(this.alliedDreadnought.quaternion).normalize();
    this.launchYaw = Math.atan2(-this.launchDir.x, -this.launchDir.z);
    this.launchPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(this.launchDir.y, -0.8, 0.8)), -0.7, 0.7);
    this.launchCutsceneTimer = unlockAudio ? this.launchCutsceneDuration : 0;

    if (this.launchCutsceneTimer > 0) {
      this.playerPos.copy(this.launchOrigin);
      this.playerYaw = this.launchYaw;
      this.playerPitch = this.launchPitch;
      this.playerRoll = 0;
      this.playerSpeed = 24;
      this.playerVel.copy(this.launchDir).multiplyScalar(24);
      this.audio.playBarrelRoll(1);
    } else {
      this.playerPos.copy(this.launchOrigin).addScaledVector(this.launchDir, 155);
      this.playerYaw = this.launchYaw;
      this.playerPitch = this.launchPitch;
      this.playerRoll = 0;
      this.playerSpeed = 48;
      this.playerVel.copy(this.launchDir).multiplyScalar(48);
    }

    this.vitals = {
      hull: spec.hull,
      maxHull: spec.hull,
      shield: spec.shield,
      maxShield: spec.shield,
      timeSinceHit: 5,
      damageTaken: 0,
    };
    this.hullGhost = spec.hull;
    this.boostEnergy = 100;
    this.boosting = false;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.missileCount = this.maxMissiles;
    this.missileRecharge = 0;
    this.lockedTargetIds = [];
    this.damageFlash = 0;
    this.hitMarker = 0;
    this.defeatBeatTimer = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.pendingExplosions = [];
    this.pointerNormX = 0.5;
    this.pointerNormY = 0.45;
    this.alliedBeamCooldown = 1.6;
    this.alliedBeamTimer = 0;
    this.clearHeldInputs();

    this.mode = 'playing';
    document.body.dataset.state = 'playing';
    if (this.launchCutsceneTimer <= 0) {
      this.spawnAlliedSquad();
    }
    this.startWave(this.wave);
    this.emitHud();
  }

  public continueEndless(): void {
    this.audio.unlock();
    this.endless = true;
    this.wave = 4;
    this.vitals.hull = Math.min(this.vitals.maxHull, this.vitals.hull + 40);
    this.vitals.shield = this.vitals.maxShield;
    this.mode = 'playing';
    document.body.dataset.state = 'playing';
    this.clearHeldInputs();
    this.startWave(this.wave);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
      document.body.dataset.state = 'paused';
      this.audio.setEngineIntensity(false, false);
      this.clearHeldInputs();
      this.emitHud();
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      document.body.dataset.state = 'playing';
      this.lastTimestamp = performance.now();
      this.clearHeldInputs();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.clearCombatEntities();
    this.mode = 'title';
    document.body.dataset.state = 'title';
    this.audio.setEngineIntensity(false, false);
    this.clearHeldInputs();
    this.playerPos.set(0, -1, 0);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.playerRoll = 0;
    this.playerSpeed = 48;
    this.emitHud();
  }

  public previewAudioTick(): void {
    this.audio.unlock();
    this.audio.playUiTick();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public toggleAutoFire(): void {
    this.updateSettings({ autoFire: !this.settings.autoFire });
  }

  public toggleAutoTrack(): void {
    const next = this.settings.autoTrackStrength === 'off' ? 'normal' : 'off';
    this.updateSettings({ autoTrackStrength: next });
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const prevShip = this.settings.selectedShip;
    this.settings = sanitizeSettings({ ...this.settings, ...partial });
    this.autoFire = this.settings.autoFire;
    this.autoTrack = this.settings.autoTrackStrength !== 'off';
    this.audio.setVolume(this.settings.sfxVolume);

    if (this.settings.selectedShip !== prevShip) {
      this.rebuildPlayerFighterMesh(this.settings.selectedShip);
    }

    const dprCap = this.settings.quality === 'low' ? 1.0 : this.isTouchDevice ? 1.25 : 1.5;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(this.viewWidth, this.viewHeight);
    if (this.composer) {
      this.composer.setSize(this.viewWidth, this.viewHeight);
    }

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors
    }
    this.emitHud();
  }

  private getAutoTrackParams(): { gain: number; maxYaw: number; maxPitch: number; cone: number; active: boolean } {
    switch (this.settings.autoTrackStrength) {
      case 'off':
        return { gain: 0, maxYaw: 0, maxPitch: 0, cone: 8, active: false };
      case 'low':
        return { gain: 0.45, maxYaw: 0.25, maxPitch: 0.18, cone: 11, active: true };
      case 'high':
        return { gain: 1.35, maxYaw: 0.78, maxPitch: 0.56, cone: 17, active: true };
      default:
        return { gain: 0.85, maxYaw: 0.48, maxPitch: 0.35, cone: 14, active: true };
    }
  }

  // Mobile Touch API
  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
    if (Math.abs(x) > 0.05 || Math.abs(y) > 0.05) {
      this.pointerNormX = THREE.MathUtils.clamp(0.5 + x * 0.24, 0.2, 0.8);
      this.pointerNormY = THREE.MathUtils.clamp(0.45 - y * 0.18, 0.18, 0.72);
    }
  }

  public setTouchFire(firing: boolean): void {
    this.audio.unlock();
    this.touchFireDown = firing;
  }

  public triggerMissile(): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    this.fireMissiles();
  }

  public triggerBoost(): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    this.boosting = true;
  }

  public releaseBoost(): void {
    this.boosting = false;
  }

  public triggerDodge(explicitDir?: number): void {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.defeatBeatTimer > 0) return;
    if (this.dodgeTimer > 0 || this.dodgeCooldown > 0) return;

    let dir = explicitDir ?? 0;
    if (dir === 0) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchMoveX < -0.18) {
        dir = -1;
      } else if (this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchMoveX > 0.18) {
        dir = 1;
      } else {
        dir = this.dodgeNextAutoDir;
        this.dodgeNextAutoDir *= -1;
      }
    }

    this.dodgeDir = dir >= 0 ? 1 : -1;
    this.dodgeTimer = this.dodgeDuration;
    this.dodgeCooldown = this.dodgeCooldownMax;
    this.trauma = Math.min(1, this.trauma + 0.1);
    this.audio.playBarrelRoll(this.dodgeDir);

    // Burst of cyan maneuvering thruster sparks on wingtips
    _right.set(1, 0, 0).applyQuaternion(this.playerGroup.quaternion).normalize();
    _v1.copy(this.playerPos).addScaledVector(_right, -this.dodgeDir * 2.5);
    this.spawnSparkBurst(_v1, 0x8ef0ff, 8);
  }

  private spawnAlliedSquad(): void {
    // Clear any existing wingmen first
    for (const a of this.allies) {
      this.scene.remove(a.mesh);
    }
    this.allies = [];

    const specs: { callsign: string; offset: [number, number, number]; phase: number; sign: number }[] = [
      { callsign: 'ALPHA-2', offset: [-26, 6, 12], phase: 0.4, sign: 1 },
      { callsign: 'ALPHA-3', offset: [26, 6, 12], phase: 1.9, sign: -1 },
      { callsign: 'BRAVO-1', offset: [-44, -8, -14], phase: 3.1, sign: 1 },
      { callsign: 'BRAVO-2', offset: [44, 10, -10], phase: 4.5, sign: -1 },
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const built = buildPlayerFighter(this.mats, this.textures);
      built.group.scale.setScalar(0.95);
      // Slight emerald-cyan tint on engine flare so allied fighters read cleanly in combat
      for (const fl of built.flares) {
        (fl.material as THREE.SpriteMaterial).color.setHex(0x66ffcf);
      }
      const startPos = new THREE.Vector3(
        this.playerPos.x + s.offset[0],
        this.playerPos.y + s.offset[1],
        this.playerPos.z + s.offset[2]
      );
      built.group.position.copy(startPos);
      this.scene.add(built.group);

      this.allies.push({
        id: this.nextEntityId++,
        callsign: s.callsign,
        mesh: built.group,
        flames: built.flames,
        flares: built.flares,
        pos: startPos,
        vel: new THREE.Vector3(0, 0, -48),
        targetId: -1,
        fireCooldown: 0.5 + i * 0.25,
        formationOffset: new THREE.Vector3(s.offset[0], s.offset[1], s.offset[2]),
        phase: s.phase,
        orbitSign: s.sign,
      });
    }
  }

  private clearCombatEntities(): void {
    for (const e of this.enemies) {
      this.scene.remove(e.mesh);
    }
    this.enemies = [];

    for (const a of this.allies) {
      this.scene.remove(a.mesh);
    }
    this.allies = [];
    this.pendingExplosions = [];

    if (this.bossGroup) {
      this.scene.remove(this.bossGroup);
      this.bossGroup = null;
      this.bossSpinPart = null;
      this.bossShieldMesh = null;
    }
    if (this.bossCollider) {
      this.capitalColliders = this.capitalColliders.filter((c) => c !== this.bossCollider);
      this.bossCollider = null;
    }
    if (this.bossBeamMesh) {
      this.scene.remove(this.bossBeamMesh.group);
      this.bossBeamMesh = null;
    }
    if (this.alliedBeamMesh) {
      this.alliedBeamMesh.group.visible = false;
    }
    this.bossShieldActive = false;
    this.bossBeamWarning = false;
    this.trackedTargetId = -1;
    this.trackedHasLead = false;
    this.assistBlend = 0;
    this.playerYawRate = 0;
    this.playerPitchRate = 0;
    this.hullCollisionCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;

    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }
    this.lockedTargetIds = [];
  }

  private startWave(waveNum: number): void {
    const cfg = getWaveConfig(waveNum);
    this.wave = waveNum;
    this.waveKills = 0;
    this.waveTarget = cfg.targetKills;
    this.waveBanner = cfg.title;
    this.waveBannerTimer = 2.8;
    this.spawnTimer = 0.8;

    if (cfg.hasBoss) {
      this.spawnBoss(cfg.bossVariant ?? 'dreadnought', cfg.enemyHpScale);
    } else {
      const openingCount = waveNum === 1 ? 4 : 5;
      _euler.set(this.launchPitch, this.launchYaw, 0, 'YXZ');
      _forward.set(0, 0, -1).applyEuler(_euler).normalize();
      _right.set(1, 0, 0).applyEuler(_euler).normalize();
      const basePos = this.launchCutsceneTimer > 0
        ? _v1.copy(this.launchOrigin).addScaledVector(this.launchDir, 155)
        : this.playerPos;
      for (let i = 0; i < openingCount; i++) {
        const lateral = -64 + i * 34;
        const elev = 12 - (i % 2) * 18;
        const dist = 165 + i * 30;
        const sp = clampInsideArena(
          {
            x: basePos.x + _forward.x * dist + _right.x * lateral,
            y: basePos.y + _forward.y * dist + elev,
            z: basePos.z + _forward.z * dist + _right.z * lateral,
          },
          ARENA_CENTER,
          ARENA_RADIUS * 0.88
        );
        this.spawnEnemy(
          waveNum === 1 && i === 2 ? 'frigate' : 'interceptor',
          cfg.enemyHpScale,
          sp.x,
          sp.y,
          sp.z
        );
      }
    }
  }

  private spawnBoss(variant: BossVariant, hpScale: number): void {
    this.bossVariant = variant;
    const spec = BOSS_VARIANTS[variant];
    this.bossPos.set(45, 22, -320);

    let turretOffsets: [number, number, number][] = [];

    if (variant === 'ring') {
      const built = buildBossRingCitadel(this.mats, this.textures);
      this.bossGroup = built.group;
      this.bossSpinPart = built.spinPart;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.06, -0.18, 0);
      this.scene.add(this.bossGroup);

      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 66, halfY: 66, halfZ: 16 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(76, 28, 20);
      shieldGeo.scale(1, 1, 0.36);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossGroup.add(this.bossShieldMesh);

      turretOffsets = [
        [0, 60, 12],
        [60, 0, 12],
        [0, -60, 12],
        [-60, 0, 12],
      ];
    } else if (variant === 'pyramid') {
      const built = buildBossPyramidObelisk(this.mats, this.textures);
      this.bossGroup = built.group;
      this.bossSpinPart = built.spinPart;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.03, -0.14, 0);
      this.scene.add(this.bossGroup);

      // Inset pyramid core box so sloped-face shield turrets are always directly shootable
      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: 0, offsetY: -6, offsetZ: 0, halfX: 28, halfY: 22, halfZ: 28 },
          { offsetX: 0, offsetY: 26, offsetZ: 0, halfX: 16, halfY: 16, halfZ: 16 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(68, 28, 20);
      shieldGeo.scale(1.0, 1.08, 1.0);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossShieldMesh.position.set(0, 8, 0);
      this.bossGroup.add(this.bossShieldMesh);

      turretOffsets = [
        [-36, 4, 30],
        [36, 4, 30],
        [-36, 4, -30],
        [36, 4, -30],
      ];
    } else if (variant === 'carrier') {
      const built = buildBossAssaultCarrier(this.mats, this.textures);
      this.bossGroup = built.group;
      this.bossSpinPart = built.spinPart;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.04, -0.2, 0);
      this.scene.add(this.bossGroup);

      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: -29, offsetY: 0, offsetZ: 0, halfX: 13.5, halfY: 8.5, halfZ: 60 },
          { offsetX: 29, offsetY: 0, offsetZ: 0, halfX: 13.5, halfY: 8.5, halfZ: 60 },
          { offsetX: 0, offsetY: 17, offsetZ: -10, halfX: 28, halfY: 6.5, halfZ: 9.5 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(68, 28, 18);
      shieldGeo.scale(1.12, 0.48, 1.18);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossShieldMesh.position.set(0, 4, 0);
      this.bossGroup.add(this.bossShieldMesh);

      turretOffsets = [
        [-29, 12.5, 34],
        [29, 12.5, 34],
        [-29, 12.5, -26],
        [29, 12.5, -26],
        [0, 26.5, -10],
      ];
    } else if (variant === 'prism') {
      const built = buildBossPrismCore(this.mats, this.textures);
      this.bossGroup = built.group;
      this.bossSpinPart = built.spinPart;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.05, -0.16, 0);
      this.scene.add(this.bossGroup);

      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 25, halfY: 25, halfZ: 25 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(76, 30, 22);
      shieldGeo.scale(1.0, 1.0, 0.56);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossGroup.add(this.bossShieldMesh);

      turretOffsets = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        turretOffsets.push([Math.cos(a) * 62, Math.sin(a) * 62, 11]);
      }
    } else if (variant === 'sphere') {
      const built = buildBossBattleSphere(this.mats, this.textures);
      this.bossGroup = built.group;
      this.bossSpinPart = built.spinPart;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.04, -0.15, 0);
      this.scene.add(this.bossGroup);

      // Slightly inset hull box so cube corners never swallow shots aimed at surface shield turrets
      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 46, halfY: 46, halfZ: 46 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(62, 32, 24);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossGroup.add(this.bossShieldMesh);

      // Normalize turret offsets cleanly onto/outside the r=52 spherical hull (r=56.5)
      const rawDirs: [number, number, number][] = [
        [-32, 24, 39],
        [32, 24, 39],
        [-40, -17, 36],
        [40, -17, 36],
        [0, -37, 42],
      ];
      turretOffsets = rawDirs.map(([x, y, z]) => {
        const len = Math.hypot(x, y, z) || 1;
        const r = 56.5;
        return [(x / len) * r, (y / len) * r, (z / len) * r] as [number, number, number];
      });
    } else {
      // Dreadnought battleship variant (clearly obsidian/crimson vs allied white/cyan!)
      this.bossGroup = buildCapitalShip(this.mats, this.textures, 'enemy', 165);
      this.bossSpinPart = null;
      this.bossGroup.position.copy(this.bossPos);
      this.bossGroup.rotation.set(0.04, -0.22, 0);
      this.scene.add(this.bossGroup);

      this.bossCollider = {
        group: this.bossGroup,
        isFriendly: false,
        isBoss: true,
        boxes: [
          { offsetX: 0, offsetY: 0, offsetZ: 0, halfX: 23.5, halfY: 10.5, halfZ: 72 },
          { offsetX: 0, offsetY: 17, offsetZ: -32, halfX: 9.4, halfY: 9.6, halfZ: 15 },
        ],
      };

      const shieldGeo = new THREE.SphereGeometry(60, 28, 18);
      shieldGeo.scale(0.68, 0.44, 1.42);
      this.bossShieldMesh = new THREE.Mesh(shieldGeo, this.mats.shieldDome);
      this.bossShieldMesh.position.set(0, 4, 2);
      this.bossGroup.add(this.bossShieldMesh);

      turretOffsets = [
        [-19, 9, 28],
        [19, 9, 28],
        [-22, 9, -24],
        [22, 9, -24],
      ];
    }

    this.capitalColliders.push(this.bossCollider);
    this.bossShieldActive = true;
    this.bossMaxHp = Math.round(spec.baseHp * hpScale);
    this.bossHp = this.bossMaxHp;
    this.bossTurretTotal = turretOffsets.length;
    this.bossBeamCooldown = 10.5;
    this.bossBeamTimer = 0;
    this.bossBeamWarning = false;
    this.bossCarrierSpawnTimer = 8.0;

    // Crimson enemy superlaser beam (visually unmistakable vs cyan allied mothership beams!)
    this.bossBeamMesh = buildRailgunBeam(this.mats, true);
    this.bossBeamMesh.group.visible = false;
    this.scene.add(this.bossBeamMesh.group);

    const attachToSpin = (variant === 'ring' || variant === 'prism') && this.bossSpinPart !== null;
    for (let i = 0; i < turretOffsets.length; i++) {
      const [ox, oy, oz] = turretOffsets[i];
      const t = buildBossTurret(this.mats, this.textures);
      t.group.position.set(ox, oy, oz);
      if (attachToSpin && this.bossSpinPart) {
        t.group.rotation.x = Math.PI / 2;
        this.bossSpinPart.add(t.group);
      } else if (variant === 'sphere' || variant === 'pyramid') {
        t.group.scale.setScalar(variant === 'sphere' ? 1.22 : 1.15);
        // Aim turret dome cleanly outward along the hull surface normal
        t.group.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(ox, oy, oz).normalize()
        );
        this.bossGroup.add(t.group);
      } else {
        this.bossGroup.add(t.group);
      }
      const hp = Math.round(spec.turretHp * hpScale);
      const worldOffset = new THREE.Vector3(ox, oy, oz);
      this.enemies.push({
        id: this.nextEntityId++,
        archetype: 'turret',
        mesh: t.group,
        coreMat: t.coreMat,
        turretFlare: t.flare,
        pos: this.bossPos.clone().add(worldOffset),
        vel: new THREE.Vector3(),
        hp,
        maxHp: hp,
        radius: 9.2,
        age: 0,
        phase: i * 1.4,
        orbitSign: 1,
        fireCooldown: 2.8 + i * 0.85,
        telegraphTimer: 0,
        hitFlash: 0,
        dyingTimer: 0,
        isBossPart: true,
        turretOnSpinPart: attachToSpin,
        localOffset: worldOffset,
      });
    }
  }

  private spawnEnemy(
    archetype: Exclude<EnemyArchetype, 'turret'>,
    hpScale: number,
    x?: number,
    y?: number,
    z?: number
  ): void {
    let mesh: THREE.Group;
    let chargeGlow: THREE.Sprite | undefined;
    let radius = 3.2;

    if (archetype === 'frigate') {
      const built = buildEnemyFrigate(this.mats, this.textures);
      mesh = built.group;
      chargeGlow = built.chargeGlow;
      radius = 10.6;
    } else if (archetype === 'corvette') {
      const built = buildEnemyCorvette(this.mats, this.textures);
      mesh = built.group;
      mesh.scale.setScalar(1.45);
      chargeGlow = built.chargeGlow;
      radius = 6.6;
    } else if (archetype === 'drone') {
      mesh = buildEnemyDrone(this.mats, this.textures);
      radius = 2.6;
    } else {
      mesh = buildEnemyInterceptor(this.mats, this.textures);
      radius = 3.1;
    }

    let sx: number;
    let sy: number;
    let sz: number;
    if (x !== undefined && y !== undefined && z !== undefined) {
      sx = x;
      sy = y;
      sz = z;
    } else {
      // Spawn in wide 3D orbital volume distributed ahead & flanking the player
      const azimuth = this.playerYaw + (Math.random() - 0.5) * Math.PI * 1.45;
      const dist = 145 + Math.random() * 145;
      const elev = (Math.random() - 0.5) * 95;
      const clamped = clampInsideArena(
        {
          x: this.playerPos.x - Math.sin(azimuth) * dist,
          y: this.playerPos.y + elev,
          z: this.playerPos.z - Math.cos(azimuth) * dist,
        },
        ARENA_CENTER,
        ARENA_RADIUS * 0.9
      );
      sx = clamped.x;
      sy = clamped.y;
      sz = clamped.z;
    }
    mesh.position.set(sx, sy, sz);
    this.scene.add(mesh);

    const hp = Math.round(ARCHETYPE_BASE_HP[archetype] * hpScale);
    this.enemies.push({
      id: this.nextEntityId++,
      archetype,
      mesh,
      chargeGlow,
      pos: new THREE.Vector3(sx, sy, sz),
      vel: new THREE.Vector3(0, 0, 14),
      hp,
      maxHp: hp,
      radius,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      orbitSign: Math.random() > 0.5 ? 1 : -1,
      fireCooldown:
        archetype === 'frigate'
          ? 2.6 + Math.random() * 1.4
          : archetype === 'corvette'
            ? 1.8 + Math.random() * 1.4
            : 1.3 + Math.random() * 1.8,
      telegraphTimer: 0,
      hitFlash: 0,
      dyingTimer: 0,
      isBossPart: false,
    });
  }

  private getProjectileSlot(): ProjectileEntity | null {
    for (const p of this.projectiles) {
      if (!p.active) return p;
    }
    return null;
  }

  private firePlayerCannons(): void {
    const side = this.fireBarrelFlip;
    this.fireBarrelFlip = -side;

    const p = this.getProjectileSlot();
    if (!p) return;

    _forward.set(0, 0, -1).applyQuaternion(this.playerGroup.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.playerGroup.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.playerGroup.quaternion).normalize();

    // Compute world aim ray target from screen pointer coordinates
    _v1.set(this.pointerNormX * 2 - 1, -(this.pointerNormY * 2 - 1), 0.5).unproject(this.camera);
    _v1.sub(this.camera.position).normalize();
    _v2.copy(this.camera.position).addScaledVector(_v1, 280);

    // Predictive ballistic aim magnetism toward active tracked enemy or hovered cone target
    const trackParams = this.getAutoTrackParams();
    let bestSnapScore = 0;
    for (const e of this.enemies) {
      if (e.dyingTimer > 0) continue;
      const lead = computeIterativeLeadPoint(this.playerPos, e.pos, e.vel, 310);
      _v3.set(lead.x, lead.y, lead.z).sub(this.camera.position);
      const t = _v3.dot(_v1);
      if (t < 6 || t > 520) continue;
      _v4.copy(this.camera.position).addScaledVector(_v1, t);
      const perpDist = Math.hypot(_v4.x - lead.x, _v4.y - lead.y, _v4.z - lead.z);
      const coneMax = trackParams.cone + (e.id === this.trackedTargetId ? 9.5 : 0);
      if (perpDist < coneMax) {
        const snapScore =
          (coneMax - perpDist) *
          (e.isBossPart ? 1.25 : 1) *
          (e.id === this.trackedTargetId ? 1.4 : 1);
        if (snapScore > bestSnapScore) {
          bestSnapScore = snapScore;
          _v2.set(lead.x, lead.y, lead.z);
        }
      }
    }

    p.active = true;
    p.isPlayer = true;
    p.isAlly = false;
    p.isMissile = false;
    p.mesh.geometry = this.playerBoltGeo;
    p.mesh.material = this.playerBoltMat;
    p.mesh.visible = true;
    p.pos
      .copy(this.playerPos)
      .addScaledVector(_right, side * 2.4)
      .addScaledVector(_up, -0.1)
      .addScaledVector(_forward, 1.8);
    p.prevPos.copy(p.pos);
    p.vel.copy(_v2).sub(p.pos).normalize().multiplyScalar(310);
    p.mesh.position.copy(p.pos);
    p.mesh.lookAt(_v2);
    p.damage = this.currentShipSpec.cannonDamage;
    p.life = 2.1;
    p.radius = 0.95;
    p.targetId = -1;

    this.audio.playLaser();
    // Muzzle spark
    _v3.copy(_forward).multiplyScalar(18);
    this.spawnParticle(p.pos, _v3, 0xaeeeff, 1.35, 0.4, 0.08);
  }

  private fireAllyProjectile(ally: AllyFighterEntity, leadPoint: THREE.Vector3): void {
    const p = this.getProjectileSlot();
    if (!p) return;

    p.active = true;
    p.isPlayer = false;
    p.isAlly = true;
    p.isMissile = false;
    p.mesh.geometry = this.playerBoltGeo;
    p.mesh.material = this.allyBoltMat;
    p.mesh.visible = true;
    p.pos.copy(ally.pos);
    p.prevPos.copy(ally.pos);
    // Slight spread so wingman tracers look dynamic and heroic without stealing every kill
    _v3.set(
      leadPoint.x + (Math.random() - 0.5) * 4.5,
      leadPoint.y + (Math.random() - 0.5) * 4.5,
      leadPoint.z + (Math.random() - 0.5) * 4.5
    );
    p.vel.copy(_v3).sub(p.pos).normalize().multiplyScalar(275);
    p.mesh.position.copy(p.pos);
    p.mesh.lookAt(_v3);
    p.damage = 11;
    p.life = 2.0;
    p.radius = 0.9;
    p.targetId = -1;

    // Gentle stereo-panned distant ally shot audio
    _right.set(1, 0, 0).applyQuaternion(this.playerGroup.quaternion).normalize();
    const pan = THREE.MathUtils.clamp(_v1.copy(ally.pos).sub(this.playerPos).dot(_right) / 140, -0.85, 0.85);
    this.audio.playAllyLaser(pan);
    this.spawnParticle(p.pos, _v4.copy(p.vel).multiplyScalar(0.06), 0x66ffcf, 1.0, 0.3, 0.08);
  }

  private fireMissiles(): void {
    if (this.missileCount <= 0) return;
    const targets =
      this.lockedTargetIds.length > 0
        ? this.lockedTargetIds.slice(0, this.missileCount)
        : this.enemies
            .filter((e) => e.dyingTimer <= 0)
            .sort((a, b) => a.pos.distanceTo(this.playerPos) - b.pos.distanceTo(this.playerPos))
            .slice(0, 1)
            .map((e) => e.id);

    if (targets.length === 0) return;

    _forward.set(0, 0, -1).applyQuaternion(this.playerGroup.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.playerGroup.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.playerGroup.quaternion).normalize();

    const launched = Math.min(this.missileCount, Math.max(1, targets.length));
    for (let i = 0; i < launched; i++) {
      const p = this.getProjectileSlot();
      if (!p) break;
      const side = i % 2 === 0 ? -1 : 1;
      p.active = true;
      p.isPlayer = true;
      p.isAlly = false;
      p.isMissile = true;
      p.mesh.geometry = this.missileGeo;
      p.mesh.material = this.missileMat;
      p.mesh.visible = true;
      p.pos
        .copy(this.playerPos)
        .addScaledVector(_right, side * 1.9)
        .addScaledVector(_up, -0.3);
      p.prevPos.copy(p.pos);
      p.vel
        .copy(_forward)
        .multiplyScalar(86)
        .addScaledVector(_right, side * 22)
        .addScaledVector(_up, 10);
      p.damage = this.currentShipSpec.missileDamage;
      p.life = 4.6;
      p.radius = 1.4;
      p.targetId = targets[i] ?? targets[0];
    }

    this.missileCount = Math.max(0, this.missileCount - launched);
    this.trauma = Math.min(1, this.trauma + 0.14);
    this.audio.playMissile();
  }

  private fireEnemyProjectile(origin: THREE.Vector3, target: THREE.Vector3, speed: number, damage: number): void {
    const p = this.getProjectileSlot();
    if (!p) return;
    p.active = true;
    p.isPlayer = false;
    p.isAlly = false;
    p.isMissile = false;
    p.mesh.geometry = this.enemyBoltGeo;
    p.mesh.material = this.enemyBoltMat;
    p.mesh.visible = true;
    p.pos.copy(origin);
    p.prevPos.copy(origin);
    p.vel.copy(target).sub(origin).normalize().multiplyScalar(speed);
    p.damage = damage;
    p.life = 5.0;
    p.radius = 0.72;
    p.targetId = -1;
  }

  private damageEnemy(enemy: EnemyEntity, amount: number, isHeavy: boolean): void {
    if (enemy.dyingTimer > 0) return;
    enemy.hp -= amount;
    enemy.hitFlash = 0.08;
    this.hitMarker = 0.18;
    this.hitMarkerKill = enemy.hp <= 0;

    if (enemy.hp <= 0) {
      enemy.dyingTimer = enemy.isBossPart ? 0.01 : 0.36;
      const update = applyKillScore(this.score, this.combo, enemy.archetype);
      this.score = update.score;
      this.combo = update.combo;
      this.comboTimer = update.comboTimer;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        } catch {
          // ignore
        }
      }
      this.kills += 1;
      this.waveKills += 1;
      const isHeavy = enemy.archetype === 'frigate';
      this.hitstopTimer = Math.max(
        this.hitstopTimer,
        enemy.isBossPart || isHeavy ? 0.06 : enemy.archetype === 'corvette' ? 0.055 : 0.03
      );
      this.trauma = Math.min(
        1,
        this.trauma + (enemy.isBossPart ? 0.42 : isHeavy ? 0.36 : enemy.archetype === 'corvette' ? 0.28 : 0.16)
      );
      this.spawnExplosion(
        enemy.pos,
        enemy.isBossPart ? 1.8 : isHeavy ? 2.15 : enemy.archetype === 'corvette' ? 1.65 : 0.95
      );
      if (isHeavy) {
        this.pendingExplosions.push({
          pos: enemy.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10)),
          scale: 1.45,
          delay: 0.14,
        });
      }
      this.audio.playKillConfirm();

      if (enemy.isBossPart) {
        enemy.mesh.visible = false;
        const aliveTurrets = this.enemies.filter((e) => e.isBossPart && e.hp > 0).length;
        if (aliveTurrets === 0) {
          this.bossShieldActive = false;
          if (this.bossShieldMesh) this.bossShieldMesh.visible = false;
          this.waveBanner = '旗艦シールド解除！艦橋を破壊せよ！';
          this.waveBannerTimer = 3.0;
        }
      }
    } else {
      this.audio.playHit(isHeavy);
    }
  }

  private damageBossHull(amount: number): void {
    if (!this.bossGroup || this.bossShieldActive || this.bossHp <= 0) return;
    this.bossHp = Math.max(0, this.bossHp - amount);
    this.hitMarker = 0.16;
    this.hitMarkerKill = this.bossHp <= 0;
    this.audio.playHit(true);

    if (this.bossHp <= 0) {
      // Epic dreadnought chain detonation!
      this.score += 3500;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        try {
          localStorage.setItem(BEST_SCORE_KEY, String(this.bestScore));
        } catch {
          // ignore
        }
      }
      this.trauma = 0.85;
      this.hitstopTimer = 0.08;
      // Stagger chain detonations over ~0.75s so explosions sound massive without audio clipping
      for (let i = 0; i < 6; i++) {
        const expPos = this.bossPos.clone().add(
          new THREE.Vector3((Math.random() - 0.5) * 44, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 70)
        );
        if (i === 0) {
          this.spawnExplosion(expPos, 2.0);
        } else {
          this.pendingExplosions.push({ pos: expPos, scale: 1.7 + Math.random() * 0.5, delay: i * 0.14 });
        }
      }
      this.scene.remove(this.bossGroup);
      this.bossGroup = null;
      this.bossSpinPart = null;
      this.bossShieldMesh = null;
      if (this.bossCollider) {
        this.capitalColliders = this.capitalColliders.filter((c) => c !== this.bossCollider);
        this.bossCollider = null;
      }
      if (this.bossBeamMesh) {
        this.scene.remove(this.bossBeamMesh.group);
        this.bossBeamMesh = null;
      }
      this.bossBeamWarning = false;

      if (this.wave === CAMPAIGN_WAVES && !this.endless) {
        this.finishRun('victory');
      } else {
        this.startWave(this.wave + 1);
      }
    }
  }

  private hurtPlayer(rawDamage: number): void {
    if (this.mode !== 'playing' || this.defeatBeatTimer > 0) return;
    // Barrel-roll evasion grants full invulnerability frames with a cool deflection flash
    if (this.dodgeTimer > 0) {
      this.spawnSparkBurst(this.playerPos, 0x72f8ff, 4);
      return;
    }
    // Unlimited boost is purely for high-speed mobility; barrel-roll handles evasion damage immunity
    const res = applyDamageToPlayer(this.vitals, rawDamage, false);
    this.vitals = res.state;
    if (res.actualDamage > 0) {
      this.damageFlash = Math.min(1, this.damageFlash + 0.55);
      this.trauma = Math.min(1, this.trauma + 0.28);
      this.audio.playPlayerDamage();
    }
    if (res.dead) {
      this.spawnExplosion(this.playerPos, 1.9);
      this.defeatBeatTimer = 0.55;
      this.audio.setEngineIntensity(false, false);
    }
  }

  private finishRun(outcome: 'victory' | 'gameover'): void {
    this.mode = outcome;
    document.body.dataset.state = 'gameover';
    this.audio.setEngineIntensity(false, false);
    if (outcome === 'victory') this.audio.playVictory();
    else this.audio.playDefeat();

    const summary: RunSummary = {
      score: this.score,
      bestScore: this.bestScore,
      wave: this.wave,
      kills: this.kills,
      elapsedTime: this.elapsedTime,
      damageTaken: this.vitals.damageTaken,
      hullRemaining: Math.round(this.vitals.hull),
      bossHpRemainingRatio: this.bossGroup && this.bossMaxHp > 0 ? this.bossHp / this.bossMaxHp : 0,
    };
    this.callbacks.onRunEnd(outcome, summary);
    this.emitHud();
  }

  // Event handlers
  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (this.mode === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startNewGame(false);
      }
      return;
    }
    if (this.mode === 'playing' && this.launchCutsceneTimer > 0) {
      if (code === 'Space' || code === 'Enter' || code === 'Escape') {
        this.skipLaunchCutscene();
      }
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      if (!e.repeat && (this.mode === 'playing' || this.mode === 'paused')) {
        this.togglePause();
      }
      return;
    }
    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }
    if (code === 'KeyT' && !e.repeat) {
      this.toggleAutoTrack();
      return;
    }
    if (code === 'KeyR' && !e.repeat && (this.mode === 'playing' || this.mode === 'paused')) {
      this.startNewGame(false);
      return;
    }
    if (this.mode === 'playing') {
      if ((code === 'KeyE' || code === 'KeyF') && !e.repeat) {
        this.fireMissiles();
      }
      if ((code === 'KeyC' || code === 'KeyX' || code === 'ControlLeft') && !e.repeat) {
        this.triggerDodge();
      }
      // Double-tap A/D or ArrowLeft/ArrowRight triggers barrel-roll in that direction!
      if (
        !e.repeat &&
        (code === 'KeyA' || code === 'ArrowLeft' || code === 'KeyD' || code === 'ArrowRight')
      ) {
        const now = performance.now();
        const isLeft = code === 'KeyA' || code === 'ArrowLeft';
        const canon = isLeft ? 'L' : 'R';
        if (this.lastTapKeyCode === canon && now - this.lastTapKeyMs < 290) {
          this.triggerDodge(isLeft ? -1 : 1);
          this.lastTapKeyCode = '';
        } else {
          this.lastTapKeyCode = canon;
          this.lastTapKeyMs = now;
        }
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyQ') {
        this.boosting = true;
      }
    }
    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') {
      this.boosting = false;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.isTouchDevice && e.pointerType === 'touch') return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNormX = THREE.MathUtils.clamp((e.clientX - rect.left) / rect.width, 0.04, 0.96);
    this.pointerNormY = THREE.MathUtils.clamp((e.clientY - rect.top) / rect.height, 0.06, 0.94);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlock();
    if (this.mode !== 'playing') return;
    if (e.pointerType === 'touch') return;
    if (e.button === 2) {
      this.fireMissiles();
    } else {
      this.mouseFireDown = true;
      this.handlePointerMove(e);
    }
  }

  private handlePointerUp(): void {
    this.mouseFireDown = false;
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.mouseFireDown = false;
    this.touchFireDown = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.boosting = false;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    this.viewWidth = Math.max(1, rect.width || window.innerWidth);
    this.viewHeight = Math.max(1, rect.height || window.innerHeight);
    this.isTouchDevice =
      window.matchMedia?.('(pointer: coarse)').matches ||
      this.viewWidth <= 900;
    const dprCap = this.settings.quality === 'low' ? 1.0 : this.isTouchDevice ? 1.25 : 1.5;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
    this.camera.aspect = this.viewWidth / this.viewHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.viewWidth, this.viewHeight);
    if (this.composer) {
      this.composer.setSize(this.viewWidth, this.viewHeight);
    }
    this.emitHud();
  }

  // Loop scheduling with software-WebGL afterDraw pacing
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = clampDt(rawDt);

    if (this.mode !== 'paused') {
      this.worldTime += dt;
      this.updateScenery(dt);

      if (this.mode === 'title') {
        this.updateTitleCamera(dt);
      } else if (this.mode === 'playing') {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
        } else {
          this.updateGameplay(dt);
        }
        this.updateCameraRig(dt);
      } else {
        this.updateTitleCamera(dt);
      }

      this.updateParticles(dt);
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.2);
      this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);
    }

    this.renderer.render(this.scene, this.camera);

    // Throttle HUD React updates to ~12Hz for smooth frame pacing
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateScenery(dt: number): void {
    this.planetMesh.rotation.y += dt * 0.008;
    this.cloudMesh.rotation.y += dt * 0.013;
    this.starPoints.rotation.y += dt * 0.0025;
    this.mats.shieldDome.uniforms.uTime.value = this.worldTime;

    // Gentle drift for background capital ships
    this.alliedDreadnought.position.y = -52 + Math.sin(this.worldTime * 0.25) * 3.0;
    this.enemySceneryShip.position.y = 48 + Math.cos(this.worldTime * 0.21) * 3.4;

    // Ambient railgun exchange beams between dreadnoughts
    for (const b of this.ambientBeams) {
      if (b.timer > 0) {
        b.timer -= dt;
        b.group.visible = true;
        const pulse = 0.72 + Math.sin(this.worldTime * 38) * 0.28;
        orientBeamBetween(b.group, b.start, b.end, pulse * 1.45);
        if (Math.random() < 0.25) {
          this.spawnParticle(b.end, _v3.set((Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28, (Math.random() - 0.5) * 28), 0xffb355, 5.2, 9, 0.22);
        }
      } else {
        b.group.visible = false;
        b.cooldown -= dt;
        if (b.cooldown <= 0) {
          b.timer = b.duration;
          b.cooldown = b.interval;
        }
      }
    }

    // Sweeping ambient starfighters framing the orbital battle
    for (const af of this.ambientFighters) {
      af.phase += dt * af.speed;
      const nx = af.center.x + Math.cos(af.phase) * af.radiusX;
      const ny = af.center.y + Math.sin(af.phase * 2) * af.radiusY;
      const nz = af.center.z + Math.sin(af.phase) * af.radiusZ;
      _v1.set(
        af.center.x + Math.cos(af.phase + 0.1) * af.radiusX,
        af.center.y + Math.sin((af.phase + 0.1) * 2) * af.radiusY,
        af.center.z + Math.sin(af.phase + 0.1) * af.radiusZ
      );
      af.group.position.set(nx, ny, nz);
      af.group.lookAt(_v1);
      af.group.rotateY(Math.PI);
      af.group.rotateZ(Math.cos(af.phase) * 0.45);
    }
  }

  private updateTitleCamera(_dt: number): void {
    // Cinematic orbital flyover showcasing the chosen player fighter, white/cyan allied fleet,
    // crimson enemy warship, planet & ring!
    const t = this.worldTime * 0.14;
    const camX = -26 + Math.sin(t) * 20;
    const camY = 12.0 + Math.cos(t * 0.8) * 5.0;
    const camZ = 48 + Math.sin(t * 0.5) * 12;
    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(38, 12, -320);

    // Hero fighter preview hovering gracefully in the open right-center airspace so ship swaps show live!
    this.playerGroup.visible = true;
    const hoverX = camX + 10.5 + Math.sin(this.worldTime * 0.9) * 0.9;
    const hoverY = camY - 2.2 + Math.cos(this.worldTime * 1.1) * 0.55;
    const hoverZ = camZ - 16.5;
    this.playerGroup.position.set(hoverX, hoverY, hoverZ);
    this.playerGroup.rotation.set(
      0.08 + Math.sin(this.worldTime * 0.8) * 0.05,
      -0.65 + Math.sin(this.worldTime * 0.45) * 0.28,
      -0.18 + Math.cos(this.worldTime * 0.7) * 0.08
    );
    const fLen = 0.85 + Math.sin(this.worldTime * 32) * 0.14;
    for (const f of this.playerFlames) f.scale.set(1, 1, fLen);
    this.dustPoints.visible = false;
  }

  private updateLaunchCutscene(dt: number): void {
    this.launchCutsceneTimer = Math.max(0, this.launchCutsceneTimer - dt);
    const p = 1 - this.launchCutsceneTimer / this.launchCutsceneDuration;
    // Accelerating catapult curve straight out of the allied mothership hangar bay!
    const dist = Math.pow(p, 1.55) * 155;
    this.playerPos.copy(this.launchOrigin).addScaledVector(this.launchDir, dist);
    this.playerYaw = this.launchYaw;
    this.playerPitch = this.launchPitch;
    this.playerRoll = Math.sin(p * Math.PI) * 0.12;
    this.playerSpeed = 28 + p * 84;
    this.playerVel.copy(this.launchDir).multiplyScalar(this.playerSpeed);

    _euler.set(this.playerPitch, this.playerYaw, this.playerRoll, 'YXZ');
    this.playerGroup.position.copy(this.playerPos);
    this.playerGroup.quaternion.setFromEuler(_euler);
    this.playerGroup.visible = true;

    const flameScale = 1.25 + p * 1.45;
    for (const f of this.playerFlames) f.scale.set(1.1, 1.1, flameScale);
    for (const fl of this.playerFlares) fl.scale.setScalar(2.0 + p * 1.1);

    // Thruster launch sparks inside the bay
    if (Math.random() < 0.7) {
      _v3.copy(this.launchDir).multiplyScalar(-28);
      this.spawnParticle(this.playerPos, _v3, 0x72e8ff, 2.2, 1.2, 0.34);
    }

    // Keep background fleet battle & mothership alive during sortie!
    this.updateMothershipCombat(dt);

    if (this.launchCutsceneTimer <= 0) {
      this.spawnAlliedSquad();
      this.playerSpeed = 60;
      this.trauma = Math.min(1, this.trauma + 0.12);
      this.emitHud();
    }
  }

  private updateGameplay(dt: number): void {
    this.playerGroup.visible = this.defeatBeatTimer <= 0;
    this.dustPoints.visible = true;

    if (this.defeatBeatTimer > 0) {
      this.defeatBeatTimer -= dt;
      if (this.defeatBeatTimer <= 0) {
        this.finishRun('gameover');
      }
      return;
    }

    if (this.launchCutsceneTimer > 0) {
      this.updateLaunchCutscene(dt);
      return;
    }

    this.elapsedTime += dt;
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
    }

    // Combo decay
    const decayed = decayComboTimer(this.combo, this.comboTimer, dt);
    this.combo = decayed.combo;
    this.comboTimer = decayed.comboTimer;

    // Hull ghost trailing bar & ship-specific shield regen
    this.hullGhost = THREE.MathUtils.damp(this.hullGhost, this.vitals.hull, 3.2, dt);
    const prevShield = this.vitals.shield;
    this.vitals = stepPlayerShieldRegen(this.vitals, dt);
    if (this.vitals.shield > prevShield && this.currentShipSpec.shieldRegenRate !== 18) {
      const extra = ((this.currentShipSpec.shieldRegenRate - 18) / 18) * (this.vitals.shield - prevShield);
      this.vitals.shield = Math.max(0, Math.min(this.vitals.maxShield, this.vitals.shield + extra));
    }

    // Full 3D space flight input with sensitivity, invert pitch, & optional mouse steering
    const sens = this.settings.sensitivity;
    const pitchSign = this.settings.invertPitch ? -1 : 1;
    let yawInput = 0;
    let pitchInput = 0;
    let throttleDelta = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) yawInput += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) yawInput -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttleDelta += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttleDelta -= 1;

    // Mobile joystick steers yaw/pitch with smooth quadratic response curve
    if (this.isTouchDevice) {
      const mx = Math.sign(this.touchMoveX) * Math.pow(Math.abs(this.touchMoveX), 1.25);
      const my = Math.sign(this.touchMoveY) * Math.pow(Math.abs(this.touchMoveY), 1.25);
      yawInput -= mx * 1.25;
      pitchInput += my * 1.05 * pitchSign;
    } else if (this.settings.mouseSteering) {
      // Smooth non-linear pointer steering outside deadzone
      const offX = this.pointerNormX - 0.5;
      const offY = 0.46 - this.pointerNormY;
      if (Math.abs(offX) > 0.04) {
        const magX = Math.min(1, (Math.abs(offX) - 0.04) * 2.25);
        yawInput -= Math.sign(offX) * Math.pow(magX, 1.35) * 1.05;
      }
      if (Math.abs(offY) > 0.04) {
        const magY = Math.min(1, (Math.abs(offY) - 0.04) * 2.25);
        pitchInput += Math.sign(offY) * Math.pow(magY, 1.35) * 0.85 * pitchSign;
      }
    }

    // Boost & throttle speed (unlimited afterburner for continuous high-speed flight)
    const boostActive = this.boosting;
    this.boostEnergy = 100;
    this.audio.setEngineIntensity(true, boostActive);

    const targetSpeed = boostActive
      ? this.currentShipSpec.boostSpeed
      : throttleDelta > 0
        ? this.currentShipSpec.maxSpeed
        : throttleDelta < 0
          ? 22
          : Math.round(this.currentShipSpec.maxSpeed * 0.52);
    this.playerSpeed = THREE.MathUtils.damp(this.playerSpeed, targetSpeed, boostActive ? 6.8 : 5.2, dt);

    // Current ship forward vector for predictive auto-tracking
    _euler.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_euler).normalize();

    let targetYawRate = yawInput * 2.05 * sens * this.currentShipSpec.turnMult;
    let targetPitchRate = pitchInput * 1.65 * sens * this.currentShipSpec.turnMult;

    // High-Precision Predictive Auto-Tracking (iterative lead solver + sticky target lock)
    const trackParams = this.getAutoTrackParams();
    this.trackedHasLead = false;
    const manualStrength = Math.min(1, Math.hypot(yawInput, pitchInput));
    if (trackParams.active && this.enemies.length > 0) {
      let bestTarget: EnemyEntity | null = null;
      let bestScore = 0;
      for (const e of this.enemies) {
        if (e.dyingTimer > 0) continue;
        _v1.copy(e.pos).sub(this.playerPos);
        const dist = _v1.length();
        if (dist < 1 || dist > 560) continue;
        _v1.divideScalar(dist);
        const s = computeAutoTrackScore(
          _forward.dot(_v1),
          dist,
          e.isBossPart,
          e.id === this.trackedTargetId
        );
        if (s > bestScore) {
          bestScore = s;
          bestTarget = e;
        }
      }
      if (bestTarget) {
        if (bestTarget.id !== this.trackedTargetId) {
          // Softly ramp assist in when locking a new target so nose never jerks
          this.assistBlend *= 0.25;
        }
        this.trackedTargetId = bestTarget.id;
        const lead = computeIterativeLeadPoint(this.playerPos, bestTarget.pos, bestTarget.vel, 310);
        this.trackedLeadWorld.set(lead.x, lead.y, lead.z);
        this.trackedLeadDist = Math.round(bestTarget.pos.distanceTo(this.playerPos));
        this.trackedHasLead = true;

        // Smoothly yield to manual steering so player stays 100% in command
        const manualYield = 1 - Math.min(1, Math.max(0, manualStrength - 0.08) / 0.5);
        const targetBlend = manualYield * manualYield;
        this.assistBlend = THREE.MathUtils.damp(this.assistBlend, targetBlend, 4.2, dt);

        if (this.assistBlend > 0.01) {
          _v2.copy(this.trackedLeadWorld).sub(this.playerPos).normalize();
          const desiredYaw = Math.atan2(-_v2.x, -_v2.z);
          const desiredPitch = THREE.MathUtils.clamp(
            Math.asin(THREE.MathUtils.clamp(_v2.y, -0.96, 0.96)),
            -0.98,
            0.98
          );
          const dYaw = wrapAngleDelta(desiredYaw - this.playerYaw);
          const dPitch = desiredPitch - this.playerPitch;

          // Gentle deadzone (~2.3 deg) prevents jitter & over-correcting once lined up
          const yawErr = Math.abs(dYaw) < 0.04 ? 0 : dYaw - Math.sign(dYaw) * 0.04;
          const pitchErr = Math.abs(dPitch) < 0.04 ? 0 : dPitch - Math.sign(dPitch) * 0.04;

          const assistGain = this.assistBlend * trackParams.gain;
          targetYawRate += THREE.MathUtils.clamp(yawErr * assistGain, -trackParams.maxYaw, trackParams.maxYaw);
          targetPitchRate += THREE.MathUtils.clamp(pitchErr * assistGain, -trackParams.maxPitch, trackParams.maxPitch);
        }
      } else {
        this.trackedTargetId = -1;
        this.assistBlend = THREE.MathUtils.damp(this.assistBlend, 0, 6.0, dt);
      }
    } else {
      this.trackedTargetId = -1;
      this.assistBlend = THREE.MathUtils.damp(this.assistBlend, 0, 6.0, dt);
    }

    // Barrel-roll evasion timers & 360° roll spin + lateral burst velocity
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    let barrelRollAngle = 0;
    let dodgeLateralSpeed = 0;
    if (this.dodgeTimer > 0) {
      this.dodgeTimer = Math.max(0, this.dodgeTimer - dt);
      const t = 1 - this.dodgeTimer / this.dodgeDuration;
      // Snappy ease-in-out cubic 360° barrel roll spin
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      barrelRollAngle = -this.dodgeDir * eased * Math.PI * 2;
      // Bell-curve lateral evasion dash perpendicular to heading
      dodgeLateralSpeed = this.dodgeDir * Math.sin(t * Math.PI) * 145;
    }

    // Critically damped angular velocity for silky, overshoot-free game feel
    this.playerYawRate = THREE.MathUtils.damp(this.playerYawRate, targetYawRate, 8.8, dt);
    this.playerPitchRate = THREE.MathUtils.damp(this.playerPitchRate, targetPitchRate, 8.8, dt);

    this.playerYaw += this.playerYawRate * dt;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + this.playerPitchRate * dt, -1.08, 1.08);
    const targetRoll = THREE.MathUtils.clamp(this.playerYawRate * 0.36, -0.84, 0.84);
    this.playerRoll = THREE.MathUtils.damp(this.playerRoll, targetRoll, 9.0, dt);

    // Update ship transform with barrel-roll spin layered smoothly onto local Z
    _euler.set(this.playerPitch, this.playerYaw, this.playerRoll + barrelRollAngle, 'YXZ');
    this.playerGroup.quaternion.setFromEuler(_euler);

    // Move along ship's heading + lateral barrel-roll evade dash
    _euler.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_euler).normalize();
    _right.set(1, 0, 0).applyEuler(_euler).normalize();
    _up.set(0, 1, 0).applyEuler(_euler).normalize();

    this.playerVel.copy(_forward).multiplyScalar(this.playerSpeed);
    if (Math.abs(dodgeLateralSpeed) > 0.1) {
      this.playerVel.addScaledVector(_right, dodgeLateralSpeed);
      // Vivid cyan corkscrew wingtip contrail particles while spinning
      for (const side of [-1, 1]) {
        _v2
          .set(side * 2.6, -0.1, 0.8)
          .applyQuaternion(this.playerGroup.quaternion)
          .add(this.playerPos);
        _v3.copy(_forward).multiplyScalar(-22).addScaledVector(_right, -dodgeLateralSpeed * 0.14);
        this.spawnParticle(_v2, _v3, 0x7ef7ff, 1.35, -0.45, 0.34);
      }
    }
    this.playerPos.addScaledVector(this.playerVel, dt);

    // Giant capital ship OBB hull collisions (player bounces cleanly with sparks & hull damage)
    if (this.hullCollisionCooldown > 0) this.hullCollisionCooldown = Math.max(0, this.hullCollisionCooldown - dt);
    for (const c of this.capitalColliders) {
      _invQuat.copy(c.group.quaternion).invert();
      _localP0.copy(this.playerPos).sub(c.group.position).applyQuaternion(_invQuat);
      for (const box of c.boxes) {
        const res = pushoutFromLocalBox(_localP0, box, 2.8);
        if (res) {
          _v1.set(res.normal.x, res.normal.y, res.normal.z).applyQuaternion(c.group.quaternion).normalize();
          this.playerPos.addScaledVector(_v1, res.penetration + 0.8);
          // Deflect heading gently away from hull surface so ship never gets stuck
          const bounceDot = _forward.dot(_v1);
          if (bounceDot < 0) {
            const awayYaw = Math.atan2(-_v1.x, -_v1.z);
            this.playerYaw += wrapAngleDelta(awayYaw - this.playerYaw) * Math.min(1, dt * 8.5);
          }
          this.spawnSparkBurst(
            _v2.copy(this.playerPos).addScaledVector(_v1, -1.6),
            c.isFriendly ? 0x8ad8ff : 0xffaa44,
            this.settings.quality === 'low' ? 4 : 8
          );
          if (this.hullCollisionCooldown <= 0) {
            this.hullCollisionCooldown = 0.5;
            this.trauma = Math.min(1, this.trauma + (c.isFriendly ? 0.24 : 0.42));
            this.audio.playHit(true);
            this.hurtPlayer(c.isFriendly ? 8 : 16);
          }
          _localP0.copy(this.playerPos).sub(c.group.position).applyQuaternion(_invQuat);
        }
      }
    }

    const clamped = clampInsideArena(this.playerPos, ARENA_CENTER, ARENA_RADIUS);
    if (
      clamped.x !== this.playerPos.x ||
      clamped.y !== this.playerPos.y ||
      clamped.z !== this.playerPos.z
    ) {
      // Gently steer back toward center when brushing orbital perimeter
      this.playerPos.set(clamped.x, clamped.y, clamped.z);
      const backYaw = Math.atan2(-(ARENA_CENTER.x - this.playerPos.x), -(ARENA_CENTER.z - this.playerPos.z));
      this.playerYaw += wrapAngleDelta(backYaw - this.playerYaw) * dt * 2.4;
    }
    this.playerGroup.position.copy(this.playerPos);

    // Wrap 3D star-dust around player for effortless sense of speed & vast 3D depth
    const halfX = 120;
    const halfY = 75;
    const halfZ = 120;
    const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      let dx = this.dustPositions[i * 3] - this.playerPos.x;
      let dy = this.dustPositions[i * 3 + 1] - this.playerPos.y;
      let dz = this.dustPositions[i * 3 + 2] - this.playerPos.z;
      if (dx > halfX) dx -= halfX * 2;
      else if (dx < -halfX) dx += halfX * 2;
      if (dy > halfY) dy -= halfY * 2;
      else if (dy < -halfY) dy += halfY * 2;
      if (dz > halfZ) dz -= halfZ * 2;
      else if (dz < -halfZ) dz += halfZ * 2;
      this.dustPositions[i * 3] = this.playerPos.x + dx;
      this.dustPositions[i * 3 + 1] = this.playerPos.y + dy;
      this.dustPositions[i * 3 + 2] = this.playerPos.z + dz;
    }
    posAttr.needsUpdate = true;

    // Thruster flame animation
    const flameLen = (boostActive ? 2.25 : 1.0 + (this.playerSpeed - 48) * 0.012) + Math.sin(this.worldTime * 42) * 0.16;
    for (const f of this.playerFlames) f.scale.set(boostActive ? 1.28 : 1, boostActive ? 1.28 : 1, Math.max(0.65, flameLen));
    for (const fl of this.playerFlares) fl.scale.setScalar(boostActive ? 2.6 : 1.55);

    // Wingtip contrail glow motes trailing behind true 3D wings
    const trailChance = this.settings.quality === 'low' ? 0.16 : 0.35;
    if (boostActive || Math.random() < trailChance) {
      _v3.copy(_forward).multiplyScalar(-24);
      for (const side of [-1, 1]) {
        _v2
          .copy(this.playerPos)
          .addScaledVector(_right, side * 2.4)
          .addScaledVector(_up, -0.05)
          .addScaledVector(_forward, -1.9);
        this.spawnParticle(_v2, _v3, boostActive ? 0x99ecff : 0x5eaee8, boostActive ? 1.2 : 0.72, -0.35, 0.22);
      }
    }

    // Weapons firing
    this.fireCooldown -= dt;
    const wantsFire =
      this.mouseFireDown ||
      this.touchFireDown ||
      this.keys.has('Space') ||
      (this.autoFire && this.enemies.some((e) => e.dyingTimer <= 0));
    if (wantsFire && this.fireCooldown <= 0) {
      this.firePlayerCannons();
      this.fireCooldown = this.currentShipSpec.fireInterval;
    }

    // Missile recharge
    if (this.missileCount < this.maxMissiles) {
      this.missileRecharge += dt * 0.28;
      if (this.missileRecharge >= 1) {
        this.missileRecharge = 0;
        this.missileCount += 1;
      }
    } else {
      this.missileRecharge = 0;
    }

    // Auto lock-on tracking for targets inside reticle cone
    this.updateLockOns();

    // Wave spawning & progression
    const cfg = getWaveConfig(this.wave);
    const activeNonBoss = this.enemies.filter((e) => !e.isBossPart && e.dyingTimer <= 0).length;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && activeNonBoss < cfg.maxConcurrent) {
      const arch = pickEnemyArchetype(cfg, Math.random());
      this.spawnEnemy(arch, cfg.enemyHpScale);
      this.spawnTimer = cfg.spawnInterval;
    }

    if (!cfg.hasBoss && this.waveKills >= this.waveTarget) {
      this.startWave(this.wave + 1);
    }

    // Step staggered boss chain explosions smoothly
    for (let i = this.pendingExplosions.length - 1; i >= 0; i--) {
      this.pendingExplosions[i].delay -= dt;
      if (this.pendingExplosions[i].delay <= 0) {
        const exp = this.pendingExplosions[i];
        this.spawnExplosion(exp.pos, exp.scale);
        this.pendingExplosions.splice(i, 1);
      }
    }

    // Update Boss motion, rotation & dodgeable superlaser telegraph
    this.updateBoss(dt);

    // Update enemies with attack token pool
    this.updateEnemies(dt, cfg.speedScale, cfg.attackTokenLimit);

    // Update active allied wingmen squad fighting beside the player!
    this.updateAllies(dt);

    // Our allied mothership actively joins the battle with heavy cyan turbolasers!
    this.updateMothershipCombat(dt);

    // Update projectiles & collisions
    this.updateProjectiles(dt);
  }

  private updateMothershipCombat(dt: number): void {
    const liveEnemies = this.enemies.filter((e) => e.dyingTimer <= 0);
    if (liveEnemies.length === 0 && !this.bossGroup) {
      if (this.alliedBeamMesh) this.alliedBeamMesh.group.visible = false;
      return;
    }

    // 1. Allied Mothership dorsal battery plasma salvos every ~1.35s
    this.mothershipSalvoTimer -= dt;
    if (this.mothershipSalvoTimer <= 0 && liveEnemies.length > 0) {
      this.mothershipSalvoTimer = 1.2 + Math.random() * 0.5;
      // Pick closest live enemy to mothership within range
      let best: EnemyEntity | null = null;
      let bestDist = 640;
      for (const e of liveEnemies) {
        const d = e.pos.distanceTo(this.alliedDreadnought.position);
        if (d < bestDist) {
          bestDist = d;
          best = e;
        }
      }
      if (best) {
        const p = this.getProjectileSlot();
        if (p) {
          p.active = true;
          p.isPlayer = false;
          p.isAlly = true;
          p.isMissile = false;
          p.mesh.geometry = this.playerBoltGeo;
          p.mesh.material = this.playerBoltMat;
          p.mesh.visible = true;
          _v1.set((Math.random() - 0.5) * 16, 14, 15 + Math.random() * 25).applyMatrix4(this.alliedDreadnought.matrixWorld);
          p.pos.copy(_v1);
          p.prevPos.copy(_v1);
          p.vel.copy(best.pos).sub(_v1).normalize().multiplyScalar(285);
          p.mesh.position.copy(_v1);
          p.mesh.lookAt(best.pos);
          p.damage = 16;
          p.life = 2.6;
          p.radius = 1.65;
          p.targetId = -1;
        }
      }
    }

    // 2. Allied Mothership main cyan railgun broadside lance!
    if (!this.alliedBeamMesh) return;
    if (this.alliedBeamTimer > 0) {
      this.alliedBeamTimer -= dt;
      this.alliedBeamMesh.group.visible = true;
      _v1.set(0, 2, 72).applyMatrix4(this.alliedDreadnought.matrixWorld);
      const tgt = this.enemies.find((e) => e.id === this.alliedBeamTargetId && e.dyingTimer <= 0);
      if (tgt) {
        this.alliedBeamTargetPos.copy(tgt.pos);
      } else if (this.bossGroup && !this.bossShieldActive) {
        this.alliedBeamTargetPos.copy(this.bossPos);
      }
      const pulse = 0.8 + Math.sin(this.worldTime * 34) * 0.25;
      orientBeamBetween(this.alliedBeamMesh.group, _v1, this.alliedBeamTargetPos, pulse * 1.9);
      if (Math.random() < 0.3) {
        this.spawnParticle(
          this.alliedBeamTargetPos,
          _v3.set((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24),
          0x66dcff,
          4.2,
          5,
          0.22
        );
      }
      if (this.alliedBeamTimer <= 0) {
        this.alliedBeamMesh.group.visible = false;
        // Apply supportive heavy beam hit (moderate so player stays the ace!)
        if (tgt) {
          this.damageEnemy(tgt, tgt.isBossPart ? 36 : 48, true);
        } else if (this.bossGroup && !this.bossShieldActive) {
          this.damageBossHull(55);
        }
      }
    } else {
      this.alliedBeamMesh.group.visible = false;
      this.alliedBeamCooldown -= dt;
      if (this.alliedBeamCooldown <= 0) {
        this.alliedBeamCooldown = 4.6 + Math.random() * 1.4;
        const target = liveEnemies.find((e) => e.archetype === 'frigate')
          ?? liveEnemies.find((e) => e.archetype === 'corvette')
          ?? liveEnemies.find((e) => e.isBossPart)
          ?? liveEnemies[0];
        if (target) {
          this.alliedBeamTargetId = target.id;
          this.alliedBeamTargetPos.copy(target.pos);
          this.alliedBeamTimer = 0.95;
        } else if (this.bossGroup && !this.bossShieldActive) {
          this.alliedBeamTargetId = -1;
          this.alliedBeamTargetPos.copy(this.bossPos);
          this.alliedBeamTimer = 0.95;
        }
      }
    }
  }

  private updateAllies(dt: number): void {
    const liveEnemies = this.enemies.filter((e) => e.dyingTimer <= 0);
    _euler.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_euler).normalize();
    _right.set(1, 0, 0).applyEuler(_euler).normalize();
    _up.set(0, 1, 0).applyEuler(_euler).normalize();

    for (let i = 0; i < this.allies.length; i++) {
      const a = this.allies[i];
      a.phase += dt;
      a.fireCooldown -= dt;

      // Pick or maintain a live enemy target spread across wingmen
      let target = liveEnemies.find((e) => e.id === a.targetId) ?? null;
      if (!target && liveEnemies.length > 0) {
        target = liveEnemies[(i + Math.floor(this.worldTime * 0.5)) % liveEnemies.length];
        a.targetId = target.id;
      }

      if (target) {
        // Swoop into a flanking intercept vector around the target while keeping dramatic speed
        const orbitAngle = a.phase * 0.9 * a.orbitSign + i * 1.6;
        const flankR = 52 + Math.sin(a.phase * 1.3) * 18;
        _v1.set(
          target.pos.x + Math.cos(orbitAngle) * flankR,
          target.pos.y + Math.sin(a.phase * 1.1) * 20,
          target.pos.z + Math.sin(orbitAngle) * flankR
        );
        // Gently leash back toward player if they stray too far
        if (_v1.distanceTo(this.playerPos) > 420) {
          _v1.lerp(this.playerPos, 0.45);
        }
      } else {
        // Crisp escort formation around the player when sky is clear
        _v1
          .copy(this.playerPos)
          .addScaledVector(_right, a.formationOffset.x + Math.sin(a.phase * 0.8) * 10)
          .addScaledVector(_up, a.formationOffset.y + Math.cos(a.phase * 0.9) * 6)
          .addScaledVector(_forward, -a.formationOffset.z);
      }

      _v2.copy(_v1).sub(a.pos);
      const desiredSpeed = target ? 74 : 58;
      if (_v2.lengthSq() > 1) {
        _v2.normalize().multiplyScalar(desiredSpeed);
      }
      a.vel.lerp(_v2, Math.min(1, dt * 2.4));
      a.pos.addScaledVector(a.vel, dt);

      const clamped = clampInsideArena(a.pos, ARENA_CENTER, ARENA_RADIUS * 0.95);
      a.pos.set(clamped.x, clamped.y, clamped.z);

      // Avoid giant capital ship hulls smoothly
      for (const c of this.capitalColliders) {
        _invQuat.copy(c.group.quaternion).invert();
        _localP0.copy(a.pos).sub(c.group.position).applyQuaternion(_invQuat);
        for (const box of c.boxes) {
          const res = pushoutFromLocalBox(_localP0, box, 6);
          if (res) {
            _v3.set(res.normal.x, res.normal.y, res.normal.z).applyQuaternion(c.group.quaternion).normalize();
            a.pos.addScaledVector(_v3, res.penetration + 1.2);
            _localP0.copy(a.pos).sub(c.group.position).applyQuaternion(_invQuat);
          }
        }
      }

      a.mesh.position.copy(a.pos);
      _v3.copy(a.pos).add(a.vel);
      a.mesh.lookAt(_v3);
      // Forward axis of buildPlayerFighter is -Z, so rotate Y by PI
      a.mesh.rotateY(Math.PI);
      a.mesh.rotateZ(THREE.MathUtils.clamp(-a.vel.x * 0.012, -0.7, 0.7));

      const fLen = 1.0 + Math.sin(this.worldTime * 36 + i) * 0.16;
      for (const f of a.flames) f.scale.set(1, 1, fLen);

      // Fire real plasma bolts at enemy targets within range!
      if (target && a.fireCooldown <= 0) {
        const dist = a.pos.distanceTo(target.pos);
        if (dist < 280 && dist > 16) {
          const lead = computeIterativeLeadPoint(a.pos, target.pos, target.vel, 275);
          _v4.set(lead.x, lead.y, lead.z);
          this.fireAllyProjectile(a, _v4);
          a.fireCooldown = 0.72 + Math.random() * 0.55;
        }
      }
    }
  }

  private updateLockOns(): void {
    const nextLocks: number[] = [];
    for (const e of this.enemies) {
      if (e.dyingTimer > 0) continue;
      _proj.copy(e.pos).project(this.camera);
      if (!isProjectedInFront(_proj.z)) continue;
      const sx = _proj.x * 0.5 + 0.5;
      const sy = -_proj.y * 0.5 + 0.5;
      const dist2D = Math.hypot(sx - this.pointerNormX, sy - this.pointerNormY);
      if (dist2D < 0.2) {
        nextLocks.push(e.id);
        if (nextLocks.length >= this.maxMissiles) break;
      }
    }
    if (nextLocks.length > this.lockedTargetIds.length && this.missileCount > 0) {
      this.audio.playLockChime();
    }
    this.lockedTargetIds = nextLocks;
  }

  private updateBoss(dt: number): void {
    if (!this.bossGroup) {
      this.bossBeamWarning = false;
      return;
    }

    // Distinct floating motion & menacing spin for all 6 boss archetypes
    const moveFreq = this.bossVariant === 'prism' ? 0.22 : this.bossVariant === 'carrier' ? 0.12 : 0.16;
    const moveAmp = this.bossVariant === 'carrier' ? 56 : this.bossVariant === 'pyramid' ? 60 : 72;
    this.bossPos.x = 45 + Math.sin(this.worldTime * moveFreq) * moveAmp;
    this.bossPos.y =
      22 +
      Math.cos(this.worldTime * (this.bossVariant === 'pyramid' ? 0.3 : 0.22)) *
        (this.bossVariant === 'pyramid' ? 28 : 18);
    this.bossGroup.position.copy(this.bossPos);

    if (this.bossSpinPart) {
      if (this.bossVariant === 'ring') {
        this.bossSpinPart.rotation.z += dt * 0.22;
      } else if (this.bossVariant === 'prism') {
        this.bossSpinPart.rotation.z -= dt * 0.28;
      } else if (this.bossVariant === 'pyramid') {
        this.bossSpinPart.rotation.y += dt * 0.36;
      } else if (this.bossVariant === 'carrier') {
        this.bossSpinPart.rotation.y += dt * 0.85;
      } else if (this.bossVariant === 'sphere') {
        this.bossSpinPart.rotation.z += dt * 0.08;
        this.bossSpinPart.rotation.y += dt * 0.16;
      }
    }

    // Assault Carrier periodically deploys escorts from its twin flight decks
    if (this.bossVariant === 'carrier' && this.bossHp > 0) {
      this.bossCarrierSpawnTimer -= dt;
      if (this.bossCarrierSpawnTimer <= 0) {
        this.bossCarrierSpawnTimer = 10.5;
        const escortCount = this.enemies.filter((e) => !e.isBossPart && e.dyingTimer <= 0).length;
        if (escortCount < 5) {
          const cfg = getWaveConfig(this.wave);
          for (const side of [-1, 1]) {
            this.spawnEnemy(
              side > 0 ? 'drone' : 'interceptor',
              cfg.enemyHpScale,
              this.bossPos.x + side * 34,
              this.bossPos.y - 2,
              this.bossPos.z + 52
            );
          }
        }
      }
    }

    // Boss main crimson superlaser: MUCH less frequent, clear telegraph, and LOCKED ray so players can dodge!
    this.bossBeamCooldown -= dt;
    this.bossBeamWarning = false;

    if (this.bossBeamMesh) {
      // Emitter world origin depends on boss silhouette
      if (this.bossVariant === 'sphere') {
        this.bossBeamOrigin.set(0, 15, 50).applyMatrix4(this.bossGroup.matrixWorld);
      } else if (this.bossVariant === 'ring') {
        this.bossBeamOrigin.set(0, 0, 18).applyMatrix4(this.bossGroup.matrixWorld);
      } else if (this.bossVariant === 'pyramid') {
        this.bossBeamOrigin.set(0, -6, 44).applyMatrix4(this.bossGroup.matrixWorld);
      } else if (this.bossVariant === 'carrier') {
        this.bossBeamOrigin.set(0, 2, 54).applyMatrix4(this.bossGroup.matrixWorld);
      } else if (this.bossVariant === 'prism') {
        this.bossBeamOrigin.set(0, 0, 32).applyMatrix4(this.bossGroup.matrixWorld);
      } else {
        this.bossBeamOrigin.set(0, 2, 74).applyMatrix4(this.bossGroup.matrixWorld);
      }

      if (this.bossBeamCooldown <= 1.55 && this.bossBeamCooldown > 0) {
        this.bossBeamWarning = true;
        this.bossBeamMesh.group.visible = true;
        // Track gently early in telegraph, then LOCK the ray 0.55s before firing so strafing/rolling ALWAYS escapes!
        if (this.bossBeamCooldown > 0.55) {
          this.bossBeamLockedTarget.copy(this.playerPos);
        }
        _v2.copy(this.bossBeamLockedTarget).sub(this.bossBeamOrigin).normalize().multiplyScalar(680).add(this.bossBeamOrigin);
        const blink = this.bossBeamCooldown <= 0.55 ? 0.42 + Math.sin(this.worldTime * 42) * 0.16 : 0.2;
        orientBeamBetween(this.bossBeamMesh.group, this.bossBeamOrigin, _v2, blink);
        if (Math.random() < 0.08) this.audio.playTelegraph();
      } else if (this.bossBeamCooldown <= 0) {
        if (this.bossBeamTimer <= 0) {
          this.bossBeamTimer = 1.1;
          this.audio.playExplosion(1.0);
        }
        this.bossBeamTimer -= dt;
        // Fires straight down the LOCKED ray (never tracks player mid-beam!)
        _v2.copy(this.bossBeamLockedTarget).sub(this.bossBeamOrigin).normalize().multiplyScalar(680).add(this.bossBeamOrigin);
        orientBeamBetween(this.bossBeamMesh.group, this.bossBeamOrigin, _v2, 1.55);
        // True segment distance hit check (easy & fair to dodge laterally or with barrel roll!)
        const distSq = segmentSphereDistanceSq(this.bossBeamOrigin, _v2, this.playerPos);
        if (distSq < 4.2 * 4.2) {
          this.hurtPlayer(28 * dt);
        }
        if (this.bossBeamTimer <= 0) {
          this.bossBeamMesh.group.visible = false;
          this.bossBeamCooldown = 13.5 + Math.random() * 2.5;
        }
      } else {
        this.bossBeamMesh.group.visible = false;
      }
    }
  }

  private updateEnemies(dt: number, speedScale: number, attackTokenLimit: number): void {
    let activeAttackers = 0;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.age += dt;

      if (e.dyingTimer > 0) {
        e.dyingTimer -= dt;
        e.mesh.rotation.x += dt * 7;
        e.mesh.rotation.z += dt * 9;
        e.mesh.position.addScaledVector(e.vel, dt * 0.4);
        e.mesh.scale.multiplyScalar(Math.max(0.1, 1 - dt * 2.5));
        if (e.dyingTimer <= 0) {
          if (!e.isBossPart) this.scene.remove(e.mesh);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash -= dt;

      if (e.isBossPart && this.bossGroup && e.localOffset) {
        // Rotate turret offset with boss orientation (and spin part for Ring Citadel / Prism Core!)
        if (e.turretOnSpinPart && this.bossSpinPart) {
          e.pos.copy(e.localOffset).applyQuaternion(this.bossSpinPart.quaternion).applyQuaternion(this.bossGroup.quaternion).add(this.bossPos);
        } else {
          e.pos.copy(e.localOffset).applyQuaternion(this.bossGroup.quaternion).add(this.bossPos);
        }
        if (e.coreMat) {
          e.coreMat.color.setHex(e.hitFlash > 0 ? 0xffffff : e.telegraphTimer > 0 ? 0xff2233 : 0xff6b38);
        }
        if (e.turretFlare) {
          e.turretFlare.scale.setScalar(e.telegraphTimer > 0 ? 11.5 : 7.5 + Math.sin(this.worldTime * 8) * 1.1);
        }
        e.fireCooldown -= dt;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.telegraphTimer <= 0) {
            this.fireEnemyProjectile(e.pos, this.playerPos, 66, 13);
            e.fireCooldown = 3.6 + Math.random() * 1.6;
          }
        } else if (e.fireCooldown <= 0 && activeAttackers < attackTokenLimit) {
          activeAttackers += 1;
          e.telegraphTimer = 0.68;
          this.audio.playTelegraph();
        }
        continue;
      }

      // 3 genuinely distinct 3D enemy movement & behavior policies relative to player
      if (e.archetype === 'interceptor') {
        // Agile 3D flanker orbiting dynamically across wider airspace around the player
        const angle = e.age * 0.58 * e.orbitSign + e.phase;
        const orbitR = 78 + Math.sin(e.age * 0.72 + e.phase) * 28;
        const targetX = this.playerPos.x + Math.cos(angle) * orbitR;
        const targetY = this.playerPos.y + Math.sin(e.age * 1.0 + e.phase) * 28;
        const targetZ = this.playerPos.z + Math.sin(angle) * orbitR;
        e.vel.x = THREE.MathUtils.damp(e.vel.x, (targetX - e.pos.x) * 1.45 * speedScale, 3.6, dt);
        e.vel.y = THREE.MathUtils.damp(e.vel.y, (targetY - e.pos.y) * 1.45 * speedScale, 3.6, dt);
        e.vel.z = THREE.MathUtils.damp(e.vel.z, (targetZ - e.pos.z) * 1.45 * speedScale, 3.6, dt);
        e.pos.addScaledVector(e.vel, dt);
        const clamped = clampInsideArena(e.pos, ARENA_CENTER, ARENA_RADIUS);
        e.pos.set(clamped.x, clamped.y, clamped.z);
        e.mesh.position.copy(e.pos);
        e.mesh.lookAt(this.playerPos);
        e.mesh.rotateZ(THREE.MathUtils.clamp(-e.vel.x * 0.018, -0.75, 0.75));
      } else if (e.archetype === 'frigate') {
        // Large escort warship holding commanding broadside orbit
        const angle = e.age * 0.14 * e.orbitSign + e.phase;
        const holdR = 205;
        const holdX = this.playerPos.x * 0.5 + ARENA_CENTER.x * 0.5 + Math.cos(angle) * holdR;
        const holdY = this.playerPos.y * 0.5 + ARENA_CENTER.y * 0.5 + 22 + Math.sin(e.age * 0.24 + e.phase) * 34;
        const holdZ = this.playerPos.z * 0.5 + ARENA_CENTER.z * 0.5 + Math.sin(angle) * holdR;
        e.vel.x = THREE.MathUtils.damp(e.vel.x, (holdX - e.pos.x) * 0.65, 2.2, dt);
        e.vel.y = THREE.MathUtils.damp(e.vel.y, (holdY - e.pos.y) * 0.65, 2.2, dt);
        e.vel.z = THREE.MathUtils.damp(e.vel.z, (holdZ - e.pos.z) * 0.65, 2.2, dt);
        e.pos.addScaledVector(e.vel, dt);
        e.mesh.position.copy(e.pos);
        e.mesh.lookAt(this.playerPos);
      } else if (e.archetype === 'corvette') {
        // Heavy gunship holding wide midrange around the player's combat sector
        const angle = e.age * 0.22 * e.orbitSign + e.phase;
        const holdR = 155;
        const holdX = this.playerPos.x * 0.6 + ARENA_CENTER.x * 0.4 + Math.cos(angle) * holdR;
        const holdY = this.playerPos.y * 0.6 + ARENA_CENTER.y * 0.4 + 14 + Math.sin(e.age * 0.36 + e.phase) * 32;
        const holdZ = this.playerPos.z * 0.6 + ARENA_CENTER.z * 0.4 + Math.sin(angle) * holdR;
        e.vel.x = THREE.MathUtils.damp(e.vel.x, (holdX - e.pos.x) * 0.85, 2.8, dt);
        e.vel.y = THREE.MathUtils.damp(e.vel.y, (holdY - e.pos.y) * 0.85, 2.8, dt);
        e.vel.z = THREE.MathUtils.damp(e.vel.z, (holdZ - e.pos.z) * 0.85, 2.8, dt);
        e.pos.addScaledVector(e.vel, dt);
        e.mesh.position.copy(e.pos);
        e.mesh.lookAt(this.playerPos);
      } else {
        // Assault drone: glides in, then charges sharply toward the player in 3D!
        const charging = e.age > 1.3;
        _v1.copy(this.playerPos).sub(e.pos).normalize();
        if (charging) {
          _v1.multiplyScalar(58 * speedScale);
          e.vel.lerp(_v1, dt * 2.5);
        } else {
          _v1.multiplyScalar(36 * speedScale);
          e.vel.lerp(_v1, dt * 1.4);
          e.vel.x += Math.sin(e.age * 3 + e.phase) * 18 * dt;
          e.vel.y += Math.cos(e.age * 2.4 + e.phase) * 14 * dt;
        }
        e.pos.addScaledVector(e.vel, dt);
        const clamped = clampInsideArena(e.pos, ARENA_CENTER, ARENA_RADIUS * 1.05);
        e.pos.set(clamped.x, clamped.y, clamped.z);
        e.mesh.position.copy(e.pos);
        e.mesh.lookAt(this.playerPos);
        e.mesh.rotateZ(e.age * 4);

        if (e.pos.distanceTo(this.playerPos) < 4.9) {
          this.hurtPlayer(16);
          this.spawnExplosion(e.pos, 0.9);
          this.scene.remove(e.mesh);
          this.enemies.splice(i, 1);
          continue;
        }
      }

      // Keep enemies smoothly outside giant capital ship hulls
      for (const c of this.capitalColliders) {
        _invQuat.copy(c.group.quaternion).invert();
        _localP0.copy(e.pos).sub(c.group.position).applyQuaternion(_invQuat);
        for (const box of c.boxes) {
          const res = pushoutFromLocalBox(_localP0, box, e.radius + 1.5);
          if (res) {
            _v1.set(res.normal.x, res.normal.y, res.normal.z).applyQuaternion(c.group.quaternion).normalize();
            e.pos.addScaledVector(_v1, res.penetration + 0.4);
            e.mesh.position.copy(e.pos);
            _localP0.copy(e.pos).sub(c.group.position).applyQuaternion(_invQuat);
          }
        }
      }

      // Enemy telegraphing & firing via attack token pool
      if (e.archetype !== 'drone') {
        const distToPlayer = e.pos.distanceTo(this.playerPos);
        e.fireCooldown -= dt;
        if (e.telegraphTimer > 0) {
          e.telegraphTimer -= dt;
          if (e.chargeGlow) {
            const denom = e.archetype === 'frigate' ? 0.78 : 0.5;
            const chargeRatio = Math.min(1, 1 - e.telegraphTimer / denom);
            const baseScale = e.archetype === 'frigate' ? 2.8 : 1.2;
            const boostScale = e.archetype === 'frigate' ? 14.0 : 7.0;
            e.chargeGlow.scale.setScalar(baseScale + chargeRatio * boostScale);
          }
          if (e.telegraphTimer <= 0) {
            if (e.chargeGlow) e.chargeGlow.scale.setScalar(0.1);
            if (e.archetype === 'frigate') {
              // 3-shot crimson broadside salvo
              for (const ox of [-9, 0, 9]) {
                _v2.copy(this.playerPos).add(_v3.set(ox, Math.abs(ox) * 0.12, 0));
                this.fireEnemyProjectile(e.pos, _v2, 80, 14);
              }
              e.fireCooldown = 3.8 + Math.random() * 1.4;
            } else if (e.archetype === 'corvette') {
              this.fireEnemyProjectile(e.pos, this.playerPos, 88, 16);
              _v2.copy(this.playerPos).add(_v3.set(4, 1, 0));
              this.fireEnemyProjectile(e.pos, _v2, 88, 12);
              e.fireCooldown = 3.0 + Math.random() * 1.4;
            } else {
              this.fireEnemyProjectile(e.pos, this.playerPos, 82, 10);
              e.fireCooldown = 2.4 + Math.random() * 1.5;
            }
          }
        } else if (e.fireCooldown <= 0 && activeAttackers < attackTokenLimit && distToPlayer < 400 && distToPlayer > 14) {
          activeAttackers += 1;
          e.telegraphTimer = e.archetype === 'frigate' ? 0.78 : e.archetype === 'corvette' ? 0.55 : 0.32;
          if (e.archetype === 'frigate' || e.archetype === 'corvette') this.audio.playTelegraph();
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      p.prevPos.copy(p.pos);

      // Homing missile guidance
      if (p.isMissile && p.targetId >= 0) {
        const tgt = this.enemies.find((e) => e.id === p.targetId && e.dyingTimer <= 0);
        if (tgt) {
          _v1.copy(tgt.pos).sub(p.pos).normalize().multiplyScalar(192);
          p.vel.lerp(_v1, dt * 8.5);
          _v2.copy(p.pos).add(p.vel);
          p.mesh.lookAt(_v2);
        }
        if (Math.random() < 0.72) {
          _v3.copy(p.vel).normalize().multiplyScalar(-12);
          this.spawnParticle(p.pos, _v3, 0xffe4aa, 1.35, 2.2, 0.25);
        }
      }

      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      if (p.isPlayer || p.isAlly) {
        let hitSomething = false;
        for (const e of this.enemies) {
          if (e.dyingTimer > 0) continue;
          if (segmentHitsSphere(p.prevPos, p.pos, e.pos, e.radius + p.radius)) {
            this.damageEnemy(e, p.damage, p.isMissile);
            this.spawnSparkBurst(
              p.pos,
              p.isMissile ? 0xffbb55 : p.isAlly ? 0x66ffcf : 0x99eeff,
              p.isMissile ? 10 : p.isAlly ? 4 : 5
            );
            hitSomething = true;
            break;
          }
        }
        if (!hitSomething) {
          // Accurate OBB hull collisions against all giant capital ships (including Boss Dreadnought!)
          for (const c of this.capitalColliders) {
            _invQuat.copy(c.group.quaternion).invert();
            _localP0.copy(p.prevPos).sub(c.group.position).applyQuaternion(_invQuat);
            _localP1.copy(p.pos).sub(c.group.position).applyQuaternion(_invQuat);
            for (const box of c.boxes) {
              const hitT = segmentHitsLocalBox(_localP0, _localP1, box, p.radius);
              if (hitT !== null) {
                _v2.copy(p.prevPos).lerp(p.pos, hitT);
                if (c.isBoss) {
                  if (!this.bossShieldActive) {
                    // Balanced hull armor factor so breaking the shield starts an epic final push!
                    const bossDmg = p.isMissile ? p.damage * 0.68 : p.damage * 0.85;
                    this.damageBossHull(bossDmg);
                    this.spawnSparkBurst(_v2, 0xffaa44, p.isMissile ? 10 : 6);
                  } else {
                    // Shield absorbs hull hit with crimson deflection burst
                    this.spawnSparkBurst(_v2, 0xff5a46, 6);
                  }
                } else {
                  this.spawnSparkBurst(_v2, c.isFriendly ? 0x7fd8ff : 0xffaa44, 5);
                }
                hitSomething = true;
                break;
              }
            }
            if (hitSomething) break;
          }
        }
        if (hitSomething) {
          p.active = false;
          p.mesh.visible = false;
        }
      } else {
        let hitSomething = false;
        if (segmentHitsSphere(p.prevPos, p.pos, this.playerPos, 2.4 + p.radius)) {
          this.hurtPlayer(p.damage);
          this.spawnSparkBurst(p.pos, 0xff9444, 7);
          hitSomething = true;
        } else {
          // Friendly capital ships physically shield the player from incoming enemy bolts
          for (const c of this.capitalColliders) {
            if (!c.isFriendly) continue;
            _invQuat.copy(c.group.quaternion).invert();
            _localP0.copy(p.prevPos).sub(c.group.position).applyQuaternion(_invQuat);
            _localP1.copy(p.pos).sub(c.group.position).applyQuaternion(_invQuat);
            for (const box of c.boxes) {
              const hitT = segmentHitsLocalBox(_localP0, _localP1, box, p.radius);
              if (hitT !== null) {
                _v2.copy(p.prevPos).lerp(p.pos, hitT);
                this.spawnSparkBurst(_v2, 0x7ad8ff, 5);
                hitSomething = true;
                break;
              }
            }
            if (hitSomething) break;
          }
        }
        if (hitSomething) {
          p.active = false;
          p.mesh.visible = false;
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(0.96);
      p.sprite.position.copy(p.pos);
      const t = 1 - p.life / p.maxLife;
      const curSize = Math.max(0.1, p.size + p.grow * t);
      p.sprite.scale.set(curSize, curSize, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - t * t);
    }
  }

  private updateCameraRig(dt: number): void {
    // Cinematic mothership hangar launch camera during opening sortie cutscene!
    if (this.launchCutsceneTimer > 0) {
      const p = 1 - this.launchCutsceneTimer / this.launchCutsceneDuration;
      _euler.set(this.launchPitch, this.launchYaw, 0, 'YXZ');
      _forward.set(0, 0, -1).applyEuler(_euler).normalize();
      _right.set(1, 0, 0).applyEuler(_euler).normalize();
      _up.set(0, 1, 0).applyEuler(_euler).normalize();

      // Smoothly sweep from dramatic side-front bay view → trailing rear chase camera
      const sideAmt = (1 - Math.min(1, p * 1.35)) * 16.5;
      const distBack = THREE.MathUtils.lerp(-18, 15.0, Math.min(1, Math.pow(p, 0.72) * 1.15));
      const height = THREE.MathUtils.lerp(4.6, 4.3, p);
      this.camera.fov = THREE.MathUtils.lerp(56, 68, p);
      this.camera.updateProjectionMatrix();

      _v2
        .copy(this.playerPos)
        .addScaledVector(_forward, -distBack)
        .addScaledVector(_right, sideAmt)
        .addScaledVector(_up, height);
      this.camera.position.lerp(_v2, Math.min(1, dt * 8.5));
      _v1.copy(this.playerPos).addScaledVector(_forward, p > 0.55 ? 42 : 10);
      this.camera.lookAt(_v1);
      return;
    }

    // True 3D trailing chase camera behind the fighter with wide-space speed FOV kick
    const speedRatio = THREE.MathUtils.clamp((this.playerSpeed - 20) / 128, 0, 1);
    const targetFov = 62 + speedRatio * 18;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    _euler.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_euler).normalize();
    _right.set(1, 0, 0).applyEuler(_euler).normalize();
    _up.set(0, 1, 0).applyEuler(_euler).normalize();

    const followDist = 13.8 + speedRatio * 3.4;
    const followHeight = 4.2 - speedRatio * 0.4;
    const desiredCamPos = _v2
      .copy(this.playerPos)
      .addScaledVector(_forward, -followDist)
      .addScaledVector(_up, followHeight);

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamPos.x, 7.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamPos.y, 7.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamPos.z, 7.5, dt);

    const shakeMag = this.settings.screenShake ? this.trauma * this.trauma : 0;
    const shakeX = (Math.random() - 0.5) * 1.9 * shakeMag;
    const shakeY = (Math.random() - 0.5) * 1.5 * shakeMag;

    _v1
      .copy(this.playerPos)
      .addScaledVector(_forward, 55)
      .addScaledVector(_right, (this.pointerNormX - 0.5) * 14 + shakeX)
      .addScaledVector(_up, (0.46 - this.pointerNormY) * 10 + shakeY);

    this.camera.lookAt(_v1);

    // Subtle banking roll + exhilarating gentle roll kick during barrel-roll evasion
    let camDodgeKick = 0;
    if (this.dodgeTimer > 0) {
      const t = 1 - this.dodgeTimer / this.dodgeDuration;
      camDodgeKick = -this.dodgeDir * Math.sin(t * Math.PI) * 0.28;
    }
    _quat.setFromEuler(_euler.set(0, 0, this.playerRoll * 0.22 + camDodgeKick));
    this.camera.quaternion.multiply(_quat);
  }

  private collectTargetBrackets(): TargetBracket[] {
    if (this.mode !== 'playing') return [];
    const list: TargetBracket[] = [];
    const lockedSet = new Set(this.lockedTargetIds);

    for (const e of this.enemies) {
      if (e.dyingTimer > 0) continue;
      _proj.copy(e.pos).project(this.camera);
      const inFront = isProjectedInFront(_proj.z);
      const rawX = _proj.x * 0.5 + 0.5;
      const rawY = -_proj.y * 0.5 + 0.5;
      const offScreen = !inFront || rawX < 0.04 || rawX > 0.96 || rawY < 0.06 || rawY > 0.94;
      const screenX = offScreen ? THREE.MathUtils.clamp(inFront ? rawX : 1 - rawX, 0.06, 0.94) : rawX;
      const screenY = offScreen ? THREE.MathUtils.clamp(inFront ? rawY : 1 - rawY, 0.09, 0.91) : rawY;

      list.push({
        id: e.id,
        archetype: e.archetype,
        screenX,
        screenY,
        hpRatio: Math.max(0, Math.min(1, e.hp / e.maxHp)),
        distance: Math.round(e.pos.distanceTo(this.playerPos)),
        locked: lockedSet.has(e.id),
        telegraphing: e.telegraphTimer > 0,
        isBossPart: e.isBossPart,
        inFront,
        offScreen,
        edgeAngle: computeOffscreenIndicatorAngle(_proj.x, _proj.y, _proj.z),
      });
    }
    return list;
  }

  private collectAllyMarkers(): AllyMarker[] {
    if (this.mode !== 'playing') return [];
    const list: AllyMarker[] = [];
    for (const a of this.allies) {
      _proj.copy(a.pos).project(this.camera);
      const inFront = isProjectedInFront(_proj.z);
      const rawX = _proj.x * 0.5 + 0.5;
      const rawY = -_proj.y * 0.5 + 0.5;
      const offScreen = !inFront || rawX < 0.04 || rawX > 0.96 || rawY < 0.06 || rawY > 0.94;
      if (offScreen) continue;
      list.push({
        id: a.id,
        callsign: a.callsign,
        screenX: rawX,
        screenY: rawY,
        distance: Math.round(a.pos.distanceTo(this.playerPos)),
        inFront,
        offScreen,
      });
    }
    return list;
  }

  private collectCapitalMarkers(): CapitalMarker[] {
    if (this.mode !== 'playing') return [];
    const list: CapitalMarker[] = [];

    // Allied Mothership marker (cyan)
    _v1.copy(this.alliedDreadnought.position).add(_v3.set(0, 32, 0));
    _proj.copy(_v1).project(this.camera);
    const msFront = isProjectedInFront(_proj.z);
    const msX = _proj.x * 0.5 + 0.5;
    const msY = -_proj.y * 0.5 + 0.5;
    if (msFront && msX >= 0.04 && msX <= 0.96 && msY >= 0.06 && msY <= 0.94) {
      list.push({
        id: 'allied-mothership',
        label: '味方母艦',
        isFriendly: true,
        screenX: msX,
        screenY: msY,
        distance: Math.round(this.alliedDreadnought.position.distanceTo(this.playerPos)),
        inFront: true,
        offScreen: false,
      });
    }

    // Active Enemy Boss marker (crimson)
    if (this.bossGroup) {
      const markerY =
        this.bossVariant === 'ring'
          ? 76
          : this.bossVariant === 'prism'
            ? 80
            : this.bossVariant === 'pyramid'
              ? 78
              : this.bossVariant === 'sphere'
                ? 68
                : this.bossVariant === 'carrier'
                  ? 42
                  : 34;
      _v1.copy(this.bossPos).add(_v3.set(0, markerY, 0));
      _proj.copy(_v1).project(this.camera);
      const bFront = isProjectedInFront(_proj.z);
      const bX = _proj.x * 0.5 + 0.5;
      const bY = -_proj.y * 0.5 + 0.5;
      if (bFront && bX >= 0.04 && bX <= 0.96 && bY >= 0.06 && bY <= 0.94) {
        list.push({
          id: 'enemy-boss',
          label: '敵旗艦',
          isFriendly: false,
          screenX: bX,
          screenY: bY,
          distance: Math.round(this.bossPos.distanceTo(this.playerPos)),
          inFront: true,
          offScreen: false,
        });
      }
    }

    return list;
  }

  private collectRadarBlips(): RadarBlip[] {
    if (this.mode !== 'playing') return [];
    const blips: RadarBlip[] = [];
    const lockedSet = new Set(this.lockedTargetIds);

    // Allied Mothership on radar (sky-blue diamond)
    const msRel = computeRadarRelative(
      this.alliedDreadnought.position.x - this.playerPos.x,
      this.alliedDreadnought.position.z - this.playerPos.z,
      this.playerYaw,
      620
    );
    blips.push({
      id: -100,
      dx: msRel.dx,
      dz: msRel.dz,
      isBossPart: false,
      locked: false,
      isMothership: true,
    });

    for (const e of this.enemies) {
      if (e.dyingTimer > 0) continue;
      const rel = computeRadarRelative(
        e.pos.x - this.playerPos.x,
        e.pos.z - this.playerPos.z,
        this.playerYaw,
        620
      );
      blips.push({
        id: e.id,
        dx: rel.dx,
        dz: rel.dz,
        isBossPart: e.isBossPart,
        locked: lockedSet.has(e.id),
      });
    }
    for (const a of this.allies) {
      const rel = computeRadarRelative(
        a.pos.x - this.playerPos.x,
        a.pos.z - this.playerPos.z,
        this.playerYaw,
        620
      );
      blips.push({
        id: a.id,
        dx: rel.dx,
        dz: rel.dz,
        isBossPart: false,
        locked: false,
        isAlly: true,
      });
    }
    return blips;
  }

  private collectLeadIndicator(): LeadIndicator | null {
    if (this.mode !== 'playing' || !this.trackedHasLead || this.trackedTargetId < 0) return null;
    _proj.copy(this.trackedLeadWorld).project(this.camera);
    if (!isProjectedInFront(_proj.z)) return null;
    const screenX = _proj.x * 0.5 + 0.5;
    const screenY = -_proj.y * 0.5 + 0.5;
    const visible = screenX >= 0.04 && screenX <= 0.96 && screenY >= 0.06 && screenY <= 0.94;
    if (!visible) return null;
    return {
      targetId: this.trackedTargetId,
      screenX,
      screenY,
      distance: this.trackedLeadDist,
      visible,
    };
  }

  private emitHud(): void {
    const aliveTurrets = this.enemies.filter((e) => e.isBossPart && e.hp > 0).length;
    this.callbacks.onHudUpdate({
      mode: this.mode,
      score: Math.round(this.score),
      bestScore: Math.round(this.bestScore),
      combo: this.combo,
      comboTimer: Math.max(0, Math.min(1, this.comboTimer / 4.2)),
      wave: this.wave,
      maxWaves: CAMPAIGN_WAVES,
      endless: this.endless,
      kills: this.kills,
      waveKills: this.waveKills,
      waveTarget: this.waveTarget,
      hull: Math.round(this.vitals.hull),
      maxHull: this.vitals.maxHull,
      hullGhost: Math.round(this.hullGhost),
      shield: Math.round(this.vitals.shield),
      maxShield: this.vitals.maxShield,
      boost: Math.round(this.boostEnergy),
      boosting: this.boosting,
      dodging: this.dodgeTimer > 0,
      dodgeCooldown: Math.max(0, Math.min(1, 1 - this.dodgeCooldown / Math.max(0.1, this.dodgeCooldownMax))),
      speedDisplay: Math.round(this.playerSpeed * 10),
      autoTrack: this.autoTrack,
      missileCount: this.missileCount,
      maxMissiles: this.maxMissiles,
      missileRecharge: this.missileRecharge,
      lockedCount: this.lockedTargetIds.length,
      bossActive: Boolean(this.bossGroup),
      bossName: BOSS_VARIANTS[this.bossVariant].name,
      bossVariant: this.bossVariant,
      bossHp: Math.round(this.bossHp),
      bossMaxHp: Math.round(this.bossMaxHp),
      bossShieldActive: this.bossShieldActive,
      bossTurretsAlive: aliveTurrets,
      bossTurretsTotal: this.bossTurretTotal,
      bossBeamWarning: this.bossBeamWarning,
      launchCutscene: this.launchCutsceneTimer > 0,
      aimX: this.pointerNormX,
      aimY: this.pointerNormY,
      damageFlash: this.damageFlash,
      hitMarker: this.hitMarker,
      hitMarkerKill: this.hitMarkerKill,
      waveBanner: this.waveBannerTimer > 0 ? this.waveBanner : '',
      elapsedTime: this.elapsedTime,
      damageTaken: this.vitals.damageTaken,
      muted: this.audio.isMuted(),
      autoFire: this.autoFire,
      isTouchDevice: this.isTouchDevice,
      targets: this.collectTargetBrackets(),
      allies: this.collectAllyMarkers(),
      capitalMarkers: this.collectCapitalMarkers(),
      leadIndicator: this.collectLeadIndicator(),
      radarBlips: this.collectRadarBlips(),
      settings: { ...this.settings },
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    document.removeEventListener('gesturestart', this.onPreventZoomBound);
    document.removeEventListener('gesturechange', this.onPreventZoomBound);
    document.removeEventListener('gestureend', this.onPreventZoomBound);
    document.removeEventListener('dblclick', this.onPreventZoomBound);
    document.removeEventListener('touchend', this.onTouchEndZoomGuardBound);
    this.audio.dispose();
    this.playerBoltGeo.dispose();
    this.enemyBoltGeo.dispose();
    this.missileGeo.dispose();
    this.playerBoltMat.dispose();
    this.allyBoltMat.dispose();
    this.enemyBoltMat.dispose();
    this.missileMat.dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
    this.mats.dispose();
    this.textures.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export { _mat4 };
