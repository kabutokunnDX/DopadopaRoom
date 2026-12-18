import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const GAME_CONFIG_MAX_REASON_LENGTH = 200;
export const GAME_CONFIG_MAX_DISPLAY_NAME_LENGTH = 40;

export interface GameControlConfig {
  gameId: string;
  enabled: boolean;
  disabledReason: string;
  displayName: string;
  updatedAtMs: number;
  updatedBy?: string;
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (
    ts &&
    typeof ts === 'object' &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function sanitizeGameId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

export function sanitizeDisabledReason(raw: string): string {
  return raw.trim().slice(0, GAME_CONFIG_MAX_REASON_LENGTH);
}

export function sanitizeDisplayName(raw: string): string {
  return raw.trim().replace(/[\r\n\t]/g, ' ').slice(0, GAME_CONFIG_MAX_DISPLAY_NAME_LENGTH);
}

export function resolveGameDisplayTitle(
  gameId: string,
  fallbackTitle: string,
  configs?: Record<string, GameControlConfig>
): string {
  const custom = configs?.[gameId]?.displayName?.trim();
  return custom || fallbackTitle;
}

export function defaultGameConfig(gameId: string): GameControlConfig {
  return {
    gameId,
    enabled: true,
    disabledReason: '',
    displayName: '',
    updatedAtMs: 0,
  };
}

export function subscribeGameConfigs(
  gameIds: string[],
  onChange: (configs: Record<string, GameControlConfig>) => void
): () => void {
  const validIds = Array.from(
    new Set(gameIds.map(sanitizeGameId).filter((id) => id.length >= 1))
  );
  const state: Record<string, GameControlConfig> = {};
  for (const id of validIds) {
    state[id] = defaultGameConfig(id);
  }

  onChange({ ...state });

  const unsubs = validIds.map((id) =>
    onSnapshot(
      doc(db, 'gameConfigs', id),
      (snap) => {
        if (!snap.exists()) {
          state[id] = defaultGameConfig(id);
        } else {
          const data = snap.data() || {};
          state[id] = {
            gameId: id,
            enabled: data.enabled !== false,
            disabledReason: String(data.disabledReason ?? '').slice(0, GAME_CONFIG_MAX_REASON_LENGTH),
            displayName: sanitizeDisplayName(String(data.displayName ?? '')),
            updatedAtMs: toMillis(data.updatedAt),
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          };
        }
        onChange({ ...state });
      },
      (error) => {
        console.error(`Failed to subscribe gameConfigs/${id}:`, error);
      }
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

export async function fetchAllGameConfigs(): Promise<Record<string, GameControlConfig>> {
  try {
    const snap = await getDocs(query(collection(db, 'gameConfigs'), limit(20)));
    const next: Record<string, GameControlConfig> = {};
    for (const d of snap.docs) {
      const data = d.data() || {};
      const id = sanitizeGameId(String(data.gameId ?? d.id));
      if (!id) continue;
      next[id] = {
        gameId: id,
        enabled: data.enabled !== false,
        disabledReason: String(data.disabledReason ?? '').slice(0, GAME_CONFIG_MAX_REASON_LENGTH),
        displayName: sanitizeDisplayName(String(data.displayName ?? '')),
        updatedAtMs: toMillis(data.updatedAt),
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
      };
    }
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'gameConfigs');
  }
}

export async function saveGameControlConfig(input: {
  gameId: string;
  enabled: boolean;
  disabledReason: string;
  displayName?: string;
  uid: string;
}): Promise<GameControlConfig> {
  const gameId = sanitizeGameId(input.gameId);
  if (!gameId) {
    throw new Error('無効なゲームIDです');
  }
  const cleanReason = sanitizeDisabledReason(input.disabledReason);
  const cleanDisplayName = sanitizeDisplayName(input.displayName ?? '');
  const cleanUid = input.uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!cleanUid) {
    throw new Error('管理者UIDが確認できません');
  }

  const path = `gameConfigs/${gameId}`;
  try {
    await setDoc(doc(db, 'gameConfigs', gameId), {
      gameId,
      enabled: Boolean(input.enabled),
      disabledReason: cleanReason,
      displayName: cleanDisplayName,
      updatedAt: serverTimestamp(),
      updatedBy: cleanUid,
    });
    return {
      gameId,
      enabled: Boolean(input.enabled),
      disabledReason: cleanReason,
      displayName: cleanDisplayName,
      updatedAtMs: Date.now(),
      updatedBy: cleanUid,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
