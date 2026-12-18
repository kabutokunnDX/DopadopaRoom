export type GamePhase = 'ready' | 'play' | 'paused' | 'over';

export type SpeedMode = 'normal' | 'dash' | 'slow';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  coins: number;
  boxes: number;
  kills: number;
  dist: number;
  level: number;
  maxChain: number;
  speedMode: SpeedMode;
  speedKmh: number;
  muted: boolean;
}

export interface BannerEvent {
  id: number;
  text: string;
  color: string;
}

export const LANE_WIDTH = 2.4;
export const STORAGE_BEST_KEY = 'dopadopa_rail_dash_best_v1';
export const STORAGE_KEY_SCALE_KEY = 'dopadopa_rail_dash_key_scale_v1';
