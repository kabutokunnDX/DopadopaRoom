import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import { JumpActionIcon, SlideActionIcon } from './ParkourIcons';

export type ParkourControlId = 'jump' | 'slide';

export interface ParkourControlOverride {
  x: number; // normalized 0..1 of viewport width
  y: number; // normalized 0..1 of viewport height
  scale: number; // 0.5..1.8
}

export type ParkourCustomLayout = Partial<Record<ParkourControlId, ParkourControlOverride>>;

export interface ComputedButtonGeom {
  id: ParkourControlId;
  cx: number;
  cy: number;
  size: number;
  r: number;
  scale: number;
  baseSize: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function computeParkourButtonGeoms(
  viewportW: number,
  viewportH: number,
  isTouch: boolean,
  custom?: ParkourCustomLayout
): Record<ParkourControlId, ComputedButtonGeom> {
  const compactH = viewportH <= 460;
  const slideBase = isTouch ? (compactH ? 70 : 80) : 70;
  const jumpBase = isTouch ? (compactH ? 76 : 88) : 76;

  const rightPad = viewportW >= 640 ? 24 : 16;
  const bottomPad = 20;
  const gap = 12;

  const defaultJumpCx = viewportW - rightPad - jumpBase / 2;
  const defaultJumpCy = viewportH - bottomPad - jumpBase / 2;
  const defaultSlideCx = defaultJumpCx;
  const defaultSlideCy = defaultJumpCy - jumpBase / 2 - gap - slideBase / 2;

  const resolve = (
    id: ParkourControlId,
    baseSize: number,
    defCx: number,
    defCy: number
  ): ComputedButtonGeom => {
    const ov = custom?.[id];
    const scale = clamp(ov?.scale ?? 1, 0.5, 1.8);
    const size = Math.round(baseSize * scale);
    const r = size / 2;
    const rawCx = ov && Number.isFinite(ov.x) ? ov.x * viewportW : defCx;
    const rawCy = ov && Number.isFinite(ov.y) ? ov.y * viewportH : defCy;
    const cx = clamp(rawCx, r + 6, Math.max(r + 6, viewportW - r - 6));
    const cy = clamp(rawCy, r + 6, Math.max(r + 6, viewportH - r - 6));
    return { id, cx, cy, size, r, scale, baseSize };
  };

  return {
    jump: resolve('jump', jumpBase, defaultJumpCx, defaultJumpCy),
    slide: resolve('slide', slideBase, defaultSlideCx, defaultSlideCy),
  };
}

function cloneLayout(layout?: ParkourCustomLayout): ParkourCustomLayout {
  const out: ParkourCustomLayout = {};
  if (!layout) return out;
  (['jump', 'slide'] as ParkourControlId[]).forEach((id) => {
    const entry = layout[id];
    if (entry && Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
      out[id] = {
        x: clamp(entry.x, 0, 1),
        y: clamp(entry.y, 0, 1),
        scale: clamp(entry.scale ?? 1, 0.5, 1.8),
      };
    }
  });
  return out;
}

const CONTROL_LABELS: Record<ParkourControlId, string> = {
  jump: '跳 / ジャンプ',
  slide: '滑 / スライド',
};

interface ParkourLayoutEditorProps {
  initialLayout?: ParkourCustomLayout;
  isTouch: boolean;
  onSave: (layout: ParkourCustomLayout) => void;
  onCancel: () => void;
}

export default function ParkourLayoutEditor({
  initialLayout,
  isTouch,
  onSave,
  onCancel,
}: ParkourLayoutEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<ParkourCustomLayout>(() => cloneLayout(initialLayout));
  const [selected, setSelected] = useState<ParkourControlId>('jump');
  const [viewport, setViewport] = useState(() => ({
    w: document.documentElement.clientWidth || window.innerWidth,
    h: document.documentElement.clientHeight || window.innerHeight,
  }));

  const dragStateRef = useRef<{
    mode: 'move' | 'resize' | null;
    id: ParkourControlId;
    pointerId: number | null;
    offsetX: number;
    offsetY: number;
  }>({
    mode: null,
    id: 'jump',
    pointerId: null,
    offsetX: 0,
    offsetY: 0,
  });

  useEffect(() => {
    const updateSize = () => {
      const el = stageRef.current;
      const w = el ? el.clientWidth : document.documentElement.clientWidth || window.innerWidth;
      const h = el ? el.clientHeight : document.documentElement.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    updateSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    if (ro && stageRef.current) ro.observe(stageRef.current);
    window.addEventListener('resize', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, []);

  const geoms = useMemo(
    () => computeParkourButtonGeoms(viewport.w, viewport.h, isTouch, draft),
    [viewport.w, viewport.h, isTouch, draft]
  );

  const selectedGeom = geoms[selected];
  const selectedScale = selectedGeom.scale;

  const getResizeHandlePos = useCallback((geom: ComputedButtonGeom) => {
    const angle = Math.PI / 4;
    return {
      hx: geom.cx + Math.cos(angle) * geom.r,
      hy: geom.cy + Math.sin(angle) * geom.r,
    };
  }, []);

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st.mode || st.pointerId !== e.pointerId) return;
    e.stopPropagation();

    const cur = geoms[st.id];

    if (st.mode === 'move') {
      let nx = e.clientX + st.offsetX;
      let ny = e.clientY + st.offsetY;

      // Subtle magnetic snap to center & sibling button
      const snapThreshold = 8;
      if (Math.abs(nx - viewport.w / 2) < snapThreshold) nx = viewport.w / 2;
      const otherId: ParkourControlId = st.id === 'jump' ? 'slide' : 'jump';
      const other = geoms[otherId];
      if (Math.abs(nx - other.cx) < snapThreshold) nx = other.cx;
      if (Math.abs(ny - other.cy) < snapThreshold) ny = other.cy;

      const clampedX = clamp(nx, cur.r + 6, Math.max(cur.r + 6, viewport.w - cur.r - 6));
      const clampedY = clamp(ny, cur.r + 6, Math.max(cur.r + 6, viewport.h - cur.r - 6));

      setDraft((prev) => ({
        ...prev,
        [st.id]: {
          x: clampedX / Math.max(1, viewport.w),
          y: clampedY / Math.max(1, viewport.h),
          scale: prev[st.id]?.scale ?? 1,
        },
      }));
    } else if (st.mode === 'resize') {
      const dist = Math.hypot(e.clientX - cur.cx, e.clientY - cur.cy);
      const baseR = cur.baseSize / 2;
      const nextScale = clamp(Math.round((dist / Math.max(1, baseR)) * 20) / 20, 0.5, 1.8);
      setDraft((prev) => ({
        ...prev,
        [st.id]: {
          x: prev[st.id]?.x ?? cur.cx / Math.max(1, viewport.w),
          y: prev[st.id]?.y ?? cur.cy / Math.max(1, viewport.h),
          scale: nextScale,
        },
      }));
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId === e.pointerId) {
      dragStateRef.current.mode = null;
      dragStateRef.current.pointerId = null;
    }
  };

  const startMove = (id: ParkourControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const geom = geoms[id];
    setSelected(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode: 'move',
      id,
      pointerId: e.pointerId,
      offsetX: geom.cx - e.clientX,
      offsetY: geom.cy - e.clientY,
    };
  };

  const startResize = (id: ParkourControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setSelected(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode: 'resize',
      id,
      pointerId: e.pointerId,
      offsetX: 0,
      offsetY: 0,
    };
  };

  const handleScaleSlider = (val: number) => {
    const cur = geoms[selected];
    setDraft((prev) => ({
      ...prev,
      [selected]: {
        x: prev[selected]?.x ?? cur.cx / Math.max(1, viewport.w),
        y: prev[selected]?.y ?? cur.cy / Math.max(1, viewport.h),
        scale: clamp(val, 0.5, 1.8),
      },
    }));
  };

  const handleResetSelected = () => {
    setDraft((prev) => {
      const next = { ...prev };
      delete next[selected];
      return next;
    });
  };

  const handleResetAll = () => {
    setDraft({});
  };

  const dockBottom = selectedGeom.cy < 155;

  return (
    <div
      ref={stageRef}
      onClick={(e) => e.stopPropagation()}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      className="fixed inset-0 z-40 select-none touch-none bg-[#071113]/85 backdrop-blur-[2px] text-[#e4ecea]"
    >
      {/* Subtle alignment grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(100,240,203,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,240,203,0.12) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Center guide crosshairs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-1/2 w-px border-l border-dashed border-[#64f0cb]/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-1/2 h-px border-t border-dashed border-[#64f0cb]/25"
      />

      {/* Draggable / Resizable Buttons */}
      {(['slide', 'jump'] as ParkourControlId[]).map((id) => {
        const g = geoms[id];
        const isSel = id === selected;
        const { hx, hy } = getResizeHandlePos(g);
        const iconPx = Math.round((id === 'jump' ? 32 : 28) * g.scale);
        const labelPx = Math.max(9, Math.round(11 * Math.min(1.25, Math.max(0.75, g.scale))));

        return (
          <div key={id}>
            {/* Selection ring */}
            <div
              onPointerDown={(e) => startMove(id, e)}
              style={{
                left: g.cx - g.r,
                top: g.cy - g.r,
                width: g.size,
                height: g.size,
              }}
              className={`fixed rounded-full border-2 flex flex-col items-center justify-center cursor-grab active:cursor-grabbing transition-shadow ${
                isSel
                  ? 'bg-[#172c30]/92 border-[#64f0cb] shadow-[0_0_24px_rgba(100,240,203,0.3)]'
                  : 'bg-[#122226]/86 border-[#598689]/65'
              }`}
            >
              <span className="pointer-events-none flex flex-col items-center justify-center">
                {id === 'jump' ? (
                  <JumpActionIcon
                    style={{ width: iconPx, height: iconPx }}
                    active={isSel}
                  />
                ) : (
                  <SlideActionIcon
                    style={{ width: iconPx, height: iconPx }}
                    active={isSel}
                  />
                )}
                <span
                  style={{ fontSize: `${labelPx}px` }}
                  className="mt-0.5 font-bold tracking-wider leading-none text-[#d7e6e4]"
                >
                  {id === 'jump' ? '跳' : '滑'}
                </span>
              </span>

              {/* Floating label tag */}
              <div
                style={{
                  top: g.cy - g.r > 70 ? -24 : g.size + 8,
                }}
                className={`pointer-events-none absolute left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-sm text-[11px] font-bold whitespace-nowrap border ${
                  isSel
                    ? 'bg-[#e8541e] border-[#ffb08e] text-white'
                    : 'bg-[#0e1b1d]/90 border-[#4b7578]/60 text-[#c4dbd8]'
                }`}
              >
                {CONTROL_LABELS[id]}
              </div>
            </div>

            {/* Corner Resize Handle for Selected Button */}
            {isSel && (
              <div
                role="slider"
                aria-label={`${CONTROL_LABELS[id]}のサイズ変更`}
                aria-valuemin={50}
                aria-valuemax={180}
                aria-valuenow={Math.round(g.scale * 100)}
                onPointerDown={(e) => startResize(id, e)}
                style={{
                  left: hx - 12,
                  top: hy - 12,
                  width: 24,
                  height: 24,
                }}
                className="fixed z-10 rounded-full bg-[#e8541e] border-2 border-[#0b1618] shadow-md cursor-nwse-resize flex items-center justify-center"
              >
                <span className="w-2.5 h-0.5 bg-white rotate-45 block rounded-full" />
              </div>
            )}
          </div>
        );
      })}

      {/* Floating Editor Control Dock */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-20 w-[min(94vw,430px)] bg-[#102023]/95 border border-[#4b7578]/70 rounded-sm px-4 py-3 shadow-2xl space-y-2.5 ${
          dockBottom ? 'bottom-3' : 'top-3'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            {(['jump', 'slide'] as ParkourControlId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelected(id)}
                className={`px-2.5 py-1 rounded-sm font-bold text-xs transition-colors cursor-pointer whitespace-nowrap ${
                  selected === id
                    ? 'bg-[#e8541e] text-white'
                    : 'bg-[#172b2f] text-[#b9d0cd] hover:text-white'
                }`}
              >
                {CONTROL_LABELS[id]}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#8ab0ad] hidden sm:inline">
            ドラッグ移動 · 橙丸で拡大縮小
          </span>
        </div>

        <label className="flex items-center gap-3 text-xs">
          <span className="min-w-[44px] text-[#d7e6e4] font-medium">大きさ</span>
          <input
            type="range"
            min={0.5}
            max={1.8}
            step={0.05}
            value={selectedScale}
            onChange={(e) => handleScaleSlider(Number(e.target.value))}
            className="flex-1 accent-[#e8541e] cursor-pointer"
          />
          <span className="w-[46px] text-right font-mono-hud text-xs font-bold text-[#7ef2d2]">
            {Math.round(selectedScale * 100)}%
          </span>
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#4a7478]/35">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetSelected}
              className="px-2.5 py-1.5 rounded-sm border border-[#4b7578]/55 bg-[#16292d] text-[11px] font-medium text-[#d7e6e4] hover:border-[#78aba9] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              選択を戻す
            </button>
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border border-[#4b7578]/55 bg-[#16292d] text-[11px] font-medium text-[#d7e6e4] hover:border-[#e8541e] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              全リセット
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-sm border border-[#4b7578]/55 bg-[#122023] text-xs font-medium text-[#b9d0cd] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <X className="w-3.5 h-3.5" />
              戻る
            </button>
            <button
              type="button"
              onClick={() => onSave(cloneLayout(draft))}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-sm bg-[#e8541e] hover:bg-[#f26530] text-xs font-bold text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
