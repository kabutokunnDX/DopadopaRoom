import { formatDuration, formatScore } from '../game/rules';
import type { RunSummary } from '../game/types';

interface StatusModalProps {
  mode: 'paused' | 'victory' | 'gameover';
  summary: RunSummary | null;
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenLayoutEditor?: () => void;
  onRestart: () => void;
  onContinueEndless: () => void;
  onTitle: () => void;
  onExit?: () => void;
}

export function StatusModal({
  mode,
  summary,
  onResume,
  onOpenSettings,
  onOpenLayoutEditor,
  onRestart,
  onContinueEndless,
  onTitle,
  onExit,
}: StatusModalProps) {
  const title =
    mode === 'paused' ? '一時停止' : mode === 'victory' ? '作戦完了' : '艦機喪失';
  const subtitle =
    mode === 'paused'
      ? '戦闘を一時中断しています'
      : mode === 'victory'
        ? '全敵要塞艦隊を撃破しました'
        : '船体限界により軌道上より離脱';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040914]/65 px-4">
      <div className="w-full max-w-md hud-panel hud-chamfer p-6 sm:p-7 text-slate-100">
        <div className="text-[11px] tracking-[0.22em] text-sky-300/80 font-tactical uppercase">
          {mode === 'paused' ? 'Paused' : mode === 'victory' ? 'Mission Complete' : 'Mission Failed'}
        </div>
        <h2 className="mt-1 font-tactical text-2xl sm:text-3xl font-bold text-slate-50 hud-text-shadow">
          {title}
        </h2>
        <p className="mt-1 text-sm text-slate-300">{subtitle}</p>

        {summary && mode !== 'paused' && (
          <div className="mt-5 grid grid-cols-3 gap-3 border-y border-sky-200/15 py-4">
            <div>
              <div className="text-[10px] text-sky-200/75">スコア</div>
              <div className="font-tactical text-lg font-bold text-amber-300">
                {formatScore(summary.score)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-sky-200/75">最高記録</div>
              <div className="font-tactical text-lg font-bold text-slate-100">
                {formatScore(summary.bestScore)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-sky-200/75">
                {mode === 'victory' ? 'クリア時間' : '到達波'}
              </div>
              <div className="font-tactical text-lg font-bold text-sky-300">
                {mode === 'victory' ? formatDuration(summary.elapsedTime) : `WAVE ${summary.wave}`}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-sky-200/75">撃破数</div>
              <div className="font-tactical text-base font-semibold text-slate-100">
                {summary.kills}機
              </div>
            </div>
            <div>
              <div className="text-[10px] text-sky-200/75">被ダメージ</div>
              <div className="font-tactical text-base font-semibold text-slate-100">
                {summary.damageTaken}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-sky-200/75">
                {mode === 'victory' ? '残存船体' : '旗艦残HP'}
              </div>
              <div className="font-tactical text-base font-semibold text-slate-100">
                {mode === 'victory'
                  ? `${summary.hullRemaining}%`
                  : summary.bossHpRemainingRatio > 0
                    ? `${Math.round(summary.bossHpRemainingRatio * 100)}%`
                    : '—'}
              </div>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          {mode === 'paused' && (
            <>
              <button
                type="button"
                onClick={onResume}
                className="w-full py-3 px-5 hud-btn-primary hud-chamfer-sm font-semibold text-slate-950 tracking-wider"
              >
                再開する
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="w-full py-2.5 px-5 hud-btn-ghost hud-chamfer-sm text-sm font-medium text-cyan-200 tracking-wide"
              >
                設定を開く
              </button>
              {onOpenLayoutEditor && (
                <button
                  type="button"
                  onClick={onOpenLayoutEditor}
                  className="w-full py-2.5 px-5 hud-btn-ghost hud-chamfer-sm text-sm font-medium text-amber-200 tracking-wide"
                >
                  ボタン配置・大きさ変更
                </button>
              )}
            </>
          )}
          {mode === 'victory' && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="w-full py-3 px-5 hud-btn-primary hud-chamfer-sm font-semibold text-slate-950 tracking-wider"
            >
              エンドレス戦へ進む
            </button>
          )}
          <button
            type="button"
            data-start={mode !== 'paused' ? 'true' : undefined}
            onClick={onRestart}
            className={`w-full py-3 px-5 hud-chamfer-sm font-semibold tracking-wider ${
              mode === 'gameover'
                ? 'hud-btn-primary text-slate-950'
                : 'hud-btn-ghost text-slate-100'
            }`}
          >
            {mode === 'paused' ? '再出撃する' : 'もう一度出撃する'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 px-5 hud-btn-ghost hud-chamfer-sm text-sm text-sky-200/90"
          >
            タイトルへ戻る
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="w-full py-2 px-5 hud-btn-ghost hud-chamfer-sm text-xs text-slate-300"
            >
              ロビーへ戻る
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
