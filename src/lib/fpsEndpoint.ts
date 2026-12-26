/**
 * 1v1 FPS デュエル オンライン対戦 WebSocket サーバー接続先設定
 *
 * 1. 環境変数 `VITE_FPS_WS_URL`（例: "wss://dopadoparoom.fly.dev/ws/fps" または 2台目の "wss://fps-duel.fly.dev/ws/fps"）を設定する（優先）
 * 2. 下の `DEFAULT_FPS_WS_URL` に直接記入する
 *
 * 空文字 `""` のままにすると、現在アクセスしているページと同一オリジン（`/ws/fps`）を使用します。
 */
export const DEFAULT_FPS_WS_URL = '';

export const FPS_SERVER_OVERRIDE_KEY = 'fps-online-server-url';

export function validateWsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let normalized = trimmed;
  if (/^https:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^https:\/\//i, 'wss://');
  } else if (/^http:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^http:\/\//i, 'ws://');
  }
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getSavedFpsServerOverride(): string {
  try {
    return localStorage.getItem(FPS_SERVER_OVERRIDE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveFpsServerOverride(url: string): void {
  try {
    const clean = url.trim();
    if (clean) localStorage.setItem(FPS_SERVER_OVERRIDE_KEY, clean);
    else localStorage.removeItem(FPS_SERVER_OVERRIDE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function resolveFpsDefaultWsUrl(): string {
  const envWs =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_FPS_WS_URL as string | undefined)
      : undefined;
  const raw = (envWs || DEFAULT_FPS_WS_URL || '').trim();
  if (!raw) {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws/fps';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/fps`;
  }
  const validated = validateWsUrl(raw);
  if (!validated) {
    if (typeof window === 'undefined') return 'ws://localhost:3000/ws/fps';
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/fps`;
  }
  try {
    const parsed = new URL(validated);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws/fps';
    }
    return parsed.toString();
  } catch {
    return validated;
  }
}

export function resolveFpsWsUrl(): string {
  const override = getSavedFpsServerOverride();
  if (override) {
    const valid = validateWsUrl(override);
    if (valid) return valid;
  }
  return resolveFpsDefaultWsUrl();
}
