import { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Grid2x2,
  Info,
  Map as MapIcon,
  Maximize2,
  Square,
  Target,
  X,
} from 'lucide-react';
import { GRID_SIZE, TILE_H, TILE_W, VIEW_MODES, isCivicOrLandmark } from '../game/constants';
import type { CityEngine } from '../game/engine';
import type { Camera, MissionStatus, TileInspectInfo, ToastItem, ViewMode } from '../game/types';

interface StageOverlaysProps {
  engine: CityEngine;
  camRef: React.MutableRefObject<Camera>;
  viewportSize: { w: number; h: number };
  dark: boolean;
  advisorText: string;
  advisorTone: 'neutral' | 'warn' | 'good';
  viewMode: ViewMode;
  brushSize: 1 | 3;
  inspectInfo: TileInspectInfo | null;
  lockedInspect: boolean;
  toasts: ToastItem[];
  missions: MissionStatus[];
  missionsOpen: boolean;
  minimapOpen: boolean;
  onSetViewMode: (v: ViewMode) => void;
  onFitView: () => void;
  onToggleBrush: () => void;
  onClearInspect: () => void;
  onToggleMissions: () => void;
  onToggleMinimap: () => void;
  onJumpToGrid: (gx: number, gy: number) => void;
}

const MM_SIZE = 144;

function MiniMap({
  engine,
  camRef,
  viewportSize,
  dark,
  onJumpToGrid,
  onClose,
}: {
  engine: CityEngine;
  camRef: React.MutableRefObject<Camera>;
  viewportSize: { w: number; h: number };
  dark: boolean;
  onJumpToGrid: (gx: number, gy: number) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const s = MM_SIZE / GRID_SIZE;
      ctx.fillStyle = dark ? '#0f172a' : '#e2e8f0';
      ctx.fillRect(0, 0, MM_SIZE, MM_SIZE);

      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const i = y * GRID_SIZE + x;
          const owned = engine.inOwn(x, y);
          const t = engine.type[i];

          let col: string;
          if (t === 9) col = '#38bdf8';
          else if (engine.bridge[i]) col = '#93c5fd';
          else if (t === 8) col = '#334155';
          else if (t === 1) col = '#64748b';
          else if (t === 2) col = engine.lv[i] ? '#22c55e' : '#86efac';
          else if (t === 3) col = engine.lv[i] ? '#3b82f6' : '#93c5fd';
          else if (t === 4) col = engine.lv[i] ? '#eab308' : '#fde047';
          else if (t === 5) col = '#4ade80';
          else if (t === 6 || t === 16) col = '#f97316';
          else if (t === 7) col = '#0ea5e9';
          else if (isCivicOrLandmark(t)) col = '#a855f7';
          else col = owned ? (dark ? '#1e3a2f' : '#a7d89c') : dark ? '#111c26' : '#6f8f72';

          ctx.fillStyle = col;
          ctx.fillRect(x * s, y * s, Math.ceil(s), Math.ceil(s));

          if (!owned && t !== 9 && t !== 8) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
            ctx.fillRect(x * s, y * s, Math.ceil(s), Math.ceil(s));
          }
        }
      }

      // Chunk grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (const c of [1, 2]) {
        const p = (c * 32) * s;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, MM_SIZE);
        ctx.moveTo(0, p);
        ctx.lineTo(MM_SIZE, p);
        ctx.stroke();
      }

      // Viewport diamond overlay
      const cam = camRef.current;
      const { w, h } = viewportSize;
      const toGrid = (px: number, py: number): [number, number] => {
        const wx = (px - cam.x) / cam.z;
        const wy = (py - cam.y) / cam.z;
        const gx = (wy / (TILE_H / 2) + wx / (TILE_W / 2)) / 2;
        const gy = (wy / (TILE_H / 2) - wx / (TILE_W / 2)) / 2;
        return [gx * s, gy * s];
      };
      const corners = [toGrid(0, 0), toGrid(w, 0), toGrid(w, h), toGrid(0, h)];
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(corners[0][0], corners[0][1]);
      for (let k = 1; k < 4; k++) ctx.lineTo(corners[k][0], corners[k][1]);
      ctx.closePath();
      ctx.stroke();
    };

    draw();
    const timer = window.setInterval(draw, 140);
    return () => window.clearInterval(timer);
  }, [engine, camRef, viewportSize, dark]);

  const jumpFromPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, ((e.clientX - rect.left) / rect.width) * GRID_SIZE));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, ((e.clientY - rect.top) / rect.height) * GRID_SIZE));
    onJumpToGrid(gx, gy);
  };

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-xl p-2 shadow-md">
      <div className="flex items-center justify-between gap-2 mb-1.5 px-0.5">
        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
          <MapIcon className="w-3 h-3 text-emerald-500" />
          <span>マップレーダー</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="ミニマップを閉じる"
          className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={MM_SIZE}
        height={MM_SIZE}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          draggingRef.current = true;
          jumpFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) jumpFromPointer(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        className="w-[144px] h-[144px] rounded-lg border border-slate-200 dark:border-slate-700 cursor-crosshair block touch-none"
        title="クリック・ドラッグで視点を移動 [M]"
      />
    </div>
  );
}

