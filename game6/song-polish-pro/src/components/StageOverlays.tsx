import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Grid2x2,
  Info,
  Maximize2,
  Square,
  X,
} from 'lucide-react';
import { VIEW_MODES } from '../game/constants';
import type { TileInspectInfo, ToastItem, ViewMode } from '../game/types';

interface StageOverlaysProps {
  advisorText: string;
  advisorTone: 'neutral' | 'warn' | 'good';
  viewMode: ViewMode;
  brushSize: 1 | 3;
  inspectInfo: TileInspectInfo | null;
  lockedInspect: boolean;
  toasts: ToastItem[];
  onSetViewMode: (v: ViewMode) => void;
  onFitView: () => void;
  onToggleBrush: () => void;
  onClearInspect: () => void;
}

export function StageOverlays({
  advisorText,
  advisorTone,
  viewMode,
  brushSize,
  inspectInfo,
  lockedInspect,
  toasts,
  onSetViewMode,
  onFitView,
  onToggleBrush,
  onClearInspect,
}: StageOverlaysProps) {
  return (
    <>
      {/* Top-left: Advisor + Layer View Switcher */}
      <div className="absolute left-3 top-3 right-16 flex flex-col items-start gap-2 pointer-events-none z-10">
        <div className="pointer-events-auto flex items-center gap-2 bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-lg px-3 py-1.5 shadow-sm max-w-full">
          {advisorTone === 'warn' ? (
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          ) : advisorTone === 'good' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          ) : (
            <Compass className="w-4 h-4 text-sky-500 shrink-0" />
          )}
          <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
            {advisorText}
          </span>
        </div>

        <div
          className="pointer-events-auto flex items-center gap-1 p-1 bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-sm"
          role="group"
          aria-label="マップ表示レイヤー"
        >
          {VIEW_MODES.map((m) => {
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSetViewMode(m.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Top-right: Fit View and Brush Controls (Pinch/Wheel handles zoom) */}
      <div className="absolute right-3 top-3 flex flex-col gap-1.5 z-10">
        <button
          type="button"
          onClick={onFitView}
          title="街全体を表示"
          aria-label="街全体を表示"
          className="w-10 h-10 flex items-center justify-center rounded-lg bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shadow-sm transition-colors"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onToggleBrush}
          title={brushSize === 1 ? 'ブラシサイズ: 1×1（クリックで3×3へ）' : 'ブラシサイズ: 3×3（クリックで1×1へ）'}
          aria-label="ブラシサイズ切替"
          className={`w-10 h-10 flex flex-col items-center justify-center rounded-lg backdrop-blur-sm border shadow-sm transition-colors ${
            brushSize === 3
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white/92 dark:bg-slate-900/92 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          {brushSize === 3 ? <Grid2x2 className="w-4 h-4" /> : <Square className="w-3.5 h-3.5" />}
          <span className="text-[9px] font-mono-nums leading-none mt-0.5">
            {brushSize === 3 ? '3×3' : '1×1'}
          </span>
        </button>
      </div>

      {/* Bottom-left: Compact Tile Inspector */}
      {inspectInfo && (
        <div className="absolute left-3 bottom-3 z-10 max-w-xs bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-xl px-3.5 py-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {inspectInfo.type === 0 && inspectInfo.hasTree ? '森林' : inspectInfo.name}
              </span>
              {inspectInfo.footprintSize === 2 && (
                <span className="text-[11px] font-mono-nums text-slate-500 dark:text-slate-400">
                  2×2
                </span>
              )}
              {inspectInfo.level > 0 && inspectInfo.type >= 2 && inspectInfo.type <= 4 && (
                <span className="text-xs font-mono-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                  Lv.{inspectInfo.level}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono-nums text-slate-400 dark:text-slate-500">
                ({inspectInfo.x}, {inspectInfo.y})
              </span>
              {lockedInspect && (
                <button
                  type="button"
                  onClick={onClearInspect}
                  aria-label="閉じる"
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
            {!inspectInfo.owned ? (
              <span className="text-amber-600 dark:text-amber-400">未開放エリア（拡張で購入可能）</span>
            ) : (
              <>
                {inspectInfo.level > 0 && inspectInfo.type >= 2 && inspectInfo.type <= 4 && (
                  <>
                    <span className="font-mono-nums">入居率 {inspectInfo.occupancy}%</span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                {inspectInfo.type >= 10 && inspectInfo.type <= 15 && (
                  <>
                    <span className="font-mono-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                      集客 {inspectInfo.visitors.toLocaleString()}人
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        inspectInfo.hasRoadAccess
                          ? 'text-slate-600 dark:text-slate-300'
                          : 'text-amber-600 dark:text-amber-400'
                      }
                    >
                      道路 {inspectInfo.hasRoadAccess ? '接続済' : '未接続'}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                {((inspectInfo.type >= 2 && inspectInfo.type <= 4) ||
                  (inspectInfo.type >= 10 && inspectInfo.type <= 15)) && (
                  <>
                    <span className={inspectInfo.hasPower ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                      電力 {inspectInfo.hasPower ? '供給済' : '未供給'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className={inspectInfo.hasWater ? 'text-sky-600 dark:text-sky-400' : 'text-rose-500'}>
                      水道 {inspectInfo.hasWater ? '供給済' : '未供給'}
                    </span>
                  </>
                )}
                {inspectInfo.type === 1 && (
                  <span>
                    {inspectInfo.hasRoadAccess ? 'ハイウェイ接続済' : '未接続'} · 交通量{' '}
                    <strong className="font-mono-nums">{inspectInfo.trafficDensity}</strong>
                  </span>
                )}
                {inspectInfo.pollution > 2 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-purple-600 dark:text-purple-400 font-mono-nums">
                      公害 {inspectInfo.pollution}
                    </span>
                  </>
                )}
                {inspectInfo.civicBonus > 1 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-mono-nums">
                      魅力 +{inspectInfo.civicBonus}
                    </span>
                  </>
                )}
                {inspectInfo.type >= 2 && inspectInfo.type <= 4 && inspectInfo.level === 0 && inspectInfo.zoneIssue > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 block w-full mt-0.5">
                    {inspectInfo.zoneIssue === 1
                      ? '電力または水道が届いていません'
                      : '接続された道路から2マス以内に配置してください'}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Bottom-center: Toast Queue */}
      <div className="absolute left-1/2 bottom-4 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none z-20 max-w-[90vw]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-2 rounded-xl text-xs font-medium shadow-md border backdrop-blur-sm transition-all duration-200 ${
              t.tone === 'milestone'
                ? 'bg-emerald-700/95 border-emerald-500 text-white'
                : t.tone === 'warn'
                ? 'bg-amber-900/95 border-amber-600 text-amber-50'
                : 'bg-slate-900/92 border-slate-700 text-white'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </>
  );
}
