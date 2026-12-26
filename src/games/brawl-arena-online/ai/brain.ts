import { DEFAULT_ARENA_BALANCE } from '../shared/balance.ts';
import { DEFAULT_ROOM_SETTINGS, hasLineOfSight } from '../shared/rules.ts';
import {
  CFG,
  blankInput,
  findNearestEnemy,
  getArenaWalls,
  getTeamSize,
  isEnemyIndex,
  solids,
  steerAroundWalls,
  type PlayerInput,
  type Rect,
  type SimState,
} from '../shared/sim.ts';

// v3 Brain: 7-fighter one-hot identity (incl. Cryo Knight / pack6),
// enemy ranged flag, non-leaky wallVision masking, wall-slide steering, and blizzard hazards.
export const AI_INPUT_SIZE = 39;
export const AI_HIDDEN_SIZE = 24;
export const AI_OUTPUT_SIZE = 10;

export const AI_WEIGHT_COUNT =
  AI_INPUT_SIZE * AI_HIDDEN_SIZE +
  AI_HIDDEN_SIZE +
  AI_HIDDEN_SIZE * AI_OUTPUT_SIZE +
  AI_OUTPUT_SIZE;

export const AI_STORAGE_KEY = 'brawl_arena_trained_ai_v3';
export const AI_LEGACY_STORAGE_KEY = 'brawl_arena_trained_ai_v2';
export const AI_SCHEMA_VERSION = 3;

export interface AiBehaviorStats {
  avgDist: number;
  atkRate: number;
  s1Rate: number;
  s2Rate: number;
  dodgeRate: number;
  ultRate: number;
  strafeBias: number;
}

export interface AiBrain {
  version: number;
  name: string;
  packId: number; // 0..6 or -1 for all-rounder
  generation: number;
  fitness: number;
  winRate: number;
  benchmarkWinRate?: number;
  benchmarkFitness?: number;
  totalMatches: number;
  updatedAt: number;
  inSize: number;
  hidSize: number;
  outSize: number;
  weights: number[]; // length === AI_WEIGHT_COUNT
  behavior?: AiBehaviorStats;
}

export type StoredAiLibrary = Record<string, AiBrain>;

const RAY_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0.7071, 0.7071],
  [0, 1],
  [-0.7071, 0.7071],
  [-1, 0],
  [-0.7071, -0.7071],
  [0, -1],
  [0.7071, -0.7071],
];

const MAX_RAY_DIST = 260;

function isRangedPack(packId: number): boolean {
  return packId === 1 || packId === 2 || packId === 5 || packId === 6 || packId === 7;
}

function randNormal(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

function raycastDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  walls: readonly Rect[]
): number {
  let minT = MAX_RAY_DIST;

  if (dx > 0.0001) minT = Math.min(minT, (CFG.W - ox) / dx);
  else if (dx < -0.0001) minT = Math.min(minT, -ox / dx);
  if (dy > 0.0001) minT = Math.min(minT, (CFG.H - oy) / dy);
  else if (dy < -0.0001) minT = Math.min(minT, -oy / dy);

  for (let i = 0; i < walls.length; i++) {
    const r = walls[i];
    const rx = r[0];
    const ry = r[1];
    const rw = r[2];
    const rh = r[3];

    let tMin = 0;
    let tMax = minT;

    if (Math.abs(dx) < 0.0001) {
      if (ox < rx || ox > rx + rw) continue;
    } else {
      const tx1 = (rx - ox) / dx;
      const tx2 = (rx + rw - ox) / dx;
      tMin = Math.max(tMin, Math.min(tx1, tx2));
      tMax = Math.min(tMax, Math.max(tx1, tx2));
    }

    if (Math.abs(dy) < 0.0001) {
      if (oy < ry || oy > ry + rh) continue;
    } else {
      const ty1 = (ry - oy) / dy;
      const ty2 = (ry + rh - oy) / dy;
      tMin = Math.max(tMin, Math.min(ty1, ty2));
      tMax = Math.min(tMax, Math.max(ty1, ty2));
    }

    if (tMax >= tMin && tMin >= 0 && tMin < minT) {
      minT = tMin;
    }
  }

  return clamp(minT / MAX_RAY_DIST, 0, 1);
}

