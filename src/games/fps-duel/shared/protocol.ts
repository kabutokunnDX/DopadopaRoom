import type { GameState, PlayerCommand, SimEvent } from './sim.ts';

export const ALLOWED_WEAPONS = new Set(['ak47', 'glock19', 'knife']);
export const ALLOWED_ROUNDS = new Set([3, 5, 7]);
export const ROOM_CODE_RE = /^[A-Z0-9]{4,8}$/;

export type ClientMessage =
  | { type: 'create'; roundsToWin?: number }
  | { type: 'join'; roomCode: string }
  | { type: 'quickMatch'; roundsToWin?: number }
  | { type: 'input'; cmd: Partial<PlayerCommand> }
  | { type: 'rematch' }
  | { type: 'leave' }
  | { type: 'ping'; ts: number };

export type ServerMessage =
  | { type: 'waiting'; roomCode: string; playerId: 0; roundsToWin: number }
  | { type: 'matched'; roomCode: string; playerId: 0 | 1; state: GameState }
  | { type: 'state'; state: GameState; events: SimEvent[] }
  | { type: 'rematchStatus'; ready: number[] }
  | { type: 'opponentLeft'; reason: string }
  | { type: 'pong'; ts: number }
  | { type: 'error'; code: string; message: string };

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

export function sanitizeRoundsToWin(raw: unknown, fallback = 5): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (ALLOWED_ROUNDS.has(n)) return n;
  return ALLOWED_ROUNDS.has(fallback) ? fallback : 5;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function finiteOr(raw: unknown, fallback = 0): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

export function createIdleCommand(yaw = 0): PlayerCommand {
  return {
    yaw,
    pitch: 0,
    mx: 0,
    my: 0,
    jump: false,
    crouch: false,
    walk: false,
    reload: false,
    fire: false,
    ads: false,
    grenade: false,
  };
}

export function sanitizeCommand(raw: unknown, prevYaw = 0): PlayerCommand {
  if (!raw || typeof raw !== 'object') {
    return createIdleCommand(prevYaw);
  }
  const c = raw as Record<string, unknown>;
  let yaw = finiteOr(c.yaw, prevYaw);
  if (Math.abs(yaw) > Math.PI * 1000) yaw = yaw % (Math.PI * 2);
  const pitch = clamp(finiteOr(c.pitch, 0), -1.55, 1.55);
  const mx = clamp(finiteOr(c.mx, 0), -1, 1);
  const my = clamp(finiteOr(c.my, 0), -1, 1);
  const sw =
    typeof c.switchWeapon === 'string' && ALLOWED_WEAPONS.has(c.switchWeapon)
      ? c.switchWeapon
      : undefined;
  return {
    yaw,
    pitch,
    mx,
    my,
    jump: Boolean(c.jump),
    crouch: Boolean(c.crouch),
    walk: Boolean(c.walk),
    reload: Boolean(c.reload),
    fire: Boolean(c.fire),
    ads: Boolean(c.ads),
    grenade: Boolean(c.grenade),
    switchWeapon: sw,
  };
}
