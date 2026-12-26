import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, LogOut, RotateCcw, Gamepad2, Sliders, MessageSquare, Eye } from 'lucide-react';
import {
  cloneArenaBalance,
  DEFAULT_ARENA_BALANCE,
  type ArenaBalanceConfig,
} from '../shared/balance';
import {
  cloneRoomSettings,
  DEFAULT_ROOM_SETTINGS,
  formatRoomRulesParts,
  getBoLabel,
  sanitizeRoomSettings,
  type ArenaRoomSettings,
} from '../shared/rules';
import {
  CFG,
  CPU_DIFFICULTY_LABELS,
  PACKS,
  computeCpuInput,
  createCpuMemory,
  getTeamOf,
  getTeamSize,
  newState,
  predictLocalPlayerStep,
  resetRound,
  step,
  type CpuDifficulty,
  type CpuMemory,
  type PlayerInput,
  type PlayerState,
  type SimEvent,
  type SimState,
} from '../shared/sim';
import { InputController, type ViewportMetrics } from '../game/input';
import { ArenaRenderer } from '../game/renderer';
import {
  BUTTON_COLORS,
  BUTTON_IMAGES,
  type ActionButtonId,
  type ControlsLayoutSettings,
} from '../game/controlsConfig';
import { audio } from '../game/audio';
import { gameNet, type ChatMessage, type RoomInfo, type ServerSnapshot } from '../net/client';
import { computeAiInput, type AiBrain } from '../ai/brain';
import { ChatPanel } from './ChatPanel';

interface BattleViewProps {
  mode: 'cpu' | 'online';
  localIndex: number; // 0..3 for fighters, -1 for spectator
  isSpectator?: boolean;
  playerNames: string[];
  initialPacks: number[];
  room: RoomInfo | null;
  myClientId: string | null;
  rtt: number | null;
  muted: boolean;
  balance?: ArenaBalanceConfig;
  rules?: ArenaRoomSettings;
  cpuDifficulty?: CpuDifficulty;
  customBrains?: Array<AiBrain | null>;
  controlsSettings: ControlsLayoutSettings;
  onToggleMute: () => void;
  onOpenControlsSettings: () => void;
  onSendChat: (text: string) => void;
  onExitToLobby: () => void;
}

interface PlayerHudInfo {
  index: number;
  hp: number;
  ult: number;
  cdS1: number;
  cdS2: number;
  cdDodge: number;
  boost: number;
  dot: number;
  burrow: number;
  swing: number;
  satC: number;
  satT: number;
  satFireCd: number;
  elec: number;
  dcOn: number;
  ovT: number;
  slow: number;
  dmgDealt: number;
  cratesBroken: number;
  active: boolean;
}

interface HudState {
  phase: SimState['phase'];
  round: number;
  timer: number;
  wins: [number, number];
  winner: number;
  last: number;
  teamSize: 1 | 2;
  players: PlayerHudInfo[];
}

function extractHud(S: SimState): HudState {
  const ts = getTeamSize(S);
  const inactive = S.inactiveSlots ?? [];
  return {
    phase: S.phase,
    round: S.round,
    timer: S.timer,
    wins: [S.wins[0], S.wins[1]],
    winner: S.winner,
    last: S.last,
    teamSize: ts,
    players: S.players.map((p, index) => ({
      index,
      hp: p?.hp ?? 0,
      ult: p?.ult ?? 0,
      cdS1: p?.cd.s1 ?? 0,
      cdS2: p?.cd.s2 ?? 0,
      cdDodge: p?.cd.dodge ?? 0,
      boost: p?.boost ?? 0,
      dot: p?.dot ?? 0,
      burrow: p?.burrow ?? 0,
      swing: p?.swing ?? 0,
      satC: p?.satC ?? 0,
      satT: p?.satT ?? 0,
      satFireCd: p?.satFireCd ?? 0,
      elec: p?.elec ?? 100,
      dcOn: p?.dcOn ?? 0,
      ovT: p?.ovT ?? 0,
      slow: p?.slow ?? 0,
      dmgDealt: Math.round(p?.dmgDealt ?? 0),
      cratesBroken: p?.cratesBroken ?? 0,
      active: !inactive.includes(index),
    })),
  };
}

function clonePlayerState(p: PlayerState): PlayerState {
  return {
    ...p,
    cd: { ...p.cd },
  };
}

function copyRemotePlayerState(
  dst: PlayerState,
  a: PlayerState,
  b: PlayerState,
  alpha: number
): void {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  if (dist > 85) {
    dst.x = b.x;
    dst.y = b.y;
  } else {
    dst.x = a.x + (b.x - a.x) * alpha;
    dst.y = a.y + (b.y - a.y) * alpha;
  }
  const fx = a.fx + (b.fx - a.fx) * alpha;
  const fy = a.fy + (b.fy - a.fy) * alpha;
  const fl = Math.hypot(fx, fy);
  if (fl > 0.001) {
    dst.fx = fx / fl;
    dst.fy = fy / fl;
  } else {
    dst.fx = b.fx;
    dst.fy = b.fy;
  }
  dst.hp = b.hp;
  dst.ult = b.ult;
  dst.inv = b.inv;
  dst.dodge = b.dodge;
  dst.boost = b.boost;
  dst.ultT = b.ultT;
  dst.ultK = b.ultK;
  dst.ux = b.ux;
  dst.uy = b.uy;
  dst.dot = b.dot;
  dst.dark = b.dark;
  dst.burrow = b.burrow;
  dst.swing = b.swing;
  dst.satC = b.satC;
  dst.satT = b.satT;
  dst.satFireCd = b.satFireCd;
  dst.satA = b.satA;
  dst.slow = b.slow ?? 0;
  dst.slowMul = b.slowMul ?? 1;
  dst.elec = b.elec ?? 100;
  dst.dcOn = b.dcOn ?? 0;
  dst.ovT = b.ovT ?? 0;
  dst.iceShieldT = b.iceShieldT ?? 0;
  dst.atkT = b.atkT;
  dst.atkSide = b.atkSide;
  dst.rush = b.rush;
  dst.glide = b.glide;
  dst.stun = b.stun;
  dst.dmgDealt = b.dmgDealt;
  dst.cratesBroken = b.cratesBroken;
  dst.cd = { ...b.cd };
}

function flipPlayerView(p: PlayerState): PlayerState {
  return {
    ...p,
    x: CFG.W - p.x,
    y: CFG.H - p.y,
    fx: -p.fx,
    fy: -p.fy,
    kx: -p.kx,
    ky: -p.ky,
    dx: -p.dx,
    dy: -p.dy,
    rx: -p.rx,
    ry: -p.ry,
    gx: -p.gx,
    gy: -p.gy,
    ux: -p.ux,
    uy: -p.uy,
  };
}