export function createRandomWeights(): number[] {
  const w = new Array<number>(AI_WEIGHT_COUNT);
  const scale1 = Math.sqrt(2 / (AI_INPUT_SIZE + AI_HIDDEN_SIZE));
  const scale2 = Math.sqrt(2 / (AI_HIDDEN_SIZE + AI_OUTPUT_SIZE));
  const w1End = AI_INPUT_SIZE * AI_HIDDEN_SIZE;
  const b1End = w1End + AI_HIDDEN_SIZE;
  const w2End = b1End + AI_HIDDEN_SIZE * AI_OUTPUT_SIZE;

  for (let i = 0; i < AI_WEIGHT_COUNT; i++) {
    if (i < w1End) {
      w[i] = randNormal() * scale1;
    } else if (i < b1End) {
      w[i] = 0;
    } else if (i < w2End) {
      w[i] = randNormal() * scale2;
    } else {
      // Output biases: neutral for movement/aim (0..4), slightly calm negative for buttons (5..9)
      const oIdx = i - w2End;
      w[i] = oIdx >= 5 ? -0.4 : 0;
    }
  }
  return w;
}

export function createRandomBrain(packId: number, name?: string): AiBrain {
  return {
    version: AI_SCHEMA_VERSION,
    name: name || '新世代AI v3',
    packId,
    generation: 0,
    fitness: 0,
    winRate: 0,
    totalMatches: 0,
    updatedAt: Date.now(),
    inSize: AI_INPUT_SIZE,
    hidSize: AI_HIDDEN_SIZE,
    outSize: AI_OUTPUT_SIZE,
    weights: createRandomWeights(),
  };
}

export function cloneBrain(brain: AiBrain): AiBrain {
  return {
    ...brain,
    weights: brain.weights.slice(),
    ...(brain.behavior ? { behavior: { ...brain.behavior } } : {}),
  };
}

/**
 * Generates a sparse Gaussian perturbation vector for antithetic (+e / -e) evolution.
 * Mutating ~15-25% of weights preserves already-learned policies instead of destroying them.
 */
export function createSparsePerturbation(sigma: number, sparsity = 0.22): number[] {
  const delta = new Array<number>(AI_WEIGHT_COUNT);
  let touched = 0;
  for (let i = 0; i < AI_WEIGHT_COUNT; i++) {
    if (Math.random() < sparsity) {
      const jump = Math.random() < 0.04 ? sigma * 2.0 : sigma;
      delta[i] = randNormal() * jump;
      touched++;
    } else {
      delta[i] = 0;
    }
  }
  if (touched === 0) {
    delta[Math.floor(Math.random() * AI_WEIGHT_COUNT)] = randNormal() * sigma;
  }
  return delta;
}

export function applyPerturbation(
  base: readonly number[],
  delta: readonly number[],
  sign: 1 | -1
): number[] {
  const out = new Array<number>(base.length);
  for (let i = 0; i < base.length; i++) {
    out[i] = clamp(base[i] + delta[i] * sign, -6, 6);
  }
  return out;
}

export function mutateWeights(
  base: readonly number[],
  sigma: number,
  sparsity = 0.18
): number[] {
  const out = new Array<number>(base.length);
  let touched = 0;
  for (let i = 0; i < base.length; i++) {
    if (Math.random() < sparsity) {
      const step = Math.random() < 0.04 ? sigma * 2.1 : sigma;
      out[i] = clamp(base[i] + randNormal() * step, -6, 6);
      touched++;
    } else {
      out[i] = base[i];
    }
  }
  if (touched === 0) {
    const idx = Math.floor(Math.random() * base.length);
    out[idx] = clamp(base[idx] + randNormal() * sigma, -6, 6);
  }
  return out;
}

