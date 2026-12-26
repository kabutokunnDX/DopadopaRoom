import { useEffect, useState } from 'react';
import { Volume2, VolumeX, Pause, Shield, Bomb } from 'lucide-react';
import type { HudSnapshot } from '../game/engine';

interface RoundBannerData {
  title: string;
  subtitle: string;
  tone: 'neutral' | 'win' | 'loss' | 'headshot';
}

interface GameHudProps {
  hud: HudSnapshot;
  hitActive: boolean;
  hitHeadshot: boolean;
  roundBanner: RoundBannerData | null;
  notice: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onSwitchWeapon?: (weaponId: string) => void;
  hurtRef: React.RefObject<HTMLDivElement | null>;
}

const SLOT_SHORT_NAMES: Record<string, string> = {
  ak47: 'AK-47',
  glock19: 'Glock 19',
  knife: 'ナイフ',
};

function slotHotkey(id: string, index: number): string {
  if (id === 'knife') return '3';
  if (id === 'glock19' && index > 0) return '2';
  return String(index + 1);
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function GameHud({
  hud,
  hitActive,
  hitHeadshot,
  roundBanner,
  notice,
  muted,
  onToggleMute,
  onPause,
  onSwitchWeapon,
  hurtRef,
}: GameHudProps) {
  const [ghostHp, setGhostHp] = useState(hud.hp);

  useEffect(() => {
    if (hud.hp >= ghostHp) {
      setGhostHp(hud.hp);
      return;
    }
    const timer = window.setTimeout(() => setGhostHp(hud.hp), 220);
    return () => window.clearTimeout(timer);
  }, [hud.hp, ghostHp]);

  const lowHp = hud.hp > 0 && hud.hp <= 30;
  const urgentTime = hud.phase === 'live' && hud.phaseTime <= 15;
  const isFreeze = hud.phase === 'freeze';
  const g = hud.crosshairGap;
  const chColor = hitActive ? (hitHeadshot ? '#f5b84b' : '#ffffff') : hud.crosshairColor;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {/* Hurt / low-HP vignettes */}
      <div
        ref={hurtRef}
        className="fps-hurt-vignette fixed inset-0"
        style={{ opacity: 0 }}
      />
      {lowHp && <div className="fps-low-hp-vignette fixed inset-0" />}

      {/* Exact center dynamic crosshair */}
      <div
        className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-75 ${
          hitActive ? 'scale-125' : 'scale-100'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 64 64" className="h-14 w-14 overflow-visible">
          {hitActive ? (
            <g stroke={chColor} strokeWidth="2.6" strokeLinecap="round">
              <line x1="20" y1="20" x2="27" y2="27" />
              <line x1="44" y1="20" x2="37" y2="27" />
              <line x1="20" y1="44" x2="27" y2="37" />
              <line x1="44" y1="44" x2="37" y2="37" />
            </g>
          ) : (
            <g stroke={chColor} strokeWidth="2" strokeLinecap="round">
              <line x1="32" y1={32 - g - 7} x2="32" y2={32 - g} />
              <line x1="32" y1={32 + g} x2="32" y2={32 + g + 7} />
              <line x1={32 - g - 7} y1="32" x2={32 - g} y2="32" />
              <line x1={32 + g} y1="32" x2={32 + g + 7} y2="32" />
              <circle cx="32" cy="32" r="1.35" fill={chColor} stroke="none" />
            </g>
          )}
        </svg>

        {/* Inline reload progress bar right beneath crosshair */}
        {hud.reloading && (
          <div
            className="absolute left-1/2 top-12 h-1.5 w-20 -translate-x-1/2 overflow-hidden rounded-sm"
            style={{ backgroundColor: 'rgba(16, 20, 19, 0.78)' }}
          >
            <div
              className="h-full bg-[#e8a33d] transition-[width] duration-75"
              style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
            />
          </div>
        )}
        {hud.grenadeHeld && (
          <div
            className="absolute left-1/2 top-14 -translate-x-1/2 whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold tracking-wider text-[#f5b84b]"
            style={{ backgroundColor: 'rgba(16, 20, 19, 0.8)' }}
          >
            離して投擲
          </div>
        )}
      </div>

      {/* Top-center Round Scoreboard + Win Pips + Timer */}
      <div
        className="fixed left-1/2 top-3 -translate-x-1/2 flex items-center gap-4 rounded px-4 py-1.5"
        style={{ backgroundColor: 'rgba(20, 26, 25, 0.78)' }}
        data-testid="hud-score"
      >
        {/* Player side */}
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-bold tracking-widest text-[#e8a33d]">YOU</span>
            <span className="text-3xl font-bold leading-none text-[#efe3c8] tabular-nums fps-hud-shadow">
              {hud.playerScore}
            </span>
          </div>
          <div className="flex items-center gap-1" aria-hidden="true">
            {Array.from({ length: hud.roundsToWin }).map((_, i) => (
              <span
                key={i}
                className="h-1.5 w-3 rounded-[1px]"
                style={{
                  backgroundColor:
                    i < hud.playerScore ? '#e8a33d' : 'rgba(239, 227, 200, 0.22)',
                }}
              />
            ))}
          </div>
        </div>

        {/* Center round & clock */}
        <div className="flex min-w-[78px] flex-col items-center border-x border-[#efe3c8]/15 px-3">
          <span className="whitespace-nowrap text-[10px] font-bold tracking-[0.14em] text-[#c9bca0]">
            R{hud.round}
            {hud.isOnline && hud.pingMs !== null ? ` · ${hud.pingMs}ms` : ''}
          </span>
          <span
            className="text-xl font-bold leading-tight tabular-nums fps-hud-shadow"
            style={{
              color: urgentTime ? '#f06e58' : isFreeze ? '#e8a33d' : '#efe3c8',
            }}
            data-testid="hud-timer"
          >
            {hud.phase === 'roundEnd'
              ? '—'
              : isFreeze
                ? `${Math.ceil(hud.phaseTime).toFixed(0)}s`
                : formatClock(hud.phaseTime)}
          </span>
          {hud.isOnline && hud.roomCode && (
            <span className="font-mono text-[9px] tracking-widest text-[#e8a33d]/80">
              {hud.roomCode}
            </span>
          )}
        </div>

        {/* Opponent side */}
        <div className="flex flex-col items-start gap-1">
          <div className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold leading-none text-[#efe3c8] tabular-nums fps-hud-shadow">
              {hud.botScore}
            </span>
            <span className="text-[11px] font-bold tracking-widest text-[#c9bca0]">
              {hud.isOnline ? 'OPP' : 'BOT'}
            </span>
          </div>
          <div className="flex items-center gap-1" aria-hidden="true">
            {Array.from({ length: hud.roundsToWin }).map((_, i) => (
              <span
                key={i}
                className="h-1.5 w-3 rounded-[1px]"
                style={{
                  backgroundColor:
                    i < hud.botScore ? '#c9432f' : 'rgba(239, 227, 200, 0.22)',
                }}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Top-right compact utility buttons (always above touch layer) */}
      <div
        className="pointer-events-auto fixed right-3 top-3 z-30 flex items-center gap-2"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onToggleMute();
          }}
          aria-label={muted ? 'ミュート解除' : 'ミュート'}
          className="flex h-10 w-10 items-center justify-center rounded border border-[#efe3c8]/30 text-[#efe3c8] transition-colors hover:bg-[#efe3c8]/15"
          style={{ backgroundColor: 'rgba(20, 26, 25, 0.84)' }}
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          tabIndex={-1}
          data-testid="pause-btn"
          onClick={(e) => {
            e.stopPropagation();
            e.currentTarget.blur();
            onPause();
          }}
          aria-label="一時停止・設定"
          className="flex h-10 w-10 items-center justify-center rounded border border-[#efe3c8]/30 text-[#efe3c8] transition-colors hover:bg-[#efe3c8]/15"
          style={{ backgroundColor: 'rgba(20, 26, 25, 0.84)' }}
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* Round / Notice banner */}
      <div className="fixed left-1/2 top-[22%] -translate-x-1/2 flex flex-col items-center gap-1.5 text-center">
        {roundBanner && (
          <div className="flex flex-col items-center gap-0.5">
            <div
              className="text-4xl font-bold tracking-wider fps-hud-shadow sm:text-5xl"
              style={{
                color:
                  roundBanner.tone === 'loss'
                    ? '#e06753'
                    : roundBanner.tone === 'headshot' || roundBanner.tone === 'win'
                      ? '#f5b84b'
                      : '#efe3c8',
              }}
              data-testid="round-banner"
            >
              {roundBanner.title}
            </div>
            {roundBanner.subtitle && (
              <div className="text-sm font-bold tracking-widest text-[#efe3c8]/90 fps-hud-shadow">
                {roundBanner.subtitle}
              </div>
            )}
          </div>
        )}
        {notice && (
          <div
            className="rounded px-3 py-1 text-sm font-bold text-[#efe3c8]"
            style={{ backgroundColor: 'rgba(20, 26, 25, 0.8)' }}
          >
            {notice}
          </div>
        )}
      </div>

      {/* Bottom-center unified HP / Shield / Weapon Slots / Grenade / Ammo bar */}
      <div
        className="pointer-events-auto fixed bottom-3 left-1/2 flex max-w-[calc(100vw-20px)] -translate-x-1/2 items-center gap-3 rounded px-3.5 py-2 sm:bottom-4 sm:gap-5 sm:px-5 sm:py-2.5"
        style={{ backgroundColor: 'rgba(20, 26, 25, 0.78)' }}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* HP & optional Shield */}
        <div className="flex flex-col gap-1" data-testid="hud-hp">
          {hud.maxShield > 0 && (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-0.5 text-[10px] font-bold tracking-wider text-[#63c8eb]">
                <Shield className="h-3 w-3" />
                {hud.shield}
              </span>
              <div
                className="relative h-1.5 w-20 overflow-hidden rounded-sm sm:w-28"
                style={{ backgroundColor: 'rgba(99, 200, 235, 0.16)' }}
                data-testid="hud-shield"
              >
                <div
                  className="absolute inset-y-0 left-0 bg-[#52c0e6] transition-[width] duration-100"
                  style={{
                    width: `${Math.max(0, Math.min(100, (hud.shield / hud.maxShield) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}
          <div className="flex items-baseline gap-1.5">
            <span className="text-[10px] font-bold tracking-widest text-[#c9bca0]">HP</span>
            <span
              className="text-3xl font-bold leading-none tabular-nums fps-hud-shadow sm:text-4xl"
              style={{ color: lowHp ? '#f06e58' : '#efe3c8' }}
            >
              {hud.hp}
            </span>
          </div>
          <div
            className="relative h-1.5 w-24 overflow-hidden rounded-sm sm:w-32"
            style={{ backgroundColor: 'rgba(239, 227, 200, 0.16)' }}
          >
            <div
              className="absolute inset-y-0 left-0 bg-[#c9432f] transition-[width] duration-300"
              style={{ width: `${Math.max(0, Math.min(100, ghostHp))}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 transition-[width] duration-75"
              style={{
                width: `${Math.max(0, Math.min(100, hud.hp))}%`,
                backgroundColor: lowHp ? '#e05842' : '#efe3c8',
              }}
            />
          </div>
        </div>

        <div className="h-10 w-px shrink-0 bg-[#efe3c8]/15" aria-hidden="true" />

        {/* Weapon slot switcher */}
        <div className="flex items-center gap-1.5" data-testid="hud-slots">
          {hud.slots.map((slotId, idx) => {
            const active = slotId === hud.weaponId;
            return (
              <button
                key={slotId}
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onSwitchWeapon?.(slotId);
                }}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] font-bold transition-colors sm:px-2.5 sm:text-xs"
                style={{
                  backgroundColor: active ? '#e8a33d' : 'rgba(239, 227, 200, 0.08)',
                  color: active ? '#181f1e' : 'rgba(239, 227, 200, 0.72)',
                }}
                data-testid={`slot-${slotId}`}
              >
                <span className="opacity-70">{slotHotkey(slotId, idx)}</span>
                <span className="hidden whitespace-nowrap sm:inline">
                  {SLOT_SHORT_NAMES[slotId] ?? slotId}
                </span>
              </button>
            );
          })}
        </div>

        <div className="h-10 w-px shrink-0 bg-[#efe3c8]/15" aria-hidden="true" />

        {/* Grenade & Ammo */}
        <div className="flex flex-col items-end gap-0.5" data-testid="hud-ammo">
          <div className="flex items-center gap-2">
            <span
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-bold tabular-nums"
              style={{
                color: hud.grenadeHeld
                  ? '#181f1e'
                  : hud.grenades > 0
                    ? '#f5b84b'
                    : 'rgba(239,227,200,0.4)',
                backgroundColor: hud.grenadeHeld ? '#f5b84b' : 'rgba(239,227,200,0.1)',
              }}
              data-testid="hud-grenade"
            >
              <Bomb className="h-3 w-3" />
              ×{hud.grenades}
            </span>
            <span className="whitespace-nowrap text-[11px] font-bold tracking-wider text-[#c9bca0]">
              {hud.weaponName}
              {hud.ads && !hud.isMelee ? ' · ADS' : ''}
            </span>
          </div>
          {hud.isMelee ? (
            <span className="text-3xl font-bold leading-none text-[#e8a33d] fps-hud-shadow sm:text-4xl">
              ∞
            </span>
          ) : hud.reloading ? (
            <span className="text-xl font-bold tracking-wider text-[#e8a33d] fps-hud-shadow sm:text-2xl">
              装填中
            </span>
          ) : (
            <div className="flex items-baseline gap-1 tabular-nums fps-hud-shadow">
              <span className="text-3xl font-bold leading-none text-[#e8a33d] sm:text-4xl">
                {hud.ammo}
              </span>
              <span className="text-base font-bold text-[#efe3c8]/65 sm:text-lg">/ {hud.mag}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