function toViewSim(S: SimState): SimState {
  return {
    ...S,
    players: S.players.map(flipPlayerView),
    crates: S.crates.map((c) => ({ ...c, x: CFG.W - c.x, y: CFG.H - c.y })),
    items: S.items.map((it) => ({ ...it, x: CFG.W - it.x, y: CFG.H - it.y })),
    shots: S.shots.map((sh) => ({
      ...sh,
      x: CFG.W - sh.x,
      y: CFG.H - sh.y,
      vx: -sh.vx,
      vy: -sh.vy,
    })),
    bombs: S.bombs.map((b) => ({
      ...b,
      sx: CFG.W - b.sx,
      sy: CFG.H - b.sy,
      x: CFG.W - b.x,
      y: CFG.H - b.y,
      tx: CFG.W - b.tx,
      ty: CFG.H - b.ty,
    })),
    decoys: S.decoys.map((d) => ({
      ...d,
      x: CFG.W - d.x,
      y: CFG.H - d.y,
      vx: -d.vx,
      vy: -d.vy,
    })),
    blackHoles: (S.blackHoles ?? []).map((bh) => ({
      ...bh,
      x: CFG.W - bh.x,
      y: CFG.H - bh.y,
    })),
    blizzards: (S.blizzards ?? []).map((bz) => ({
      ...bz,
      x: CFG.W - bz.x,
      y: CFG.H - bz.y,
    })),
    mines: (S.mines ?? []).map((m) => ({
      ...m,
      x: CFG.W - m.x,
      y: CFG.H - m.y,
    })),
    turrets: (S.turrets ?? []).map((tr) => ({
      ...tr,
      x: CFG.W - tr.x,
      y: CFG.H - tr.y,
      ang: tr.ang + Math.PI,
    })),
  };
}

function toViewEvent(e: SimEvent): SimEvent {
  switch (e.t) {
    case 'hit':
    case 'punch':
    case 'dodge':
    case 'crate':
    case 'break':
    case 'wave':
    case 'stamp':
    case 'burrow':
    case 'shot':
    case 'sat':
    case 'swing':
    case 'bh':
    case 'ov':
    case 'iceShield':
    case 'blizzard':
    case 'ricochet':
    case 'mine':
    case 'turret':
    case 'ult':
    case 'item':
      return { ...e, x: CFG.W - e.x, y: CFG.H - e.y };
    case 'chain':
      return {
        ...e,
        x: CFG.W - e.x,
        y: CFG.H - e.y,
        x2: CFG.W - e.x2,
        y2: CFG.H - e.y2,
        ...(e.chains
          ? {
              chains: e.chains.map(
                ([x1, y1, x2, y2]): [number, number, number, number] => [
                  CFG.W - x1,
                  CFG.H - y1,
                  CFG.W - x2,
                  CFG.H - y2,
                ]
              ),
            }
          : {}),
      };
    case 'wind':
      return { ...e, x: CFG.W - e.x, y: CFG.H - e.y, ax: -e.ax, ay: -e.ay };
    default:
      return e;
  }
}