export function crossoverWeights(
  a: readonly number[],
  b: readonly number[],
  sigma: number,
  sparsity = 0.12
): number[] {
  const out = new Array<number>(a.length);
  for (let i = 0; i < a.length; i++) {
    const picked = Math.random() < 0.5 ? a[i] : b[i];
    if (Math.random() < sparsity) {
      out[i] = clamp(picked + randNormal() * sigma, -6, 6);
    } else {
      out[i] = picked;
    }
  }
  return out;
}

export function forwardNet(
  weights: readonly number[],
  inputs: ArrayLike<number>,
  out: Float32Array
): void {
  const H = AI_HIDDEN_SIZE;
  const I = AI_INPUT_SIZE;
  const O = AI_OUTPUT_SIZE;
  const b1Offset = I * H;
  const w2Offset = b1Offset + H;
  const b2Offset = w2Offset + H * O;

  const hidden = new Float32Array(H);
  for (let h = 0; h < H; h++) {
    let sum = weights[b1Offset + h];
    const row = h * I;
    for (let i = 0; i < I; i++) {
      sum += weights[row + i] * inputs[i];
    }
    hidden[h] = Math.tanh(sum);
  }

  for (let o = 0; o < O; o++) {
    let sum = weights[b2Offset + o];
    const row = w2Offset + o * H;
    for (let h = 0; h < H; h++) {
      sum += weights[row + h] * hidden[h];
    }
    out[o] = Math.tanh(sum);
  }
}

const obsBuf = new Float32Array(AI_INPUT_SIZE);
const actBuf = new Float32Array(AI_OUTPUT_SIZE);

