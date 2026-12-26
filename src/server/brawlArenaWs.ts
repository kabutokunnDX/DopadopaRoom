import crypto from 'crypto';
import type express from 'express';
import fs from 'fs';
import type http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  cloneArenaBalance,
  DEFAULT_ARENA_BALANCE,
  getFirstEnabledPack,
  isPackDisabled,
  sanitizeArenaBalance,
  type ArenaBalanceConfig,
} from '../games/brawl-arena-online/shared/balance.ts';
import {
  cloneRoomSettings,
  DEFAULT_ROOM_SETTINGS,
  sanitizeRoomSettings,
  type ArenaRoomSettings,
} from '../games/brawl-arena-online/shared/rules.ts';
import {
  blankInput,
  computeCpuInput,
  createCpuMemory,
  getTeamOf,
  newState,
  PACKS,
  resetRound,
  step,
  type CpuDifficulty,
  type CpuMemory,
  type PlayerInput,
  type SimEvent,
  type SimState,
} from '../games/brawl-arena-online/shared/sim.ts';

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderIndex: number | null;
  text: string;
  kind: 'user' | 'system';
  ts: number;
}

interface RoomPlayerState {
  id: string;
  name: string;
  role: 'player' | 'spectator';
  playerIndex: number | null;
  pack: number;
  ready: boolean;
  rematchVote: boolean;
}

interface RoomCpuState {
  playerIndex: number;
  name: string;
  pack: number;
  difficulty: CpuDifficulty;
}

interface GameRoom {
  code: string;
  title: string;
  isPublic: boolean;
  mode: 'quick' | 'private';
  status: 'select' | 'playing' | 'finished';
  hostId: string;
  selectDeadline: number | null;
  rules: ArenaRoomSettings;
  chat: ChatMessage[];
  players: RoomPlayerState[];
  cpus: RoomCpuState[];
  sim: SimState | null;
  inputs: Map<number, PlayerInput>;
  acks: number[];
  cpuMems: CpuMemory[];
  pendingEvents: SimEvent[];
  lastBroadcastTick: number;
  lastBroadcastPhase: string;
  lastBroadcastRound: number;
  lastCrateSig: string;
  paused: boolean;
  pauseDeadline: number | null;
  lastPauseBroadcastAt: number;
}

interface ClientSession {
  id: string;
  reconnectToken: string;
  ws: WebSocket | null;
  roomCode: string | null;
  name: string;
  lastSeenAt: number;
  disconnectedAt: number | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
  isAdmin: boolean;
  authSeq: number;
}

interface QueueEntry {
  clientId: string;
  name: string;
  pack: number;
  joinedAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYING_RECONNECT_GRACE_MS = 5 * 60 * 1000;
const IDLE_RECONNECT_GRACE_MS = 20 * 1000;
const QUICK_SELECT_TIMEOUT_MS = 30 * 1000;
const TICK_MS = 1000 / 60;

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function sanitizeName(raw: unknown, fallback = 'ファイター'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 14);
  return cleaned || fallback;
}

function sanitizeRoomTitle(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 24);
  return cleaned || fallback;
}

function sanitizeChatText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 200);
}

function sanitizePack(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isInteger(n) || n < 0 || n >= PACKS.length) return fallback;
  return n;
}

function sanitizeDifficulty(raw: unknown): CpuDifficulty {
  if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw;
  return 'normal';
}

function clampNum(raw: unknown, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(min, Math.min(max, n));
}

function sanitizePlayerInput(raw: unknown): PlayerInput {
  if (!raw || typeof raw !== 'object') return blankInput();
  const obj = raw as Record<string, unknown>;
  return {
    mx: clampNum(obj.mx, -1, 1),
    my: clampNum(obj.my, -1, 1),
    ax: clampNum(obj.ax, -1000, 1000),
    ay: clampNum(obj.ay, -1000, 1000),
    ap: obj.ap !== undefined ? clampNum(obj.ap, 0, 1) : undefined,
    atk: obj.atk ? 1 : 0,
    s1: obj.s1 ? 1 : 0,
    s2: obj.s2 ? 1 : 0,
    dodge: obj.dodge ? 1 : 0,
    ult: obj.ult ? 1 : 0,
  };
}

function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('arrayValue' in v && v.arrayValue && typeof v.arrayValue === 'object') {
    const values = (v.arrayValue as { values?: unknown[] }).values ?? [];
    return values.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in v && v.mapValue && typeof v.mapValue === 'object') {
    const fields = (v.mapValue as { fields?: Record<string, unknown> }).fields ?? {};
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(fv);
    }
    return out;
  }
  return undefined;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'danieru.hakka@gmail.com';

function loadFirebaseAppletConfig(): {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
} | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Record<string, unknown>;
    const projectId = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
    const firestoreDatabaseId =
      typeof raw.firestoreDatabaseId === 'string' ? raw.firestoreDatabaseId.trim() : '(default)';
    const apiKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
    if (!projectId) return null;
    return { projectId, firestoreDatabaseId, apiKey };
  } catch {
    return null;
  }
}

