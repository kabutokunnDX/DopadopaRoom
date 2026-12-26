// ローカル対戦(LocalMatch) / オンライン対戦(OnlineMatch)の共通インターフェース
import {
  createState,
  step,
  rayBox,
  TICK,
  type GameState,
  type PlayerCommand,
  type SimEvent,
} from '../shared/sim';
import type { SolidAABB } from '../shared/layout';
import type { Vec3Tuple } from '../shared/weapons';

const W = 30;
const H = 46; // ボット用の1mグリッド

export interface MatchSession {
  localId: 0 | 1;
  isOnline: boolean;
  roomCode: string | null;
  pingMs: number | null;
  rematchReady: number[];
  state: GameState;
  setRoundsToWin: (rounds: number) => void;
  reset: (roundsToWin?: number) => void;
  update: (cmd: PlayerCommand) => SimEvent[];
  dispose?: () => void;
}

export function validateWsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'ws:' && parsed.protocol !== 'wss:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export class LocalMatch implements MatchSession {
  localId: 0 | 1 = 0;
  isOnline = false;
  roomCode: string | null = null;
  pingMs: number | null = null;
  rematchReady: number[] = [];
  seen = 0;
  solids: SolidAABB[];
  state: GameState;
  open: boolean[];
  field: number[] | null = null;
  roundsToWin: number;

  constructor(solids: SolidAABB[], roundsToWin = 5) {
    this.solids = solids;
    this.roundsToWin = roundsToWin;
    this.state = createState(roundsToWin);
    this.open = Array.from({ length: W * H }, (_, i) => {
      const x = (i % W) - 14.5;
      const z = Math.floor(i / W) - 22.5;
      return !solids.some(
        (s) =>
          s.max[1] > 0.4 &&
          x + 0.4 > s.min[0] &&
          x - 0.4 < s.max[0] &&
          z + 0.4 > s.min[2] &&
          z - 0.4 < s.max[2],
      );
    });
  }

  setRoundsToWin(rounds: number): void {
    this.roundsToWin = rounds;
    this.state.roundsToWin = rounds;
  }

  reset(roundsToWin?: number): void {
    if (roundsToWin !== undefined) this.roundsToWin = roundsToWin;
    this.state = createState(this.roundsToWin);
    this.seen = 0;
    this.field = null;
  }

  cell(x: number, z: number): number {
    return (
      Math.max(0, Math.min(H - 1, Math.floor(z + 23))) * W +
      Math.max(0, Math.min(W - 1, Math.floor(x + 15)))
    );
  }

  near(i: number): number[] {
    return [i % W > 0 ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W].filter(
      (n) => n >= 0 && n < W * H,
    );
  }

  flood(start: number): number[] {
    const dist = new Array<number>(W * H).fill(1e9);
    const q = [start];
    dist[start] = 0;
    for (let h = 0; h < q.length; h++) {
      for (const n of this.near(q[h])) {
        if (this.open[n] && dist[n] > dist[q[h]] + 1) {
          dist[n] = dist[q[h]] + 1;
          q.push(n);
        }
      }
    }
    return dist;
  }

  update(cmd: PlayerCommand): SimEvent[] {
    const events = step(this.state, [cmd, this.bot()], this.solids);
    if (events.some((e) => e.type === 'roundStart')) {
      this.seen = 0;
      this.field = null;
    }
    return events;
  }

  bot(): PlayerCommand {
    const [a, b] = this.state.players;
    if (this.state.phase !== 'live' || b.hp <= 0) {
      return {
        yaw: b.yaw,
        pitch: 0,
        mx: 0,
        my: 0,
        walk: false,
        jump: false,
        crouch: false,
        reload: false,
        fire: false,
        ads: false,
        grenade: false,
      };
    }

    const t = this.state.tick * TICK;
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    const dist = Math.hypot(dx, dz);
    const o: Vec3Tuple = [b.x, b.y + 1.6, b.z];
    const d: Vec3Tuple = [dx, a.y + 1.2 - o[1], dz];
    const see = a.hp > 0 && this.solids.every((s) => rayBox(o, d, s.min, s.max) > 1);
    this.seen = see && b.hp > 0 ? this.seen + TICK : 0;
    let wx = 0;
    let wz = 0;
    if (!see || dist > 14) {
      if (!this.field || this.state.tick % 20 === 0) {
        this.field = this.flood(this.cell(a.x, a.z));
      }
      const startCell = this.cell(b.x, b.z);
      const next = this.near(startCell).reduce(
        (m, n) => (this.field![n] < this.field![m] ? n : m),
        startCell,
      );
      wx = (next % W) - 14.5 - b.x;
      wz = Math.floor(next / W) - 22.5 - b.z;
      const l = Math.hypot(wx, wz) || 1;
      wx /= l;
      wz /= l;
    }
    const yaw = see
      ? Math.atan2(-dx, -dz) + Math.sin(t * 2.3) * 0.05
      : wx || wz
        ? Math.atan2(-wx, -wz)
        : b.yaw;
    const sn = Math.sin(yaw);
    const cs = Math.cos(yaw);
    return {
      yaw,
      pitch: see ? Math.atan2(d[1], dist) : 0,
      mx: wx * cs - wz * sn + (see ? Math.sin(t * 1.8) : 0),
      my: -wx * sn - wz * cs,
      walk: see,
      jump: false,
      crouch: false,
      reload: false,
      fire: this.seen > 0.45 && this.state.tick % 50 < 2,
      ads: see,
      grenade: false,
    };
  }
}

