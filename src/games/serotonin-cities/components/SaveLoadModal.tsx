import { useRef, useState } from 'react';
import { Download, FolderOpen, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import type { SaveSlotRecord } from '../game/saveManager';

interface SaveLoadModalProps {
  open: boolean;
  cityName: string;
  slots: (SaveSlotRecord | null)[];
  hasAutoSave: boolean;
  onClose: () => void;
  onRenameCity: (name: string) => void;
  onSaveSlot: (idx: 0 | 1 | 2) => void;
  onLoadSlot: (idx: 0 | 1 | 2) => void;
  onDeleteSlot: (idx: 0 | 1 | 2) => void;
  onLoadAutoSave: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onNewCity: () => void;
}

function formatDateTime(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${d.getFullYear()}/${mm}/${dd} ${hh}:${mi}`;
}

export function SaveLoadModal({
  open,
  cityName,
  slots,
  hasAutoSave,
  onClose,
  onRenameCity,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onLoadAutoSave,
  onExportJson,
  onImportJson,
  onNewCity,
}: SaveLoadModalProps) {
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              セーブ・ロード管理
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ブラウザに最大3スロット保存、JSONファイルでの書き出しにも対応しています
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto overlay-scroll">
          {/* City Name Input */}
          <div>
            <label
              htmlFor="city-name-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
            >
              現在の街の名前
            </label>
            <input
              id="city-name-input"
              type="text"
              maxLength={24}
              value={cityName}
              onChange={(e) => onRenameCity(e.target.value)}
              placeholder="ニュータウン"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {/* Save Slots */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                手動セーブスロット
              </span>
              {hasAutoSave && (
                <button
                  type="button"
                  onClick={onLoadAutoSave}
                  className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  オートセーブを復元
                </button>
              )}
            </div>

            {([0, 1, 2] as const).map((idx) => {
              const slot = slots[idx];
              return (
                <div
                  key={idx}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-nums text-slate-400 dark:text-slate-500">
                        #{idx + 1}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {slot ? slot.name : '空きスロット'}
                      </span>
                    </div>
                    {slot ? (
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                        <span>{slot.rank}</span>
                        <span aria-hidden="true">·</span>
                        <span>人口 {slot.pop.toLocaleString()}</span>
                        <span aria-hidden="true">·</span>
                        <span>${slot.money.toLocaleString()}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {slot.year}年{slot.month}月
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(slot.savedAt)}</span>
                      </div>
                    ) : (
                      <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
                        現在の街をこのスロットに記録できます
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSaveSlot(idx)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {slot ? '上書き' : '保存'}
                    </button>
                    {slot && (
                      <>
                        <button
                          type="button"
                          onClick={() => onLoadSlot(idx)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          ロード
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSlot(idx)}
                          title="スロットを削除"
                          aria-label="スロットを削除"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* File Export / Import & New City */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onExportJson}
                className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                JSON書き出し
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onImportJson(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                JSON読み込み
              </button>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                新しい街を始める
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-600 dark:text-rose-400">現在の未保存データは消えます</span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onNewCity();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                >
                  実行
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  キャンセル
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