export function extractObservation(
  S: SimState,
  idx: number,
  out: Float32Array
): {
  enemyDx: number;
  enemyDy: number;
  enemyDist: number;
  hasEnemy: boolean;
  canSee: boolean;
  isDark: boolean;
} {
  out.fill(0);
  const me = S.players[idx];
  if (!me || me.hp <= 0) {
    return {
      enemyDx: 1,
      enemyDy: 0,
      enemyDist: 999,
      hasEnemy: false,
      canSee: false,
      isDark: false,
    };
  }

  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const R = S.rules ?? DEFAULT_ROOM_SETTINGS;
  const maxHp = Math.max(1, Math.round(B.common.hp * R.hpMul));
  const walls = getArenaWalls(R.arenaId);
  const ts = getTeamSize(S);
  const myPack = S.packs[idx] ?? 0;

  const isDark = (me.dark ?? 0) > 0;
  const nearest = findNearestEnemy(S, idx, false);
  const en = nearest?.player ?? null;
  const enIdx = nearest?.index ?? -1;
  const enPack = enIdx >= 0 ? (S.packs[enIdx] ?? 0) : 0;
  const hasEnemy = Boolean(en);
  const rawDx = en ? en.x - me.x : me.fx * 200;
  const rawDy = en ? en.y - me.y : me.fy * 200;
  const dist = Math.hypot(rawDx, rawDy) || 1;
  const canSee = Boolean(
    en && !isDark && (R.wallVision || hasLineOfSight(me.x, me.y, en.x, en.y, walls))
  );

  const satReadyToFire = (me.satC ?? 0) > 0 && (me.satFireCd ?? 0) <= 0;

  // 0..7: Self status
  out[0] = clamp(me.hp / maxHp, 0, 1);
  out[1] = clamp(me.ult / 100, 0, 1);
  out[2] = me.cd.s1 <= 0 || satReadyToFire ? 1 : -clamp(me.cd.s1 / 220, 0, 1);
  out[3] = me.cd.s2 <= 0 ? 1 : -clamp(me.cd.s2 / 220, 0, 1);
  out[4] = me.cd.dodge <= 0 ? 1 : -clamp(me.cd.dodge / 120, 0, 1);
  out[5] = me.boost > 0 || me.swing > 0 || (me.ovT ?? 0) > 0 ? 1 : 0;
  out[6] = me.burrow > 0 || me.satC > 0 || (me.ultT ?? 0) > 0 ? 1 : 0;
  out[7] = canSee ? 1 : -1;

  // 8..15: Nearest enemy relative state (strictly masked when blind or hidden behind wall)
  if (en && canSee) {
    out[8] = rawDx / dist;
    out[9] = rawDy / dist;
    out[10] = clamp(dist / 650, 0, 1);
    out[11] = clamp(en.hp / maxHp, 0, 1);
    out[12] = clamp(en.ult / 100, 0, 1);
    out[13] = en.inv > 0 || en.burrow > 0 ? 1 : 0;
    out[14] = en.cd.s1 <= 0 || en.cd.s2 <= 0 ? 1 : 0;
    out[15] = isRangedPack(enPack) ? 1 : -1;
  } else {
    out[8] = 0;
    out[9] = 0;
    out[10] = 0.85;
    out[11] = 0.5;
    out[12] = 0;
    out[13] = 0;
    out[14] = 0;
    out[15] = 0;
  }

  // 16..22: Own character identity (one-hot) for all 7 fighters
  if (myPack >= 0 && myPack < 7) {
    out[16 + myPack] = 1;
  }

  // 23..30: 8-direction wall/edge raycasts
  for (let r = 0; r < RAY_DIRS.length; r++) {
    const dir = RAY_DIRS[r];
    out[23 + r] = raycastDistance(me.x, me.y, dir[0], dir[1], walls);
  }

  // 31..33: Nearest item (prioritized) or crate
  let targetX = 0;
  let targetY = 0;
  let bestTargetDist = 9999;
  let targetType = 0;
  for (let i = 0; i < S.items.length; i++) {
    const it = S.items[i];
    const d = Math.hypot(it.x - me.x, it.y - me.y);
    if (d < bestTargetDist) {
      bestTargetDist = d;
      targetX = it.x - me.x;
      targetY = it.y - me.y;
      targetType = 1;
    }
  }
  if (targetType === 0) {
    for (let i = 0; i < S.crates.length; i++) {
      const c = S.crates[i];
      const d = Math.hypot(c.x - me.x, c.y - me.y);
      if (d < bestTargetDist) {
        bestTargetDist = d;
        targetX = c.x - me.x;
        targetY = c.y - me.y;
        targetType = -0.5;
      }
    }
  }
  if (targetType !== 0 && bestTargetDist < 500) {
    out[31] = targetX / (bestTargetDist || 1);
    out[32] = targetY / (bestTargetDist || 1);
    out[33] = targetType;
  }

  // 34..36: Nearest enemy hazard (shot / bomb / black hole / blizzard)
  let hDist = 300;
  let hx = 0;
  let hy = 0;
  let hDanger = 0;
  for (let i = 0; i < S.shots.length; i++) {
    const s = S.shots[i];
    if (!isEnemyIndex(idx, s.o, ts)) continue;
    const d = Math.hypot(s.x - me.x, s.y - me.y);
    if (d < hDist) {
      hDist = d;
      hx = s.x - me.x;
      hy = s.y - me.y;
      hDanger = 1;
    }
  }
  for (let i = 0; i < S.bombs.length; i++) {
    const b = S.bombs[i];
    if (!isEnemyIndex(idx, b.o, ts)) continue;
    const d = Math.hypot(b.tx - me.x, b.ty - me.y);
    if (d < hDist) {
      hDist = d;
      hx = b.tx - me.x;
      hy = b.ty - me.y;
      hDanger = 0.85;
    }
  }
  const bhs = S.blackHoles ?? [];
  for (let i = 0; i < bhs.length; i++) {
    const bh = bhs[i];
    if (!isEnemyIndex(idx, bh.o, ts)) continue;
    const d = Math.hypot(bh.x - me.x, bh.y - me.y);
    if (d < hDist) {
      hDist = d;
      hx = bh.x - me.x;
      hy = bh.y - me.y;
      hDanger = 1;
    }
  }
  const bzs = S.blizzards ?? [];
  for (let i = 0; i < bzs.length; i++) {
    const bz = bzs[i];
    if (!isEnemyIndex(idx, bz.o, ts)) continue;
    const d = Math.hypot(bz.x - me.x, bz.y - me.y);
    if (d < hDist) {
      hDist = d;
      hx = bz.x - me.x;
      hy = bz.y - me.y;
      hDanger = 0.9;
    }
  }
  const mns = S.mines ?? [];
  for (let i = 0; i < mns.length; i++) {
    const m = mns[i];
    if (!isEnemyIndex(idx, m.o, ts)) continue;
    const d = Math.hypot(m.x - me.x, m.y - me.y);
    if (d < hDist) {
      hDist = d;
      hx = m.x - me.x;
      hy = m.y - me.y;
      hDanger = m.t >= m.armT ? 0.95 : 0.65;
    }
  }
  const trs = S.turrets ?? [];
  for (let i = 0; i < trs.length; i++) {
    const tr = trs[i];
    if (!isEnemyIndex(idx, tr.o, ts)) continue;
    const d = Math.hypot(tr.x - me.x, tr.y - me.y);
    if (d < hDist) {
      hDist = d;
      hx = tr.x - me.x;
      hy = tr.y - me.y;
      hDanger = 0.85;
    }
  }
  if (hDanger > 0) {
    out[34] = hx / (hDist || 1);
    out[35] = hy / (hDist || 1);
    out[36] = hDanger * (1 - clamp(hDist / 300, 0, 1));
  }

  // 37: Sharp close-range signal for spacing
  out[37] = canSee ? clamp((220 - dist) / 220, -1, 1) : 0;

  // 38: Round timer remaining
  const maxRoundTicks = Math.max(600, (R.roundTimeSec ?? 90) * 60);
  out[38] = clamp(S.timer / maxRoundTicks, 0, 1);

  return {
    enemyDx: canSee ? rawDx / dist : me.fx,
    enemyDy: canSee ? rawDy / dist : me.fy,
    enemyDist: dist,
    hasEnemy,
    canSee,
    isDark,
  };
}

