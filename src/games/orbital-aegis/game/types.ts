export type GameMode = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';

export type EnemyArchetype = 'interceptor' | 'corvette' | 'frigate' | 'drone' | 'turret';

export type AutoTrackStrength = 'off' | 'low' | 'normal' | 'high';

export type GraphicsQuality = 'high' | 'low';

export type OrbitalControlId = 'stick' | 'fire' | 'missile' | 'boost' | 'dodge';

export type PlayerShipId = 'aegis' | 'valkyrie' | 'titan' | 'phantom';

export type BossVariant = 'dreadnought' | 'ring' | 'sphere' | 'pyramid' | 'carrier' | 'prism';

export interface PlayerShipSpec {
  id: PlayerShipId;
  name: string;
  role: string;
  hull: number;
  shield: number;
  shieldRegenRate: number;
  maxSpeed: number;
  boostSpeed: number;
  turnMult: number;
  fireInterval: number;
  cannonDamage: number;
  maxMissiles: number;
  missileDamage: number;
  dodgeCooldown: number;
  accentHex: string;
}

export interface OrbitalControlOverride {
  x: number; // normalized 0..1 of viewport width
  y: number; // normalized 0..1 of viewport height
  scale: number; // 0.55..1.8
}

export type OrbitalCustomLayout = Partial<Record<OrbitalControlId, OrbitalControlOverride>>;

export interface GameSettings {
  sensitivity: number; // 0.4 .. 1.8
  invertPitch: boolean;
  mouseSteering: boolean;
  autoTrackStrength: AutoTrackStrength;
  autoFire: boolean;
  screenShake: boolean;
  quality: GraphicsQuality;
  sfxVolume: number; // 0 .. 1
  selectedShip: PlayerShipId;
  mobileLayout?: OrbitalCustomLayout;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface LocalBoxBounds {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  halfX: number;
  halfY: number;
  halfZ: number;
}

export interface TargetBracket {
  id: number;
  archetype: EnemyArchetype;
  screenX: number; // 0..1 normalized viewport
  screenY: number; // 0..1 normalized viewport
  hpRatio: number;
  distance: number;
  locked: boolean;
  telegraphing: boolean;
  isBossPart: boolean;
  inFront: boolean;
  offScreen: boolean;
  edgeAngle: number;
}

export interface LeadIndicator {
  targetId: number;
  screenX: number;
  screenY: number;
  distance: number;
  visible: boolean;
}

export interface AllyMarker {
  id: number;
  callsign: string;
  screenX: number;
  screenY: number;
  distance: number;
  inFront: boolean;
  offScreen: boolean;
}

export interface CapitalMarker {
  id: string;
  label: string;
  isFriendly: boolean;
  screenX: number;
  screenY: number;
  distance: number;
  inFront: boolean;
  offScreen: boolean;
}

export interface RadarBlip {
  id: number;
  dx: number; // -1..1 relative right in ship frame
  dz: number; // -1..1 relative forward in ship frame (-1 ahead, +1 behind)
  isBossPart: boolean;
  locked: boolean;
  isAlly?: boolean;
  isMothership?: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  score: number;
  bestScore: number;
  combo: number;
  comboTimer: number; // 0..1
  wave: number;
  maxWaves: number;
  endless: boolean;
  kills: number;
  waveKills: number;
  waveTarget: number;
  hull: number;
  maxHull: number;
  hullGhost: number;
  shield: number;
  maxShield: number;
  boost: number; // 0..100
  boosting: boolean;
  dodging: boolean;
  dodgeCooldown: number; // 0..1 (1 = ready)
  speedDisplay: number;
  autoTrack: boolean;
  missileCount: number;
  maxMissiles: number;
  missileRecharge: number; // 0..1
  lockedCount: number;
  bossActive: boolean;
  bossName: string;
  bossVariant: BossVariant;
  bossHp: number;
  bossMaxHp: number;
  bossShieldActive: boolean;
  bossTurretsAlive: number;
  bossTurretsTotal: number;
  bossBeamWarning: boolean;
  launchCutscene: boolean;
  aimX: number; // 0..1
  aimY: number; // 0..1
  damageFlash: number; // 0..1
  hitMarker: number; // 0..1
  hitMarkerKill: boolean;
  waveBanner: string;
  elapsedTime: number;
  damageTaken: number;
  muted: boolean;
  autoFire: boolean;
  isTouchDevice: boolean;
  targets: TargetBracket[];
  allies: AllyMarker[];
  capitalMarkers: CapitalMarker[];
  leadIndicator: LeadIndicator | null;
  radarBlips: RadarBlip[];
  settings: GameSettings;
}

export interface WaveConfig {
  wave: number;
  title: string;
  targetKills: number;
  maxConcurrent: number;
  spawnInterval: number;
  interceptorWeight: number;
  corvetteWeight: number;
  frigateWeight: number;
  droneWeight: number;
  hasBoss: boolean;
  bossVariant?: BossVariant;
  speedScale: number;
  enemyHpScale: number;
  attackTokenLimit: number;
}

export interface RunSummary {
  score: number;
  bestScore: number;
  wave: number;
  kills: number;
  elapsedTime: number;
  damageTaken: number;
  hullRemaining: number;
  bossHpRemainingRatio: number;
}
