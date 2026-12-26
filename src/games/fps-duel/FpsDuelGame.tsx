import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameComponentProps } from '../registry';
import {
  createGameEngine,
  type GameEngine,
  type GameMode,
  type HudSnapshot,
  type MatchStats,
} from './game/engine';
import {
  FPS_SETTINGS_KEY,
  loadSettings,
  saveSettings,
  TOUCH_LABELS,
  type GameSettings,
  type TouchAction,
} from './game/settings';
import { TitleScreen } from './components/TitleScreen';
import { GameHud } from './components/GameHud';
import { PauseModal } from './components/PauseModal';
import { MatchResultModal } from './components/MatchResultModal';
import { SettingsDrawer } from './components/SettingsDrawer';
import { OnlineModal } from './components/OnlineModal';
import type { OnlineMatch } from './game/net';

export function loadFpsDuelRecordSummary(): string | null {
  try {
    const raw = localStorage.getItem(FPS_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { roundsToWin?: number };
    const r = typeof parsed.roundsToWin === 'number' ? parsed.roundsToWin : 5;
    return `設定保存済み · ${r}ラウンド先取`;
  } catch {
    return null;
  }
}

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  shield: 0,
  maxShield: 0,
  grenades: 1,
  grenadeHeld: false,
  ammo: 17,
  mag: 17,
  reloading: false,
  reloadProgress: 0,
  ads: false,
  playerScore: 0,
  botScore: 0,
  round: 1,
  roundsToWin: 5,
  phase: 'freeze',
  phaseTime: 2,
  roundWinner: null,
  roundReason: null,
  sideSwapped: false,
  weaponId: 'glock19',
  weaponName: 'Glock 19',
  slots: ['glock19', 'knife'],
  isMelee: false,
  isOnline: false,
  roomCode: null,
  pingMs: null,
  crosshairColor: '#92f28a',
  crosshairGap: 6,
  touch: false,
};

function readInviteRoomCode(): string | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('fpsRoom');
    if (!raw) return null;
    const cleaned = raw.trim().toUpperCase();
    return /^[A-Z0-9]{4,8}$/.test(cleaned) ? cleaned : null;
  } catch {
    return null;
  }
}