export const BattleView: React.FC<BattleViewProps> = ({
  mode,
  localIndex,
  isSpectator = false,
  playerNames,
  initialPacks,
  room,
  myClientId,
  rtt,
  muted,
  balance = DEFAULT_ARENA_BALANCE,
  rules = DEFAULT_ROOM_SETTINGS,
  cpuDifficulty = 'normal',
  customBrains,
  controlsSettings,
  onToggleMute,
  onOpenControlsSettings,
  onSendChat,
  onExitToLobby,
}) => {
  const effectiveLocalIdx = isSpectator ? -1 : localIndex;
  const customBrainsRef = useRef<Array<AiBrain | null> | undefined>(customBrains);
  customBrainsRef.current = customBrains;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimState>(null as unknown as SimState);
  if (simRef.current === null) {
    simRef.current = newState(Date.now(), initialPacks, balance, rules);
  }
  const snapBufferRef = useRef<Array<{ recvTime: number; snap: ServerSnapshot }>>([]);
  const inputSeqRef = useRef<number>(0);
  const pendingInputsRef = useRef<Array<{ seq: number; input: PlayerInput }>>([]);
  const predPlayerRef = useRef<PlayerState | null>(null);
  const predErrRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastHudPushRef = useRef<number>(0);
  const rendererRef = useRef<ArenaRenderer>(null as unknown as ArenaRenderer);
  if (rendererRef.current === null) {
    rendererRef.current = new ArenaRenderer();
  }
  const metricsRef = useRef<ViewportMetrics>({ W: 800, H: 450, sc: 1, ox: 0, oy: 0, u: 1 });
  const inputRef = useRef<InputController | null>(null);
  const cpuMemsRef = useRef<CpuMemory[]>(null as unknown as CpuMemory[]);
  if (cpuMemsRef.current === null) {
    cpuMemsRef.current = [
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
    ];
  }
  const controlsSettingsRef = useRef(controlsSettings);
  controlsSettingsRef.current = controlsSettings;
  const playerNamesRef = useRef(playerNames);
  playerNamesRef.current = playerNames;
  const [showTouch, setShowTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined' || isSpectator) return false;
    return 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  });
  const showTouchRef = useRef(showTouch);
  showTouchRef.current = showTouch && !isSpectator;
  const [chatOpen, setChatOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toastMsg, setToastMsg] = useState<ChatMessage | null>(null);
  const lastSeenChatIdRef = useRef<string | null>(null);
  const pausedRef = useRef<boolean>(false);
  const netDisconnectedRef = useRef<boolean>(false);
  const [opponentPaused, setOpponentPaused] = useState(false);
  const [pauseRemainingSec, setPauseRemainingSec] = useState<number | null>(null);
  const [brokenIcons, setBrokenIcons] = useState<Partial<Record<ActionButtonId, boolean>>>({});

  const [hud, setHud] = useState<HudState>(() => {
    const s = simRef.current;
    resetRound(s);
    return extractHud(s);
  });
  const [isPortrait, setIsPortrait] = useState(false);

  useEffect(() => {
    if (mode !== 'online' || !room?.chat?.length) return;
    const latest = room.chat[room.chat.length - 1];
    if (lastSeenChatIdRef.current === null) {
      lastSeenChatIdRef.current = latest.id;
      return;
    }
    if (latest.id !== lastSeenChatIdRef.current) {
      lastSeenChatIdRef.current = latest.id;
      if (latest.kind === 'user' && !chatOpen) {
        setUnreadCount((c) => c + 1);
        setToastMsg(latest);
        const timer = setTimeout(() => {
          setToastMsg((cur) => (cur?.id === latest.id ? null : cur));
        }, 3500);
        return () => clearTimeout(timer);
      }
    }
  }, [mode, room?.chat, chatOpen]);

  useEffect(() => {
    simRef.current.balance = cloneArenaBalance(balance);
  }, [balance]);

  useEffect(() => {
    simRef.current.rules = cloneRoomSettings(rules);
  }, [rules]);

  const packsSig = initialPacks.join(',');
  useEffect(() => {
    rendererRef.current.reset();
    if (mode === 'cpu') {
      const s = newState(Date.now(), initialPacks, balance, rules);
      resetRound(s);
      simRef.current = s;
      cpuMemsRef.current = [
        createCpuMemory(cpuDifficulty),
        createCpuMemory(cpuDifficulty),
        createCpuMemory(cpuDifficulty),
        createCpuMemory(cpuDifficulty),
      ];
      setHud(extractHud(s));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, packsSig, effectiveLocalIdx, rules.teamSize, cpuDifficulty]);

  useEffect(() => {
    if (mode !== 'online') return;
    snapBufferRef.current = [];
    pendingInputsRef.current = [];
    predPlayerRef.current = null;
    predErrRef.current = { x: 0, y: 0 };
    inputSeqRef.current = 0;

    const applySnapshot = (snap: ServerSnapshot) => {
      const recvTime = performance.now();
      const cur = simRef.current;
      const isPaused = Boolean(snap.paused);
      if (pausedRef.current !== isPaused) {
        pausedRef.current = isPaused;
        setOpponentPaused(isPaused);
      }
      if (isPaused && typeof snap.pauseRemainingMs === 'number') {
        const nextSec = Math.max(0, Math.ceil(snap.pauseRemainingMs / 1000));
        setPauseRemainingSec((prev) => (prev === nextSec ? prev : nextSec));
      } else if (!isPaused) {
        setPauseRemainingSec((prev) => (prev === null ? prev : null));
      }

      if (snap.rules) {
        cur.rules = sanitizeRoomSettings(snap.rules);
      }
      const ts: 1 | 2 = (snap.rules?.teamSize ?? cur.rules?.teamSize ?? (snap.players.length >= 4 ? 2 : 1)) === 2 ? 2 : 1;
      const flipView = !isSpectator && effectiveLocalIdx >= 0 && getTeamOf(effectiveLocalIdx, ts) === 1;

      const evList = snap.ev ?? [];
      if (evList.length > 0) {
        const mappedEvents = flipView ? evList.map(toViewEvent) : evList;
        rendererRef.current.processEvents(mappedEvents, effectiveLocalIdx, true, ts);
      }

      const prevPhase = cur.phase;
      const prevRound = cur.round;
      const prevHps = cur.players.map((p) => p?.hp ?? 0);
      const roundReset =
        cur.round !== snap.round ||
        (cur.phase !== 'count' && snap.phase === 'count') ||
        cur.players.length !== snap.players.length ||
        Boolean(snap.full);

      cur.tick = snap.tick;
      cur.phase = snap.phase;
      cur.timer = snap.timer;
      cur.round = snap.round;
      cur.wins = snap.wins;
      cur.winner = snap.winner;
      cur.last = snap.last;
      cur.packs = snap.packs;
      if (snap.inactiveSlots !== undefined) {
        cur.inactiveSlots = snap.inactiveSlots;
      } else if (snap.full) {
        cur.inactiveSlots = undefined;
      }
      if (snap.crates !== undefined) {
        cur.crates = snap.crates;
      }
      if (snap.balance) {
        cur.balance = cloneArenaBalance(snap.balance);
      }

      if (roundReset) {
        snapBufferRef.current = [{ recvTime, snap }];
        cur.items = snap.items ?? [];
        cur.shots = snap.shots ?? [];
        cur.bombs = snap.bombs ?? [];
        cur.decoys = snap.decoys ?? [];
        cur.blackHoles = snap.blackHoles ?? [];
        cur.blizzards = snap.blizzards ?? [];
        cur.mines = snap.mines ?? [];
        cur.turrets = snap.turrets ?? [];
        cur.players = snap.players.map((sp, idx) =>
          sp ? clonePlayerState(sp) : cur.players[idx] ? clonePlayerState(cur.players[idx]) : clonePlayerState(snap.players[0])
        );
        pendingInputsRef.current = [];
        predErrRef.current = { x: 0, y: 0 };
        predPlayerRef.current =
          !isSpectator && effectiveLocalIdx >= 0 && cur.players[effectiveLocalIdx]
            ? clonePlayerState(cur.players[effectiveLocalIdx])
            : null;
      } else {
        const buf = snapBufferRef.current;
        buf.push({ recvTime, snap });
        if (buf.length > 12) {
          buf.splice(0, buf.length - 12);
        }

        if (!isSpectator && effectiveLocalIdx >= 0) {
          const serverMe = snap.players[effectiveLocalIdx];
          if (serverMe) {
            if (snap.phase !== 'fight' || isPaused || !predPlayerRef.current) {
              pendingInputsRef.current = [];
              predErrRef.current = { x: 0, y: 0 };
              predPlayerRef.current = clonePlayerState(serverMe);
              cur.players[effectiveLocalIdx] = clonePlayerState(serverMe);
            } else {
              const prevVisX = cur.players[effectiveLocalIdx]?.x ?? serverMe.x;
              const prevVisY = cur.players[effectiveLocalIdx]?.y ?? serverMe.y;
              const ack = snap.acks?.[effectiveLocalIdx] ?? 0;
              if (ack > 0 && pendingInputsRef.current.length > 0) {
                pendingInputsRef.current = pendingInputsRef.current.filter(
                  (item) => item.seq > ack
                );
              }
              if (pendingInputsRef.current.length > 30) {
                pendingInputsRef.current = pendingInputsRef.current.slice(-30);
              }

              const reconciled = clonePlayerState(serverMe);
              const reconcileSim: SimState = {
                ...cur,
                players: cur.players.map((p, idx) =>
                  idx === effectiveLocalIdx ? reconciled : (snap.players[idx] ?? p)
                ),
              };
              for (let k = 0; k < pendingInputsRef.current.length; k++) {
                predictLocalPlayerStep(
                  reconcileSim,
                  effectiveLocalIdx,
                  pendingInputsRef.current[k].input
                );
              }

              const errX = prevVisX - reconciled.x;
              const errY = prevVisY - reconciled.y;
              const errDist = Math.hypot(errX, errY);
              if (errDist > 85) {
                predErrRef.current = { x: 0, y: 0 };
              } else {
                predErrRef.current = { x: errX, y: errY };
              }
              predPlayerRef.current = reconciled;
              cur.players[effectiveLocalIdx] = {
                ...reconciled,
                cd: { ...reconciled.cd },
                x: reconciled.x + predErrRef.current.x,
                y: reconciled.y + predErrRef.current.y,
              };
            }
          }
        }
      }

      const nowMs = recvTime;
      const hpChanged = snap.players.some(
        (sp, idx) => Math.abs((prevHps[idx] ?? 0) - (sp?.hp ?? 0)) >= 0.5
      );
      const importantChange =
        roundReset ||
        prevPhase !== snap.phase ||
        prevRound !== snap.round ||
        hpChanged;
      if (importantChange || nowMs - lastHudPushRef.current >= 50) {
        lastHudPushRef.current = nowMs;
        setHud(extractHud(cur));
      }
    };

    const unsub = gameNet.subscribe((ev) => {
      if (ev.type === 'disconnected') {
        netDisconnectedRef.current = true;
        inputRef.current?.clearPending();
      } else if (
        ev.type === 'connected' ||
        ev.type === 'room:joined' ||
        ev.type === 'pong'
      ) {
        netDisconnectedRef.current = false;
      } else if (ev.type === 'arena:balance') {
        simRef.current.balance = cloneArenaBalance(ev.balance);
      } else if (ev.type === 'game:state') {
        netDisconnectedRef.current = false;
        applySnapshot(ev.state);
      }
    });

    const initialSnap = gameNet.getLatestSnapshot();
    if (initialSnap) {
      applySnapshot(initialSnap);
    }
    return unsub;
  }, [mode, effectiveLocalIdx, isSpectator]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext('2d');
    if (!g) return;

    const input = new InputController(
      () => metricsRef.current,
      () => (effectiveLocalIdx >= 0 ? simRef.current.packs[effectiveLocalIdx] ?? 0 : 0),
      () => controlsSettingsRef.current,
      () => showTouchRef.current
    );
    inputRef.current = input;
    const detach = isSpectator ? () => {} : input.attach(canvas);

    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const W = canvas.clientWidth || window.visualViewport?.width || window.innerWidth;
      const H = canvas.clientHeight || window.visualViewport?.height || window.innerHeight;
      if (W <= 0 || H <= 0) return;
      canvas.width = Math.floor(W * dpr);
      canvas.height = Math.floor(H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);

      const vw = isSpectator ? CFG.W : CFG.VW;
      const vh = isSpectator ? CFG.H : CFG.VH;
      const sc = Math.min(W / vw, H / vh);
      const ox = (W - vw * sc) / 2;
      const oy = (H - vh * sc) / 2;
      const u = Math.min(W, H) / 400;
      metricsRef.current = { W, H, sc, ox, oy, u };
      setIsPortrait(H > W && W < 900);
    };
    handleResize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    ro?.observe(canvas);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    let rafId = 0;
    let last = performance.now();
    let acc = 0;
    let lastNetSend = 0;
    let hudFrame = 0;
    let prevInputStr = '';

    const tickLoop = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;

      if (!isSpectator && input.touchMode && !showTouchRef.current) {
        setShowTouch(true);
      }

      if (mode === 'cpu') {
        acc += dt;
        while (acc >= 1000 / 60) {
          acc -= 1000 / 60;
          const s = simRef.current;
          if (s.phase !== 'menu' && s.phase !== 'matchEnd') {
            const brains = customBrainsRef.current;
            const frameInputs = s.players.map((_, idx) => {
              if (idx === effectiveLocalIdx) {
                return input.sample(s, effectiveLocalIdx, rendererRef.current.cam);
              }
              const brain = brains?.[idx];
              if (brain) {
                return computeAiInput(s, brain, idx);
              }
              return computeCpuInput(s, cpuMemsRef.current[idx], idx);
            });
            step(s, frameInputs);
            if (s.ev.length > 0) {
              rendererRef.current.processEvents(s.ev, effectiveLocalIdx, true, getTeamSize(s));
            }
          } else {
            input.clearPending();
          }
        }
        hudFrame++;
        if (hudFrame % 3 === 0) {
          setHud(extractHud(simRef.current));
        }
      } else {
        const s = simRef.current;
        const ts = getTeamSize(s);
        const flipView = !isSpectator && effectiveLocalIdx >= 0 && getTeamOf(effectiveLocalIdx, ts) === 1;
        const STEP_MS = 1000 / 60;
        const isFrozen = pausedRef.current || netDisconnectedRef.current;

        if (
          !isSpectator &&
          effectiveLocalIdx >= 0 &&
          !isFrozen &&
          (s.phase === 'fight' || s.phase === 'count')
        ) {
          acc += dt;
          while (acc >= STEP_MS) {
            acc -= STEP_MS;
            const sampleState = flipView ? toViewSim(s) : s;
            const localIn = input.sample(sampleState, effectiveLocalIdx, rendererRef.current.cam);
            const netIn: PlayerInput = flipView
              ? {
                  ...localIn,
                  mx: -localIn.mx,
                  my: -localIn.my,
                  ax: -localIn.ax,
                  ay: -localIn.ay,
                }
              : localIn;
            const hasImpulse = netIn.s1 || netIn.s2 || netIn.dodge || netIn.ult;
            const activeInput =
              Math.abs(netIn.mx) > 0.01 ||
              Math.abs(netIn.my) > 0.01 ||
              netIn.atk > 0;
            const sig = `${netIn.mx.toFixed(2)},${netIn.my.toFixed(2)},${netIn.ax.toFixed(1)},${netIn.ay.toFixed(1)},${netIn.atk}`;

            if (s.phase === 'fight') {
              const seq = ++inputSeqRef.current;
              if (hasImpulse || activeInput || sig !== prevInputStr || now - lastNetSend >= 90) {
                gameNet.sendInput(netIn, seq);
                prevInputStr = sig;
                lastNetSend = now;
              }
              pendingInputsRef.current.push({ seq, input: netIn });
              if (pendingInputsRef.current.length > 45) {
                pendingInputsRef.current.shift();
              }
              if (predPlayerRef.current) {
                const pred = predPlayerRef.current;
                const predSim: SimState = {
                  ...s,
                  players: s.players.map((p, idx) => (idx === effectiveLocalIdx ? pred : p)),
                };
                predictLocalPlayerStep(predSim, effectiveLocalIdx, netIn);
              }
            } else {
              if (hasImpulse || sig !== prevInputStr || now - lastNetSend >= 80) {
                gameNet.sendInput(netIn);
                prevInputStr = sig;
                lastNetSend = now;
              }
            }
          }
        } else {
          acc = 0;
          input.clearPending();
        }

        if (!isSpectator && effectiveLocalIdx >= 0 && !isFrozen) {
          const errDecay = Math.exp(-18 * (dt / 1000));
          predErrRef.current.x *= errDecay;
          predErrRef.current.y *= errDecay;
          if (Math.abs(predErrRef.current.x) < 0.05) predErrRef.current.x = 0;
          if (Math.abs(predErrRef.current.y) < 0.05) predErrRef.current.y = 0;

          if (predPlayerRef.current) {
            const pred = predPlayerRef.current;
            s.players[effectiveLocalIdx] = {
              ...pred,
              cd: { ...pred.cd },
              x: pred.x + predErrRef.current.x,
              y: pred.y + predErrRef.current.y,
            };
          }
        }

        const buf = snapBufferRef.current;
        if (buf.length > 0 && !netDisconnectedRef.current) {
          const INTERP_DELAY_MS = 34;
          const renderTime = now - INTERP_DELAY_MS;
          while (buf.length > 2 && buf[1].recvTime <= renderTime) {
            buf.shift();
          }

          const first = buf[0];
          const second = buf[1];

          if (second && first.recvTime <= renderTime && renderTime <= second.recvTime) {
            const span = Math.max(1, second.recvTime - first.recvTime);
            const alpha = Math.max(0, Math.min(1, (renderTime - first.recvTime) / span));
            for (let j = 0; j < s.players.length; j++) {
              if (!isSpectator && j === effectiveLocalIdx) continue;
              const aP = first.snap.players[j];
              const bP = second.snap.players[j];
              if (aP && bP && s.players[j]) {
                copyRemotePlayerState(s.players[j], aP, bP, alpha);
              }
            }

            const aShots = first.snap.shots ?? [];
            const bShots = second.snap.shots ?? [];
            if (bShots.length === 0) {
              s.shots = [];
            } else {
              const aMap = new Map<number, (typeof aShots)[number]>();
              for (let k = 0; k < aShots.length; k++) aMap.set(aShots[k].id, aShots[k]);
              s.shots = bShots.map((bSh) => {
                const aSh = aMap.get(bSh.id);
                if (aSh) {
                  return {
                    ...bSh,
                    x: aSh.x + (bSh.x - aSh.x) * alpha,
                    y: aSh.y + (bSh.y - aSh.y) * alpha,
                  };
                }
                return {
                  ...bSh,
                  x: bSh.x - bSh.vx * (1 - alpha),
                  y: bSh.y - bSh.vy * (1 - alpha),
                };
              });
            }

            const aBombs = first.snap.bombs ?? [];
            const bBombs = second.snap.bombs ?? [];
            if (bBombs.length === 0) {
              s.bombs = [];
            } else {
              const aMap = new Map<number, (typeof aBombs)[number]>();
              for (let k = 0; k < aBombs.length; k++) aMap.set(aBombs[k].id, aBombs[k]);
              s.bombs = bBombs.map((bB) => {
                const aB = aMap.get(bB.id);
                if (!aB) return { ...bB };
                return {
                  ...bB,
                  x: aB.x + (bB.x - aB.x) * alpha,
                  y: aB.y + (bB.y - aB.y) * alpha,
                  t: aB.t + (bB.t - aB.t) * alpha,
                };
              });
            }

            const aDecoys = first.snap.decoys ?? [];
            const bDecoys = second.snap.decoys ?? [];
            if (bDecoys.length === 0) {
              s.decoys = [];
            } else {
              const aMap = new Map<number, (typeof aDecoys)[number]>();
              for (let k = 0; k < aDecoys.length; k++) aMap.set(aDecoys[k].id, aDecoys[k]);
              s.decoys = bDecoys.map((bD) => {
                const aD = aMap.get(bD.id);
                if (!aD) return { ...bD };
                return {
                  ...bD,
                  x: aD.x + (bD.x - aD.x) * alpha,
                  y: aD.y + (bD.y - aD.y) * alpha,
                };
              });
            }

            const aBhs = first.snap.blackHoles ?? [];
            const bBhs = second.snap.blackHoles ?? [];
            if (bBhs.length === 0) {
              s.blackHoles = [];
            } else {
              const aMap = new Map<number, (typeof aBhs)[number]>();
              for (let k = 0; k < aBhs.length; k++) aMap.set(aBhs[k].id, aBhs[k]);
              s.blackHoles = bBhs.map((bBh) => {
                const aBh = aMap.get(bBh.id);
                if (!aBh) return { ...bBh };
                return {
                  ...bBh,
                  t: aBh.t + (bBh.t - aBh.t) * alpha,
                };
              });
            }

            const aBzs = first.snap.blizzards ?? [];
            const bBzs = second.snap.blizzards ?? [];
            if (bBzs.length === 0) {
              s.blizzards = [];
            } else {
              const aMap = new Map<number, (typeof aBzs)[number]>();
              for (let k = 0; k < aBzs.length; k++) aMap.set(aBzs[k].id, aBzs[k]);
              s.blizzards = bBzs.map((bBz) => {
                const aBz = aMap.get(bBz.id);
                if (!aBz) return { ...bBz };
                return {
                  ...bBz,
                  t: aBz.t + (bBz.t - aBz.t) * alpha,
                };
              });
            }

            const aMns = first.snap.mines ?? [];
            const bMns = second.snap.mines ?? [];
            if (bMns.length === 0) {
              s.mines = [];
            } else {
              const aMap = new Map<number, (typeof aMns)[number]>();
              for (let k = 0; k < aMns.length; k++) aMap.set(aMns[k].id, aMns[k]);
              s.mines = bMns.map((bMn) => {
                const aMn = aMap.get(bMn.id);
                if (!aMn) return { ...bMn };
                return {
                  ...bMn,
                  t: aMn.t + (bMn.t - aMn.t) * alpha,
                };
              });
            }

            const aTrs = first.snap.turrets ?? [];
            const bTrs = second.snap.turrets ?? [];
            if (bTrs.length === 0) {
              s.turrets = [];
            } else {
              const aMap = new Map<number, (typeof aTrs)[number]>();
              for (let k = 0; k < aTrs.length; k++) aMap.set(aTrs[k].id, aTrs[k]);
              s.turrets = bTrs.map((bTr) => {
                const aTr = aMap.get(bTr.id);
                if (!aTr) return { ...bTr };
                let dAng = bTr.ang - aTr.ang;
                while (dAng > Math.PI) dAng -= Math.PI * 2;
                while (dAng < -Math.PI) dAng += Math.PI * 2;
                return {
                  ...bTr,
                  t: aTr.t + (bTr.t - aTr.t) * alpha,
                  hp: aTr.hp + (bTr.hp - aTr.hp) * alpha,
                  ang: aTr.ang + dAng * alpha,
                };
              });
            }

            s.items = second.snap.items ?? [];
          } else {
            const latest = buf[buf.length - 1];
            const lerpK = 1 - Math.exp(-22 * (dt / 1000));
            for (let j = 0; j < s.players.length; j++) {
              if (!isSpectator && j === effectiveLocalIdx) continue;
              const tgtP = latest.snap.players[j];
              if (tgtP && s.players[j]) {
                copyRemotePlayerState(s.players[j], s.players[j], tgtP, lerpK);
              }
            }
            const extraTicks = isFrozen
              ? 0
              : Math.max(0, Math.min(45, renderTime - latest.recvTime) / STEP_MS);
            const latestShots = latest.snap.shots ?? [];
            s.shots = latestShots.map((sh) => ({
              ...sh,
              x: sh.x + sh.vx * extraTicks,
              y: sh.y + sh.vy * extraTicks,
            }));
            s.bombs = (latest.snap.bombs ?? []).map((b) => ({ ...b }));
            s.decoys = (latest.snap.decoys ?? []).map((d) => ({ ...d }));
            s.blackHoles = (latest.snap.blackHoles ?? []).map((bh) => ({ ...bh }));
            s.blizzards = (latest.snap.blizzards ?? []).map((bz) => ({ ...bz }));
            s.mines = (latest.snap.mines ?? []).map((m) => ({ ...m }));
            s.turrets = (latest.snap.turrets ?? []).map((tr) => ({ ...tr }));
            s.items = latest.snap.items ?? [];
          }
        }
      }

      const sDraw = simRef.current;
      const shouldFlipDraw =
        mode === 'online' &&
        !isSpectator &&
        effectiveLocalIdx >= 0 &&
        getTeamOf(effectiveLocalIdx, getTeamSize(sDraw)) === 1;
      const drawState = shouldFlipDraw ? toViewSim(sDraw) : sDraw;
      const hideTouchOverlay =
        mode === 'online' && (pausedRef.current || netDisconnectedRef.current);
      rendererRef.current.draw(
        g,
        drawState,
        effectiveLocalIdx,
        playerNamesRef.current,
        metricsRef.current,
        input,
        showTouchRef.current && !hideTouchOverlay
      );

      rafId = requestAnimationFrame(tickLoop);
    };

    rafId = requestAnimationFrame(tickLoop);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      detach();
    };
  }, [mode, effectiveLocalIdx, isSpectator]);

  const handleCpuRestart = () => {
    audio.click();
    const s = newState(Date.now(), initialPacks, balance, rules);
    resetRound(s);
    simRef.current = s;
    cpuMemsRef.current = [
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
      createCpuMemory(cpuDifficulty),
    ];
    rendererRef.current.reset();
    setHud(extractHud(s));
  };

  const ts = hud.teamSize;
  const leftTeam: 0 | 1 =
    !isSpectator && effectiveLocalIdx >= 0 ? getTeamOf(effectiveLocalIdx, ts) : 0;
  const rightTeam: 0 | 1 = leftTeam === 0 ? 1 : 0;

  const leftPlayers = hud.players.filter((p) => p.active && getTeamOf(p.index, ts) === leftTeam);
  const rightPlayers = hud.players.filter((p) => p.active && getTeamOf(p.index, ts) === rightTeam);

  const meHud = !isSpectator && effectiveLocalIdx >= 0 ? hud.players[effectiveLocalIdx] : undefined;
  const myPack = PACKS[simRef.current.packs[effectiveLocalIdx] ?? 0] ?? PACKS[0];
  const activeRules = simRef.current.rules ?? sanitizeRoomSettings(rules);
  const activeMaxHp = Math.max(
    1,
    Math.round((simRef.current.balance ?? balance).common.hp * activeRules.hpMul)
  );
  const activeRoundTicks = activeRules.roundTimeSec * 60;
  const myRoomPlayer = !isSpectator
    ? room?.players.find((p) => p.role === 'player' && p.playerIndex === effectiveLocalIdx)
    : undefined;
  const allFighters = room?.players.filter((p) => p.role === 'player') ?? [];
  const allFightersRematch =
    allFighters.length >= 1 && allFighters.every((p) => p.rematchVote);
  const spectatorCount = room?.players.filter((p) => p.role === 'spectator').length ?? 0;

  const timeSeconds = Math.max(
    0,
    Math.ceil((hud.phase === 'fight' ? hud.timer : activeRoundTicks) / 60)
  );

  const renderSkillIcon = (id: ActionButtonId, alt: string, dimmed: boolean) => (
    <div
      className={`w-7 h-7 rounded-full overflow-hidden shrink-0 ${dimmed ? 'opacity-45' : ''}`}
      style={{ backgroundColor: BUTTON_COLORS[id] }}
    >
      {!brokenIcons[id] && (
        <img
          src={BUTTON_IMAGES[id]}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setBrokenIcons((prev) => ({ ...prev, [id]: true }))}
          className="w-full h-full object-cover"
        />
      )}
    </div>
  );

  const renderTeamCardPlayers = (
    list: PlayerHudInfo[],
    side: 'left' | 'right'
  ) => (
    <div className="flex flex-col gap-1.5">
      {list.map((p) => {
        const isMe = !isSpectator && p.index === effectiveLocalIdx;
        const isTeammate = !isSpectator && !isMe && side === 'left';
        const isKo = p.hp <= 0;
        const nameColor =
          side === 'right'
            ? 'text-rose-300'
            : isTeammate
              ? 'text-teal-300'
              : 'text-sky-300';
        const barColor =
          side === 'right'
            ? 'bg-rose-400'
            : isTeammate
              ? 'bg-teal-400'
              : 'bg-sky-400';
        const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, activeMaxHp)) * 100));
        const ultPct = Math.min(100, p.ult);
        const displayName = playerNames[p.index] ?? `P${p.index + 1}`;
        return (
          <div key={p.index} className={isKo ? 'opacity-50' : ''}>
            <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
              {side === 'left' ? (
                <>
                  <span className={`font-bold truncate ${nameColor}`}>
                    {displayName}
                    {isTeammate ? ' (味方)' : ''}
                  </span>
                  <span className="font-mono-num font-bold text-white shrink-0">
                    {isKo ? 'KO' : `${Math.ceil(p.hp)}/${activeMaxHp}`}
                  </span>
                </>
              ) : (
                <>
                  <span className="font-mono-num font-bold text-white shrink-0">
                    {isKo ? 'KO' : `${Math.ceil(p.hp)}/${activeMaxHp}`}
                  </span>
                  <span className={`font-bold truncate ${nameColor}`}>{displayName}</span>
                </>
              )}
            </div>
            <div
              className={`h-2 w-full bg-slate-900 rounded-sm overflow-hidden ${
                side === 'right' ? 'flex justify-end' : ''
              }`}
            >
              <div
                className={`h-full transition-[width] duration-75 ${barColor}`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <div
              className={`mt-0.5 h-1 w-full bg-slate-900 rounded-sm overflow-hidden ${
                side === 'right' ? 'flex justify-end' : ''
              }`}
            >
              <div
                className={`h-full transition-[width] duration-75 ${
                  ultPct >= 100 ? 'bg-amber-400' : 'bg-amber-600'
                }`}
                style={{ width: `${ultPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090D14] select-none">
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block touch-canvas" />

      {mode === 'online' && opponentPaused && (
        <div className="pointer-events-none absolute top-28 sm:top-24 inset-x-0 z-20 flex justify-center px-3">
          <div className="px-3.5 py-1.5 rounded-xl bg-slate-950/92 border border-sky-400/50 text-sky-100 text-xs font-bold shadow-lg backdrop-blur-sm">
            {pauseRemainingSec !== null
              ? `相手が切断中… 双方の動きを一時停止しています（復帰待機 残り ${Math.floor(pauseRemainingSec / 60)}:${String(pauseRemainingSec % 60).padStart(2, '0')}）`
              : '相手が切断中… 双方の動きを一時停止しています（最大5分間待機）'}
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute top-0 inset-x-0 px-2.5 sm:px-5 pt-2 flex items-start justify-between gap-2 z-10">
        <div className="flex-1 max-w-[270px] bg-[#0B0F17]/90 border border-sky-500/25 rounded-lg px-2.5 sm:px-3 py-1.5">
          {renderTeamCardPlayers(leftPlayers, 'left')}
        </div>

        <div className="bg-[#0B0F17]/94 border border-slate-700/80 rounded-xl px-2.5 sm:px-3.5 py-1.5 flex items-center gap-2 sm:gap-3.5 shrink-0 shadow-lg">
          <div className="flex flex-col items-center min-w-[24px]">
            <span className="text-[9px] font-bold tracking-wider text-sky-400/90 leading-none">
              {isSpectator ? 'BLUE' : ts === 2 ? 'YOU' : 'WIN'}
            </span>
            <span className="text-2xl sm:text-3xl font-mono-num font-black text-sky-400 leading-none mt-0.5">
              {hud.wins[leftTeam]}
            </span>
          </div>

          <div className="h-8 w-px bg-slate-800" />

          <div className="text-center min-w-[64px]">
            <div className="text-[10px] font-bold text-slate-400 leading-none tracking-wider">
              ROUND {hud.round}
            </div>
            <div className="text-xl sm:text-2xl font-mono-num font-extrabold text-white leading-tight">
              {timeSeconds}
            </div>
            <div className="flex items-center justify-center gap-1.5 text-[9px] leading-none">
              {isSpectator && (
                <span className="font-bold text-emerald-400 inline-flex items-center gap-0.5">
                  <Eye className="w-2.5 h-2.5" />
                  俯瞰観戦
                </span>
              )}
              {!activeRules.wallVision && !isSpectator && (
                <span className="font-bold text-amber-400">壁裏不可視</span>
              )}
              {mode === 'cpu' && (
                <span className="font-bold text-emerald-400">
                  CPU:{CPU_DIFFICULTY_LABELS[cpuDifficulty]}
                </span>
              )}
              {mode === 'online' && rtt !== null && (
                <span className="font-mono-num text-slate-400">{rtt}ms</span>
              )}
            </div>
          </div>

          <div className="h-8 w-px bg-slate-800" />

          <div className="flex flex-col items-center min-w-[24px]">
            <span className="text-[9px] font-bold tracking-wider text-rose-400/90 leading-none">
              {isSpectator ? 'RED' : ts === 2 ? 'FOE' : 'WIN'}
            </span>
            <span className="text-2xl sm:text-3xl font-mono-num font-black text-rose-400 leading-none mt-0.5">
              {hud.wins[rightTeam]}
            </span>
          </div>
        </div>

        <div className="flex-1 max-w-[330px] flex flex-col items-end sm:flex-row sm:items-start justify-end gap-1.5 sm:gap-2">
          <div className="w-full max-w-[270px] bg-[#0B0F17]/90 border border-rose-500/25 rounded-lg px-2.5 sm:px-3 py-1.5">
            {renderTeamCardPlayers(rightPlayers, 'right')}
          </div>

          <div className="pointer-events-auto flex flex-row items-center gap-1 sm:gap-1.5 shrink-0">
            {mode === 'online' && (
              <button
                type="button"
                onClick={() => {
                  setChatOpen((v) => {
                    const next = !v;
                    if (next) {
                      setUnreadCount(0);
                      setToastMsg(null);
                    }
                    return next;
                  });
                }}
                title="ルームチャット"
                className={`relative p-1.5 sm:p-2 rounded-lg border cursor-pointer transition-colors ${
                  chatOpen
                    ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                    : 'bg-[#0B0F17]/85 border-slate-700 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {unreadCount > 0 && !chatOpen && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-mono-num font-extrabold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
            {!isSpectator && (
              <>
                <button
                  type="button"
                  onClick={onOpenControlsSettings}
                  title="ボタン配置・サイズ設定"
                  className="p-1.5 sm:p-2 rounded-lg bg-[#0B0F17]/85 border border-slate-700 text-amber-400 hover:bg-slate-800 cursor-pointer"
                >
                  <Sliders className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowTouch((v) => !v)}
                  title="タッチ操作UI切替"
                  className={`p-1.5 sm:p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                    showTouch
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                      : 'bg-[#0B0F17]/85 border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? '音声オン' : '消音'}
              className="p-1.5 sm:p-2 rounded-lg bg-[#0B0F17]/85 border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onExitToLobby}
              title="ロビーへ戻る"
              className="p-1.5 sm:p-2 rounded-lg bg-[#0B0F17]/85 border border-slate-700 text-slate-300 hover:bg-rose-950/70 hover:border-rose-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>
      </div>

      {isSpectator && spectatorCount > 0 && hud.phase !== 'matchEnd' && (
        <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-[#0B0F17]/85 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-1.5 z-10">
          <Eye className="w-3.5 h-3.5" />
          <span>俯瞰観戦モード（観戦者 {spectatorCount}人）</span>
        </div>
      )}

      {!isSpectator && !showTouch && meHud && (hud.phase === 'fight' || hud.phase === 'count') && (() => {
        const isBurrowing = meHud.burrow > 0;
        const isSatActive = myPack.id === 4 && meHud.satC > 0;
        const isSwingActive = myPack.id === 4 && meHud.swing > 0;
        const isVolt = myPack.id === 5;
        const isOvActive = isVolt && meHud.ovT > 0;
        const isDcActive = isVolt && meHud.dcOn > 0;
        const elecPct = isOvActive ? 100 : Math.max(0, Math.min(100, meHud.elec));
        return (
          <div className="pointer-events-none absolute bottom-4 right-4 hidden sm:flex flex-col items-end gap-1.5 z-10">
            <div className="flex items-center gap-2">
              <div className={`bg-[#0B0F17]/85 border border-slate-800 rounded-lg px-2.5 py-2 text-xs flex items-center gap-2 min-w-[92px] ${isBurrowing ? 'opacity-40' : ''}`}>
                {renderSkillIcon('atk', '通常攻撃', isBurrowing)}
                <div>
                  <div className="text-[10px] text-slate-400 font-mono-num">CLICK / J</div>
                  <div className={`font-bold leading-tight ${isBurrowing ? 'text-slate-500' : 'text-rose-400'}`}>
                    {isBurrowing ? '潜伏中不可' : '通常攻撃'}
                  </div>
                </div>
              </div>
              <div
                className={`rounded-lg px-2.5 py-2 text-xs flex items-center gap-2 min-w-[92px] border ${
                  isBurrowing
                    ? 'bg-amber-950/80 border-amber-400'
                    : isSatActive
                      ? 'bg-violet-950/80 border-violet-400'
                      : isOvActive
                        ? 'bg-yellow-950/80 border-yellow-400'
                        : 'bg-[#0B0F17]/85 border-slate-800'
                }`}
              >
                {renderSkillIcon('s1', myPack.s1.n, !isBurrowing && (isSatActive ? meHud.satFireCd > 0 : meHud.cdS1 > 0))}
                <div>
                  <div className="text-[10px] text-slate-400 font-mono-num">
                    {isOvActive ? 'Q · 拡大' : 'Q'}
                  </div>
                  <div
                    className={`font-bold leading-tight ${
                      isBurrowing
                        ? 'text-amber-300'
                        : isSatActive
                          ? meHud.satFireCd <= 0
                            ? 'text-violet-300'
                            : 'text-slate-400'
                          : isOvActive && meHud.cdS1 <= 0
                            ? 'text-yellow-300'
                            : meHud.cdS1 <= 0
                              ? 'text-sky-400'
                              : 'text-slate-500'
                    }`}
                  >
                    {isBurrowing
                      ? `解除 (${(meHud.burrow / 60).toFixed(1)}s)`
                      : isSatActive
                        ? meHud.satFireCd <= 0
                          ? `発射 残${meHud.satC}`
                          : `残${meHud.satC} (${(meHud.satFireCd / 60).toFixed(1)}s)`
                        : meHud.cdS1 <= 0
                          ? myPack.s1.n
                          : `${(meHud.cdS1 / 60).toFixed(1)}s`}
                  </div>
                </div>
              </div>
              <div
                className={`rounded-lg px-2.5 py-2 text-xs flex items-center gap-2 min-w-[92px] border ${
                  isSwingActive
                    ? 'bg-violet-950/75 border-violet-400'
                    : isVolt && (isDcActive || isOvActive)
                      ? 'bg-yellow-950/80 border-yellow-400'
                      : 'bg-[#0B0F17]/85 border-slate-800'
                } ${isBurrowing ? 'opacity-40' : ''}`}
              >
                {renderSkillIcon('s2', myPack.s2.n, isBurrowing || (!isVolt && !isSwingActive && meHud.cdS2 > 0))}
                <div>
                  <div className="text-[10px] text-slate-400 font-mono-num">
                    {isVolt ? 'E 長押し' : 'E'}
                  </div>
                  <div
                    className={`font-bold leading-tight ${
                      isBurrowing
                        ? 'text-slate-500'
                        : isSwingActive
                          ? 'text-violet-300'
                          : isVolt
                            ? isOvActive
                              ? 'text-yellow-200'
                              : isDcActive
                                ? 'text-yellow-300'
                                : 'text-amber-300'
                            : meHud.cdS2 <= 0
                              ? 'text-emerald-400'
                              : 'text-slate-500'
                    }`}
                  >
                    {isBurrowing
                      ? '潜伏中不可'
                      : isSwingActive
                        ? `加速 (${(meHud.swing / 60).toFixed(1)}s)`
                        : isVolt
                          ? isOvActive
                            ? '∞ Discharge'
                            : `${Math.round(elecPct)}%`
                          : meHud.cdS2 <= 0
                            ? myPack.s2.n
                            : `${(meHud.cdS2 / 60).toFixed(1)}s`}
                  </div>
                </div>
              </div>
              <div className={`bg-[#0B0F17]/85 border border-slate-800 rounded-lg px-2.5 py-2 text-xs flex items-center gap-2 min-w-[92px] ${isBurrowing ? 'opacity-40' : ''}`}>
                {renderSkillIcon('dodge', '回避', isBurrowing || meHud.cdDodge > 0)}
                <div>
                  <div className="text-[10px] text-slate-400 font-mono-num">SPACE</div>
                  <div className={`font-bold leading-tight ${!isBurrowing && meHud.cdDodge <= 0 ? 'text-slate-200' : 'text-slate-500'}`}>
                    {isBurrowing ? '潜伏中不可' : meHud.cdDodge <= 0 ? '回避' : `${(meHud.cdDodge / 60).toFixed(1)}s`}
                  </div>
                </div>
              </div>
              <div
                className={`bg-[#0B0F17]/90 border rounded-lg px-2.5 py-2 text-xs flex items-center gap-2 min-w-[100px] ${
                  isOvActive
                    ? 'border-yellow-300 bg-yellow-950/75'
                    : !isBurrowing && meHud.ult >= 100
                      ? 'border-amber-400'
                      : 'border-slate-800'
                } ${isBurrowing ? 'opacity-40' : ''}`}
              >
                {renderSkillIcon('ult', myPack.u.n, isBurrowing || (!isOvActive && meHud.ult < 100))}
                <div>
                  <div className="text-[10px] text-slate-400 font-mono-num">R</div>
                  <div
                    className={`font-bold leading-tight ${
                      isOvActive
                        ? 'text-yellow-200'
                        : !isBurrowing && meHud.ult >= 100
                          ? 'text-amber-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {isBurrowing
                      ? '潜伏中不可'
                      : isOvActive
                        ? `OV (${(meHud.ovT / 60).toFixed(1)}s)`
                        : meHud.ult >= 100
                          ? myPack.u.n
                          : `${Math.floor(meHud.ult)}%`}
                  </div>
                </div>
              </div>
            </div>
            {isVolt && (
              <div className="w-full max-w-[320px] rounded-md border border-yellow-500/50 bg-[#0B0F17]/90 px-2.5 py-1">
                <div className="flex items-center justify-between text-[10px] font-bold">
                  <span className="text-yellow-300">
                    {isOvActive ? 'OVERVOLTAGE — 電気無限' : '電気ゲージ (Discharge)'}
                  </span>
                  <span className="font-mono-num text-yellow-100">
                    {isOvActive ? '∞' : `${Math.round(elecPct)}%`}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-[width] duration-75 ${
                      isOvActive
                        ? 'bg-yellow-200'
                        : isDcActive
                          ? 'bg-yellow-300'
                          : 'bg-yellow-500'
                    }`}
                    style={{ width: `${elecPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {!isSpectator && isPortrait && (
        <div className="pointer-events-none absolute top-[104px] left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-[#0B0F17]/90 border border-slate-700 text-[11px] text-slate-300 whitespace-nowrap z-10">
          横向き（ランドスケープ）でのプレイを推奨します
        </div>
      )}

      {hud.phase === 'count' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="text-6xl sm:text-7xl font-extrabold text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)] tracking-tight">
            {hud.timer > 15 ? Math.ceil((hud.timer - 15) / 45) : 'FIGHT!'}
          </div>
        </div>
      )}

      {hud.phase === 'roundEnd' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
          <div className="px-8 py-4 rounded-2xl bg-[#0B0F17]/85 border border-slate-700 text-center">
            <div
              className={`text-4xl sm:text-5xl font-extrabold tracking-tight ${
                hud.last < 0
                  ? 'text-slate-300'
                  : isSpectator
                    ? hud.last === 0
                      ? 'text-sky-400'
                      : 'text-rose-400'
                    : hud.last === leftTeam
                      ? 'text-sky-400'
                      : 'text-rose-400'
              }`}
            >
              {hud.last < 0
                ? 'DRAW'
                : isSpectator
                  ? hud.last === 0
                    ? 'BLUE ROUND WIN!'
                    : 'RED ROUND WIN!'
                  : hud.last === leftTeam
                    ? 'ROUND WIN!'
                    : 'ROUND LOSE'}
            </div>
          </div>
        </div>
      )}

      {mode === 'online' && toastMsg && !chatOpen && hud.phase !== 'matchEnd' && (
        <div className="pointer-events-none absolute top-24 left-3 sm:left-6 max-w-xs bg-[#0B0F17]/90 border border-sky-500/40 rounded-lg px-3 py-2 text-xs z-20">
          <span className="font-bold text-sky-400 mr-1.5">{toastMsg.senderName}:</span>
          <span className="text-slate-100 break-words">{toastMsg.text}</span>
        </div>
      )}

      {mode === 'online' && chatOpen && hud.phase !== 'matchEnd' && (
        <div className="absolute top-16 right-3 sm:right-6 w-72 sm:w-80 z-30 shadow-2xl">
          <ChatPanel
            title="ルームチャット"
            messages={room?.chat ?? []}
            myClientId={myClientId}
            compact
            quickPhrases={['ナイス！', 'うまい！', 'もう一回！']}
            onSend={onSendChat}
          />
        </div>
      )}

      {hud.phase === 'matchEnd' && (
        <div className="overlay-scroll absolute inset-0 bg-[#090D14]/85 backdrop-blur-sm flex items-center justify-center p-4 z-30 overflow-y-auto">
          <div className="w-full max-w-lg bg-[#131A26] border border-slate-700 rounded-2xl p-5 sm:p-6 text-center flex flex-col gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-400 mb-1">
                MATCH RESULT · {getBoLabel(activeRules.winRounds)}
              </div>
              <h2
                className={`text-4xl font-extrabold tracking-tight ${
                  isSpectator
                    ? hud.winner === 0
                      ? 'text-sky-400'
                      : 'text-rose-400'
                    : hud.winner === leftTeam
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {isSpectator
                  ? hud.winner === 0
                    ? 'BLUE TEAM WIN!'
                    : 'RED TEAM WIN!'
                  : hud.winner === leftTeam
                    ? 'VICTORY!'
                    : 'DEFEAT...'}
              </h2>
              <div className="mt-2 text-2xl font-mono-num font-bold text-white">
                {hud.wins[leftTeam]} - {hud.wins[rightTeam]}
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                {formatRoomRulesParts(activeRules).join(' · ')}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-left bg-[#0B0F17] border border-slate-800 rounded-xl p-3.5 text-xs">
              <div className="space-y-2">
                {leftPlayers.map((p) => (
                  <div key={p.index}>
                    <div className="font-bold text-sky-400 truncate mb-0.5">
                      {playerNames[p.index] ?? `P${p.index + 1}`}
                    </div>
                    <div className="text-slate-400">
                      与ダメージ: <span className="font-mono-num text-white font-bold">{p.dmgDealt}</span>
                    </div>
                    <div className="text-slate-400">
                      木箱破壊: <span className="font-mono-num text-white font-bold">{p.cratesBroken}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                {rightPlayers.map((p) => (
                  <div key={p.index}>
                    <div className="font-bold text-rose-400 truncate mb-0.5">
                      {playerNames[p.index] ?? `P${p.index + 1}`}
                    </div>
                    <div className="text-slate-400">
                      与ダメージ: <span className="font-mono-num text-white font-bold">{p.dmgDealt}</span>
                    </div>
                    <div className="text-slate-400">
                      木箱破壊: <span className="font-mono-num text-white font-bold">{p.cratesBroken}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {mode === 'online' && (
              <div className="text-left">
                <ChatPanel
                  title="対戦後チャット"
                  messages={room?.chat ?? []}
                  myClientId={myClientId}
                  compact
                  quickPhrases={['GG！', 'ありがとうございました！', 'もう一戦！']}
                  onSend={onSendChat}
                />
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5">
              {mode === 'cpu' ? (
                <button
                  type="button"
                  onClick={handleCpuRestart}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>もう一度対戦</span>
                </button>
              ) : isSpectator ? (
                allFighters.length === 0 && room?.hostId === myClientId ? (
                  <button
                    type="button"
                    onClick={() => gameNet.voteRematch()}
                    className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>キャラ選択へ戻る（再戦設定）</span>
                  </button>
                ) : (
                  <div className="flex-1 py-3 px-4 rounded-xl bg-slate-800/70 border border-slate-700 text-slate-300 font-semibold text-xs flex items-center justify-center">
                    {allFighters.length === 0
                      ? '観戦中：ホストの操作を待機しています'
                      : '観戦中：参加者の再戦選択を待機しています'}
                  </div>
                )
              ) : (
                <button
                  type="button"
                  disabled={Boolean(myRoomPlayer?.rematchVote)}
                  onClick={() => gameNet.voteRematch()}
                  className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {myRoomPlayer?.rematchVote
                      ? allFightersRematch
                        ? 'キャラ選択へ移行中...'
                        : '他プレイヤーの再戦応答待ち...'
                      : '再戦を希望する'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onExitToLobby}
                className="flex-1 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm cursor-pointer"
              >
                ロビーへ戻る
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
