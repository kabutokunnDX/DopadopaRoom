// 権威シミュレーション。THREE/DOM非依存、入力コマンドと固定tickだけで進む
import { getWeapon, type Vec3Tuple, type WeaponDef } from './weapons.ts';
import { SPAWN, type SolidAABB } from './layout.ts';

export const TICK = 1 / 60;
export const FREEZE_TIME = 2.0;
export const ROUND_TIME = 90.0;
export const ROUND_END_TIME = 2.5;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.12;
export const FIRE_BUFFER = 0.1;

export const GRENADE_SPEED = 22.5;
export const GRENADE_UP_BOOST = 6.0;
export const GRENADE_GRAVITY = 15.0;
export const GRENADE_FUSE = 2.15;
export const GRENADE_RADIUS = 6.0;
export const GRENADE_MAX_DAMAGE = 95;
export const GRENADE_BOUNCE = 0.45;
export const GRENADE_FRICTION = 0.72;
export const GRENADE_R = 0.14;

export type HitPart = 'head' | 'body' | 'legs';
export type RoundPhase = 'freeze' | 'live' | 'roundEnd' | 'matchEnd';
export type RoundReason = 'kill' | 'headshot' | 'time' | 'grenade' | 'knife';

export interface RoundLoadout {
  weapon: string;
  slots: string[];
  maxShield: number;
  grenades: number;
}

/**
 * ラウンド進行に応じた武器スロット・シールド・グレネード構成
 * どのラウンドでもピストル（glock19）とコンバットナイフ（knife）へ自由に切替可能
 */
export function getRoundLoadout(round: number): RoundLoadout {
  if (round <= 1) {
    return { weapon: 'glock19', slots: ['glock19', 'knife'], maxShield: 0, grenades: 1 };
  }
  if (round === 2) {
    return { weapon: 'glock19', slots: ['glock19', 'knife'], maxShield: 25, grenades: 1 };
  }
  if (round === 3) {
    return { weapon: 'ak47', slots: ['ak47', 'glock19', 'knife'], maxShield: 50, grenades: 1 };
  }
  if (round === 4) {
    return { weapon: 'ak47', slots: ['ak47', 'glock19', 'knife'], maxShield: 75, grenades: 2 };
  }
  return { weapon: 'ak47', slots: ['ak47', 'glock19', 'knife'], maxShield: 100, grenades: 2 };
}

export interface PlayerState {
  id: number;
  score: number;
  weapon: string;
  slots: string[];
  ammoByWeapon: Record<string, number>;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  shield: number;
  maxShield: number;
  grenades: number;
  grenadeHeld: boolean;
  ammo: number;
  reload: number;
  cool: number;
  held: boolean;
  crouch: boolean;
  ads: boolean;
  coyote: number;
  jumpBuf: number;
  fireBuf: number;
  respawn: number;
  kills: number;
  headshots: number;
  shots: number;
  hits: number;
}

export interface GrenadeEntity {
  id: number;
  owner: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number;
}

export interface PlayerCommand {
  yaw: number;
  pitch: number;
  mx: number;
  my: number;
  jump: boolean;
  crouch: boolean;
  walk: boolean;
  reload: boolean;
  fire: boolean;
  ads?: boolean;
  grenade?: boolean;
  switchWeapon?: string;
}

export interface GameState {
  tick: number;
  round: number;
  roundsToWin: number;
  phase: RoundPhase;
  phaseTime: number;
  roundWinner: number | 'draw' | null;
  roundReason: RoundReason | null;
  sideSwapped: boolean;
  nextGrenadeId: number;
  grenades: GrenadeEntity[];
  players: [PlayerState, PlayerState];
}

export type SimEvent =
  | { type: 'shot'; by: number; to: Vec3Tuple; part: HitPart | null; shieldHit?: boolean; melee?: boolean }
  | { type: 'kill'; by: number; part: HitPart | 'grenade' | 'knife' }
  | { type: 'reload'; by: number }
  | { type: 'weaponSwitch'; by: number; weapon: string }
  | {
      type: 'roundStart';
      round: number;
      sideSwapped: boolean;
      weapon: string;
      maxShield: number;
      grenades: number;
    }
  | { type: 'roundLive'; round: number }
  | { type: 'roundEnd'; round: number; winner: number | 'draw'; reason: RoundReason }
  | { type: 'matchEnd'; winner: number; scores: [number, number] }
  | { type: 'grenadeThrow'; id: number; by: number }
  | { type: 'grenadeBounce'; pos: Vec3Tuple }
  | {
      type: 'grenadeExplode';
      pos: Vec3Tuple;
      radius: number;
      by: number;
      damaged: Array<{ id: number; amount: number; shieldHit: boolean }>;
    };

