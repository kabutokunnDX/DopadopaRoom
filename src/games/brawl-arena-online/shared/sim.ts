import {
  cloneArenaBalance,
  DEFAULT_ARENA_BALANCE,
  type ArenaBalanceConfig,
} from './balance.ts';
import {
  cloneRoomSettings,
  DEFAULT_ROOM_SETTINGS,
  hasLineOfSight,
  raycastWalls,
  type ArenaId,
  type ArenaRoomSettings,
} from './rules.ts';

export const MK = 0.85;

export const CFG = {
  W: Math.round(1600 * MK), // 1360
  H: Math.round(900 * MK),  // 765
  VW: 800,
  VH: 450,
  R: 14,
  HP: 100,
  ROUND: 5400, // 90s @ 60Hz
  COUNT: 150,  // 2.5s
  END: 150,    // 2.5s
  WIN: 3,      // BO5 (first to 3)
  SPD: 2.5,
  SPDMUL: 1.2,
  ATK: { cd: 18, dmg: 5, range: 44, cos: 0.62 },
  DODGE: { cd: 90, t: 10, spd: 8, inv: 14 },
  GAIN: { hit: 6, hurt: 10, tick: 0.04 },
  ITEM: { heal: 25, ult: 40, boost: 600, life: 900, drop: 0.5 },
} as const;

export const BOMB_MIN_DIST = DEFAULT_ARENA_BALANCE.pack1.s2MinDist;
export const BOMB_DIST_SPAN =
  DEFAULT_ARENA_BALANCE.pack1.s2MaxDist - DEFAULT_ARENA_BALANCE.pack1.s2MinDist;

export type { ArenaBalanceConfig, ArenaRoomSettings };

export type Rect = readonly [number, number, number, number];

function scaleRawWalls(raw: readonly Rect[]): readonly Rect[] {
  return raw.map(([x, y, a, b]) => [
    (x + a / 2) * MK - a / 2,
    (y + b / 2) * MK - b / 2,
    a,
    b,
  ]);
}

function scaleRawCrates(
  raw: readonly (readonly [number, number])[]
): readonly (readonly [number, number])[] {
  return raw.map(([x, y]) => [x * MK, y * MK]);
}

// Arena A (今のやつ・バランス標準)
const RAW_WALLS_A: readonly Rect[] = [
  [760, 90, 80, 24],
  [760, 786, 80, 24],
  [300, 380, 24, 140],
  [1276, 380, 24, 140],
  [560, 200, 24, 100],
  [1016, 200, 24, 100],
  [560, 600, 24, 100],
  [1016, 600, 24, 100],
  [770, 430, 60, 40],
];

const RAW_CRATES_A: readonly (readonly [number, number])[] = [
  [450, 150], [1150, 150],
  [450, 750], [1150, 750],
  [800, 300], [800, 600],
  [200, 450], [1400, 450],
  [650, 450], [950, 450],
  [350, 250], [1250, 250],
  [350, 650], [1250, 650],
];

// Arena B (要塞コリドー・遮蔽と回り込み重視)
const RAW_WALLS_B: readonly Rect[] = [
  [680, 320, 90, 26],
  [830, 320, 90, 26],
  [680, 554, 90, 26],
  [830, 554, 90, 26],
  [340, 175, 170, 26],
  [1090, 175, 170, 26],
  [340, 699, 170, 26],
  [1090, 699, 170, 26],
  [440, 360, 26, 180],
  [1134, 360, 26, 180],
];

const RAW_CRATES_B: readonly (readonly [number, number])[] = [
  [800, 450],
  [800, 200], [800, 700],
  [580, 450], [1020, 450],
  [600, 130], [1000, 130],
  [600, 770], [1000, 770],
  [260, 280], [1340, 280],
  [260, 620], [1340, 620],
];

// Arena C (高速オープン4柱・ダイヤ中央戦)
const RAW_WALLS_C: readonly Rect[] = [
  [530, 250, 64, 64],
  [1006, 250, 64, 64],
  [530, 586, 64, 64],
  [1006, 586, 64, 64],
  [730, 130, 140, 24],
  [730, 746, 140, 24],
  [270, 200, 28, 90],
  [1302, 200, 28, 90],
  [270, 610, 28, 90],
  [1302, 610, 28, 90],
];

const RAW_CRATES_C: readonly (readonly [number, number])[] = [
  [800, 380], [800, 520],
  [680, 450], [920, 450],
  [800, 230], [800, 670],
  [420, 450], [1180, 450],
  [400, 160], [1200, 160],
  [400, 740], [1200, 740],
];

export interface ArenaLayout {
  id: ArenaId;
  walls: readonly Rect[];
  crates: readonly (readonly [number, number])[];
  spawns1v1: readonly [readonly [number, number], readonly [number, number]];
  spawns2v2: readonly [
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
    readonly [number, number],
  ];
}

const CY = CFG.H / 2;

export const ARENAS: Record<ArenaId, ArenaLayout> = {
  arenaA: {
    id: 'arenaA',
    walls: scaleRawWalls(RAW_WALLS_A),
    crates: scaleRawCrates(RAW_CRATES_A),
    spawns1v1: [
      [120, CY],
      [CFG.W - 120, CY],
    ],
    spawns2v2: [
      [120, CY - 72],
      [120, CY + 72],
      [CFG.W - 120, CY - 72],
      [CFG.W - 120, CY + 72],
    ],
  },
  arenaB: {
    id: 'arenaB',
    walls: scaleRawWalls(RAW_WALLS_B),
    crates: scaleRawCrates(RAW_CRATES_B),
    spawns1v1: [
      [115, CY],
      [CFG.W - 115, CY],
    ],
    spawns2v2: [
      [115, CY - 92],
      [115, CY + 92],
      [CFG.W - 115, CY - 92],
      [CFG.W - 115, CY + 92],
    ],
  },
  arenaC: {
    id: 'arenaC',
    walls: scaleRawWalls(RAW_WALLS_C),
    crates: scaleRawCrates(RAW_CRATES_C),
    spawns1v1: [
      [125, CY],
      [CFG.W - 125, CY],
    ],
    spawns2v2: [
      [125, CY - 84],
      [125, CY + 84],
      [CFG.W - 125, CY - 84],
      [CFG.W - 125, CY + 84],
    ],
  },
};

export function getArenaLayout(arenaId?: ArenaId): ArenaLayout {
  if (arenaId && arenaId in ARENAS) {
    return ARENAS[arenaId];
  }
  return ARENAS.arenaA;
}

export function getArenaWalls(arenaId?: ArenaId): readonly Rect[] {
  return getArenaLayout(arenaId).walls;
}

export const WALLS: readonly Rect[] = ARENAS.arenaA.walls;
export const CRATES_SPAWN: readonly (readonly [number, number])[] = ARENAS.arenaA.crates;

export interface SkillMeta {
  n: string;
  cd?: number;
  d: string;
}

export interface CharacterPack {
  id: number;
  n: string;
  title: string;
  role: string;
  c: string;
  accent: string;
  sp: number;
  passive?: string;
  s1: SkillMeta & { cd: number };
  s2: SkillMeta & { cd: number };
  u: SkillMeta;
}

export const PACKS: readonly CharacterPack[] = [
  {
    id: 0,
    n: '紅蓮拳士',
    title: 'ブレイザー',
    role: '近接型',
    c: '#e11d48',
    accent: '#fb7185',
    sp: 2.9,
    s1: { n: '突進', cd: 150, d: 'スワイプ長に応じた距離へ広範囲の高速突進を放つ' },
    s2: { n: '爆発', cd: 240, d: '周囲広範囲に大爆発を起こし敵と木箱を一掃する' },
    u: { n: '連打パンチ', d: '前方の広範囲に超高速の連続拳を叩き込む' },
  },
  {
    id: 1,
    n: '蒼穹射手',
    title: 'サイファー',
    role: '機動・遠距離型',
    c: '#2563eb',
    accent: '#38bdf8',
    sp: 2.5,
    s1: { n: 'ステップ', cd: 130, d: 'スライド長に応じた距離へ素早く移動して位置取りを調整' },
    s2: { n: '爆弾投擲', cd: 200, d: '障害物を越える爆弾を投げ、着弾地点で範囲爆発を起こす' },
    u: { n: 'ビーム', d: '遠距離まで貫通する極太の蒼穹レーザーを照射する' },
  },
  {
    id: 2,
    n: '紫苑魔導士',
    title: 'ヴェール',
    role: '魔法型',
    c: '#9333ea',
    accent: '#c084fc',
    sp: 2.3,
    s1: { n: '大毒弾', cd: 170, d: '巨大な毒の魔法弾を放ち命中と継続毒ダメージを与える' },
    s2: { n: '烈風波', cd: 190, d: '前方に暴風を放ちダメージを与えつつ敵を大きく吹き飛ばす' },
    u: { n: '暗闇', d: '5秒間相手の視界を漆黒で奪い自分だけ戦場を見通す' },
  },
  {
    id: 3,
    n: '大地穿孔士',
    title: 'バロウ',
    role: '奇襲・近接型',
    c: '#92400e',
    accent: '#d97706',
    sp: 2.6,
    s1: { n: '潜伏', cd: 260, d: '3秒間地中に潜り障害物を無視して移動（潜伏中は攻撃不可・S1再入力または時間経過で解除時に周囲へ範囲攻撃）' },
    s2: { n: 'スタンプ', cd: 200, d: '目の前に大ダメージのスタンプ衝撃を叩き込み敵と木箱を粉砕する' },
    u: { n: 'ドリル回転', d: '回転ドリルとなって一定時間無敵になり触れた敵へ連続ダメージを与える' },
  },
  {
    id: 4,
    n: '星蝕観測者',
    title: 'エクリプス',
    role: '重力・軌道型',
    c: '#0b0e14',
    accent: '#a78bfa',
    sp: 2.6,
    passive: '量子トンネル効果：召喚・発射した衛星は壁を貫通する',
    s1: { n: '衛星', cd: 210, d: '周囲を回る衛星を3つ召喚(接触でダメージ)。再入力で狙った方向へ発射(0.5秒間隔・壁貫通)' },
    s2: { n: 'スイングバイ', cd: 200, d: '重力加速により一定時間移動速度が大きく上昇する' },
    u: { n: 'ブラックホール', d: '指定した地点にブラックホールを設置。敵を吸い寄せ中心の黒い縁でダメージを与える' },
  },
  {
    id: 5,
    n: '雷撃術士',
    title: 'ボルト',
    role: '機動・電撃型',
    c: '#eab308',
    accent: '#fde047',
    sp: 2.65,
    passive: '高圧放電：2vs2では近くの別敵へ連鎖し、OverVoltage中のみ壁を貫通する',
    s1: { n: 'ElectricChain', cd: 135, d: '前方にジグザグ電撃を放つ（OverVoltage中のみ壁貫通）。2vs2では近くの敵へ連鎖' },
    s2: { n: 'Discharge', cd: 0, d: 'CTなし。長押しで電気ゲージを消費して高速移動（時間経過・2vs2キルで回復）' },
    u: { n: 'OverVoltage', d: '一定時間S1/S2が強化され電気ゲージが無限になる。ElectricChainが壁貫通＆範囲拡大' },
  },
  {
    id: 6,
    n: '氷晶騎士',
    title: 'グラシア',
    role: '氷結・制御型',
    c: '#0891b2',
    accent: '#67e8f9',
    sp: 2.6,
    passive: '氷結反射：氷盾展開中は被ダメージを大幅軽減し、終了時に周囲へ氷結パルスを放つ',
    s1: { n: '氷槍連射', cd: 105, d: '狙った方向へ3本の氷の槍を扇状に発射し、命中時にダメージと鈍足を与える' },
    s2: { n: '氷盾', cd: 200, d: '一定時間ダメージ軽減＋微回復の氷盾を展開。再入力または終了時に周囲を氷結爆破' },
    u: { n: 'ブリザード', d: '指定した地点に吹雪エリアを発生させ、範囲内の敵に継続ダメージと強い鈍足を与える' },
  },
  {
    id: 7,
    n: '翠械工匠',
    title: 'クロック',
    role: '設置・反射型',
    c: '#059669',
    accent: '#34d399',
    sp: 2.7,
    passive: '歯車機構：S1の反射弾は壁で跳ね返るたびに威力が増して近くの敵へ軽く曲がり、タレットは射線内の敵を自動迎撃する',
    s1: { n: 'リコシェット', cd: 78, d: '壁で3回まで反射する歯車弾を発射。跳ね返るたびに威力が大きく上昇し、近くの敵へ軽く誘導される' },
    s2: { n: '地雷トラップ', cd: 135, d: '前方へ感圧式の気絶地雷を設置(最大3個)。敵から見えにくく、踏むと広範囲に大ダメージと気絶を与える' },
    u: { n: 'オートタレット', d: '指定地点に高耐久の自動砲台を設置。視界内の敵を素早く追尾して高速連射する' },
  },
];

export interface PlayerInput {
  mx: number;
  my: number;
  ax: number;
  ay: number;
  ap?: number;
  atk: number;
  s1: number;
  s2: number;
  dodge: number;
  ult: number;
}

export interface PlayerCooldowns {
  atk: number;
  s1: number;
  s2: number;
  dodge: number;
}

export interface PlayerState {
  x: number;
  y: number;
  hp: number;
  fx: number;
  fy: number;
  kx: number;
  ky: number;
  stun: number;
  inv: number;
  dodge: number;
  dx: number;
  dy: number;
  boost: number;
  ult: number;
  rush: number;
  rh: number;
  rx: number;
  ry: number;
  glide: number;
  gx: number;
  gy: number;
  ultT: number;
  ultK: number;
  ux: number;
  uy: number;
  dot: number;
  dotBy?: number;
  dark: number;
  burrow: number;
  swing: number;
  satC: number;
  satT: number;
  satFireCd: number;
  satA: number;
  satHit?: number[];
  slow?: number;
  slowMul?: number;
  elec?: number;
  dcOn?: number;
  ovT?: number;
  iceShieldT?: number;
  atkT: number;
  atkSide: number;
  dmgDealt: number;
  cratesBroken: number;
  cd: PlayerCooldowns;
}

export interface CrateState {
  id: number;
  x: number;
  y: number;
  hp: number;
}

export type ItemType = 'heal' | 'ult' | 'boost';

export interface ItemState {
  id: number;
  x: number;
  y: number;
  type: ItemType;
  life: number;
}

export interface ShotState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  o: number;
  dmg: number;
  life: number;
  r: number;
  dot: number;
  crateDmg?: number;
  pierceWalls?: boolean;
  knock?: number;
  kind?: 'sat' | 'ice' | 'gear' | 'turret';
  slowTicks?: number;
  slowMul?: number;
  bounces?: number;
  bounceBonus?: number;
  isUlt?: boolean;
}

export interface BombState {
  id: number;
  sx: number;
  sy: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  o: number;
  dmg: number;
  r: number;
  t: number;
  maxT: number;
}

export interface DecoyState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  o: number;
  life: number;
}

export interface BlackHoleState {
  id: number;
  x: number;
  y: number;
  o: number;
  t: number;
  maxT: number;
  pullR: number;
  pullForce: number;
  coreR: number;
  interval: number;
  dmg: number;
  crateDmg: number;
}

