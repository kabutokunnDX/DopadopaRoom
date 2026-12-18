import React, { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import {
  ARENA_META_LIST,
  cloneRoomSettings,
  DEFAULT_ROOM_SETTINGS,
  formatRoomRulesParts,
  type ArenaId,
  type ArenaRoomSettings,
  type HpMulOption,
  type ItemDropRateOption,
  type RoundTimeOption,
  type TeamSizeOption,
  type UltChargeMulOption,
  type WinRoundsOption,
} from '../shared/rules';
import { ARENAS, CFG } from '../shared/sim';

interface RoomSettingsModalProps {
  open: boolean;
  initialSettings: ArenaRoomSettings;
  title?: string;
  submitLabel?: string;
  onSave: (next: ArenaRoomSettings) => void;
  onClose: () => void;
}

const WIN_ROUND_OPTIONS: ReadonlyArray<{ value: WinRoundsOption; title: string; sub: string }> = [
  { value: 1, title: 'BO1', sub: '1本先取' },
  { value: 2, title: 'BO3', sub: '2本先取' },
  { value: 3, title: 'BO5', sub: '3本先取' },
  { value: 4, title: 'BO7', sub: '4本先取' },
  { value: 5, title: 'BO9', sub: '5本先取' },
];

const ITEM_DROP_OPTIONS: ReadonlyArray<{ value: ItemDropRateOption; label: string }> = [
  { value: 0, label: 'なし (0%)' },
  { value: 0.25, label: '少なめ (25%)' },
  { value: 0.5, label: '標準 (50%)' },
  { value: 1, label: '確定 (100%)' },
];

const ROUND_TIME_OPTIONS: ReadonlyArray<{ value: RoundTimeOption; label: string }> = [
  { value: 45, label: '45秒' },
  { value: 60, label: '60秒' },
  { value: 90, label: '90秒 (標準)' },
  { value: 120, label: '120秒' },
];

const ULT_MUL_OPTIONS: ReadonlyArray<{ value: UltChargeMulOption; label: string }> = [
  { value: 1, label: '1x (標準)' },
  { value: 1.5, label: '1.5x' },
  { value: 2, label: '2x' },
  { value: 3, label: '3x' },
];

const HP_MUL_OPTIONS: ReadonlyArray<{ value: HpMulOption; label: string }> = [
  { value: 0.5, label: '0.5x' },
  { value: 1, label: '1x (標準)' },
  { value: 1.5, label: '1.5x' },
  { value: 2, label: '2x' },
];

export const RoomSettingsModal: React.FC<RoomSettingsModalProps> = ({
  open,
  initialSettings,
  title = 'ルーム・試合ルール設定',
  submitLabel = '保存する',
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<ArenaRoomSettings>(() => cloneRoomSettings(initialSettings));

  useEffect(() => {
    if (open) {
      setDraft(cloneRoomSettings(initialSettings));
    }
  }, [open, initialSettings]);

  if (!open) return null;

  const summaryText = formatRoomRulesParts(draft).join(' · ');

  const handleSave = () => {
    onSave(cloneRoomSettings(draft));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#05080E]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-2xl max-h-[92vh] bg-[#0F1520] border border-slate-700/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <header className="px-4 sm:px-6 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-base sm:text-lg font-extrabold text-white truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="overlay-scroll flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          <div className="px-3.5 py-2.5 rounded-xl bg-[#0B0F17] border border-slate-800 text-xs text-slate-300 leading-relaxed">
            <span className="text-slate-500 font-semibold mr-2">現在の設定:</span>
            <span className="text-sky-300 font-semibold">{summaryText}</span>
          </div>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">対戦ステージ（アリーナ）</label>
              <span className="text-[11px] text-slate-400">地形・障害物・雰囲気を選択</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ARENA_META_LIST.map((meta) => {
                const active = draft.arenaId === meta.id;
                const layout = ARENAS[meta.id as ArenaId];
                const bg =
                  meta.id === 'arenaB'
                    ? '#18121d'
                    : meta.id === 'arenaC'
                      ? '#0d191c'
                      : '#131a26';
                const wallFill =
                  meta.id === 'arenaB'
                    ? '#a35d71'
                    : meta.id === 'arenaC'
                      ? '#2dd4bf'
                      : '#64748b';
                return (
                  <button
                    key={meta.id}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, arenaId: meta.id }))}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer flex flex-col gap-2 ${
                      active
                        ? 'bg-sky-500/15 border-sky-400 text-white'
                        : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                    }`}
                  >
                    <svg
                      viewBox={`0 0 ${CFG.W} ${CFG.H}`}
                      className="w-full h-16 rounded-md border border-slate-800/90"
                      style={{ backgroundColor: bg }}
                    >
                      {layout.walls.map(([wx, wy, ww, wh], idx) => (
                        <rect
                          key={idx}
                          x={wx}
                          y={wy}
                          width={ww}
                          height={wh}
                          rx={3}
                          fill={wallFill}
                        />
                      ))}
                      {layout.crates.map(([cx, cy], idx) => (
                        <rect
                          key={`c-${idx}`}
                          x={cx - 12}
                          y={cy - 12}
                          width={24}
                          height={24}
                          rx={3}
                          fill="#c48644"
                          opacity={0.75}
                        />
                      ))}
                    </svg>
                    <div>
                      <div className="text-xs sm:text-sm font-extrabold">{meta.name}</div>
                      <div className="text-[11px] text-slate-400">{meta.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">対戦人数（チーム形式）</label>
              <span className="text-[11px] text-slate-400">最大2vs2まで対応</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { value: 1 as TeamSizeOption, title: '1vs1', sub: 'タイマン勝負（最大2人）' },
                  { value: 2 as TeamSizeOption, title: '2vs2', sub: 'チーム戦（最大4人・青vs赤）' },
                ] as const
              ).map((opt) => {
                const active = draft.teamSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, teamSize: opt.value }))}
                    className={`py-2.5 px-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                    }`}
                  >
                    <div className="text-sm font-extrabold font-mono-num">{opt.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{opt.sub}</div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">対戦形式（BO・先取数）</label>
              <span className="text-[11px] text-slate-400">最大ラウンド数が決まります</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {WIN_ROUND_OPTIONS.map((opt) => {
                const active = draft.winRounds === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, winRounds: opt.value }))}
                    className={`py-2 px-2 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-extrabold font-mono-num">{opt.title}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{opt.sub}</div>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">壁越しの敵視認</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, wallVision: true }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    draft.wallVision
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                  }`}
                >
                  ON（常に表示）
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, wallVision: false }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    !draft.wallVision
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                  }`}
                >
                  OFF（壁裏は隠す）
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                OFFにすると壁の向こう側の敵・分身・方向矢印が見えなくなります
              </p>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">木箱の出現</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, cratesEnabled: true }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    draft.cratesEnabled
                      ? 'bg-sky-500/20 border-sky-400 text-white'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                  }`}
                >
                  あり（標準）
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, cratesEnabled: false }))}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                    !draft.cratesEnabled
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                  }`}
                >
                  なし（純粋勝負）
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                なしにするとアリーナの木箱と木箱アイテムが一切出現しません
              </p>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label className="text-xs font-bold text-slate-200">木箱破壊時のアイテム出現率</label>
              {!draft.cratesEnabled && (
                <span className="text-[11px] text-amber-400">※ 木箱が「なし」のため無効</span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ITEM_DROP_OPTIONS.map((opt) => {
                const active = Math.abs(draft.itemDropRate - opt.value) < 0.001;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!draft.cratesEnabled}
                    onClick={() => setDraft((prev) => ({ ...prev, itemDropRate: opt.value }))}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                      !draft.cratesEnabled
                        ? 'opacity-40 cursor-not-allowed bg-[#0B0F17] border-slate-800 text-slate-500'
                        : active
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 cursor-pointer'
                          : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300 cursor-pointer'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">1ラウンド時間</label>
              <div className="grid grid-cols-2 gap-1.5">
                {ROUND_TIME_OPTIONS.map((opt) => {
                  const active = draft.roundTimeSec === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, roundTimeSec: opt.value }))}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-white'
                          : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">ULTゲージ速度</label>
              <div className="grid grid-cols-2 gap-1.5">
                {ULT_MUL_OPTIONS.map((opt) => {
                  const active = Math.abs(draft.ultChargeMul - opt.value) < 0.001;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, ultChargeMul: opt.value }))}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-200">最大HP倍率</label>
              <div className="grid grid-cols-2 gap-1.5">
                {HP_MUL_OPTIONS.map((opt) => {
                  const active = Math.abs(draft.hpMul - opt.value) < 0.001;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, hpMul: opt.value }))}
                      className={`py-2 px-2 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                          : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        <footer className="px-4 sm:px-6 py-3.5 border-t border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-[#0B0F17]">
          <button
            type="button"
            onClick={() => setDraft(cloneRoomSettings(DEFAULT_ROOM_SETTINGS))}
            className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>標準に戻す</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              キャンセル
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitLabel}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
