import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crosshair, Flame, Move, Rocket, RotateCcw, RotateCw, X } from 'lucide-react';
import type { OrbitalControlId, OrbitalCustomLayout } from '../game/types';

export interface ComputedOrbitalControlGeom {
  id: OrbitalControlId;
  cx: number;
  cy: number;
  size: number;
  r: number;
  scale: number;
  baseSize: number;
}

const CONTROL_IDS: OrbitalControlId[] = ['stick', 'fire', 'missile', 'boost', 'dodge'];

const CONTROL_LABELS: Record<OrbitalControlId, string> = {
  stick: '移動スティック',
  fire: '主砲射撃',
  missile: 'ミサイル',
  boost: '加速 / ブースト',
  dodge: '回避ロール',
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function computeOrbitalControlGeoms(
  viewportW: number,
  viewportH: number,
  custom?: OrbitalCustomLayout
): Record<OrbitalControlId, ComputedOrbitalControlGeom> {
  const safeW = Math.max(320, viewportW);
  const safeH = Math.max(320, viewportH);

  const stickBase = 112;
  const fireBase = 80;
  const missileBase = 56;
  const boostBase = 56;
  const dodgeBase = 56;

  const sidePad = 16;
  const bottomPad = 20;
  const gap = 12;

  const defaultStickCx = sidePad + stickBase / 2;
  const defaultStickCy = safeH - bottomPad - stickBase / 2;

  const defaultFireCx = safeW - sidePad - fireBase / 2;
  const defaultFireCy = safeH - bottomPad - fireBase / 2;

  const defaultBoostCx = defaultFireCx - fireBase / 2 - gap - boostBase / 2;
  const defaultBoostCy = safeH - bottomPad - boostBase / 2;

  const defaultMissileCx = defaultBoostCx;
  const defaultMissileCy = defaultBoostCy - boostBase / 2 - gap - missileBase / 2;

  const defaultDodgeCx = defaultBoostCx - boostBase / 2 - gap - dodgeBase / 2;
  const defaultDodgeCy = defaultBoostCy;

  const resolve = (
    id: OrbitalControlId,
    baseSize: number,
    defCx: number,
    defCy: number
  ): ComputedOrbitalControlGeom => {
    const ov = custom?.[id];
    const scale = clamp(ov?.scale ?? 1, 0.55, 1.8);
    const size = Math.round(baseSize * scale);
    const r = size / 2;
    const rawCx = ov && Number.isFinite(ov.x) ? ov.x * safeW : defCx;
    const rawCy = ov && Number.isFinite(ov.y) ? ov.y * safeH : defCy;
    const cx = clamp(rawCx, r + 6, Math.max(r + 6, safeW - r - 6));
    const cy = clamp(rawCy, r + 6, Math.max(r + 6, safeH - r - 6));
    return { id, cx, cy, size, r, scale, baseSize };
  };

  return {
    stick: resolve('stick', stickBase, defaultStickCx, defaultStickCy),
    fire: resolve('fire', fireBase, defaultFireCx, defaultFireCy),
    missile: resolve('missile', missileBase, defaultMissileCx, defaultMissileCy),
    boost: resolve('boost', boostBase, defaultBoostCx, defaultBoostCy),
    dodge: resolve('dodge', dodgeBase, defaultDodgeCx, defaultDodgeCy),
  };
}

function cloneLayout(layout?: OrbitalCustomLayout): OrbitalCustomLayout {
  const out: OrbitalCustomLayout = {};
  if (!layout) return out;
  for (const id of CONTROL_IDS) {
    const entry = layout[id];
    if (entry && Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
      out[id] = {
        x: clamp(entry.x, 0, 1),
        y: clamp(entry.y, 0, 1),
        scale: clamp(entry.scale ?? 1, 0.55, 1.8),
      };
    }
  }
  return out;
}

interface OrbitalLayoutEditorProps {
  initialLayout?: OrbitalCustomLayout;
  onSave: (layout: OrbitalCustomLayout) => void;
  onCancel: () => void;
}

export function OrbitalLayoutEditor({
  initialLayout,
  onSave,
  onCancel,
}: OrbitalLayoutEditorProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [draft, setDraft] = useState<OrbitalCustomLayout>(() => cloneLayout(initialLayout));
  const [selected, setSelected] = useState<OrbitalControlId>('fire');
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  const dragStateRef = useRef<{
    mode: 'move' | 'resize' | null;
    id: OrbitalControlId;
    pointerId: number | null;
    offsetX: number;
    offsetY: number;
  }>({
    mode: null,
    id: 'fire',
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

  // Block native touch zoom while editing
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let lastEnd = 0;
    const preventMulti = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const preventDoubleTap = (e: TouchEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && t.tagName === 'INPUT') return;
      const now = performance.now();
      if (now - lastEnd < 360) e.preventDefault();
      lastEnd = now;
    };
    el.addEventListener('touchstart', preventMulti, { passive: false });
    el.addEventListener('touchend', preventDoubleTap, { passive: false });
    return () => {
      el.removeEventListener('touchstart', preventMulti);
      el.removeEventListener('touchend', preventDoubleTap);
    };
  }, []);

  const geoms = useMemo(
    () => computeOrbitalControlGeoms(viewport.w, viewport.h, draft),
    [viewport.w, viewport.h, draft]
  );

  const selectedGeom = geoms[selected];

  const getResizeHandlePos = useCallback((geom: ComputedOrbitalControlGeom) => {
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

      const snapThreshold = 8;
      if (Math.abs(nx - viewport.w / 2) < snapThreshold) nx = viewport.w / 2;
      for (const otherId of CONTROL_IDS) {
        if (otherId === st.id) continue;
        const other = geoms[otherId];
        if (Math.abs(nx - other.cx) < snapThreshold) nx = other.cx;
        if (Math.abs(ny - other.cy) < snapThreshold) ny = other.cy;
      }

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
      const nextScale = clamp(Math.round((dist / Math.max(1, baseR)) * 20) / 20, 0.55, 1.8);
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

  const startMove = (id: OrbitalControlId, e: React.PointerEvent<HTMLDivElement>) => {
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

  const startResize = (id: OrbitalControlId, e: React.PointerEvent<HTMLDivElement>) => {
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
        scale: clamp(val, 0.55, 1.8),
      },
    }));
  };

  const renderControlContent = (id: OrbitalControlId, geom: ComputedOrbitalControlGeom) => {
    const iconSize = Math.round(
      (id === 'fire' ? 28 : id === 'missile' || id === 'boost' || id === 'dodge' ? 20 : 24) * geom.scale
    );
    if (id === 'stick') {
      const knobSize = Math.round(48 * geom.scale);
      return (
        <>
          <div
            className="absolute rounded-full border border-sky-200/20 pointer-events-none"
            style={{ inset: Math.round(12 * geom.scale) }}
          />
          <div
            className="rounded-full border border-sky-200/75 bg-sky-400/30 shadow-lg pointer-events-none flex items-center justify-center"
            style={{ width: knobSize, height: knobSize }}
          >
            <Move className="text-sky-100/80" style={{ width: Math.round(knobSize * 0.4), height: Math.round(knobSize * 0.4) }} />
          </div>
        </>
      );
    }
    if (id === 'fire') {
      return (
        <div className="flex flex-col items-center justify-center text-amber-100 pointer-events-none">
          <Crosshair style={{ width: iconSize, height: iconSize }} />
          <span
            className="font-medium leading-none mt-0.5"
            style={{ fontSize: Math.max(9, Math.round(11 * geom.scale)) }}
          >
            射撃
          </span>
        </div>
      );
    }
    if (id === 'missile') {
      return (
        <div className="flex flex-col items-center justify-center text-amber-200 pointer-events-none">
          <Rocket style={{ width: iconSize, height: iconSize }} />
          <span
            className="font-tactical leading-none mt-0.5"
            style={{ fontSize: Math.max(8, Math.round(10 * geom.scale)) }}
          >
            4/4
          </span>
        </div>
      );
    }
    if (id === 'dodge') {
      return (
        <div className="flex flex-col items-center justify-center text-cyan-200 pointer-events-none">
          <RotateCw style={{ width: iconSize, height: iconSize }} />
          <span
            className="font-medium leading-none mt-0.5"
            style={{ fontSize: Math.max(8, Math.round(9 * geom.scale)) }}
          >
            回避
          </span>
        </div>
      );
    }
    return (
      <div className="flex flex-col items-center justify-center text-sky-200 pointer-events-none">
        <Flame style={{ width: iconSize, height: iconSize }} />
        <span
          className="font-medium leading-none mt-0.5"
          style={{ fontSize: Math.max(8, Math.round(9 * geom.scale)) }}
        >
          加速
        </span>
      </div>
    );
  };

  const getControlClass = (id: OrbitalControlId, isSelected: boolean) => {
    const ring = isSelected ? 'ring-2 ring-cyan-300 ring-offset-2 ring-offset-transparent' : '';
    if (id === 'stick') {
      return `border border-sky-300/55 bg-[#07111e]/75 ${ring}`;
    }
    if (id === 'fire') {
      return `border-2 border-amber-300/80 bg-amber-500/40 shadow-lg ${ring}`;
    }
    if (id === 'missile') {
      return `hud-panel border border-amber-300/50 ${ring}`;
    }
    if (id === 'dodge') {
      return `hud-panel border border-emerald-300/55 ${ring}`;
    }
    return `hud-panel border border-sky-300/50 ${ring}`;
  };

  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="ボタン配置・大きさ変更"
      className="fixed inset-0 z-50 bg-[#040914]/80 select-none touch-none overflow-hidden"
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
    >
      {/* Subtle alignment grid */}
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(125,211,252,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(125,211,252,0.35) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />
      <div className="pointer-events-none fixed inset-y-0 left-1/2 w-px bg-cyan-300/25" />

      {/* Top Toolbar */}
      <div className="fixed inset-x-0 top-0 z-20 p-3 flex flex-col items-center gap-2 pointer-events-none">
        <div className="w-full max-w-lg hud-panel hud-chamfer px-3.5 py-3 pointer-events-auto text-slate-100">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] tracking-[0.2em] text-sky-300/80 font-tactical uppercase">
                Layout Editor
              </div>
              <div className="text-sm font-bold text-slate-50">
                ドラッグで移動 · 角ハンドルで拡大縮小
              </div>
            </div>
            <button
              type="button"
              aria-label="キャンセル"
              onClick={onCancel}
              className="w-8 h-8 hud-chamfer-sm hud-btn-ghost flex items-center justify-center text-slate-200 touch-none shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Control selector tabs */}
          <div className="mt-2.5 grid grid-cols-5 gap-1">
            {CONTROL_IDS.map((id) => {
              const active = selected === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelected(id)}
                  className={`py-1.5 px-1 hud-chamfer-sm text-[10px] sm:text-[11px] font-medium truncate touch-none ${
                    active
                      ? 'bg-cyan-400 text-slate-950 font-bold'
                      : 'hud-btn-ghost text-slate-200'
                  }`}
                >
                  {id === 'stick'
                    ? 'スティック'
                    : id === 'fire'
                      ? '射撃'
                      : id === 'missile'
                        ? 'ミサイル'
                        : id === 'dodge'
                          ? '回避'
                          : 'ブースト'}
                </button>
              );
            })}
          </div>

          {/* Scale Slider for Selected Control */}
          <div className="mt-3 flex items-center gap-3">
            <span className="text-xs text-sky-100/90 whitespace-nowrap min-w-[84px]">
              {CONTROL_LABELS[selected]}
            </span>
            <input
              type="range"
              min={0.55}
              max={1.8}
              step={0.05}
              value={selectedGeom.scale}
              onChange={(e) => handleScaleSlider(parseFloat(e.target.value))}
              className="flex-1 accent-cyan-400 cursor-pointer"
            />
            <span className="font-tactical text-xs text-amber-300 w-11 text-right">
              {Math.round(selectedGeom.scale * 100)}%
            </span>
          </div>

          {/* Action Buttons */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setDraft({})}
              className="px-3 py-2 hud-chamfer-sm hud-btn-ghost text-xs text-slate-300 flex items-center gap-1.5 touch-none"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              初期配置
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 hud-chamfer-sm hud-btn-ghost text-xs text-slate-200 touch-none"
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={() => onSave(draft)}
                className="px-4 py-2 hud-chamfer-sm hud-btn-primary text-xs font-bold text-slate-950 flex items-center gap-1.5 touch-none"
              >
                <Check className="w-3.5 h-3.5" />
                保存
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Draggable / Resizable Control Previews */}
      {CONTROL_IDS.map((id) => {
        const geom = geoms[id];
        const isSelected = selected === id;
        const { hx, hy } = getResizeHandlePos(geom);
        return (
          <React.Fragment key={id}>
            <div
              onPointerDown={(e) => startMove(id, e)}
              className={`fixed rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none ${getControlClass(
                id,
                isSelected
              )}`}
              style={{
                width: geom.size,
                height: geom.size,
                left: geom.cx - geom.r,
                top: geom.cy - geom.r,
                zIndex: isSelected ? 12 : 10,
              }}
              aria-label={`${CONTROL_LABELS[id]} を移動`}
            >
              {renderControlContent(id, geom)}
            </div>

            {isSelected && (
              <div
                onPointerDown={(e) => startResize(id, e)}
                className="fixed w-8 h-8 -ml-4 -mt-4 rounded-full bg-cyan-300 border-2 border-slate-950 shadow-lg flex items-center justify-center cursor-nwse-resize touch-none z-20"
                style={{ left: hx, top: hy }}
                aria-label={`${CONTROL_LABELS[id]} の大きさを変更`}
              >
                <div className="w-2.5 h-2.5 rounded-full bg-slate-950" />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