export interface OnlineMatchCallbacks {
  onWaiting?: (roomCode: string) => void;
  onMatched?: (session: OnlineMatch) => void;
  onOpponentLeft?: (reason: string) => void;
  onError?: (message: string) => void;
  onRematchStatus?: (ready: number[]) => void;
}

interface RemoteServerMessage {
  type: 'waiting' | 'matched' | 'state' | 'rematchStatus' | 'opponentLeft' | 'pong' | 'error';
  roomCode?: string;
  playerId?: 0 | 1;
  state?: GameState;
  events?: SimEvent[];
  ready?: number[];
  reason?: string;
  ts?: number;
  message?: string;
}

export class OnlineMatch implements MatchSession {
  localId: 0 | 1 = 0;
  isOnline = true;
  roomCode: string | null = null;
  pingMs: number | null = null;
  rematchReady: number[] = [];
  state: GameState;

  private ws: WebSocket;
  private eventQueue: SimEvent[] = [];
  private pingTimer: number | null = null;
  private disposed = false;
  private matched = false;
  private callbacks: OnlineMatchCallbacks;
  private remoteTarget: { x: number; y: number; z: number; yaw: number; pitch: number } | null =
    null;

  constructor(url: string, callbacks: OnlineMatchCallbacks = {}) {
    this.callbacks = callbacks;
    this.state = createState(5);
    this.ws = new WebSocket(url);

    this.ws.addEventListener('message', (ev) => {
      let msg: RemoteServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as RemoteServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'waiting' && msg.roomCode) {
        this.roomCode = msg.roomCode;
        this.localId = 0;
        this.callbacks.onWaiting?.(msg.roomCode);
      } else if (msg.type === 'matched' && msg.roomCode && msg.state && msg.playerId !== undefined) {
        this.roomCode = msg.roomCode;
        this.localId = msg.playerId;
        this.state = msg.state;
        this.rematchReady = [];
        this.matched = true;
        this.startPing();
        this.callbacks.onMatched?.(this);
      } else if (msg.type === 'state' && msg.state) {
        const oppId = (1 - this.localId) as 0 | 1;
        const incomingOpp = msg.state.players[oppId];
        this.remoteTarget = {
          x: incomingOpp.x,
          y: incomingOpp.y,
          z: incomingOpp.z,
          yaw: incomingOpp.yaw,
          pitch: incomingOpp.pitch,
        };
        const prevOpp = this.state.players[oppId];
        const snap =
          msg.events?.some((e) => e.type === 'roundStart') ||
          Math.hypot(incomingOpp.x - prevOpp.x, incomingOpp.z - prevOpp.z) > 6;
        const keptX = snap ? incomingOpp.x : prevOpp.x;
        const keptY = snap ? incomingOpp.y : prevOpp.y;
        const keptZ = snap ? incomingOpp.z : prevOpp.z;

        this.state = msg.state;
        this.state.players[oppId].x = keptX;
        this.state.players[oppId].y = keptY;
        this.state.players[oppId].z = keptZ;

        if (msg.events?.length) {
          this.eventQueue.push(...msg.events);
          if (msg.events.some((e) => e.type === 'roundStart')) {
            this.rematchReady = [];
          }
        }
      } else if (msg.type === 'rematchStatus' && Array.isArray(msg.ready)) {
        this.rematchReady = msg.ready;
        this.callbacks.onRematchStatus?.(msg.ready);
      } else if (msg.type === 'pong' && typeof msg.ts === 'number') {
        this.pingMs = Math.max(0, Math.round(performance.now() - msg.ts));
      } else if (msg.type === 'opponentLeft') {
        this.callbacks.onOpponentLeft?.(msg.reason ?? '相手が切断しました');
      } else if (msg.type === 'error') {
        this.callbacks.onError?.(msg.message ?? 'サーバーエラーが発生しました');
      }
    });

