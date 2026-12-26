import { ArrowLeft } from 'lucide-react';

interface TitleScreenProps {
  onStart: () => void;
  onOpenOnline: () => void;
  onOpenSettings: () => void;
  onExit?: () => void;
}

export function TitleScreen({ onStart, onOpenOnline, onOpenSettings, onExit }: TitleScreenProps) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-6 pb-6 pt-6 sm:px-12 sm:pb-8 sm:pt-8"
      style={{
        background:
          'linear-gradient(180deg, rgba(16,20,19,0.32) 0%, rgba(16,20,19,0.08) 42%, rgba(16,20,19,0.72) 100%)',
      }}
    >
      {/* Top quiet header mark with optional portal return */}
      <div className="flex items-center justify-between gap-3">
        {onExit ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onExit();
            }}
            className="pointer-events-auto inline-flex h-10 items-center gap-2 rounded border border-[#efe3c8]/30 px-4 text-xs font-bold text-[#efe3c8] transition-colors hover:bg-[#efe3c8]/15 sm:text-sm"
            style={{ backgroundColor: 'rgba(24, 31, 30, 0.78)' }}
          >
            <ArrowLeft className="h-4 w-4" />
            ロビーへ戻る
          </button>
        ) : (
          <div />
        )}
        <div className="hidden text-xs font-bold tracking-[0.22em] text-[#efe3c8] fps-hud-shadow sm:block sm:text-sm">
          Glock 19 · AK-47 · Knife · Arena
        </div>
      </div>

      {/* Bottom-left focal lockup & primary CTA over calm negative space */}
      <div className="pointer-events-auto flex w-full flex-col items-start gap-5">
        <svg
          viewBox="0 0 360 108"
          className="h-auto w-[280px] sm:w-[340px]"
          role="img"
          aria-label="1v1 FPS"
        >
          <rect x="2" y="10" width="6" height="86" fill="#e8a33d" />
          <text
            x="22"
            y="72"
            fill="#efe3c8"
            fontFamily="Barlow Semi Condensed, sans-serif"
            fontSize="74"
            fontWeight="700"
            letterSpacing="4"
            style={{ paintOrder: 'stroke fill', stroke: '#181f1e', strokeWidth: 7 }}
          >
            1v1 FPS
          </text>
          <line x1="22" y1="88" x2="210" y2="88" stroke="#e8a33d" strokeWidth="2.5" />
          <circle cx="222" cy="88" r="3" fill="#e8a33d" />
          <text
            x="236"
            y="93"
            fill="#e8a33d"
            fontFamily="Noto Sans JP, sans-serif"
            fontSize="16"
            fontWeight="700"
            letterSpacing="3"
            style={{ paintOrder: 'stroke fill', stroke: '#181f1e', strokeWidth: 4 }}
          >
            デュエル
          </text>
        </svg>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="min-h-[48px] whitespace-nowrap rounded bg-[#e8a33d] px-8 py-3 text-xl font-bold tracking-wide text-[#181f1e] shadow-lg transition-transform duration-150 hover:scale-[1.02] hover:bg-[#f0b04e] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#efe3c8]"
          >
            プレイする
          </button>
          <button
            type="button"
            data-testid="online-btn"
            onClick={onOpenOnline}
            className="min-h-[48px] whitespace-nowrap rounded border border-[#e8a33d]/60 px-6 py-3 text-lg font-bold text-[#e8a33d] transition-colors hover:bg-[#e8a33d]/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8a33d]"
            style={{ backgroundColor: 'rgba(24, 31, 30, 0.82)' }}
          >
            オンライン対戦
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[48px] whitespace-nowrap rounded border border-[#efe3c8]/35 px-6 py-3 text-lg font-bold text-[#efe3c8] transition-colors hover:bg-[#efe3c8]/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e8a33d]"
            style={{ backgroundColor: 'rgba(24, 31, 30, 0.78)' }}
          >
            設定
          </button>
        </div>

        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium tracking-wider text-[#efe3c8]/90 fps-hud-shadow sm:text-sm">
          <span className="whitespace-nowrap">WASD 移動</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">左クリック 射撃</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">右クリック ADS(切替)</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">1-3/Q 武器切替</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">R リロード</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">G グレネード(長押し)</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">C しゃがみ</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">Esc 一時停止</span>
        </p>
      </div>
    </div>
  );
}