async function verifyAdminToken(
  idToken: string
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const cleanToken = idToken.trim();
  if (!cleanToken || cleanToken.length > 8192) {
    return { ok: false, status: 401, error: '認証トークンの形式が不正です。' };
  }

  const fbCfg = loadFirebaseAppletConfig();
  if (!fbCfg || !fbCfg.apiKey) {
    return { ok: false, status: 500, error: 'Firebase設定が読み込めません。' };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        fbCfg.apiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: cleanToken }),
        cache: 'no-store',
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, error: '認証トークンの検証に失敗しました。' };
    }
    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = lookupData.users?.[0];
    const uid = typeof user?.localId === 'string' ? user.localId.trim() : '';
    const email = typeof user?.email === 'string' ? user.email.trim() : '';
    const emailVerified = user?.emailVerified === true;
    if (!uid) {
      return { ok: false, status: 401, error: 'ユーザー情報を確認できませんでした。' };
    }

    if (email === BOOTSTRAPPED_ADMIN_EMAIL && emailVerified) {
      return { ok: true, uid, email };
    }

    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      fbCfg.projectId
    )}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(
      uid
    )}`;
    const adminRes = await fetch(adminDocUrl, {
      headers: { Authorization: `Bearer ${cleanToken}` },
      cache: 'no-store',
    });
    if (adminRes.ok) {
      return { ok: true, uid, email };
    }

    return { ok: false, status: 403, error: '管理者権限がありません。' };
  } catch {
    return { ok: false, status: 502, error: '認証サーバーへの問い合わせに失敗しました。' };
  }
}

async function verifyAdminRequest(
  req: express.Request
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: '管理者認証トークンが必要です。' };
  }
  return verifyAdminToken(authHeader.slice('Bearer '.length));
}

export function attachBrawlArenaServer(
  server: http.Server,
  app: express.Express
): {
  handleUpgrade: (
    req: http.IncomingMessage,
    socket: import('stream').Duplex,
    head: Buffer
  ) => void;
} {
  void server;
  let startedAtMs = Date.now();
  let stoppedAtMs: number | null = null;
  let serverRunning = true;
  let restartCount = 0;

  const wss = new WebSocketServer({ noServer: true });

  const clients = new Map<string, ClientSession>();
  const rooms = new Map<string, GameRoom>();
  const queue: QueueEntry[] = [];
  const lobbyChat: ChatMessage[] = [];

  let activeBalance: ArenaBalanceConfig = cloneArenaBalance(DEFAULT_ARENA_BALANCE);
  let balanceLoadedAtMs = 0;

  async function reloadBalanceFromFirestore(): Promise<boolean> {
    const fbCfg = loadFirebaseAppletConfig();
    if (!fbCfg) return false;
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        fbCfg.projectId
      )}/databases/${encodeURIComponent(
        fbCfg.firestoreDatabaseId
      )}/documents/arenaBalance/brawl_arena_online`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        return false;
      }
      const docJson = (await res.json()) as { fields?: Record<string, unknown> };
      if (!docJson?.fields) return false;
      const decoded: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(docJson.fields)) {
        decoded[k] = decodeFirestoreValue(v);
      }
      activeBalance = sanitizeArenaBalance(decoded);
      balanceLoadedAtMs = Date.now();
      const fallbackPack = getFirstEnabledPack(activeBalance, PACKS.length);
      for (const q of queue) {
        const sess = clients.get(q.clientId);
        if (!sess?.isAdmin && isPackDisabled(activeBalance, q.pack)) {
          q.pack = fallbackPack;
        }
      }
      for (const room of rooms.values()) {
        if (room.sim) {
          room.sim.balance = cloneArenaBalance(activeBalance);
        } else if (room.status === 'select') {
          let changed = false;
          for (const p of room.players) {
            if (p.role !== 'player') continue;
            const sess = clients.get(p.id);
            if (!sess?.isAdmin && isPackDisabled(activeBalance, p.pack)) {
              p.pack = fallbackPack;
              p.ready = false;
              changed = true;
            }
          }
          if (changed) {
            broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
          }
        }
      }
      broadcastAll({ type: 'arena:balance', balance: activeBalance });
      return true;
    } catch {
      return false;
    }
  }

  void reloadBalanceFromFirestore();

  function sendToSession(session: ClientSession, payload: unknown): void {
    if (!session.ws || session.ws.readyState !== WebSocket.OPEN) return;
    try {
      session.ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors
    }
  }

  function broadcastAll(payload: unknown): void {
    const msg = JSON.stringify(payload);
    for (const c of clients.values()) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(msg);
        } catch {
          // ignore
        }
      }
    }
  }

  function broadcastRoom(room: GameRoom, payload: unknown): void {
    const msg = JSON.stringify(payload);
    for (const p of room.players) {
      const c = clients.get(p.id);
      if (c?.ws && c.ws.readyState === WebSocket.OPEN) {
        try {
          c.ws.send(msg);
        } catch {
          // ignore
        }
      }
    }
  }

  function getConnectedOnlineCount(): number {
    let n = 0;
    for (const c of clients.values()) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) n++;
    }
    return Math.max(1, n);
  }

  function getExactOnlineCount(): number {
    if (!serverRunning) return 0;
    let n = 0;
    for (const c of clients.values()) {
      if (c.ws && c.ws.readyState === WebSocket.OPEN) n++;
    }
    return n;
  }

  function shutdownWsClientsAndRooms(
    closeCode: number,
    reason: string,
    notifyMessage: string
  ): void {
    for (const session of clients.values()) {
      if (session.graceTimer) {
        clearTimeout(session.graceTimer);
        session.graceTimer = null;
      }
      if (session.ws) {
        const ws = session.ws;
        session.ws = null;
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(JSON.stringify({ type: 'room:error', message: notifyMessage }));
          } catch {
            // ignore send error
          }
          try {
            ws.close(closeCode, reason);
          } catch {
            // ignore close error
          }
        } else if (ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.terminate();
          } catch {
            // ignore terminate error
          }
        }
      }
    }
    clients.clear();
    rooms.clear();
    queue.length = 0;
  }

  function buildLobbyStats() {
    return {
      online: getConnectedOnlineCount(),
      queue: queue.length,
      rooms: rooms.size,
    };
  }

  function buildPublicRoomsList() {
    const list: Array<{
      code: string;
      title: string;
      hostName: string;
      count: number;
      fighterCount: number;
      maxFighters: number;
      spectatorCount: number;
      status: 'select' | 'playing' | 'finished';
      rules: ArenaRoomSettings;
    }> = [];
    for (const room of rooms.values()) {
      if (!room.isPublic || room.mode !== 'private') continue;
      const fighters = room.players.filter((p) => p.role === 'player');
      const spectators = room.players.filter((p) => p.role === 'spectator');
      const host =
        room.players.find((p) => p.id === room.hostId) ??
        fighters[0] ??
        room.players[0];
      const maxFighters = room.rules.teamSize === 2 ? 4 : 2;
      const totalOccupied = fighters.length + room.cpus.length;
      list.push({
        code: room.code,
        title: room.title,
        hostName: host?.name ?? 'ホスト',
        count: totalOccupied,
        fighterCount: totalOccupied,
        maxFighters,
        spectatorCount: spectators.length,
        status: room.status,
        rules: room.rules,
      });
    }
    return list;
  }

  function serializeRoom(room: GameRoom) {
    return {
      code: room.code,
      title: room.title,
      isPublic: room.isPublic,
      mode: room.mode,
      status: room.status,
      hostId: room.hostId,
      selectDeadline: room.selectDeadline,
      rules: room.rules,
      chat: room.chat,
      players: room.players,
      cpus: room.cpus,
    };
  }

  function broadcastLobbyMeta(): void {
    const stats = buildLobbyStats();
    const publicRooms = buildPublicRoomsList();
    broadcastAll({ type: 'lobby:stats', ...stats });
    broadcastAll({ type: 'lobby:rooms', rooms: publicRooms });
  }

  function appendRoomSystemMsg(room: GameRoom, text: string): void {
    const msg: ChatMessage = {
      id: randomId('rc'),
      senderId: 'system',
      senderName: 'SYSTEM',
      senderIndex: null,
      text,
      kind: 'system',
      ts: Date.now(),
    };
    room.chat = [...room.chat.slice(-59), msg];
    broadcastRoom(room, { type: 'room:chat_msg', message: msg });
  }

  function generateRoomCode(): string {
    for (let attempt = 0; attempt < 30; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 6);
  }

  function getCrateSig(sim: SimState): string {
    return `${sim.crates.length}:${sim.crates.map((c) => `${c.id}:${c.hp}`).join(',')}`;
  }

  function buildSnapshot(room: GameRoom, full: boolean): Record<string, unknown> | null {
    const sim = room.sim;
    if (!sim) return null;
    const crateSig = getCrateSig(sim);
    const includeCrates = full || crateSig !== room.lastCrateSig;
    room.lastCrateSig = crateSig;
    const ev = room.pendingEvents.splice(0, room.pendingEvents.length);
    const pauseRemainingMs =
      room.paused && room.pauseDeadline
        ? Math.max(0, room.pauseDeadline - Date.now())
        : undefined;

    return {
      phase: sim.phase,
      tick: sim.tick,
      timer: sim.timer,
      round: sim.round,
      wins: [sim.wins[0], sim.wins[1]],
      winner: sim.winner,
      last: sim.last,
      packs: [...sim.packs],
      players: sim.players.map((p) => ({ ...p, cd: { ...p.cd } })),
      items: sim.items.map((it) => ({ ...it })),
      shots: sim.shots.map((sh) => ({ ...sh })),
      bombs: sim.bombs.map((b) => ({ ...b })),
      decoys: sim.decoys.map((d) => ({ ...d })),
      blackHoles: sim.blackHoles.map((bh) => ({ ...bh })),
      blizzards: (sim.blizzards ?? []).map((bz) => ({ ...bz })),
      mines: (sim.mines ?? []).map((m) => ({ ...m })),
      turrets: (sim.turrets ?? []).map((tr) => ({ ...tr })),
      ...(includeCrates ? { crates: sim.crates.map((c) => ({ ...c })) } : {}),
      ...(full && sim.inactiveSlots ? { inactiveSlots: [...sim.inactiveSlots] } : {}),
      ...(full ? { balance: sim.balance, rules: sim.rules, full: true } : {}),
      ...(ev.length > 0 ? { ev } : {}),
      acks: [...room.acks],
      ...(room.paused ? { paused: true, pauseRemainingMs } : { paused: false }),
    };
  }

  function checkTeamCounts(room: GameRoom): { team0: number; team1: number; fighters: RoomPlayerState[] } {
    const ts: 1 | 2 = room.rules.teamSize === 2 ? 2 : 1;
    const fighters = room.players.filter(
      (p) => p.role === 'player' && p.playerIndex !== null
    );
    let team0 = 0;
    let team1 = 0;
    for (const p of fighters) {
      if (getTeamOf(p.playerIndex!, ts) === 0) team0++;
      else team1++;
    }
    for (const c of room.cpus) {
      if (getTeamOf(c.playerIndex, ts) === 0) team0++;
      else team1++;
    }
    return { team0, team1, fighters };
  }

  function startMatchInRoom(room: GameRoom): void {
    if (room.status !== 'select') return;
    const ts: 1 | 2 = room.rules.teamSize === 2 ? 2 : 1;
    const slotCount = ts === 2 ? 4 : 2;
    const packs: number[] = [];
    const inactiveSlots: number[] = [];
    const cpuMems: CpuMemory[] = [];

    for (let idx = 0; idx < slotCount; idx++) {
      const human = room.players.find((p) => p.role === 'player' && p.playerIndex === idx);
      const cpu = room.cpus.find((c) => c.playerIndex === idx);
      if (human) {
        const sess = clients.get(human.id);
        const allowDisabled = Boolean(sess?.isAdmin);
        const finalPack =
          !allowDisabled && isPackDisabled(activeBalance, human.pack)
            ? getFirstEnabledPack(activeBalance, PACKS.length)
            : human.pack;
        human.pack = finalPack;
        packs.push(finalPack);
        cpuMems.push(createCpuMemory('normal'));
      } else if (cpu) {
        packs.push(cpu.pack);
        cpuMems.push(createCpuMemory(cpu.difficulty));
      } else {
        packs.push(getFirstEnabledPack(activeBalance, PACKS.length));
        inactiveSlots.push(idx);
        cpuMems.push(createCpuMemory('normal'));
      }
    }

    const sim = newState(
      Date.now(),
      packs,
      activeBalance,
      room.rules,
      inactiveSlots.length > 0 ? inactiveSlots : undefined
    );
    resetRound(sim);

    room.sim = sim;
    room.cpuMems = cpuMems;
    room.inputs.clear();
    room.acks = Array.from({ length: slotCount }, () => 0);
    room.pendingEvents = [];
    room.lastBroadcastTick = -1;
    room.lastBroadcastPhase = sim.phase;
    room.lastBroadcastRound = sim.round;
    room.lastCrateSig = getCrateSig(sim);
    room.paused = false;
    room.pauseDeadline = null;
    room.status = 'playing';
    room.selectDeadline = null;
    for (const p of room.players) {
      p.rematchVote = false;
    }

    broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
    broadcastLobbyMeta();
    const snap = buildSnapshot(room, true);
    if (snap) {
      broadcastRoom(room, { type: 'game:state', state: snap });
    }
  }

  function tryStartIfReady(room: GameRoom): void {
    if (room.status !== 'select') return;
    const { team0, team1, fighters } = checkTeamCounts(room);
    if (team0 < 1 || team1 < 1) return;
    if (fighters.length === 0) return;
    if (fighters.every((p) => p.ready)) {
      startMatchInRoom(room);
    }
  }

  function updateRoomPauseState(room: GameRoom): void {
    if (room.status !== 'playing') {
      room.paused = false;
      room.pauseDeadline = null;
      return;
    }
    const disconnectedFighters = room.players.filter((p) => {
      if (p.role !== 'player') return false;
      const sess = clients.get(p.id);
      return !sess || !sess.ws || sess.ws.readyState !== WebSocket.OPEN;
    });
    if (disconnectedFighters.length > 0) {
      if (!room.paused) {
        room.paused = true;
        room.pauseDeadline = Date.now() + PLAYING_RECONNECT_GRACE_MS;
        room.lastPauseBroadcastAt = 0;
      }
    } else {
      if (room.paused) {
        room.paused = false;
        room.pauseDeadline = null;
        const snap = buildSnapshot(room, true);
        if (snap) {
          broadcastRoom(room, { type: 'game:state', state: snap });
        }
      }
    }
  }

  function removeClientFromQueue(clientId: string): boolean {
    const idx = queue.findIndex((q) => q.clientId === clientId);
    if (idx >= 0) {
      queue.splice(idx, 1);
      return true;
    }
    return false;
  }

  function tryMatchQueue(): void {
    while (queue.length >= 2) {
      const a = queue.shift()!;
      const b = queue.shift()!;
      const sessA = clients.get(a.clientId);
      const sessB = clients.get(b.clientId);
      if (!sessA?.ws || sessA.ws.readyState !== WebSocket.OPEN) {
        if (sessB?.ws && sessB.ws.readyState === WebSocket.OPEN) queue.unshift(b);
        continue;
      }
      if (!sessB?.ws || sessB.ws.readyState !== WebSocket.OPEN) {
        queue.unshift(a);
        continue;
      }

      const fallbackPack = getFirstEnabledPack(activeBalance, PACKS.length);
      const packA =
        !sessA.isAdmin && isPackDisabled(activeBalance, a.pack) ? fallbackPack : a.pack;
      const packB =
        !sessB.isAdmin && isPackDisabled(activeBalance, b.pack) ? fallbackPack : b.pack;
      const code = generateRoomCode();
      const rules = cloneRoomSettings(DEFAULT_ROOM_SETTINGS);
      rules.teamSize = 1;
      const room: GameRoom = {
        code,
        title: 'クイックマッチ',
        isPublic: false,
        mode: 'quick',
        status: 'select',
        hostId: sessA.id,
        selectDeadline: Date.now() + QUICK_SELECT_TIMEOUT_MS,
        rules,
        chat: [],
        players: [
          {
            id: sessA.id,
            name: a.name,
            role: 'player',
            playerIndex: 0,
            pack: packA,
            ready: false,
            rematchVote: false,
          },
          {
            id: sessB.id,
            name: b.name,
            role: 'player',
            playerIndex: 1,
            pack: packB,
            ready: false,
            rematchVote: false,
          },
        ],
        cpus: [],
        sim: null,
        inputs: new Map(),
        acks: [0, 0],
        cpuMems: [],
        pendingEvents: [],
        lastBroadcastTick: -1,
        lastBroadcastPhase: '',
        lastBroadcastRound: 1,
        lastCrateSig: '',
        paused: false,
        pauseDeadline: null,
        lastPauseBroadcastAt: 0,
      };
      rooms.set(code, room);
      sessA.roomCode = code;
      sessB.roomCode = code;

      sendToSession(sessA, {
        type: 'room:joined',
        role: 'player',
        playerIndex: 0,
        room: serializeRoom(room),
      });
      sendToSession(sessB, {
        type: 'room:joined',
        role: 'player',
        playerIndex: 1,
        room: serializeRoom(room),
      });
      appendRoomSystemMsg(room, 'マッチングしました！キャラを選んで準備完了を押してください。');
    }
    broadcastLobbyMeta();
  }

  function removeClientFromRoom(session: ClientSession, reasonText?: string): void {
    const code = session.roomCode;
    if (!code) return;
    session.roomCode = null;
    if (session.graceTimer) {
      clearTimeout(session.graceTimer);
      session.graceTimer = null;
    }
    const room = rooms.get(code);
    if (!room) return;

    const departing = room.players.find((p) => p.id === session.id);
    if (!departing) return;

    if (room.mode === 'quick') {
      rooms.delete(code);
      for (const other of room.players) {
        if (other.id === session.id) continue;
        const otherSess = clients.get(other.id);
        if (otherSess) {
          otherSess.roomCode = null;
          sendToSession(otherSess, {
            type: 'room:opponent_left',
            message: reasonText || '対戦相手が退出しました。',
          });
        }
      }
      broadcastLobbyMeta();
      return;
    }

    room.players = room.players.filter((p) => p.id !== session.id);

    const hasConnectedHuman = room.players.some((p) => {
      const s = clients.get(p.id);
      return s && (s.ws?.readyState === WebSocket.OPEN || s.graceTimer !== null);
    });

    if (room.players.length === 0 || !hasConnectedHuman) {
      rooms.delete(code);
      broadcastLobbyMeta();
      return;
    }

    if (room.hostId === session.id) {
      const nextHost =
        room.players.find((p) => p.role === 'player') ?? room.players[0];
      room.hostId = nextHost.id;
      appendRoomSystemMsg(room, `${nextHost.name} が新しいホストになりました。`);
    }

    if (room.status === 'playing' && departing.role === 'player' && departing.playerIndex !== null) {
      if (room.sim && room.sim.players[departing.playerIndex]) {
        room.sim.players[departing.playerIndex].hp = 0;
        room.sim.inactiveSlots = Array.from(
          new Set([...(room.sim.inactiveSlots ?? []), departing.playerIndex])
        );
      }
      appendRoomSystemMsg(room, `${departing.name} が退出しました。`);
      updateRoomPauseState(room);
    } else if (departing.role === 'player') {
      appendRoomSystemMsg(room, `${departing.name} が退出しました。`);
    }

    if (room.status === 'finished') {
      const fighters = room.players.filter((p) => p.role === 'player');
      if (fighters.length > 0 && fighters.every((p) => p.rematchVote)) {
        resetRoomToSelect(room);
      }
    }

    broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
    broadcastLobbyMeta();
  }

  function resetRoomToSelect(room: GameRoom): void {
    room.status = 'select';
    room.sim = null;
    room.inputs.clear();
    room.pendingEvents = [];
    room.paused = false;
    room.pauseDeadline = null;
    room.selectDeadline = room.mode === 'quick' ? Date.now() + QUICK_SELECT_TIMEOUT_MS : null;
    for (const p of room.players) {
      p.ready = false;
      p.rematchVote = false;
    }
    broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
    broadcastLobbyMeta();
  }

  function findFreeSlot(room: GameRoom, preferredTeam?: 0 | 1): number | null {
    const ts: 1 | 2 = room.rules.teamSize === 2 ? 2 : 1;
    const occupied = new Set<number>();
    for (const p of room.players) {
      if (p.role === 'player' && p.playerIndex !== null) occupied.add(p.playerIndex);
    }
    for (const c of room.cpus) {
      occupied.add(c.playerIndex);
    }

    const candidates =
      preferredTeam === 0
        ? ts === 2
          ? [0, 1]
          : [0]
        : preferredTeam === 1
          ? ts === 2
            ? [2, 3]
            : [1]
          : ts === 2
            ? [2, 0, 3, 1]
            : [0, 1];

    for (const idx of candidates) {
      if (!occupied.has(idx)) return idx;
    }
    return null;
  }

  function sendWelcome(session: ClientSession): void {
    sendToSession(session, {
      type: 'welcome',
      clientId: session.id,
      reconnectToken: session.reconnectToken,
      ...buildLobbyStats(),
      publicRooms: buildPublicRoomsList(),
      lobbyChat,
      balance: activeBalance,
    });
  }

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      id: randomId('c'),
      reconnectToken: randomId('rt'),
      ws,
      roomCode: null,
      name: 'ファイター',
      lastSeenAt: Date.now(),
      disconnectedAt: null,
      graceTimer: null,
      isAdmin: false,
      authSeq: 0,
    };
    clients.set(session.id, session);
    sendWelcome(session);
    broadcastAll({ type: 'lobby:stats', ...buildLobbyStats() });

    ws.on('message', (rawBuf) => {
      session.lastSeenAt = Date.now();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawBuf.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!data || typeof data.type !== 'string') return;
      const type = data.type;

      if (type === 'ping') {
        sendToSession(session, { type: 'pong', t: typeof data.t === 'number' ? data.t : Date.now() });
        return;
      }

      if (type === 'lobby:sync') {
        sendWelcome(session);
        return;
      }

      if (type === 'session:resume') {
        const targetId = typeof data.clientId === 'string' ? data.clientId : '';
        const token = typeof data.reconnectToken === 'string' ? data.reconnectToken : '';
        const target = clients.get(targetId);
        if (!target || target.reconnectToken !== token || !target.roomCode || !rooms.has(target.roomCode)) {
          sendToSession(session, { type: 'session:resume_failed' });
          return;
        }
        const room = rooms.get(target.roomCode)!;
        if (target.id !== session.id) {
          if (target.graceTimer) {
            clearTimeout(target.graceTimer);
            target.graceTimer = null;
          }
          if (target.ws && target.ws !== ws) {
            try {
              target.ws.close();
            } catch {
              // ignore
            }
          }
          clients.delete(session.id);
          target.ws = ws;
          target.disconnectedAt = null;
          target.lastSeenAt = Date.now();
          session.ws = null;
          session.roomCode = null;

          ws.removeAllListeners('message');
          ws.removeAllListeners('close');
          bindSocketHandlers(ws, target);

          sendWelcome(target);
          const rp = target.roomCode ? room.players.find((p) => p.id === target.id) : undefined;
          sendToSession(target, {
            type: 'room:joined',
            role: rp?.role ?? 'spectator',
            playerIndex: rp?.playerIndex ?? null,
            room: serializeRoom(room),
          });
          updateRoomPauseState(room);
          broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
          if (room.status === 'playing' || room.status === 'finished') {
            const snap = buildSnapshot(room, true);
            if (snap) sendToSession(target, { type: 'game:state', state: snap });
          }
        }
        return;
      }

      handleMessage(session, data);
    });

    const handleClose = () => {
      onSessionDisconnect(session, ws);
    };
    ws.on('close', handleClose);
    ws.on('error', () => {
      // handled by close
    });
  });

  function bindSocketHandlers(ws: WebSocket, session: ClientSession): void {
    ws.on('message', (rawBuf) => {
      session.lastSeenAt = Date.now();
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawBuf.toString()) as Record<string, unknown>;
      } catch {
        return;
      }
      if (!data || typeof data.type !== 'string') return;
      if (data.type === 'ping') {
        sendToSession(session, { type: 'pong', t: typeof data.t === 'number' ? data.t : Date.now() });
        return;
      }
      if (data.type === 'lobby:sync') {
        sendWelcome(session);
        return;
      }
      handleMessage(session, data);
    });
    ws.on('close', () => {
      onSessionDisconnect(session, ws);
    });
    ws.on('error', () => {
      // handled by close
    });
  }

  function onSessionDisconnect(session: ClientSession, closedWs: WebSocket): void {
    if (session.ws !== closedWs) return;
    session.ws = null;
    session.disconnectedAt = Date.now();

    const wasQueued = removeClientFromQueue(session.id);
    if (wasQueued) {
      broadcastLobbyMeta();
    }

    if (!session.roomCode || !rooms.has(session.roomCode)) {
      clients.delete(session.id);
      broadcastAll({ type: 'lobby:stats', ...buildLobbyStats() });
      return;
    }

    const room = rooms.get(session.roomCode)!;
    const rp = room.players.find((p) => p.id === session.id);
    const isActiveFighter =
      room.status === 'playing' && rp?.role === 'player';
    const graceMs = isActiveFighter ? PLAYING_RECONNECT_GRACE_MS : IDLE_RECONNECT_GRACE_MS;

    if (isActiveFighter) {
      updateRoomPauseState(room);
      const snap = buildSnapshot(room, false);
      if (snap) {
        broadcastRoom(room, { type: 'game:state', state: snap });
      }
    }

    if (session.graceTimer) clearTimeout(session.graceTimer);
    session.graceTimer = setTimeout(() => {
      session.graceTimer = null;
      if (!session.ws) {
        removeClientFromRoom(session, '相手の接続がタイムアウトしました。');
        clients.delete(session.id);
        broadcastLobbyMeta();
      }
    }, graceMs);
    broadcastAll({ type: 'lobby:stats', ...buildLobbyStats() });
  }

  function handleMessage(session: ClientSession, data: Record<string, unknown>): void {
    const type = String(data.type);

    if (type === 'auth:admin') {
      const seq = ++session.authSeq;
      const rawToken = typeof data.idToken === 'string' ? data.idToken : '';
      if (!rawToken) {
        session.isAdmin = false;
        sendToSession(session, { type: 'admin:status', isAdmin: false });
        return;
      }
      void verifyAdminToken(rawToken).then((res) => {
        if (session.authSeq !== seq) return;
        session.isAdmin = res.ok;
        sendToSession(session, { type: 'admin:status', isAdmin: res.ok });
      });
      return;
    }

    if (type === 'lobby:chat') {
      const text = sanitizeChatText(data.text);
      if (!text) return;
      const senderName = sanitizeName(data.name, session.name);
      session.name = senderName;
      const msg: ChatMessage = {
        id: randomId('lc'),
        senderId: session.id,
        senderName,
        senderIndex: null,
        text,
        kind: 'user',
        ts: Date.now(),
      };
      lobbyChat.push(msg);
      if (lobbyChat.length > 40) lobbyChat.splice(0, lobbyChat.length - 40);
      broadcastAll({ type: 'lobby:chat_msg', message: msg });
      return;
    }

    if (type === 'queue:join') {
      if (session.roomCode) {
        removeClientFromRoom(session);
      }
      removeClientFromQueue(session.id);
      const name = sanitizeName(data.name, session.name);
      const rawPack = sanitizePack(data.pack, getFirstEnabledPack(activeBalance, PACKS.length));
      const pack =
        !session.isAdmin && isPackDisabled(activeBalance, rawPack)
          ? getFirstEnabledPack(activeBalance, PACKS.length)
          : rawPack;
      session.name = name;
      queue.push({ clientId: session.id, name, pack, joinedAt: Date.now() });
      sendToSession(session, { type: 'queue:waiting' });
      broadcastLobbyMeta();
      tryMatchQueue();
      return;
    }

    if (type === 'queue:leave') {
      removeClientFromQueue(session.id);
      sendToSession(session, { type: 'queue:left' });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:create') {
      removeClientFromQueue(session.id);
      if (session.roomCode) {
        removeClientFromRoom(session);
      }
      const name = sanitizeName(data.name, session.name);
      session.name = name;
      const rawPack = sanitizePack(data.pack, getFirstEnabledPack(activeBalance, PACKS.length));
      const pack =
        !session.isAdmin && isPackDisabled(activeBalance, rawPack)
          ? getFirstEnabledPack(activeBalance, PACKS.length)
          : rawPack;
      const isPublic = Boolean(data.isPublic ?? true);
      const title = sanitizeRoomTitle(data.roomName, `${name}の部屋`);
      const rules = sanitizeRoomSettings(data.rules);
      const code = generateRoomCode();
      const room: GameRoom = {
        code,
        title,
        isPublic,
        mode: 'private',
        status: 'select',
        hostId: session.id,
        selectDeadline: null,
        rules,
        chat: [],
        players: [
          {
            id: session.id,
            name,
            role: 'player',
            playerIndex: 0,
            pack,
            ready: false,
            rematchVote: false,
          },
        ],
        cpus: [],
        sim: null,
        inputs: new Map(),
        acks: Array.from({ length: rules.teamSize === 2 ? 4 : 2 }, () => 0),
        cpuMems: [],
        pendingEvents: [],
        lastBroadcastTick: -1,
        lastBroadcastPhase: '',
        lastBroadcastRound: 1,
        lastCrateSig: '',
        paused: false,
        pauseDeadline: null,
        lastPauseBroadcastAt: 0,
      };
      rooms.set(code, room);
      session.roomCode = code;
      sendToSession(session, {
        type: 'room:joined',
        role: 'player',
        playerIndex: 0,
        room: serializeRoom(room),
      });
      appendRoomSystemMsg(room, `${name} がルームを作成しました。`);
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:join') {
      removeClientFromQueue(session.id);
      const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
      const room = rooms.get(code);
      if (!room) {
        sendToSession(session, {
          type: 'room:error',
          message: '指定されたルームコードが見つかりませんでした。',
        });
        return;
      }
      if (session.roomCode && session.roomCode !== code) {
        removeClientFromRoom(session);
      }
      const existing = room.players.find((p) => p.id === session.id);
      if (existing) {
        sendToSession(session, {
          type: 'room:joined',
          role: existing.role,
          playerIndex: existing.playerIndex,
          room: serializeRoom(room),
        });
        return;
      }

      const name = sanitizeName(data.name, session.name);
      session.name = name;
      const rawPack = sanitizePack(data.pack, getFirstEnabledPack(activeBalance, PACKS.length));
      const pack =
        !session.isAdmin && isPackDisabled(activeBalance, rawPack)
          ? getFirstEnabledPack(activeBalance, PACKS.length)
          : rawPack;
      const asSpectator = Boolean(data.asSpectator);

      if (asSpectator) {
        room.players.push({
          id: session.id,
          name,
          role: 'spectator',
          playerIndex: null,
          pack,
          ready: false,
          rematchVote: false,
        });
        session.roomCode = code;
        sendToSession(session, {
          type: 'room:joined',
          role: 'spectator',
          playerIndex: null,
          room: serializeRoom(room),
        });
        appendRoomSystemMsg(room, `${name} が観戦として入室しました。`);
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        if (room.status === 'playing' || room.status === 'finished') {
          const snap = buildSnapshot(room, true);
          if (snap) sendToSession(session, { type: 'game:state', state: snap });
        }
        broadcastLobbyMeta();
        return;
      }

      if (room.status !== 'select') {
        sendToSession(session, {
          type: 'room:error',
          message: 'このルームは対戦中のため参戦できません（観戦入室は可能です）。',
        });
        return;
      }

      const freeSlot = findFreeSlot(room);
      if (freeSlot === null) {
        sendToSession(session, {
          type: 'room:error',
          message: 'このルームは満員です（観戦での入室は可能です）。',
        });
        return;
      }

      room.players.push({
        id: session.id,
        name,
        role: 'player',
        playerIndex: freeSlot,
        pack,
        ready: false,
        rematchVote: false,
      });
      session.roomCode = code;
      sendToSession(session, {
        type: 'room:joined',
        role: 'player',
        playerIndex: freeSlot,
        room: serializeRoom(room),
      });
      appendRoomSystemMsg(room, `${name} が参加しました。`);
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:leave') {
      removeClientFromRoom(session);
      sendToSession(session, { type: 'room:left' });
      broadcastLobbyMeta();
      return;
    }

    const room = session.roomCode ? rooms.get(session.roomCode) : undefined;
    if (!room) return;
    const me = room.players.find((p) => p.id === session.id);
    if (!me) return;

    if (type === 'room:chat') {
      const text = sanitizeChatText(data.text);
      if (!text) return;
      const msg: ChatMessage = {
        id: randomId('rc'),
        senderId: session.id,
        senderName: me.name,
        senderIndex: me.role === 'player' ? me.playerIndex : null,
        text,
        kind: 'user',
        ts: Date.now(),
      };
      room.chat = [...room.chat.slice(-59), msg];
      broadcastRoom(room, { type: 'room:chat_msg', message: msg });
      return;
    }

    if (type === 'room:setRole') {
      if (room.mode !== 'private' || room.status !== 'select') return;
      const nextRole = data.role === 'spectator' ? 'spectator' : 'player';
      if (nextRole === 'spectator') {
        me.role = 'spectator';
        me.playerIndex = null;
        me.ready = false;
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        broadcastLobbyMeta();
        return;
      }
      const reqTeam = data.team === 0 || data.team === 1 ? data.team : undefined;
      if (
        reqTeam !== undefined &&
        me.role === 'player' &&
        me.playerIndex !== null &&
        getTeamOf(me.playerIndex, room.rules.teamSize) === reqTeam
      ) {
        return;
      }
      const prevIdx = me.playerIndex;
      const prevRole = me.role;
      me.playerIndex = null;
      const slot = findFreeSlot(room, reqTeam);
      if (slot === null) {
        me.playerIndex = prevIdx;
        me.role = prevRole;
        sendToSession(session, {
          type: 'room:error',
          message: '移動先のチームに空き枠がありません。',
        });
        return;
      }
      me.role = 'player';
      me.playerIndex = slot;
      me.ready = false;
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:updateRules') {
      if (room.mode !== 'private' || room.status !== 'select' || room.hostId !== session.id) return;
      const prevTs = room.rules.teamSize;
      const nextRules = sanitizeRoomSettings(data.rules);
      room.rules = nextRules;
      if (prevTs === 1 && nextRules.teamSize === 2) {
        for (const p of room.players) {
          if (p.role === 'player' && p.playerIndex === 1) p.playerIndex = 2;
          p.ready = false;
        }
        for (const c of room.cpus) {
          if (c.playerIndex === 1) c.playerIndex = 2;
        }
      } else if (prevTs === 2 && nextRules.teamSize === 1) {
        const team0Taken = new Set<number>();
        for (const p of room.players) {
          if (p.role !== 'player' || p.playerIndex === null) continue;
          const team = getTeamOf(p.playerIndex, 2);
          if (!team0Taken.has(team)) {
            team0Taken.add(team);
            p.playerIndex = team === 0 ? 0 : 1;
          } else {
            p.role = 'spectator';
            p.playerIndex = null;
          }
          p.ready = false;
        }
        room.cpus = room.cpus
          .filter((c) => {
            const team = getTeamOf(c.playerIndex, 2);
            if (!team0Taken.has(team)) {
              team0Taken.add(team);
              c.playerIndex = team === 0 ? 0 : 1;
              return true;
            }
            return false;
          });
      } else {
        for (const p of room.players) p.ready = false;
      }
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:selectPack') {
      if (room.status !== 'select' || me.role !== 'player' || me.ready) return;
      const nextPack = sanitizePack(data.pack, me.pack);
      if (!session.isAdmin && isPackDisabled(activeBalance, nextPack)) {
        sendToSession(session, {
          type: 'room:error',
          message: 'このキャラクターは現在無効化されているため選択できません。',
        });
        return;
      }
      me.pack = nextPack;
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:ready') {
      if (room.status !== 'select' || me.role !== 'player') return;
      me.ready = Boolean(data.ready);
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      tryStartIfReady(room);
      return;
    }

    if (type === 'room:addCpu') {
      if (room.mode !== 'private' || room.status !== 'select' || room.hostId !== session.id) return;
      const maxSlots = room.rules.teamSize === 2 ? 4 : 2;
      const slotIndex = Number(data.slotIndex);
      if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= maxSlots) return;
      const occupied =
        room.players.some((p) => p.role === 'player' && p.playerIndex === slotIndex) ||
        room.cpus.some((c) => c.playerIndex === slotIndex);
      if (occupied) return;
      const rawPack = sanitizePack(data.pack, getFirstEnabledPack(activeBalance, PACKS.length));
      const pack =
        !session.isAdmin && isPackDisabled(activeBalance, rawPack)
          ? getFirstEnabledPack(activeBalance, PACKS.length)
          : rawPack;
      const difficulty = sanitizeDifficulty(data.difficulty);
      room.cpus.push({
        playerIndex: slotIndex,
        name: `CPU ${slotIndex + 1}`,
        pack,
        difficulty,
      });
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:removeCpu') {
      if (room.mode !== 'private' || room.status !== 'select' || room.hostId !== session.id) return;
      const slotIndex = Number(data.slotIndex);
      room.cpus = room.cpus.filter((c) => c.playerIndex !== slotIndex);
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      broadcastLobbyMeta();
      return;
    }

    if (type === 'room:updateCpu') {
      if (room.mode !== 'private' || room.status !== 'select' || room.hostId !== session.id) return;
      const slotIndex = Number(data.slotIndex);
      const cpu = room.cpus.find((c) => c.playerIndex === slotIndex);
      if (!cpu) return;
      if (data.pack !== undefined) {
        const nextPack = sanitizePack(data.pack, cpu.pack);
        if (!session.isAdmin && isPackDisabled(activeBalance, nextPack)) {
          sendToSession(session, {
            type: 'room:error',
            message: 'このキャラクターは現在無効化されているためCPUに指定できません。',
          });
          return;
        }
        cpu.pack = nextPack;
      }
      if (data.difficulty !== undefined) cpu.difficulty = sanitizeDifficulty(data.difficulty);
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      return;
    }

    if (type === 'room:startMatch') {
      if (room.mode !== 'private' || room.status !== 'select' || room.hostId !== session.id) return;
      const { team0, team1, fighters } = checkTeamCounts(room);
      if (team0 < 1 || team1 < 1) {
        sendToSession(session, {
          type: 'room:error',
          message: '両チームに1体以上（プレイヤーまたはCPU）が必要です。',
        });
        return;
      }
      if (fighters.length > 0 && !fighters.every((p) => p.ready)) {
        sendToSession(session, {
          type: 'room:error',
          message: 'すべての参戦者が準備完了になる必要があります。',
        });
        return;
      }
      startMatchInRoom(room);
      return;
    }

    if (type === 'room:rematch') {
      if (room.status !== 'finished') return;
      const fighters = room.players.filter((p) => p.role === 'player');
      if (fighters.length === 0) {
        if (room.hostId === session.id) {
          resetRoomToSelect(room);
        }
        return;
      }
      if (me.role !== 'player') return;
      me.rematchVote = true;
      broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
      if (fighters.every((p) => p.rematchVote)) {
        resetRoomToSelect(room);
      }
      return;
    }

    if (type === 'game:input') {
      if (room.status !== 'playing' || me.role !== 'player' || me.playerIndex === null) return;
      const cleanIn = sanitizePlayerInput(data.input);
      const prevIn = room.inputs.get(me.playerIndex);
      if (prevIn) {
        const isPack5 = (room.sim?.packs[me.playerIndex] ?? 0) === 5;
        const prevHasSkill =
          prevIn.s1 > 0 || (!isPack5 && prevIn.s2 > 0) || prevIn.ult > 0;
        const curHasSkill =
          cleanIn.s1 > 0 || (!isPack5 && cleanIn.s2 > 0) || cleanIn.ult > 0;
        const keepPrevAim = prevHasSkill && !curHasSkill;
        room.inputs.set(me.playerIndex, {
          mx: cleanIn.mx,
          my: cleanIn.my,
          ax: keepPrevAim ? prevIn.ax : cleanIn.ax,
          ay: keepPrevAim ? prevIn.ay : cleanIn.ay,
          ap: keepPrevAim ? prevIn.ap : cleanIn.ap,
          atk: cleanIn.atk || prevIn.atk ? 1 : 0,
          s1: cleanIn.s1 || prevIn.s1 ? 1 : 0,
          s2: isPack5 ? cleanIn.s2 : cleanIn.s2 || prevIn.s2 ? 1 : 0,
          dodge: cleanIn.dodge || prevIn.dodge ? 1 : 0,
          ult: cleanIn.ult || prevIn.ult ? 1 : 0,
        });
      } else {
        room.inputs.set(me.playerIndex, cleanIn);
      }
      if (typeof data.seq === 'number' && Number.isFinite(data.seq)) {
        room.acks[me.playerIndex] = Math.max(room.acks[me.playerIndex] ?? 0, Math.floor(data.seq));
      }
    }
  }

  // 60Hz authoritative room simulation & select timer loop
  let lastTickAt = Date.now();
  let accumulator = 0;

  const simTimer = setInterval(() => {
    if (!serverRunning) {
      lastTickAt = Date.now();
      accumulator = 0;
      return;
    }
    const now = Date.now();
    const dt = Math.min(100, Math.max(0, now - lastTickAt));
    lastTickAt = now;
    accumulator += dt;

    let stepsToRun = 0;
    while (accumulator >= TICK_MS && stepsToRun < 3) {
      accumulator -= TICK_MS;
      stepsToRun++;
    }
    if (accumulator >= TICK_MS * 3) accumulator = 0;

    for (const room of Array.from(rooms.values())) {
      if (room.status === 'select' && room.selectDeadline && now >= room.selectDeadline) {
        const { team0, team1 } = checkTeamCounts(room);
        if (team0 >= 1 && team1 >= 1) {
          for (const p of room.players) {
            if (p.role === 'player') p.ready = true;
          }
          startMatchInRoom(room);
        } else {
          room.selectDeadline = null;
        }
        continue;
      }

      if (room.status !== 'playing' || !room.sim) continue;

      if (room.paused) {
        if (room.pauseDeadline && now >= room.pauseDeadline) {
          // Force forfeit any still-disconnected fighters
          for (const p of [...room.players]) {
            if (p.role !== 'player') continue;
            const sess = clients.get(p.id);
            if (!sess || !sess.ws || sess.ws.readyState !== WebSocket.OPEN) {
              if (sess) {
                removeClientFromRoom(sess, '相手の復帰待機時間が終了しました。');
              }
            }
          }
        } else if (now - room.lastPauseBroadcastAt >= 500) {
          room.lastPauseBroadcastAt = now;
          const snap = buildSnapshot(room, false);
          if (snap) broadcastRoom(room, { type: 'game:state', state: snap });
        }
        continue;
      }

      if (stepsToRun === 0) continue;

      const sim = room.sim;
      const slotCount = sim.players.length;
      for (let s = 0; s < stepsToRun; s++) {
        if (sim.phase === 'matchEnd') break;
        const frameInputs: PlayerInput[] = Array.from({ length: slotCount }, (_, idx) => {
          const isCpu = room.cpus.some((c) => c.playerIndex === idx);
          if (isCpu) {
            return computeCpuInput(sim, room.cpuMems[idx], idx);
          }
          return room.inputs.get(idx) ?? blankInput();
        });
        step(sim, frameInputs);
        if (sim.ev.length > 0) {
          room.pendingEvents.push(...sim.ev);
        }
        // Clear one-shot action flags after applying (keep held s2 for Bolt/pack5 Discharge)
        for (const [idx, inp] of room.inputs.entries()) {
          const keepS2 = (sim.packs[idx] ?? 0) === 5;
          const clearS2 = !keepS2 && inp.s2;
          if (inp.atk || inp.s1 || clearS2 || inp.dodge || inp.ult) {
            room.inputs.set(idx, {
              ...inp,
              atk: 0,
              s1: 0,
              s2: keepS2 ? inp.s2 : 0,
              dodge: 0,
              ult: 0,
            });
          }
        }
      }

      const phaseChanged = sim.phase !== room.lastBroadcastPhase;
      const roundChanged = sim.round !== room.lastBroadcastRound;

      if (sim.phase === 'matchEnd' && room.status === 'playing') {
        room.status = 'finished';
        room.lastBroadcastPhase = sim.phase;
        room.lastBroadcastRound = sim.round;
        room.lastBroadcastTick = sim.tick;
        broadcastRoom(room, { type: 'room:update', room: serializeRoom(room) });
        broadcastLobbyMeta();
        const snap = buildSnapshot(room, true);
        if (snap) broadcastRoom(room, { type: 'game:state', state: snap });
        continue;
      }

      if (
        phaseChanged ||
        roundChanged ||
        room.pendingEvents.length > 0 ||
        sim.tick - room.lastBroadcastTick >= 2
      ) {
        const needFull = roundChanged || (phaseChanged && sim.phase === 'count');
        room.lastBroadcastPhase = sim.phase;
        room.lastBroadcastRound = sim.round;
        room.lastBroadcastTick = sim.tick;
        const snap = buildSnapshot(room, needFull);
        if (snap) broadcastRoom(room, { type: 'game:state', state: snap });
      }
    }
  }, 16);
  simTimer.unref();

  const handleUpgrade = (
    req: http.IncomingMessage,
    socket: import('stream').Duplex,
    head: Buffer
  ): void => {
    if (!serverRunning) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  };

  app.post('/api/arena/balance/reload', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const authResult = await verifyAdminRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const reloaded = await reloadBalanceFromFirestore();
    res.json({
      ok: true,
      reloaded,
      updatedAtMs: balanceLoadedAtMs,
    });
  });

  app.post('/api/arena/server/stop', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const authResult = await verifyAdminRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    if (serverRunning) {
      serverRunning = false;
      stoppedAtMs = Date.now();
      shutdownWsClientsAndRooms(
        1001,
        'Server stopped by admin',
        '対戦サーバーが管理者により停止されました。'
      );
    }
    res.json({
      ok: true,
      running: false,
      status: 'stopped',
      stoppedAtMs,
    });
  });

  app.post('/api/arena/server/start', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const authResult = await verifyAdminRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    const wasStopped = !serverRunning;
    if (wasStopped) {
      serverRunning = true;
      startedAtMs = Date.now();
      stoppedAtMs = null;
      lastTickAt = startedAtMs;
      accumulator = 0;
    }
    const balanceReloaded = await reloadBalanceFromFirestore();
    res.json({
      ok: true,
      running: true,
      status: 'running',
      startedAtMs,
      balanceReloaded,
    });
  });

  app.post('/api/arena/server/restart', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const authResult = await verifyAdminRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ ok: false, error: authResult.error });
      return;
    }
    shutdownWsClientsAndRooms(
      1012,
      'Server restarting',
      '対戦サーバーを再起動しています。数秒後に再接続してください。'
    );
    serverRunning = true;
    startedAtMs = Date.now();
    stoppedAtMs = null;
    lastTickAt = startedAtMs;
    accumulator = 0;
    restartCount += 1;
    const balanceReloaded = await reloadBalanceFromFirestore();
    res.json({
      ok: true,
      running: true,
      status: 'running',
      startedAtMs,
      restartCount,
      balanceReloaded,
    });
  });

  app.get('/api/arena/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const roomList = serverRunning
      ? Array.from(rooms.values()).map((r) => ({
          code: r.code,
          title: r.title,
          mode: r.mode,
          isPublic: r.isPublic,
          status: r.status,
          fighterCount: r.players.filter((p) => p.role === 'player').length,
          cpuCount: r.cpus.length,
          spectatorCount: r.players.filter((p) => p.role === 'spectator').length,
          round: r.sim?.round ?? 1,
          phase: r.sim?.phase ?? 'select',
          paused: r.paused,
          wins: r.sim ? ([r.sim.wins[0], r.sim.wins[1]] as [number, number]) : ([0, 0] as [number, number]),
        }))
      : [];

    const mem = process.memoryUsage();
    res.json({
      ok: true,
      running: serverRunning,
      status: serverRunning ? 'running' : 'stopped',
      startedAtMs,
      stoppedAtMs,
      uptimeSec: serverRunning ? Math.floor((Date.now() - startedAtMs) / 1000) : 0,
      restartCount,
      tickRateHz: 60,
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      onlineClients: getExactOnlineCount(),
      queueCount: serverRunning ? queue.length : 0,
      roomCount: serverRunning ? rooms.size : 0,
      publicRoomCount: roomList.filter((r) => r.isPublic && r.mode === 'private').length,
      balanceLoadedAtMs,
      rooms: roomList,
    });
  });

  app.get('/api/arena/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    if (!serverRunning) {
      res.status(503).json({
        ok: false,
        running: false,
        status: 'stopped',
        online: 0,
        queue: 0,
        rooms: 0,
        uptimeSec: 0,
        ts: Date.now(),
      });
      return;
    }
    res.json({
      ok: true,
      running: true,
      status: 'running',
      online: getExactOnlineCount(),
      queue: queue.length,
      rooms: rooms.size,
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
      ts: Date.now(),
    });
  });

  return { handleUpgrade };
}
