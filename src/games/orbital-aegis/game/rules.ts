import type {
  AutoTrackStrength,
  BossVariant,
  EnemyArchetype,
  GameSettings,
  GraphicsQuality,
  LocalBoxBounds,
  OrbitalControlId,
  OrbitalCustomLayout,
  PlayerShipId,
  PlayerShipSpec,
  Vec3Like,
  WaveConfig,
} from './types';

export const CAMPAIGN_WAVES = 7;
export const MAX_COMBO = 8;
export const COMBO_DECAY_SECONDS = 4.2;
export const BASE_MAX_HULL = 100;
export const BASE_MAX_SHIELD = 100;
export const SHIELD_REGEN_DELAY = 3.2;
export const SHIELD_REGEN_RATE = 18;
export const BEST_SCORE_KEY = 'orbital_aegis_best_score_v1';
export const SETTINGS_KEY = 'orbital_aegis_settings_v1';

export const PLAYER_SHIPS: PlayerShipSpec[] = [
  {
    id: 'aegis',
    name: 'AEGIS MK-IV',
    role: '標準型',
    hull: 105,
    shield: 100,
    shieldRegenRate: 18,
    maxSpeed: 102,
    boostSpeed: 152,
    turnMult: 1.0,
    fireInterval: 0.125,
    cannonDamage: 22,
    maxMissiles: 4,
    missileDamage: 72,
    dodgeCooldown: 1.5,
    accentHex: '#38bdf8',
  },
  {
    id: 'valkyrie',
    name: 'VALKYRIE-X',
    role: '高速回避',
    hull: 85,
    shield: 95,
    shieldRegenRate: 21,
    maxSpeed: 124,
    boostSpeed: 184,
    turnMult: 1.24,
    fireInterval: 0.105,
    cannonDamage: 19,
    maxMissiles: 4,
    missileDamage: 66,
    dodgeCooldown: 0.98,
    accentHex: '#34d399',
  },
  {
    id: 'titan',
    name: 'TITAN-09',
    role: '重装火力',
    hull: 155,
    shield: 135,
    shieldRegenRate: 15,
    maxSpeed: 88,
    boostSpeed: 132,
    turnMult: 0.86,
    fireInterval: 0.14,
    cannonDamage: 30,
    maxMissiles: 6,
    missileDamage: 88,
    dodgeCooldown: 1.95,
    accentHex: '#fbbf24',
  },
  {
    id: 'phantom',
    name: 'PHANTOM-S',
    role: '高機動盾',
    hull: 92,
    shield: 140,
    shieldRegenRate: 27,
    maxSpeed: 112,
    boostSpeed: 168,
    turnMult: 1.18,
    fireInterval: 0.112,
    cannonDamage: 24,
    maxMissiles: 5,
    missileDamage: 74,
    dodgeCooldown: 1.2,
    accentHex: '#c084fc',
  },
];

export function getPlayerShipSpec(id?: PlayerShipId): PlayerShipSpec {
  return PLAYER_SHIPS.find((s) => s.id === id) ?? PLAYER_SHIPS[0];
}

export const BOSS_VARIANTS: Record<
  BossVariant,
  { name: string; title: string; baseHp: number; turretCount: number; turretHp: number }
> = {
  ring: {
    name: '環状要塞・リングシタデル',
    title: '第2波・環状要塞リングシタデル',
    baseHp: 2400,
    turretCount: 4,
    turretHp: 195,
  },
  pyramid: {
    name: '三角錐要塞・オベリスク',
    title: '第3波・三角錐要塞オベリスク',
    baseHp: 2550,
    turretCount: 4,
    turretHp: 190,
  },
  carrier: {
    name: '強襲空母・レヴィアタン',
    title: '第4波・強襲空母レヴィアタン',
    baseHp: 2750,
    turretCount: 5,
    turretHp: 180,
  },
  dreadnought: {
    name: '敵旗艦・ドレッドノート',
    title: '第5波・敵旗艦ドレッドノート',
    baseHp: 2950,
    turretCount: 4,
    turretHp: 210,
  },
  prism: {
    name: '多面体中枢・アポカリプス',
    title: '第6波・多面体中枢アポカリプス',
    baseHp: 3150,
    turretCount: 6,
    turretHp: 175,
  },
  sphere: {
    name: '球体要塞・デスコア',
    title: '最終波・球体要塞デスコア',
    baseHp: 3400,
    turretCount: 5,
    turretHp: 185,
  },
};

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1.0,
  invertPitch: false,
  mouseSteering: true,
  autoTrackStrength: 'normal',
  autoFire: true,
  screenShake: true,
  quality: 'high',
  sfxVolume: 0.75,
  selectedShip: 'aegis',
  mobileLayout: {},
};

