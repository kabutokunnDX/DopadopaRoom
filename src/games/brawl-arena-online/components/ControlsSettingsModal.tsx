import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Check, X, Sliders, Move, Smartphone, Monitor } from 'lucide-react';
import {
  BUTTON_COLORS,
  BUTTON_IMAGES,
  BUTTON_NAMES_JA,
  computeButtonsGeometry,
  computeStickRestGeometry,
  createDefaultControlsSettings,
  createDefaultLandscapeLayout,
  createDefaultPortraitLayout,
  getLayoutForOrientation,
  type ActionButtonId,
  type ControlsLayoutSettings,
  type LayoutOrientation,
  type OrientationControlsLayout,
} from '../game/controlsConfig';
import { PACKS } from '../shared/sim';

interface ControlsSettingsModalProps {
  open: boolean;
  initialSettings: ControlsLayoutSettings;
  previewPackId: number;
  onSave: (settings: ControlsLayoutSettings) => void;
  onClose: () => void;
}

type EditableTargetId = ActionButtonId | 'stick';
const BUTTON_IDS: ActionButtonId[] = ['atk', 's1', 's2', 'ult', 'dodge'];

function cloneSettings(src: ControlsLayoutSettings): ControlsLayoutSettings {
  const landscapeDef = createDefaultLandscapeLayout();
  const portraitDef = createDefaultPortraitLayout();
  return {
    globalScale: src.globalScale,
    opacity: src.opacity,
    showLabels: src.showLabels,
    joystick: { ...(src.joystick ?? landscapeDef.joystick) },
    buttons: {
      atk: { ...(src.buttons?.atk ?? landscapeDef.buttons.atk) },
      s1: { ...(src.buttons?.s1 ?? landscapeDef.buttons.s1) },
      s2: { ...(src.buttons?.s2 ?? landscapeDef.buttons.s2) },
      ult: { ...(src.buttons?.ult ?? landscapeDef.buttons.ult) },
      dodge: { ...(src.buttons?.dodge ?? landscapeDef.buttons.dodge) },
    },
    portrait: {
      joystick: { ...(src.portrait?.joystick ?? portraitDef.joystick) },
      buttons: {
        atk: { ...(src.portrait?.buttons?.atk ?? portraitDef.buttons.atk) },
        s1: { ...(src.portrait?.buttons?.s1 ?? portraitDef.buttons.s1) },
        s2: { ...(src.portrait?.buttons?.s2 ?? portraitDef.buttons.s2) },
        ult: { ...(src.portrait?.buttons?.ult ?? portraitDef.buttons.ult) },
        dodge: { ...(src.portrait?.buttons?.dodge ?? portraitDef.buttons.dodge) },
      },
    },
  };
}

