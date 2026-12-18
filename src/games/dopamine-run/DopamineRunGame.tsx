import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Pause,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ActionState, ParkourEngine } from './game/ParkourEngine';
import { JumpActionIcon, SlideActionIcon } from './components/ParkourIcons';
import ParkourLayoutEditor, {
  computeParkourButtonGeoms,
  ParkourCustomLayout,
} from './components/ParkourLayoutEditor';

const INITIAL_ACTION_STATE: ActionState = {
  crouching: false,
  sliding: false,
  wallRunning: false,
  jumpPressed: false,
  slidePressed: false,
};

export const DOPAMINE_RUN_STORAGE_KEY_BEST = 'haikyo_run_best_v1';
const STORAGE_KEY_SETTINGS = 'haikyo_run_settings_v1';
const DEFAULT_BRIGHTNESS = 1.0;

interface StoredParkourSettings {
  brightness: number;
  hudLayout: ParkourCustomLayout;
}

function loadSettings(): StoredParkourSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) {
      return { brightness: DEFAULT_BRIGHTNESS, hudLayout: {} };
    }
    const parsed = JSON.parse(raw) as {
      brightness?: unknown;
      hudLayout?: unknown;
    };
    const brightness =
      typeof parsed.brightness === 'number' && Number.isFinite(parsed.brightness)
        ? Math.max(0.5, Math.min(2.0, parsed.brightness))
        : DEFAULT_BRIGHTNESS;
    const hudLayout: ParkourCustomLayout = {};
    if (parsed.hudLayout && typeof parsed.hudLayout === 'object') {
      const obj = parsed.hudLayout as Record<string, unknown>;
      (['jump', 'slide'] as const).forEach((id) => {
        const entry = obj[id] as { x?: unknown; y?: unknown; scale?: unknown } | undefined;
        if (
          entry &&
          typeof entry.x === 'number' &&
          Number.isFinite(entry.x) &&
          typeof entry.y === 'number' &&
          Number.isFinite(entry.y)
        ) {
          const scale =
            typeof entry.scale === 'number' && Number.isFinite(entry.scale)
              ? Math.max(0.5, Math.min(1.8, entry.scale))
              : 1;
          hudLayout[id] = {
            x: Math.max(0, Math.min(1, entry.x)),
            y: Math.max(0, Math.min(1, entry.y)),
            scale,
          };
        }
      });
    }
    return { brightness, hudLayout };
  } catch {
    return { brightness: DEFAULT_BRIGHTNESS, hudLayout: {} };
  }
}