export function computeAiInput(
  S: SimState,
  brain: AiBrain | readonly number[],
  idx = 1
): PlayerInput {
  const I = blankInput();
  if (S.phase !== 'fight') return I;

  const me = S.players[idx];
  if (!me || me.hp <= 0) return I;

  const weights = Array.isArray(brain) ? brain : (brain as AiBrain).weights;
  if (!weights || weights.length !== AI_WEIGHT_COUNT) return I;

  const { enemyDx, enemyDy, enemyDist, canSee, isDark } = extractObservation(S, idx, obsBuf);
  forwardNet(weights, obsBuf, actBuf);

  const approach = actBuf[0]; // -1 retreat .. +1 rush
  const strafe = actBuf[1]; // -1 left .. +1 right
  const freeX = actBuf[2];
  const freeY = actBuf[3];

  let rawMx = 0;
  let rawMy = 0;

  if (canSee && !isDark) {
    const perpX = -enemyDy;
    const perpY = enemyDx;
    rawMx = enemyDx * approach + perpX * strafe + freeX * 0.25;
    rawMy = enemyDy * approach + perpY * strafe + freeY * 0.25;
  } else {
    // Non-leaky navigation when enemy is behind a wall or blinded:
    // blend gentle arena-center pull with learned free steering so AI explores cleanly.
    const cx = CFG.W * 0.5 - me.x;
    const cy = CFG.H * 0.5 - me.y;
    const cl = Math.hypot(cx, cy) || 1;
    rawMx = freeX * 0.75 + (cx / cl) * 0.35 + me.fx * 0.25;
    rawMy = freeY * 0.75 + (cy / cl) * 0.35 + me.fy * 0.25;
  }

  const ml = Math.hypot(rawMx, rawMy);
  if (ml > 1) {
    rawMx /= ml;
    rawMy /= ml;
  }

  // Shared obstacle-avoidance wall-sliding so AI never grinds face-first into walls
  const sl = solids(S);
  const strafeSign = strafe >= 0 ? 1 : -1;
  const [mx, my] = steerAroundWalls(me.x, me.y, rawMx, rawMy, strafeSign, sl);

  I.mx = mx;
  I.my = my;

  if (canSee && !isDark) {
    const baseAng = Math.atan2(enemyDy, enemyDx);
    const aimAng = baseAng + actBuf[4] * 0.32;
    I.ax = Math.cos(aimAng);
    I.ay = Math.sin(aimAng);
    I.ap = clamp(enemyDist / 340, 0.15, 1);
  } else if (Math.hypot(mx, my) > 0.1) {
    const mvLen = Math.hypot(mx, my);
    I.ax = mx / mvLen;
    I.ay = my / mvLen;
    I.ap = 0.5;
  } else {
    I.ax = me.fx;
    I.ay = me.fy;
    I.ap = 0.5;
  }

  // Readiness-gated discrete triggers to stop 60Hz jittering & wasted actions
  const canFireSat = (me.satC ?? 0) > 0 && (me.satFireCd ?? 0) <= 0;
  const canS1 = me.cd.s1 <= 0 || canFireSat;
  const canS2 = me.cd.s2 <= 0;
  const canDodge = me.cd.dodge <= 0;
  const canUlt = me.ult >= 100;

  I.atk = canSee && actBuf[5] > 0.0 ? 1 : 0;
  I.s1 = canS1 && canSee && actBuf[6] > 0.15 ? 1 : 0;
  I.s2 = canS2 && (canSee || isRangedPack(S.packs[idx] ?? 0) === false) && actBuf[7] > 0.15 ? 1 : 0;
  I.dodge = canDodge && actBuf[8] > 0.25 ? 1 : 0;
  I.ult = canUlt && canSee && actBuf[9] > 0.15 ? 1 : 0;

  return I;
}

