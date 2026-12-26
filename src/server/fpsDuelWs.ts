import crypto from 'crypto';
import type express from 'express';
import type http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { SOLIDS } from '../games/fps-duel/shared/layout.ts';
import {
  createIdleCommand,
  normalizeRoomCode,
  sanitizeCommand,
  sanitizeRoundsToWin,
  type ServerMessage,
} from '../games/fps-duel/shared/protocol.ts';
import {
  createState,
  step,
  TICK,
  type GameState,
  type PlayerCommand,
} from '../games/fps-duel/shared/sim.ts';

export interface FpsDuelServerHandle {
  handleUpgrade: (req: http.IncomingMessage, socket: import('stream').Duplex, head: Buffer) => void;
  getStats: () => {
    rooms: number;
    waitingRooms: number;
    activeMatches: number;
    connections: number;
    uptimeSec: number;
  };
  close: () => void;
}

interface ClientMeta {
  ws: WebSocket;
  roomCode: string | null;
  playerId: 0 | 1 | null;
  alive: boolean;
  rateWindowStart: number;
  inputCount: number;
  ctrlCount: number;
}

interface Room {
  code: string;
  roundsToWin: number;
  isQuickMatch: boolean;
  state: GameState;
  clients: [ClientMeta | null, ClientMeta | null];
  cmds: [PlayerCommand, PlayerCommand];
  pendingSwitch: [string | undefined, string | undefined];
  rematchReady: Set<0 | 1>;
  createdAt: number;
  started: boolean;
  lastBroadcastTick: number;
  timer: ReturnType<typeof setInterval> | null;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WAITING_ROOM_TTL_MS = 15 * 60 * 1000;
const MAX_PAYLOAD_BYTES = 2048;

function generateRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 32; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

function send(ws: WebSocket | null | undefined, msg: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // ignore transient send errors
  }
}

