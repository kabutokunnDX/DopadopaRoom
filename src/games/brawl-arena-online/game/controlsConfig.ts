export type ActionButtonId = 'atk' | 's1' | 's2' | 'ult' | 'dodge';
export type JoystickMode = 'follow' | 'fixed';
export type LayoutOrientation = 'landscape' | 'portrait';

export interface ControlButtonConfig {
  xRatio: number; // 0.05..0.95 of viewport width
  yRatio: number; // 0.10..0.95 of viewport height
  scale: number;  // 0.6..1.5 multiplier
}

export interface JoystickConfig {
  mode: JoystickMode;
  xRatio: number;      // 0.06..0.44 of viewport width
  yRatio: number;      // 0.20..0.92 of viewport height
  scale: number;       // 0.7..1.5 multiplier
  sensitivity: number; // 1.0..2.2 (higher = reaches max speed with shorter thumb drag)
}

export interface OrientationControlsLayout {
  joystick: JoystickConfig;
  buttons: Record<ActionButtonId, ControlButtonConfig>;
}

export interface ControlsLayoutSettings {
  globalScale: number; // 0.7..1.4
  opacity: number;     // 0.45..1.0
  showLabels: boolean;
  joystick: JoystickConfig;
  buttons: Record<ActionButtonId, ControlButtonConfig>;
  portrait?: OrientationControlsLayout;
}

export const BUTTON_BASE_RADIUS: Record<ActionButtonId, number> = {
  atk: 46,
  s1: 31,
  s2: 31,
  ult: 35,
  dodge: 29,
};

export const BUTTON_COLORS: Record<ActionButtonId, string> = {
  atk: '#e11d48',
  s1: '#2563eb',
  s2: '#10b981',
  ult: '#f59e0b',
  dodge: '#64748b',
};

export const BUTTON_NAMES_JA: Record<ActionButtonId, string> = {
  atk: '通常攻撃',
  s1: 'スキル1',
  s2: 'スキル2',
  ult: 'アルティメット',
  dodge: '回避',
};

export const BUTTON_IMAGES: Record<ActionButtonId, string> = {
  atk: '/src/assets/images/btn_attack_icon_1796992362655.jpg',
  s1: '/src/assets/images/btn_skill1_icon_1796992363613.jpg',
  s2: '/src/assets/images/btn_skill2_icon_1796992364292.jpg',
  ult: '/src/assets/images/btn_ultimate_icon_1796992365464.jpg',
  dodge: '/src/assets/images/btn_dodge_icon_1796992365193.jpg',
};

export function createDefaultLandscapeLayout(): OrientationControlsLayout {
  return {
    joystick: {
      mode: 'follow',
      xRatio: 0.14,
      yRatio: 0.74,
      scale: 1.0,
      sensitivity: 1.5,
    },
    buttons: {
      atk: { xRatio: 0.885, yRatio: 0.78, scale: 1.0 },
      s1: { xRatio: 0.765, yRatio: 0.85, scale: 1.0 },
      s2: { xRatio: 0.795, yRatio: 0.64, scale: 1.0 },
      ult: { xRatio: 0.68, yRatio: 0.76, scale: 1.0 },
      dodge: { xRatio: 0.93, yRatio: 0.54, scale: 1.0 },
    },
  };
}

export function createDefaultPortraitLayout(): OrientationControlsLayout {
  return {
    joystick: {
      mode: 'follow',
      xRatio: 0.21,
      yRatio: 0.79,
      scale: 1.0,
      sensitivity: 1.5,
    },
    buttons: {
      atk: { xRatio: 0.83, yRatio: 0.79, scale: 1.0 },
      s1: { xRatio: 0.63, yRatio: 0.85, scale: 1.0 },
      s2: { xRatio: 0.68, yRatio: 0.7, scale: 1.0 },
      ult: { xRatio: 0.54, yRatio: 0.76, scale: 1.0 },
      dodge: { xRatio: 0.87, yRatio: 0.66, scale: 1.0 },
    },
  };
}

export function createDefaultControlsSettings(): ControlsLayoutSettings {
  const landscape = createDefaultLandscapeLayout();
  return {
    globalScale: 1.0,
    opacity: 0.9,
    showLabels: true,
    joystick: landscape.joystick,
    buttons: landscape.buttons,
    portrait: createDefaultPortraitLayout(),
  };
}

