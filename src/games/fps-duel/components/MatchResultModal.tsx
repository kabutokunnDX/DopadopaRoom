import type { MatchStats } from '../game/engine';

interface MatchResultModalProps {
  stats: MatchStats;
  isOnline?: boolean;
  rematchReadyCount?: number;
  onRematch: () => void;
  onTitle: () => void;
}

export function MatchResultModal({
  stats,
  isOnline = false,
  rematchReadyCount = 0,
  onRematch,
  onTitle,
}: MatchResultModalProps) {
  const isWin = stats.winner === 'player';
  const accuracy = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 0;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isWin ? '試合勝利' : '試合敗北'}
      style={{ backgroundColor: 'rgba(10, 14, 13, 0.72)' }}
    >
      <div
        className="w-full max-w-md rounded border border-[#efe3c8]/25 p-7 text-[#efe3c8] shadow-2xl"
        style={{ backgroundColor: 'rgba(24, 31, 30, 0.97)' }}
      >
        <div className="mb-1 text-xs font-bold tracking-[0.22em] text-[#c9bca0]">
          {stats.roundsToWin} ラウンド先取 · 試合結果
        </div>
        <h2
          className="mb-4 text-4xl font-bold tracking-wide"
          style={{ color: isWin ? '#e8a33d' : '#e06753' }}
        >
          {isWin ? '勝利' : '敗北'}
        </h2>

        {/* Score display */}
        <div className="mb-5 flex items-baseline justify-center gap-6 rounded border border-[#efe3c8]/15 bg-[#1d2524] py-4 tabular-nums">
          <div className="flex flex-col items-center">
            <span className="text-xs font-bold tracking-widest text-[#e8a33d]">YOU</span>
            <span className="text-5xl font-bold text-[#efe3c8]">{stats.playerScore}</span>
          </div>
          <span className="text-3xl font-bold text-[#efe3c8]/40">:</span>
          <div className="flex flex-col items-center">
            <span className="text-xs font-bold tracking-widest text-[#c9bca0]">
              {isOnline ? 'OPP' : 'BOT'}
            </span>
            <span className="text-5xl font-bold text-[#efe3c8]">{stats.botScore}</span>
          </div>
        </div>

        {/* Stat tiles */}
        <div className="mb-6 grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded border border-[#efe3c8]/12 bg-[#232d2b] py-3">
            <div className="text-2xl font-bold text-[#efe3c8] tabular-nums">{stats.kills}</div>
            <div className="text-[11px] font-bold text-[#c9bca0]">撃破</div>
          </div>
          <div className="rounded border border-[#efe3c8]/12 bg-[#232d2b] py-3">
            <div className="text-2xl font-bold text-[#e8a33d] tabular-nums">{stats.headshots}</div>
            <div className="text-[11px] font-bold text-[#c9bca0]">HS</div>
          </div>
          <div className="rounded border border-[#efe3c8]/12 bg-[#232d2b] py-3">
            <div className="text-2xl font-bold text-[#efe3c8] tabular-nums">{accuracy}%</div>
            <div className="text-[11px] font-bold text-[#c9bca0]">命中率</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRematch}
            className="min-h-[48px] w-full rounded bg-[#e8a33d] px-4 py-2.5 text-lg font-bold text-[#181f1e] transition-colors hover:bg-[#f0b04e]"
          >
            {isOnline && rematchReadyCount > 0 ? `再戦待機中 (${rematchReadyCount}/2)` : 'もう一戦する'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="min-h-[42px] w-full rounded border border-[#efe3c8]/20 bg-[#283331] px-4 py-2 text-sm font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f]"
          >
            タイトルに戻る
          </button>
        </div>
      </div>
    </div>
  );
}
