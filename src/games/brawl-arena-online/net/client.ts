import { resolveArenaWsUrl } from '../../../lib/arenaEndpoint';
import type { ArenaBalanceConfig } from '../shared/balance';
import type { ArenaRoomSettings } from '../shared/rules';
import type { CpuDifficulty, PlayerInput, SimEvent, SimState } from '../shared/sim';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderIndex: number | null;
  text: string;
  kind: 'user' | 'system';
  ts: number;
}

export interface PublicRoomSummary {
  code: string;
  title: string;
  hostName: string;
  count: number;
  fighterCount?: number;
  maxFighters?: number;
  spectatorCount?: number;
  status: 'select' | 'playing' | 'finished';
  rules?: ArenaRoomSettings;
}

export interface RoomPlayerInfo {
  id: string;
  name: string;
  role: 'player' | 'spectator';
  playerIndex: number | null;
  pack: number;
  ready: boolean;
  rematchVote: boolean;
}

export interface CpuSlotInfo {
  playerIndex: number;
  name: string;
  pack: number;
  difficulty: CpuDifficulty;
}

export interface RoomInfo {
  code: string;
  title: string;
  isPublic: boolean;
  mode: 'quick' | 'private';
  status: 'select' | 'playing' | 'finished';
  hostId?: string;
  selectDeadline: number | null;
  rules: ArenaRoomSettings;
  chat: ChatMessage[];
  players: RoomPlayerInfo[];
  cpus?: CpuSlotInfo[];
}

export interface LobbyStats {
  online: number;
  queue: number;
  rooms: number;
}

export type ServerSnapshot = Omit<
  SimState,
  | 'seed'
  | 'nextEid'
  | 'ev'
  | 'balance'
  | 'rules'
  | 'crates'
  | 'items'
  | 'shots'
  | 'bombs'
  | 'decoys'
  | 'blackHoles'
  | 'blizzards'
  | 'mines'
  | 'turrets'
> & {
  crates?: SimState['crates'];
  items?: SimState['items'];
  shots?: SimState['shots'];
  bombs?: SimState['bombs'];
  decoys?: SimState['decoys'];
  blackHoles?: SimState['blackHoles'];
  blizzards?: SimState['blizzards'];
  mines?: SimState['mines'];
  turrets?: SimState['turrets'];
  ev?: SimEvent[];
  acks?: number[];
  inactiveSlots?: number[];
  balance?: ArenaBalanceConfig;
  rules?: ArenaRoomSettings;
  full?: boolean;
  paused?: boolean;
  pauseRemainingMs?: number;
};

export type NetEvent =
  | {
      type: 'connected';
      clientId: string;
      stats: LobbyStats;
      publicRooms: PublicRoomSummary[];
      lobbyChat: ChatMessage[];
      balance?: ArenaBalanceConfig;
    }
  | { type: 'disconnected' }
  | { type: 'arena:balance'; balance: ArenaBalanceConfig }
  | { type: 'admin:status'; isAdmin: boolean }
  | { type: 'lobby:stats'; stats: LobbyStats }
  | { type: 'lobby:rooms'; rooms: PublicRoomSummary[] }
  | { type: 'lobby:chat_msg'; message: ChatMessage }
  | { type: 'queue:waiting' }
  | { type: 'queue:left' }
  | {
      type: 'room:joined';
      role: 'player' | 'spectator';
      playerIndex: number | null;
      room: RoomInfo;
    }
  | { type: 'room:update'; room: RoomInfo }
  | { type: 'room:chat_msg'; message: ChatMessage }
  | { type: 'room:left' }
  | { type: 'room:opponent_left'; message: string }
  | { type: 'room:error'; message: string }
  | { type: 'game:state'; state: ServerSnapshot }
  | { type: 'pong'; rtt: number };

type Listener = (ev: NetEvent) => void;