export interface BlizzardState {
  id: number;
  x: number;
  y: number;
  o: number;
  t: number;
  maxT: number;
  r: number;
  interval: number;
  dmg: number;
  slowTicks: number;
  slowMul: number;
  crateDmg: number;
}

export interface MineState {
  id: number;
  x: number;
  y: number;
  o: number;
  t: number;
  armT: number;
  maxT: number;
  trigR: number;
  blastR: number;
  dmg: number;
  knock: number;
  stun: number;
  crateDmg: number;
}

export interface TurretState {
  id: number;
  x: number;
  y: number;
  o: number;
  hp: number;
  maxHp: number;
  t: number;
  maxT: number;
  range: number;
  ang: number;
  fireCd: number;
  fireInterval: number;
  dmg: number;
  shotSpd: number;
  shotLife: number;
  crateDmg: number;
}

export type SimPhase = 'menu' | 'count' | 'fight' | 'roundEnd' | 'matchEnd';

export type SimEvent =
  | { t: 'hit'; x: number; y: number; d: number; i: number }
  | { t: 'punch'; x: number; y: number; i: number }
  | { t: 'dodge'; x: number; y: number; i: number }
  | { t: 'crate'; x: number; y: number }
  | { t: 'break'; x: number; y: number }
  | { t: 'wave'; x: number; y: number; r: number }
  | { t: 'stamp'; x: number; y: number; r: number }
  | { t: 'burrow'; x: number; y: number; i: number; r?: number }
  | { t: 'wind'; x: number; y: number; ax: number; ay: number; r: number }
  | { t: 'shot'; x: number; y: number; i: number; dot: number; big?: number }
  | { t: 'sat'; x: number; y: number; i: number; mode: 'summon' | 'launch' }
  | { t: 'swing'; x: number; y: number; i: number }
  | { t: 'bh'; x: number; y: number; i: number; r: number }
  | {
      t: 'chain';
      x: number;
      y: number;
      x2: number;
      y2: number;
      w: number;
      ov?: number;
      i: number;
      chains?: Array<[number, number, number, number]>;
    }
  | { t: 'ov'; x: number; y: number; i: number }
  | { t: 'iceShield'; x: number; y: number; i: number; mode: 'start' | 'shatter'; r?: number }
  | { t: 'blizzard'; x: number; y: number; i: number; r: number }
  | { t: 'ricochet'; x: number; y: number }
  | { t: 'mine'; x: number; y: number; i: number; mode: 'place' | 'boom'; r?: number }
  | { t: 'turret'; x: number; y: number; i: number; mode: 'deploy' | 'destroy' }
  | { t: 'ult'; x: number; y: number; i: number; k: number }
  | { t: 'item'; x: number; y: number; kind: ItemType }
  | { t: 'roundEnd'; w: number }
  | { t: 'fightStart' };

export interface SimState {
  phase: SimPhase;
  tick: number;
  timer: number;
  round: number;
  wins: [number, number];
  winner: number;
  last: number;
  seed: number;
  nextEid: number;
  packs: number[];
  players: PlayerState[];
  inactiveSlots?: number[];
  crates: CrateState[];
  items: ItemState[];
  shots: ShotState[];
  bombs: BombState[];
  decoys: DecoyState[];
  blackHoles: BlackHoleState[];
  blizzards?: BlizzardState[];
  mines?: MineState[];
  turrets?: TurretState[];
  ev: SimEvent[];
  balance: ArenaBalanceConfig;
  rules: ArenaRoomSettings;
}

export function getTeamSize(S: Pick<SimState, 'players' | 'rules'>): 1 | 2 {
  if (S.players.length >= 4 || S.rules?.teamSize === 2) return 2;
  return 1;
}

export function getTeamOf(playerIndex: number, teamSize: 1 | 2): 0 | 1 {
  if (teamSize === 2) return playerIndex < 2 ? 0 : 1;
  return playerIndex === 0 ? 0 : 1;
}

export function isEnemyIndex(a: number, b: number, teamSize: 1 | 2): boolean {
  return getTeamOf(a, teamSize) !== getTeamOf(b, teamSize);
}

export function findNearestEnemy(
  S: Pick<SimState, 'players' | 'rules'>,
  selfIdx: number,
  requireVisible = false
): { index: number; player: PlayerState; dist: number } | null {
  const me = S.players[selfIdx];
  if (!me) return null;
  const ts = getTeamSize(S);
  const wallVision = (S.rules ?? DEFAULT_ROOM_SETTINGS).wallVision;
  const walls = getArenaWalls(S.rules?.arenaId);
  let best: { index: number; player: PlayerState; dist: number } | null = null;
  for (let j = 0; j < S.players.length; j++) {
    if (!isEnemyIndex(selfIdx, j, ts)) continue;
    const p = S.players[j];
    if (!p || p.hp <= 0 || p.burrow > 0) continue;
    if (requireVisible && !wallVision && !hasLineOfSight(me.x, me.y, p.x, p.y, walls)) {
      continue;
    }
    const dist = Math.hypot(p.x - me.x, p.y - me.y);
    if (!best || dist < best.dist) {
      best = { index: j, player: p, dist };
    }
  }
  return best;
}

export function getPackParams(B: ArenaBalanceConfig, pkId: number): {
  sp: number;
  s1Cd: number;
  s2Cd: number;
} {
  if (pkId === 0) return { sp: B.pack0.sp, s1Cd: B.pack0.s1Cd, s2Cd: B.pack0.s2Cd };
  if (pkId === 1) return { sp: B.pack1.sp, s1Cd: B.pack1.s1Cd, s2Cd: B.pack1.s2Cd };
  if (pkId === 2) return { sp: B.pack2.sp, s1Cd: B.pack2.s1Cd, s2Cd: B.pack2.s2Cd };
  if (pkId === 3) return { sp: B.pack3.sp, s1Cd: B.pack3.s1Cd, s2Cd: B.pack3.s2Cd };
  if (pkId === 4) return { sp: B.pack4.sp, s1Cd: B.pack4.s1Cd, s2Cd: B.pack4.s2Cd };
  if (pkId === 5) return { sp: B.pack5.sp, s1Cd: B.pack5.s1Cd, s2Cd: B.pack5.s2Cd };
  if (pkId === 6) return { sp: B.pack6.sp, s1Cd: B.pack6.s1Cd, s2Cd: B.pack6.s2Cd };
  return { sp: B.pack7.sp, s1Cd: B.pack7.s1Cd, s2Cd: B.pack7.s2Cd };
}

export function blankInput(): PlayerInput {
  return { mx: 0, my: 0, ax: 0, ay: 0, ap: 0, atk: 0, s1: 0, s2: 0, dodge: 0, ult: 0 };
}

export function mkPlayer(x: number, maxHp: number = CFG.HP, y: number = CFG.H / 2): PlayerState {
  return {
    x,
    y,
    hp: maxHp,
    fx: x < CFG.W / 2 ? 1 : -1,
    fy: 0,
    kx: 0,
    ky: 0,
    stun: 0,
    inv: 0,
    dodge: 0,
    dx: 0,
    dy: 0,
    boost: 0,
    ult: 0,
    rush: 0,
    rh: 0,
    rx: 0,
    ry: 0,
    glide: 0,
    gx: 0,
    gy: 0,
    ultT: 0,
    ultK: 0,
    ux: 0,
    uy: 0,
    dot: 0,
    dotBy: -1,
    dark: 0,
    burrow: 0,
    swing: 0,
    satC: 0,
    satT: 0,
    satFireCd: 0,
    satA: 0,
    satHit: [0, 0, 0, 0],
    slow: 0,
    slowMul: 1,
    elec: 100,
    dcOn: 0,
    ovT: 0,
    iceShieldT: 0,
    atkT: 0,
    atkSide: 0,
    dmgDealt: 0,
    cratesBroken: 0,
    cd: { atk: 0, s1: 0, s2: 0, dodge: 0 },
  };
}

function createRoundPlayers(
  teamSize: 1 | 2,
  maxHp: number,
  arenaId?: ArenaId,
  inactiveSlots?: number[]
): PlayerState[] {
  const layout = getArenaLayout(arenaId);
  const spawns = teamSize === 2 ? layout.spawns2v2 : layout.spawns1v1;
  const list = spawns.map(([sx, sy]) => mkPlayer(sx, maxHp, sy));

  if (inactiveSlots && inactiveSlots.length > 0) {
    for (const slot of inactiveSlots) {
      if (list[slot]) {
        list[slot].hp = 0;
      }
    }
  }
  return list;
}

export function newState(
  seed: number,
  packs: readonly number[] = [0, 0],
  balance?: ArenaBalanceConfig,
  rules?: ArenaRoomSettings,
  inactiveSlots?: number[]
): SimState {
  const bal = cloneArenaBalance(balance);
  const rls = cloneRoomSettings(rules);
  const maxHp = Math.max(1, Math.round(bal.common.hp * rls.hpMul));
  const count = rls.teamSize === 2 ? 4 : 2;
  const normPacks = Array.from({ length: count }, (_, idx) => packs[idx] ?? idx % PACKS.length);
  const S: SimState = {
    phase: 'menu',
    tick: 0,
    timer: 0,
    round: 1,
    wins: [0, 0],
    winner: -1,
    last: -1,
    seed: seed >>> 0,
    nextEid: 1,
    packs: normPacks,
    players: createRoundPlayers(rls.teamSize, maxHp, rls.arenaId, inactiveSlots),
    inactiveSlots: inactiveSlots ? [...inactiveSlots] : undefined,
    crates: [],
    items: [],
    shots: [],
    bombs: [],
    decoys: [],
    blackHoles: [],
    blizzards: [],
    mines: [],
    turrets: [],
    ev: [],
    balance: bal,
    rules: rls,
  };
  resetRound(S);
  S.phase = 'menu';
  return S;
}

export function resetRound(S: SimState): void {
  const prevStats = S.players.map((p) => ({
    dmgDealt: p.dmgDealt,
    cratesBroken: p.cratesBroken,
  }));
  const rules = S.rules ?? DEFAULT_ROOM_SETTINGS;
  const maxHp = Math.max(1, Math.round((S.balance?.common?.hp ?? CFG.HP) * rules.hpMul));
  const ts = getTeamSize(S);
  const arena = getArenaLayout(rules.arenaId);
  S.players = createRoundPlayers(ts, maxHp, arena.id, S.inactiveSlots);
  for (let i = 0; i < S.players.length; i++) {
    S.players[i].dmgDealt = prevStats[i]?.dmgDealt ?? 0;
    S.players[i].cratesBroken = prevStats[i]?.cratesBroken ?? 0;
  }

  S.crates = rules.cratesEnabled
    ? arena.crates.map(([x, y], idx) => ({
        id: idx + 1,
        x,
        y,
        hp: 3,
      }))
    : [];
  S.nextEid = S.crates.length + 1;
  S.items = [];
  S.shots = [];
  S.bombs = [];
  S.decoys = [];
  S.blackHoles = [];
  S.blizzards = [];
  S.mines = [];
  S.turrets = [];
  S.phase = 'count';
  S.timer = CFG.COUNT;
}

function rnd(S: SimState): number {
  S.seed = (S.seed + 0x6d2b79f5) >>> 0;
  let t = S.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function solids(S: SimState): Rect[] {
  const out: Rect[] = [...getArenaWalls(S.rules?.arenaId)];
  for (const c of S.crates) {
    out.push([c.x - 14, c.y - 14, 28, 28]);
  }
  return out;
}

function pushOut(p: PlayerState, r: Rect): void {
  const cx = Math.max(r[0], Math.min(p.x, r[0] + r[2]));
  const cy = Math.max(r[1], Math.min(p.y, r[1] + r[3]));
  const dx = p.x - cx;
  const dy = p.y - cy;
  const d = Math.hypot(dx, dy);
  if (d === 0) {
    const left = p.x - r[0];
    const right = r[0] + r[2] - p.x;
    const top = p.y - r[1];
    const bottom = r[1] + r[3] - p.y;
    const min = Math.min(left, right, top, bottom);
    if (min === left) p.x = r[0] - CFG.R;
    else if (min === right) p.x = r[0] + r[2] + CFG.R;
    else if (min === top) p.y = r[1] - CFG.R;
    else p.y = r[1] + r[3] + CFG.R;
    return;
  }
  if (d < CFG.R) {
    p.x = cx + (dx / d) * CFG.R;
    p.y = cy + (dy / d) * CFG.R;
  }
}

function move(S: SimState, p: PlayerState, dx: number, dy: number): void {
  const R = CFG.R;
  const sl = solids(S);
  p.x = Math.max(R, Math.min(CFG.W - R, p.x + dx));
  for (const r of sl) pushOut(p, r);
  p.y = Math.max(R, Math.min(CFG.H - R, p.y + dy));
  for (const r of sl) pushOut(p, r);
}

function moveBurrowed(p: PlayerState, dx: number, dy: number): void {
  const R = CFG.R;
  p.x = Math.max(R, Math.min(CFG.W - R, p.x + dx));
  p.y = Math.max(R, Math.min(CFG.H - R, p.y + dy));
}

function hurt(
  S: SimState,
  i: number,
  dmg: number,
  kx: number,
  ky: number,
  ns = false,
  attackerIdx = -1,
  isUlt = false
): void {
  const p = S.players[i];
  if (!p || p.inv > 0 || p.hp <= 0) return;
  const wasAlive = p.hp > 0;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const shieldedDmg =
    (p.iceShieldT ?? 0) > 0
      ? Math.max(0.5, dmg * (1 - Math.max(0, Math.min(0.85, B.pack6.s2DmgCut))))
      : dmg;
  const actual = Math.min(p.hp, shieldedDmg);
  p.hp = Math.max(0, p.hp - shieldedDmg);
  p.kx += kx;
  p.ky += ky;
  if (!ns) p.stun = Math.max(p.stun, 6);
  const ultMul = isUlt ? 0 : (S.rules?.ultChargeMul ?? 1);
  if (ultMul > 0) {
    p.ult = Math.min(100, p.ult + CFG.GAIN.hurt * ultMul);
  }
  const resolvedAttacker = attackerIdx >= 0 ? attackerIdx : 1 - i;
  const o = S.players[resolvedAttacker];
  if (o) {
    if (ultMul > 0) {
      o.ult = Math.min(100, o.ult + CFG.GAIN.hit * ultMul);
    }
    o.dmgDealt += actual;
    if (
      wasAlive &&
      p.hp <= 0 &&
      getTeamSize(S) === 2 &&
      S.packs[resolvedAttacker] === 5
    ) {
      const killGain = B.pack5.s2KillGain;
      o.elec = Math.min(100, (o.elec ?? 100) + killGain);
    }
  }
  S.ev.push({ t: 'hit', x: p.x, y: p.y, d: shieldedDmg, i });
}

function triggerIceShatter(S: SimState, i: number): void {
  const p = S.players[i];
  if (!p) return;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const ts = getTeamSize(S);
  const r = B.pack6.s2PulseRadius;
  const dmg = B.pack6.s2PulseDmg * mul(p);
  p.iceShieldT = 0;
  for (let j = 0; j < S.players.length; j++) {
    if (!isEnemyIndex(i, j, ts)) continue;
    const o = S.players[j];
    if (!o || o.hp <= 0 || o.burrow > 0) continue;
    const dx = o.x - p.x;
    const dy = o.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d <= r + CFG.R) {
      if (o.inv > 0) continue;
      const rx = d > 0 ? dx / d : p.fx;
      const ry = d > 0 ? dy / d : p.fy;
      if (dmg > 0 || B.pack6.s2PulseKnock > 0) {
        hurt(
          S,
          j,
          dmg,
          rx * B.pack6.s2PulseKnock,
          ry * B.pack6.s2PulseKnock,
          true,
          i
        );
      }
      if (B.pack6.s2PulseSlowTicks > 0) {
        o.slow = Math.max(o.slow ?? 0, B.pack6.s2PulseSlowTicks);
        o.slowMul = Math.min(
          o.slowMul && (o.slow ?? 0) > 0 ? o.slowMul : 1,
          B.pack6.s2PulseSlowMul
        );
      }
    }
  }
  if (B.pack6.s2CrateDmg > 0) {
    for (const c of S.crates) {
      if (Math.hypot(c.x - p.x, c.y - p.y) <= r + 14) {
        damageCrate(S, c, B.pack6.s2CrateDmg, i);
      }
    }
  }
  S.ev.push({ t: 'iceShield', x: p.x, y: p.y, i, mode: 'shatter', r });
}