export const ARENA_CONTROLS_STORAGE_KEY = 'arena_ctrl_layout_v1';

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function parseOrientationLayout(
  raw: Partial<OrientationControlsLayout> | undefined,
  fallback: OrientationControlsLayout
): OrientationControlsLayout {
  const out: OrientationControlsLayout = {
    joystick: {
      mode: raw?.joystick?.mode === 'fixed' ? 'fixed' : 'follow',
      xRatio: clamp(raw?.joystick?.xRatio, 0.06, 0.44, fallback.joystick.xRatio),
      yRatio: clamp(raw?.joystick?.yRatio, 0.2, 0.92, fallback.joystick.yRatio),
      scale: clamp(raw?.joystick?.scale, 0.7, 1.5, fallback.joystick.scale),
      sensitivity: clamp(raw?.joystick?.sensitivity, 1.0, 2.2, fallback.joystick.sensitivity),
    },
    buttons: { ...fallback.buttons },
  };
  const ids: ActionButtonId[] = ['atk', 's1', 's2', 'ult', 'dodge'];
  for (const id of ids) {
    const b = raw?.buttons?.[id];
    if (b) {
      out.buttons[id] = {
        xRatio: clamp(b.xRatio, 0.05, 0.95, fallback.buttons[id].xRatio),
        yRatio: clamp(b.yRatio, 0.1, 0.95, fallback.buttons[id].yRatio),
        scale: clamp(b.scale, 0.6, 1.5, fallback.buttons[id].scale),
      };
    }
  }
  return out;
}

export function loadControlsSettings(): ControlsLayoutSettings {
  const def = createDefaultControlsSettings();
  const defLandscape = createDefaultLandscapeLayout();
  const defPortrait = createDefaultPortraitLayout();
  if (typeof window === 'undefined') return def;
  try {
    const raw = localStorage.getItem(ARENA_CONTROLS_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<ControlsLayoutSettings>;
    const landscape = parseOrientationLayout(
      { joystick: parsed.joystick, buttons: parsed.buttons },
      defLandscape
    );
    const portrait = parseOrientationLayout(parsed.portrait, defPortrait);
    return {
      globalScale: clamp(parsed.globalScale, 0.7, 1.4, def.globalScale),
      opacity: clamp(parsed.opacity, 0.45, 1.0, def.opacity),
      showLabels: typeof parsed.showLabels === 'boolean' ? parsed.showLabels : def.showLabels,
      joystick: landscape.joystick,
      buttons: landscape.buttons,
      portrait,
    };
  } catch {
    return def;
  }
}

export function saveControlsSettings(settings: ControlsLayoutSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ARENA_CONTROLS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function getOrientationForSize(W: number, H: number): LayoutOrientation {
  return W < H ? 'portrait' : 'landscape';
}

export function getLayoutForOrientation(
  settings: ControlsLayoutSettings,
  orientation: LayoutOrientation
): OrientationControlsLayout {
  if (orientation === 'portrait') {
    return settings.portrait ?? createDefaultPortraitLayout();
  }
  return {
    joystick: settings.joystick,
    buttons: settings.buttons,
  };
}

export function computeControlUnit(W: number, H: number): number {
  const safeW = Math.max(1, W);
  const safeH = Math.max(1, H);
  if (safeW < safeH) {
    return Math.max(0.58, Math.min(safeW / 540, safeH / 400));
  }
  return Math.max(0.65, Math.min(safeW, safeH) / 400);
}

export function computeStickRestGeometry(
  W: number,
  H: number,
  settings: ControlsLayoutSettings,
  orientationOverride?: LayoutOrientation
): { x: number; y: number; maxR: number; minX: number; maxX: number; minY: number; maxY: number } {
  const u = computeControlUnit(W, H);
  const orientation = orientationOverride ?? getOrientationForSize(W, H);
  const s = getLayoutForOrientation(settings, orientation).joystick;
  const maxR = Math.max(26, 44 * u * s.scale);
  const minX = maxR + 10;
  const maxX = Math.max(minX, W * 0.46);
  const topSafe = Math.max(maxR + 10, Math.min(H * 0.18, 72 + maxR * 0.4));
  const maxY = Math.max(maxR + 10, H - maxR - 10);
  const minY = Math.min(maxY, topSafe);
  const x = Math.max(minX, Math.min(maxX, s.xRatio * W));
  const y = Math.max(minY, Math.min(maxY, s.yRatio * H));
  return { x, y, maxR, minX, maxX, minY, maxY };
}

export function computeButtonsGeometry(
  W: number,
  H: number,
  settings: ControlsLayoutSettings,
  orientationOverride?: LayoutOrientation
): Array<{
  id: ActionButtonId;
  x: number;
  y: number;
  r: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}> {
  const u = computeControlUnit(W, H);
  const orientation = orientationOverride ?? getOrientationForSize(W, H);
  const active = getLayoutForOrientation(settings, orientation);
  const ids: ActionButtonId[] = ['atk', 's1', 's2', 'ult', 'dodge'];
  return ids.map((id) => {
    const cfg = active.buttons[id];
    const r = Math.max(16, BUTTON_BASE_RADIUS[id] * u * cfg.scale * settings.globalScale);
    const minX = r + 6;
    const maxX = Math.max(minX, W - r - 6);
    const maxY = Math.max(r + 6, H - r - 6);
    const topSafe = Math.max(r + 6, Math.min(H * 0.14, 72));
    const minY = Math.min(maxY, topSafe);
    const x = Math.max(minX, Math.min(maxX, cfg.xRatio * W));
    const y = Math.max(minY, Math.min(maxY, cfg.yRatio * H));
    return { id, x, y, r, minX, maxX, minY, maxY };
  });
}