const ORBITAL_CONTROL_IDS: OrbitalControlId[] = ['stick', 'fire', 'missile', 'boost', 'dodge'];

export function sanitizeMobileLayout(raw: OrbitalCustomLayout | undefined | null): OrbitalCustomLayout {
  const out: OrbitalCustomLayout = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of ORBITAL_CONTROL_IDS) {
    const entry = raw[id];
    if (!entry || typeof entry !== 'object') continue;
    const x = Number(entry.x);
    const y = Number(entry.y);
    const scale = Number(entry.scale);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    out[id] = {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y)),
      scale: Number.isFinite(scale) ? Math.max(0.55, Math.min(1.8, scale)) : 1,
    };
  }
  return out;
}

export function sanitizeSettings(raw: Partial<GameSettings> | null | undefined): GameSettings {
  const validTrack: AutoTrackStrength[] = ['off', 'low', 'normal', 'high'];
  const validQuality: GraphicsQuality[] = ['high', 'low'];
  const validShips: PlayerShipId[] = ['aegis', 'valkyrie', 'titan', 'phantom'];
  const sens = Number(raw?.sensitivity);
  const vol = Number(raw?.sfxVolume);
  return {
    sensitivity: Number.isFinite(sens) ? Math.max(0.4, Math.min(1.8, sens)) : DEFAULT_SETTINGS.sensitivity,
    invertPitch: typeof raw?.invertPitch === 'boolean' ? raw.invertPitch : DEFAULT_SETTINGS.invertPitch,
    mouseSteering: typeof raw?.mouseSteering === 'boolean' ? raw.mouseSteering : DEFAULT_SETTINGS.mouseSteering,
    autoTrackStrength: validTrack.includes(raw?.autoTrackStrength as AutoTrackStrength)
      ? (raw!.autoTrackStrength as AutoTrackStrength)
      : DEFAULT_SETTINGS.autoTrackStrength,
    autoFire: typeof raw?.autoFire === 'boolean' ? raw.autoFire : DEFAULT_SETTINGS.autoFire,
    screenShake: typeof raw?.screenShake === 'boolean' ? raw.screenShake : DEFAULT_SETTINGS.screenShake,
    quality: validQuality.includes(raw?.quality as GraphicsQuality)
      ? (raw!.quality as GraphicsQuality)
      : DEFAULT_SETTINGS.quality,
    sfxVolume: Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : DEFAULT_SETTINGS.sfxVolume,
    selectedShip: validShips.includes(raw?.selectedShip as PlayerShipId)
      ? (raw!.selectedShip as PlayerShipId)
      : DEFAULT_SETTINGS.selectedShip,
    mobileLayout: sanitizeMobileLayout(raw?.mobileLayout),
  };
}

export const ARCHETYPE_BASE_SCORE: Record<EnemyArchetype, number> = {
  interceptor: 150,
  corvette: 380,
  frigate: 620,
  drone: 220,
  turret: 750,
};

export const ARCHETYPE_BASE_HP: Record<EnemyArchetype, number> = {
  interceptor: 40,
  corvette: 120,
  frigate: 235,
  drone: 30,
  turret: 240,
};

export function clampDt(rawDt: number): number {
  if (!Number.isFinite(rawDt) || rawDt <= 0) return 0;
  return Math.min(rawDt, 0.05);
}

