import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Play, Settings, Volume2, VolumeX } from 'lucide-react';
import type { GameComponentProps } from '../registry';
import { GameHud } from './components/GameHud';
import { MobileControls } from './components/MobileControls';
import { OrbitalLayoutEditor } from './components/OrbitalLayoutEditor';
import { SettingsModal } from './components/SettingsModal';
import { StatusModal } from './components/StatusModal';
import { TitleEmblem } from './components/TitleEmblem';
import { BEST_SCORE_KEY, DEFAULT_SETTINGS, formatScore, PLAYER_SHIPS } from './game/rules';
import { SpaceEngine } from './game/SpaceEngine';
import type { HudSnapshot, RunSummary } from './game/types';

export function loadOrbitalAegisRecordSummary(): string | null {
  try {
    const raw = localStorage.getItem(BEST_SCORE_KEY);
    if (!raw) return null;
    const best = parseInt(raw, 10);
    if (!Number.isFinite(best) || best <= 0) return null;
    return `最高スコア ${formatScore(best)}`;
  } catch {
    return null;
  }
}

export default function OrbitalAegisGame({ onExit }: GameComponentProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<SpaceEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new SpaceEngine(container, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRunEnd: (_mode, runSummary) => setSummary(runSummary),
      onContextLost: () => setContextLost(true),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      delete document.body.dataset.state;
    };
  }, []);

  const mode = hud?.mode ?? 'title';

  return (
    <main className="fixed inset-0 w-full h-full overflow-hidden bg-[#050912] touch-none select-none">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        data-testid="game-canvas"
        className="fixed inset-0 w-full h-full touch-none"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050912]/95 px-6 text-center">
          <div className="hud-panel hud-chamfer p-6 max-w-sm">
            <h2 className="font-tactical text-xl font-bold text-slate-100">
              描画コンテキストが中断されました
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              再読み込みして再開するか、ロビーへ戻ってください。
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full py-2.5 px-6 hud-btn-primary hud-chamfer-sm font-semibold text-slate-950"
              >
                再読み込み
              </button>
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="w-full py-2 px-6 hud-btn-ghost hud-chamfer-sm text-sm text-sky-100"
                >
                  ロビーへ戻る
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Title Screen — Asymmetric negative-space composition over live orbital battle */}
      {mode === 'title' && (
        <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-6 py-8 sm:px-14 sm:py-12">
          {/* Top bar: Exit to lobby (left) and audio toggle (right) */}
          <div className="flex items-center justify-between gap-2 pointer-events-auto">
            {onExit ? (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onExit();
                }}
                className="h-10 px-4 hud-chamfer-sm hud-btn-ghost flex items-center gap-2 text-xs sm:text-sm font-medium text-sky-100 whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" />
                ロビーへ戻る
              </button>
            ) : (
              <div />
            )}

            <button
              type="button"
              tabIndex={-1}
              aria-label={hud?.muted ? '音声をオン' : 'ミュート'}
              onClick={(e) => {
                e.currentTarget.blur();
                engineRef.current?.toggleMute();
              }}
              className="w-10 h-10 hud-chamfer-sm hud-btn-ghost flex items-center justify-center text-sky-100"
            >
              {hud?.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Left-aligned title & primary CTA over dark left negative space */}
          <div className="max-w-lg my-auto pointer-events-auto">
            <TitleEmblem />

            <p className="mt-4 text-sm sm:text-base text-sky-100/85 max-w-sm leading-relaxed hud-text-shadow">
              白い母艦から発進し、味方編隊と共闘せよ。環状要塞・紅き旗艦・球体要塞を撃破する。
            </p>

            {/* Live 3D Player Ship Variant Selector */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-1.5 max-w-md">
              {PLAYER_SHIPS.map((ship) => {
                const selected = (hud?.settings.selectedShip ?? DEFAULT_SETTINGS.selectedShip) === ship.id;
                return (
                  <button
                    key={ship.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engineRef.current?.updateSettings({ selectedShip: ship.id });
                    }}
                    className={`px-2 py-1.5 hud-chamfer-sm text-left transition-all touch-none ${
                      selected
                        ? 'bg-sky-950/90 border border-cyan-300 text-slate-50 shadow-md'
                        : 'hud-btn-ghost text-slate-300/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-tactical text-[10px] font-bold truncate">{ship.name.split(/[\s-]/)[0]}</span>
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: ship.accentHex }}
                      />
                    </div>
                    <div className="text-[9px] text-sky-200/80 leading-tight mt-0.5">{ship.role}</div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  engineRef.current?.startNewGame(false);
                }}
                className="hud-btn-primary hud-chamfer-sm px-9 py-3.5 text-base font-bold text-slate-950 tracking-wider flex items-center gap-2.5 whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-slate-950" />
                出撃する
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="設定を開く"
                data-testid="open-settings-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setSettingsOpen(true);
                }}
                className="hud-btn-ghost hud-chamfer-sm px-6 py-3.5 text-sm font-semibold text-sky-100 tracking-wider flex items-center gap-2 whitespace-nowrap"
              >
                <Settings className="w-4 h-4" />
                設定
              </button>
            </div>

            {hud && hud.bestScore > 0 && (
              <div className="mt-5 text-xs text-sky-200/80 hud-text-shadow font-tactical">
                最高記録 {formatScore(hud.bestScore)}
              </div>
            )}
          </div>

          {/* Clean single-line borderless control hint along bottom safe margin */}
          <div className="text-[11px] sm:text-xs text-sky-100/70 hud-text-shadow tracking-wide">
            {hud?.isTouchDevice
              ? '左スティック 3D旋回 · 右ボタン 射撃 / ミサイル / 加速 / 回避'
              : 'W/S 加減速 · A/D 旋回 · マウス照準 · C/2回押し 回避 · E ミサイル · Shift 加速'}
          </div>
        </div>
      )}

      {/* Active Gameplay HUD */}
      {mode === 'playing' && hud && (
        <>
          <GameHud
            hud={hud}
            onToggleMute={() => engineRef.current?.toggleMute()}
            onToggleAutoFire={() => engineRef.current?.toggleAutoFire()}
            onToggleAutoTrack={() => engineRef.current?.toggleAutoTrack()}
            onTogglePause={() => engineRef.current?.togglePause()}
            onSkipCutscene={() => engineRef.current?.skipLaunchCutscene()}
          />
          {hud.isTouchDevice && !layoutEditorOpen && !hud.launchCutscene && (
            <MobileControls
              missileCount={hud.missileCount}
              maxMissiles={hud.maxMissiles}
              boost={hud.boost}
              boosting={hud.boosting}
              dodging={hud.dodging}
              dodgeCooldown={hud.dodgeCooldown}
              layout={hud.settings.mobileLayout}
              onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
              onFireChange={(f) => engineRef.current?.setTouchFire(f)}
              onMissile={() => engineRef.current?.triggerMissile()}
              onBoostStart={() => engineRef.current?.triggerBoost()}
              onBoostEnd={() => engineRef.current?.releaseBoost()}
              onDodge={() => engineRef.current?.triggerDodge()}
            />
          )}
        </>
      )}

      {/* Pause / Victory / Game Over Modal */}
      {(mode === 'paused' || mode === 'victory' || mode === 'gameover') && !settingsOpen && !layoutEditorOpen && (
        <StatusModal
          mode={mode}
          summary={summary}
          onResume={() => engineRef.current?.togglePause()}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLayoutEditor={() => setLayoutEditorOpen(true)}
          onRestart={() => engineRef.current?.startNewGame(false)}
          onContinueEndless={() => engineRef.current?.continueEndless()}
          onTitle={() => engineRef.current?.returnToTitle()}
          onExit={onExit}
        />
      )}

      {/* Settings Overlay (accessible from Title & Pause) */}
      {settingsOpen && !layoutEditorOpen && (
        <SettingsModal
          settings={hud?.settings ?? DEFAULT_SETTINGS}
          onChange={(partial) => engineRef.current?.updateSettings(partial)}
          onOpenLayoutEditor={() => {
            setSettingsOpen(false);
            setLayoutEditorOpen(true);
          }}
          onPreviewAudio={() => engineRef.current?.previewAudioTick()}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* Interactive Button Placement & Resize Editor */}
      {layoutEditorOpen && (
        <OrbitalLayoutEditor
          initialLayout={hud?.settings.mobileLayout}
          onSave={(mobileLayout) => {
            engineRef.current?.updateSettings({ mobileLayout });
            setLayoutEditorOpen(false);
          }}
          onCancel={() => setLayoutEditorOpen(false)}
        />
      )}
    </main>
  );
}