function emergeBurrow(S: SimState, i: number): void {
  const p = S.players[i];
  if (!p) return;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const ts = getTeamSize(S);
  p.burrow = 0;
  move(S, p, 0, 0);
  const r = B.pack3.s1ExitRadius;
  const dmg = B.pack3.s1ExitDmg;
  const knock = B.pack3.s1ExitKnock;
  const stun = B.pack3.s1ExitStun;
  const crateDmg = B.pack3.s1ExitCrateDmg;
  if (dmg > 0 || knock > 0 || stun > 0) {
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d <= r) {
        const rx = d > 0 ? dx / d : p.fx;
        const ry = d > 0 ? dy / d : p.fy;
        const wasInv = o.inv > 0;
        hurt(
          S,
          j,
          dmg * mul(p),
          rx * knock,
          ry * knock,
          stun <= 0,
          i
        );
        if (stun > 0 && !wasInv) {
          o.stun = Math.max(o.stun, stun);
        }
      }
    }
  }
  if (crateDmg > 0) {
    for (const c of S.crates) {
      if (Math.hypot(c.x - p.x, c.y - p.y) <= r + 14) {
        damageCrate(S, c, crateDmg, i);
      }
    }
  }
  S.ev.push({ t: 'burrow', x: p.x, y: p.y, i, r });
}

const mul = (p: PlayerState): number => (p.boost > 0 ? 1.5 : 1);

function spawnShot(
  S: SimState,
  i: number,
  dx: number,
  dy: number,
  c: { spd: number; dmg: number; life: number; r: number; dot?: number; crateDmg?: number }
): void {
  const p = S.players[i];
  S.shots.push({
    id: S.nextEid++,
    x: p.x + dx * 18,
    y: p.y + dy * 18,
    vx: dx * c.spd,
    vy: dy * c.spd,
    o: i,
    dmg: c.dmg * mul(p),
    life: c.life,
    r: c.r,
    dot: c.dot ?? 0,
    crateDmg: c.crateDmg,
  });
  S.ev.push({
    t: 'shot',
    x: p.x + dx * 18,
    y: p.y + dy * 18,
    i,
    dot: c.dot ?? 0,
    big: c.r >= 15 ? 1 : 0,
  });
}

function damageCrate(S: SimState, c: CrateState, amount: number, attackerIdx: number): void {
  const prevHp = c.hp;
  c.hp -= amount;
  if (prevHp > 0 && c.hp <= 0) {
    S.players[attackerIdx].cratesBroken += 1;
  }
  S.ev.push({ t: 'crate', x: c.x, y: c.y });
}

function damageTurretsInRadius(
  S: SimState,
  x: number,
  y: number,
  radius: number,
  dmg: number,
  attackerIdx: number
): void {
  const turrets = S.turrets;
  if (!turrets || turrets.length === 0 || dmg <= 0) return;
  const ts = getTeamSize(S);
  for (const tr of turrets) {
    if (tr.hp <= 0 || !isEnemyIndex(attackerIdx, tr.o, ts)) continue;
    if (Math.hypot(tr.x - x, tr.y - y) <= radius + 16) {
      tr.hp -= dmg;
      S.ev.push({ t: 'crate', x: tr.x, y: tr.y });
    }
  }
}

function cast(
  S: SimState,
  i: number,
  k: number,
  s: number,
  ax: number,
  ay: number,
  ap = 0.75
): void {
  const p = S.players[i];
  const ts = getTeamSize(S);
  const key = k * 3 + s;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;

  if (key === 1) {
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.75;
    p.rush = Math.max(1, Math.round(B.pack0.s1MinFrames + power * B.pack0.s1SpanFrames));
    p.rh = 0;
    p.rx = ax;
    p.ry = ay;
  } else if (key === 2) {
    const r = B.pack0.s2Radius;
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d <= r) {
        hurt(
          S,
          j,
          B.pack0.s2Dmg * mul(p),
          (dx / (d || 1)) * B.pack0.s2Knock,
          (dy / (d || 1)) * B.pack0.s2Knock,
          false,
          i
        );
      }
    }
    for (const c of S.crates) {
      if (Math.hypot(c.x - p.x, c.y - p.y) <= r) {
        damageCrate(S, c, B.pack0.s2CrateDmg, i);
      }
    }
    damageTurretsInRadius(S, p.x, p.y, r, B.pack0.s2Dmg * mul(p), i);
    S.ev.push({ t: 'wave', x: p.x, y: p.y, r });
  } else if (key === 3) {
    p.ultT = B.pack0.ultDur;
    p.ultK = 0;
    p.ux = ax;
    p.uy = ay;
    S.ev.push({ t: 'ult', x: p.x, y: p.y, i, k: 0 });
  } else if (key === 4) {
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.75;
    p.glide = Math.max(1, Math.round(B.pack1.s1MinFrames + power * B.pack1.s1SpanFrames));
    p.gx = ax;
    p.gy = ay;
  } else if (key === 5) {
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.65;
    const minDist = B.pack1.s2MinDist;
    const span = Math.max(20, B.pack1.s2MaxDist - minDist);
    const dist = minDist + power * span;
    const tx = Math.max(24, Math.min(CFG.W - 24, p.x + ax * dist));
    const ty = Math.max(24, Math.min(CFG.H - 24, p.y + ay * dist));
    S.bombs.push({
      id: S.nextEid++,
      sx: p.x,
      sy: p.y,
      x: p.x,
      y: p.y,
      tx,
      ty,
      o: i,
      dmg: B.pack1.s2Dmg * mul(p),
      r: B.pack1.s2Radius,
      t: 0,
      maxT: Math.round(22 + power * 8),
    });
    S.ev.push({ t: 'shot', x: p.x + ax * 16, y: p.y + ay * 16, i, dot: 0 });
  } else if (key === 6) {
    p.ultT = B.pack1.ultDur;
    p.ultK = 1;
    p.ux = ax;
    p.uy = ay;
    S.ev.push({ t: 'ult', x: p.x, y: p.y, i, k: 1 });
  } else if (key === 7) {
    spawnShot(S, i, ax, ay, {
      spd: B.pack2.s1Spd,
      dmg: B.pack2.s1Dmg,
      life: B.pack2.s1Life,
      r: B.pack2.s1Radius,
      dot: 1,
    });
  } else if (key === 8) {
    const r = B.pack2.s2Radius;
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const d = Math.hypot(dx, dy);
      const dotF = d > 0 ? (dx * ax + dy * ay) / d : 1;
      if (d <= r && (d <= 42 || dotF >= 0.52)) {
        const rx = d > 0 ? dx / d : ax;
        const ry = d > 0 ? dy / d : ay;
        const kdx = ax * 0.72 + rx * 0.28;
        const kdy = ay * 0.72 + ry * 0.28;
        const kl = Math.hypot(kdx, kdy) || 1;
        hurt(
          S,
          j,
          B.pack2.s2Dmg * mul(p),
          (kdx / kl) * B.pack2.s2Knock,
          (kdy / kl) * B.pack2.s2Knock,
          false,
          i
        );
        o.stun = Math.max(o.stun, B.pack2.s2Stun);
      }
    }
    for (const c of S.crates) {
      const cx = c.x - p.x;
      const cy = c.y - p.y;
      const cd = Math.hypot(cx, cy);
      const cDot = cd > 0 ? (cx * ax + cy * ay) / cd : 1;
      if (cd <= r && (cd <= 42 || cDot >= 0.52)) {
        damageCrate(S, c, B.pack2.s2CrateDmg, i);
      }
    }
    S.ev.push({ t: 'wind', x: p.x, y: p.y, ax, ay, r });
  } else if (key === 9) {
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      o.dark = B.pack2.ultDarkTicks;
    }
    S.ev.push({ t: 'ult', x: p.x, y: p.y, i, k: 2 });
  } else if (key === 10) {
    p.burrow = B.pack3.s1Dur;
    S.ev.push({ t: 'burrow', x: p.x, y: p.y, i });
  } else if (key === 11) {
    const sx = Math.max(CFG.R, Math.min(CFG.W - CFG.R, p.x + ax * B.pack3.s2Offset));
    const sy = Math.max(CFG.R, Math.min(CFG.H - CFG.R, p.y + ay * B.pack3.s2Offset));
    const r = B.pack3.s2Radius;
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      const dx = o.x - sx;
      const dy = o.y - sy;
      const d = Math.hypot(dx, dy);
      if (d <= r) {
        const rx = d > 0 ? dx / d : ax;
        const ry = d > 0 ? dy / d : ay;
        hurt(
          S,
          j,
          B.pack3.s2Dmg * mul(p),
          rx * B.pack3.s2Knock,
          ry * B.pack3.s2Knock,
          false,
          i
        );
        o.stun = Math.max(o.stun, B.pack3.s2Stun);
      }
    }
    for (const c of S.crates) {
      if (Math.hypot(c.x - sx, c.y - sy) <= r + 14) {
        damageCrate(S, c, B.pack3.s2CrateDmg, i);
      }
    }
    damageTurretsInRadius(S, sx, sy, r, B.pack3.s2Dmg * mul(p), i);
    S.ev.push({ t: 'stamp', x: sx, y: sy, r });
  } else if (key === 12) {
    p.ultT = B.pack3.ultDur;
    p.ultK = 3;
    p.inv = Math.max(p.inv, B.pack3.ultDur);
    p.ux = ax;
    p.uy = ay;
    S.ev.push({ t: 'ult', x: p.x, y: p.y, i, k: 3 });
  } else if (key === 13) {
    p.satC = 3;
    p.satT = B.pack4.s1Dur;
    p.satFireCd = 0;
    p.satA = Math.atan2(ay, ax);
    p.satHit = [0, 0, 0, 0];
    S.ev.push({ t: 'sat', x: p.x, y: p.y, i, mode: 'summon' });
  } else if (key === 14) {
    p.swing = B.pack4.s2Dur;
    S.ev.push({ t: 'swing', x: p.x, y: p.y, i });
  } else if (key === 15) {
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.65;
    const minDist = B.pack4.ultMinDist;
    const span = Math.max(20, B.pack4.ultMaxDist - minDist);
    const dist = minDist + power * span;
    const bx = Math.max(24, Math.min(CFG.W - 24, p.x + ax * dist));
    const by = Math.max(24, Math.min(CFG.H - 24, p.y + ay * dist));
    S.blackHoles.push({
      id: S.nextEid++,
      x: bx,
      y: by,
      o: i,
      t: 0,
      maxT: B.pack4.ultDur,
      pullR: B.pack4.ultPullRadius,
      pullForce: B.pack4.ultPullForce,
      coreR: B.pack4.ultCoreRadius,
      interval: B.pack4.ultInterval,
      dmg: B.pack4.ultDmg * mul(p),
      crateDmg: B.pack4.ultCrateDmg,
    });
    S.ev.push({ t: 'bh', x: bx, y: by, i, r: B.pack4.ultCoreRadius });
  } else if (key === 16) {
    const isOv = (p.ovT ?? 0) > 0;
    const range = B.pack5.s1Range * (isOv ? B.pack5.ultS1RangeMul : 1);
    const width = B.pack5.s1Width * (isOv ? B.pack5.ultS1WidthMul : 1);
    const halfW = width / 2;
    const dmg = B.pack5.s1Dmg * (isOv ? B.pack5.ultS1DmgMul : 1) * mul(p);
    const chainDmg = B.pack5.s1ChainDmg * (isOv ? B.pack5.ultS1DmgMul : 1) * mul(p);
    const chainRange = B.pack5.s1ChainRange * (isOv ? B.pack5.ultS1RangeMul : 1);
    const walls = getArenaWalls(S.rules?.arenaId);
    const effectiveRange = isOv ? range : raycastWalls(p.x, p.y, ax, ay, range, walls);
    const x2 = Math.max(8, Math.min(CFG.W - 8, p.x + ax * effectiveRange));
    const y2 = Math.max(8, Math.min(CFG.H - 8, p.y + ay * effectiveRange));

    const hitSet = new Set<number>();
    const chains: Array<[number, number, number, number]> = [];
    const primaryHits: number[] = [];

    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0 || o.burrow > 0) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const al = dx * ax + dy * ay;
      const pe = Math.abs(dx * ay - dy * ax);
      const maxAl = isOv ? range + CFG.R : effectiveRange + CFG.R * 0.35;
      if (al >= -CFG.R * 0.5 && al <= maxAl && pe <= halfW + CFG.R) {
        if (o.inv > 0) continue;
        if (!isOv && !hasLineOfSight(p.x, p.y, o.x, o.y, walls)) continue;
        hurt(S, j, dmg, ax * 5, ay * 5, true, i, isOv);
        hitSet.add(j);
        primaryHits.push(j);
      }
    }

    if (ts === 2 && primaryHits.length > 0 && chainDmg > 0) {
      for (const srcIdx of primaryHits) {
        const src = S.players[srcIdx];
        if (!src) continue;
        for (let j = 0; j < S.players.length; j++) {
          if (!isEnemyIndex(i, j, ts) || hitSet.has(j)) continue;
          const o = S.players[j];
          if (!o || o.hp <= 0 || o.burrow > 0 || o.inv > 0) continue;
          const cd = Math.hypot(o.x - src.x, o.y - src.y);
          if (cd <= chainRange && (isOv || hasLineOfSight(src.x, src.y, o.x, o.y, walls))) {
            const cx = cd > 0 ? (o.x - src.x) / cd : ax;
            const cy = cd > 0 ? (o.y - src.y) / cd : ay;
            hurt(S, j, chainDmg, cx * 4, cy * 4, true, i, isOv);
            hitSet.add(j);
            chains.push([src.x, src.y, o.x, o.y]);
          }
        }
      }
    }

    if (B.pack5.s1CrateDmg > 0) {
      for (const c of S.crates) {
        const dx = c.x - p.x;
        const dy = c.y - p.y;
        const al = dx * ax + dy * ay;
        const pe = Math.abs(dx * ay - dy * ax);
        if (al >= 0 && al <= effectiveRange + 14 && pe <= halfW + 14) {
          damageCrate(S, c, B.pack5.s1CrateDmg, i);
        }
      }
    }

    S.ev.push({
      t: 'chain',
      x: p.x + ax * 14,
      y: p.y + ay * 14,
      x2,
      y2,
      w: width,
      ov: isOv ? 1 : 0,
      i,
      ...(chains.length > 0 ? { chains } : {}),
    });
  } else if (key === 17) {
    // Discharge is handled continuously while I.s2 is held (no cooldown).
  } else if (key === 18) {
    p.ovT = B.pack5.ultDur;
    p.elec = 100;
    p.cd.s1 = Math.min(p.cd.s1, Math.max(1, Math.round(B.pack5.s1Cd * B.pack5.ultS1CdMul)));
    S.ev.push({ t: 'ov', x: p.x, y: p.y, i });
  } else if (key === 19) {
    // グラシア S1: 氷槍連射 (fan spread of piercing-free frost lances with slow)
    const count = Math.max(1, Math.round(B.pack6.s1Count));
    const spread = B.pack6.s1Spread;
    const baseAng = Math.atan2(ay, ax);
    const mid = (count - 1) / 2;
    for (let k = 0; k < count; k++) {
      const a = baseAng + (k - mid) * spread;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      S.shots.push({
        id: S.nextEid++,
        x: p.x + dx * 18,
        y: p.y + dy * 18,
        vx: dx * B.pack6.s1Spd,
        vy: dy * B.pack6.s1Spd,
        o: i,
        dmg: B.pack6.s1Dmg * mul(p),
        life: B.pack6.s1Life,
        r: B.pack6.s1Radius,
        dot: 0,
        crateDmg: B.pack6.s1CrateDmg,
        knock: B.pack6.s1Knock,
        kind: 'ice',
        slowTicks: B.pack6.s1SlowTicks,
        slowMul: B.pack6.s1SlowMul,
      });
    }
    S.ev.push({ t: 'shot', x: p.x + ax * 16, y: p.y + ay * 16, i, dot: 0 });
  } else if (key === 20) {
    // グラシア S2: 氷盾 (damage reduction + heal + shatter pulse)
    const R = S.rules ?? DEFAULT_ROOM_SETTINGS;
    const maxHp = Math.max(1, Math.round(B.common.hp * R.hpMul));
    p.iceShieldT = B.pack6.s2Dur;
    if (B.pack6.s2Heal > 0) {
      p.hp = Math.min(maxHp, p.hp + B.pack6.s2Heal);
    }
    S.ev.push({ t: 'iceShield', x: p.x, y: p.y, i, mode: 'start' });
  } else if (key === 21) {
    // グラシア ULT: ブリザード (slowing DoT blizzard field)
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.6;
    const minDist = B.pack6.ultMinDist;
    const span = Math.max(20, B.pack6.ultMaxDist - minDist);
    const dist = minDist + power * span;
    const bx = Math.max(24, Math.min(CFG.W - 24, p.x + ax * dist));
    const by = Math.max(24, Math.min(CFG.H - 24, p.y + ay * dist));
    if (!S.blizzards) S.blizzards = [];
    S.blizzards.push({
      id: S.nextEid++,
      x: bx,
      y: by,
      o: i,
      t: 0,
      maxT: B.pack6.ultDur,
      r: B.pack6.ultRadius,
      interval: B.pack6.ultInterval,
      dmg: B.pack6.ultDmg * mul(p),
      slowTicks: B.pack6.ultSlowTicks,
      slowMul: B.pack6.ultSlowMul,
      crateDmg: B.pack6.ultCrateDmg,
    });
    S.ev.push({ t: 'blizzard', x: bx, y: by, i, r: B.pack6.ultRadius });
  } else if (key === 22) {
    // クロック S1: リコシェット (wall-bouncing gear bolt with bonus damage per bounce)
    S.shots.push({
      id: S.nextEid++,
      x: p.x + ax * 18,
      y: p.y + ay * 18,
      vx: ax * B.pack7.s1Spd,
      vy: ay * B.pack7.s1Spd,
      o: i,
      dmg: B.pack7.s1Dmg * mul(p),
      life: B.pack7.s1Life,
      r: B.pack7.s1Radius,
      dot: 0,
      crateDmg: B.pack7.s1CrateDmg,
      knock: B.pack7.s1Knock,
      kind: 'gear',
      bounces: Math.max(0, Math.round(B.pack7.s1Bounces)),
      bounceBonus: B.pack7.s1BounceDmgBonus * mul(p),
    });
    S.ev.push({ t: 'shot', x: p.x + ax * 16, y: p.y + ay * 16, i, dot: 0 });
  } else if (key === 23) {
    // クロック S2: 地雷トラップ (proximity stun mine)
    if (!S.mines) S.mines = [];
    const maxMines = Math.max(1, Math.round(B.pack7.s2MaxCount));
    const owned = S.mines.filter((m) => m.o === i);
    if (owned.length >= maxMines) {
      const oldestId = owned[0].id;
      S.mines = S.mines.filter((m) => m.id !== oldestId);
    }
    const mx = Math.max(24, Math.min(CFG.W - 24, p.x + ax * B.pack7.s2Offset));
    const my = Math.max(24, Math.min(CFG.H - 24, p.y + ay * B.pack7.s2Offset));
    S.mines.push({
      id: S.nextEid++,
      x: mx,
      y: my,
      o: i,
      t: 0,
      armT: Math.max(0, Math.round(B.pack7.s2ArmTicks)),
      maxT: Math.max(60, Math.round(B.pack7.s2Dur)),
      trigR: B.pack7.s2TrigRadius,
      blastR: B.pack7.s2BlastRadius,
      dmg: B.pack7.s2Dmg * mul(p),
      knock: B.pack7.s2Knock,
      stun: Math.max(0, Math.round(B.pack7.s2Stun)),
      crateDmg: B.pack7.s2CrateDmg,
    });
    S.ev.push({ t: 'mine', x: mx, y: my, i, mode: 'place' });
  } else if (key === 24) {
    // クロック ULT: オートタレット (destructible auto-aim turret)
    if (!S.turrets) S.turrets = [];
    S.turrets = S.turrets.filter((tr) => tr.o !== i);
    const power = ap > 0 ? Math.max(0.05, Math.min(1, ap)) : 0.55;
    const minDist = B.pack7.ultMinDist;
    const span = Math.max(20, B.pack7.ultMaxDist - minDist);
    const dist = minDist + power * span;
    let tx = Math.max(28, Math.min(CFG.W - 28, p.x + ax * dist));
    let ty = Math.max(28, Math.min(CFG.H - 28, p.y + ay * dist));
    // Nudge out of walls so turret spawns cleanly
    const dummy = mkPlayer(tx, 1, ty);
    for (const r of getArenaWalls(S.rules?.arenaId)) pushOut(dummy, r);
    tx = dummy.x;
    ty = dummy.y;
    S.turrets.push({
      id: S.nextEid++,
      x: tx,
      y: ty,
      o: i,
      hp: B.pack7.ultHp,
      maxHp: B.pack7.ultHp,
      t: 0,
      maxT: Math.max(60, Math.round(B.pack7.ultDur)),
      range: B.pack7.ultRange,
      ang: Math.atan2(ay, ax),
      fireCd: 8,
      fireInterval: Math.max(6, Math.round(B.pack7.ultFireInterval)),
      dmg: B.pack7.ultDmg * mul(p),
      shotSpd: B.pack7.ultShotSpd,
      shotLife: Math.max(10, Math.round(B.pack7.ultShotLife)),
      crateDmg: B.pack7.ultCrateDmg,
    });
    S.ev.push({ t: 'turret', x: tx, y: ty, i, mode: 'deploy' });
  }
}