export function getWaveConfig(wave: number): WaveConfig {
  const w = Math.max(1, Math.floor(wave));
  if (w === 1) {
    return {
      wave: 1,
      title: '第1波・母艦前衛防衛戦',
      targetKills: 8,
      maxConcurrent: 5,
      spawnInterval: 1.55,
      interceptorWeight: 0.58,
      corvetteWeight: 0.16,
      frigateWeight: 0.14,
      droneWeight: 0.12,
      hasBoss: false,
      speedScale: 1.0,
      enemyHpScale: 1.0,
      attackTokenLimit: 2,
    };
  }
  if (w === 2) {
    return {
      wave: 2,
      title: BOSS_VARIANTS.ring.title,
      targetKills: BOSS_VARIANTS.ring.turretCount,
      maxConcurrent: 5,
      spawnInterval: 2.6,
      interceptorWeight: 0.44,
      corvetteWeight: 0.18,
      frigateWeight: 0.16,
      droneWeight: 0.22,
      hasBoss: true,
      bossVariant: 'ring',
      speedScale: 1.08,
      enemyHpScale: 1.05,
      attackTokenLimit: 3,
    };
  }
  if (w === 3) {
    return {
      wave: 3,
      title: BOSS_VARIANTS.pyramid.title,
      targetKills: BOSS_VARIANTS.pyramid.turretCount,
      maxConcurrent: 5,
      spawnInterval: 2.5,
      interceptorWeight: 0.42,
      corvetteWeight: 0.18,
      frigateWeight: 0.18,
      droneWeight: 0.22,
      hasBoss: true,
      bossVariant: 'pyramid',
      speedScale: 1.1,
      enemyHpScale: 1.08,
      attackTokenLimit: 3,
    };
  }
  if (w === 4) {
    return {
      wave: 4,
      title: BOSS_VARIANTS.carrier.title,
      targetKills: BOSS_VARIANTS.carrier.turretCount,
      maxConcurrent: 6,
      spawnInterval: 2.45,
      interceptorWeight: 0.34,
      corvetteWeight: 0.18,
      frigateWeight: 0.18,
      droneWeight: 0.3,
      hasBoss: true,
      bossVariant: 'carrier',
      speedScale: 1.12,
      enemyHpScale: 1.12,
      attackTokenLimit: 3,
    };
  }
  if (w === 5) {
    return {
      wave: 5,
      title: BOSS_VARIANTS.dreadnought.title,
      targetKills: BOSS_VARIANTS.dreadnought.turretCount,
      maxConcurrent: 5,
      spawnInterval: 2.35,
      interceptorWeight: 0.38,
      corvetteWeight: 0.22,
      frigateWeight: 0.2,
      droneWeight: 0.2,
      hasBoss: true,
      bossVariant: 'dreadnought',
      speedScale: 1.15,
      enemyHpScale: 1.16,
      attackTokenLimit: 3,
    };
  }
  if (w === 6) {
    return {
      wave: 6,
      title: BOSS_VARIANTS.prism.title,
      targetKills: BOSS_VARIANTS.prism.turretCount,
      maxConcurrent: 6,
      spawnInterval: 2.25,
      interceptorWeight: 0.34,
      corvetteWeight: 0.22,
      frigateWeight: 0.2,
      droneWeight: 0.24,
      hasBoss: true,
      bossVariant: 'prism',
      speedScale: 1.18,
      enemyHpScale: 1.2,
      attackTokenLimit: 4,
    };
  }
  if (w === 7) {
    return {
      wave: 7,
      title: BOSS_VARIANTS.sphere.title,
      targetKills: BOSS_VARIANTS.sphere.turretCount,
      maxConcurrent: 6,
      spawnInterval: 2.2,
      interceptorWeight: 0.36,
      corvetteWeight: 0.2,
      frigateWeight: 0.2,
      droneWeight: 0.24,
      hasBoss: true,
      bossVariant: 'sphere',
      speedScale: 1.2,
      enemyHpScale: 1.24,
      attackTokenLimit: 4,
    };
  }
  // Endless waves cycle through all 6 distinct bosses smoothly
  const extra = w - CAMPAIGN_WAVES;
  const bossCycle: BossVariant[] = ['ring', 'pyramid', 'carrier', 'dreadnought', 'prism', 'sphere'];
  const isBossWave = extra % 2 === 0;
  const bossVariant = bossCycle[Math.floor((extra - 1) / 2) % bossCycle.length];
  return {
    wave: w,
    title: isBossWave ? `防衛戦・第${w}波 ${BOSS_VARIANTS[bossVariant].name}` : `防衛戦・第${w}波`,
    targetKills: isBossWave ? BOSS_VARIANTS[bossVariant].turretCount : 12 + extra * 2,
    maxConcurrent: Math.min(9, 6 + Math.floor(extra * 0.7)),
    spawnInterval: Math.max(0.85, 1.35 - extra * 0.08),
    interceptorWeight: 0.32,
    corvetteWeight: 0.24,
    frigateWeight: 0.22,
    droneWeight: 0.22,
    hasBoss: isBossWave,
    bossVariant: isBossWave ? bossVariant : undefined,
    speedScale: 1.2 + Math.min(0.4, extra * 0.05),
    enemyHpScale: 1.26 + extra * 0.12,
    attackTokenLimit: Math.min(5, 3 + Math.floor(extra / 2)),
  };
}

