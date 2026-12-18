import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { GameComponentProps } from '../registry';
import { RailDashEngine } from './game/RailDashEngine';
import {
  BannerEvent,
  GamePhase,
  HudSnapshot,
  STORAGE_BEST_KEY,
  STORAGE_KEY_SCALE_KEY,
} from './game/types';
import btnLaneImg from '../../assets/images/btn_lane_emblem_1797300126187.jpg';
import btnJumpImg from '../../assets/images/btn_jump_emblem_1797300125723.jpg';
import btnFireImg from '../../assets/images/btn_fire_emblem_1797300124621.jpg';

const INITIAL_HUD: HudSnapshot = {
  phase: 'ready',
  score: 0,
  bestScore: 0,
  coins: 0,
  boxes: 0,
  kills: 0,
  dist: 0,
  level: 1,
  maxChain: 0,
  speedMode: 'normal',
  speedKmh: 58,
  muted: false,
};

const BTN_IMAGES = {
  lane: btnLaneImg,
  jump: btnJumpImg,
  fire: btnFireImg,
};

const KEY_SCALE_PRESETS = [
  { label: '小', value: 0.75 },
  { label: '標準', value: 1.0 },
  { label: '大', value: 1.25 },
  { label: '特大', value: 1.5 },
] as const;

function loadKeyScale(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SCALE_KEY);
    const val = raw ? Number(raw) : 1.0;
    if (Number.isFinite(val) && val >= 0.7 && val <= 1.5) {
      return Math.round(val * 100) / 100;
    }
  } catch {
    // Ignore storage read errors
  }
  return 1.0;
}

export function loadDopadopaRailDashRecordSummary(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_BEST_KEY);
    const best = raw ? Number(raw) : 0;
    if (Number.isFinite(best) && best > 0) {
      return `ベストスコア ${Math.floor(best).toLocaleString()}`;
    }
    return null;
  } catch {
    return null;
  }
}