function ultTick(S: SimState, i: number, mx = 0, my = 0): void {
  const p = S.players[i];
  const ts = getTeamSize(S);
  const t = p.ultT;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;

  if (p.ultK === 3) {
    p.inv = Math.max(p.inv, 2);
    move(S, p, mx * B.pack3.sp * CFG.SPDMUL * B.pack3.ultSpdMul, my * B.pack3.sp * CFG.SPDMUL * B.pack3.ultSpdMul);
    if (t % Math.max(1, Math.round(B.pack3.ultInterval)) === 0) {
      const hitR = B.pack3.ultRadius + CFG.R;
      for (let j = 0; j < S.players.length; j++) {
        if (!isEnemyIndex(i, j, ts)) continue;
        const o = S.players[j];
        if (!o || o.hp <= 0) continue;
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d <= hitR) {
          const rx = d > 0 ? dx / d : p.fx;
          const ry = d > 0 ? dy / d : p.fy;
          hurt(
            S,
            j,
            B.pack3.ultDmg * mul(p),
            rx * B.pack3.ultKnock,
            ry * B.pack3.ultKnock,
            true,
            i,
            true
          );
        }
      }
      for (const c of S.crates) {
        if (Math.hypot(c.x - p.x, c.y - p.y) <= B.pack3.ultRadius + 14) {
          damageCrate(S, c, B.pack3.ultCrateDmg, i);
        }
      }
    }
    return;
  }

  p.fx = p.ux;
  p.fy = p.uy;

  if (p.ultK === 0) {
    if (B.pack0.ultSpdMul > 0) {
      move(S, p, mx * B.pack0.sp * CFG.SPDMUL * B.pack0.ultSpdMul, my * B.pack0.sp * CFG.SPDMUL * B.pack0.ultSpdMul);
    }
    if (t % Math.max(1, Math.round(B.pack0.ultInterval)) === 0) {
      p.atkT = 8;
      p.atkSide = 1 - p.atkSide;
      const range = B.pack0.ultRange;
      for (let j = 0; j < S.players.length; j++) {
        if (!isEnemyIndex(i, j, ts)) continue;
        const o = S.players[j];
        if (!o || o.hp <= 0) continue;
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d <= range + CFG.R && (d <= 36 || (dx * p.ux + dy * p.uy) / d >= 0.0)) {
          hurt(
            S,
            j,
            B.pack0.ultDmg * mul(p),
            p.ux * B.pack0.ultKnock,
            p.uy * B.pack0.ultKnock,
            true,
            i,
            true
          );
        }
      }
      for (const c of S.crates) {
        const cx = c.x - p.x;
        const cy = c.y - p.y;
        const cd = Math.hypot(cx, cy) || 1;
        if (cd <= range + 14 && (cd <= 36 || (cx * p.ux + cy * p.uy) / cd >= 0.0)) {
          damageCrate(S, c, 1, i);
        }
      }
      S.ev.push({ t: 'punch', x: p.x + p.ux * 68, y: p.y + p.uy * 68, i });
    }
  } else {
    if (B.pack1.ultSpdMul > 0) {
      move(S, p, mx * B.pack1.sp * CFG.SPDMUL * B.pack1.ultSpdMul, my * B.pack1.sp * CFG.SPDMUL * B.pack1.ultSpdMul);
    }
    if (t % Math.max(1, Math.round(B.pack1.ultInterval)) === 0) {
      const beamRange = B.pack1.ultRange;
    const beamHalfW = B.pack1.ultWidth / 2;
    for (let j = 0; j < S.players.length; j++) {
      if (!isEnemyIndex(i, j, ts)) continue;
      const o = S.players[j];
      if (!o || o.hp <= 0) continue;
      const dx = o.x - p.x;
      const dy = o.y - p.y;
      const al = dx * p.ux + dy * p.uy;
      const pe = Math.abs(dx * p.uy - dy * p.ux);
      if (al > 0 && al < beamRange && pe < beamHalfW + CFG.R) {
        hurt(
          S,
          j,
          B.pack1.ultDmg * mul(p),
          p.ux * B.pack1.ultKnock,
          p.uy * B.pack1.ultKnock,
          true,
          i,
          true
        );
      }
    }
      for (const c of S.crates) {
        const cx = c.x - p.x;
        const cy = c.y - p.y;
        const a = cx * p.ux + cy * p.uy;
        const pp = Math.abs(cx * p.uy - cy * p.ux);
        if (a > 0 && a < beamRange && pp < beamHalfW + 14) {
          damageCrate(S, c, 2, i);
        }
      }
    }
  }
}

export function step(S: SimState, inp: readonly PlayerInput[]): SimState {
  S.ev = [];
  S.tick++;

  if (S.phase === 'count') {
    if (--S.timer <= 0) {
      S.phase = 'fight';
      S.timer = Math.max(10, Math.round((S.rules?.roundTimeSec ?? 90) * 60));
      S.ev.push({ t: 'fightStart' });
    }
  } else if (S.phase === 'fight') {
    fight(S, inp);
  } else if (S.phase === 'roundEnd') {
    if (--S.timer <= 0) {
      if (S.winner >= 0) {
        S.phase = 'matchEnd';
      } else {
        if (S.last >= 0) S.round++;
        resetRound(S);
      }
    }
  }
  return S;
}