export const eye = (p: Pick<PlayerState, 'crouch'>): number => (p.crouch ? 1.15 : 1.62);

const HITBOX: Array<[HitPart, number, number, number]> = [
  ['head', 1.5, 1.84, 0.16],
  ['body', 0.9, 1.5, 0.28],
  ['legs', 0, 0.9, 0.22],
];

export function computeGrenadeLaunch(
  p: Pick<PlayerState, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'crouch'>,
): { origin: Vec3Tuple; velocity: Vec3Tuple } {
  const cy = Math.cos(p.pitch);
  const sy = Math.sin(p.pitch);
  const fx = -Math.sin(p.yaw) * cy;
  const fy = sy;
  const fz = -Math.cos(p.yaw) * cy;
  const rx = Math.cos(p.yaw);
  const rz = -Math.sin(p.yaw);
  return {
    origin: [p.x + fx * 0.45 + rx * 0.16, p.y + eye(p) - 0.12 + fy * 0.25, p.z + fz * 0.45 + rz * 0.16],
    velocity: [fx * GRENADE_SPEED, fy * GRENADE_SPEED + GRENADE_UP_BOOST, fz * GRENADE_SPEED],
  };
}

function stepGrenadeBody(
  body: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  solids: SolidAABB[],
  dt: number,
): boolean {
  let bounced = false;
  body.vy -= GRENADE_GRAVITY * dt;

  const nx = body.x + body.vx * dt;
  const ny = body.y + body.vy * dt;
  const nz = body.z + body.vz * dt;

  const hitsSolid = (x: number, y: number, z: number) =>
    solids.some(
      (s) =>
        x + GRENADE_R > s.min[0] &&
        x - GRENADE_R < s.max[0] &&
        y + GRENADE_R > s.min[1] &&
        y - GRENADE_R < s.max[1] &&
        z + GRENADE_R > s.min[2] &&
        z - GRENADE_R < s.max[2],
    );

  if (hitsSolid(nx, body.y, body.z)) {
    if (Math.abs(body.vx) > 0.6) bounced = true;
    body.vx = -body.vx * GRENADE_BOUNCE;
    body.vz *= GRENADE_FRICTION;
  } else {
    body.x = nx;
  }

  if (hitsSolid(body.x, body.y, nz)) {
    if (Math.abs(body.vz) > 0.6) bounced = true;
    body.vz = -body.vz * GRENADE_BOUNCE;
    body.vx *= GRENADE_FRICTION;
  } else {
    body.z = nz;
  }

  if (ny - GRENADE_R <= 0) {
    body.y = GRENADE_R;
    if (Math.abs(body.vy) > 0.8) bounced = true;
    body.vy = Math.abs(body.vy) > 0.8 ? -body.vy * GRENADE_BOUNCE : 0;
    body.vx *= GRENADE_FRICTION;
    body.vz *= GRENADE_FRICTION;
  } else if (hitsSolid(body.x, ny, body.z)) {
    if (Math.abs(body.vy) > 0.8) bounced = true;
    body.vy = -body.vy * GRENADE_BOUNCE;
    body.vx *= GRENADE_FRICTION;
    body.vz *= GRENADE_FRICTION;
  } else {
    body.y = ny;
  }

  return bounced;
}

/**
 * 一人称でのグレネード弾道プレビュー（実弾道と同一の物理ステップを使用）
 */
export function simulateGrenadeTrajectory(
  p: Pick<PlayerState, 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'crouch'>,
  solids: SolidAABB[],
  maxSteps = 48,
  stepDt = 0.04,
): { points: Vec3Tuple[]; impact: Vec3Tuple; bounced: boolean } {
  const { origin, velocity } = computeGrenadeLaunch(p);
  const body = {
    x: origin[0],
    y: origin[1],
    z: origin[2],
    vx: velocity[0],
    vy: velocity[1],
    vz: velocity[2],
  };
  const points: Vec3Tuple[] = [[body.x, body.y, body.z]];
  let impact: Vec3Tuple = [body.x, body.y, body.z];
  let bounced = false;
  let elapsed = 0;

  for (let i = 0; i < maxSteps && elapsed < GRENADE_FUSE; i++) {
    const hit = stepGrenadeBody(body, solids, stepDt);
    elapsed += stepDt;
    points.push([body.x, body.y, body.z]);
    if (hit && !bounced) {
      bounced = true;
      impact = [body.x, body.y, body.z];
    }
  }
  if (!bounced) {
    impact = [body.x, body.y, body.z];
  }
  return { points, impact, bounced };
}