function saveSettings(next: StoredParkourSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export interface DopamineRunBestRecord {
  distance: number;
  gates: number;
}

export function loadDopamineRunBest(): DopamineRunBestRecord {
  try {
    const raw = localStorage.getItem(DOPAMINE_RUN_STORAGE_KEY_BEST);
    if (!raw) return { distance: 0, gates: 0 };
    const parsed = JSON.parse(raw) as Partial<DopamineRunBestRecord>;
    return {
      distance: typeof parsed.distance === 'number' ? parsed.distance : 0,
      gates: typeof parsed.gates === 'number' ? parsed.gates : 0,
    };
  } catch {
    return { distance: 0, gates: 0 };
  }
}

export interface DopamineRunGameProps {
  onExit?: () => void;
}

export default function DopamineRunGame({ onExit }: DopamineRunGameProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ParkourEngine | null>(null);
  const timeRef = useRef<HTMLDivElement | null>(null);
  const distanceRef = useRef<HTMLSpanElement | null>(null);
  const gatesRef = useRef<HTMLSpanElement | null>(null);
  const initialSettings = useMemo(() => loadSettings(), []);
  const bestRef = useRef<DopamineRunBestRecord>(loadDopamineRunBest());

  const [isTouch] = useState<boolean>(
    () => typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
  );
  const [gameState, setGameState] = useState<'ready' | 'running' | 'paused'>('ready');
  const [actionState, setActionState] = useState<ActionState>(INITIAL_ACTION_STATE);
  const [best, setBest] = useState<DopamineRunBestRecord>(() => bestRef.current);
  const [muted, setMuted] = useState(false);
  const [brightness, setBrightness] = useState<number>(initialSettings.brightness);
  const [hudLayout, setHudLayout] = useState<ParkourCustomLayout>(initialSettings.hudLayout);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);
  const [viewport, setViewport] = useState(() => ({
    w: typeof document !== 'undefined' ? document.documentElement.clientWidth || window.innerWidth : 1280,
    h: typeof document !== 'undefined' ? document.documentElement.clientHeight || window.innerHeight : 720,
  }));
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [bannerVariant, setBannerVariant] = useState<'gate' | 'respawn'>('gate');
  const [gateFlash, setGateFlash] = useState(false);
  const bannerTimerRef = useRef<number | null>(null);
  const gateFlashTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const updateSize = () => {
      const el = rootRef.current;
      const w = el ? el.clientWidth : document.documentElement.clientWidth || window.innerWidth;
      const h = el ? el.clientHeight : document.documentElement.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && rootRef.current) ro.observe(rootRef.current);
    window.addEventListener('resize', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, []);

  const buttonGeoms = useMemo(
    () => computeParkourButtonGeoms(viewport.w, viewport.h, isTouch, hudLayout),
    [viewport.w, viewport.h, isTouch, hudLayout]
  );

  const syncBestState = useCallback(() => {
    setBest((prev) =>
      prev.distance === bestRef.current.distance && prev.gates === bestRef.current.gates
        ? prev
        : { ...bestRef.current }
    );
  }, []);

  const showBanner = useCallback((msg: string, variant: 'gate' | 'respawn') => {
    setBannerText(msg);
    setBannerVariant(variant);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerText(null);
    }, 1500);
  }, []);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new ParkourEngine(
      mount,
      {
        onMetricsUpdate: (time, distance, gates) => {
          if (timeRef.current) {
            timeRef.current.textContent = time.toFixed(2);
          }
          if (distanceRef.current) {
            distanceRef.current.textContent = `${distance}m`;
          }
          if (gatesRef.current) {
            gatesRef.current.textContent = `ゲート ${gates}`;
          }
          if (distance > bestRef.current.distance || gates > bestRef.current.gates) {
            bestRef.current = {
              distance: Math.max(bestRef.current.distance, distance),
              gates: Math.max(bestRef.current.gates, gates),
            };
            try {
              localStorage.setItem(DOPAMINE_RUN_STORAGE_KEY_BEST, JSON.stringify(bestRef.current));
            } catch {
              // Ignore storage quota errors
            }
          }
        },
        onActionStateChange: setActionState,
        onPauseRequest: () => {
          syncBestState();
          setGameState('paused');
        },
        onGatePass: (gateIndex) => {
          syncBestState();
          setGateFlash(true);
          if (gateFlashTimerRef.current !== null) {
            window.clearTimeout(gateFlashTimerRef.current);
          }
          gateFlashTimerRef.current = window.setTimeout(() => {
            setGateFlash(false);
          }, 460);
          showBanner(`残響 · ゲート ${gateIndex}`, 'gate');
        },
        onFallRespawn: () => {
          showBanner('直前のゲートへ復帰', 'respawn');
        },
      },
      isTouch
    );

    engine.setBrightness(loadSettings().brightness);
    engineRef.current = engine;
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      if (gateFlashTimerRef.current !== null) {
        window.clearTimeout(gateFlashTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [isTouch, showBanner, syncBestState]);

  const handleStartOrResume = useCallback(() => {
    setSettingsOpen(false);
    setLayoutEditorOpen(false);
    setGameState('running');
    engineRef.current?.start();
  }, []);

  const handleRestart = useCallback(() => {
    engineRef.current?.fullReset();
    if (timeRef.current) timeRef.current.textContent = '0.00';
    if (distanceRef.current) distanceRef.current.textContent = '0m';
    if (gatesRef.current) gatesRef.current.textContent = 'ゲート 0';
    setActionState(INITIAL_ACTION_STATE);
    syncBestState();
    setSettingsOpen(false);
    setLayoutEditorOpen(false);
    setGameState('running');
    engineRef.current?.start();
  }, [syncBestState]);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
    syncBestState();
    setGameState('paused');
  }, [syncBestState]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleBrightnessChange = useCallback(
    (nextValue: number) => {
      const clamped = Math.max(0.5, Math.min(2.0, Math.round(nextValue * 100) / 100));
      setBrightness(clamped);
      engineRef.current?.setBrightness(clamped);
      saveSettings({ brightness: clamped, hudLayout });
    },
    [hudLayout]
  );

  const handleSaveLayout = useCallback(
    (nextLayout: ParkourCustomLayout) => {
      setHudLayout(nextLayout);
      saveSettings({ brightness, hudLayout: nextLayout });
      setLayoutEditorOpen(false);
    },
    [brightness]
  );

  const handleToggleSettings = useCallback(() => {
    if (gameState === 'running') {
      engineRef.current?.pause();
      syncBestState();
      setGameState('paused');
      setSettingsOpen(true);
      return;
    }
    setSettingsOpen((prev) => !prev);
  }, [gameState, syncBestState]);

  const actionButtonBase =
    'group fixed flex flex-col items-center justify-center rounded-full border-2 transition-transform duration-150 select-none touch-none';

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 w-full h-full overflow-hidden bg-[#162426] text-[#e4ecea] touch-none select-none"
      style={{ fontFamily: '"Zen Kaku Gothic New", "Hiragino Sans", "Noto Sans JP", sans-serif' }}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Peripheral Gate Resonance Vignette Flash (leaves center sightline 100% clear) */}
      {gameState === 'running' && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 z-10 transition-opacity duration-300 ${
            gateFlash ? 'opacity-100' : 'opacity-0'
          } bg-[radial-gradient(circle_at_center,transparent_58%,rgba(100,240,203,0.16)_84%,rgba(232,84,30,0.32)_100%)]`}
        />
      )}

      {/* Minimal Center Reticle while running */}
      {gameState === 'running' && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 flex items-center justify-center z-10"
        >
          <div
            className={`rounded-full transition-all duration-150 ${
              gateFlash
                ? 'w-2.5 h-2.5 bg-[#7ef2d2] shadow-[0_0_12px_rgba(126,242,210,0.9)]'
                : actionState.wallRunning
                ? 'w-1.5 h-1.5 bg-[#e8541e]'
                : actionState.sliding
                ? 'w-1.5 h-1.5 bg-[#7cd4c6]'
                : 'w-1.5 h-1.5 bg-[#e4ecea]/65'
            }`}
          />
        </div>
      )}

      {/* Top HUD Bar */}
      <header className="pointer-events-none fixed top-0 left-0 right-0 z-20 flex items-start justify-between px-3 pt-[calc(env(safe-area-inset-top,0px)+12px)] sm:px-5">
        {/* Elapsed Time */}
        <div className="bg-[#112023]/88 border border-[#4b7578]/45 px-3.5 py-2 rounded-sm shadow-sm">
          <div
            ref={timeRef}
            className="font-mono-hud text-xl sm:text-2xl font-bold leading-none tracking-tight text-[#e7f0ee]"
          >
            0.00
          </div>
        </div>

        {/* Distance, Gate & Utility Actions */}
        <div className="flex items-center gap-2">
          <div
            className={`bg-[#112023]/88 px-3.5 py-2 rounded-sm shadow-sm flex items-center gap-2.5 border transition-colors duration-200 ${
              gateFlash ? 'border-[#64f0cb]/85' : 'border-[#4b7578]/45'
            }`}
          >
            <span
              ref={distanceRef}
              className="font-mono-hud text-lg sm:text-xl font-bold leading-none text-[#e7f0ee]"
            >
              0m
            </span>
            <span aria-hidden="true" className="text-[#5e8a8d] text-sm">
              ·
            </span>
            <span
              ref={gatesRef}
              className={`font-mono-hud text-sm sm:text-base font-medium leading-none transition-all duration-200 ${
                gateFlash ? 'text-[#7ef2d2] scale-105 font-bold' : 'text-[#9cc2bf]'
              }`}
            >
              ゲート 0
            </span>
          </div>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? '音声をオンにする' : '音声をミュートする'}
            className="pointer-events-auto flex items-center justify-center w-10 h-10 bg-[#112023]/88 border border-[#4b7578]/45 rounded-sm text-[#c4dbd8] hover:text-white hover:border-[#78aba9] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleToggleSettings}
            aria-label="設定を開く"
            className={`pointer-events-auto flex items-center justify-center w-10 h-10 bg-[#112023]/88 border rounded-sm transition-colors cursor-pointer ${
              settingsOpen
                ? 'border-[#e8541e] text-white'
                : 'border-[#4b7578]/45 text-[#c4dbd8] hover:text-white hover:border-[#78aba9]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {isTouch && gameState === 'running' && (
            <button
              type="button"
              onClick={handlePause}
              aria-label="一時停止"
              className="pointer-events-auto flex items-center justify-center w-10 h-10 bg-[#112023]/88 border border-[#4b7578]/45 rounded-sm text-[#c4dbd8] hover:text-white hover:border-[#78aba9] transition-colors cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Checkpoint / Respawn Toast */}
      {bannerText && gameState === 'running' && (
        <div
          className={`pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-sm text-xs sm:text-sm font-bold tracking-wider transition-all duration-150 ${
            bannerVariant === 'gate'
              ? 'bg-[#102426]/92 border border-[#64f0cb]/70 text-[#b9f7e7] shadow-[0_0_20px_rgba(100,240,203,0.22)]'
              : 'bg-[#1f1816]/92 border border-[#e8541e]/65 text-[#f2dad0]'
          }`}
        >
          {bannerText}
        </div>
      )}

      {/* Action Buttons: Slide (滑) & Jump (跳) with customizable position & size */}
      {gameState === 'running' && (
        <div
          className="fixed inset-0 z-20 pointer-events-none"
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Slide / Crouch Button */}
          <button
            type="button"
            data-action="slide"
            aria-label="しゃがみ・スライディング"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.pointerType !== 'touch') {
                engineRef.current?.setSlidePressed(true);
              }
            }}
            onPointerUp={(e) => {
              if (e.pointerType !== 'touch') {
                engineRef.current?.setSlidePressed(false);
              }
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== 'touch') {
                engineRef.current?.setSlidePressed(false);
              }
            }}
            onPointerCancel={() => engineRef.current?.setSlidePressed(false)}
            style={{
              left: buttonGeoms.slide.cx - buttonGeoms.slide.r,
              top: buttonGeoms.slide.cy - buttonGeoms.slide.r,
              width: buttonGeoms.slide.size,
              height: buttonGeoms.slide.size,
            }}
            className={`${actionButtonBase} pointer-events-auto no-touch-callout ${
              isTouch ? '' : 'opacity-85'
            } ${
              actionState.slidePressed || actionState.sliding || actionState.crouching
                ? 'bg-[#2a1f1c]/92 border-[#e8541e] scale-95 shadow-[0_0_18px_rgba(232,84,30,0.35)]'
                : 'bg-[#122226]/86 border-[#598689]/60 shadow-[0_6px_20px_rgba(0,0,0,0.38)]'
            }`}
          >
            <span className="pointer-events-none flex flex-col items-center justify-center">
              <SlideActionIcon
                style={{
                  width: Math.round((isTouch ? 32 : 28) * buttonGeoms.slide.scale),
                  height: Math.round((isTouch ? 32 : 28) * buttonGeoms.slide.scale),
                }}
                active={actionState.slidePressed || actionState.sliding || actionState.crouching}
              />
              <span
                style={{
                  fontSize: `${Math.max(9, Math.round(11 * Math.min(1.25, Math.max(0.75, buttonGeoms.slide.scale))))}px`,
                }}
                className="mt-0.5 font-bold tracking-wider leading-none text-[#d7e6e4]"
              >
                滑{!isTouch && <span className="ml-1 text-[10px] font-mono-hud text-[#8ab0ad]">C</span>}
              </span>
            </span>
          </button>

          {/* Jump / Wall-Kick Button */}
          <button
            type="button"
            data-action="jump"
            aria-label="ジャンプ・壁キック"
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => {
              if (e.pointerType !== 'touch') {
                engineRef.current?.triggerJump();
              }
            }}
            style={{
              left: buttonGeoms.jump.cx - buttonGeoms.jump.r,
              top: buttonGeoms.jump.cy - buttonGeoms.jump.r,
              width: buttonGeoms.jump.size,
              height: buttonGeoms.jump.size,
            }}
            className={`${actionButtonBase} pointer-events-auto no-touch-callout ${
              isTouch ? '' : 'opacity-85'
            } ${
              actionState.jumpPressed || actionState.wallRunning
                ? 'bg-[#2a1f1c]/92 border-[#e8541e] scale-95 shadow-[0_0_18px_rgba(232,84,30,0.35)]'
                : 'bg-[#122226]/86 border-[#6f9fa2]/70 shadow-[0_6px_20px_rgba(0,0,0,0.38)]'
            }`}
          >
            <span className="pointer-events-none flex flex-col items-center justify-center">
              <JumpActionIcon
                style={{
                  width: Math.round((isTouch ? 36 : 32) * buttonGeoms.jump.scale),
                  height: Math.round((isTouch ? 36 : 32) * buttonGeoms.jump.scale),
                }}
                active={actionState.jumpPressed || actionState.wallRunning}
              />
              <span
                style={{
                  fontSize: `${Math.max(9, Math.round(11 * Math.min(1.25, Math.max(0.75, buttonGeoms.jump.scale))))}px`,
                }}
                className="mt-0.5 font-bold tracking-wider leading-none text-[#d7e6e4]"
              >
                跳
                {!isTouch && (
                  <span className="ml-1 text-[10px] font-mono-hud text-[#8ab0ad]">SPC</span>
                )}
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Start / Pause Overlay */}
      {gameState !== 'running' && (
        <div
          className={`fixed inset-0 z-30 overflow-y-auto overscroll-contain overlay-scroll px-4 py-4 sm:px-6 sm:py-8 transition-colors duration-200 ${
            settingsOpen && gameState === 'paused' ? 'bg-[#0b1618]/65' : 'bg-[#0b1618]/90'
          }`}
        >
          {/* Generated Atmospheric Key Visual on Start Screen */}
          {gameState === 'ready' && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 overflow-hidden bg-gradient-to-br from-[#13292c] via-[#1c383b] to-[#0b1618]"
            >
              <img
                src="/src/assets/images/dopamine_run_key_visual_1796894256762.jpg"
                alt="青緑の霧に包まれた廃都市とゲートを見据えるランナー"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="w-full h-full object-cover object-center opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#091315]/95 via-[#0d1c1f]/65 to-[#091315]/80" />
            </div>
          )}

          {onExit && (
            <div className="relative z-20 mb-3 flex items-center justify-start">
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-2 rounded-sm border border-[#4b7578]/55 bg-[#102023]/90 px-3.5 py-2 text-xs font-bold text-[#d7e6e4] transition-colors hover:border-[#78aba9] hover:text-white cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                DopadopaRoomへ戻る
              </button>
            </div>
          )}

          <div className="relative z-10 min-h-[calc(100%-3rem)] w-full flex flex-col items-center">
            <div className="my-auto max-w-lg [@media(max-height:540px)]:max-w-3xl w-full flex flex-col [@media(max-height:540px)]:grid [@media(max-height:540px)]:grid-cols-[1.05fr_0.95fr] items-center gap-4 sm:gap-5 [@media(max-height:540px)]:gap-5 text-center [@media(max-height:540px)]:text-left">
              {/* Primary Title, Description & Start CTA */}
              <div className="w-full flex flex-col items-center [@media(max-height:540px)]:items-start gap-3 sm:gap-4">
                <div className="space-y-1.5">
                  <h1 className="text-3xl sm:text-5xl [@media(max-height:540px)]:text-3xl font-black tracking-tight text-[#ecf3f1]">
                    {gameState === 'paused' ? '一時停止' : 'DopamineRun'}
                  </h1>
                  <div className="font-mono-hud text-xs sm:text-sm text-[#8bb2af] flex items-center justify-center [@media(max-height:540px)]:justify-start gap-2.5">
                    <span>最高距離 {best.distance}m</span>
                    <span aria-hidden="true">·</span>
                    <span>最多ゲート {best.gates}</span>
                  </div>
                </div>

                <div className="w-full h-px bg-[#4a7478]/40" />

                <p className="text-xs sm:text-[15px] leading-relaxed text-[#d1dfdc] max-w-[32em]">
                  {gameState === 'paused' ? (
                    <>
                      走りを再開するか、最初からコースを走り直すことができます。
                      オレンジのゲートを通過するとチェックポイントが更新されます。
                    </>
                  ) : (
                    <>
                      青緑の霧に沈む岩山と廃都市を駆け抜ける一人称パルクール。
                      壁に向かって跳ぶと壁走り、壁走り中のジャンプで壁キック。落下時は直前のゲートから再開します。
                    </>
                  )}
                </p>

                <div className="flex flex-wrap items-center justify-center [@media(max-height:540px)]:justify-start gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleStartOrResume}
                    className="px-9 py-3 sm:py-3.5 bg-[#e8541e] hover:bg-[#f26530] active:scale-[0.98] text-white font-bold text-base sm:text-lg rounded-sm transition-all cursor-pointer shadow-[0_6px_22px_rgba(232,84,30,0.35)] whitespace-nowrap shrink-0"
                  >
                    {gameState === 'paused' ? '続ける' : 'スタート'}
                  </button>

                  {gameState === 'paused' && (
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="px-5 py-3 sm:py-3.5 bg-[#193034] hover:bg-[#223f44] border border-[#4b7578]/60 text-[#d7e6e4] font-bold text-sm sm:text-base rounded-sm transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-4 h-4" />
                      最初から
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((prev) => !prev)}
                    className={`px-5 py-3 sm:py-3.5 border font-bold text-sm sm:text-base rounded-sm transition-colors cursor-pointer flex items-center gap-2 whitespace-nowrap shrink-0 ${
                      settingsOpen
                        ? 'bg-[#263e42] border-[#e8541e] text-white'
                        : 'bg-[#193034] hover:bg-[#223f44] border-[#4b7578]/60 text-[#d7e6e4]'
                    }`}
                  >
                    <Settings className="w-4 h-4" />
                    設定
                  </button>
                </div>

                {settingsOpen && (
                  <div className="w-full max-w-sm bg-[#112124]/95 border border-[#4a7478]/60 rounded-sm p-4 text-left space-y-3 shadow-lg">
                    <div className="flex items-center justify-between gap-3">
                      <label
                        htmlFor="dopamine-brightness-slider"
                        className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#e7f0ee]"
                      >
                        <Sun className="w-4 h-4 text-[#e8541e]" />
                        画面の明るさ
                      </label>
                      <span className="font-mono-hud text-xs sm:text-sm font-bold text-[#7ef2d2]">
                        {Math.round(brightness * 100)}%
                      </span>
                    </div>

                    <input
                      id="dopamine-brightness-slider"
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={brightness}
                      onChange={(e) => handleBrightnessChange(Number(e.target.value))}
                      className="w-full accent-[#e8541e] cursor-pointer"
                    />

                    <div className="flex items-center justify-between text-[11px] text-[#8ab0ad]">
                      <span>暗め (50%)</span>
                      <button
                        type="button"
                        onClick={() => handleBrightnessChange(DEFAULT_BRIGHTNESS)}
                        className="text-[#c4dbd8] hover:text-white underline cursor-pointer"
                      >
                        標準に戻す (100%)
                      </button>
                      <span>明るめ (200%)</span>
                    </div>

                    <div className="pt-2.5 border-t border-[#4a7478]/35">
                      <button
                        type="button"
                        onClick={() => setLayoutEditorOpen(true)}
                        className="w-full flex items-center justify-center gap-2 px-3.5 py-2 bg-[#182e32] hover:bg-[#213d42] border border-[#598689]/65 hover:border-[#64f0cb]/80 rounded-sm text-xs sm:text-sm font-bold text-[#e7f0ee] transition-colors cursor-pointer"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-[#e8541e]" />
                        ボタン配置・サイズ編集
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Controls Summary with Custom Icons */}
              <div className="w-full bg-[#112124]/88 border border-[#4a7478]/45 rounded-sm p-3.5 sm:p-4 text-left space-y-2.5 sm:space-y-3 text-xs sm:text-sm text-[#c4d6d3]">
                {isTouch ? (
                  <p className="leading-relaxed">
                    左側ドラッグで移動、右側ドラッグで視点操作。右下の専用ボタンでジャンプとしゃがみ・スライディングを行います。
                  </p>
                ) : (
                  <p className="leading-relaxed">
                    <span className="font-mono-hud text-[#e6f2f0]">WASD</span> 移動{' '}
                    <span className="text-[#5e8a8d] mx-1">/</span>{' '}
                    <span className="font-mono-hud text-[#e6f2f0]">マウス</span> 視点{' '}
                    <span className="text-[#5e8a8d] mx-1">/</span>{' '}
                    <span className="font-mono-hud text-[#e6f2f0]">Space</span> ジャンプ{' '}
                    <span className="text-[#5e8a8d] mx-1">/</span>{' '}
                    <span className="font-mono-hud text-[#e6f2f0]">Shift</span> ダッシュ{' '}
                    <span className="text-[#5e8a8d] mx-1">/</span>{' '}
                    <span className="font-mono-hud text-[#e6f2f0]">C</span> しゃがみ・スライディング（低い天井はしゃがんで通過）
                  </p>
                )}

                <div className="pt-2 border-t border-[#4a7478]/30 flex items-center justify-center [@media(max-height:540px)]:justify-start gap-6 sm:gap-8">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-[#0e1b1d] border border-[#5d8c8f]/60 flex items-center justify-center shrink-0">
                      <JumpActionIcon className="w-6 h-6" />
                    </div>
                    <div className="leading-tight">
                      <div className="font-bold text-[#e4ecea] text-xs">跳 / ジャンプ</div>
                      <div className="text-[11px] text-[#8ab0ad]">壁走り・壁キック</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-[#0e1b1d] border border-[#5d8c8f]/60 flex items-center justify-center shrink-0">
                      <SlideActionIcon className="w-6 h-6" />
                    </div>
                    <div className="leading-tight">
                      <div className="font-bold text-[#e4ecea] text-xs">滑 / スライド</div>
                      <div className="text-[11px] text-[#8ab0ad]">加速・低天井通過</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {layoutEditorOpen && (
        <ParkourLayoutEditor
          initialLayout={hudLayout}
          isTouch={isTouch}
          onCancel={() => setLayoutEditorOpen(false)}
          onSave={handleSaveLayout}
        />
      )}
    </div>
  );
}
