import type { LoanOffer, TileKind, ToolDef, ToolId, ViewMode } from './types';

export const GRID_SIZE = 96; // N
export const CHUNK_SIZE = 32; // CH
export const CHUNKS_PER_SIDE = 3; // NC
export const HIGHWAY_Y = 37; // HY
export const TILE_W = 64; // TW
export const TILE_H = 32; // TH

export const POWER_RADIUS = 16;
export const WATER_RADIUS = 13;

export const MAX_TOTAL_DEBT = 50000;
export const MAX_ACTIVE_LOANS = 3;

export const LOAN_OFFERS: LoanOffer[] = [
  {
    id: 'small',
    label: '小口運転資金ローン',
    amount: 5000,
    termMonths: 12,
    interestRate: 0.08,
    monthlyPayment: Math.ceil((5000 * 1.08) / 12),
  },
  {
    id: 'medium',
    label: '都市開発ローン',
    amount: 15000,
    termMonths: 18,
    interestRate: 0.1,
    monthlyPayment: Math.ceil((15000 * 1.1) / 18),
  },
  {
    id: 'large',
    label: '大型インフラ起債',
    amount: 30000,
    termMonths: 24,
    interestRate: 0.12,
    monthlyPayment: Math.ceil((30000 * 1.12) / 24),
  },
];

export const D4: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const TILE_NAMES: Record<TileKind, string> = {
  0: '空き地',
  1: '道路',
  2: '住宅',
  3: '商業',
  4: '工業',
  5: '公園',
  6: '発電所',
  7: '給水塔',
  8: 'ハイウェイ',
  9: '川',
  10: '学校',
  11: '病院',
  12: '交通ハブ駅',
  13: '大型モール',
  14: 'スタジアム',
  15: '中央広場',
};

export const FACILITY_RADIUS: Partial<Record<TileKind, number>> = {
  5: 4,
  6: POWER_RADIUS,
  7: WATER_RADIUS,
  10: 7,
  11: 9,
  12: 10,
  13: 9,
  14: 12,
  15: 9,
};

export const CIVIC_UPKEEP: Partial<Record<TileKind, number>> = {
  10: 25,
  11: 45,
  12: 35,
  13: 55,
  14: 90,
  15: 24,
};

export function is2x2Tile(t: number): boolean {
  return t === 13 || t === 14 || t === 15;
}

export function isCivicOrLandmark(t: number): boolean {
  return t >= 10 && t <= 15;
}

export const TOOLS: ToolDef[] = [
  { id: 'p', name: '移動', shortDesc: '視点移動・調査', cost: 0, shortcut: '1', category: 'basic' },
  { id: 1, name: '道路', shortDesc: 'ドラッグで直線敷設', cost: 10, shortcut: '2', category: 'basic' },
  { id: 2, name: '住宅', shortDesc: '住民が住む区画', cost: 20, shortcut: '3', category: 'basic', supportsBrush: true },
  { id: 3, name: '商業', shortDesc: '買い物・オフィス', cost: 20, shortcut: '4', category: 'basic', supportsBrush: true },
  { id: 4, name: '工業', shortDesc: '工場・生産拠点', cost: 20, shortcut: '5', category: 'basic', supportsBrush: true },
  { id: 5, name: '公園', shortDesc: '地価と幸福度を向上', cost: 30, shortcut: '6', category: 'basic', supportsBrush: true, effectRadius: 4 },
  { id: 6, name: '発電所', shortDesc: '半径16マスに電力供給', cost: 600, shortcut: '7', category: 'infra', effectRadius: POWER_RADIUS },
  { id: 7, name: '給水塔', shortDesc: '半径13マスに水道供給', cost: 300, shortcut: '8', category: 'infra', effectRadius: WATER_RADIUS },
  { id: 10, name: '学校', shortDesc: '住宅の発展を促進・集客', cost: 350, shortcut: 'Q', category: 'civic', size: 1, effectRadius: 7 },
  { id: 11, name: '病院', shortDesc: '公害病を軽減・幸福度向上', cost: 550, shortcut: 'E', category: 'civic', size: 1, effectRadius: 9 },
  { id: 12, name: '交通ハブ駅', shortDesc: '周辺の渋滞を大きく緩和', cost: 700, shortcut: 'R', category: 'civic', size: 1, effectRadius: 10 },
  { id: 13, name: '大型モール', shortDesc: '2×2 商業雇用+50・大集客', cost: 1400, shortcut: 'T', category: 'civic', size: 2, effectRadius: 9 },
  { id: 14, name: 'スタジアム', shortDesc: '2×2 街の象徴・超大型集客', cost: 2600, shortcut: 'Y', category: 'civic', size: 2, effectRadius: 12 },
  { id: 15, name: '中央広場', shortDesc: '2×2 公害浄化・憩いの広場', cost: 480, shortcut: 'U', category: 'civic', size: 2, effectRadius: 9 },
  { id: 'b', name: '撤去', shortDesc: '建物や木を撤去', cost: 2, shortcut: '9', category: 'infra' },
  { id: 'x', name: '拡張', shortDesc: '隣接エリアを購入', cost: 0, shortcut: '0', category: 'infra' },
];

export const TOOL_COST: Partial<Record<ToolId, number>> = {
  1: 10,
  2: 20,
  3: 20,
  4: 20,
  5: 30,
  6: 600,
  7: 300,
  10: 350,
  11: 550,
  12: 700,
  13: 1400,
  14: 2600,
  15: 480,
  b: 2,
};

export const ZONE_BASE_COLORS: Record<number, [number, number, number]> = {
  2: [104, 198, 132],
  3: [92, 154, 226],
  4: [228, 188, 86],
  6: [152, 156, 168],
  7: [108, 178, 222],
  10: [196, 118, 86],
  11: [236, 240, 246],
  12: [100, 148, 196],
  13: [120, 176, 228],
  14: [222, 228, 236],
  15: [96, 178, 102],
};

export const ZONE_GROUND_COLORS: Partial<Record<TileKind, string>> = {
  1: '#494f59',
  2: '#8ed49a',
  3: '#8eb8eb',
  4: '#ebd68c',
  5: '#5db95c',
  6: '#a5aab3',
  7: '#a5aab3',
  8: '#2f343c',
  10: '#9cc486',
  11: '#c6d1dc',
  12: '#98a6b5',
  13: '#a7b7c9',
  14: '#95a3b3',
  15: '#72be76',
};

export const ZONE_CAPACITY: Record<2 | 3 | 4, [number, number, number, number]> = {
  2: [0, 8, 22, 48],
  3: [0, 5, 14, 30],
  4: [0, 8, 20, 40],
};

export const CAR_COLORS: readonly [number, number, number][] = [
  [232, 72, 59],
  [242, 194, 48],
  [245, 245, 245],
  [59, 130, 232],
  [64, 179, 106],
  [130, 96, 200],
];

export const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 0, label: '通常' },
  { id: 1, label: '電力' },
  { id: 2, label: '水道' },
  { id: 3, label: '公害' },
  { id: 4, label: '交通' },
  { id: 5, label: 'にぎわい' },
];

export const MILESTONES = [100, 500, 1000, 3000, 5000, 10000, 30000];

export const SAVE_STORAGE_KEY = 'minicity_save_v1';
export const THEME_STORAGE_KEY = 'minicity_theme_v1';
export const SOUND_STORAGE_KEY = 'minicity_sound_v1';

export function getCityRank(pop: number): string {
  if (pop < 300) return '村';
  if (pop < 2000) return '町';
  if (pop < 8000) return '市';
  return '大都市';
}