export function predictLocalPlayerStep(
  S: SimState,
  i: number,
  I: PlayerInput
): void {
  if (S.phase !== 'fight') return;
  const p = S.players[i];
  if (!p || p.hp <= 0) return;
  const nearest = findNearestEnemy(S, i, false);
  const o = nearest?.player ?? null;

  const C = CFG;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const R = S.rules ?? DEFAULT_ROOM_SETTINGS;
  const com = B.common;
  const pkId = S.packs[i] ?? 0;
  const { sp, s1Cd, s2Cd } = getPackParams(B, pkId);

  if (p.cd.atk > 0) p.cd.atk--;
  if (p.cd.s1 > 0) p.cd.s1--;
  if (p.cd.s2 > 0) p.cd.s2--;
  if (p.cd.dodge > 0) p.cd.dodge--;

  if (p.atkT > 0) p.atkT--;
  if (p.boost > 0) p.boost--;
  if (p.inv > 0) p.inv--;
  if (p.dark > 0) p.dark--;
  if (p.swing > 0) p.swing--;
  if ((p.slow ?? 0) > 0) {
    p.slow = (p.slow ?? 0) - 1;
    if ((p.slow ?? 0) <= 0) p.slowMul = 1;
  }
  if ((p.ovT ?? 0) > 0) {
    p.ovT = (p.ovT ?? 0) - 1;
    p.elec = 100;
  }
  if ((p.iceShieldT ?? 0) > 0) {
    p.iceShieldT = (p.iceShieldT ?? 0) - 1;
  }
  if (p.satC > 0) {
    p.satA += B.pack4.s1OrbitSpd;
    if (p.satFireCd > 0) p.satFireCd--;
    if (p.satT > 0) {
      p.satT--;
      if (p.satT <= 0) {
        p.satC = 0;
        p.satFireCd = 0;
        p.cd.s1 = s1Cd;
      }
    }
  }
  if (p.burrow > 0) {
    p.burrow--;
    if (p.burrow === 0) {
      move(S, p, 0, 0);
    }
  }

  let ax = I.ax;
  let ay = I.ay;
  if (!ax && !ay) {
    if (o && (R.wallVision || hasLineOfSight(p.x, p.y, o.x, o.y, getArenaWalls(R.arenaId)))) {
      ax = o.x - p.x;
      ay = o.y - p.y;
    } else {
      ax = p.fx;
      ay = p.fy;
    }
  }
  const al = Math.hypot(ax, ay) || 1;
  ax /= al;
  ay /= al;
  if (p.ultT <= 0) {
    p.fx = ax;
    p.fy = ay;
  }

  let mx = I.mx;
  let my = I.my;
  const ml = Math.hypot(mx, my);
  if (ml > 1) {
    mx /= ml;
    my /= ml;
  }

  if (p.kx || p.ky) {
    if (p.burrow > 0) moveBurrowed(p, p.kx, p.ky);
    else move(S, p, p.kx, p.ky);
    p.kx *= 0.8;
    p.ky *= 0.8;
    if (Math.hypot(p.kx, p.ky) < 0.1) {
      p.kx = 0;
      p.ky = 0;
    }
  }

  if (p.ultT > 0) {
    p.ultT--;
    if (p.ultK === 3) {
      p.inv = Math.max(p.inv, 2);
      move(S, p, mx * B.pack3.sp * C.SPDMUL * B.pack3.ultSpdMul, my * B.pack3.sp * C.SPDMUL * B.pack3.ultSpdMul);
      return;
    }
    p.fx = p.ux;
    p.fy = p.uy;
    if (p.ultK === 0) {
      if (B.pack0.ultSpdMul > 0) {
        move(S, p, mx * B.pack0.sp * C.SPDMUL * B.pack0.ultSpdMul, my * B.pack0.sp * C.SPDMUL * B.pack0.ultSpdMul);
      }
      if (p.ultT % Math.max(1, Math.round(B.pack0.ultInterval)) === 0) {
        p.atkT = 8;
        p.atkSide = 1 - p.atkSide;
      }
    } else if (p.ultK === 1 && B.pack1.ultSpdMul > 0) {
      move(S, p, mx * B.pack1.sp * C.SPDMUL * B.pack1.ultSpdMul, my * B.pack1.sp * C.SPDMUL * B.pack1.ultSpdMul);
    }
    return;
  }

  if (p.rush > 0) {
    p.rush--;
    move(S, p, p.rx * B.pack0.s1Spd, p.ry * B.pack0.s1Spd);
    return;
  }

  if (p.glide > 0) {
    p.glide--;
    move(S, p, p.gx * B.pack1.s1Spd, p.gy * B.pack1.s1Spd);
    return;
  }

  if (p.dodge > 0) {
    p.dodge--;
    move(S, p, p.dx * com.dodgeSpd, p.dy * com.dodgeSpd);
    return;
  }

  if (p.stun > 0) {
    p.stun--;
    return;
  }

  if (p.burrow > 0) {
    if (I.s1) {
      p.burrow = 0;
      move(S, p, 0, 0);
    } else {
      moveBurrowed(p, mx * sp * C.SPDMUL * B.pack3.s1SpdMul, my * sp * C.SPDMUL * B.pack3.s1SpdMul);
    }
    return;
  }

  const dcActivePreview =
    pkId === 5 && I.s2 > 0 && ((p.ovT ?? 0) > 0 || (p.elec ?? 100) > 0);
  p.dcOn = dcActivePreview ? 1 : 0;
  const spdMulSelfPreview =
    (p.swing > 0 ? B.pack4.s2SpdMul : 1) *
    (dcActivePreview
      ? (p.ovT ?? 0) > 0
        ? B.pack5.ultS2SpdMul
        : B.pack5.s2SpdMul
      : 1) *
    ((p.slow ?? 0) > 0 ? (p.slowMul ?? 1) : 1);
  const moveSpd = sp * C.SPDMUL * spdMulSelfPreview;
  move(S, p, mx * moveSpd, my * moveSpd);

  if (I.dodge && p.cd.dodge <= 0) {
    p.cd.dodge = com.dodgeCd;
    p.dodge = com.dodgeDur;
    p.inv = com.dodgeInv;
    p.dx = ml > 0.1 ? mx : -ax;
    p.dy = ml > 0.1 ? my : -ay;
    return;
  }

  if (I.atk && p.cd.atk <= 0) {
    p.cd.atk = com.atkCd;
    p.atkT = 10;
    p.atkSide = 1 - p.atkSide;
  }

  if (I.s1) {
    if (pkId === 4 && p.satC > 0) {
      if (p.satFireCd <= 0) {
        p.satC--;
        p.satFireCd = B.pack4.s1FireInterval;
        if (p.satC <= 0) {
          p.satC = 0;
          p.satT = 0;
          p.satFireCd = 0;
          p.cd.s1 = s1Cd;
        }
      }
    } else if (p.cd.s1 <= 0) {
      if (pkId !== 4) {
        p.cd.s1 =
          pkId === 5 && (p.ovT ?? 0) > 0
            ? Math.max(1, Math.round(s1Cd * B.pack5.ultS1CdMul))
            : s1Cd;
      }
      const power = (I.ap ?? 0.75) > 0 ? Math.max(0.05, Math.min(1, I.ap ?? 0.75)) : 0.75;
      if (pkId === 0) {
        p.rush = Math.max(1, Math.round(B.pack0.s1MinFrames + power * B.pack0.s1SpanFrames));
        p.rh = 0;
        p.rx = ax;
        p.ry = ay;
      } else if (pkId === 1) {
        p.glide = Math.max(1, Math.round(B.pack1.s1MinFrames + power * B.pack1.s1SpanFrames));
        p.gx = ax;
        p.gy = ay;
      } else if (pkId === 3) {
        p.burrow = B.pack3.s1Dur;
      } else if (pkId === 4) {
        p.satC = 3;
        p.satT = B.pack4.s1Dur;
        p.satFireCd = 0;
        p.satA = Math.atan2(ay, ax);
      }
    }
  }

  if (I.s2 && pkId !== 5) {
    if (pkId === 6 && (p.iceShieldT ?? 0) > 0) {
      p.iceShieldT = 0;
    } else if (p.cd.s2 <= 0) {
      p.cd.s2 = s2Cd;
      if (pkId === 4) {
        p.swing = B.pack4.s2Dur;
      } else if (pkId === 6) {
        p.iceShieldT = B.pack6.s2Dur;
      }
    }
  }

  if (I.ult && p.ult >= 100) {
    p.ult = 0;
    if (pkId === 0) {
      p.ultT = B.pack0.ultDur;
      p.ultK = 0;
      p.ux = ax;
      p.uy = ay;
    } else if (pkId === 1) {
      p.ultT = B.pack1.ultDur;
      p.ultK = 1;
      p.ux = ax;
      p.uy = ay;
    } else if (pkId === 3) {
      p.ultT = B.pack3.ultDur;
      p.ultK = 3;
      p.inv = Math.max(p.inv, B.pack3.ultDur);
      p.ux = ax;
      p.uy = ay;
    } else if (pkId === 5) {
      p.ovT = B.pack5.ultDur;
      p.elec = 100;
      p.cd.s1 = Math.min(p.cd.s1, Math.max(1, Math.round(B.pack5.s1Cd * B.pack5.ultS1CdMul)));
    }
  }
}