export function pickEnemyArchetype(config: WaveConfig, roll: number): Exclude<EnemyArchetype, 'turret'> {
  const r = Math.max(0, Math.min(0.999999, roll));
  const total = config.interceptorWeight + config.corvetteWeight + config.frigateWeight + config.droneWeight;
  const normalized = r * total;
  if (normalized < config.interceptorWeight) return 'interceptor';
  if (normalized < config.interceptorWeight + config.corvetteWeight) return 'corvette';
  if (normalized < config.interceptorWeight + config.corvetteWeight + config.frigateWeight) return 'frigate';
  return 'drone';
}

export interface ScoreUpdate {
  score: number;
  combo: number;
  comboTimer: number;
  awarded: number;
}

export function applyKillScore(
  currentScore: number,
  currentCombo: number,
  archetype: EnemyArchetype
): ScoreUpdate {
  const nextCombo = Math.min(MAX_COMBO, Math.max(1, currentCombo + 1));
  const awarded = Math.round(ARCHETYPE_BASE_SCORE[archetype] * (1 + (nextCombo - 1) * 0.25));
  return {
    score: currentScore + awarded,
    combo: nextCombo,
    comboTimer: COMBO_DECAY_SECONDS,
    awarded,
  };
}

export function decayComboTimer(
  combo: number,
  comboTimer: number,
  dt: number
): { combo: number; comboTimer: number } {
  if (combo <= 0) return { combo: 0, comboTimer: 0 };
  const nextTimer = comboTimer - dt;
  if (nextTimer <= 0) {
    return { combo: 0, comboTimer: 0 };
  }
  return { combo, comboTimer: nextTimer };
}

export interface PlayerVitalState {
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  timeSinceHit: number;
  damageTaken: number;
}

export function applyDamageToPlayer(
  state: PlayerVitalState,
  rawDamage: number,
  evading: boolean
): { state: PlayerVitalState; actualDamage: number; dead: boolean } {
  if (rawDamage <= 0 || state.hull <= 0) {
    return { state, actualDamage: 0, dead: state.hull <= 0 };
  }
  const scaled = evading ? rawDamage * 0.25 : rawDamage;
  const absorbedByShield = Math.min(state.shield, scaled);
  const remainingDamage = scaled - absorbedByShield;
  const nextShield = Math.max(0, state.shield - absorbedByShield);
  const nextHull = Math.max(0, state.hull - remainingDamage);
  return {
    state: {
      ...state,
      shield: nextShield,
      hull: nextHull,
      timeSinceHit: 0,
      damageTaken: state.damageTaken + Math.round(scaled),
    },
    actualDamage: scaled,
    dead: nextHull <= 0,
  };
}

