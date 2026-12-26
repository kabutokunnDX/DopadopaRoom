// 武器レジストリ（描画に依存しないのでクライアント・サーバー共通で使用可能）
export interface WeaponDamage {
  head: number;
  body: number;
  legs: number;
}

export type Vec3Tuple = [number, number, number];

export interface WeaponDef {
  id: string;
  name: string;
  model: string;
  damage: WeaponDamage;
  rpm: number;
  auto: boolean;
  mag: number;
  reload: number;
  spread: number;
  moveSpread: number;
  range: number;
  recoil: number;
  moveSpeed: number;
  melee?: boolean;
  basis: [Vec3Tuple, Vec3Tuple, Vec3Tuple];
  offset: Vec3Tuple;
  viewPos: Vec3Tuple;
  adsPos: Vec3Tuple;
  viewScale: number;
  muzzle: Vec3Tuple;
  fallbackType: 'pistol' | 'rifle' | 'knife';
  gunmetalOverride?: boolean;
}

const registry = new Map<string, WeaponDef>();

export const registerWeapon = (def: WeaponDef): Map<string, WeaponDef> =>
  registry.set(def.id, def);

export const getWeapon = (id: string): WeaponDef => {
  const w = registry.get(id);
  if (!w) throw new Error(`Unknown weapon id: ${id}`);
  return w;
};

registerWeapon({
  id: 'glock19',
  name: 'Glock 19',
  model: '/models/glock19.glb',
  damage: { head: 130, body: 28, legs: 20 },
  rpm: 400,
  auto: false,
  mag: 17,
  reload: 2.0,
  spread: 0.005,
  moveSpread: 0.012,
  range: 100,
  recoil: 0.55,
  moveSpeed: 1.04,
  basis: [
    [0, 0, 1],
    [0, 1, 0],
    [-1, 0, 0],
  ],
  offset: [0, -0.09, 0],
  viewPos: [0.12, -0.12, -0.36],
  adsPos: [-0.022, -0.036, -0.26],
  viewScale: 1.25,
  muzzle: [0, 0.02, -0.1],
  fallbackType: 'pistol',
});

registerWeapon({
  id: 'ak47',
  name: 'AK-47',
  model: '/models/AK_21tris.glb',
  damage: { head: 200, body: 34, legs: 24 },
  rpm: 580,
  auto: true,
  mag: 30,
  reload: 2.2,
  spread: 0.0045,
  moveSpread: 0.016,
  range: 120,
  recoil: 0.72,
  moveSpeed: 0.92,
  // AK_21tris.glb の銃口は +X、上部サイトは +Y、右面は +Z
  basis: [
    [0, 0, -1],
    [0, 1, 0],
    [1, 0, 0],
  ],
  offset: [0, -0.02, 0],
  viewPos: [0.14, -0.15, -0.45],
  adsPos: [0, -0.052, -0.26],
  viewScale: 0.92,
  muzzle: [0, 0.01, -0.47],
  fallbackType: 'rifle',
  gunmetalOverride: true,
});

registerWeapon({
  id: 'knife',
  name: 'ナイフ',
  model: '/models/combat_knife.glb',
  damage: { head: 140, body: 60, legs: 48 },
  rpm: 125,
  auto: true,
  mag: 1,
  reload: 0,
  spread: 0,
  moveSpread: 0,
  range: 2.6,
  recoil: 0.15,
  moveSpeed: 1.26,
  melee: true,
  // combat_knife.glb の切っ先は +Z、刃の上下は Y、厚みは X
  basis: [
    [-1, 0, 0],
    [0, 1, 0],
    [0, 0, -1],
  ],
  offset: [0, 0, 0],
  viewPos: [0.17, -0.14, -0.34],
  adsPos: [0.17, -0.14, -0.34],
  viewScale: 1.45,
  muzzle: [0, 0.02, -0.22],
  fallbackType: 'knife',
});