function fight(S: SimState, inp: readonly PlayerInput[]): void {
  const P = S.players;
  const ts = getTeamSize(S);
  const C = CFG;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const R = S.rules ?? DEFAULT_ROOM_SETTINGS;
  const com = B.common;
  const maxHp = Math.max(1, Math.round(com.hp * R.hpMul));

  P.forEach((p, i) => {
    if (!p || p.hp <= 0) return;
    const I = inp[i] ?? blankInput();
    const pkId = S.packs[i] ?? 0;
    const { sp, s1Cd, s2Cd } = getPackParams(B, pkId);

    if (p.cd.atk > 0) p.cd.atk--;
    if (p.cd.s1 > 0) p.cd.s1--;
    if (p.cd.s2 > 0) p.cd.s2--;
    if (p.cd.dodge > 0) p.cd.dodge--;

    if (p.atkT > 0) p.atkT--;
    if (p.boost > 0) p.boost--;
    if (p.inv > 0) p.inv--;
    if (p.dark > 0) p.dark--;
    if (p.swing > 0) p.swing--;
    if ((p.slow ?? 0) > 0) {
      p.slow = (p.slow ?? 0) - 1;
      if ((p.slow ?? 0) <= 0) p.slowMul = 1;
    }
    if ((p.ovT ?? 0) > 0) {
      p.ovT = (p.ovT ?? 0) - 1;
      p.elec = 100;
    }
    if ((p.iceShieldT ?? 0) > 0) {
      p.iceShieldT = (p.iceShieldT ?? 0) - 1;
      if ((p.iceShieldT ?? 0) <= 0) {
        triggerIceShatter(S, i);
      }
    }    if (p.satC > 0) {
      p.satA += B.pack4.s1OrbitSpd;
      if (p.satFireCd > 0) p.satFireCd--;
      if (!p.satHit) p.satHit = [0, 0, 0, 0];
      for (let h = 0; h < p.satHit.length; h++) {
        if (p.satHit[h] > 0) p.satHit[h]--;
      }
      if (p.satT > 0) {
        p.satT--;
        if (p.satT <= 0) {
          p.satC = 0;
          p.satFireCd = 0;
          p.cd.s1 = s1Cd;
        }
      }
      if (p.satC > 0) {
        const orbR = B.pack4.s1OrbitRadius;
        const hitDist = C.R + B.pack4.s1ShotRadius;
        const crateTick = B.pack4.s1CrateDmg > 0 && S.tick % Math.max(1, Math.round(B.pack4.s1OrbitHitCd)) === 0;
        for (let k = 0; k < p.satC; k++) {
          const sa = p.satA + (k * Math.PI * 2) / 3;
          const sx = p.x + Math.cos(sa) * orbR;
          const sy = p.y + Math.sin(sa) * orbR;
          for (let j = 0; j < P.length; j++) {
            if (!isEnemyIndex(i, j, ts)) continue;
            if ((p.satHit[j] ?? 0) > 0) continue;
            const o = P[j];
            if (!o || o.hp <= 0 || o.burrow > 0) continue;
            const odx = o.x - sx;
            const ody = o.y - sy;
            const od = Math.hypot(odx, ody);
            if (od <= hitDist) {
              if (o.inv > 0) continue;
              const rx = od > 0 ? odx / od : Math.cos(sa);
              const ry = od > 0 ? ody / od : Math.sin(sa);
              hurt(
                S,
                j,
                B.pack4.s1OrbitDmg * mul(p),
                rx * B.pack4.s1OrbitKnock,
                ry * B.pack4.s1OrbitKnock,
                false,
                i
              );
              p.satHit[j] = B.pack4.s1OrbitHitCd;
            }
          }
          if (crateTick) {
            for (const c of S.crates) {
              if (Math.hypot(c.x - sx, c.y - sy) <= 14 + B.pack4.s1ShotRadius) {
                damageCrate(S, c, B.pack4.s1CrateDmg, i);
              }
            }
          }
        }
      }
    }
    if (p.burrow > 0) {
      p.burrow--;
      if (p.burrow === 0) {
        emergeBurrow(S, i);
      }
    }
    if (p.dot > 0) {
      p.dot--;
      if (p.dot % 20 === 0) {
        const wasAliveDot = p.hp > 0;
        const dealt = Math.min(p.hp, 1);
        p.hp = Math.max(0, p.hp - 1);
        const ownerIdx = p.dotBy !== undefined && p.dotBy >= 0 ? p.dotBy : -1;
        const owner = ownerIdx >= 0 ? P[ownerIdx] : undefined;
        if (owner) {
          owner.dmgDealt += dealt;
          if (wasAliveDot && p.hp <= 0 && ts === 2 && S.packs[ownerIdx] === 5) {
            owner.elec = Math.min(100, (owner.elec ?? 100) + B.pack5.s2KillGain);
          }
        }
      }
    }
    p.ult = Math.min(100, p.ult + C.GAIN.tick * R.ultChargeMul);

    let ax = I.ax;
    let ay = I.ay;
    if (!ax && !ay) {
      const target = findNearestEnemy(S, i, true);
      if (target) {
        ax = target.player.x - p.x;
        ay = target.player.y - p.y;
      } else {
        ax = p.fx;
        ay = p.fy;
      }
    }
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    if (p.ultT <= 0) {
      p.fx = ax;
      p.fy = ay;
    }

    let mx = I.mx;
    let my = I.my;
    const ml = Math.hypot(mx, my);
    if (ml > 1) {
      mx /= ml;
      my /= ml;
    }

    if (p.kx || p.ky) {
      if (p.burrow > 0) moveBurrowed(p, p.kx, p.ky);
      else move(S, p, p.kx, p.ky);
      p.kx *= 0.8;
      p.ky *= 0.8;
      if (Math.hypot(p.kx, p.ky) < 0.1) {
        p.kx = 0;
        p.ky = 0;
      }
    }

    if (p.ultT > 0) {
      p.ultT--;
      ultTick(S, i, mx, my);
      return;
    }

    if (p.rush > 0) {
      p.rush--;
      move(S, p, p.rx * B.pack0.s1Spd, p.ry * B.pack0.s1Spd);
      for (let j = 0; j < P.length; j++) {
        if (!isEnemyIndex(i, j, ts)) continue;
        if ((p.rh & (1 << j)) !== 0) continue;
        const o = P[j];
        if (!o || o.hp <= 0) continue;
        if (Math.hypot(o.x - p.x, o.y - p.y) < 2 * C.R + B.pack0.s1HitRadius) {
          p.rh |= 1 << j;
          hurt(S, j, B.pack0.s1Dmg * mul(p), p.rx * 9, p.ry * 9, false, i);
          o.stun = Math.max(o.stun, B.pack0.s1Stun);
        }
      }
      for (const c of S.crates) {
        if (Math.hypot(c.x - p.x, c.y - p.y) < C.R + 30 && p.rush % 3 === 0) {
          damageCrate(S, c, 2, i);
        }
      }
      return;
    }

    if (p.glide > 0) {
      p.glide--;
      move(S, p, p.gx * B.pack1.s1Spd, p.gy * B.pack1.s1Spd);
      return;
    }

    if (p.dodge > 0) {
      p.dodge--;
      move(S, p, p.dx * com.dodgeSpd, p.dy * com.dodgeSpd);
      return;
    }

    if (p.stun > 0) {
      p.stun--;
      return;
    }

    if (p.burrow > 0) {
      if (I.s1) {
        emergeBurrow(S, i);
      } else {
        moveBurrowed(p, mx * sp * C.SPDMUL * B.pack3.s1SpdMul, my * sp * C.SPDMUL * B.pack3.s1SpdMul);
      }
      return;
    }

    const isOv = (p.ovT ?? 0) > 0;
    const curElec = p.elec ?? 100;
    let dcActive = false;
    if (pkId === 5) {
      if (I.s2 && (isOv || curElec > 0)) {
        dcActive = true;
        if (!isOv) {
          p.elec = Math.max(0, curElec - B.pack5.s2Drain);
        } else {
          p.elec = 100;
        }
      } else {
        p.elec = Math.min(100, (isOv ? 100 : curElec) + B.pack5.s2Regen);
      }
    }
    p.dcOn = dcActive ? 1 : 0;

    const spdMulSelf =
      (p.swing > 0 ? B.pack4.s2SpdMul : 1) *
      (dcActive ? (isOv ? B.pack5.ultS2SpdMul : B.pack5.s2SpdMul) : 1) *
      ((p.slow ?? 0) > 0 ? (p.slowMul ?? 1) : 1);
    const moveSpd = sp * C.SPDMUL * spdMulSelf;
    move(S, p, mx * moveSpd, my * moveSpd);

    if (I.dodge && p.cd.dodge <= 0) {
      p.cd.dodge = com.dodgeCd;
      p.dodge = com.dodgeDur;
      p.inv = com.dodgeInv;
      p.dx = ml > 0.1 ? mx : -ax;
      p.dy = ml > 0.1 ? my : -ay;
      S.ev.push({ t: 'dodge', x: p.x, y: p.y, i });
      return;
    }

    if (I.atk && p.cd.atk <= 0) {
      p.cd.atk = com.atkCd;
      p.atkT = 10;
      p.atkSide = 1 - p.atkSide;
      const a = C.ATK;
      for (let j = 0; j < P.length; j++) {
        if (!isEnemyIndex(i, j, ts)) continue;
        const o = P[j];
        if (!o || o.hp <= 0) continue;
        const dx = o.x - p.x;
        const dy = o.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d <= com.atkRange + C.R && (dx * ax + dy * ay) / (d || 1) >= a.cos) {
          hurt(
            S,
            j,
            com.atkDmg * mul(p),
            ax * com.atkDmg * 0.5,
            ay * com.atkDmg * 0.5,
            false,
            i
          );
        }
      }
      for (const c of S.crates) {
        const cx = c.x - p.x;
        const cy = c.y - p.y;
        const cd = Math.hypot(cx, cy);
        if (cd <= com.atkRange + 14 && (cx * ax + cy * ay) / (cd || 1) >= a.cos) {
          damageCrate(S, c, 1, i);
        }
      }
      damageTurretsInRadius(S, p.x + ax * 20, p.y + ay * 20, com.atkRange, com.atkDmg * mul(p), i);
      S.ev.push({ t: 'punch', x: p.x + ax * 24, y: p.y + ay * 24, i });
    }

    if (I.s1) {
      if (pkId === 4 && p.satC > 0) {
        if (p.satFireCd <= 0) {
          p.satC--;
          p.satFireCd = B.pack4.s1FireInterval;
          if (p.satC <= 0) {
            p.satC = 0;
            p.satT = 0;
            p.satFireCd = 0;
            p.cd.s1 = s1Cd;
          }
          const launchX = p.x + ax * 18;
          const launchY = p.y + ay * 18;
          S.shots.push({
            id: S.nextEid++,
            x: launchX,
            y: launchY,
            vx: ax * B.pack4.s1ShotSpd,
            vy: ay * B.pack4.s1ShotSpd,
            o: i,
            dmg: B.pack4.s1ShotDmg * mul(p),
            life: B.pack4.s1ShotLife,
            r: B.pack4.s1ShotRadius,
            dot: 0,
            crateDmg: B.pack4.s1CrateDmg,
            pierceWalls: true,
            knock: B.pack4.s1ShotKnock,
            kind: 'sat',
          });
          S.ev.push({ t: 'sat', x: launchX, y: launchY, i, mode: 'launch' });
        }
      } else if (p.cd.s1 <= 0) {
        if (pkId !== 4) {
          p.cd.s1 =
            pkId === 5 && (p.ovT ?? 0) > 0
              ? Math.max(1, Math.round(s1Cd * B.pack5.ultS1CdMul))
              : s1Cd;
        }
        cast(S, i, pkId, 1, ax, ay, I.ap ?? 0.75);
      }
    }
    if (I.s2 && pkId !== 5) {
      if (pkId === 6 && (p.iceShieldT ?? 0) > 0) {
        triggerIceShatter(S, i);
      } else if (p.cd.s2 <= 0) {
        p.cd.s2 = s2Cd;
        cast(S, i, pkId, 2, ax, ay, I.ap ?? 0.75);
      }
    }
    if (I.ult && p.ult >= 100) {
      p.ult = 0;
      cast(S, i, pkId, 3, ax, ay, I.ap ?? 0.75);
    }
  });

  S.decoys = S.decoys.filter((d) => {
    d.x = Math.max(0, Math.min(C.W, d.x + d.vx));
    d.y = Math.max(0, Math.min(C.H, d.y + d.vy));
    return --d.life > 0;
  });

  S.shots = S.shots.filter((s) => {
    const prevX = s.x;
    const prevY = s.y;
    s.x += s.vx;
    s.y += s.vy;
    if (--s.life <= 0) return false;

    // Arena edge bounce or despawn
    if (s.x < s.r || s.x > C.W - s.r || s.y < s.r || s.y > C.H - s.r) {
      if ((s.bounces ?? 0) > 0) {
        if (s.x < s.r) {
          s.x = s.r;
          s.vx = Math.abs(s.vx);
        } else if (s.x > C.W - s.r) {
          s.x = C.W - s.r;
          s.vx = -Math.abs(s.vx);
        }
        if (s.y < s.r) {
          s.y = s.r;
          s.vy = Math.abs(s.vy);
        } else if (s.y > C.H - s.r) {
          s.y = C.H - s.r;
          s.vy = -Math.abs(s.vy);
        }
        s.bounces = (s.bounces ?? 0) - 1;
        s.dmg += s.bounceBonus ?? 0;
        if (s.kind === 'gear') {
          const bWalls = getArenaWalls(S.rules?.arenaId);
          let bestEn: PlayerState | null = null;
          let bestD = 320;
          for (let j = 0; j < P.length; j++) {
            if (!isEnemyIndex(s.o, j, ts)) continue;
            const en = P[j];
            if (!en || en.hp <= 0 || en.burrow > 0) continue;
            const dd = Math.hypot(en.x - s.x, en.y - s.y);
            if (dd < bestD && hasLineOfSight(s.x, s.y, en.x, en.y, bWalls)) {
              bestD = dd;
              bestEn = en;
            }
          }
          if (bestEn) {
            const spd = Math.hypot(s.vx, s.vy) || 1;
            const curAng = Math.atan2(s.vy, s.vx);
            const tgtAng = Math.atan2(bestEn.y - s.y, bestEn.x - s.x);
            const diff = Math.atan2(Math.sin(tgtAng - curAng), Math.cos(tgtAng - curAng));
            const maxBend = 0.62;
            const newAng = curAng + Math.max(-maxBend, Math.min(maxBend, diff));
            s.vx = Math.cos(newAng) * spd;
            s.vy = Math.sin(newAng) * spd;
          }
        }
        S.ev.push({ t: 'ricochet', x: s.x, y: s.y });
      } else {
        return false;
      }
    }

    const crateHitDmg = s.crateDmg !== undefined ? s.crateDmg : s.r >= 15 ? 3 : 2;
    if (crateHitDmg > 0) {
      for (const c of S.crates) {
        if (Math.abs(s.x - c.x) < 14 + s.r && Math.abs(s.y - c.y) < 14 + s.r) {
          damageCrate(S, c, crateHitDmg, s.o);
          return false;
        }
      }
    }
    if (!s.pierceWalls) {
      const walls = getArenaWalls(S.rules?.arenaId);
      for (const r of walls) {
        if (s.x > r[0] - s.r && s.x < r[0] + r[2] + s.r && s.y > r[1] - s.r && s.y < r[1] + r[3] + s.r) {
          if ((s.bounces ?? 0) > 0) {
            const wasLeft = prevX <= r[0] - s.r;
            const wasRight = prevX >= r[0] + r[2] + s.r;
            const wasTop = prevY <= r[1] - s.r;
            const wasBottom = prevY >= r[1] + r[3] + s.r;
            if (wasLeft || wasRight) {
              s.vx = -s.vx;
              s.x = wasLeft ? r[0] - s.r - 0.5 : r[0] + r[2] + s.r + 0.5;
            } else if (wasTop || wasBottom) {
              s.vy = -s.vy;
              s.y = wasTop ? r[1] - s.r - 0.5 : r[1] + r[3] + s.r + 0.5;
            } else {
              const dl = Math.abs(s.x - (r[0] - s.r));
              const dr = Math.abs(r[0] + r[2] + s.r - s.x);
              const dt = Math.abs(s.y - (r[1] - s.r));
              const db = Math.abs(r[1] + r[3] + s.r - s.y);
              if (Math.min(dl, dr) < Math.min(dt, db)) {
                s.vx = -s.vx;
                s.x = dl < dr ? r[0] - s.r - 0.5 : r[0] + r[2] + s.r + 0.5;
              } else {
                s.vy = -s.vy;
                s.y = dt < db ? r[1] - s.r - 0.5 : r[1] + r[3] + s.r + 0.5;
              }
            }
            s.bounces = (s.bounces ?? 0) - 1;
            s.dmg += s.bounceBonus ?? 0;
            if (s.kind === 'gear') {
              let bestEn: PlayerState | null = null;
              let bestD = 320;
              for (let j = 0; j < P.length; j++) {
                if (!isEnemyIndex(s.o, j, ts)) continue;
                const en = P[j];
                if (!en || en.hp <= 0 || en.burrow > 0) continue;
                const dd = Math.hypot(en.x - s.x, en.y - s.y);
                if (dd < bestD && hasLineOfSight(s.x, s.y, en.x, en.y, walls)) {
                  bestD = dd;
                  bestEn = en;
                }
              }
              if (bestEn) {
                const spd = Math.hypot(s.vx, s.vy) || 1;
                const curAng = Math.atan2(s.vy, s.vx);
                const tgtAng = Math.atan2(bestEn.y - s.y, bestEn.x - s.x);
                const diff = Math.atan2(Math.sin(tgtAng - curAng), Math.cos(tgtAng - curAng));
                const maxBend = 0.62;
                const newAng = curAng + Math.max(-maxBend, Math.min(maxBend, diff));
                s.vx = Math.cos(newAng) * spd;
                s.vy = Math.sin(newAng) * spd;
              }
            }
            S.ev.push({ t: 'ricochet', x: s.x, y: s.y });
          } else {
            return false;
          }
          break;
        }
      }
    }
    // Check enemy turrets
    if (S.turrets && S.turrets.length > 0) {
      for (const tr of S.turrets) {
        if (tr.hp <= 0 || !isEnemyIndex(s.o, tr.o, ts)) continue;
        if (Math.hypot(tr.x - s.x, tr.y - s.y) < 16 + s.r) {
          tr.hp -= s.dmg;
          S.ev.push({ t: 'crate', x: tr.x, y: tr.y });
          return false;
        }
      }
    }
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(s.o, j, ts)) continue;
      const t = P[j];
      if (!t || t.hp <= 0) continue;
      if (Math.hypot(t.x - s.x, t.y - s.y) < C.R + s.r) {
        if (t.inv > 0) continue;
        const sl = Math.hypot(s.vx, s.vy) || 1;
        const kx = s.knock !== undefined ? (s.vx / sl) * s.knock : s.vx * 0.45;
        const ky = s.knock !== undefined ? (s.vy / sl) * s.knock : s.vy * 0.45;
        hurt(S, j, s.dmg, kx, ky, false, s.o, Boolean(s.isUlt));
        if (s.dot) {
          t.dot = B.pack2.s1DotTicks;
          t.dotBy = s.o;
        }
        if (s.slowTicks && s.slowTicks > 0 && s.slowMul !== undefined) {
          t.slow = Math.max(t.slow ?? 0, s.slowTicks);
          t.slowMul = Math.min(t.slowMul && (t.slow ?? 0) > 0 ? t.slowMul : 1, s.slowMul);
        }
        return false;
      }
    }
    return true;
  });

  S.bombs = S.bombs.filter((b) => {
    b.t++;
    const u = Math.min(1, b.t / b.maxT);
    b.x = b.sx + (b.tx - b.sx) * u;
    b.y = b.sy + (b.ty - b.sy) * u;
    if (b.t < b.maxT) return true;

    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(b.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0) continue;
      const dx = en.x - b.tx;
      const dy = en.y - b.ty;
      const d = Math.hypot(dx, dy);
      if (d <= b.r + C.R) {
        hurt(
          S,
          j,
          b.dmg,
          (dx / (d || 1)) * B.pack1.s2Knock,
          (dy / (d || 1)) * B.pack1.s2Knock,
          false,
          b.o
        );
      }
    }
    for (const c of S.crates) {
      if (Math.hypot(c.x - b.tx, c.y - b.ty) <= b.r + 14) {
        damageCrate(S, c, B.pack1.s2CrateDmg, b.o);
      }
    }
    damageTurretsInRadius(S, b.tx, b.ty, b.r, b.dmg, b.o);
    S.ev.push({ t: 'wave', x: b.tx, y: b.ty, r: b.r });
    return false;
  });

  S.blackHoles = S.blackHoles.filter((bh) => {
    bh.t++;
    const tickDmg = bh.t % Math.max(1, bh.interval) === 1;
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(bh.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0 || en.burrow > 0) continue;
      const dx = bh.x - en.x;
      const dy = bh.y - en.y;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d <= bh.pullR) {
        const pull = Math.min(
          d,
          bh.pullForce * (0.55 + 0.45 * (1 - d / Math.max(1, bh.pullR)))
        );
        move(S, en, (dx / d) * pull, (dy / d) * pull);
      }
      const afterD = Math.hypot(bh.x - en.x, bh.y - en.y);
      if (tickDmg && afterD <= bh.coreR + C.R) {
        hurt(S, j, bh.dmg, 0, 0, true, bh.o, true);
      }
    }
    if (tickDmg && bh.crateDmg > 0) {
      for (const c of S.crates) {
        if (Math.hypot(c.x - bh.x, c.y - bh.y) <= bh.coreR + 14) {
          damageCrate(S, c, bh.crateDmg, bh.o);
        }
      }
    }
    return bh.t < bh.maxT;
  });

  if (!S.blizzards) S.blizzards = [];
  S.blizzards = S.blizzards.filter((bz) => {
    bz.t++;
    const tickDmg = bz.t % Math.max(1, bz.interval) === 1;
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(bz.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0 || en.burrow > 0) continue;
      if (Math.hypot(en.x - bz.x, en.y - bz.y) <= bz.r + C.R) {
        if (bz.slowTicks > 0) {
          en.slow = Math.max(en.slow ?? 0, bz.slowTicks);
          en.slowMul = Math.min(
            en.slowMul && (en.slow ?? 0) > 0 ? en.slowMul : 1,
            bz.slowMul
          );
        }
        if (tickDmg && en.inv <= 0) {
          hurt(S, j, bz.dmg, 0, 0, true, bz.o, true);
        }
      }
    }
    if (tickDmg && bz.crateDmg > 0) {
      for (const c of S.crates) {
        if (Math.hypot(c.x - bz.x, c.y - bz.y) <= bz.r + 14) {
          damageCrate(S, c, bz.crateDmg, bz.o);
        }
      }
    }
    return bz.t < bz.maxT;
  });

  if (!S.mines) S.mines = [];
  S.mines = S.mines.filter((m) => {
    m.t++;
    if (m.t >= m.maxT) return false;
    if (m.t < m.armT) return true;
    let triggered = false;
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(m.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0 || en.burrow > 0) continue;
      if (Math.hypot(en.x - m.x, en.y - m.y) <= m.trigR + C.R * 0.65) {
        triggered = true;
        break;
      }
    }
    if (!triggered) return true;
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(m.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0 || en.burrow > 0 || en.inv > 0) continue;
      const dx = en.x - m.x;
      const dy = en.y - m.y;
      const d = Math.hypot(dx, dy);
      if (d <= m.blastR + C.R) {
        const rx = d > 0 ? dx / d : 1;
        const ry = d > 0 ? dy / d : 0;
        hurt(S, j, m.dmg, rx * m.knock, ry * m.knock, m.stun <= 0, m.o);
        if (m.stun > 0) {
          en.stun = Math.max(en.stun, m.stun);
        }
      }
    }
    if (m.crateDmg > 0) {
      for (const c of S.crates) {
        if (Math.hypot(c.x - m.x, c.y - m.y) <= m.blastR + 14) {
          damageCrate(S, c, m.crateDmg, m.o);
        }
      }
    }
    damageTurretsInRadius(S, m.x, m.y, m.blastR, m.dmg, m.o);
    S.ev.push({ t: 'mine', x: m.x, y: m.y, i: m.o, mode: 'boom', r: m.blastR });
    return false;
  });

  if (!S.turrets) S.turrets = [];
  const arenaWallsForTurret = getArenaWalls(S.rules?.arenaId);
  S.turrets = S.turrets.filter((tr) => {
    tr.t++;
    if (tr.hp <= 0 || tr.t >= tr.maxT) {
      S.ev.push({ t: 'turret', x: tr.x, y: tr.y, i: tr.o, mode: 'destroy' });
      return false;
    }
    if (tr.fireCd > 0) tr.fireCd--;
    let bestTarget: PlayerState | null = null;
    let bestDist = tr.range;
    for (let j = 0; j < P.length; j++) {
      if (!isEnemyIndex(tr.o, j, ts)) continue;
      const en = P[j];
      if (!en || en.hp <= 0 || en.burrow > 0) continue;
      const d = Math.hypot(en.x - tr.x, en.y - tr.y);
      if (d <= bestDist && hasLineOfSight(tr.x, tr.y, en.x, en.y, arenaWallsForTurret)) {
        bestDist = d;
        bestTarget = en;
      }
    }
    if (bestTarget) {
      const targetAng = Math.atan2(bestTarget.y - tr.y, bestTarget.x - tr.x);
      const diff = Math.atan2(Math.sin(targetAng - tr.ang), Math.cos(targetAng - tr.ang));
      tr.ang += Math.max(-0.28, Math.min(0.28, diff));
      if (tr.fireCd <= 0 && Math.abs(diff) < 0.42) {
        tr.fireCd = tr.fireInterval;
        const dx = Math.cos(tr.ang);
        const dy = Math.sin(tr.ang);
        S.shots.push({
          id: S.nextEid++,
          x: tr.x + dx * 18,
          y: tr.y + dy * 18,
          vx: dx * tr.shotSpd,
          vy: dy * tr.shotSpd,
          o: tr.o,
          dmg: tr.dmg,
          life: tr.shotLife,
          r: 7.5,
          dot: 0,
          crateDmg: tr.crateDmg,
          kind: 'turret',
          isUlt: true,
        });
        S.ev.push({ t: 'shot', x: tr.x + dx * 18, y: tr.y + dy * 18, i: tr.o, dot: 0 });
      }
    } else {
      tr.ang += 0.02;
    }
    return true;
  });

  S.crates = S.crates.filter((c) => {
    if (c.hp > 0) return true;
    S.ev.push({ t: 'break', x: c.x, y: c.y });
    const dropRate = R.cratesEnabled ? R.itemDropRate : 0;
    if (dropRate > 0 && rnd(S) < dropRate) {
      const kinds: ItemType[] = ['heal', 'ult', 'boost'];
      S.items.push({
        id: S.nextEid++,
        x: c.x,
        y: c.y,
        type: kinds[Math.floor(rnd(S) * 3)],
        life: C.ITEM.life,
      });
    }
    return false;
  });

  S.items = S.items.filter((it) => {
    if (--it.life <= 0) return false;
    for (const p of P) {
      if (!p || p.hp <= 0) continue;
      if (Math.hypot(p.x - it.x, p.y - it.y) < C.R + 8) {
        if (it.type === 'heal') p.hp = Math.min(maxHp, p.hp + C.ITEM.heal);
        else if (it.type === 'ult') p.ult = Math.min(100, p.ult + C.ITEM.ult);
        else p.boost = C.ITEM.boost;
        S.ev.push({ t: 'item', x: it.x, y: it.y, kind: it.type });
        return false;
      }
    }
    return true;
  });

  let alive0 = false;
  let alive1 = false;
  let hp0 = 0;
  let hp1 = 0;
  for (let j = 0; j < P.length; j++) {
    const team = getTeamOf(j, ts);
    const hp = Math.max(0, P[j].hp);
    if (team === 0) {
      if (hp > 0) alive0 = true;
      hp0 += hp;
    } else {
      if (hp > 0) alive1 = true;
      hp1 += hp;
    }
  }

  let w = -1;
  if (!alive0 || !alive1) {
    w = !alive0 && !alive1 ? -2 : alive0 ? 0 : 1;
  } else if (--S.timer <= 0) {
    w = Math.abs(hp0 - hp1) < 0.01 ? -2 : hp0 > hp1 ? 0 : 1;
  }
  if (w !== -1) {
    S.phase = 'roundEnd';
    S.timer = CFG.END;
    S.last = w < 0 ? -1 : w;
    if (w >= 0) {
      S.wins[w]++;
      if (S.wins[w] >= R.winRounds) S.winner = w;
    }
    S.ev.push({ t: 'roundEnd', w: S.last });
  }
}

