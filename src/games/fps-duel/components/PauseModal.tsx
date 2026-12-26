interface PauseModalProps {
  playerScore: number;
  botScore: number;
  isOnline?: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onReset: () => void;
  onTitle: () => void;
  onExit?: () => void;
}

export function PauseModal({
  playerScore,
  botScore,
  isOnline = false,
  onResume,
  onOpenSettings,
  onReset,
  onTitle,
  onExit,
}: PauseModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="一時停止"
      style={{ backgroundColor: 'rgba(10, 14, 13, 0.62)' }}
    >
      <div
        className="w-full max-w-sm rounded border border-[#efe3c8]/20 p-6 text-[#efe3c8] shadow-2xl"
        style={{ backgroundColor: 'rgba(24, 31, 30, 0.96)' }}
      >
        <h2 className="mb-1 text-2xl font-bold tracking-wide text-[#e8a33d]">
          {isOnline ? 'メニュー' : '一時停止'}
        </h2>
        <div className="mb-5 flex items-baseline gap-3 border-b border-[#efe3c8]/15 pb-4 text-sm text-[#c9bca0]">
          <span>現在のスコア</span>
          <span className="text-2xl font-bold text-[#efe3c8] tabular-nums">
            {playerScore} : {botScore}
          </span>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="min-h-[44px] w-full rounded bg-[#e8a33d] px-4 py-2.5 text-lg font-bold text-[#181f1e] transition-colors hover:bg-[#f0b04e]"
          >
            ゲームを再開
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] w-full rounded border border-[#efe3c8]/25 bg-[#283331] px-4 py-2.5 text-base font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f]"
          >
            設定
          </button>
          {!isOnline && (
            <button
              type="button"
              onClick={onReset}
              className="min-h-[44px] w-full rounded border border-[#efe3c8]/25 bg-[#283331] px-4 py-2.5 text-base font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f]"
            >
              試合をリセット
            </button>
          )}
          <button
            type="button"
            onClick={onTitle}
            className="min-h-[40px] w-full rounded px-4 py-2 text-sm font-bold text-[#c9bca0] transition-colors hover:bg-[#efe3c8]/10 hover:text-[#efe3c8]"
          >
            {isOnline ? '退出してタイトルへ' : 'タイトルに戻る'}
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="min-h-[40px] w-full rounded border border-[#efe3c8]/15 px-4 py-2 text-xs font-bold text-[#c9bca0]/85 transition-colors hover:bg-[#efe3c8]/10 hover:text-[#efe3c8]"
            >
              DopadopaRoomへ戻る
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
