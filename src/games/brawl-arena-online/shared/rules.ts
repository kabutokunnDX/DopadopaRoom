export type ArenaId = 'arenaA' | 'arenaB' | 'arenaC';
export type TeamSizeOption = 1 | 2;
export type WinRoundsOption = 1 | 2 | 3 | 4 | 5;
export type ItemDropRateOption = 0 | 0.25 | 0.5 | 1;
export type RoundTimeOption = 45 | 60 | 90 | 120;
export type UltChargeMulOption = 1 | 1.5 | 2 | 3;
export type HpMulOption = 0.5 | 1 | 1.5 | 2;

export interface ArenaMeta {
  id: ArenaId;
  name: string;
  subtitle: string;
  accentColor: string;
}

export const ARENA_META_LIST: readonly ArenaMeta[] = [
  {
    id: 'arenaA',
    name: 'Arena A',
    subtitle: 'バランス型（標準）',
    accentColor: '#38bdf8',
  },
  {
    id: 'arenaB',
    name: 'Arena B',
    subtitle: '要塞・回り込み型',
    accentColor: '#fb7185',
  },
  {
    id: 'arenaC',
    name: 'Arena C',
    subtitle: '高速オープン4柱型',
    accentColor: '#34d399',
  },
];

export interface ArenaRoomSettings {
  arenaId: ArenaId;
  teamSize: TeamSizeOption;
  winRounds: WinRoundsOption;
  wallVision: boolean;
  cratesEnabled: boolean;
  itemDropRate: ItemDropRateOption;
  roundTimeSec: RoundTimeOption;
  ultChargeMul: UltChargeMulOption;
  hpMul: HpMulOption;
}

export const DEFAULT_ROOM_SETTINGS: ArenaRoomSettings = {
  arenaId: 'arenaA',
  teamSize: 1, // 1vs1
  winRounds: 3, // BO5
  wallVision: true,
  cratesEnabled: true,
  itemDropRate: 0.5,
  roundTimeSec: 90,
  ultChargeMul: 1,
  hpMul: 1,
};

const VALID_ARENA_IDS: readonly ArenaId[] = ['arenaA', 'arenaB', 'arenaC'];
const VALID_TEAM_SIZES: readonly TeamSizeOption[] = [1, 2];
const VALID_WIN_ROUNDS: readonly WinRoundsOption[] = [1, 2, 3, 4, 5];
const VALID_ITEM_DROPS: readonly ItemDropRateOption[] = [0, 0.25, 0.5, 1];
const VALID_ROUND_TIMES: readonly RoundTimeOption[] = [45, 60, 90, 120];
const VALID_ULT_MULS: readonly UltChargeMulOption[] = [1, 1.5, 2, 3];
const VALID_HP_MULS: readonly HpMulOption[] = [0.5, 1, 1.5, 2];

function pickOption<T extends number>(raw: unknown, allowed: readonly T[], fallback: T): T {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  for (const opt of allowed) {
    if (Math.abs(n - opt) < 0.001) return opt;
  }
  return fallback;
}

function pickArenaId(raw: unknown): ArenaId {
  if (typeof raw === 'string' && (VALID_ARENA_IDS as readonly string[]).includes(raw)) {
    return raw as ArenaId;
  }
  return DEFAULT_ROOM_SETTINGS.arenaId;
}

export function getArenaLabel(arenaId: ArenaId | undefined): string {
  const found = ARENA_META_LIST.find((a) => a.id === arenaId);
  return found ? found.name : 'Arena A';
}

export function sanitizeRoomSettings(raw: unknown): ArenaRoomSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    arenaId: pickArenaId(src.arenaId),
    teamSize: pickOption(src.teamSize, VALID_TEAM_SIZES, DEFAULT_ROOM_SETTINGS.teamSize),
    winRounds: pickOption(src.winRounds, VALID_WIN_ROUNDS, DEFAULT_ROOM_SETTINGS.winRounds),
    wallVision:
      typeof src.wallVision === 'boolean' ? src.wallVision : DEFAULT_ROOM_SETTINGS.wallVision,
    cratesEnabled:
      typeof src.cratesEnabled === 'boolean'
        ? src.cratesEnabled
        : DEFAULT_ROOM_SETTINGS.cratesEnabled,
    itemDropRate: pickOption(
      src.itemDropRate,
      VALID_ITEM_DROPS,
      DEFAULT_ROOM_SETTINGS.itemDropRate
    ),
    roundTimeSec: pickOption(
      src.roundTimeSec,
      VALID_ROUND_TIMES,
      DEFAULT_ROOM_SETTINGS.roundTimeSec
    ),
    ultChargeMul: pickOption(
      src.ultChargeMul,
      VALID_ULT_MULS,
      DEFAULT_ROOM_SETTINGS.ultChargeMul
    ),
    hpMul: pickOption(src.hpMul, VALID_HP_MULS, DEFAULT_ROOM_SETTINGS.hpMul),
  };
}

export function cloneRoomSettings(src?: Partial<ArenaRoomSettings> | null): ArenaRoomSettings {
  return sanitizeRoomSettings(src ?? DEFAULT_ROOM_SETTINGS);
}

export function getBoLabel(winRounds: WinRoundsOption): string {
  return `BO${winRounds * 2 - 1}`;
}

export function formatRoomRulesParts(rules: ArenaRoomSettings): string[] {
  const r = sanitizeRoomSettings(rules);
  const parts: string[] = [
    getArenaLabel(r.arenaId),
    r.teamSize === 2 ? '2vs2' : '1vs1',
    `${getBoLabel(r.winRounds)} (${r.winRounds}本先取)`,
    r.wallVision ? '壁越し視認 ON' : '壁越し視認 OFF',
  ];

  if (!r.cratesEnabled) {
    parts.push('木箱 なし');
  } else if (r.itemDropRate === 0) {
    parts.push('アイテム なし');
  } else if (r.itemDropRate === 1) {
    parts.push('アイテム 確定');
  } else {
    parts.push(`アイテム ${Math.round(r.itemDropRate * 100)}%`);
  }

  parts.push(`${r.roundTimeSec}秒`);

  if (r.ultChargeMul !== 1) {
    parts.push(`ULT ${r.ultChargeMul}x`);
  }
  if (r.hpMul !== 1) {
    parts.push(`HP ${r.hpMul}x`);
  }
  return parts;
}

export type WallRect = readonly [number, number, number, number];

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1];

  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  walls: readonly WallRect[]
): boolean {
  for (const [rx, ry, rw, rh] of walls) {
    if (segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh)) {
      return false;
    }
  }
  return true;
}

export function raycastWalls(
  x: number,
  y: number,
  dx: number,
  dy: number,
  maxDist: number,
  walls: readonly WallRect[]
): number {
  let closest = maxDist;
  for (const [rx, ry, rw, rh] of walls) {
    let t0 = 0;
    let t1 = closest;
    const p = [-dx, dx, -dy, dy];
    const q = [x - rx, rx + rw - x, y - ry, ry + rh - y];
    let hit = true;
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) {
          hit = false;
          break;
        }
      } else {
        const t = q[i] / p[i];
        if (p[i] < 0) {
          if (t > t1) {
            hit = false;
            break;
          }
          if (t > t0) t0 = t;
        } else {
          if (t < t0) {
            hit = false;
            break;
          }
          if (t < t1) t1 = t;
        }
      }
    }
    if (hit && t0 >= 0 && t0 < closest) {
      closest = t0;
    }
  }
  return closest;
}