export type CpuDifficulty = 'easy' | 'normal' | 'hard';

export const CPU_DIFFICULTY_LABELS: Record<CpuDifficulty, string> = {
  easy: 'やさしい',
  normal: 'ふつう',
  hard: 'つよい',
};

export interface CpuMemory {
  t: number;
  difficulty: CpuDifficulty;
  lastRound: number;
  strafe: number;
  strafeTimer: number;
  thinkTimer: number;
  aimAngle: number;
  aimInit: boolean;
  aimSway: number;
  aimSwayTarget: number;
  aimSwayTimer: number;
  sawEnemy: boolean;
  reactTimer: number;
  threatId: number;
  threatTimer: number;
  atkWait: number;
  prevEnemyX: number;
  prevEnemyY: number;
  hasPrevEnemy: boolean;
  lastSeenX: number;
  lastSeenY: number;
  lastSeenAge: number;
  patrolAngle: number;
  patrolTimer: number;
}

export function createCpuMemory(difficulty: CpuDifficulty = 'normal'): CpuMemory {
  return {
    t: 0,
    difficulty,
    lastRound: 1,
    strafe: Math.random() < 0.5 ? 1 : -1,
    strafeTimer: 45,
    thinkTimer: 16,
    aimAngle: 0,
    aimInit: false,
    aimSway: 0,
    aimSwayTarget: 0,
    aimSwayTimer: 24,
    sawEnemy: false,
    reactTimer: 0,
    threatId: -1,
    threatTimer: 0,
    atkWait: 0,
    prevEnemyX: CFG.W / 2,
    prevEnemyY: CFG.H / 2,
    hasPrevEnemy: false,
    lastSeenX: CFG.W / 2,
    lastSeenY: CFG.H / 2,
    lastSeenAge: 999,
    patrolAngle: Math.random() * Math.PI * 2,
    patrolTimer: 40,
  };
}

interface CpuProfile {
  reactMin: number;
  reactMax: number;
  dodgeReactMin: number;
  dodgeReactMax: number;
  dodgeProb: number;
  thinkMin: number;
  thinkMax: number;
  skillProb: number;
  turnRate: number;
  swayAmp: number;
  lead: number;
  atkPauseMin: number;
  atkPauseMax: number;
  kiteLowHp: number;
  itemRange: number;
  crateEngage: boolean;
}

function getCpuProfile(difficulty: CpuDifficulty): CpuProfile {
  if (difficulty === 'easy') {
    return {
      reactMin: 24,
      reactMax: 34,
      dodgeReactMin: 20,
      dodgeReactMax: 28,
      dodgeProb: 0.2,
      thinkMin: 22,
      thinkMax: 34,
      skillProb: 0.38,
      turnRate: 0.095,
      swayAmp: 0.22,
      lead: 0,
      atkPauseMin: 12,
      atkPauseMax: 24,
      kiteLowHp: 0.2,
      itemRange: 130,
      crateEngage: false,
    };
  }
  if (difficulty === 'hard') {
    return {
      reactMin: 8,
      reactMax: 12,
      dodgeReactMin: 7,
      dodgeReactMax: 11,
      dodgeProb: 0.72,
      thinkMin: 8,
      thinkMax: 13,
      skillProb: 0.86,
      turnRate: 0.28,
      swayAmp: 0.045,
      lead: 0.78,
      atkPauseMin: 0,
      atkPauseMax: 4,
      kiteLowHp: 0.4,
      itemRange: 270,
      crateEngage: true,
    };
  }
  return {
    reactMin: 13,
    reactMax: 20,
    dodgeReactMin: 11,
    dodgeReactMax: 17,
    dodgeProb: 0.48,
    thinkMin: 13,
    thinkMax: 21,
    skillProb: 0.65,
    turnRate: 0.17,
    swayAmp: 0.11,
    lead: 0.35,
    atkPauseMin: 4,
    atkPauseMax: 10,
    kiteLowHp: 0.34,
    itemRange: 210,
    crateEngage: true,
  };
}