export function stepPlayerShieldRegen(state: PlayerVitalState, dt: number): PlayerVitalState {
  if (state.hull <= 0) return state;
  const nextTime = state.timeSinceHit + dt;
  if (nextTime < SHIELD_REGEN_DELAY || state.shield >= state.maxShield) {
    return { ...state, timeSinceHit: nextTime };
  }
  return {
    ...state,
    timeSinceHit: nextTime,
    shield: Math.min(state.maxShield, state.shield + SHIELD_REGEN_RATE * dt),
  };
}

export function segmentSphereDistanceSq(
  p0: Vec3Like,
  p1: Vec3Like,
  center: Vec3Like
): number {
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const vz = p1.z - p0.z;
  const wx = center.x - p0.x;
  const wy = center.y - p0.y;
  const wz = center.z - p0.z;

  const lenSq = vx * vx + vy * vy + vz * vz;
  if (lenSq <= 1e-8) {
    return wx * wx + wy * wy + wz * wz;
  }
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy + wz * vz) / lenSq));
  const cx = p0.x + t * vx - center.x;
  const cy = p0.y + t * vy - center.y;
  const cz = p0.z + t * vz - center.z;
  return cx * cx + cy * cy + cz * cz;
}

export function segmentHitsSphere(
  p0: Vec3Like,
  p1: Vec3Like,
  center: Vec3Like,
  radius: number
): boolean {
  return segmentSphereDistanceSq(p0, p1, center) <= radius * radius;
}

export function isProjectedInFront(ndcZ: number): boolean {
  return Number.isFinite(ndcZ) && ndcZ >= -1 && ndcZ <= 1;
}

export function computeOffscreenIndicatorAngle(ndcX: number, ndcY: number, ndcZ: number): number {
  const flip = ndcZ > 1 ? -1 : 1;
  const dx = ndcX * flip;
  const dy = ndcY * flip;
  return Math.atan2(-dy, dx);
}

export function computeLeadPoint(
  shooter: Vec3Like,
  target: Vec3Like,
  targetVel: Vec3Like,
  projectileSpeed: number
): Vec3Like {
  if (projectileSpeed <= 1e-4) return { ...target };
  const dx = target.x - shooter.x;
  const dy = target.y - shooter.y;
  const dz = target.z - shooter.z;
  const dist = Math.hypot(dx, dy, dz);
  const t = Math.min(1.6, dist / projectileSpeed);
  return {
    x: target.x + targetVel.x * t,
    y: target.y + targetVel.y * t,
    z: target.z + targetVel.z * t,
  };
}

export function computeBodyState(mode: string): 'title' | 'playing' | 'paused' | 'gameover' {
  if (mode === 'title') return 'title';
  if (mode === 'playing') return 'playing';
  if (mode === 'paused') return 'paused';
  return 'gameover';
}

export function formatScore(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('en-US');
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clampInsideArena(
  pos: Vec3Like,
  center: Vec3Like,
  maxRadius: number
): Vec3Like {
  const dx = pos.x - center.x;
  const dy = pos.y - center.y;
  const dz = pos.z - center.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq <= maxRadius * maxRadius) {
    return { x: pos.x, y: pos.y, z: pos.z };
  }
  const dist = Math.sqrt(distSq);
  const scale = maxRadius / dist;
  return {
    x: center.x + dx * scale,
    y: center.y + dy * scale,
    z: center.z + dz * scale,
  };
}

