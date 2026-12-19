/**
 * 対戦用 WebSocket サーバー接続先設定
 *
 * Fly.io 等にゲームサーバーを分離デプロイした後は、以下のいずれかで接続先を切り替えます。
 * 1. 環境変数 `VITE_ARENA_WS_URL`（例: "wss://your-app.fly.dev"）を設定する（優先）
 * 2. 下の `DEFAULT_ARENA_WS_URL` に `"wss://your-app.fly.dev"` を直接記入する
 *
 * 空文字 `""` のままにすると、現在アクセスしているページと同一オリジン（`/ws`, `/api/arena/*`）を使用します。
 */
export const DEFAULT_ARENA_WS_URL = 'wss://dopadoparoom.fly.dev/ws';

function getConfiguredRawUrl(): string {
  const envWs =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_ARENA_WS_URL as string | undefined)
      : undefined;
  const envServer =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_ARENA_SERVER_URL as string | undefined)
      : undefined;
  return (envWs || envServer || DEFAULT_ARENA_WS_URL || '').trim();
}

export function resolveArenaWsUrl(): string {
  const raw = getConfiguredRawUrl();
  if (!raw) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  }

  let normalized = raw;
  if (/^https:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^https:\/\//i, 'wss://');
  } else if (/^http:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^http:\/\//i, 'ws://');
  } else if (!/^wss?:\/\//i.test(normalized)) {
    normalized = `wss://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return parsed.toString();
  } catch {
    const clean = normalized.replace(/\/+$/, '');
    return clean.endsWith('/ws') ? clean : `${clean}/ws`;
  }
}

export function resolveArenaHttpBaseUrl(): string {
  const raw = getConfiguredRawUrl();
  if (!raw) return '';

  let normalized = raw;
  if (/^wss:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^wss:\/\//i, 'https://');
  } else if (/^ws:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^ws:\/\//i, 'http://');
  } else if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  try {
    const parsed = new URL(normalized);
    const cleanPath = parsed.pathname.replace(/\/ws\/?$/i, '').replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return normalized.replace(/\/ws\/?$/i, '').replace(/\/+$/, '');
  }
}

export function arenaApiUrl(apiPath: string): string {
  const base = resolveArenaHttpBaseUrl();
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