export const ControlsSettingsModal: React.FC<ControlsSettingsModalProps> = ({
  open,
  initialSettings,
  previewPackId,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<ControlsLayoutSettings>(() => cloneSettings(initialSettings));
  const [editOrientation, setEditOrientation] = useState<LayoutOrientation>(() =>
    typeof window !== 'undefined' && window.innerHeight > window.innerWidth
      ? 'portrait'
      : 'landscape'
  );
  const [selectedId, setSelectedId] = useState<EditableTargetId>('stick');
  const [brokenIcons, setBrokenIcons] = useState<Partial<Record<ActionButtonId, boolean>>>({});
  const frameRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: EditableTargetId;
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [winSize, setWinSize] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [frameWidth, setFrameWidth] = useState(560);

  useEffect(() => {
    if (open) {
      setDraft(cloneSettings(initialSettings));
      if (typeof window !== 'undefined') {
        const w = window.visualViewport?.width ?? window.innerWidth;
        const h = window.visualViewport?.height ?? window.innerHeight;
        setWinSize({ w, h });
        setEditOrientation(h > w ? 'portrait' : 'landscape');
      }
    } else {
      dragRef.current = null;
    }
  }, [open, initialSettings]);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const w = window.visualViewport?.width ?? window.innerWidth;
      const h = window.visualViewport?.height ?? window.innerHeight;
      if (w > 0 && h > 0) {
        setWinSize({ w, h });
      }
      if (frameRef.current) {
        const rect = frameRef.current.getBoundingClientRect();
        if (rect.width > 0) {
          setFrameWidth(rect.width);
        }
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && frameRef.current) ro.observe(frameRef.current);
    window.addEventListener('resize', measure);
    window.addEventListener('orientationchange', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('orientationchange', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [open]);

  // Reference gameplay screen dimensions for the currently selected orientation
  const simViewport = useMemo(() => {
    const w = Math.max(320, Math.round(winSize.w));
    const h = Math.max(320, Math.round(winSize.h));
    if (editOrientation === 'portrait') {
      if (w < h) return { simW: w, simH: h };
      if (h < 600) return { simW: h, simH: w };
      return { simW: 390, simH: 780 };
    }
    if (w >= h) return { simW: w, simH: h };
    return { simW: h, simH: w };
  }, [winSize.w, winSize.h, editOrientation]);

  // Fitted preview box size that keeps exact 1:1 aspect ratio with simViewport
  const stageSize = useMemo(() => {
    const isShortLandscape = winSize.w > winSize.h && winSize.h <= 520;
    const maxStageH = isShortLandscape
      ? Math.max(160, Math.round(winSize.h * 0.56))
      : editOrientation === 'portrait'
        ? Math.max(220, Math.min(Math.round(winSize.h * 0.44), 420))
        : Math.max(180, Math.min(Math.round(winSize.h * 0.48), 420));
    const availW = Math.max(180, frameWidth - 4);
    const scale = Math.min(availW / simViewport.simW, maxStageH / simViewport.simH);
    const w = Math.max(140, Math.round(simViewport.simW * scale));
    const h = Math.max(120, Math.round(simViewport.simH * scale));
    return { w, h, previewScale: w / simViewport.simW };
  }, [frameWidth, simViewport, winSize.w, winSize.h, editOrientation]);

  const activeLayout = useMemo(
    () => getLayoutForOrientation(draft, editOrientation),
    [draft, editOrientation]
  );

  const stickGeom = useMemo(
    () => computeStickRestGeometry(simViewport.simW, simViewport.simH, draft, editOrientation),
    [simViewport.simW, simViewport.simH, draft, editOrientation]
  );

  const buttonGeoms = useMemo(
    () => computeButtonsGeometry(simViewport.simW, simViewport.simH, draft, editOrientation),
    [simViewport.simW, simViewport.simH, draft, editOrientation]
  );

  const updateOrientationLayout = (
    updater: (cur: OrientationControlsLayout) => OrientationControlsLayout
  ) => {
    setDraft((prev) => {
      if (editOrientation === 'portrait') {
        const cur = prev.portrait ?? createDefaultPortraitLayout();
        return {
          ...prev,
          portrait: updater(cur),
        };
      }
      const cur: OrientationControlsLayout = {
        joystick: prev.joystick,
        buttons: prev.buttons,
      };
      const next = updater(cur);
      return {
        ...prev,
        joystick: next.joystick,
        buttons: next.buttons,
      };
    });
  };

  const updateTargetFromClient = (
    id: EditableTargetId,
    clientX: number,
    clientY: number,
    offsetX: number,
    offsetY: number
  ) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pScale = rect.width / simViewport.simW;
    const simX = (clientX + offsetX - rect.left) / pScale;
    const simY = (clientY + offsetY - rect.top) / pScale;

    if (id === 'stick') {
      const bounds = computeStickRestGeometry(
        simViewport.simW,
        simViewport.simH,
        draft,
        editOrientation
      );
      const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, simX));
      const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, simY));
      const rx = Math.max(0.06, Math.min(0.44, clampedX / simViewport.simW));
      const ry = Math.max(0.2, Math.min(0.92, clampedY / simViewport.simH));
      updateOrientationLayout((cur) => ({
        ...cur,
        joystick: {
          ...cur.joystick,
          xRatio: Number(rx.toFixed(3)),
          yRatio: Number(ry.toFixed(3)),
        },
      }));
      return;
    }

    const geom = computeButtonsGeometry(
      simViewport.simW,
      simViewport.simH,
      draft,
      editOrientation
    ).find((b) => b.id === id);
    const minX = geom?.minX ?? 20;
    const maxX = geom?.maxX ?? simViewport.simW - 20;
    const minY = geom?.minY ?? 48;
    const maxY = geom?.maxY ?? simViewport.simH - 20;

    const clampedX = Math.max(minX, Math.min(maxX, simX));
    const clampedY = Math.max(minY, Math.min(maxY, simY));
    const rx = Math.max(0.05, Math.min(0.95, clampedX / simViewport.simW));
    const ry = Math.max(0.1, Math.min(0.95, clampedY / simViewport.simH));

    updateOrientationLayout((cur) => ({
      ...cur,
      buttons: {
        ...cur.buttons,
        [id]: {
          ...cur.buttons[id],
          xRatio: Number(rx.toFixed(3)),
          yRatio: Number(ry.toFixed(3)),
        },
      },
    }));
  };

  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (drag && drag.pointerId === e.pointerId) {
        if (e.pointerType === 'mouse' && e.buttons === 0) {
          dragRef.current = null;
          return;
        }
        updateTargetFromClient(drag.id, e.clientX, e.clientY, drag.offsetX, drag.offsetY);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (dragRef.current && dragRef.current.pointerId === e.pointerId) {
        dragRef.current = null;
      }
    };
    const onBlur = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('blur', onBlur);
    };
  });

  if (!open) return null;

  const pack = PACKS[previewPackId] ?? PACKS[0];
  const buttonLabel = (id: ActionButtonId): string => {
    if (id === 'atk') return '攻撃';
    if (id === 's1') return pack.s1.n;
    if (id === 's2') return pack.s2.n;
    if (id === 'ult') return pack.u.n;
    return '回避';
  };

  const applyPreset = (preset: 'default' | 'large' | 'compact') => {
    const defLayout =
      editOrientation === 'portrait'
        ? createDefaultPortraitLayout()
        : createDefaultLandscapeLayout();
    let globalScale = 1.0;
    if (preset === 'large') {
      globalScale = 1.18;
      defLayout.joystick.scale = 1.15;
    } else if (preset === 'compact') {
      globalScale = 0.84;
      defLayout.joystick.scale = 0.85;
    }
    setDraft((prev) => ({
      ...prev,
      globalScale,
      ...(editOrientation === 'portrait'
        ? { portrait: defLayout }
        : { joystick: defLayout.joystick, buttons: defLayout.buttons }),
    }));
  };

  const stickDiameter = stickGeom.maxR * 2 * stageSize.previewScale;
  const selectedBtn = selectedId === 'stick' ? null : activeLayout.buttons[selectedId];

  const startDrag = (
    id: EditableTargetId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture errors
    }
    const btnRect = e.currentTarget.getBoundingClientRect();
    const centerX = btnRect.left + btnRect.width / 2;
    const centerY = btnRect.top + btnRect.height / 2;
    const offsetX = centerX - e.clientX;
    const offsetY = centerY - e.clientY;
    setSelectedId(id);
    dragRef.current = { id, pointerId: e.pointerId, offsetX, offsetY };
  };

  return (
    <div className="overlay-scroll fixed inset-0 z-50 bg-[#070A10]/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="overlay-scroll w-full max-w-5xl bg-[#131A26] border border-slate-700 rounded-2xl p-3 sm:p-5 flex flex-col gap-3 max-h-[96dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sliders className="w-5 h-5 text-sky-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-white leading-tight truncate">
                ジョイスティック・ボタン配置設定
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                実際の画面比率に合わせて配置・サイズを調整できます（縦・横別保存）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-start">
          <div className="sm:col-span-7 lg:col-span-8 flex flex-col gap-2">
            {/* Orientation Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0F17] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditOrientation('landscape')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    editOrientation === 'landscape'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>横画面用（推奨）</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditOrientation('portrait')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                    editOrientation === 'portrait'
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>縦画面用</span>
                </button>
              </div>
              <span className="text-[11px] font-mono-num text-slate-400">
                基準 {simViewport.simW}×{simViewport.simH}
              </span>
            </div>

            {/* Fitted WYSIWYG Preview Stage */}
            <div
              ref={frameRef}
              className="w-full rounded-xl bg-[#070A10] border border-slate-800 p-1.5 flex items-center justify-center touch-none select-none"
              onTouchStart={(e) => e.stopPropagation()}
            >
              <div
                ref={stageRef}
                style={{
                  width: `${stageSize.w}px`,
                  height: `${stageSize.h}px`,
                }}
                className="relative rounded-lg bg-[#0B0F17] border border-slate-700 overflow-hidden touch-none select-none shrink-0"
              >
                <div
                  className="absolute inset-0 opacity-25 pointer-events-none"
                  style={{
                    backgroundImage:
                      'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)',
                    backgroundSize: '36px 36px',
                  }}
                />
                <div className="pointer-events-none absolute top-1.5 inset-x-2 h-6 rounded-md border border-dashed border-slate-700/80 flex items-center justify-center text-[9px] text-slate-500">
                  上部HUDエリア
                </div>

                <button
                  type="button"
                  onDragStart={(e) => e.preventDefault()}
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => startDrag('stick', e)}
                  style={{
                    left: `${(stickGeom.x / simViewport.simW) * 100}%`,
                    top: `${(stickGeom.y / simViewport.simH) * 100}%`,
                    width: `${stickDiameter}px`,
                    height: `${stickDiameter}px`,
                    opacity: draft.opacity,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing ${
                    selectedId === 'stick'
                      ? 'border-sky-300 bg-sky-500/15 ring-2 ring-sky-400/60 z-20'
                      : 'border-slate-400/60 bg-slate-900/40 z-10'
                  }`}
                >
                  <div className="w-[44%] h-[44%] rounded-full bg-sky-400/45 border border-sky-200/80 pointer-events-none" />
                  <span className="pointer-events-none absolute -top-4 text-[9px] font-bold text-sky-300 whitespace-nowrap bg-[#0B0F17]/80 px-1 rounded">
                    移動 ({activeLayout.joystick.mode === 'follow' ? '追従' : '固定'})
                  </span>
                </button>

                {buttonGeoms.map((b) => {
                  const diameter = b.r * 2 * stageSize.previewScale;
                  const isSelected = selectedId === b.id;

                  return (
                    <button
                      key={b.id}
                      type="button"
                      onDragStart={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e) => startDrag(b.id, e)}
                      style={{
                        left: `${(b.x / simViewport.simW) * 100}%`,
                        top: `${(b.y / simViewport.simH) * 100}%`,
                        width: `${diameter}px`,
                        height: `${diameter}px`,
                        opacity: draft.opacity,
                        backgroundColor: BUTTON_COLORS[b.id],
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing transition-shadow ${
                        isSelected
                          ? 'ring-2 ring-white shadow-[0_0_16px_rgba(56,189,248,0.65)] z-20'
                          : 'ring-1 ring-white/40 z-10'
                      }`}
                    >
                      {!brokenIcons[b.id] && (
                        <img
                          src={BUTTON_IMAGES[b.id]}
                          alt={BUTTON_NAMES_JA[b.id]}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          onError={() => setBrokenIcons((prev) => ({ ...prev, [b.id]: true }))}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      )}
                      {draft.showLabels && (
                        <span className="pointer-events-none absolute inset-x-0 bottom-0.5 text-center text-[9px] font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] leading-none truncate px-0.5">
                          {buttonLabel(b.id)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>プリセット:</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyPreset('default')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  標準配置
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('large')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  大きめ
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('compact')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  コンパクト
                </button>
              </div>
            </div>
          </div>

          <div className="sm:col-span-5 lg:col-span-4 bg-[#0B0F17] border border-slate-800 rounded-xl p-3.5 flex flex-col gap-3">
            <div>
              <div className="text-xs font-bold text-slate-300 mb-2">編集する項目を選択</div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedId('stick')}
                  className={`p-1.5 rounded-lg border flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors ${
                    selectedId === 'stick'
                      ? 'bg-[#1A2436] border-sky-400 text-white'
                      : 'bg-[#131A26] border-slate-800 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  <div className="w-7 h-7 rounded-full bg-sky-500/20 border border-sky-400/50 flex items-center justify-center">
                    <Move className="w-3.5 h-3.5 text-sky-400" />
                  </div>
                  <span className="text-[10px] font-bold">スティック</span>
                </button>
                {BUTTON_IDS.map((id) => {
                  const active = selectedId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedId(id)}
                      className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#1A2436] border-sky-400 text-white'
                          : 'bg-[#131A26] border-slate-800 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      <div
                        className="w-7 h-7 rounded-full overflow-hidden flex items-center justify-center"
                        style={{ backgroundColor: BUTTON_COLORS[id] }}
                      >
                        {!brokenIcons[id] && (
                          <img
                            src={BUTTON_IMAGES[id]}
                            alt={BUTTON_NAMES_JA[id]}
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenIcons((prev) => ({ ...prev, [id]: true }))}
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-bold truncate w-full text-center">
                        {id === 'ult' ? 'ULT' : buttonLabel(id)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedId === 'stick' ? (
              <div className="border-t border-slate-800 pt-2.5 flex flex-col gap-2.5">
                <div>
                  <div className="text-xs font-bold text-sky-400 mb-1.5">スティック追従方式</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateOrientationLayout((cur) => ({
                          ...cur,
                          joystick: { ...cur.joystick, mode: 'follow' },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                        activeLayout.joystick.mode === 'follow'
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-[#131A26] text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      追従型（推奨）
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateOrientationLayout((cur) => ({
                          ...cur,
                          joystick: { ...cur.joystick, mode: 'fixed' },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                        activeLayout.joystick.mode === 'fixed'
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-[#131A26] text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      固定型
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-300">スティックサイズ</span>
                    <span className="font-mono-num font-bold text-white">
                      {Math.round(activeLayout.joystick.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={150}
                    step={5}
                    value={Math.round(activeLayout.joystick.scale * 100)}
                    onChange={(e) => {
                      const scale = Number(e.target.value) / 100;
                      updateOrientationLayout((cur) => ({
                        ...cur,
                        joystick: { ...cur.joystick, scale },
                      }));
                    }}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold text-slate-300">スティック反応速度</span>
                    <span className="font-mono-num font-bold text-white">
                      {Math.round(activeLayout.joystick.sensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={220}
                    step={10}
                    value={Math.round(activeLayout.joystick.sensitivity * 100)}
                    onChange={(e) => {
                      const sensitivity = Number(e.target.value) / 100;
                      updateOrientationLayout((cur) => ({
                        ...cur,
                        joystick: { ...cur.joystick, sensitivity },
                      }));
                    }}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              selectedBtn && (
                <div className="border-t border-slate-800 pt-2.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-sky-400">
                      {BUTTON_NAMES_JA[selectedId as ActionButtonId]}のサイズ
                    </span>
                    <span className="font-mono-num font-bold text-white">
                      {Math.round(selectedBtn.scale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={150}
                    step={5}
                    value={Math.round(selectedBtn.scale * 100)}
                    onChange={(e) => {
                      const scale = Number(e.target.value) / 100;
                      const id = selectedId as ActionButtonId;
                      updateOrientationLayout((cur) => ({
                        ...cur,
                        buttons: {
                          ...cur.buttons,
                          [id]: { ...cur.buttons[id], scale },
                        },
                      }));
                    }}
                    className="w-full accent-sky-400 cursor-pointer"
                  />
                  <div className="text-[11px] font-mono-num text-slate-500 flex justify-between">
                    <span>位置 X: {Math.round(selectedBtn.xRatio * 100)}%</span>
                    <span>Y: {Math.round(selectedBtn.yRatio * 100)}%</span>
                  </div>
                </div>
              )
            )}

            <div className="border-t border-slate-800 pt-2.5 flex flex-col gap-2.5">
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-300">全体ボタンサイズ</span>
                  <span className="font-mono-num font-bold text-white">
                    {Math.round(draft.globalScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={70}
                  max={140}
                  step={5}
                  value={Math.round(draft.globalScale * 100)}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, globalScale: Number(e.target.value) / 100 }))
                  }
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-300">不透明度</span>
                  <span className="font-mono-num font-bold text-white">
                    {Math.round(draft.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  step={5}
                  value={Math.round(draft.opacity * 100)}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, opacity: Number(e.target.value) / 100 }))
                  }
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>

              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pt-0.5">
                <span className="font-semibold">ボタン上にスキル名を表示</span>
                <input
                  type="checkbox"
                  checked={draft.showLabels}
                  onChange={(e) => setDraft((prev) => ({ ...prev, showLabels: e.target.checked }))}
                  className="w-4 h-4 accent-sky-400 cursor-pointer"
                />
              </label>
            </div>

            <div className="border-t border-slate-800 pt-2.5 flex flex-col gap-2 mt-auto">
              <button
                type="button"
                onClick={() => {
                  onSave(cloneSettings(draft));
                  onClose();
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>この配置で保存</span>
              </button>
              <button
                type="button"
                onClick={() => setDraft(createDefaultControlsSettings())}
                className="w-full py-2 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>初期配置に戻す</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
