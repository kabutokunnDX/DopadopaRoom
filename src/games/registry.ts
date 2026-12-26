import type { ComponentType } from 'react';
import { loadDopamineRunBest } from './dopamine-run/DopamineRunGame';
import { loadMinicraftRecordSummary } from './minicraft/MinicraftGame';
import { loadBrawlArenaRecordSummary } from './brawl-arena-online/BrawlArenaGame';
import { loadDopadopaRailDashRecordSummary } from './dopadopa-rail-dash/DopadopaRailDashGame';
import { loadSerotoninCitiesRecordSummary } from './serotonin-cities/SerotoninCitiesGame';
import { loadOrbitalAegisRecordSummary } from './orbital-aegis/OrbitalAegisGame';
import { loadFpsDuelRecordSummary } from './fps-duel/FpsDuelGame';

export type GameCategory = 'action' | 'shooter' | 'sandbox' | 'simulation' | 'online' | 'puzzle' | 'other';

export interface GameComponentProps {
  onExit?: () => void;
}

export interface GameCatalogEntry {
  id: string;
  title: string;
  category: GameCategory;
  categoryLabel: string;
  perspective: string;
  devices: string;
  description: string;
  coverImage: string;
  controls: {
    pc: string;
    touch: string;
  };
  getRecordSummary?: () => string | null;
  loadComponent: () => Promise<{ default: ComponentType<GameComponentProps> }>;
}

export const CATEGORY_LABELS: Record<'all' | GameCategory, string> = {
  all: 'すべて',
  action: 'アクション',
  shooter: 'シューティング',
  sandbox: 'サンドボックス',
  simulation: 'シミュレーション',
  online: 'オンライン対戦',
  puzzle: 'パズル',
  other: 'その他',
};

/**
 * 新しいゲームを追加する場合は、src/games/<game-id>/ にファイルを配置し、
 * この配列にエントリを1件追加してください。
 */