export function spawn(p: PlayerState, spawnSlot = p.id, loadout?: RoundLoadout): void {
  const [x, z, yaw] = SPAWN[spawnSlot];
  if (loadout) {
    p.weapon = loadout.weapon;
    p.slots = [...loadout.slots];
    p.ammoByWeapon = {};
    for (const wid of loadout.slots) {
      p.ammoByWeapon[wid] = getWeapon(wid).mag;
    }
    p.maxShield = loadout.maxShield;
    p.grenades = loadout.grenades;
  } else {
    p.ammoByWeapon[p.weapon] = getWeapon(p.weapon).mag;
  }
  Object.assign(p, {
    x,
    z,
    yaw,
    y: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    pitch: 0,
    hp: 100,
    shield: p.maxShield,
    grenadeHeld: false,
    ammo: getWeapon(p.weapon).mag,
    reload: 0,
    cool: 0,
    held: false,
    crouch: false,
    ads: false,
    coyote: COYOTE_TIME,
    jumpBuf: 0,
    fireBuf: 0,
    respawn: 0,
  });
}

export function startRound(state: GameState, roundNum: number, events?: SimEvent[]): void {
  state.round = roundNum;
  // 2ラウンドごとにスポーン陣営を交代
  state.sideSwapped = Math.floor((roundNum - 1) / 2) % 2 === 1;
  state.phase = 'freeze';
  state.phaseTime = FREEZE_TIME;
  state.roundWinner = null;
  state.roundReason = null;
  state.grenades = [];
  const loadout = getRoundLoadout(roundNum);
  for (const p of state.players) {
    const slot = state.sideSwapped ? 1 - p.id : p.id;
    spawn(p, slot, loadout);
  }
  events?.push({
    type: 'roundStart',
    round: state.round,
    sideSwapped: state.sideSwapped,
    weapon: loadout.weapon,
    maxShield: loadout.maxShield,
    grenades: loadout.grenades,
  });
}

export function createState(roundsToWin = 5): GameState {
  const mk = (id: number): PlayerState => ({
    id,
    score: 0,
    weapon: 'glock19',
    slots: ['glock19', 'knife'],
    ammoByWeapon: { glock19: 17, knife: 1 },
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    hp: 100,
    shield: 0,
    maxShield: 0,
    grenades: 1,
    grenadeHeld: false,
    ammo: 17,
    reload: 0,
    cool: 0,
    held: false,
    crouch: false,
    ads: false,
    coyote: COYOTE_TIME,
    jumpBuf: 0,
    fireBuf: 0,
    respawn: 0,
    kills: 0,
    headshots: 0,
    shots: 0,
    hits: 0,
  });
  const state: GameState = {
    tick: 0,
    round: 1,
    roundsToWin,
    phase: 'freeze',
    phaseTime: FREEZE_TIME,
    roundWinner: null,
    roundReason: null,
    sideSwapped: false,
    nextGrenadeId: 1,
    grenades: [],
    players: [mk(0), mk(1)],
  };
  startRound(state, 1);
  return state;
}

export function rayBox(o: Vec3Tuple, d: Vec3Tuple, min: Vec3Tuple, max: Vec3Tuple): number {
  let a = 0;
  let b = Infinity;
  for (let i = 0; i < 3; i++) {
    const inv = 1 / (d[i] || 1e-9);
    let t = (min[i] - o[i]) * inv;
    let u = (max[i] - o[i]) * inv;
    if (t > u) [t, u] = [u, t];
    a = Math.max(a, t);
    b = Math.min(b, u);
    if (a > b) return Infinity;
  }
  return a;
}

const over = (s: SolidAABB, x: number, z: number): boolean =>
  x + 0.35 > s.min[0] && x - 0.35 < s.max[0] && z + 0.35 > s.min[2] && z - 0.35 < s.max[2];

