import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Flame, Rocket, RotateCw } from 'lucide-react';
import type { OrbitalCustomLayout } from '../game/types';
import { computeOrbitalControlGeoms } from './OrbitalLayoutEditor';

interface MobileControlsProps {
  missileCount: number;
  maxMissiles: number;
  boost: number;
  boosting: boolean;
  dodging: boolean;
  dodgeCooldown: number;
  layout?: OrbitalCustomLayout;
  onMove: (x: number, y: number) => void;
  onFireChange: (firing: boolean) => void;
  onMissile: () => void;
  onBoostStart: () => void;
  onBoostEnd: () => void;
  onDodge: () => void;
}

export function MobileControls({
  missileCount,
  maxMissiles,
  boosting,
  dodging,
  dodgeCooldown,
  layout,
  onMove,
  onFireChange,
  onMissile,
  onBoostStart,
  onBoostEnd,
  onDodge,
}: MobileControlsProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 390,
    h: typeof window !== 'undefined' ? window.innerHeight : 844,
  }));

  useEffect(() => {
    const updateSize = () => {
      const w = document.documentElement.clientWidth || window.innerWidth;
      const h = document.documentElement.clientHeight || window.innerHeight;
      if (w > 0 && h > 0) {
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, []);

  // Explicitly block native iOS/Android double-tap zoom & pinch zoom on touch controls
  // (React synthetic touch events are passive, so we attach non-passive native listeners.)
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const stopZoom = (e: TouchEvent) => {
      // Allow pointer events to handle gameplay while preventing browser double-tap / zoom / callout
      e.preventDefault();
    };
    el.addEventListener('touchstart', stopZoom, { passive: false });
    el.addEventListener('touchmove', stopZoom, { passive: false });
    el.addEventListener('touchend', stopZoom, { passive: false });
    return () => {
      el.removeEventListener('touchstart', stopZoom);
      el.removeEventListener('touchmove', stopZoom);
      el.removeEventListener('touchend', stopZoom);
    };
  }, []);

  const geoms = useMemo(
    () => computeOrbitalControlGeoms(viewport.w, viewport.h, layout),
    [viewport.w, viewport.h, layout]
  );

  const stickGeom = geoms.stick;
  const fireGeom = geoms.fire;
  const missileGeom = geoms.missile;
  const boostGeom = geoms.boost;
  const dodgeGeom = geoms.dodge;
  const dodgeReady = dodgeCooldown >= 0.999 && !dodging;
  const dodgeRingCircumference = 2 * Math.PI * 26;
  const maxRadius = 42 * stickGeom.scale;
  const knobSize = Math.round(48 * stickGeom.scale);

  const updateStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnob({ x: kx, y: ky });
    onMove(kx / Math.max(1, maxRadius), -ky / Math.max(1, maxRadius));
  };

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-20 pointer-events-none select-none touch-none"
    >
      {/* Customizable Virtual Flight Stick */}
      <div
        ref={baseRef}
        aria-label="移動スティック"
        className="fixed rounded-full border border-sky-300/35 bg-[#07111e]/60 pointer-events-auto touch-none flex items-center justify-center"
        style={{
          width: stickGeom.size,
          height: stickGeom.size,
          left: stickGeom.cx - stickGeom.r,
          top: stickGeom.cy - stickGeom.r,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          pointerIdRef.current = null;
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
        onPointerCancel={() => {
          pointerIdRef.current = null;
          setKnob({ x: 0, y: 0 });
          onMove(0, 0);
        }}
      >
        <div
          className="absolute rounded-full border border-sky-200/15 pointer-events-none"
          style={{ inset: Math.round(12 * stickGeom.scale) }}
        />
        <div
          className="rounded-full border border-sky-200/70 bg-sky-400/30 shadow-lg pointer-events-none"
          style={{
            width: knobSize,
            height: knobSize,
            transform: `translate(${knob.x}px, ${knob.y}px)`,
          }}
        />
      </div>

      {/* Customizable Missile Button */}
      <button
        type="button"
        aria-label="ミサイル発射"
        disabled={missileCount <= 0}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onMissile();
        }}
        onDoubleClick={(e) => e.preventDefault()}
        className="fixed rounded-full hud-panel flex flex-col items-center justify-center text-amber-200 active:scale-95 disabled:opacity-40 pointer-events-auto touch-none select-none"
        style={{
          width: missileGeom.size,
          height: missileGeom.size,
          left: missileGeom.cx - missileGeom.r,
          top: missileGeom.cy - missileGeom.r,
        }}
      >
        <Rocket
          style={{
            width: Math.round(20 * missileGeom.scale),
            height: Math.round(20 * missileGeom.scale),
          }}
        />
        <span
          className="font-tactical leading-none mt-0.5"
          style={{ fontSize: Math.max(8, Math.round(10 * missileGeom.scale)) }}
        >
          {missileCount}/{maxMissiles}
        </span>
      </button>

      {/* Customizable Boost Button */}
      <button
        type="button"
        aria-label="ブースト加速"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          onBoostStart();
        }}
        onPointerUp={onBoostEnd}
        onPointerCancel={onBoostEnd}
        onDoubleClick={(e) => e.preventDefault()}
        className={`fixed rounded-full hud-panel flex flex-col items-center justify-center pointer-events-auto touch-none select-none active:scale-95 transition-colors ${
          boosting
            ? 'border-cyan-200 bg-cyan-400/35 text-white shadow-[0_0_18px_rgba(103,232,249,0.55)]'
            : 'text-sky-300'
        }`}
        style={{
          width: boostGeom.size,
          height: boostGeom.size,
          left: boostGeom.cx - boostGeom.r,
          top: boostGeom.cy - boostGeom.r,
        }}
      >
        <Flame
          style={{
            width: Math.round(20 * boostGeom.scale),
            height: Math.round(20 * boostGeom.scale),
          }}
        />
        <span
          className="font-medium leading-none mt-0.5"
          style={{ fontSize: Math.max(8, Math.round(9 * boostGeom.scale)) }}
        >
          {boosting ? '全開' : '加速'}
        </span>
      </button>

      {/* Customizable Barrel-Roll Dodge Button */}
      <button
        type="button"
        aria-label="回避ロール"
        disabled={!dodgeReady}
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          onDodge();
        }}
        onDoubleClick={(e) => e.preventDefault()}
        className={`fixed rounded-full hud-panel flex flex-col items-center justify-center pointer-events-auto touch-none select-none active:scale-95 transition-opacity ${
          dodging
            ? 'border-cyan-200 bg-cyan-400/35 text-white'
            : dodgeReady
              ? 'border-emerald-300/65 text-cyan-200'
              : 'border-slate-500/40 text-cyan-200/55 opacity-75'
        }`}
        style={{
          width: dodgeGeom.size,
          height: dodgeGeom.size,
          left: dodgeGeom.cx - dodgeGeom.r,
          top: dodgeGeom.cy - dodgeGeom.r,
        }}
      >
        {/* Cooldown progress ring */}
        <svg
          className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          viewBox="0 0 60 60"
          aria-hidden="true"
        >
          <circle
            cx="30"
            cy="30"
            r="26"
            stroke="rgba(148,163,184,0.22)"
            strokeWidth="2.6"
            fill="none"
          />
          <circle
            cx="30"
            cy="30"
            r="26"
            stroke={dodging ? '#a5f3fc' : '#34d399'}
            strokeWidth="2.6"
            strokeDasharray={dodgeRingCircumference}
            strokeDashoffset={dodgeRingCircumference * (1 - Math.max(0, Math.min(1, dodgeCooldown)))}
            strokeLinecap="round"
            fill="none"
          />
        </svg>
        <RotateCw
          className={dodging ? 'animate-spin' : ''}
          style={{
            width: Math.round(19 * dodgeGeom.scale),
            height: Math.round(19 * dodgeGeom.scale),
          }}
        />
        <span
          className="font-medium leading-none mt-0.5"
          style={{ fontSize: Math.max(8, Math.round(9 * dodgeGeom.scale)) }}
        >
          回避
        </span>
      </button>

      {/* Customizable Primary Fire Button */}
      <button
        type="button"
        aria-label="主砲射撃"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          onFireChange(true);
        }}
        onPointerUp={() => onFireChange(false)}
        onPointerCancel={() => onFireChange(false)}
        onDoubleClick={(e) => e.preventDefault()}
        className="fixed rounded-full border-2 border-amber-300/70 bg-amber-500/35 flex flex-col items-center justify-center text-amber-100 active:scale-95 pointer-events-auto touch-none select-none shadow-lg"
        style={{
          width: fireGeom.size,
          height: fireGeom.size,
          left: fireGeom.cx - fireGeom.r,
          top: fireGeom.cy - fireGeom.r,
        }}
      >
        <Crosshair
          style={{
            width: Math.round(28 * fireGeom.scale),
            height: Math.round(28 * fireGeom.scale),
          }}
        />
        <span
          className="font-medium mt-0.5 leading-none"
          style={{ fontSize: Math.max(9, Math.round(11 * fireGeom.scale)) }}
        >
          射撃
        </span>
      </button>
    </div>
  );
}
