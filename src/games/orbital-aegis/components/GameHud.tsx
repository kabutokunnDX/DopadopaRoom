import { Crosshair, Pause, Volume2, VolumeX, Zap } from 'lucide-react';
import { formatScore } from '../game/rules';
import type { HudSnapshot } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onToggleAutoFire: () => void;
  onToggleAutoTrack: () => void;
  onTogglePause: () => void;
  onSkipCutscene?: () => void;
}

export function GameHud({
  hud,
  onToggleMute,
  onToggleAutoFire,
  onToggleAutoTrack,
  onTogglePause,
  onSkipCutscene,
}: GameHudProps) {
  const hullPct = Math.max(0, Math.min(100, (hud.hull / hud.maxHull) * 100));
  const hullGhostPct = Math.max(0, Math.min(100, (hud.hullGhost / hud.maxHull) * 100));
  const shieldPct = Math.max(0, Math.min(100, (hud.shield / hud.maxShield) * 100));
  const lowHull = hullPct < 30;
  const bossPct = hud.bossMaxHp > 0 ? Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Peripheral Damage / Low-Hull Vignette */}
      {(hud.damageFlash > 0.02 || lowHull) && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, transparent 52%, rgba(220, 48, 38, ${Math.min(
              0.55,
              hud.damageFlash * 0.55 + (lowHull ? 0.22 : 0)
            )}) 100%)`,
          }}
        />
      )}

      {/* Launch Cutscene Cinematic Letterbox Overlay */}
      {hud.launchCutscene && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between pointer-events-none">
          <div className="w-full h-[11%] bg-black/90 border-b border-cyan-300/35 flex items-end justify-center pb-2">
            <span className="font-tactical text-xs sm:text-sm tracking-[0.28em] text-cyan-200 uppercase">
              Launch Sequence — 母艦より発進
            </span>
          </div>
          <div className="w-full h-[11%] bg-black/90 border-t border-cyan-300/35 flex items-start justify-end px-5 pt-2.5">
            {onSkipCutscene && (
              <button
                type="button"
                onClick={onSkipCutscene}
                className="pointer-events-auto px-4 py-1.5 hud-chamfer-sm hud-btn-ghost text-xs text-cyan-100 tracking-wider touch-none"
              >
                スキップ
              </button>
            )}
          </div>
        </div>
      )}

      {/* Capital Ship Faction Markers (Allied Mothership vs Enemy Boss) */}
      {!hud.launchCutscene && hud.capitalMarkers.map((m) => (
        <div
          key={m.id}
          className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none"
          style={{ left: `${m.screenX * 100}%`, top: `${m.screenY * 100}%` }}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
            {m.isFriendly ? (
              <path
                d="M12 2L22 12L12 22L2 12L12 2Z"
                stroke="#38bdf8"
                strokeWidth="2"
                fill="rgba(56,189,248,0.18)"
              />
            ) : (
              <path
                d="M12 22L2 6H22L12 22Z"
                stroke="#ff4455"
                strokeWidth="2"
                fill="rgba(255,58,72,0.22)"
              />
            )}
          </svg>
          <span
            className={`mt-0.5 text-[10px] font-bold leading-none hud-text-shadow whitespace-nowrap px-1.5 py-0.5 ${
              m.isFriendly
                ? 'text-cyan-200 bg-sky-950/65 border border-cyan-400/50'
                : 'text-rose-200 bg-rose-950/70 border border-rose-500/60'
            }`}
          >
            {m.label} {m.distance}m
          </span>
        </div>
      ))}

      {/* Subtle Allied Wingman Markers */}
      {!hud.launchCutscene && hud.allies.map((a) => {
        if (a.offScreen || !a.inFront) return null;
        return (
          <div
            key={a.id}
            className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center opacity-75 pointer-events-none"
            style={{ left: `${a.screenX * 100}%`, top: `${a.screenY * 100}%` }}
          >
            <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M9 2L15 11L9 15L3 11L9 2Z"
                stroke="#34d399"
                strokeWidth="1.5"
                fill="rgba(52, 211, 153, 0.14)"
              />
            </svg>
            <span className="mt-0.5 text-[9px] font-tactical leading-none text-emerald-300/90 hud-text-shadow whitespace-nowrap">
              {a.callsign} {a.distance}m
            </span>
          </div>
        );
      })}

      {/* 3D World-Projected Target Brackets & Offscreen Threat Arrows */}
      {hud.targets.map((t) => {
        const left = `${t.screenX * 100}%`;
        const top = `${t.screenY * 100}%`;
        if (t.offScreen) {
          return (
            <div
              key={t.id}
              className="fixed -translate-x-1/2 -translate-y-1/2"
              style={{ left, top }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                style={{ transform: `rotate(${(t.edgeAngle * 180) / Math.PI}deg)` }}
                aria-hidden="true"
              >
                <path
                  d="M17 10L4 4L7 10L4 16L17 10Z"
                  fill={t.telegraphing ? '#ff5733' : '#f5a53a'}
                  fillOpacity="0.9"
                />
              </svg>
            </div>
          );
        }

        const size = t.isBossPart
          ? 44
          : t.archetype === 'frigate'
            ? 46
            : t.archetype === 'corvette'
              ? 38
              : 30;
        const stroke = t.telegraphing
          ? '#ff5a36'
          : t.locked
            ? '#f8b24c'
            : t.isBossPart
              ? '#ffd177'
              : '#7dd3fc';

        return (
          <div
            key={t.id}
            className="fixed -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
            style={{ left, top }}
          >
            <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
              {/* Corner target bracket */}
              <path
                d="M4 13V4H13M27 4H36V13M36 27V36H27M13 36H4V27"
                stroke={stroke}
                strokeWidth={t.locked || t.telegraphing ? '2.4' : '1.6'}
                fill="none"
              />
              {t.locked && (
                <path
                  d="M20 5L35 20L20 35L5 20L20 5Z"
                  stroke="#f8b24c"
                  strokeWidth="1.5"
                  fill="none"
                  strokeOpacity="0.9"
                />
              )}
              {t.telegraphing && (
                <circle cx="20" cy="20" r="6" stroke="#ff5a36" strokeWidth="1.8" fill="none" />
              )}
            </svg>
            <div className="mt-0.5 flex flex-col items-center gap-0.5">
              <div className="w-8 h-[3px] bg-black/70 overflow-hidden">
                <div
                  className="h-full"
                  style={{
                    width: `${t.hpRatio * 100}%`,
                    backgroundColor: t.telegraphing ? '#ff5a36' : t.isBossPart ? '#f8b24c' : '#7dd3fc',
                  }}
                />
              </div>
              <span className="text-[10px] font-tactical leading-none text-sky-100/85 hud-text-shadow">
                {t.distance}m
              </span>
            </div>
          </div>
        );
      })}

      {/* Predictive Ballistic Lead Indicator for Auto-Tracked Primary Target */}
      {hud.leadIndicator && hud.leadIndicator.visible && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none"
          style={{
            left: `${hud.leadIndicator.screenX * 100}%`,
            top: `${hud.leadIndicator.screenY * 100}%`,
          }}
        >
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <circle
              cx="17"
              cy="17"
              r="11"
              stroke="#38bdf8"
              strokeWidth="1.6"
              strokeDasharray="4 3"
              fill="rgba(56, 189, 248, 0.08)"
            />
            <circle cx="17" cy="17" r="2.2" fill="#7dd3fc" />
          </svg>
        </div>
      )}

      {/* Aiming Reticle with Gaze-Routed Arc Indicators */}
      <div
        className="fixed -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${hud.aimX * 100}%`, top: `${hud.aimY * 100}%` }}
      >
        <svg width="78" height="78" viewBox="0 0 78 78" aria-hidden="true">
          {/* Outer subtle reticle ring */}
          <circle
            cx="39"
            cy="39"
            r="22"
            stroke="rgba(160, 220, 255, 0.55)"
            strokeWidth="1.2"
            strokeDasharray="6 8"
            fill="none"
          />
          {/* Crosshair ticks */}
          <path
            d="M39 10V20M39 58V68M10 39H20M58 39H68"
            stroke={hud.lockedCount > 0 ? '#f8b24c' : '#bce8ff'}
            strokeWidth="1.8"
          />
          <circle cx="39" cy="39" r="2.2" fill="#f8b24c" />

          {/* Hit Marker X */}
          {hud.hitMarker > 0.02 && (
            <g opacity={hud.hitMarker}>
              <path
                d="M29 29L34 34M49 29L44 34M29 49L34 44M49 49L44 44"
                stroke={hud.hitMarkerKill ? '#ff7c3a' : '#ffffff'}
                strokeWidth="2.4"
              />
            </g>
          )}
        </svg>
        {hud.lockedCount > 0 && (
          <div className="text-center -mt-1 text-[10px] font-tactical tracking-wider text-amber-300 hud-text-shadow">
            LOCK ×{hud.lockedCount}
          </div>
        )}
      </div>

      {/* TOP BAR PERIMETER CLUSTERS */}
      <div className="fixed inset-x-0 top-0 flex flex-col gap-1.5 px-2.5 pt-2.5 sm:px-5 sm:pt-4">
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Hull / Shield / Boost */}
          <div className="hud-panel hud-chamfer-sm sm:hud-chamfer px-2.5 py-1.5 sm:px-4 sm:py-2.5 w-[138px] sm:w-[220px] shrink-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] tracking-[0.12em] text-sky-200/80 uppercase">船体</span>
              <span className={`font-tactical text-base sm:text-xl font-bold leading-none ${lowHull ? 'text-red-400' : 'text-slate-50'}`}>
                {hud.hull}
              </span>
            </div>
            <div className="relative mt-1 h-1.5 sm:h-2 bg-slate-900/90 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-amber-300/60"
                style={{ width: `${hullGhostPct}%` }}
              />
              <div
                className={`absolute inset-y-0 left-0 ${lowHull ? 'bg-red-500' : 'bg-amber-400'}`}
                style={{ width: `${hullPct}%` }}
              />
            </div>

            <div className="mt-1 flex items-center justify-between text-[9px] sm:text-[10px] text-sky-200/80">
              <span>シールド</span>
              <span className="font-tactical">{hud.shield}%</span>
            </div>
            <div className="mt-0.5 h-1 sm:h-1.5 bg-slate-900/90 overflow-hidden">
              <div className="h-full bg-sky-400" style={{ width: `${shieldPct}%` }} />
            </div>

            {/* Speed readout */}
            <div className="mt-1 flex items-center justify-between text-[9px] sm:text-[10px] text-cyan-200/85">
              <span>速度</span>
              <span className="font-tactical">{hud.speedDisplay} m/s</span>
            </div>

            {/* Boost + Missile Stock (desktop row) */}
            <div className="mt-2 hidden sm:flex items-center justify-between gap-3 text-[10px] text-slate-300">
              <div className="flex-1">
                <div className="flex justify-between mb-0.5">
                  <span className={hud.boosting ? 'text-cyan-200 font-semibold' : 'text-sky-200/75'}>
                    加速
                  </span>
                  <span
                    className={`font-tactical ${
                      hud.boosting ? 'text-cyan-200 font-bold' : 'text-sky-200/70'
                    }`}
                  >
                    {hud.boosting ? 'FULL' : 'FREE'}
                  </span>
                </div>
                <div
                  className={`h-1 transition-colors ${
                    hud.boosting ? 'bg-cyan-300 shadow-[0_0_8px_rgba(103,232,249,0.85)]' : 'bg-cyan-400/30'
                  }`}
                />
              </div>
              <div className="flex items-center gap-1" aria-label={`ミサイル残弾 ${hud.missileCount}`}>
                {Array.from({ length: hud.maxMissiles }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`w-2 h-3.5 block ${
                      idx < hud.missileCount ? 'bg-amber-400' : 'bg-slate-700/70'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Barrel-Roll Evasion Readiness (desktop row) */}
            <div className="mt-1.5 hidden sm:block text-[10px]">
              <div className="flex justify-between mb-0.5">
                <span className={hud.dodging ? 'text-cyan-200 font-semibold' : 'text-emerald-300/85'}>
                  回避 [C]
                </span>
                <span className="font-tactical text-emerald-200/90">
                  {hud.dodging ? 'SPIN' : hud.dodgeCooldown >= 0.999 ? 'READY' : `${Math.round(hud.dodgeCooldown * 100)}%`}
                </span>
              </div>
              <div className="h-1 bg-slate-900/90 overflow-hidden">
                <div
                  className={`h-full ${hud.dodging ? 'bg-cyan-200' : 'bg-emerald-400'}`}
                  style={{ width: `${Math.round(Math.max(0, Math.min(1, hud.dodgeCooldown)) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Desktop Center Wave/Boss Objective */}
          <div className="hidden sm:flex flex-1 flex-col items-center max-w-[360px] pt-0.5">
            {hud.bossActive ? (
              <div className="w-full hud-panel hud-chamfer-sm px-4 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] font-medium text-amber-200 truncate">
                    {hud.bossName}
                  </span>
                  <span className="font-tactical text-[11px] text-sky-200 whitespace-nowrap shrink-0">
                    {hud.bossShieldActive
                      ? `砲台残 ${hud.bossTurretsAlive}/${hud.bossTurretsTotal}`
                      : `${Math.round(bossPct)}%`}
                  </span>
                </div>
                <div className="mt-1 h-2 bg-slate-900/90 overflow-hidden">
                  <div
                    className={`h-full ${hud.bossShieldActive ? 'bg-sky-400' : 'bg-amber-500'}`}
                    style={{ width: `${hud.bossShieldActive ? 100 : bossPct}%` }}
                  />
                </div>
                <div className="mt-0.5 text-[10px] text-center text-sky-200/80">
                  {hud.bossShieldActive ? '砲台を破壊しシールド解除' : 'シールド解除・艦橋攻撃可能'}
                </div>
              </div>
            ) : (
              <div className="hud-panel hud-chamfer-sm px-4 py-1.5 flex items-center gap-3">
                <span className="text-[11px] tracking-wider text-sky-200/90 font-tactical whitespace-nowrap">
                  WAVE {hud.wave}
                </span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="text-[11px] text-slate-100 whitespace-nowrap font-tactical">
                  撃破 {hud.waveKills}/{hud.waveTarget}
                </span>
              </div>
            )}
          </div>

          {/* Top-Right: Score + Utility Buttons */}
          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className="hud-panel hud-chamfer-sm sm:hud-chamfer px-2.5 py-1.5 sm:px-4 sm:py-2 text-right min-w-[104px] sm:min-w-[150px]">
              <div className="text-[9px] sm:text-[10px] tracking-[0.14em] text-sky-200/80 uppercase">スコア</div>
              <div className="font-tactical text-base sm:text-2xl font-bold leading-none text-slate-50" data-testid="hud-score">
                {formatScore(hud.score)}
              </div>
              {hud.combo > 1 && (
                <div className="mt-1 flex items-center justify-end gap-1.5">
                  <span className="font-tactical text-xs font-semibold text-amber-300">
                    ×{hud.combo}
                  </span>
                  <div className="w-10 h-1 bg-slate-900 overflow-hidden">
                    <div className="h-full bg-amber-400" style={{ width: `${hud.comboTimer * 100}%` }} />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 pointer-events-auto touch-none">
              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.autoTrack ? '自動追尾をオフ' : '自動追尾をオン'}
                title="自動追尾切替 [T]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAutoTrack();
                }}
                className={`w-8 h-8 sm:w-9 sm:h-9 hud-chamfer-sm flex items-center justify-center hud-btn-ghost touch-none ${
                  hud.autoTrack ? 'text-cyan-300 border-cyan-300/60' : 'text-slate-300'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.autoFire ? '自動射撃をオフ' : '自動射撃をオン'}
                title="自動射撃切替"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAutoFire();
                }}
                className={`w-8 h-8 sm:w-9 sm:h-9 hud-chamfer-sm flex items-center justify-center hud-btn-ghost touch-none ${
                  hud.autoFire ? 'text-amber-300 border-amber-300/60' : 'text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.muted ? '音声をオン' : 'ミュート'}
                title="音声切替 [M]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className="w-8 h-8 sm:w-9 sm:h-9 hud-chamfer-sm flex items-center justify-center hud-btn-ghost text-slate-200 touch-none"
              >
                {hud.muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="一時停止"
                title="一時停止 [P]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                className="w-8 h-8 sm:w-9 sm:h-9 hud-chamfer-sm flex items-center justify-center hud-btn-ghost text-slate-200 touch-none"
              >
                <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Compact Row 2 Wave/Boss Strip (zero overflow at 390px) */}
        <div className="flex sm:hidden justify-center">
          {hud.bossActive ? (
            <div className="w-full max-w-[260px] hud-panel hud-chamfer-sm px-3 py-1">
              <div className="flex items-baseline justify-between gap-2 text-[10px]">
                <span className="text-amber-200 truncate">{hud.bossName}</span>
                <span className="font-tactical text-sky-200 shrink-0">
                  {hud.bossShieldActive ? `砲台 ${hud.bossTurretsAlive}/${hud.bossTurretsTotal}` : `${Math.round(bossPct)}%`}
                </span>
              </div>
              <div className="mt-0.5 h-1.5 bg-slate-900/90 overflow-hidden">
                <div
                  className={`h-full ${hud.bossShieldActive ? 'bg-sky-400' : 'bg-amber-500'}`}
                  style={{ width: `${hud.bossShieldActive ? 100 : bossPct}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="hud-panel hud-chamfer-sm px-3 py-1 flex items-center gap-2 text-[10px]">
              <span className="tracking-wider text-sky-200/90 font-tactical">WAVE {hud.wave}</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="text-slate-100 font-tactical">撃破 {hud.waveKills}/{hud.waveTarget}</span>
            </div>
          )}
        </div>
      </div>

      {/* Boss Main Beam Warning Alert */}
      {hud.bossBeamWarning && !hud.launchCutscene && (
        <div className="fixed left-1/2 top-[30%] -translate-x-1/2 text-center pointer-events-none px-4">
          <div className="hud-chamfer px-5 py-1.5 bg-rose-950/85 border border-rose-400/85 shadow-lg animate-pulse">
            <div className="font-tactical text-xs sm:text-sm font-bold tracking-wider text-rose-200 whitespace-nowrap">
              ⚠ 主砲ビーム警戒・左右へ回避！
            </div>
          </div>
        </div>
      )}

      {/* Transient Wave Banner */}
      {hud.waveBanner && !hud.launchCutscene && (
        <div className="fixed left-1/2 top-[22%] -translate-x-1/2 text-center pointer-events-none px-4">
          <div className="hud-panel hud-chamfer px-6 py-2">
            <div className="font-tactical text-sm sm:text-lg font-semibold tracking-wider text-amber-200 hud-text-shadow whitespace-nowrap">
              {hud.waveBanner}
            </div>
          </div>
        </div>
      )}

      {/* 360-Degree Orbital Radar */}
      {!hud.launchCutscene && (
      <div
        className={`fixed pointer-events-none ${
          hud.isTouchDevice ? 'left-2.5 top-[116px] w-16 h-16' : 'left-5 bottom-5 w-24 h-24'
        }`}
        aria-label="周囲レーダー"
      >
        <div className="relative w-full h-full rounded-full border border-sky-300/45 bg-slate-950/60 overflow-hidden">
          <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="24" stroke="rgba(125,211,252,0.22)" strokeWidth="1" fill="none" />
            <circle cx="50" cy="50" r="46" stroke="rgba(125,211,252,0.32)" strokeWidth="1" fill="none" />
            <line x1="50" y1="4" x2="50" y2="96" stroke="rgba(125,211,252,0.16)" strokeWidth="1" />
            <line x1="4" y1="50" x2="96" y2="50" stroke="rgba(125,211,252,0.16)" strokeWidth="1" />
            {/* Forward heading cone */}
            <path d="M50 50 L28 10 A46 46 0 0 1 72 10 Z" fill="rgba(56,189,248,0.14)" />
            {/* Player center chevron */}
            <path d="M50 43 L54 53 L50 50 L46 53 Z" fill="#e0f2fe" />
            {/* Mothership, Ally & Enemy blips */}
            {hud.radarBlips.map((b) => {
              const cx = 50 + b.dx * 42;
              const cy = 50 + b.dz * 42;
              if (b.isMothership) {
                return (
                  <rect
                    key={b.id}
                    x={cx - 4}
                    y={cy - 4}
                    width="8"
                    height="8"
                    fill="#38bdf8"
                    stroke="#e0f2fe"
                    strokeWidth="1"
                  />
                );
              }
              if (b.isAlly) {
                return (
                  <polygon
                    key={b.id}
                    points={`${cx},${cy - 3.4} ${cx + 3},${cy} ${cx},${cy + 3.4} ${cx - 3},${cy}`}
                    fill="#34d399"
                    fillOpacity="0.95"
                  />
                );
              }
              const color = b.locked ? '#f8b24c' : b.isBossPart ? '#ff4455' : '#fb7185';
              return (
                <circle
                  key={b.id}
                  cx={cx}
                  cy={cy}
                  r={b.isBossPart ? 4.4 : 3.2}
                  fill={color}
                />
              );
            })}
          </svg>
        </div>
      </div>
      )}

      {/* Subtle Bottom Desktop Control Legend */}
      {!hud.isTouchDevice && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-sky-100/65 hud-text-shadow whitespace-nowrap tracking-wide">
          W/S 加減速 · A/D 旋回 · マウス照準 · C/2回押し 回避 · E ミサイル · Shift 加速 · P 一時停止
        </div>
      )}
    </div>
  );
}