function move(
  p: PlayerState,
  c: PlayerCommand,
  solids: SolidAABB[],
  dt: number,
  allowMove: boolean,
): void {
  const w = getWeapon(p.weapon);
  p.yaw = c.yaw;
  p.pitch = c.pitch;
  p.crouch = c.crouch;
  p.ads = Boolean(c.ads) && !p.grenadeHeld && !w.melee;

  if (!allowMove) {
    p.vx = 0;
    p.vz = 0;
    return;
  }

  const baseSpeed = p.crouch ? 2.3 : p.ads ? 3.2 : c.walk ? 2.8 : 5.3;
  const maxSpeed = baseSpeed * w.moveSpeed;
  const len = Math.max(1, Math.hypot(c.mx, c.my));
  const sn = Math.sin(p.yaw);
  const cs = Math.cos(p.yaw);
  const tx = ((c.mx * cs - c.my * sn) / len) * maxSpeed;
  const tz = ((-c.mx * sn - c.my * cs) / len) * maxSpeed;

  const accel = Math.hypot(c.mx, c.my) > 0.01 ? 18 : 22;
  const k = 1 - Math.exp(-accel * dt);
  p.vx += (tx - p.vx) * k;
  p.vz += (tz - p.vz) * k;

  const dx = p.vx * dt;
  const dz = p.vz * dt;
  const blocked = (x: number, z: number) => solids.some((s) => s.max[1] > p.y + 0.4 && over(s, x, z));
  if (!blocked(p.x + dx, p.z)) p.x += dx;
  else p.vx = 0;
  if (!blocked(p.x, p.z + dz)) p.z += dz;
  else p.vz = 0;

  let floor = 0;
  for (const s of solids) {
    if (s.max[1] <= p.y + 0.4 && over(s, p.x, p.z)) floor = Math.max(floor, s.max[1]);
  }
  const grounded = p.y <= floor + 0.015;
  p.coyote = grounded ? COYOTE_TIME : Math.max(0, p.coyote - dt);

  if (c.jump) p.jumpBuf = JUMP_BUFFER;
  else p.jumpBuf = Math.max(0, p.jumpBuf - dt);

  if (p.jumpBuf > 0 && p.coyote > 0) {
    p.vy = 5.25;
    p.coyote = 0;
    p.jumpBuf = 0;
  }

  p.vy -= 15 * dt;
  p.y += p.vy * dt;
  if (p.y <= floor) {
    p.y = floor;
    p.vy = 0;
  }
}

const rand = (n: number): number => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