function randInt(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function isPointBlocked(x: number, y: number, sl: readonly Rect[]): boolean {
  const pad = CFG.R + 4;
  if (x < pad || x > CFG.W - pad || y < pad || y > CFG.H - pad) return true;
  return sl.some((r) => x > r[0] - pad && x < r[0] + r[2] + pad && y > r[1] - pad && y < r[1] + r[3] + pad);
}

export function steerAroundWalls(
  x: number,
  y: number,
  mx: number,
  my: number,
  strafeSign: number,
  sl: readonly Rect[]
): [number, number] {
  const len = Math.hypot(mx, my);
  if (len < 0.05) return [0, 0];
  const baseAng = Math.atan2(my, mx);
  const offsets = [0, 0.55, -0.55, 1.05, -1.05, 1.6, -1.6, 2.2, -2.2];
  for (let k = 0; k < offsets.length; k++) {
    const off = offsets[k] * (k === 0 ? 1 : strafeSign);
    const ang = baseAng + off;
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    if (!isPointBlocked(x + cx * 24, y + cy * 24, sl) && !isPointBlocked(x + cx * 44, y + cy * 44, sl)) {
      return [cx * Math.min(1, len), cy * Math.min(1, len)];
    }
  }
  return [mx, my];
}

export function computeCpuInput(S: SimState, mem: CpuMemory, idx = 1): PlayerInput {
  const I = blankInput();
  if (S.phase !== 'fight') return I;

  const me = S.players[idx];
  if (!me || me.hp <= 0) return I;
  const ts = getTeamSize(S);
  const rules = S.rules ?? DEFAULT_ROOM_SETTINGS;
  const B = S.balance ?? DEFAULT_ARENA_BALANCE;
  const maxHp = Math.max(1, Math.round(B.common.hp * rules.hpMul));
  const prof = getCpuProfile(mem.difficulty);

  if (mem.lastRound !== S.round) {
    mem.lastRound = S.round;
    mem.sawEnemy = false;
    mem.reactTimer = 0;
    mem.threatId = -1;
    mem.threatTimer = 0;
    mem.hasPrevEnemy = false;
    mem.lastSeenAge = 999;
    mem.aimInit = false;
    mem.thinkTimer = randInt(prof.thinkMin, prof.thinkMax);
  }

  mem.t++;
  if (!mem.aimInit) {
    mem.aimAngle = Math.atan2(me.fy, me.fx);
    mem.aimInit = true;
  }

  if (--mem.strafeTimer <= 0) {
    mem.strafe = Math.random() < 0.5 ? 1 : -1;
    mem.strafeTimer = randInt(48, 105);
  }

  if (--mem.aimSwayTimer <= 0) {
    mem.aimSwayTarget = (Math.random() - 0.5) * 2 * prof.swayAmp;
    mem.aimSwayTimer = randInt(26, 48);
  }
  mem.aimSway += (mem.aimSwayTarget - mem.aimSway) * 0.12;

  const sl = solids(S);

  if (me.dark > 0) {
    if (--mem.patrolTimer <= 0) {
      mem.patrolAngle += (Math.random() - 0.5) * 1.8;
      mem.patrolTimer = randInt(22, 44);
    }
    const [dmx, dmy] = steerAroundWalls(
      me.x,
      me.y,
      Math.cos(mem.patrolAngle),
      Math.sin(mem.patrolAngle),
      mem.strafe,
      sl
    );
    I.mx = dmx;
    I.my = dmy;
    I.ax = Math.cos(mem.aimAngle);
    I.ay = Math.sin(mem.aimAngle);
    return I;
  }

  const nearest = findNearestEnemy(S, idx, false);
  const f = nearest?.player ?? null;
  const pk = S.packs[idx] ?? 0;

  const arenaWalls = getArenaWalls(rules.arenaId);
  const canSeeTarget = Boolean(
    f && (rules.wallVision || hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls))
  );

  let evx = 0;
  let evy = 0;
  if (canSeeTarget && f) {
    if (mem.hasPrevEnemy) {
      const dvx = f.x - mem.prevEnemyX;
      const dvy = f.y - mem.prevEnemyY;
      if (Math.hypot(dvx, dvy) < 28) {
        evx = dvx;
        evy = dvy;
      }
    }
    mem.prevEnemyX = f.x;
    mem.prevEnemyY = f.y;
    mem.hasPrevEnemy = true;
    mem.lastSeenX = f.x;
    mem.lastSeenY = f.y;
    mem.lastSeenAge = 0;

    if (!mem.sawEnemy) {
      mem.sawEnemy = true;
      mem.reactTimer = randInt(prof.reactMin, prof.reactMax);
    }
  } else {
    mem.sawEnemy = false;
    mem.hasPrevEnemy = false;
    mem.lastSeenAge++;
  }

  if (mem.reactTimer > 0) {
    mem.reactTimer--;
  }

  const reactingNow = !canSeeTarget || mem.reactTimer <= Math.floor(prof.reactMax * 0.55);
  const readyToAct = canSeeTarget && mem.reactTimer <= 0;

  const dc = S.decoys.find((d) => isEnemyIndex(idx, d.o, ts));
  const chaseDecoy = Boolean(dc && (!canSeeTarget || mem.difficulty === 'easy') && ((mem.t >> 6) & 1) === 0);

  let tx: number;
  let ty: number;
  let hasTargetPos = false;
  if (chaseDecoy && dc) {
    tx = dc.x;
    ty = dc.y;
    hasTargetPos = true;
  } else if (canSeeTarget && f && reactingNow) {
    tx = f.x;
    ty = f.y;
    hasTargetPos = true;
  } else if (me.burrow > 0 && f) {
    tx = f.x;
    ty = f.y;
    hasTargetPos = true;
  } else if (mem.lastSeenAge < 120) {
    tx = mem.lastSeenX;
    ty = mem.lastSeenY;
    hasTargetPos = true;
  } else {
    if (--mem.patrolTimer <= 0) {
      const toCenter = Math.atan2(CFG.H / 2 - me.y, CFG.W / 2 - me.x);
      mem.patrolAngle = toCenter + (Math.random() - 0.5) * 1.9;
      mem.patrolTimer = randInt(40, 85);
    }
    tx = me.x + Math.cos(mem.patrolAngle) * 180;
    ty = me.y + Math.sin(mem.patrolAngle) * 180;
  }

  const dx = tx - me.x;
  const dy = ty - me.y;
  const d = Math.hypot(dx, dy) || 1;
  const hpRatio = me.hp / maxHp;
  const isLowHp = hpRatio < prof.kiteLowHp;

  let want = 48;
  if (me.burrow > 0) {
    want = B.pack3.s1ExitDmg > 0 ? Math.max(12, B.pack3.s1ExitRadius * 0.45) : 16;
  } else if (me.ultT > 0 && (pk === 0 || pk === 3)) {
    want = 14;
  } else if (pk === 1) {
    want = isLowHp ? 245 : 195;
  } else if (pk === 2) {
    want = isLowHp ? 255 : 210;
  } else if (pk === 0) {
    want = isLowHp && me.ultT <= 0 ? 140 : 42;
  } else if (pk === 4) {
    want = isLowHp ? 175 : me.satC > 0 ? Math.max(46, B.pack4.s1OrbitRadius + 8) : 135;
  } else if (pk === 5) {
    want = isLowHp ? 250 : (me.ovT ?? 0) > 0 ? 205 : 225;
  } else if (pk === 6) {
    want = isLowHp ? 205 : (me.iceShieldT ?? 0) > 0 ? 95 : 170;
  } else if (pk === 7) {
    want = isLowHp ? 235 : 185;
  } else {
    want = isLowHp ? 145 : 46;
  }

  let forward = 0;
  if (!hasTargetPos) {
    forward = 0.85;
  } else if (d > want + 22) {
    forward = 1;
  } else if (d < want - 22) {
    forward = me.burrow > 0 ? 0.2 : -0.75;
  }

  const strafeWeight = !hasTargetPos ? 0 : me.burrow > 0 ? 0.16 : pk === 1 || pk === 2 ? 0.62 : 0.48;
  let mx = (dx / d) * forward - (dy / d) * mem.strafe * strafeWeight;
  let my = (dy / d) * forward + (dx / d) * mem.strafe * strafeWeight;

  // Item prioritization (heal when hurt, ult/boost when nearby & safe)
  let bestItem: { x: number; y: number; score: number } | null = null;
  for (const item of S.items) {
    const idist = Math.hypot(item.x - me.x, item.y - me.y);
    if (idist > prof.itemRange) continue;
    let priority = 0;
    if (item.type === 'heal' && hpRatio < 0.82) {
      priority = (1 - hpRatio) * 2.2;
    } else if (item.type === 'ult' && me.ult < 95) {
      priority = 1.05;
    } else if (item.type === 'boost' && me.boost <= 0) {
      priority = 1.0;
    }
    if (priority > 0) {
      const score = priority / (idist + 40);
      if (!bestItem || score > bestItem.score) {
        bestItem = { x: item.x, y: item.y, score };
      }
    }
  }
  if (bestItem && (!canSeeTarget || d > 110 || hpRatio < 0.6)) {
    const ix = bestItem.x - me.x;
    const iy = bestItem.y - me.y;
    const il = Math.hypot(ix, iy) || 1;
    mx = ix / il;
    my = iy / il;
  }

  // Opportunistic crate breaking when out of immediate combat
  let targetCrate: CrateState | null = null;
  if (prof.crateEngage && me.burrow <= 0 && !canSeeTarget && mem.lastSeenAge > 50 && !bestItem && S.crates.length > 0) {
    let bestCd = 165;
    for (const c of S.crates) {
      const cd = Math.hypot(c.x - me.x, c.y - me.y);
      if (cd < bestCd) {
        bestCd = cd;
        targetCrate = c;
      }
    }
    if (targetCrate && bestCd > 48) {
      const cx = targetCrate.x - me.x;
      const cy = targetCrate.y - me.y;
      const cl = Math.hypot(cx, cy) || 1;
      mx = cx / cl;
      my = cy / cl;
    } else if (targetCrate) {
      mx = 0;
      my = 0;
    }
  }

  if (me.burrow <= 0) {
    [mx, my] = steerAroundWalls(me.x, me.y, mx, my, mem.strafe, sl);
  }
  I.mx = mx;
  I.my = my;

  // Smooth human-like aim tracking with velocity lead and subtle sway (never frame-jitter)
  let aimTx = tx;
  let aimTy = ty;
  if (targetCrate && !canSeeTarget) {
    aimTx = targetCrate.x;
    aimTy = targetCrate.y;
  } else if (canSeeTarget && f && reactingNow) {
    const leadFrames = Math.min(18, d / 9) * prof.lead;
    aimTx = f.x + evx * leadFrames;
    aimTy = f.y + evy * leadFrames;
  } else if (!hasTargetPos && Math.hypot(mx, my) > 0.1) {
    aimTx = me.x + mx * 80;
    aimTy = me.y + my * 80;
  }

  const shouldTrackAim = !(canSeeTarget && !reactingNow);
  if (shouldTrackAim) {
    const desiredAng = Math.atan2(aimTy - me.y, aimTx - me.x) + mem.aimSway;
    const diff = Math.atan2(Math.sin(desiredAng - mem.aimAngle), Math.cos(desiredAng - mem.aimAngle));
    const stepAng = Math.max(-prof.turnRate, Math.min(prof.turnRate, diff));
    mem.aimAngle += stepAng;
  }
  I.ax = Math.cos(mem.aimAngle);
  I.ay = Math.sin(mem.aimAngle);

  // Incoming projectile threat detection with human reaction time
  if (me.burrow <= 0 && me.cd.dodge <= 0) {
    let threateningShot: { id: number; vx: number; vy: number } | null = null;
    for (const sh of S.shots) {
      if (!isEnemyIndex(idx, sh.o, ts)) continue;
      const sdx = me.x - sh.x;
      const sdy = me.y - sh.y;
      const sdist = Math.hypot(sdx, sdy);
      if (sdist > 210) continue;
      const vLen = Math.hypot(sh.vx, sh.vy) || 1;
      const dot = sdx * (sh.vx / vLen) + sdy * (sh.vy / vLen);
      if (dot <= 0) continue;
      const perp = Math.abs(sdx * (sh.vy / vLen) - sdy * (sh.vx / vLen));
      if (perp < CFG.R + sh.r + 18 && dot / vLen < 26) {
        threateningShot = sh;
        break;
      }
    }
    if (threateningShot) {
      if (mem.threatId !== threateningShot.id) {
        mem.threatId = threateningShot.id;
        mem.threatTimer = randInt(prof.dodgeReactMin, prof.dodgeReactMax);
      } else if (mem.threatTimer > 0) {
        mem.threatTimer--;
      } else {
        if (Math.random() < prof.dodgeProb) {
          const px = -threateningShot.vy;
          const py = threateningShot.vx;
          const pl = Math.hypot(px, py) || 1;
          const sign = isPointBlocked(me.x + (px / pl) * 52, me.y + (py / pl) * 52, sl) ? -1 : mem.strafe;
          I.mx = (px / pl) * sign;
          I.my = (py / pl) * sign;
          I.dodge = 1;
          mem.threatId = -1;
          return I;
        }
        mem.threatTimer = 30;
      }
    } else {
      mem.threatId = -1;
    }
  }

  // Burrow emerge timing (uses configurable emerge AoE radius or stamp range)
  if (me.burrow > 0) {
    if (readyToAct && f) {
      const emergeTargetDist =
        B.pack3.s1ExitDmg > 0
          ? B.pack3.s1ExitRadius * (mem.difficulty === 'hard' ? 0.82 : mem.difficulty === 'normal' ? 0.92 : 1.05)
          : Math.min(72, B.pack3.s2Offset + B.pack3.s2Radius * 0.7);
      if (d <= emergeTargetDist && (mem.difficulty !== 'easy' || mem.t % 6 === 0)) {
        I.s1 = 1;
      }
    }
    return I;
  }

  if (mem.atkWait > 0) mem.atkWait--;

  // Basic attack (enemy in range after reaction, or nearby crate out of combat)
  if (readyToAct && f && d < B.common.atkRange + CFG.R + 6) {
    if (me.cd.atk <= 0 && mem.atkWait <= 0) {
      I.atk = 1;
      mem.atkWait = randInt(prof.atkPauseMin, prof.atkPauseMax);
    }
  } else if (targetCrate && Math.hypot(targetCrate.x - me.x, targetCrate.y - me.y) <= B.common.atkRange + 16) {
    if (me.cd.atk <= 0 && mem.atkWait <= 0) {
      I.atk = 1;
      mem.atkWait = randInt(prof.atkPauseMin, prof.atkPauseMax);
    }
  }

  if (pk === 5 && me.burrow <= 0 && me.stun <= 0) {
    const isOv = (me.ovT ?? 0) > 0;
    const curElec = me.elec ?? 100;
    const wasDc = (me.dcOn ?? 0) > 0;
    const ecRange = B.pack5.s1Range * (isOv ? B.pack5.ultS1RangeMul : 1);
    if (isOv) {
      I.s2 = 1;
    } else if (curElec > 0) {
      const startThr = mem.difficulty === 'easy' ? 55 : isLowHp ? 20 : 32;
      const keepThr = mem.difficulty === 'easy' ? 22 : isLowHp ? 4 : 10;
      const wantDangerRun = hasTargetPos && (d < (isLowHp ? 240 : 135) || (isLowHp && canSeeTarget && d < 300));
      const wantChaseOrItem = (bestItem !== null) || (hasTargetPos && d > ecRange * 0.85);
      const wantKiteCd = canSeeTarget && me.cd.s1 > 0 && d < 235 && curElec >= 50;
      const wantMoveFast = wantDangerRun || wantChaseOrItem || wantKiteCd;
      if (wantMoveFast && (curElec >= startThr || (wasDc && curElec >= keepThr))) {
        I.s2 = 1;
      }
    }
  }

  if (--mem.thinkTimer > 0) {
    return I;
  }
  mem.thinkTimer = randInt(prof.thinkMin, prof.thinkMax);

  const roll = Math.random();
  if (roll > prof.skillProb) {
    return I;
  }

  if (pk === 3 && me.cd.s1 <= 0) {
    const wantBurrowGap = readyToAct && f && d > 125;
    const wantBurrowBypass = !canSeeTarget && hasTargetPos && mem.lastSeenAge < 90 && d > 90;
    const wantBurrowEscape = readyToAct && f && isLowHp && d < 120;
    if (wantBurrowGap || wantBurrowBypass || wantBurrowEscape) {
      I.s1 = 1;
      return I;
    }
  }

  if (pk === 5 && (me.ovT ?? 0) > 0 && me.cd.s1 <= 0 && !canSeeTarget && hasTargetPos && mem.lastSeenAge < 75) {
    const ecRange = B.pack5.s1Range * B.pack5.ultS1RangeMul;
    if (d <= ecRange * 0.92) {
      I.s1 = 1;
      return I;
    }
  }

  if (!readyToAct || !f) {
    return I;
  }

  if (pk === 0) {
    if (me.ult >= 100 && d < B.pack0.ultRange * 0.92) {
      I.ult = 1;
    } else if (d < B.pack0.s2Radius * 0.9 && me.cd.s2 <= 0) {
      I.s2 = 1;
    } else if (
      d > 75 &&
      d < 275 &&
      me.cd.s1 <= 0 &&
      hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls)
    ) {
      I.s1 = 1;
      I.ap = Math.min(1, Math.max(0.3, (d - 55) / 210));
    }
  } else if (pk === 1) {
    if (d < 88 && me.cd.s1 <= 0) {
      I.s1 = 1;
      I.ax = -dx;
      I.ay = -dy;
      I.ap = 0.85;
    } else if (me.ult >= 100 && d < Math.min(540, B.pack1.ultRange) && hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls)) {
      I.ult = 1;
    } else {
      const minBombDist = B.pack1.s2MinDist;
      const bombSpan = Math.max(20, B.pack1.s2MaxDist - minBombDist);
      if (d > 75 && d < B.pack1.s2MaxDist + 25 && me.cd.s2 <= 0) {
        I.s2 = 1;
        I.ap = Math.min(1, Math.max(0.05, (d - minBombDist) / bombSpan));
      }
    }
  } else if (pk === 2) {
    if (d < Math.min(165, B.pack2.s2Radius * 0.85) && me.cd.s2 <= 0) {
      I.s2 = 1;
    } else if (me.ult >= 100 && d < 460 && hpRatio < 0.78) {
      I.ult = 1;
    } else if (d < 520 && me.cd.s1 <= 0 && hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls)) {
      I.s1 = 1;
    } else if (d < B.pack2.s2Radius * 0.92 && me.cd.s2 <= 0) {
      I.s2 = 1;
    }
  } else if (pk === 3) {
    if (d < B.pack3.s2Offset + B.pack3.s2Radius * 0.85 && me.cd.s2 <= 0) {
      I.s2 = 1;
    } else if (me.ult >= 100 && d < 165) {
      I.ult = 1;
    }
  } else if (pk === 4) {
    const bhMin = B.pack4.ultMinDist;
    const bhSpan = Math.max(20, B.pack4.ultMaxDist - bhMin);
    const satRange = B.pack4.s1ShotSpd * B.pack4.s1ShotLife * 0.92;
    if (me.ult >= 100 && d <= B.pack4.ultMaxDist + 45) {
      I.ult = 1;
      I.ap = Math.min(1, Math.max(0.05, (d - bhMin) / bhSpan));
    } else if (me.satC === 0 && me.cd.s1 <= 0 && d < 360) {
      I.s1 = 1;
    } else if (
      me.satC > 0 &&
      me.satFireCd <= 0 &&
      d > B.pack4.s1OrbitRadius + 35 &&
      d < satRange
    ) {
      I.s1 = 1;
    } else if (me.cd.s2 <= 0 && (d > 140 || isLowHp)) {
      I.s2 = 1;
    }
  } else if (pk === 5) {
    const isOv = (me.ovT ?? 0) > 0;
    const ecRange = B.pack5.s1Range * (isOv ? B.pack5.ultS1RangeMul : 1);
    if (me.ult >= 100 && d <= ecRange + 110) {
      I.ult = 1;
    } else if (me.cd.s1 <= 0 && d <= ecRange * 0.96 && (isOv || hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls))) {
      I.s1 = 1;
    }
  } else if (pk === 6) {
    const bzMin = B.pack6.ultMinDist;
    const bzSpan = Math.max(20, B.pack6.ultMaxDist - bzMin);
    if (me.ult >= 100 && d <= B.pack6.ultMaxDist + B.pack6.ultRadius * 0.4) {
      I.ult = 1;
      I.ap = Math.min(1, Math.max(0.05, (d - bzMin) / bzSpan));
    } else if ((me.iceShieldT ?? 0) > 0 && d <= B.pack6.s2PulseRadius * 0.78 && (me.iceShieldT ?? 0) < 100) {
      I.s2 = 1;
    } else if (me.cd.s2 <= 0 && (isLowHp || d < 140)) {
      I.s2 = 1;
    } else if (me.cd.s1 <= 0 && d < B.pack6.s1Spd * B.pack6.s1Life * 0.92 && hasLineOfSight(me.x, me.y, f.x, f.y, arenaWalls)) {
      I.s1 = 1;
    }
  } else if (pk === 7) {
    const trMin = B.pack7.ultMinDist;
    const trSpan = Math.max(20, B.pack7.ultMaxDist - trMin);
    if (me.ult >= 100 && d <= B.pack7.ultMaxDist + 140) {
      I.ult = 1;
      I.ap = Math.min(1, Math.max(0.05, (Math.min(d, B.pack7.ultMaxDist) * 0.65 - trMin) / trSpan));
    } else if (me.cd.s2 <= 0 && d < 200) {
      I.s2 = 1;
    } else if (me.cd.s1 <= 0 && d < B.pack7.s1Spd * B.pack7.s1Life * 0.85) {
      I.s1 = 1;
    }
  }

  return I;
}