export function wrapAngleDelta(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeIterativeLeadPoint(
  shooter: Vec3Like,
  target: Vec3Like,
  targetVel: Vec3Like,
  projectileSpeed: number
): Vec3Like {
  if (projectileSpeed <= 1e-4) return { ...target };
  let t = Math.min(1.6, Math.hypot(target.x - shooter.x, target.y - shooter.y, target.z - shooter.z) / projectileSpeed);
  // Two fixed-point refinement iterations give crisp ballistic lead on crossing targets
  for (let i = 0; i < 2; i++) {
    const px = target.x + targetVel.x * t;
    const py = target.y + targetVel.y * t;
    const pz = target.z + targetVel.z * t;
    const d = Math.hypot(px - shooter.x, py - shooter.y, pz - shooter.z);
    t = Math.min(1.6, d / projectileSpeed);
  }
  return {
    x: target.x + targetVel.x * t,
    y: target.y + targetVel.y * t,
    z: target.z + targetVel.z * t,
  };
}

export function computeAutoTrackScore(
  forwardDot: number,
  distance: number,
  isBossPart: boolean,
  isStickyTarget = false
): number {
  // Only consider enemies reasonably ahead of the nose so camera never whips sharply
  if (!Number.isFinite(distance) || distance <= 0) return -1;
  if (forwardDot < 0.55) return 0;
  const coneT = (forwardDot - 0.55) / 0.45;
  const angleWeight = coneT * coneT;
  const distFactor = 1 / (1 + distance * 0.009);
  const bossBonus = isBossPart ? 1.2 : 1.0;
  const stickyBonus = isStickyTarget ? 1.22 : 1.0;
  return angleWeight * distFactor * bossBonus * stickyBonus;
}

export function pushoutFromLocalBox(
  localPoint: Vec3Like,
  box: LocalBoxBounds,
  radius: number
): { normal: Vec3Like; penetration: number } | null {
  const dx = localPoint.x - box.offsetX;
  const dy = localPoint.y - box.offsetY;
  const dz = localPoint.z - box.offsetZ;

  const ex = box.halfX + radius;
  const ey = box.halfY + radius;
  const ez = box.halfZ + radius;

  if (Math.abs(dx) >= ex || Math.abs(dy) >= ey || Math.abs(dz) >= ez) {
    return null;
  }

  const penX = ex - Math.abs(dx);
  const penY = ey - Math.abs(dy);
  const penZ = ez - Math.abs(dz);

  if (penX <= penY && penX <= penZ) {
    return { normal: { x: dx >= 0 ? 1 : -1, y: 0, z: 0 }, penetration: penX };
  }
  if (penY <= penX && penY <= penZ) {
    return { normal: { x: 0, y: dy >= 0 ? 1 : -1, z: 0 }, penetration: penY };
  }
  return { normal: { x: 0, y: 0, z: dz >= 0 ? 1 : -1 }, penetration: penZ };
}

export function segmentHitsLocalBox(
  p0: Vec3Like,
  p1: Vec3Like,
  box: LocalBoxBounds,
  radius: number
): number | null {
  const minX = box.offsetX - box.halfX - radius;
  const maxX = box.offsetX + box.halfX + radius;
  const minY = box.offsetY - box.halfY - radius;
  const maxY = box.offsetY + box.halfY + radius;
  const minZ = box.offsetZ - box.halfZ - radius;
  const maxZ = box.offsetZ + box.halfZ + radius;

  const dirX = p1.x - p0.x;
  const dirY = p1.y - p0.y;
  const dirZ = p1.z - p0.z;

  let tMin = 0;
  let tMax = 1;

  const slab = (orig: number, dir: number, bMin: number, bMax: number): boolean => {
    if (Math.abs(dir) < 1e-8) {
      return orig >= bMin && orig <= bMax;
    }
    let t1 = (bMin - orig) / dir;
    let t2 = (bMax - orig) / dir;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    return tMin <= tMax;
  };

  if (!slab(p0.x, dirX, minX, maxX)) return null;
  if (!slab(p0.y, dirY, minY, maxY)) return null;
  if (!slab(p0.z, dirZ, minZ, maxZ)) return null;
  return tMin;
}

export function computeRadarRelative(
  dxWorld: number,
  dzWorld: number,
  yaw: number,
  maxRange: number
): { dx: number; dz: number } {
  // Rotate world delta into ship local XZ plane where +dx is right and -dz is forward
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const localX = dxWorld * cosY - dzWorld * sinY;
  const localZ = dxWorld * sinY + dzWorld * cosY;
  const nx = localX / maxRange;
  const nz = localZ / maxRange;
  const len = Math.hypot(nx, nz);
  if (len > 1) {
    return { dx: nx / len, dz: nz / len };
  }
  return { dx: nx, dz: nz };
}