function applyDamage(target: PlayerState, rawDamage: number): { shieldHit: boolean; killed: boolean } {
  let remaining = rawDamage;
  let shieldHit = false;
  if (target.shield > 0) {
    shieldHit = true;
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  if (remaining > 0) {
    target.hp = Math.max(0, target.hp - remaining);
  }
  return { shieldHit, killed: target.hp <= 0 };
}

function finishRound(
  state: GameState,
  winner: number | 'draw',
  reason: RoundReason,
  events: SimEvent[],
): void {
  if (state.phase === 'roundEnd' || state.phase === 'matchEnd') return;
  state.roundWinner = winner;
  state.roundReason = reason;
  if (typeof winner === 'number') {
    state.players[winner].score++;
  }
  events.push({ type: 'roundEnd', round: state.round, winner, reason });
  state.phase = 'roundEnd';
  state.phaseTime = ROUND_END_TIME;
}

function fire(
  state: GameState,
  p: PlayerState,
  w: WeaponDef,
  solids: SolidAABB[],
  spread: number,
  events: SimEvent[],
): void {
  if (!w.melee) p.shots++;
  const yaw = w.melee ? p.yaw : p.yaw + (rand(state.tick * 3 + p.id) - 0.5) * spread;
  const pit = w.melee ? p.pitch : p.pitch + (rand(state.tick * 7 + p.id) - 0.5) * spread;
  const o: Vec3Tuple = [p.x, p.y + eye(p), p.z];
  const d: Vec3Tuple = [
    -Math.sin(yaw) * Math.cos(pit),
    Math.sin(pit),
    -Math.cos(yaw) * Math.cos(pit),
  ];
  let dist = w.range;
  let part: HitPart | null = null;
  for (const s of solids) dist = Math.min(dist, rayBox(o, d, s.min, s.max));
  if (d[1] < 0) dist = Math.min(dist, -o[1] / d[1]);
  const e = state.players[1 - p.id];
  const k = e.crouch ? 0.72 : 1;
  if (e.hp > 0) {
    const rBonus = w.melee ? 0.22 : 0;
    for (const [name, y0, y1, r] of HITBOX) {
      const rr = r + rBonus;
      const t = rayBox(o, d, [e.x - rr, e.y + y0 * k, e.z - rr], [e.x + rr, e.y + y1 * k, e.z + rr]);
      if (t < dist) {
        dist = t;
        part = name;
      }
    }
  }
  let shieldHit = false;
  let killed = false;
  if (part) {
    if (!w.melee) p.hits++;
    const res = applyDamage(e, w.damage[part]);
    shieldHit = res.shieldHit;
    killed = res.killed;
  }
  events.push({
    type: 'shot',
    by: p.id,
    to: [o[0] + d[0] * dist, o[1] + d[1] * dist, o[2] + d[2] * dist],
    part,
    shieldHit,
    melee: w.melee,
  });
  if (killed && part) {
    e.respawn = ROUND_END_TIME;
    p.kills++;
    if (!w.melee && part === 'head') p.headshots++;
    events.push({ type: 'kill', by: p.id, part: w.melee ? 'knife' : part });
    finishRound(state, p.id, w.melee ? 'knife' : part === 'head' ? 'headshot' : 'kill', events);
  }
}

function updateGrenades(state: GameState, solids: SolidAABB[], dt: number, events: SimEvent[]): void {
  for (let i = state.grenades.length - 1; i >= 0; i--) {
    const g = state.grenades[i];
    const bounced = stepGrenadeBody(g, solids, dt);
    if (bounced) {
      events.push({ type: 'grenadeBounce', pos: [g.x, g.y, g.z] });
    }
    g.fuse -= dt;
    if (g.fuse <= 0) {
      state.grenades.splice(i, 1);
      const pos: Vec3Tuple = [g.x, g.y, g.z];
      const damaged: Array<{ id: number; amount: number; shieldHit: boolean }> = [];
      const killedIds: number[] = [];
      for (const target of state.players) {
        if (target.hp <= 0) continue;
        const tx = target.x;
        const ty = target.y + 1.0;
        const tz = target.z;
        const dx = tx - g.x;
        const dy = ty - g.y;
        const dz = tz - g.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > GRENADE_RADIUS) continue;
        const dir: Vec3Tuple = [dx / (dist || 1), dy / (dist || 1), dz / (dist || 1)];
        const blocked = solids.some((s) => rayBox(pos, dir, s.min, s.max) < dist - 0.25);
        const falloff = 1 - dist / GRENADE_RADIUS;
        const selfMul = target.id === g.owner ? 0.5 : 1;
        const coverMul = blocked ? 0.28 : 1;
        const amount = Math.round(GRENADE_MAX_DAMAGE * falloff * selfMul * coverMul);
        if (amount <= 0) continue;
        const res = applyDamage(target, amount);
        damaged.push({ id: target.id, amount, shieldHit: res.shieldHit });
        if (res.killed) {
          target.respawn = ROUND_END_TIME;
          killedIds.push(target.id);
        }
      }
      events.push({ type: 'grenadeExplode', pos, radius: GRENADE_RADIUS, by: g.owner, damaged });
      if (state.phase === 'live' && killedIds.length > 0) {
        if (killedIds.length === 2) {
          finishRound(state, 'draw', 'grenade', events);
        } else {
          const dead = killedIds[0];
          const winner = 1 - dead;
          if (winner === g.owner) {
            state.players[winner].kills++;
          }
          events.push({ type: 'kill', by: winner, part: 'grenade' });
          finishRound(state, winner, 'grenade', events);
        }
      }
    }
  }
}

function trySwitchWeapon(p: PlayerState, c: PlayerCommand, events: SimEvent[]): void {
  if (!c.switchWeapon || c.switchWeapon === p.weapon || !p.slots.includes(c.switchWeapon)) return;
  p.ammoByWeapon[p.weapon] = p.ammo;
  p.weapon = c.switchWeapon;
  const nw = getWeapon(p.weapon);
  p.ammo = p.ammoByWeapon[p.weapon] ?? nw.mag;
  p.reload = 0;
  p.cool = Math.max(p.cool, 0.16);
  p.fireBuf = 0;
  p.grenadeHeld = false;
  if (nw.melee) p.ads = false;
  events.push({ type: 'weaponSwitch', by: p.id, weapon: p.weapon });
}

