import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { arenaApiUrl } from './arenaEndpoint';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  cloneArenaBalance,
  DEFAULT_ARENA_BALANCE,
  sanitizeArenaBalance,
  type ArenaBalanceConfig,
} from '../games/brawl-arena-online/shared/balance';

export const ARENA_BALANCE_COLLECTION = 'arenaBalance';
export const ARENA_BALANCE_DOC_ID = 'brawl_arena_online';

export interface ArenaBalanceRecord {
  config: ArenaBalanceConfig;
  updatedAtMs: number;
  updatedBy: string;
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

function defaultRecord(): ArenaBalanceRecord {
  return {
    config: cloneArenaBalance(DEFAULT_ARENA_BALANCE),
    updatedAtMs: 0,
    updatedBy: '',
  };
}

function parseDocData(data: Record<string, unknown> | undefined): ArenaBalanceRecord {
  if (!data) return defaultRecord();
  return {
    config: sanitizeArenaBalance(data),
    updatedAtMs: toMillis(data.updatedAt),
    updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : '',
  };
}

export async function fetchArenaBalance(): Promise<ArenaBalanceRecord> {
  const path = `${ARENA_BALANCE_COLLECTION}/${ARENA_BALANCE_DOC_ID}`;
  try {
    const snap = await getDoc(doc(db, ARENA_BALANCE_COLLECTION, ARENA_BALANCE_DOC_ID));
    if (!snap.exists()) {
      return defaultRecord();
    }
    return parseDocData(snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeArenaBalance(
  onChange: (record: ArenaBalanceRecord) => void
): () => void {
  onChange(defaultRecord());
  const ref = doc(db, ARENA_BALANCE_COLLECTION, ARENA_BALANCE_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(defaultRecord());
        return;
      }
      onChange(parseDocData(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.error('Failed to subscribe arenaBalance:', error);
    }
  );
}

export async function saveArenaBalance(
  config: ArenaBalanceConfig,
  uid: string
): Promise<{ record: ArenaBalanceRecord; serverReloaded: boolean }> {
  const cleanUid = uid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (!cleanUid) {
    throw new Error('管理者UIDが確認できません');
  }
  const clean = sanitizeArenaBalance(config);
  const path = `${ARENA_BALANCE_COLLECTION}/${ARENA_BALANCE_DOC_ID}`;

  try {
    await setDoc(doc(db, ARENA_BALANCE_COLLECTION, ARENA_BALANCE_DOC_ID), {
      common: clean.common,
      pack0: clean.pack0,
      pack1: clean.pack1,
      pack2: clean.pack2,
      pack3: clean.pack3,
      pack4: clean.pack4,
      pack5: clean.pack5,
      pack6: clean.pack6,
      pack7: clean.pack7,
      disabledPacks: clean.disabledPacks,
      updatedAt: serverTimestamp(),
      updatedBy: cleanUid,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  let serverReloaded = false;
  try {
    const idToken = await auth.currentUser?.getIdToken().catch(() => null);
    const res = await fetch(arenaApiUrl('/api/arena/balance/reload'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      },
      body: JSON.stringify({ config: clean }),
    });
    if (res.ok) {
      const payload = (await res.json()) as { reloaded?: boolean };
      serverReloaded = Boolean(payload?.reloaded);
    }
  } catch {
    serverReloaded = false;
  }

  return {
    record: {
      config: clean,
      updatedAtMs: Date.now(),
      updatedBy: cleanUid,
    },
    serverReloaded,
  };
}