export function StageOverlays({
  engine,
  camRef,
  viewportSize,
  dark,
  advisorText,
  advisorTone,
  viewMode,
  brushSize,
  inspectInfo,
  lockedInspect,
  toasts,
  missions,
  missionsOpen,
  minimapOpen,
  onSetViewMode,
  onFitView,
  onToggleBrush,
  onClearInspect,
  onToggleMissions,
  onToggleMinimap,
  onJumpToGrid,
}: StageOverlaysProps) {
  const activeMission = missions.find((m) => !m.completed) ?? missions[missions.length - 1];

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

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <div
            className="flex items-center gap-1 p-1 bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-sm"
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

          {!missionsOpen && activeMission && !activeMission.completed && (
            <button
              type="button"
              onClick={onToggleMissions}
              className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 shadow-sm text-xs hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              title="クリックして全ミッションを確認"
            >
              <Target className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                {activeMission.title}
              </span>
              <span className="font-mono-nums text-slate-500 dark:text-slate-400">
                {activeMission.progressText}
              </span>
              <span className="font-mono-nums text-emerald-600 dark:text-emerald-400 font-semibold">
                +${activeMission.reward.toLocaleString()}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Top-right: Fit View, Brush, and Minimap Toggle */}
      <div className="absolute right-3 top-3 flex flex-col items-end gap-1.5 z-10">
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
          title={brushSize === 1 ? 'ブラシサイズ: 1×1（クリックで3×3へ）[B]' : 'ブラシサイズ: 3×3（クリックで1×1へ）[B]'}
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
        <button
          type="button"
          onClick={onToggleMinimap}
          title="ミニマップ表示切替 [M]"
          aria-label="ミニマップ表示切替"
          className={`w-10 h-10 flex items-center justify-center rounded-lg backdrop-blur-sm border shadow-sm transition-colors ${
            minimapOpen
              ? 'bg-emerald-600 border-emerald-600 text-white'
              : 'bg-white/92 dark:bg-slate-900/92 border-slate-200 dark:border-slate-700/80 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <MapIcon className="w-4 h-4" />
        </button>

        {/* Mayor Missions Drawer */}
        {missionsOpen && (
          <div className="mt-1 w-72 sm:w-80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700/80 rounded-xl shadow-lg overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <Target className="w-4 h-4 text-emerald-500" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  市長ミッション ({missions.filter((m) => m.completed).length}/{missions.length})
                </span>
              </div>
              <button
                type="button"
                onClick={onToggleMissions}
                aria-label="閉じる"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto overlay-scroll divide-y divide-slate-100 dark:divide-slate-800">
              {missions.map((m) => (
                <div key={m.id} className="px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        m.completed
                          ? 'text-emerald-600 dark:text-emerald-400 line-through'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {m.title}
                    </span>
                    <span className="text-[11px] font-mono-nums font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      +${m.reward.toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{m.desc}</p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-sm overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          m.completed ? 'bg-emerald-500' : 'bg-sky-500'
                        }`}
                        style={{ width: `${Math.round(m.progressRatio * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {m.progressText}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom-right: Interactive Radar Minimap */}
      {minimapOpen && (
        <div className="absolute right-3 bottom-3 z-10">
          <MiniMap
            engine={engine}
            camRef={camRef}
            viewportSize={viewportSize}
            dark={dark}
            onJumpToGrid={onJumpToGrid}
            onClose={onToggleMinimap}
          />
        </div>
      )}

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
                {isCivicOrLandmark(inspectInfo.type) && (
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
                  isCivicOrLandmark(inspectInfo.type)) && (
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
                    {inspectInfo.isBridge ? '水上橋梁 · ' : ''}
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
                {inspectInfo.hasSafety && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-600 dark:text-rose-400">防災圏</span>
                  </>
                )}
                {inspectInfo.hasEducation && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-600 dark:text-amber-400">教育圏</span>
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
