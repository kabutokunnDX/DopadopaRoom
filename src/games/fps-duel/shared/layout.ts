// 当たり判定の配置（点対称）。描画に依存しないのでクライアント・サーバー共通で使用可能
import type { Vec3Tuple } from './weapons.ts';

export type BoxMaterial = 'plaster' | 'brick' | 'stone' | 'sand' | 'wood' | 'none';

export interface MapBox {
  mat: BoxMaterial;
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
}

export interface SolidAABB {
  min: Vec3Tuple;
  max: Vec3Tuple;
}

export const SPAWN: [Vec3Tuple, Vec3Tuple] = [
  [-10, 20, -1.1],
  [10, -20, Math.PI - 1.1],
];

const HALF: Array<[BoxMaterial, number, number, number, number, number, number]> = [
  ['plaster', 1, 6, 46, 15.5, 0, 0],
  ['brick', 32, 6, 1, 0, 0, 23],
  ['brick', 9, 3.6, 1, -9, 0, 16],
  ['brick', 8, 3.4, 1, 11, 0, 4],
  ['plaster', 1, 2.6, 7, 5, 0, 9],
  ['stone', 6, 1.2, 1.4, 1, 0, 14],
  ['stone', 4, 0.8, 5, 12.5, 0, 9],
  ['stone', 1, 0.4, 5, 10, 0, 9],
  ['sand', 2.4, 0.9, 0.7, -3, 0, 7],
  ['wood', 1.2, 1.2, 1.2, 9, 0, 13],
  ['wood', 1.2, 1.2, 1.2, 10.3, 0, 13.2],
  ['wood', 1.1, 1.1, 1.1, 9.6, 1.2, 13.1],
  ['wood', 1.2, 1.2, 1.2, -8, 0, 8],
  ['wood', 1.4, 1.4, 1.4, 2.5, 0, 3],
  ['none', 2, 6.4, 1, 4, 0, 0],
  ['none', 1, 1.15, 1, -13.8, 0, 12],
  ['none', 1, 1.15, 1, -13.8, 0, 13.2],
  ['none', 1, 1.15, 1, -12.7, 0, 12.6],
];

export const BOXES: MapBox[] = [1, -1].flatMap((s) =>
  HALF.map(([mat, w, h, d, x, y, z]) => ({
    mat,
    w,
    h,
    d,
    x: s * x,
    y,
    z: s * z,
  })),
);

BOXES.push({ mat: 'stone', w: 2.4, h: 3.4, d: 2.4, x: 0, y: 0, z: 0 }); // 中央の塔

export const SOLIDS: SolidAABB[] = BOXES.map((b) => ({
  min: [b.x - b.w / 2, b.y, b.z - b.d / 2],
  max: [b.x + b.w / 2, b.y + b.h, b.z + b.d / 2],
}));