export function hasLegacyAiLibrary(): boolean {
  try {
    return Boolean(localStorage.getItem(AI_LEGACY_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadAiLibrary(): StoredAiLibrary {
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: StoredAiLibrary = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidBrain(v)) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveAiBrainToLibrary(slotKey: string, brain: AiBrain): StoredAiLibrary {
  const lib = loadAiLibrary();
  lib[slotKey] = {
    ...cloneBrain(brain),
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(lib));
  } catch {
    // ignore quota errors
  }
  return lib;
}

export function deleteAiBrainFromLibrary(slotKey: string): StoredAiLibrary {
  const lib = loadAiLibrary();
  delete lib[slotKey];
  try {
    localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(lib));
  } catch {
    // ignore
  }
  return lib;
}

export function isValidBrain(raw: unknown): raw is AiBrain {
  if (!raw || typeof raw !== 'object') return false;
  const o = raw as Record<string, unknown>;
  if (o.inSize !== AI_INPUT_SIZE || o.hidSize !== AI_HIDDEN_SIZE || o.outSize !== AI_OUTPUT_SIZE) {
    return false;
  }
  if (!Array.isArray(o.weights) || o.weights.length !== AI_WEIGHT_COUNT) return false;
  for (let i = 0; i < o.weights.length; i++) {
    if (typeof o.weights[i] !== 'number' || !Number.isFinite(o.weights[i])) return false;
  }
  return true;
}

export function describeBrainStyle(b: AiBehaviorStats | undefined): string {
  if (!b) return '解析待ち';
  const tags: string[] = [];
  if (b.avgDist < 135) tags.push('インファイト型');
  else if (b.avgDist > 260) tags.push('遠距離カイト型');
  else tags.push('バランス間合い型');

  if (b.s1Rate + b.s2Rate > 0.14) tags.push('スキル連打');
  if (b.dodgeRate > 0.06) tags.push('回避重視');
  if (b.atkRate > 0.35) tags.push('近接強気');
  return tags.slice(0, 2).join('・');
}
