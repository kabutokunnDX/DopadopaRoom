export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export type ActionKey =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'crouch'
  | 'walk'
  | 'reload'
  | 'fire'
  | 'aim'
  | 'grenade'
  | 'slot1'
  | 'slot2'
  | 'slot3'
  | 'switchWeapon';

export type TouchAction = 'fire' | 'aim' | 'grenade' | 'jump' | 'crouch' | 'reload' | 'swap';

export type KeyBindings = Record<ActionKey, string>;
export type TouchLayout = Record<TouchAction, [number, number, number]>;

export interface GameSettings {
  keys: KeyBindings;
  layout: TouchLayout;
  preset: QualityPreset;
  scale: number;
  shadow: number;
  bloom: boolean;
  fov: number;
  sens: number;
  adsSens: number;
  adsToggle: boolean;
  touchSens: number;
  btnScale: number;
  btnAlpha: number;
  volume: number;
  shake: number;
  quake: boolean;
  roundsToWin: number;
  crosshairColor: string;
}

export const FPS_SETTINGS_KEY = 'fps-settings';
const KEY = FPS_SETTINGS_KEY;

export const DEFAULTS: GameSettings = {
  keys: {
    forward: 'KeyW',
    back: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    crouch: 'KeyC',
    walk: 'ShiftLeft',
    reload: 'KeyR',
    fire: 'Mouse0',
    aim: 'Mouse2',
    grenade: 'KeyG',
    slot1: 'Digit1',
    slot2: 'Digit2',
    slot3: 'Digit3',
    switchWeapon: 'KeyQ',
  },
  layout: {
    fire: [0.87, 0.65, 88],
    aim: [0.75, 0.49, 62],
    grenade: [0.64, 0.64, 58],
    jump: [0.92, 0.42, 62],
    crouch: [0.75, 0.84, 54],
    reload: [0.63, 0.86, 54],
    swap: [0.88, 0.85, 56],
  },
  preset: 'high',
  scale: 1,
  shadow: 1024,
  bloom: true,
  fov: 78,
  sens: 1,
  adsSens: 0.65,
  adsToggle: true,
  touchSens: 1,
  btnScale: 1,
  btnAlpha: 0.78,
  volume: 0.5,
  shake: 1,
  quake: true,
  roundsToWin: 5,
  crosshairColor: '#92f28a',
};

export const PRESETS: Record<QualityPreset, Pick<GameSettings, 'scale' | 'shadow' | 'bloom'>> = {
  low: { scale: 0.6, shadow: 0, bloom: false },
  medium: { scale: 0.8, shadow: 1024, bloom: false },
  high: { scale: 1, shadow: 1024, bloom: true },
  ultra: { scale: 1, shadow: 2048, bloom: true },
};

export const ACTION_NAMES: Record<ActionKey, string> = {
  forward: '前進',
  back: '後退',
  left: '左移動',
  right: '右移動',
  jump: 'ジャンプ',
  crouch: 'しゃがみ',
  walk: '歩き',
  reload: 'リロード',
  fire: '射撃・攻撃',
  aim: 'エイム (ADS)',
  grenade: 'グレネード（長押し）',
  slot1: '武器1（AK / 拳銃）',
  slot2: '武器2（ピストル）',
  slot3: '武器3（ナイフ）',
  switchWeapon: '武器切替',
};

export const TOUCH_LABELS: Record<TouchAction, string> = {
  fire: '射撃',
  aim: 'エイム',
  grenade: 'グレネード',
  jump: 'ジャンプ',
  crouch: 'しゃがみ',
  reload: 'リロード',
  swap: '武器切替',
};

export const VALID_TOUCH_ACTIONS: TouchAction[] = [
  'fire',
  'aim',
  'grenade',
  'jump',
  'crouch',
  'reload',
  'swap',
];

export function cloneDefaults(): GameSettings {
  return structuredClone(DEFAULTS);
}

export function loadSettings(): GameSettings {
  const next = cloneDefaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<GameSettings> & {
        layout?: Record<string, [number, number, number]>;
      };
      const cleanLayout: TouchLayout = cloneDefaults().layout;
      if (s.layout) {
        for (const a of VALID_TOUCH_ACTIONS) {
          const entry = s.layout[a];
          if (Array.isArray(entry) && entry.length === 3) {
            cleanLayout[a] = [entry[0], entry[1], entry[2]];
          }
        }
      }
      Object.assign(next, s, {
        keys: { ...DEFAULTS.keys, ...(s.keys ?? {}) },
        layout: cleanLayout,
      });
    } else if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) {
      Object.assign(next, PRESETS.medium, { preset: 'medium' as QualityPreset });
    }
  } catch {
    // ignore storage errors
  }
  return next;
}

export function saveSettings(s: GameSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

export function formatKeyCode(code: string): string {
  if (code === 'Mouse0') return '左クリック';
  if (code === 'Mouse2') return '右クリック';
  if (code === 'Mouse1') return '中クリック';
  if (code.startsWith('Mouse')) return `マウス${code.slice(5)}`;
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Space';
  if (code === 'ShiftLeft') return 'L-Shift';
  if (code === 'ShiftRight') return 'R-Shift';
  if (code === 'ControlLeft') return 'L-Ctrl';
  return code;
}
