import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createInput, type InputController } from './input';
import { createMap } from './map';
import { createCharacter } from './character';
import { createViewModel, createGrenadeMesh } from './viewmodel';
import { getWeapon, type WeaponDef } from '../shared/weapons';
import { LocalMatch, type MatchSession, type OnlineMatch } from './net';
import {
  GRENADE_RADIUS,
  simulateGrenadeTrajectory,
  TICK,
  eye,
  type RoundPhase,
  type RoundReason,
  type SimEvent,
} from '../shared/sim';
import type { GameSettings, TouchAction } from './settings';

export type GameMode = 'title' | 'playing' | 'paused' | 'layout';

export interface MatchStats {
  winner: 'player' | 'bot';
  playerScore: number;
  botScore: number;
  roundsToWin: number;
  kills: number;
  headshots: number;
  shots: number;
  hits: number;
}

export interface HudSnapshot {
  hp: number;
  shield: number;
  maxShield: number;
  grenades: number;
  grenadeHeld: boolean;
  ammo: number;
  mag: number;
  reloading: boolean;
  reloadProgress: number; // 0..1
  ads: boolean;
  playerScore: number;
  botScore: number;
  round: number;
  roundsToWin: number;
  phase: RoundPhase;
  phaseTime: number;
  roundWinner: 'player' | 'bot' | 'draw' | null;
  roundReason: RoundReason | null;
  sideSwapped: boolean;
  weaponId: string;
  weaponName: string;
  slots: string[];
  isMelee: boolean;
  isOnline: boolean;
  roomCode: string | null;
  pingMs: number | null;
  crosshairColor: string;
  crosshairGap: number; // px offset for dynamic crosshair
  touch: boolean;
}

export interface EngineCallbacks {
  onHud: (hud: HudSnapshot) => void;
  onRoundBanner: (title: string, subtitle: string, tone: 'neutral' | 'win' | 'loss' | 'headshot') => void;
  onMatchEnd: (stats: MatchStats) => void;
  onRematchStart?: () => void;
  onHitMarker: (isHeadshot: boolean) => void;
  onNotice: (msg: string) => void;
  onHurtOpacity: (val: number) => void;
  onModeRequest: (mode: GameMode) => void;
  onSelectTouchButton?: (action: TouchAction) => void;
  onWebglError: (msg: string) => void;
}

export interface GameEngine {
  setMode: (mode: GameMode, fromGesture?: boolean) => void;
  applySettings: (s: GameSettings) => void;
  switchWeapon: (weaponId: string) => void;
  startOnlineMatch: (session: OnlineMatch) => void;
  leaveOnlineMatch: () => void;
  resetMatch: () => void;
  unlockAudio: () => void;
  setMuted: (muted: boolean) => void;
  dispose: () => void;
}