class GameSocketClient {
  private static readonly RECONNECT_DELAYS_MS = [200, 500, 1000, 2000, 4000, 8000];
  private static readonly CONNECT_TIMEOUT_MS = 4000;

  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private welcomeWatchdog: ReturnType<typeof setTimeout> | null = null;
  private welcomeRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeWatchdog: ReturnType<typeof setTimeout> | null = null;
  private resumeRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private livenessTimer: ReturnType<typeof setTimeout> | null = null;
  private intentionallyClosed = false;
  private shouldMaintainConnection = false;
  private reconnectAttempt = 0;
  private connectStartedAt: number | null = null;
  private lastRxAt = 0;
  private lastPingSentAt = 0;
  private reconnectToken: string | null = null;
  private inRoom = false;
  private queueArgs: { name: string; pack: number } | null = null;
  private pendingResume: { clientId: string; reconnectToken: string } | null = null;
  private fallbackWelcomeData: Record<string, unknown> | null = null;
  private lastConnectedEvent: Extract<NetEvent, { type: 'connected' }> | null = null;
  private lastGameState: ServerSnapshot | null = null;
  private authToken: string | null = null;
  public clientId: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleActiveResume);
      window.addEventListener('focus', this.handleActiveResume);
      window.addEventListener('pageshow', this.handlePageShow);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleActiveResume);
    }
  }

  private handlePageShow = (ev: PageTransitionEvent): void => {
    if (!this.shouldMaintainConnection || this.intentionallyClosed) return;
    if (ev.persisted) {
      this.forceReconnectImmediate();
      return;
    }
    this.handleActiveResume();
  };

  private handleActiveResume = (): void => {
    if (!this.shouldMaintainConnection || this.intentionallyClosed) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    if (!this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING) {
      this.reconnectAttempt = 0;
      this.connect();
      return;
    }

    if (this.ws.readyState === WebSocket.CONNECTING) {
      if (this.connectStartedAt !== null && Date.now() - this.connectStartedAt >= 900) {
        this.forceReconnectImmediate();
      }
      return;
    }

    const ws = this.ws;
    const probeStartedAt = Date.now();
    this.lastPingSentAt = probeStartedAt;
    this.send({ type: 'ping', t: probeStartedAt });
    if (!this.lastConnectedEvent && !this.pendingResume) {
      this.send({ type: 'lobby:sync' });
    }
    if (!this.livenessTimer) {
      this.livenessTimer = setTimeout(() => {
        this.livenessTimer = null;
        if (
          this.ws === ws &&
          this.shouldMaintainConnection &&
          !this.intentionallyClosed &&
          this.lastRxAt < probeStartedAt
        ) {
          this.forceReconnectImmediate();
        }
      }, 900);
    }
  };

  private clearTimers(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.welcomeWatchdog) {
      clearTimeout(this.welcomeWatchdog);
      this.welcomeWatchdog = null;
    }
    if (this.welcomeRetryTimer) {
      clearTimeout(this.welcomeRetryTimer);
      this.welcomeRetryTimer = null;
    }
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.resumeWatchdog) {
      clearTimeout(this.resumeWatchdog);
      this.resumeWatchdog = null;
    }
    if (this.resumeRetryTimer) {
      clearTimeout(this.resumeRetryTimer);
      this.resumeRetryTimer = null;
    }
    if (this.livenessTimer) {
      clearTimeout(this.livenessTimer);
      this.livenessTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.intentionallyClosed || this.reconnectTimer) return;
    const idx = Math.min(
      this.reconnectAttempt,
      GameSocketClient.RECONNECT_DELAYS_MS.length - 1
    );
    const delay =
      this.inRoom && this.reconnectAttempt === 0
        ? 50
        : GameSocketClient.RECONNECT_DELAYS_MS[idx];
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private forceReconnectImmediate(): void {
    if (!this.shouldMaintainConnection || this.intentionallyClosed) return;
    this.clearTimers();
    this.connectStartedAt = null;
    this.lastConnectedEvent = null;
    this.lastGameState = null;
    this.pendingResume = null;
    this.fallbackWelcomeData = null;
    this.reconnectAttempt = 0;
    const oldWs = this.ws;
    this.ws = null;
    if (oldWs) {
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      try {
        oldWs.close();
      } catch {
        // ignore
      }
    }
    if (!this.inRoom) {
      this.clientId = null;
      this.reconnectToken = null;
    } else {
      this.emit({ type: 'disconnected' });
    }
    this.connect();
  }

  private applyWelcome(data: Record<string, unknown>): void {
    this.clientId = typeof data.clientId === 'string' ? data.clientId : null;
    this.reconnectToken = typeof data.reconnectToken === 'string' ? data.reconnectToken : null;
    const connectedEv: Extract<NetEvent, { type: 'connected' }> = {
      type: 'connected',
      clientId: this.clientId ?? '',
      stats: {
        online: typeof data.online === 'number' ? data.online : 1,
        queue: typeof data.queue === 'number' ? data.queue : 0,
        rooms: typeof data.rooms === 'number' ? data.rooms : 0,
      },
      publicRooms: Array.isArray(data.publicRooms) ? (data.publicRooms as PublicRoomSummary[]) : [],
      lobbyChat: Array.isArray(data.lobbyChat) ? (data.lobbyChat as ChatMessage[]) : [],
      balance:
        data.balance && typeof data.balance === 'object'
          ? (data.balance as ArenaBalanceConfig)
          : undefined,
    };
    this.lastConnectedEvent = connectedEv;
    this.emit(connectedEv);

    if (this.authToken) {
      this.send({ type: 'auth:admin', idToken: this.authToken });
    }

    if (!this.inRoom && this.queueArgs) {
      this.send({ type: 'queue:join', name: this.queueArgs.name, pack: this.queueArgs.pack });
    }
  }

  public connect(): void {
    this.intentionallyClosed = false;
    this.shouldMaintainConnection = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        if (this.lastConnectedEvent) {
          this.emit(this.lastConnectedEvent);
        } else {
          this.send({ type: 'lobby:sync' });
        }
        return;
      }
      if (this.ws.readyState === WebSocket.CONNECTING) {
        return;
      }
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
    }

    const url = resolveArenaWsUrl();
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.ws = null;
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.connectStartedAt = Date.now();
    this.lastConnectedEvent = null;

    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
    }
    this.connectTimeoutTimer = setTimeout(() => {
      this.connectTimeoutTimer = null;
      if (this.ws === ws && ws.readyState !== WebSocket.OPEN) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        if (this.ws === ws) {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          this.ws = null;
          this.clearTimers();
          this.connectStartedAt = null;
          this.emit({ type: 'disconnected' });
          this.scheduleReconnect();
        }
      }
    }, GameSocketClient.CONNECT_TIMEOUT_MS);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      if (this.connectTimeoutTimer) {
        clearTimeout(this.connectTimeoutTimer);
        this.connectTimeoutTimer = null;
      }
      this.reconnectAttempt = 0;
      const now = Date.now();
      this.lastRxAt = now;
      this.lastPingSentAt = now;

      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        const tickNow = Date.now();
        const staleLimit = this.inRoom ? 3500 : 7000;
        if (this.lastRxAt > 0 && tickNow - this.lastRxAt >= staleLimit) {
          this.forceReconnectImmediate();
          return;
        }
        const pingPeriod = this.inRoom ? 2000 : 3000;
        if (tickNow - this.lastPingSentAt >= pingPeriod) {
          this.lastPingSentAt = tickNow;
          this.send({ type: 'ping', t: tickNow });
        }
      }, 1500);
      this.send({ type: 'ping', t: now });

      if (this.inRoom && this.clientId && this.reconnectToken) {
        const resumeClientId = this.clientId;
        const resumeToken = this.reconnectToken;
        this.pendingResume = {
          clientId: resumeClientId,
          reconnectToken: resumeToken,
        };
        this.fallbackWelcomeData = null;
        this.send({
          type: 'session:resume',
          clientId: resumeClientId,
          reconnectToken: resumeToken,
        });
        if (this.resumeRetryTimer) clearTimeout(this.resumeRetryTimer);
        this.resumeRetryTimer = setTimeout(() => {
          this.resumeRetryTimer = null;
          if (this.ws === ws && this.pendingResume && ws.readyState === WebSocket.OPEN) {
            this.send({
              type: 'session:resume',
              clientId: resumeClientId,
              reconnectToken: resumeToken,
            });
          }
        }, 700);
        if (this.resumeWatchdog) clearTimeout(this.resumeWatchdog);
        this.resumeWatchdog = setTimeout(() => {
          this.resumeWatchdog = null;
          if (this.ws === ws && this.pendingResume) {
            if (this.fallbackWelcomeData) {
              this.pendingResume = null;
              this.inRoom = false;
              const welcomeData = this.fallbackWelcomeData;
              this.fallbackWelcomeData = null;
              this.applyWelcome(welcomeData);
              this.emit({ type: 'room:left' });
            } else {
              this.forceReconnectImmediate();
            }
          }
        }, 2200);
      } else {
        this.pendingResume = null;
        this.fallbackWelcomeData = null;
      }

      if (this.welcomeWatchdog) clearTimeout(this.welcomeWatchdog);
      this.welcomeWatchdog = setTimeout(() => {
        if (
          this.ws === ws &&
          ws.readyState === WebSocket.OPEN &&
          !this.lastConnectedEvent &&
          !this.pendingResume
        ) {
          this.send({ type: 'lobby:sync' });
          if (this.welcomeRetryTimer) clearTimeout(this.welcomeRetryTimer);
          this.welcomeRetryTimer = setTimeout(() => {
            this.welcomeRetryTimer = null;
            if (
              this.ws === ws &&
              !this.lastConnectedEvent &&
              !this.pendingResume
            ) {
              this.forceReconnectImmediate();
            }
          }, 2500);
        }
      }, 900);
    };

    ws.onmessage = (msg) => {
      if (this.ws !== ws) return;
      this.lastRxAt = Date.now();
      if (this.livenessTimer) {
        clearTimeout(this.livenessTimer);
        this.livenessTimer = null;
      }
      try {
        const data = JSON.parse(msg.data as string);
        if (!data || typeof data.type !== 'string') return;

        if (data.type === 'welcome') {
          if (this.welcomeWatchdog) {
            clearTimeout(this.welcomeWatchdog);
            this.welcomeWatchdog = null;
          }
          if (this.welcomeRetryTimer) {
            clearTimeout(this.welcomeRetryTimer);
            this.welcomeRetryTimer = null;
          }
          if (this.pendingResume) {
            if (data.clientId === this.pendingResume.clientId) {
              this.pendingResume = null;
              this.fallbackWelcomeData = null;
              if (this.resumeRetryTimer) {
                clearTimeout(this.resumeRetryTimer);
                this.resumeRetryTimer = null;
              }
              if (this.resumeWatchdog) {
                clearTimeout(this.resumeWatchdog);
                this.resumeWatchdog = null;
              }
              this.applyWelcome(data);
            } else {
              this.fallbackWelcomeData = data;
            }
            return;
          }
          this.applyWelcome(data);
        } else if (data.type === 'session:resume_failed') {
          this.pendingResume = null;
          this.inRoom = false;
          if (this.resumeRetryTimer) {
            clearTimeout(this.resumeRetryTimer);
            this.resumeRetryTimer = null;
          }
          if (this.resumeWatchdog) {
            clearTimeout(this.resumeWatchdog);
            this.resumeWatchdog = null;
          }
          if (this.fallbackWelcomeData) {
            const welcomeData = this.fallbackWelcomeData;
            this.fallbackWelcomeData = null;
            this.applyWelcome(welcomeData);
          } else {
            this.send({ type: 'lobby:sync' });
          }
          this.emit({ type: 'room:left' });
        } else if (data.type === 'arena:balance' && data.balance && typeof data.balance === 'object') {
          this.emit({ type: 'arena:balance', balance: data.balance });
        } else if (data.type === 'admin:status') {
          this.emit({ type: 'admin:status', isAdmin: Boolean(data.isAdmin) });
        } else if (data.type === 'lobby:stats') {
          this.emit({
            type: 'lobby:stats',
            stats: { online: data.online ?? 1, queue: data.queue ?? 0, rooms: data.rooms ?? 0 },
          });
        } else if (data.type === 'lobby:rooms') {
          this.emit({
            type: 'lobby:rooms',
            rooms: Array.isArray(data.rooms) ? data.rooms : [],
          });
        } else if (data.type === 'lobby:chat_msg') {
          this.emit({ type: 'lobby:chat_msg', message: data.message });
        } else if (data.type === 'pong' && typeof data.t === 'number') {
          this.emit({ type: 'pong', rtt: Math.max(0, Date.now() - data.t) });
        } else if (data.type === 'queue:waiting') {
          this.emit({ type: 'queue:waiting' });
        } else if (data.type === 'queue:left') {
          this.queueArgs = null;
          this.emit({ type: 'queue:left' });
        } else if (data.type === 'room:joined') {
          this.inRoom = true;
          this.queueArgs = null;
          this.lastGameState = null;
          this.emit({
            type: 'room:joined',
            role: data.role === 'spectator' ? 'spectator' : 'player',
            playerIndex: typeof data.playerIndex === 'number' ? data.playerIndex : null,
            room: data.room,
          });
        } else if (data.type === 'room:update') {
          this.inRoom = true;
          this.queueArgs = null;
          if (data.room?.status === 'select') {
            this.lastGameState = null;
          }
          this.emit({ type: 'room:update', room: data.room });
        } else if (data.type === 'room:chat_msg') {
          this.emit({ type: 'room:chat_msg', message: data.message });
        } else if (data.type === 'room:left') {
          this.inRoom = false;
          this.lastGameState = null;
          this.emit({ type: 'room:left' });
        } else if (data.type === 'room:opponent_left') {
          this.inRoom = false;
          this.lastGameState = null;
          this.emit({ type: 'room:opponent_left', message: data.message });
        } else if (data.type === 'room:error') {
          this.emit({ type: 'room:error', message: data.message });
        } else if (data.type === 'game:state') {
          this.lastGameState = data.state;
          this.emit({ type: 'game:state', state: data.state });
        }
      } catch {
        // ignore malformed packet
      }
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.clearTimers();
      this.ws = null;
      this.connectStartedAt = null;
      this.lastConnectedEvent = null;
      this.lastGameState = null;
      this.pendingResume = null;
      this.fallbackWelcomeData = null;
      if (this.intentionallyClosed || !this.inRoom) {
        this.clientId = null;
        this.reconnectToken = null;
        this.inRoom = false;
      }
      this.emit({ type: 'disconnected' });
      if (!this.intentionallyClosed) {
        this.scheduleReconnect();
      }
    };
  }

  public disconnect(): void {
    this.intentionallyClosed = true;
    this.shouldMaintainConnection = false;
    this.reconnectAttempt = 0;
    this.connectStartedAt = null;
    this.lastRxAt = 0;
    this.clearTimers();
    this.lastConnectedEvent = null;
    this.lastGameState = null;
    this.inRoom = false;
    this.queueArgs = null;
    this.pendingResume = null;
    this.fallbackWelcomeData = null;
    this.clientId = null;
    this.reconnectToken = null;
    const oldWs = this.ws;
    this.ws = null;
    if (oldWs) {
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      try {
        oldWs.close();
      } catch {
        // ignore
      }
    }
  }

  public reconnectNow(): void {
    this.disconnect();
    this.emit({ type: 'disconnected' });
    this.connect();
  }

  public retryConnect(): void {
    if (this.inRoom) {
      this.forceReconnectImmediate();
      return;
    }
    this.reconnectNow();
  }

  public getLatestSnapshot(): ServerSnapshot | null {
    return this.lastGameState;
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.lastConnectedEvent) {
      fn(this.lastConnectedEvent);
    }
    return () => this.listeners.delete(fn);
  }

  private emit(ev: NetEvent): void {
    for (const fn of this.listeners) fn(ev);
  }

  public send(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore send errors
      }
    }
  }

  public setAuthToken(token: string | null): void {
    this.authToken = token;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'auth:admin', idToken: token });
    }
  }

  public joinQueue(name: string, pack: number): void {
    this.queueArgs = { name, pack };
    this.send({ type: 'queue:join', name, pack });
  }

  public leaveQueue(): void {
    this.queueArgs = null;
    this.send({ type: 'queue:leave' });
  }

  public createRoom(
    name: string,
    pack: number,
    roomName?: string,
    isPublic = true,
    rules?: ArenaRoomSettings
  ): void {
    this.queueArgs = null;
    this.send({ type: 'room:create', name, pack, roomName, isPublic, rules });
  }

  public updateRoomRules(rules: ArenaRoomSettings): void {
    this.send({ type: 'room:updateRules', rules });
  }

  public joinRoom(code: string, name: string, pack: number, asSpectator = false): void {
    this.queueArgs = null;
    this.send({ type: 'room:join', code, name, pack, asSpectator });
  }

  public setRoomRole(role: 'player' | 'spectator', team?: 0 | 1): void {
    this.send({ type: 'room:setRole', role, ...(team !== undefined ? { team } : {}) });
  }

  public leaveRoom(): void {
    this.inRoom = false;
    this.queueArgs = null;
    this.send({ type: 'room:leave' });
  }

  public sendRoomChat(text: string): void {
    this.send({ type: 'room:chat', text });
  }

  public sendLobbyChat(text: string, name: string): void {
    this.send({ type: 'lobby:chat', text, name });
  }

  public selectPack(pack: number): void {
    this.send({ type: 'room:selectPack', pack });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'room:ready', ready });
  }

  public addCpu(slotIndex: number, pack?: number, difficulty: CpuDifficulty = 'normal'): void {
    this.send({ type: 'room:addCpu', slotIndex, pack, difficulty });
  }

  public removeCpu(slotIndex: number): void {
    this.send({ type: 'room:removeCpu', slotIndex });
  }

  public updateCpu(slotIndex: number, patch: { pack?: number; difficulty?: CpuDifficulty }): void {
    this.send({ type: 'room:updateCpu', slotIndex, ...patch });
  }

  public startMatch(): void {
    this.send({ type: 'room:startMatch' });
  }

  public voteRematch(): void {
    this.send({ type: 'room:rematch' });
  }

  public sendInput(input: PlayerInput, seq?: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.ws.bufferedAmount > 16384) return;
    this.send({ type: 'game:input', input, ...(seq !== undefined ? { seq } : {}) });
  }
}

export const gameNet = new GameSocketClient();