export function step(
  state: GameState,
  cmds: [PlayerCommand, PlayerCommand],
  solids: SolidAABB[],
  dt = TICK,
): SimEvent[] {
  const events: SimEvent[] = [];
  state.tick++;

  if (state.phase === 'matchEnd') {
    return events;
  }

  state.phaseTime = Math.max(0, state.phaseTime - dt);

  if (state.phase === 'freeze') {
    for (const p of state.players) {
      trySwitchWeapon(p, cmds[p.id], events);
      move(p, cmds[p.id], solids, dt, false);
      p.cool = Math.max(0, p.cool - dt);
      p.grenadeHeld = false;
    }
    if (state.phaseTime <= 0) {
      state.phase = 'live';
      state.phaseTime = ROUND_TIME;
      events.push({ type: 'roundLive', round: state.round });
    }
    return events;
  }

  if (state.phase === 'roundEnd') {
    for (const p of state.players) {
      p.grenadeHeld = false;
      if (p.hp > 0) {
        move(p, cmds[p.id], solids, dt, true);
      }
    }
    updateGrenades(state, solids, dt, events);
    if (state.phaseTime <= 0) {
      const [p0, p1] = state.players;
      if (p0.score >= state.roundsToWin || p1.score >= state.roundsToWin) {
        state.phase = 'matchEnd';
        const winner = p0.score >= state.roundsToWin ? 0 : 1;
        events.push({ type: 'matchEnd', winner, scores: [p0.score, p1.score] });
      } else {
        startRound(state, state.round + 1, events);
      }
    }
    return events;
  }

  // 'live' phase
  for (const p of state.players) {
    if (state.phase !== 'live') break;
    const c = cmds[p.id];
    if (p.hp <= 0) continue;

    trySwitchWeapon(p, c, events);

    const w = getWeapon(p.weapon);

    const wantGrenade = Boolean(c.grenade);
    if (wantGrenade && !p.grenadeHeld && p.grenades > 0) {
      p.grenadeHeld = true;
      p.reload = 0;
    } else if (!wantGrenade && p.grenadeHeld) {
      p.grenadeHeld = false;
      if (p.grenades > 0) {
        p.grenades--;
        const { origin, velocity } = computeGrenadeLaunch(p);
        const gid = state.nextGrenadeId++;
        state.grenades.push({
          id: gid,
          owner: p.id,
          x: origin[0],
          y: origin[1],
          z: origin[2],
          vx: velocity[0],
          vy: velocity[1],
          vz: velocity[2],
          fuse: GRENADE_FUSE,
        });
        events.push({ type: 'grenadeThrow', id: gid, by: p.id });
      }
    }

    move(p, c, solids, dt, true);
    p.cool = Math.max(0, p.cool - dt);

    if (p.grenadeHeld) {
      p.held = c.fire;
      p.fireBuf = 0;
      continue;
    }

    if (!w.melee) {
      if (p.reload > 0) {
        p.reload = Math.max(0, p.reload - dt);
        if (p.reload <= 0) {
          p.ammo = w.mag;
          p.ammoByWeapon[p.weapon] = w.mag;
        }
      }
      if ((c.reload || p.ammo === 0) && p.reload <= 0 && p.ammo < w.mag) {
        p.reload = w.reload;
        events.push({ type: 'reload', by: p.id });
      }
    }

    const freshPress = c.fire && !p.held;
    if (freshPress || (w.auto && c.fire)) {
      p.fireBuf = FIRE_BUFFER;
    } else {
      p.fireBuf = Math.max(0, p.fireBuf - dt);
    }

    if (p.fireBuf > 0 && p.cool <= 0 && p.reload <= 0 && (w.melee || p.ammo > 0)) {
      p.fireBuf = 0;
      if (!w.melee) {
        p.ammo--;
        p.ammoByWeapon[p.weapon] = p.ammo;
      }
      p.cool = 60 / w.rpm;
      const moving = Math.hypot(p.vx, p.vz) > 0.6 || Math.abs(p.vy) > 0.2;
      const baseSpread = p.ads ? w.spread * 0.32 : w.spread;
      const movePenalty = moving ? (p.ads ? w.moveSpread * 0.35 : w.moveSpread * 0.85) : 0;
      const crouchFactor = p.crouch ? 0.72 : 1;
      fire(state, p, w, solids, (baseSpread + movePenalty) * crouchFactor, events);
    }
    p.held = c.fire;
  }

  updateGrenades(state, solids, dt, events);

  if (state.phase === 'live' && state.phaseTime <= 0) {
    const [p0, p1] = state.players;
    const t0 = p0.hp + p0.shield;
    const t1 = p1.hp + p1.shield;
    const winner = t0 > t1 ? 0 : t1 > t0 ? 1 : 'draw';
    finishRound(state, winner, 'time', events);
  }

  return events;
}