interface FxEntry {
  obj: THREE.Object3D;
  life: number;
  max: number;
  tick: (dt: number, k: number) => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createGameEngine(
  mountEl: HTMLDivElement,
  touchLayer: HTMLDivElement,
  stickEl: HTMLDivElement,
  initialSettings: GameSettings,
  callbacks: EngineCallbacks,
): GameEngine {
  const isSoftwareGl = detectSoftwareGl();
  let currentSettings = initialSettings;
  let mode: GameMode = 'title';
  let muted = false;
  let disposed = false;

  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.dataset.testid = 'fps-canvas';
  canvas.tabIndex = 0;
  mountEl.appendChild(canvas);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
  } catch {
    callbacks.onWebglError('WebGLを初期化できませんでした。別のブラウザをお試しください。');
    return {
      setMode: () => {},
      applySettings: () => {},
      switchWeapon: () => {},
      startOnlineMatch: () => {},
      leaveOnlineMatch: () => {},
      resetMatch: () => {},
      unlockAudio: () => {},
      setMuted: () => {},
      dispose: () => canvas.remove(),
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onWebglError('3D描画コンテキストが中断されました。ページを再読み込みしてください。');
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(currentSettings.fov, 1, 0.05, 220);
  camera.rotation.order = 'YXZ';

  const map = createMap(scene, renderer, isSoftwareGl);
  const localMatch = new LocalMatch(map.solids, currentSettings.roundsToWin);
  let match: MatchSession = localMatch;
  let me: 0 | 1 = match.localId;
  const enemy = createCharacter();
  scene.add(enemy.group);

  const vmScene = new THREE.Scene();
  const vmCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
  vmScene.environment = scene.environment;
  const vmKey = new THREE.DirectionalLight(0xffe2b5, 2.5);
  vmKey.position.set(1, 2, 1);
  vmScene.add(vmKey, new THREE.HemisphereLight(0xcfe0ff, 0x8a6c48, 1));

  let weapon: WeaponDef = getWeapon(match.state.players[me].weapon);
  const view = createViewModel(vmScene, weapon, () => {
    callbacks.onNotice('銃モデルを読み込めませんでした（簡易モデルで表示中）');
  });

  // 一人称グレネード弾道プレビュー（GCゼロの事前確保バッファ）
  const ARC_MAX = 56;
  const arcPositions = new Float32Array(ARC_MAX * 3);
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
  arcGeo.setDrawRange(0, 0);
  const arcMat = new THREE.LineBasicMaterial({
    color: 0xffc65a,
    transparent: true,
    opacity: 0.92,
    depthTest: true,
  });
  const arcLine = new THREE.Line(arcGeo, arcMat);
  arcLine.frustumCulled = false;
  arcLine.visible = false;
  scene.add(arcLine);

  const landingGroup = new THREE.Group();
  const landingCenter = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.34, 24),
    new THREE.MeshBasicMaterial({
      color: 0xffb83d,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  landingCenter.rotation.x = -Math.PI / 2;
  const landingBlast = new THREE.Mesh(
    new THREE.RingGeometry(GRENADE_RADIUS - 0.14, GRENADE_RADIUS, 40),
    new THREE.MeshBasicMaterial({
      color: 0xff6e3d,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    }),
  );
  landingBlast.rotation.x = -Math.PI / 2;
  landingGroup.add(landingCenter, landingBlast);
  landingGroup.visible = false;
  scene.add(landingGroup);

  const grenadeMeshes = new Map<number, THREE.Group>();

  const input: InputController = createInput(
    canvas,
    touchLayer,
    stickEl,
    () => currentSettings,
    callbacks.onSelectTouchButton,
  );
  input.look.yaw = match.state.players[me].yaw;
  input.look.pitch = 0;

  let composer: EffectComposer | null = null;
  let bloom: UnrealBloomPass | null = null;
  if (!isSoftwareGl) {
    // samples: 0 でモバイル・ノートPCでのフレーム落ちを防止
    composer = new EffectComposer(
      renderer,
      new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 0 }),
    );
    const vmPass = new RenderPass(vmScene, vmCam);
    vmPass.clear = false;
    vmPass.clearDepth = true;
    bloom = new UnrealBloomPass(new THREE.Vector2(192, 192), 0.3, 0.45, 1.15);
    const grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader:
        'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        'uniform sampler2D tDiffuse;varying vec2 u;void main(){vec3 c=texture2D(tDiffuse,u).rgb;float l=dot(c,vec3(.3,.6,.1));c=mix(vec3(l),c,1.12);c=(c-.5)*1.05+.5;c*=1.-.32*pow(length(u-.5)*1.3,3.);gl_FragColor=vec4(c,1.);}',
    });
    for (const pass of [new RenderPass(scene, camera), vmPass, bloom, new OutputPass(), grade]) {
      composer.addPass(pass);
    }
  } else {
    renderer.autoClear = false;
  }

  let shadowSize = -1;
  let currentFov = currentSettings.fov;

  const applySettings = (s: GameSettings) => {
    currentSettings = s;
    match.setRoundsToWin(s.roundsToWin);
    const w = mountEl.clientWidth || window.innerWidth;
    const h = mountEl.clientHeight || window.innerHeight;
    const dprCap = s.preset === 'ultra' ? 2 : 1.5;
    const ratio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap) * s.scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
    }
    camera.aspect = vmCam.aspect = w / h;
    camera.updateProjectionMatrix();
    vmCam.updateProjectionMatrix();
    if (bloom) bloom.enabled = s.bloom;
    if (!isSoftwareGl && shadowSize !== s.shadow) {
      shadowSize = s.shadow;
      map.sun.castShadow = s.shadow > 0;
      map.sun.shadow.mapSize.setScalar(s.shadow || 512);
      map.sun.shadow.map?.dispose();
      map.sun.shadow.map = null;
    } else if (isSoftwareGl) {
      map.sun.castShadow = false;
    }
    input.layout();
    pushHud(true);
  };

  const onResize = () => applySettings(currentSettings);
  window.addEventListener('resize', onResize);

  // Audio synth
  let audio: AudioContext | null = null;
  const unlockAudio = () => {
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch {
      // ignore if audio blocked
    }
  };
  const bang = (volume: number, tone = 3200, dur = 0.25) => {
    if (!audio || muted || !currentSettings.volume) return;
    try {
      const n = Math.floor(audio.sampleRate * dur);
      const buf = audio.createBuffer(1, n, audio.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / n) * 14);
      const src = audio.createBufferSource();
      const g = audio.createGain();
      const f = audio.createBiquadFilter();
      src.buffer = buf;
      f.frequency.value = tone * (0.94 + Math.random() * 0.12);
      g.gain.value = volume * currentSettings.volume;
      src.connect(f).connect(g).connect(audio.destination);
      src.start();
    } catch {
      // ignore transient audio errors
    }
  };
  const chime = (freq: number, dur = 0.08, vol = 0.18, type: OscillatorType = 'triangle') => {
    if (!audio || muted || !currentSettings.volume) return;
    try {
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(vol * currentSettings.volume, audio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
      osc.connect(g).connect(audio.destination);
      osc.start();
      osc.stop(audio.currentTime + dur);
    } catch {
      // ignore
    }
  };

  // FX helpers
  const fx: FxEntry[] = [];
  const dotTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff');
    r.addColorStop(0.3, '#fffa');
    r.addColorStop(1, '#fff0');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a04a,
    metalness: 1,
    roughness: 0.25,
  });
  const shellGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 0.019, 8);
  const flashLight = new THREE.PointLight(0xffa844, 0, 9);
  scene.add(flashLight);

  const _vFrom = new THREE.Vector3();
  const _vTo = new THREE.Vector3();
  const _vMuzzle = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  function spawnFx(parent: THREE.Object3D, obj: THREE.Object3D, life: number, tick: FxEntry['tick']) {
    parent.add(obj);
    fx.push({ obj, life, max: life, tick });
  }

  function spawnSprite(
    parent: THREE.Object3D,
    pos: THREE.Vector3,
    color: number,
    size: number,
    life: number,
    glow: boolean,
    rise = 0,
  ) {
    const m = new THREE.SpriteMaterial({
      map: dotTex,
      color,
      transparent: true,
      depthWrite: false,
      blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const s = new THREE.Sprite(m);
    s.position.copy(pos);
    s.scale.setScalar(size);
    spawnFx(parent, s, life, (dt, k) => {
      m.opacity = k;
      s.position.y += rise * dt;
      s.scale.addScalar(rise * dt);
    });
  }

  let shake = 0;
  let quake = 0;
  let nextQuake = 7 + Math.random() * 10;
  let hurt = 0;
  let hitstop = 0;
  let shotSpreadBloom = 0;
  let lastFreezeSec = -1;

  function onShot(e: Extract<SimEvent, { type: 'shot' }>) {
    const mine = e.by === me;
    const p = match.state.players[e.by];
    _vTo.set(e.to[0], e.to[1], e.to[2]);
    _euler.set(p.pitch, p.yaw, 0, 'YXZ');
    _vFrom.set(0.12, -0.09, -0.6).applyEuler(_euler).add(_vMuzzle.set(p.x, p.y + eye(p), p.z));

    if (e.melee) {
      bang(mine ? 0.28 : 0.16, 1200, 0.11);
      if (e.part) {
        for (let i = 0; i < 4; i++) {
          const jitter = new THREE.Vector3().randomDirection().multiplyScalar(0.06);
          spawnSprite(scene, _vTo.clone().add(jitter), 0x9c1a10, 0.14, 0.4, false, 0.3);
        }
      }
      if (mine) {
        view.shoot();
        shake = Math.max(shake, 0.18);
        if (e.part) {
          enemy.flash();
          callbacks.onHitMarker(e.part === 'head');
          chime(e.shieldHit ? 1420 : e.part === 'head' ? 1020 : 480, 0.09, 0.24);
        }
      } else if (e.part) {
        hurt = e.shieldHit ? 0.55 : 0.9;
        shake = 1.1;
        hitstop = 0.03;
      }
      return;
    }

    const lineGeo = new THREE.BufferGeometry().setFromPoints([_vFrom.clone(), _vTo.clone()]);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0xffd98a,
      transparent: true,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    spawnFx(scene, line, 0.07, (_dt, k) => {
      lineMat.opacity = k * 0.7;
    });
    for (let i = 0; i < 4; i++) {
      const jitter = new THREE.Vector3().randomDirection().multiplyScalar(0.07);
      spawnSprite(
        scene,
        _vTo.clone().add(jitter),
        e.part ? 0x9c1a10 : 0xc9ad80,
        0.14,
        0.45,
        false,
        0.35,
      );
    }
    if (!e.part) spawnSprite(scene, _vTo.clone(), 0xffc070, 0.18, 0.08, true);
    flashLight.position.copy(_vFrom);
    flashLight.intensity = 14;
    bang(mine ? 0.7 : 0.3);

    if (mine) {
      view.shoot();
      const adsRecoilMul = p.ads ? 0.55 : 1;
      shake = Math.max(shake, 0.24 * adsRecoilMul);
      shotSpreadBloom = Math.min(8, shotSpreadBloom + (p.ads ? 1.8 : 3.2));
      input.kick(0.011 * weapon.recoil * adsRecoilMul);
      _vMuzzle.set(...weapon.muzzle);
      view.root.localToWorld(_vMuzzle);
      spawnSprite(vmScene, _vMuzzle.clone(), 0xffb040, 0.09, 0.05, true);
      spawnSprite(vmScene, _vMuzzle.clone(), 0xffffff, 0.035, 0.05, true);
      const shell = new THREE.Mesh(shellGeo, brassMat);
      shell.position.copy(view.root.position);
      shell.position.y += 0.03;
      const v = new THREE.Vector3(0.8 + Math.random() * 0.3, 0.9, 0.2);
      spawnFx(vmScene, shell, 0.5, (dt) => {
        v.y -= 5 * dt;
        shell.position.addScaledVector(v, dt);
        shell.rotation.x += dt * 18;
        shell.rotation.z += dt * 11;
      });
      if (e.part) {
        enemy.flash();
        callbacks.onHitMarker(e.part === 'head');
        if (e.shieldHit) {
          chime(1420, 0.055, 0.2, 'sine');
        } else {
          chime(e.part === 'head' ? 1050 : 620, e.part === 'head' ? 0.09 : 0.06, 0.22);
        }
      }
    } else {
      spawnSprite(scene, _vFrom.clone(), 0xffb040, 0.35, 0.05, true);
      if (e.part) {
        hurt = e.shieldHit ? 0.55 : 0.9;
        shake = e.shieldHit ? 0.9 : 1.4;
        hitstop = 0.03;
        if (e.shieldHit) chime(920, 0.08, 0.2, 'triangle');
      }
    }
  }

  function onGrenadeExplode(e: Extract<SimEvent, { type: 'grenadeExplode' }>) {
    const [gx, gy, gz] = e.pos;
    const center = new THREE.Vector3(gx, gy, gz);
    flashLight.position.set(gx, gy + 0.6, gz);
    flashLight.intensity = 32;
    bang(1.0, 260, 0.62);
    chime(85, 0.35, 0.28, 'sawtooth');

    // Expanding shockwave ring on the ground
    const ringGeo = new THREE.RingGeometry(0.3, 0.75, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffaa44,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(gx, Math.max(0.05, gy * 0.15), gz);
    spawnFx(scene, ring, 0.45, (_dt, k) => {
      ring.scale.setScalar(1 + (1 - k) * (e.radius * 1.15));
      ringMat.opacity = k * 0.85;
    });

    // Fireball + sparks + smoke puffs
    spawnSprite(scene, center.clone().add(new THREE.Vector3(0, 0.35, 0)), 0xffc864, 3.6, 0.38, true, 1.4);
    spawnSprite(scene, center.clone().add(new THREE.Vector3(0, 0.25, 0)), 0xff5a22, 2.5, 0.32, true, 0.8);
    for (let i = 0; i < 6; i++) {
      const offset = new THREE.Vector3((Math.random() - 0.5) * 1.8, Math.random() * 0.8, (Math.random() - 0.5) * 1.8);
      spawnSprite(scene, center.clone().add(offset), 0x4b4338, 1.8 + Math.random(), 0.95, false, 1.6);
    }

    const p = match.state.players[me];
    const dist = Math.hypot(p.x - gx, p.y - gy, p.z - gz);
    shake = Math.max(shake, Math.max(0.2, 2.4 * (1 - dist / 24)));
    for (const d of e.damaged) {
      if (d.id === me) {
        hurt = Math.min(1, d.amount / 60);
      } else {
        enemy.flash();
        callbacks.onHitMarker(false);
        chime(d.shieldHit ? 1420 : 620, 0.08, 0.22);
      }
    }
  }

  const syncWeapon = () => {
    const nextW = getWeapon(match.state.players[me].weapon);
    if (nextW.id !== weapon.id) {
      weapon = nextW;
      view.setWeapon(nextW);
    }
  };

  const announceRoundStart = (
    roundNum: number,
    sideSwapped: boolean,
    weaponName: string,
    maxShield: number,
  ) => {
    const parts: string[] = [];
    if (sideSwapped && (roundNum - 1) % 2 === 0) parts.push('サイド交代');
    parts.push(weaponName);
    parts.push(maxShield > 0 ? `シールド ${maxShield}` : 'シールドなし');
    callbacks.onRoundBanner(`ROUND ${roundNum}`, parts.join(' · '), 'neutral');
    lastFreezeSec = -1;
  };

  const setMode = (next: GameMode, fromGesture = false) => {
    mode = next;
    input.reset();
    input.active = next === 'playing';
    input.editing = next === 'layout';
    input.layout();
    if (next === 'playing') {
      if (fromGesture) unlockAudio();
      (document.activeElement as HTMLElement | null)?.blur?.();
      canvas.focus({ preventScroll: true });
      if (fromGesture && !input.touch) {
        try {
          const p = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
          p?.catch?.(() => {});
        } catch {
          // ignore
        }
      }
      if (match.state.phase === 'freeze') {
        const meState = match.state.players[me];
        announceRoundStart(match.state.round, match.state.sideSwapped, getWeapon(meState.weapon).name, meState.maxShield);
      }
    } else if (document.pointerLockElement === canvas) {
      document.exitPointerLock?.();
    }
  };

  const applyActiveMatchVisuals = () => {
    const p = match.state.players[me];
    syncWeapon();
    for (const m of grenadeMeshes.values()) m.removeFromParent();
    grenadeMeshes.clear();
    arcLine.visible = false;
    landingGroup.visible = false;
    input.look.yaw = p.yaw;
    input.look.pitch = 0;
    input.look.recoil = 0;
    input.setSlots(p.slots, p.weapon);
    input.resetAds();
    shake = 0;
    quake = 0;
    hurt = 0;
    hitstop = 0;
    shotSpreadBloom = 0;
    lastFreezeSec = -1;
    callbacks.onHurtOpacity(0);
    announceRoundStart(
      match.state.round,
      match.state.sideSwapped,
      getWeapon(p.weapon).name,
      p.maxShield,
    );
    pushHud(true);
  };

  const startOnlineMatch = (session: OnlineMatch) => {
    if (match.isOnline && match !== session) match.dispose?.();
    match = session;
    me = session.localId;
    applyActiveMatchVisuals();
  };

  const leaveOnlineMatch = () => {
    if (match.isOnline) {
      match.dispose?.();
    }
    match = localMatch;
    me = localMatch.localId;
    localMatch.reset(currentSettings.roundsToWin);
    applyActiveMatchVisuals();
  };

  const resetMatch = () => {
    if (match.isOnline) {
      match.reset();
      callbacks.onNotice('相手へ再戦リクエストを送信しました');
      return;
    }
    match.reset(currentSettings.roundsToWin);
    applyActiveMatchVisuals();
  };

  const onPointerLockChange = () => {
    if (
      !document.pointerLockElement &&
      !input.touch &&
      mode === 'playing' &&
      match.state.phase !== 'matchEnd'
    ) {
      callbacks.onModeRequest('paused');
    }
  };
  document.addEventListener('pointerlockchange', onPointerLockChange);

  let lastHudTime = 0;
  let lastHudKey = '';
  const pushHud = (force = false) => {
    const s = match.state;
    const p = s.players[me];
    const bot = s.players[1 - me];
    const reloading = p.reload > 0;
    const reloadProgress =
      reloading && weapon.reload > 0 ? Math.max(0, Math.min(1, 1 - p.reload / weapon.reload)) : 0;
    const speed = Math.hypot(p.vx, p.vz);
    const baseGap = p.ads ? 3 : 6;
    const gap = Math.round(
      baseGap + (speed / 5.3) * (p.ads ? 2 : 5) + (p.crouch ? -1.5 : 0) + shotSpreadBloom,
    );
    const phaseSec = Math.ceil(s.phaseTime);
    const roundWinner =
      s.roundWinner === null ? null : s.roundWinner === 'draw' ? 'draw' : s.roundWinner === me ? 'player' : 'bot';

    const slotsKey = p.slots.join(',');
    const pingKey = match.pingMs ?? -1;
    const key = `${p.hp}|${p.shield}|${p.maxShield}|${p.grenades}|${p.grenadeHeld}|${p.ammo}|${weapon.id}|${slotsKey}|${reloading}|${Math.round(reloadProgress * 20)}|${p.ads}|${p.score}|${bot.score}|${s.round}|${s.phase}|${phaseSec}|${gap}|${currentSettings.crosshairColor}|${match.isOnline}|${pingKey}`;
    const now = performance.now();
    if (!force && key === lastHudKey && now - lastHudTime < 90) return;
    lastHudKey = key;
    lastHudTime = now;
    input.setGrenadeCount(p.grenades);
    input.setSlots(p.slots, p.weapon);
    callbacks.onHud({
      hp: p.hp,
      shield: p.shield,
      maxShield: p.maxShield,
      grenades: p.grenades,
      grenadeHeld: p.grenadeHeld,
      ammo: p.ammo,
      mag: weapon.mag,
      reloading,
      reloadProgress,
      ads: p.ads,
      playerScore: p.score,
      botScore: bot.score,
      round: s.round,
      roundsToWin: s.roundsToWin,
      phase: s.phase,
      phaseTime: s.phaseTime,
      roundWinner,
      roundReason: s.roundReason,
      sideSwapped: s.sideSwapped,
      weaponId: weapon.id,
      weaponName: weapon.name,
      slots: p.slots,
      isMelee: !!weapon.melee,
      isOnline: match.isOnline,
      roomCode: match.roomCode,
      pingMs: match.pingMs,
      crosshairColor: currentSettings.crosshairColor,
      crosshairGap: Math.max(2, gap),
      touch: input.touch,
    });
  };

  applySettings(currentSettings);
  pushHud(true);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
    renderer.compile(vmScene, vmCam);
  }

  let frameId = 0;
  let last = performance.now();
  let acc = 0;
  let titleTime = 0;

  function renderFrame() {
    if (composer) {
      composer.render();
    } else {
      renderer.clear();
      renderer.render(scene, camera);
      if (mode === 'playing') {
        renderer.clearDepth();
        renderer.render(vmScene, vmCam);
      }
    }
  }

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function tick() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    const s = match.state;
    const players = s.players;
    const p = players[me];

    if (mode === 'title') {
      titleTime += dt;
      const angle = titleTime * 0.14;
      const cx = Math.sin(angle) * 11.5;
      const cz = 17.5 + Math.cos(angle * 0.7) * 3.5;
      camera.position.set(cx, 5.4 + Math.sin(titleTime * 0.4) * 0.35, cz);
      camera.lookAt(0, 1.8, -2);
      view.root.visible = false;
      enemy.update(players[1 - me], dt);
    } else {
      let moving = false;
      if (mode === 'playing') {
        if (hitstop > 0) {
          hitstop = Math.max(0, hitstop - dt);
        } else {
          for (acc += dt; acc >= TICK; acc -= TICK) {
            const cmd = input.read();
            moving = Boolean(cmd.mx || cmd.my) && s.phase !== 'freeze';
            const events = match.update(cmd);
            for (const e of events) {
              if (e.type === 'shot') onShot(e);
              else if (e.type === 'reload' && e.by === me) chime(310, 0.12, 0.15);
              else if (e.type === 'weaponSwitch' && e.by === me) {
                syncWeapon();
                input.setSlots(p.slots, p.weapon);
                if (getWeapon(e.weapon).melee) input.resetAds();
                chime(getWeapon(e.weapon).melee ? 680 : 420, 0.06, 0.14, 'sine');
                pushHud(true);
              } else if (e.type === 'grenadeThrow') {
                chime(360, 0.11, 0.18, 'sine');
              } else if (e.type === 'grenadeBounce') {
                chime(520, 0.04, 0.1, 'triangle');
              } else if (e.type === 'grenadeExplode') {
                onGrenadeExplode(e);
              } else if (e.type === 'roundStart') {
                syncWeapon();
                input.setSlots(p.slots, p.weapon);
                input.resetAds();
                for (const m of grenadeMeshes.values()) m.removeFromParent();
                grenadeMeshes.clear();
                input.look.yaw = p.yaw;
                input.look.pitch = 0;
                input.look.recoil = 0;
                shotSpreadBloom = 0;
                if (e.round === 1 && match.isOnline) {
                  callbacks.onRematchStart?.();
                }
                announceRoundStart(e.round, e.sideSwapped, getWeapon(e.weapon).name, e.maxShield);
              } else if (e.type === 'roundLive') {
                chime(760, 0.14, 0.22);
                callbacks.onRoundBanner('戦闘開始', '', 'neutral');
              } else if (e.type === 'roundEnd') {
                const reasonText =
                  e.reason === 'headshot'
                    ? 'ヘッドショット'
                    : e.reason === 'grenade'
                      ? 'グレネード'
                      : e.reason === 'knife'
                        ? 'ナイフ撃破'
                        : e.reason === 'time'
                          ? '時間切れ（HP判定）'
                          : '撃破';
                if (e.winner === 'draw') {
                  chime(420, 0.25, 0.2);
                  callbacks.onRoundBanner('引き分け', reasonText, 'neutral');
                } else if (e.winner === me) {
                  hitstop = 0.055;
                  chime(660, 0.15, 0.22);
                  window.setTimeout(() => chime(880, 0.22, 0.22), 110);
                  callbacks.onRoundBanner(
                    'ラウンド取得',
                    reasonText,
                    e.reason === 'headshot' ? 'headshot' : 'win',
                  );
                } else {
                  chime(300, 0.2, 0.22, 'sawtooth');
                  window.setTimeout(() => chime(220, 0.28, 0.2, 'sawtooth'), 130);
                  callbacks.onRoundBanner('ラウンド敗北', reasonText, 'loss');
                }
              } else if (e.type === 'matchEnd') {
                if (document.pointerLockElement === canvas) {
                  document.exitPointerLock?.();
                }
                input.active = false;
                callbacks.onMatchEnd({
                  winner: e.winner === me ? 'player' : 'bot',
                  playerScore: e.scores[me],
                  botScore: e.scores[1 - me],
                  roundsToWin: s.roundsToWin,
                  kills: p.kills,
                  headshots: p.headshots,
                  shots: p.shots,
                  hits: p.hits,
                });
              }
            }
          }
          if (s.phase === 'freeze') {
            const sec = Math.ceil(s.phaseTime);
            if (sec !== lastFreezeSec && sec > 0 && sec <= 3) {
              lastFreezeSec = sec;
              chime(480, 0.07, 0.12);
            }
          }
          input.update(dt);
          if (currentSettings.quake && s.phase === 'live' && (nextQuake -= dt) <= 0) {
            nextQuake = 8 + Math.random() * 16;
            quake = 1 + Math.random() * 0.6;
            bang(0.9, 180, 0.45);
          }
        }
      }

      // Smooth ADS FOV zoom
      const targetFov = p.ads && p.reload <= 0 ? currentSettings.fov * 0.78 : currentSettings.fov;
      if (Math.abs(targetFov - currentFov) > 0.05) {
        currentFov += (targetFov - currentFov) * (1 - Math.exp(-dt * 16));
        camera.fov = currentFov;
        camera.updateProjectionMatrix();
      }

      shotSpreadBloom *= Math.exp(-dt * 12);

      camera.position.set(p.x, p.y + (p.hp > 0 ? eye(p) : 0.45), p.z);
      shake *= Math.exp(-dt * 9);
      quake = Math.max(0, quake - dt * 0.8);
      const power = (shake + quake * quake * 0.5) * currentSettings.shake * 0.022;
      const jitter = () => (Math.random() - 0.5) * power;
      camera.position.x += jitter();
      camera.position.y += jitter();
      camera.rotation.set(
        input.look.pitch + input.look.recoil + jitter(),
        input.look.yaw + jitter(),
        jitter() * 1.5,
      );

      view.update(p, mode === 'playing' && moving, dt);
      enemy.update(players[1 - me], dt || TICK);

      // 一人称グレネード弾道プレビュー更新
      if (mode === 'playing' && s.phase === 'live' && p.hp > 0 && p.grenadeHeld && p.grenades > 0) {
        const traj = simulateGrenadeTrajectory(p, map.solids, ARC_MAX - 1, 0.04);
        const count = Math.min(ARC_MAX, traj.points.length);
        for (let i = 0; i < count; i++) {
          arcPositions[i * 3] = traj.points[i][0];
          arcPositions[i * 3 + 1] = traj.points[i][1];
          arcPositions[i * 3 + 2] = traj.points[i][2];
        }
        arcGeo.attributes.position.needsUpdate = true;
        arcGeo.setDrawRange(0, count);
        arcLine.visible = true;
        landingGroup.position.set(traj.impact[0], Math.max(0.06, traj.impact[1]), traj.impact[2]);
        landingGroup.visible = true;
      } else {
        arcLine.visible = false;
        landingGroup.visible = false;
      }

      // 飛行中のグレネード3Dメッシュを同期
      const activeIds = new Set<number>();
      for (const g of s.grenades) {
        activeIds.add(g.id);
        let mesh = grenadeMeshes.get(g.id);
        if (!mesh) {
          mesh = createGrenadeMesh();
          mesh.scale.setScalar(1.35);
          scene.add(mesh);
          grenadeMeshes.set(g.id, mesh);
        }
        mesh.position.set(g.x, g.y, g.z);
        mesh.rotation.x += dt * 8;
        mesh.rotation.z += dt * 5;
      }
      for (const [id, mesh] of grenadeMeshes.entries()) {
        if (!activeIds.has(id)) {
          mesh.removeFromParent();
          grenadeMeshes.delete(id);
        }
      }
    }

    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      f.tick(dt, Math.max(0, f.life / f.max));
      if (f.life <= 0) {
        f.obj.removeFromParent();
        if (f.obj instanceof THREE.Mesh) {
          if (f.obj.geometry !== shellGeo) f.obj.geometry.dispose();
          if (f.obj.material !== brassMat) (f.obj.material as THREE.Material).dispose();
        } else if (f.obj instanceof THREE.Line) {
          f.obj.geometry.dispose();
          (f.obj.material as THREE.Material).dispose();
        } else if (f.obj instanceof THREE.Sprite) {
          f.obj.material.dispose();
        }
        fx.splice(i, 1);
      }
    }

    flashLight.intensity *= Math.exp(-dt * 30);
    map.dust.position.x = Math.sin(now / 4000);
    map.dust.position.y = Math.sin(now / 2600) * 0.2;

    if (hurt > 0) {
      hurt = Math.max(0, hurt - dt * 2);
      callbacks.onHurtOpacity(hurt);
    }

    pushHud(false);
    renderFrame();

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  tick();

  return {
    setMode,
    applySettings,
    switchWeapon(weaponId: string) {
      input.queueSwitchWeapon(weaponId);
    },
    startOnlineMatch,
    leaveOnlineMatch,
    resetMatch,
    unlockAudio,
    setMuted(m: boolean) {
      muted = m;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      if (match.isOnline) match.dispose?.();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      input.dispose();
      view.dispose();
      arcGeo.dispose();
      arcMat.dispose();
      landingCenter.geometry.dispose();
      (landingCenter.material as THREE.Material).dispose();
      landingBlast.geometry.dispose();
      (landingBlast.material as THREE.Material).dispose();
      for (const m of grenadeMeshes.values()) m.removeFromParent();
      grenadeMeshes.clear();
      composer?.dispose();
      dotTex.dispose();
      shellGeo.dispose();
      brassMat.dispose();
      renderer.dispose();
      canvas.remove();
      audio?.close?.().catch(() => {});
    },
  };
}