export const GAMES_REGISTRY: GameCatalogEntry[] = [
  {
    id: 'dopamine-run',
    title: 'DopamineRun',
    category: 'action',
    categoryLabel: '3D パルクール',
    perspective: '一人称',
    devices: 'PC / スマホ',
    description:
      '青緑の霧に沈む岩山と廃都市を駆け抜ける一人称パルクール。壁走りや壁キック、スライディングを繋いでゲートを突破せよ。',
    coverImage: '/src/assets/images/dopamine_run_key_visual_1796894256762.jpg',
    controls: {
      pc: 'WASD 移動 / マウス視点 / Space ジャンプ・壁キック / Shift ダッシュ / C しゃがみ・スライディング / Esc 一時停止',
      touch: '左ドラッグ移動 / 右ドラッグ視点 / 右下ボタンでジャンプ・スライディング',
    },
    getRecordSummary: () => {
      const best = loadDopamineRunBest();
      if (best.distance <= 0 && best.gates <= 0) return null;
      return `最高距離 ${best.distance}m · 最多ゲート ${best.gates}`;
    },
    loadComponent: () => import('./dopamine-run/DopamineRunGame'),
  },
  {
    id: 'dopadopa-warriors',
    title: 'DopadopaWarriors',
    category: 'shooter',
    categoryLabel: '3D レトロFPS',
    perspective: '一人称',
    devices: 'PC / スマホ',
    description:
      '敵兵を殲滅し、赤・青の鍵を集めてボス部屋の扉をこじ開けるハードコア3DレトロFPS。7種の武器とカスタマイズ可能な操作設定を搭載。',
    coverImage: '/src/assets/images/dopadopa_warriors_key_visual_1796896174690.jpg',
    controls: {
      pc: 'WASD 移動 / マウス視点 / クリック・F 発砲 / Space ジャンプ / Shift ダッシュ / 1-7 武器切替 / E 回復 / M マップ',
      touch: '左スティック移動 / 右ドラッグ視点 / 発砲・ジャンプ・武器切替・回復ボタン（設定から配置変更可）',
    },
    getRecordSummary: () => {
      try {
        const raw = localStorage.getItem('hb_st');
        if (!raw) return null;
        return '操作・画質設定 保存済み';
      } catch {
        return null;
      }
    },
    loadComponent: () => import('./dopadopa-warriors/DopadopaWarriorsGame'),
  },
  {
    id: 'minicraft',
    title: 'ミニクラフト',
    category: 'sandbox',
    categoryLabel: '3D ボクセルクラフト',
    perspective: '一人称 / 三人称',
    devices: 'PC / スマホ',
    description:
      '無限に広がるバイオームを採掘・建築し、クラフトやかまど、電気回路、化学研究、ネザー探索まで遊べるボクセルサンドボックス。',
    coverImage: '/src/assets/images/minicraft_key_visual_1796971586465.jpg',
    controls: {
      pc: 'WASD 移動 / Space 跳躍(2回で飛行) / Shift スニーク / 左長押し・J 採掘 / 右クリック・K 設置・使用 / E 持ち物 / V・F5 視点切替 / H 操作一覧',
      touch: '左スティック移動 / 画面ドラッグ視点 / 長押し採掘 / タップ設置・攻撃 / 右ボタンで跳躍・持ち物・メニュー',
    },
    getRecordSummary: loadMinicraftRecordSummary,
    loadComponent: () => import('./minicraft/MinicraftGame'),
  },
  {
    id: 'brawl-arena-online',
    title: 'Brawl Arena Online',
    category: 'online',
    categoryLabel: '2D オンライン対戦',
    perspective: '見下ろし',
    devices: 'PC / スマホ',
    description:
      'クイックマッチ、公開・非公開ルームでの1対1・2対2・CPU戦、リアルタイムチャットを搭載したオンラインアリーナバトル。3体のファイターで3ラウンド先取を目指せ。',
    coverImage: '/src/assets/images/brawl_arena_key_visual_1796992363730.jpg',
    controls: {
      pc: 'WASD / 矢印 移動 / マウス照準 / クリック・J 通常攻撃 / Q・E スキル / R ウルト / Space 回避',
      touch: '左スティック移動 / ボタン長押しスライドで方向・距離指定 / ウルトは下端ドラッグでキャンセル',
    },
    getRecordSummary: loadBrawlArenaRecordSummary,
    loadComponent: () => import('./brawl-arena-online/BrawlArenaGame'),
  },
  {
    id: 'dopadopa-rail-dash',
    title: 'DopadopaRailDash',
    category: 'action',
    categoryLabel: '3D レールアクション',
    perspective: '三人称',
    devices: 'PC / スマホ',
    description:
      '夕暮れの都市鉄道を3つの線路から切り替えながら駆け抜ける3Dレールダッシュ。ブラスター連射で木箱や迫る電車を爆破し、連鎖爆発でハイスコアを狙え。',
    coverImage: '/src/assets/images/dopadopa_rail_dash_key_visual_1797301999507.jpg',
    controls: {
      pc: '←→ / A・D レーン移動 / ↑・W ジャンプ / Space・F 射撃(長押し連射) / P・Esc 一時停止 / M ミュート',
      touch: 'スワイプまたは左右ボタンでレーン移動 / 上スワイプ・ジャンプボタン / FIRE長押し連射（キーサイズ調整可）',
    },
    getRecordSummary: loadDopadopaRailDashRecordSummary,
    loadComponent: () => import('./dopadopa-rail-dash/DopadopaRailDashGame'),
  },
  {
    id: 'serotonin-cities',
    title: 'SerotoninCities',
    category: 'simulation',
    categoryLabel: '都市開発シミュレーション',
    perspective: '見下ろし (アイソメトリック)',
    devices: 'PC / スマホ',
    description:
      'ハイウェイから道路を伸ばして街を外とつなぎ、住宅・商業・工業エリアや大型施設を育てて理想の都市を築くアイソメトリック街づくりシミュレーション。',
    coverImage: '/src/assets/images/serotonin_cities_key_visual_1797492248851.jpg',
    controls: {
      pc: '1-9・Q-U ツール切替 / 左ドラッグ 建設 / 右ドラッグ・WASD・矢印 視点移動 / ホイール 拡大縮小 / B ブラシ(1×1/3×3) / Space 一時停止 / Ctrl+S 保存',
      touch: 'ツール選択してタップ・ドラッグ建設 / 2本指ピンチで拡大縮小 / 移動ツールで視点移動・タイル調査',
    },
    getRecordSummary: loadSerotoninCitiesRecordSummary,
    loadComponent: () => import('./serotonin-cities/SerotoninCitiesGame'),
  },
  {
    id: 'orbital-aegis',
    title: 'Orbital Aegis',
    category: 'shooter',
    categoryLabel: '3D 宇宙シューティング',
    perspective: '三人称',
    devices: 'PC / スマホ',
    description:
      '巨大惑星軌道上で繰り広げる3D宇宙艦隊シューティング。迎撃機と砲艦を突破し、敵旗艦ドレッドノートを撃沈せよ。',
    coverImage: '/src/assets/images/orbital_aegis_key_visual.jpg',
    controls: {
      pc: 'W/S 加減速 / A/D 旋回 / マウス照準・左クリック 射撃 / E・F・右クリック ミサイル / Shift・Q 加速 / T 自動追尾切替 / M ミュート / P・Esc 一時停止',
      touch: '左スティック 3D旋回 / 右ボタン 射撃・ミサイル・加速',
    },
    getRecordSummary: loadOrbitalAegisRecordSummary,
    loadComponent: () => import('./orbital-aegis/OrbitalAegisGame'),
  },
  {
    id: 'fps-duel',
    title: '1v1 FPS デュエル',
    category: 'online',
    categoryLabel: '3D オンラインFPS',
    perspective: '一人称',
    devices: 'PC / スマホ',
    description:
      '砂漠の廃墟アリーナで繰り広げる高速1対1のタクティカルFPS。ライフル・ピストル・ナイフを駆使し、CPU戦からクイックマッチ・招待コード対戦まで即プレイ可能。',
    coverImage: '/src/assets/images/fps_duel_key_visual_1798267454344.jpg',
    controls: {
      pc: 'WASD 移動 / マウス視点 / 左クリック 射撃 / 右クリック ADS / Space ジャンプ / Shift 走り / C しゃがみ / R リロード / 1-3 武器切替 / Esc 一時停止',
      touch: '左スティック移動 / 右ドラッグ視点 / 射撃・ADS・ジャンプ・リロード・武器切替ボタン',
    },
    getRecordSummary: loadFpsDuelRecordSummary,
    loadComponent: () => import('./fps-duel/FpsDuelGame'),
  },
];

export function findGameById(id: string | null | undefined): GameCatalogEntry | undefined {
  if (!id) return undefined;
  return GAMES_REGISTRY.find((game) => game.id === id);
}