function parseOriginList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function attachFpsDuelServer(app: express.Express): FpsDuelServerHandle {
  const startedAtMs = Date.now();
  const allowedOrigins = parseOriginList(process.env.FPS_ALLOWED_ORIGINS || process.env.ALLOWED_ORIGINS);
  const maxRoomsEnv = Number(process.env.FPS_MAX_ROOMS || process.env.MAX_ROOMS);
  const maxRooms = Number.isInteger(maxRoomsEnv) && maxRoomsEnv > 0 ? maxRoomsEnv : 100;
  const defaultRounds = sanitizeRoundsToWin(process.env.FPS_ROUNDS_TO_WIN_DEFAULT, 5);

  const rooms = new Map<string, Room>();
  const clients = new Set<ClientMeta>();

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  function isOriginAllowed(origin: string | undefined): boolean {
    if (allowedOrigins.length === 0) return true;
    return Boolean(origin && allowedOrigins.includes(origin));
  }

  function getStats() {
    let waitingRooms = 0;
    let activeMatches = 0;
    for (const r of rooms.values()) {
      if (r.started) activeMatches++;
      else waitingRooms++;
    }
    return {
      rooms: rooms.size,
      waitingRooms,
      activeMatches,
      connections: clients.size,
      uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
    };
  }

  function stopRoomTimer(room: Room): void {
    if (room.timer) {
      clearInterval(room.timer);
      room.timer = null;
    }
  }

  function destroyRoom(code: string): void {
    const room = rooms.get(code);
    if (!room) return;
    stopRoomTimer(room);
    for (const c of room.clients) {
      if (c) {
        c.roomCode = null;
        c.playerId = null;
      }
    }
    rooms.delete(code);
  }

  function leaveRoom(meta: ClientMeta, notifyOpponent: boolean): void {
    const code = meta.roomCode;
    const pid = meta.playerId;
    if (!code || pid === null) return;
    const room = rooms.get(code);
    meta.roomCode = null;
    meta.playerId = null;
    if (!room) return;

    room.clients[pid] = null;
    const other = room.clients[1 - pid];
    if (other && notifyOpponent) {
      send(other.ws, { type: 'opponentLeft', reason: '相手が退出または切断しました' });
    }
    if (room.started) {
      destroyRoom(code);
    } else if (!room.clients[0] && !room.clients[1]) {
      destroyRoom(code);
    }
  }

  function broadcastRoom(room: Room, msg: ServerMessage): void {
    send(room.clients[0]?.ws, msg);
    send(room.clients[1]?.ws, msg);
  }

  function startRoomLoop(room: Room): void {
    stopRoomTimer(room);
    room.started = true;
    room.lastBroadcastTick = room.state.tick;
    broadcastRoom(room, { type: 'state', state: room.state, events: [] });

    room.timer = setInterval(() => {
      if (!room.clients[0] || !room.clients[1]) {
        stopRoomTimer(room);
        return;
      }
      const c0: PlayerCommand = { ...room.cmds[0], switchWeapon: room.pendingSwitch[0] };
      const c1: PlayerCommand = { ...room.cmds[1], switchWeapon: room.pendingSwitch[1] };
      room.pendingSwitch[0] = undefined;
      room.pendingSwitch[1] = undefined;

      const events = step(room.state, [c0, c1], SOLIDS, TICK);
      const shouldBroadcast = events.length > 0 || room.state.tick - room.lastBroadcastTick >= 2;
      if (shouldBroadcast) {
        room.lastBroadcastTick = room.state.tick;
        broadcastRoom(room, { type: 'state', state: room.state, events });
      }
    }, Math.round(TICK * 1000));
    room.timer.unref?.();
  }

  function createRoom(meta: ClientMeta, roundsToWin: number, isQuickMatch: boolean): Room | null {
    if (rooms.size >= maxRooms) {
      send(meta.ws, {
        type: 'error',
        code: 'server_full',
        message: 'サーバーのルーム上限に達しています。しばらくしてお試しください。',
      });
      return null;
    }
    leaveRoom(meta, true);
    const code = generateRoomCode(new Set(rooms.keys()));
    const state = createState(roundsToWin);
    const room: Room = {
      code,
      roundsToWin,
      isQuickMatch,
      state,
      clients: [meta, null],
      cmds: [createIdleCommand(state.players[0].yaw), createIdleCommand(state.players[1].yaw)],
      pendingSwitch: [undefined, undefined],
      rematchReady: new Set(),
      createdAt: Date.now(),
      started: false,
      lastBroadcastTick: 0,
      timer: null,
    };
    rooms.set(code, room);
    meta.roomCode = code;
    meta.playerId = 0;
    send(meta.ws, { type: 'waiting', roomCode: code, playerId: 0, roundsToWin });
    return room;
  }

  function joinRoom(meta: ClientMeta, room: Room): void {
    leaveRoom(meta, true);
    room.clients[1] = meta;
    meta.roomCode = room.code;
    meta.playerId = 1;
    room.state = createState(room.roundsToWin);
    room.cmds = [
      createIdleCommand(room.state.players[0].yaw),
      createIdleCommand(room.state.players[1].yaw),
    ];
    room.pendingSwitch = [undefined, undefined];
    room.rematchReady.clear();

    send(room.clients[0]?.ws, {
      type: 'matched',
      roomCode: room.code,
      playerId: 0,
      state: room.state,
    });
    send(meta.ws, {
      type: 'matched',
      roomCode: room.code,
      playerId: 1,
      state: room.state,
    });
    startRoomLoop(room);
  }

  const heartbeat = setInterval(() => {
    const now = Date.now();
    for (const c of clients) {
      if (!c.alive) {
        try {
          c.ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      c.alive = false;
      try {
        c.ws.ping();
      } catch {
        try {
          c.ws.terminate();
        } catch {
          // ignore
        }
      }
    }
    for (const [code, room] of rooms.entries()) {
      if (!room.started && now - room.createdAt > WAITING_ROOM_TTL_MS) {
        broadcastRoom(room, {
          type: 'error',
          code: 'room_expired',
          message: '待機時間が長すぎたためルームを閉じました。',
        });
        destroyRoom(code);
      }
    }
  }, 15_000);
  heartbeat.unref?.();

  wss.on('connection', (ws) => {
    const meta: ClientMeta = {
      ws,
      roomCode: null,
      playerId: null,
      alive: true,
      rateWindowStart: Date.now(),
      inputCount: 0,
      ctrlCount: 0,
    };
    clients.add(meta);

    ws.on('pong', () => {
      meta.alive = true;
    });

    ws.on('message', (data) => {
      const now = Date.now();
      if (now - meta.rateWindowStart >= 1000) {
        meta.rateWindowStart = now;
        meta.inputCount = 0;
        meta.ctrlCount = 0;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(String(data));
      } catch {
        send(ws, { type: 'error', code: 'bad_json', message: '不正なメッセージ形式です。' });
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      const msg = parsed as Record<string, unknown>;
      const type = msg.type;

      if (type === 'input') {
        meta.inputCount++;
        if (meta.inputCount > 140) return;
        if (!meta.roomCode || meta.playerId === null) return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.started) return;
        const sanitized = sanitizeCommand(msg.cmd, room.state.players[meta.playerId].yaw);
        room.cmds[meta.playerId] = sanitized;
        if (sanitized.switchWeapon) {
          room.pendingSwitch[meta.playerId] = sanitized.switchWeapon;
        }
        return;
      }

      meta.ctrlCount++;
      if (meta.ctrlCount > 15) {
        send(ws, { type: 'error', code: 'rate_limit', message: '操作が多すぎます。' });
        return;
      }

      if (type === 'ping') {
        const ts = typeof msg.ts === 'number' && Number.isFinite(msg.ts) ? msg.ts : Date.now();
        send(ws, { type: 'pong', ts });
        return;
      }

      if (type === 'create') {
        const rounds = sanitizeRoundsToWin(msg.roundsToWin, defaultRounds);
        createRoom(meta, rounds, false);
        return;
      }

      if (type === 'quickMatch') {
        const rounds = sanitizeRoundsToWin(msg.roundsToWin, defaultRounds);
        // Only match against rooms waiting via quickMatch (keep private code rooms private)
        for (const room of rooms.values()) {
          if (
            !room.started &&
            room.isQuickMatch &&
            room.clients[0] &&
            !room.clients[1] &&
            room.clients[0] !== meta
          ) {
            joinRoom(meta, room);
            return;
          }
        }
        createRoom(meta, rounds, true);
        return;
      }

      if (type === 'join') {
        const code = normalizeRoomCode(msg.roomCode);
        if (!code) {
          send(ws, { type: 'error', code: 'bad_code', message: 'ルームコードの形式が正しくありません。' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'error', code: 'room_not_found', message: 'ルームが見つかりません。' });
          return;
        }
        if (room.started || room.clients[1]) {
          send(ws, { type: 'error', code: 'room_full', message: 'このルームはすでに満員です。' });
          return;
        }
        if (room.clients[0] === meta) return;
        joinRoom(meta, room);
        return;
      }

      if (type === 'rematch') {
        if (!meta.roomCode || meta.playerId === null) return;
        const room = rooms.get(meta.roomCode);
        if (!room || !room.started) return;
        room.rematchReady.add(meta.playerId);
        if (room.rematchReady.size >= 2) {
          room.rematchReady.clear();
          room.state = createState(room.roundsToWin);
          room.cmds = [
            createIdleCommand(room.state.players[0].yaw),
            createIdleCommand(room.state.players[1].yaw),
          ];
          room.pendingSwitch = [undefined, undefined];
          room.lastBroadcastTick = room.state.tick;
          const p0 = room.state.players[0];
          broadcastRoom(room, {
            type: 'state',
            state: room.state,
            events: [
              {
                type: 'roundStart',
                round: room.state.round,
                sideSwapped: room.state.sideSwapped,
                weapon: p0.weapon,
                maxShield: p0.maxShield,
                grenades: p0.grenades,
              },
            ],
          });
        } else {
          broadcastRoom(room, { type: 'rematchStatus', ready: Array.from(room.rematchReady) });
        }
        return;
      }

      if (type === 'leave') {
        leaveRoom(meta, true);
      }
    });

    const cleanup = () => {
      clients.delete(meta);
      leaveRoom(meta, true);
    };
    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  app.use('/api/fps', (req, res, next) => {
    const reqOrigin = req.headers.origin;
    if (reqOrigin && isOriginAllowed(reqOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Vary', 'Origin');
    } else if (!reqOrigin && allowedOrigins.length === 0) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/fps/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.json({ ok: true, service: 'fps-duel-ws', ...getStats(), ts: Date.now() });
  });

  app.get('/api/fps/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      service: 'fps-duel-ws',
      tickRateHz: Math.round(1 / TICK),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      maxRooms,
      ...getStats(),
    });
  });

  return {
    handleUpgrade(req, socket, head) {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (!isOriginAllowed(origin)) {
        socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    },
    getStats,
    close() {
      clearInterval(heartbeat);
      for (const code of Array.from(rooms.keys())) {
        destroyRoom(code);
      }
      for (const c of clients) {
        try {
          c.ws.close();
        } catch {
          // ignore
        }
      }
      wss.close();
    },
  };
}