    this.ws.addEventListener('error', () => {
      if (!this.disposed) {
        this.callbacks.onError?.('サーバーに接続できませんでした。URLと起動状態を確認してください。');
      }
    });

    this.ws.addEventListener('close', () => {
      this.stopPing();
      if (!this.disposed && this.matched) {
        this.callbacks.onOpponentLeft?.('サーバーとの接続が切断されました');
      }
    });
  }

  private sendJson(payload: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private whenOpen(fn: () => void): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      fn();
    } else if (this.ws.readyState === WebSocket.CONNECTING) {
      this.ws.addEventListener('open', fn, { once: true });
    }
  }

  private startPing(): void {
    this.stopPing();
    const sendPing = () => this.sendJson({ type: 'ping', ts: performance.now() });
    sendPing();
    this.pingTimer = window.setInterval(sendPing, 3000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  createRoom(roundsToWin: number): void {
    this.whenOpen(() => this.sendJson({ type: 'create', roundsToWin }));
  }

  joinRoom(roomCode: string): void {
    this.whenOpen(() => this.sendJson({ type: 'join', roomCode: roomCode.trim().toUpperCase() }));
  }

  quickMatch(roundsToWin: number): void {
    this.whenOpen(() => this.sendJson({ type: 'quickMatch', roundsToWin }));
  }

  setRoundsToWin(_rounds: number): void {
    // オンライン対戦のラウンド数はルーム作成時にサーバーが決定する
  }

  reset(): void {
    this.sendJson({ type: 'rematch' });
  }

  update(cmd: PlayerCommand): SimEvent[] {
    this.sendJson({ type: 'input', cmd });

    // リモート相手の位置を滑らかに補間
    if (this.remoteTarget) {
      const opp = this.state.players[1 - this.localId];
      opp.x += (this.remoteTarget.x - opp.x) * 0.35;
      opp.y += (this.remoteTarget.y - opp.y) * 0.35;
      opp.z += (this.remoteTarget.z - opp.z) * 0.35;
      opp.yaw = this.remoteTarget.yaw;
      opp.pitch = this.remoteTarget.pitch;
    }

    if (this.eventQueue.length === 0) return [];
    const out = this.eventQueue;
    this.eventQueue = [];
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.stopPing();
    try {
      if (this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'leave' }));
      }
      this.ws.close();
    } catch {
      // ignore close errors
    }
  }
}