export default function FpsDuelGame({ onExit }: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const touchLayerRef = useRef<HTMLDivElement | null>(null);
  const stickRef = useRef<HTMLDivElement | null>(null);
  const hurtRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const modeRef = useRef<GameMode>('title');
  const settingsOpenRef = useRef(false);
  const onlineOpenRef = useRef(false);
  const matchResultRef = useRef<MatchStats | null>(null);

  const [mode, setModeState] = useState<GameMode>('title');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(() => readInviteRoomCode());
  const [onlineOpen, setOnlineOpen] = useState<boolean>(() => Boolean(readInviteRoomCode()));
  const [rematchReadyCount, setRematchReadyCount] = useState(0);
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [hitActive, setHitActive] = useState(false);
  const [hitHeadshot, setHitHeadshot] = useState(false);
  const [roundBanner, setRoundBanner] = useState<{
    title: string;
    subtitle: string;
    tone: 'neutral' | 'win' | 'loss' | 'headshot';
  } | null>(null);
  const [matchResult, setMatchResult] = useState<MatchStats | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [selectedBtn, setSelectedBtn] = useState<TouchAction>('fire');

  const hitTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const setMode = useCallback((next: GameMode, fromGesture = false) => {
    modeRef.current = next;
    setModeState(next);
    document.body.dataset.state =
      matchResultRef.current && next === 'playing'
        ? 'gameover'
        : next === 'layout'
          ? 'paused'
          : next;
    engineRef.current?.setMode(next, fromGesture);
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleAutoJoinConsumed = useCallback(() => {
    setInviteRoomCode(null);
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('fpsRoom')) {
        params.delete('fpsRoom');
        const rest = params.toString();
        const nextUrl = window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash;
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  useEffect(() => {
    settingsOpenRef.current = settingsOpen;
  }, [settingsOpen]);

  useEffect(() => {
    onlineOpenRef.current = onlineOpen;
  }, [onlineOpen]);

  useEffect(() => {
    const mountEl = mountRef.current;
    const touchLayer = touchLayerRef.current;
    const stickEl = stickRef.current;
    if (!mountEl || !touchLayer || !stickEl) return;

    const initial = loadSettings();
    const engine = createGameEngine(mountEl, touchLayer, stickEl, initial, {
      onHud: setHud,
      onHitMarker: (isHeadshot) => {
        setHitActive(true);
        setHitHeadshot(isHeadshot);
        if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
        hitTimerRef.current = window.setTimeout(() => setHitActive(false), 120);
      },
      onRoundBanner: (title, subtitle, tone) => {
        setRoundBanner({ title, subtitle, tone });
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        const duration = tone === 'neutral' ? 1400 : 2200;
        bannerTimerRef.current = window.setTimeout(() => setRoundBanner(null), duration);
      },
      onMatchEnd: (stats) => {
        matchResultRef.current = stats;
        setMatchResult(stats);
        setRematchReadyCount(0);
        document.body.dataset.state = 'gameover';
      },
      onRematchStart: () => {
        if (matchResultRef.current) {
          matchResultRef.current = null;
          setMatchResult(null);
          setRematchReadyCount(0);
          setMode('playing', false);
        }
      },
      onNotice: (msg) => {
        setNotice(msg);
        if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
      },
      onHurtOpacity: (val) => {
        if (hurtRef.current) hurtRef.current.style.opacity = String(val);
      },
      onModeRequest: (next) => {
        setMode(next);
      },
      onSelectTouchButton: (a) => {
        setSelectedBtn(a);
      },
      onWebglError: setWebglError,
    });
    engineRef.current = engine;
    setMode('title');

    return () => {
      if (hitTimerRef.current) window.clearTimeout(hitTimerRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      engine.dispose();
      engineRef.current = null;
      delete document.body.dataset.state;
    };
  }, [setMode]);

  const startFreshMatch = useCallback(
    (fromGesture = true) => {
      if (hud.isOnline) {
        engineRef.current?.resetMatch();
        return;
      }
      matchResultRef.current = null;
      setMatchResult(null);
      engineRef.current?.resetMatch();
      setMode('playing', fromGesture);
    },
    [hud.isOnline, setMode],
  );

  const returnToTitle = useCallback(() => {
    matchResultRef.current = null;
    setMatchResult(null);
    setRematchReadyCount(0);
    if (hud.isOnline) {
      engineRef.current?.leaveOnlineMatch();
    } else {
      engineRef.current?.resetMatch();
    }
    setMode('title');
  }, [hud.isOnline, setMode]);

  const handleExitToHub = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // ignore
      }
    }
    if (hud.isOnline) {
      engineRef.current?.leaveOnlineMatch();
    }
    onExit?.();
  }, [hud.isOnline, onExit]);

  const handleOnlineMatched = useCallback(
    (session: OnlineMatch) => {
      setOnlineOpen(false);
      matchResultRef.current = null;
      setMatchResult(null);
      setRematchReadyCount(0);
      engineRef.current?.startOnlineMatch(session);
      setMode('playing', true);
    },
    [setMode],
  );

  const handleOpponentLeft = useCallback(
    (reason: string) => {
      matchResultRef.current = null;
      setMatchResult(null);
      setRematchReadyCount(0);
      engineRef.current?.leaveOnlineMatch();
      setMode('title');
      setNotice(reason);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4500);
    },
    [setMode],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpenRef.current) {
        if (e.code === 'Escape') {
          setSettingsOpen(false);
        }
        return;
      }
      if (onlineOpenRef.current) {
        if (e.code === 'Escape') {
          setOnlineOpen(false);
        }
        return;
      }
      if (matchResultRef.current && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        startFreshMatch(true);
        return;
      }
      if (modeRef.current === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        setMode('playing', true);
        return;
      }
      if (e.code === 'KeyM' && modeRef.current !== 'layout') {
        handleToggleMute();
        return;
      }
      if ((e.code === 'Escape' || e.code === 'KeyP') && modeRef.current !== 'layout') {
        if (matchResultRef.current) return;
        if (modeRef.current === 'playing') {
          e.preventDefault();
          setMode('paused');
        } else if (modeRef.current === 'paused') {
          e.preventDefault();
          setMode('playing', true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setMode, startFreshMatch, handleToggleMute]);

  const showTouchLayer = mode === 'layout' || (mode === 'playing' && hud.touch && !matchResult);

  return (
    <main className="fps-duel-root fixed inset-0 h-[100dvh] w-full overflow-hidden bg-[#141817] text-[#efe3c8] touch-none select-none">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="fixed inset-0 h-full w-full" />

      {/* Touch input layer (below GameHud z-20 so Pause/Mute stay clickable) */}
      <div
        ref={touchLayerRef}
        className={`fixed inset-0 z-10 touch-none select-none ${showTouchLayer ? 'block' : 'hidden'}`}
      >
        <div
          ref={stickRef}
          className="pointer-events-none fixed hidden h-[120px] w-[120px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#efe3c8]/45"
          style={{ backgroundColor: 'rgba(16, 20, 19, 0.28)' }}
        />
      </div>

      {/* Layout editor bar */}
      {mode === 'layout' && (
        <div
          className="fixed left-1/2 top-3 z-40 flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded border border-[#efe3c8]/25 px-4 py-2 text-[#efe3c8] shadow-xl"
          style={{ backgroundColor: 'rgba(20, 26, 25, 0.9)' }}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <span className="text-xs font-bold tracking-wide text-[#e8a33d]">
            {TOUCH_LABELS[selectedBtn]} の大きさ
          </span>
          <input
            type="range"
            aria-label={`${TOUCH_LABELS[selectedBtn]} の大きさ`}
            min={44}
            max={130}
            step={2}
            value={settings.layout[selectedBtn][2]}
            onChange={(e) => {
              const size = Number(e.target.value);
              const next: GameSettings = {
                ...settings,
                layout: {
                  ...settings.layout,
                  [selectedBtn]: [
                    settings.layout[selectedBtn][0],
                    settings.layout[selectedBtn][1],
                    size,
                  ],
                },
              };
              handleSettingsChange(next);
            }}
            className="fps-range h-5 w-24 cursor-pointer"
          />
          <span className="w-10 text-right text-xs tabular-nums text-[#c9bca0]">
            {Math.round(settings.layout[selectedBtn][2])}px
          </span>
          <span className="hidden h-4 w-px bg-[#efe3c8]/20 sm:block" />
          <span className="text-xs font-bold text-[#c9bca0]">全体</span>
          <input
            type="range"
            aria-label="全ボタンの倍率"
            min={0.6}
            max={1.6}
            step={0.05}
            value={settings.btnScale}
            onChange={(e) =>
              handleSettingsChange({ ...settings, btnScale: Number(e.target.value) })
            }
            className="fps-range h-5 w-20 cursor-pointer"
          />
          <span className="w-10 text-right text-xs tabular-nums text-[#c9bca0]">
            {Math.round(settings.btnScale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => {
              saveSettings(settings);
              setMode('paused');
              setSettingsOpen(true);
            }}
            className="min-h-[34px] rounded bg-[#e8a33d] px-3.5 py-1 text-xs font-bold text-[#181f1e] hover:bg-[#f0b04e]"
          >
            配置を保存
          </button>
        </div>
      )}

      {/* WebGL error fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181f1e] p-6 text-center">
          <div className="max-w-md space-y-4 rounded border border-[#efe3c8]/20 bg-[#232c2a] p-6">
            <div>
              <h1 className="mb-2 text-xl font-bold text-[#e8a33d]">描画エラー</h1>
              <p className="text-sm text-[#efe3c8]">{webglError}</p>
            </div>
            {onExit && (
              <button
                type="button"
                onClick={handleExitToHub}
                className="rounded border border-[#efe3c8]/30 bg-[#283331] px-5 py-2 text-sm font-bold text-[#efe3c8] hover:bg-[#34423f]"
              >
                ロビーへ戻る
              </button>
            )}
          </div>
        </div>
      )}

      {/* Title Screen */}
      {!webglError && mode === 'title' && !settingsOpen && !onlineOpen && (
        <TitleScreen
          onStart={() => {
            if (hud.isOnline) engineRef.current?.leaveOnlineMatch();
            setMode('playing', true);
          }}
          onOpenOnline={() => setOnlineOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onExit={onExit ? handleExitToHub : undefined}
        />
      )}

      {/* Title disconnect/info notice */}
      {!webglError && mode === 'title' && !onlineOpen && notice && (
        <div
          className="pointer-events-none fixed left-1/2 top-6 z-30 -translate-x-1/2 rounded border border-[#e8a33d]/50 px-4 py-2 text-sm font-bold text-[#efe3c8] shadow-lg"
          style={{ backgroundColor: 'rgba(20, 26, 25, 0.92)' }}
        >
          {notice}
        </div>
      )}

      {/* Active HUD */}
      {!webglError && mode === 'playing' && !matchResult && (
        <GameHud
          hud={hud}
          hitActive={hitActive}
          hitHeadshot={hitHeadshot}
          roundBanner={roundBanner}
          notice={notice}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={() => setMode('paused')}
          onSwitchWeapon={(id) => engineRef.current?.switchWeapon(id)}
          hurtRef={hurtRef}
        />
      )}

      {/* Match Result Modal */}
      {!webglError && matchResult && (
        <MatchResultModal
          stats={matchResult}
          isOnline={hud.isOnline}
          rematchReadyCount={rematchReadyCount}
          onRematch={() => startFreshMatch(true)}
          onTitle={returnToTitle}
        />
      )}

      {/* Pause Modal */}
      {!webglError && mode === 'paused' && !settingsOpen && !matchResult && (
        <PauseModal
          playerScore={hud.playerScore}
          botScore={hud.botScore}
          isOnline={hud.isOnline}
          onResume={() => setMode('playing', true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onReset={() => startFreshMatch(true)}
          onTitle={returnToTitle}
          onExit={onExit ? handleExitToHub : undefined}
        />
      )}

      {/* Online Lobby Modal */}
      <OnlineModal
        open={onlineOpen}
        defaultRoundsToWin={settings.roundsToWin}
        autoJoinRoomCode={inviteRoomCode}
        onAutoJoinConsumed={handleAutoJoinConsumed}
        onClose={() => setOnlineOpen(false)}
        onMatched={handleOnlineMatched}
        onOpponentLeft={handleOpponentLeft}
        onRematchStatus={(ready) => setRematchReadyCount(ready.length)}
      />

      {/* Settings Drawer */}
      <SettingsDrawer
        open={settingsOpen}
        settings={settings}
        onChange={handleSettingsChange}
        onClose={() => setSettingsOpen(false)}
        onEditLayout={() => {
          setSettingsOpen(false);
          setMode('layout');
        }}
      />
    </main>
  );
}