export default function DopadopaRailDashGame({ onExit }: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RailDashEngine | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const hudPhaseRef = useRef<GamePhase>('ready');

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [banner, setBanner] = useState<BannerEvent | null>(null);
  const [bannerVisible, setBannerVisible] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [keyScale, setKeyScale] = useState<number>(loadKeyScale);
  const [showKeySettings, setShowKeySettings] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    hudPhaseRef.current = hud.phase;
  }, [hud.phase]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SCALE_KEY, String(keyScale));
    } catch {
      // Ignore storage write errors
    }
  }, [keyScale]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new RailDashEngine(container, {
      onHudUpdate: (snapshot) => {
        hudPhaseRef.current = snapshot.phase;
        setHud(snapshot);
      },
      onBanner: (ev) => {
        setBanner(ev);
        setBannerVisible(true);
        if (bannerTimerRef.current !== null) {
          window.clearTimeout(bannerTimerRef.current);
        }
        bannerTimerRef.current = window.setTimeout(() => {
          setBannerVisible(false);
        }, 1350);
      },
      onContextLost: (lost) => {
        setContextLost(lost);
      },
    });
    engineRef.current = engine;

    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
        e.preventDefault();
        engine.moveLane(-1);
      } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
        e.preventDefault();
        engine.moveLane(1);
      } else if (k === 'ArrowUp' || k === 'w' || k === 'W') {
        e.preventDefault();
        engine.jump();
      } else if (k === ' ' || k === 'f' || k === 'F') {
        e.preventDefault();
        engine.setFireHeld(true);
      } else if (k === 'p' || k === 'P' || k === 'Escape') {
        e.preventDefault();
        engine.togglePause();
      } else if (k === 'm' || k === 'M') {
        engine.toggleMute();
      } else if (k === 'Enter') {
        const phase = hudPhaseRef.current;
        if (phase === 'ready' || phase === 'over') {
          setShowKeySettings(false);
          engine.start();
        } else if (phase === 'paused') {
          setShowKeySettings(false);
          engine.resume();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'f' || e.key === 'F') {
        engine.setFireHeld(false);
      }
    };

    const onBlur = () => {
      engine.setFireHeld(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    swipeStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || !engineRef.current) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy)) {
      engineRef.current.moveLane(dx > 0 ? 1 : -1);
    } else if (dy < -36 && Math.abs(dy) > Math.abs(dx)) {
      engineRef.current.jump();
    }
  };

  const handleStartOrRestart = () => {
    setShowKeySettings(false);
    engineRef.current?.start();
  };

  const handleExit = () => {
    engineRef.current?.setFireHeld(false);
    onExit?.();
  };

  const markImageFailed = (key: string) => {
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const speedLabel =
    hud.speedMode === 'dash' ? 'DASH' : hud.speedMode === 'slow' ? 'SLOW' : `${hud.speedKmh} km/h`;

  const laneSize = Math.round(78 * keyScale);
  const jumpSize = Math.round(72 * keyScale);
  const fireSize = Math.round(98 * keyScale);
  const controlsInteractive = hud.phase === 'play';
  const controlsZClass = hud.phase === 'play' || showKeySettings ? 'z-40' : 'z-20';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b1020] select-none">
      {/* Dedicated WebGL Mount Container */}
      <div
        ref={mountRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerUp={handleCanvasPointerUp}
        className="fixed inset-0 w-full h-full"
      />

      {/* Top HUD Overlay (no backdrop-blur over WebGL) */}
      <header
        className="fixed top-0 left-0 right-0 z-20 pointer-events-none px-3 sm:px-6 pt-3 pb-2"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 10px)' }}
      >
        <div className="mx-auto max-w-6xl flex items-center justify-between gap-4 bg-slate-950/75 border border-white/12 rounded-xl px-4 py-2.5 shadow-lg">
          <div className="flex items-baseline gap-3 min-w-0">
            <span className="font-display text-xs sm:text-sm font-bold tracking-wider text-amber-300 uppercase whitespace-nowrap">
              スコア
            </span>
            <span className="font-mono-num text-xl sm:text-2xl font-bold text-white leading-none">
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="hidden md:flex items-center gap-3 text-sm font-semibold text-slate-200 font-mono-num">
            <span>コイン {hud.coins}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span>木箱 {hud.boxes}</span>
            <span aria-hidden="true" className="text-white/30">·</span>
            <span>電車 {hud.kills}</span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-mono-num font-semibold text-slate-100 whitespace-nowrap">
              <span className="text-amber-300">LV {hud.level}</span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span>{hud.dist}m</span>
              <span aria-hidden="true" className="hidden sm:inline text-white/30">·</span>
              <span
                className={`hidden sm:inline ${
                  hud.speedMode === 'dash'
                    ? 'text-orange-400'
                    : hud.speedMode === 'slow'
                      ? 'text-sky-300'
                      : 'text-slate-300'
                }`}
              >
                {speedLabel}
              </span>
            </div>

            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                aria-label="キーの大きさを調整"
                onClick={() => setShowKeySettings((prev) => !prev)}
                className={`w-10 h-10 flex items-center justify-center rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  showKeySettings ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={hud.muted ? 'サウンドをオンにする' : 'ミュートする'}
                onClick={() => engineRef.current?.toggleMute()}
                className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {(hud.phase === 'play' || hud.phase === 'paused') && (
                <button
                  type="button"
                  aria-label={hud.phase === 'paused' ? 'ゲームを再開する' : '一時停止する'}
                  onClick={() => engineRef.current?.togglePause()}
                  className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  {hud.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile compact counters below main bar */}
        <div className="md:hidden mt-1.5 flex items-center justify-center gap-3 text-xs font-mono-num font-semibold text-white/90 drop-shadow">
          <span>コイン {hud.coins}</span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span>木箱 {hud.boxes}</span>
          <span aria-hidden="true" className="text-white/40">·</span>
          <span>電車 {hud.kills}</span>
        </div>
      </header>

      {/* Key Size Adjustment Drawer (z-50 so it opens cleanly from both Ready screen and Play HUD) */}
      {showKeySettings && (
        <div
          className="fixed left-0 right-0 z-50 pointer-events-none px-3 sm:px-6"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 74px)' }}
        >
          <div className="mx-auto max-w-md pointer-events-auto rounded-xl bg-slate-950/95 border border-white/15 px-4 py-3 shadow-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-bold text-white">操作キーの大きさ</span>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs font-semibold text-amber-300">
                  {Math.round(keyScale * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="設定を閉じる"
                  onClick={() => setShowKeySettings(false)}
                  className="w-7 h-7 flex items-center justify-center rounded-md bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <input
              type="range"
              aria-label="操作キーの大きさスライダー"
              min={0.7}
              max={1.5}
              step={0.05}
              value={keyScale}
              onChange={(e) => setKeyScale(Number(e.target.value))}
              className="w-full accent-amber-400 cursor-pointer mb-2.5"
            />

            <div className="grid grid-cols-4 gap-1.5">
              {KEY_SCALE_PRESETS.map((preset) => {
                const active = Math.abs(keyScale - preset.value) < 0.03;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setKeyScale(preset.value)}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Center Event Banner (LEVEL UP, DASH!!, SLOW, CHAIN) */}
      <div
        aria-live="polite"
        className={`fixed top-[23%] left-0 right-0 z-20 text-center pointer-events-none transition-all duration-200 ${
          bannerVisible && banner ? 'opacity-100 scale-100' : 'opacity-0 scale-90'
        }`}
      >
        {banner && (
          <span
            className="font-display text-4xl sm:text-5xl font-bold tracking-wide drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
            style={{ color: banner.color }}
          >
            {banner.text}
          </span>
        )}
      </div>

      {/* Bottom Corner Touch & Action Controls (Image-backed & Resizable) */}
      <div
        className={`fixed bottom-0 left-0 right-0 ${controlsZClass} pointer-events-none px-4 sm:px-7 pb-5 flex items-end justify-between ${
          hud.phase === 'play' || showKeySettings ? 'opacity-100' : 'opacity-80'
        }`}
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)' }}
      >
        {/* Left: Lane Switch */}
        <div className={`flex items-center gap-3 sm:gap-4 ${controlsInteractive ? 'pointer-events-auto' : 'pointer-events-none'}`}>
          <button
            type="button"
            aria-label="左の線路へ移動"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              engineRef.current?.moveLane(-1);
            }}
            style={{ width: laneSize, height: laneSize }}
            className="relative overflow-hidden rounded-full bg-slate-950 active:scale-95 border-2 border-white/70 text-white flex items-center justify-center shadow-xl transition-transform cursor-pointer"
          >
            {!failedImages.laneL ? (
              <img
                src={BTN_IMAGES.lane}
                alt="左へ移動"
                draggable={false}
                onError={() => markImageFailed('laneL')}
                className="absolute inset-0 block w-full h-full object-cover scale-[1.24] pointer-events-none"
              />
            ) : (
              <ChevronLeft className="w-1/2 h-1/2" />
            )}
          </button>

          <button
            type="button"
            aria-label="右の線路へ移動"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              engineRef.current?.moveLane(1);
            }}
            style={{ width: laneSize, height: laneSize }}
            className="relative overflow-hidden rounded-full bg-slate-950 active:scale-95 border-2 border-white/70 text-white flex items-center justify-center shadow-xl transition-transform cursor-pointer"
          >
            {!failedImages.laneR ? (
              <img
                src={BTN_IMAGES.lane}
                alt="右へ移動"
                draggable={false}
                onError={() => markImageFailed('laneR')}
                className="absolute inset-0 block w-full h-full object-cover rotate-180 scale-[1.24] pointer-events-none"
              />
            ) : (
              <ChevronRight className="w-1/2 h-1/2" />
            )}
          </button>
        </div>

        {/* Right: Jump & Rapid Fire */}
        <div className={`flex items-end gap-3 sm:gap-4 ${controlsInteractive ? 'pointer-events-auto' : 'pointer-events-none'}`}>
          <button
            type="button"
            aria-label="ジャンプ"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              engineRef.current?.jump();
            }}
            style={{ width: jumpSize, height: jumpSize }}
            className="relative overflow-hidden rounded-full bg-slate-950 active:scale-95 border-2 border-amber-300/80 text-amber-200 flex flex-col items-center justify-center shadow-xl transition-transform cursor-pointer"
          >
            {!failedImages.jump ? (
              <img
                src={BTN_IMAGES.jump}
                alt="ジャンプ"
                draggable={false}
                onError={() => markImageFailed('jump')}
                className="absolute inset-0 block w-full h-full object-cover scale-[1.16] pointer-events-none"
              />
            ) : (
              <>
                <ArrowUp className="w-6 h-6" />
                <span className="text-[10px] font-display font-bold tracking-wider">JUMP</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-label="射撃 (長押しで連射)"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore capture errors
              }
              engineRef.current?.setFireHeld(true);
            }}
            onPointerUp={() => engineRef.current?.setFireHeld(false)}
            onPointerCancel={() => engineRef.current?.setFireHeld(false)}
            style={{ width: fireSize, height: fireSize }}
            className="relative overflow-hidden rounded-full bg-red-950 active:scale-95 border-2 border-white/85 text-white flex flex-col items-center justify-center gap-0.5 shadow-xl transition-transform cursor-pointer"
          >
            {!failedImages.fire ? (
              <img
                src={BTN_IMAGES.fire}
                alt="FIRE"
                draggable={false}
                onError={() => markImageFailed('fire')}
                className="absolute inset-0 block w-full h-full object-cover scale-[1.22] pointer-events-none"
              />
            ) : (
              <>
                <Crosshair className="w-7 h-7" />
                <span className="font-display text-sm font-bold tracking-wider">FIRE</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Ready / Pause / Game Over Modal Overlay */}
      {hud.phase !== 'play' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-5">
          <div className="w-full max-w-md rounded-2xl bg-slate-950/92 border border-white/15 p-6 sm:p-8 text-center shadow-2xl">
            {onExit && (
              <div className="flex items-center justify-start mb-4">
                <button
                  type="button"
                  onClick={handleExit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/12 text-xs font-semibold text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  ホームに戻る
                </button>
              </div>
            )}

            {contextLost ? (
              <>
                <h1 className="font-display text-2xl font-bold text-white mb-2">グラフィックス復帰中</h1>
                <p className="text-sm text-slate-300 leading-relaxed mb-6">
                  WebGLコンテキストが一時停止しました。自動的に復帰しない場合はページを再読み込みしてください。
                </p>
              </>
            ) : hud.phase === 'paused' ? (
              <>
                <h1 className="font-display text-3xl font-bold text-white mb-2">一時停止中</h1>
                <p className="text-sm text-slate-300 mb-6 font-mono-num">
                  現在スコア {hud.score.toLocaleString()} · {hud.dist}m
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setShowKeySettings(false);
                      engineRef.current?.resume();
                    }}
                    className="w-full sm:w-auto px-8 py-3 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base transition-colors cursor-pointer whitespace-nowrap"
                  >
                    再開する
                  </button>
                  <button
                    type="button"
                    onClick={handleStartOrRestart}
                    className="w-full sm:w-auto px-6 py-3 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-base transition-colors cursor-pointer whitespace-nowrap"
                  >
                    最初から
                  </button>
                </div>
              </>
            ) : hud.phase === 'over' ? (
              <>
                <h1 className="font-display text-3xl font-bold text-rose-400 mb-3">ゲームオーバー</h1>
                <div className="grid grid-cols-2 gap-3 text-left bg-white/5 border border-white/10 rounded-xl p-4 mb-5 font-mono-num">
                  <div>
                    <div className="text-xs text-slate-400">スコア</div>
                    <div className="text-xl font-bold text-white">{hud.score.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">ベスト</div>
                    <div className="text-xl font-bold text-amber-300">{hud.bestScore.toLocaleString()}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">走行距離</div>
                    <div className="text-base font-semibold text-slate-100">{hud.dist}m (LV {hud.level})</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400">最大連鎖</div>
                    <div className="text-base font-semibold text-orange-300">
                      {hud.maxChain > 1 ? `x${hud.maxChain}` : '—'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-center gap-4 text-sm text-slate-300 font-mono-num mb-6">
                  <span>コイン {hud.coins}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>木箱 {hud.boxes}</span>
                  <span aria-hidden="true" className="text-white/30">·</span>
                  <span>電車撃破 {hud.kills}</span>
                </div>
                <button
                  type="button"
                  onClick={handleStartOrRestart}
                  className="px-10 py-3.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-lg transition-colors cursor-pointer shadow-lg whitespace-nowrap"
                >
                  もう一度
                </button>
              </>
            ) : (
              <>
                <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white mb-2">
                  DopadopaRailDash
                </h1>
                <p className="text-xs font-display tracking-widest text-amber-300 uppercase mb-4">
                  3D Rail Dash Shooter
                </p>
                <p className="text-sm text-slate-200 leading-relaxed mb-5">
                  ←→ / A・D / スワイプで線路を切り替え、↑ / W でジャンプ。
                  <br />
                  スペース / F / FIRE で木箱や電車を破壊！電車は3発で大爆発し、近くの車両を巻き込んで連鎖爆発します。
                </p>
                {hud.bestScore > 0 && (
                  <p className="text-sm font-mono-num text-amber-300 font-semibold mb-5">
                    ベストスコア {hud.bestScore.toLocaleString()}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleStartOrRestart}
                    className="w-full sm:w-auto px-10 py-3.5 rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-lg transition-colors cursor-pointer shadow-lg whitespace-nowrap"
                  >
                    スタート
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowKeySettings((prev) => !prev)}
                    className="w-full sm:w-auto px-5 py-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    キーサイズ ({Math.round(keyScale * 100)}%)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
