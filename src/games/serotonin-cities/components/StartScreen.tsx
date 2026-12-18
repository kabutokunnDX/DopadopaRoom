import { useState } from 'react';
import { ArrowLeft, ArrowRight, FolderOpen, Play, Sparkles } from 'lucide-react';
import type { SaveSlotRecord } from '../game/saveManager';

interface StartScreenProps {
  hasAutoSave: boolean;
  autoSaveName?: string;
  autoSaveYearMonth?: string;
  defaultCityName: string;
  onContinueAutoSave: () => void;
  onStartNewCity: (cityName: string) => void;
  onOpenSaveSlots: () => void;
  onExit?: () => void;
  slots: (SaveSlotRecord | null)[];
}

export function StartScreen({
  hasAutoSave,
  autoSaveName,
  autoSaveYearMonth,
  defaultCityName,
  onContinueAutoSave,
  onStartNewCity,
  onOpenSaveSlots,
  onExit,
  slots,
}: StartScreenProps) {
  const [newName, setNewName] = useState(defaultCityName || 'ニュータウン');
  const savedSlotsCount = slots.filter(Boolean).length;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/35 dark:bg-slate-950/55 backdrop-blur-[3px]">
      <div className="w-full max-w-lg bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-6 sm:p-8 space-y-6">
          {/* Title Header */}
          <div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                アイソメトリック都市開発
              </p>
              {onExit && (
                <button
                  type="button"
                  onClick={onExit}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>DopadopaRoomへ戻る</span>
                </button>
              )}
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mt-1">
              SerotoninCities
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
              ハイウェイから道路や橋を伸ばして街を育て、施設・都市条例・ミッションを組み合わせて理想の都市を築く街づくりシミュレーション。
            </p>
          </div>

          {/* Primary Resume / New Game Actions */}
          <div className="space-y-3">
            {hasAutoSave && (
              <button
                type="button"
                onClick={onContinueAutoSave}
                className="w-full flex items-center justify-between px-4 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-sm text-left"
              >
                <div>
                  <div className="text-sm font-bold flex items-center gap-2">
                    <Play className="w-4 h-4 fill-current" />
                    <span>続きから再開する</span>
                  </div>
                  <div className="text-xs text-emerald-100 mt-0.5 font-mono-nums">
                    {autoSaveName || 'ニュータウン'} · {autoSaveYearMonth}
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 space-y-3">
              <div>
                <label
                  htmlFor="start-city-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  新しい街の名前
                </label>
                <input
                  id="start-city-name"
                  type="text"
                  maxLength={24}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="ニュータウン"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onStartNewCity(newName.trim() || 'ニュータウン')}
                  className={`flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 whitespace-nowrap ${
                    hasAutoSave
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{hasAutoSave ? '新しく街をつくる' : '街づくりを始める'}</span>
                </button>

                {savedSlotsCount > 0 && (
                  <button
                    type="button"
                    onClick={onOpenSaveSlots}
                    className="py-2.5 px-4 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors flex items-center gap-2 whitespace-nowrap"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>セーブから開く ({savedSlotsCount})</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Concise Quick Guide */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">1. 道と橋でつなぐ</div>
              <p className="mt-0.5 leading-relaxed">ハイウェイから道路を引き、川には橋をかけて領土を広げよう</p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">2. 施設と条例で発展</div>
              <p className="mt-0.5 leading-relaxed">大学や市庁舎・クリーン発電・都市条例で理想の街を育成</p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">3. 視点とミニマップ</div>
              <p className="mt-0.5 leading-relaxed">右下のミニマップやピンチ/WASDで広大な街を自由に移動</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
