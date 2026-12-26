import {
  saveSettings,
  TOUCH_LABELS,
  VALID_TOUCH_ACTIONS,
  type GameSettings,
  type TouchAction,
} from './settings';
import type { PlayerCommand } from '../shared/sim';

interface PointerTrack {
  kind: 'button' | 'stick' | 'look';
  a?: TouchAction;
  x: number;
  y: number;
  ox: number;
  oy: number;
}

export interface InputController {
  editing: boolean;
  active: boolean;
  touch: boolean;
  look: { yaw: number; pitch: number; recoil: number };
  isAiming: () => boolean;
  kick: (amount: number) => void;
  update: (dt: number) => void;
  layout: () => void;
  setGrenadeCount: (n: number) => void;
  setSlots: (slots: string[], currentWeapon: string) => void;
  queueSwitchWeapon: (weaponId: string) => void;
  resetAds: () => void;
  reset: () => void;
  read: () => PlayerCommand;
  dispose: () => void;
}

const ARROW_FALLBACK: Partial<Record<string, string>> = {
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
};

const BUTTON_ICONS: Record<TouchAction, string> = {
  // Stylized gun silhouette for fire
  fire: `<svg viewBox="0 0 48 48" width="60%" height="60%" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 22h26l4-3h2v6h-5l-2 3H20l-4 11h-6l3-11H8z" fill="currentColor" fill-opacity="0.9"/>
    <path d="M22 25v4M26 25l-1 4" stroke="#181f1e" stroke-width="1.8"/>
    <path d="M41 19l4-2M42 22h5M41 25l4 2" stroke="#ffd27a" stroke-width="2.2"/>
  </svg>`,
  // Reticle / scope for ADS
  aim: `<svg viewBox="0 0 48 48" width="58%" height="58%" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true">
    <circle cx="24" cy="24" r="11"/>
    <line x1="24" y1="7" x2="24" y2="15"/>
    <line x1="24" y1="33" x2="24" y2="41"/>
    <line x1="7" y1="24" x2="15" y2="24"/>
    <line x1="33" y1="24" x2="41" y2="24"/>
    <circle cx="24" cy="24" r="2" fill="currentColor" stroke="none"/>
  </svg>`,
  // Hand grenade icon
  grenade: `<svg viewBox="0 0 48 48" width="58%" height="58%" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="24" cy="28" rx="9.5" ry="11.5" fill="currentColor" fill-opacity="0.88"/>
    <line x1="15.5" y1="24" x2="32.5" y2="24" stroke="#181f1e" stroke-width="1.8"/>
    <line x1="15.5" y1="31" x2="32.5" y2="31" stroke="#181f1e" stroke-width="1.8"/>
    <line x1="24" y1="17" x2="24" y2="39" stroke="#181f1e" stroke-width="1.8"/>
    <rect x="20" y="11" width="8" height="6" rx="1.5" fill="currentColor"/>
    <path d="M28 13h6c2 0 3 2 2 5l-2 5" stroke="currentColor"/>
    <circle cx="15" cy="13" r="3" stroke="#ffd27a" stroke-width="2.2"/>
  </svg>`,
  // Jump upward chevron
  jump: `<svg viewBox="0 0 48 48" width="58%" height="58%" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="12 28 24 15 36 28"/>
    <line x1="16" y1="35" x2="32" y2="35"/>
  </svg>`,
  // Crouch downward chevron
  crouch: `<svg viewBox="0 0 48 48" width="58%" height="58%" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="15" y1="15" x2="33" y2="15"/>
    <polyline points="13 22 24 34 35 22"/>
  </svg>`,
  // Reload circular arrows
  reload: `<svg viewBox="0 0 48 48" width="56%" height="56%" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M36 22a12 12 0 1 0-3.2 10.2"/>
    <polyline points="36 12 36 22 26 22"/>
  </svg>`,
  // Dual opposing arrows for weapon swap
  swap: `<svg viewBox="0 0 48 48" width="58%" height="58%" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polyline points="16 14 10 20 16 26"/>
    <line x1="10" y1="20" x2="36" y2="20"/>
    <polyline points="32 22 38 28 32 34"/>
    <line x1="12" y1="28" x2="38" y2="28"/>
  </svg>`,
};

export function createInput(
  canvas: HTMLCanvasElement,
  touchLayer: HTMLDivElement,
  stickEl: HTMLDivElement,
  getSettings: () => GameSettings,
  onSelectButton?: (a: TouchAction) => void,
): InputController {
  const keys = new Set<string>();
  const tapped = new Set<TouchAction>();
  const ptr = new Map<number, PointerTrack>();
  const buttons: Partial<Record<TouchAction, HTMLDivElement>> = {};
  let grenadeBadge: HTMLSpanElement | null = null;
  let grenadeCount = 1;
  let selectedEditBtn: TouchAction = 'fire';
  let slots: string[] = ['glock19', 'knife'];
  let currentWeapon = 'glock19';
  let queuedSwitch: string | undefined;
  let activeStickId: number | null = null;

  const look = { yaw: 0, pitch: 0, recoil: 0 };
  let hold = 0;
  let crouch = false;
  let aimToggleOn = false;
  let dragActive = false;
  let lastDragX = 0;
  let lastDragY = 0;

  const isTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;

  // 仮想ジョイスティックのつまみ要素を確実に用意
  let knob = stickEl.querySelector<HTMLDivElement>('[data-stick-knob]');
  if (!knob) {
    knob = document.createElement('div');
    knob.dataset.stickKnob = 'true';
    Object.assign(knob.style, {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: '48px',
      height: '48px',
      borderRadius: '50%',
      transform: 'translate(-50%, -50%)',
      background: 'rgba(232, 163, 61, 0.72)',
      border: '2px solid #efe3c8',
      pointerEvents: 'none',
    });
    stickEl.appendChild(knob);
  }

  const getCurrentAim = (): boolean => {
    const S = getSettings();
    const bound = S.keys.aim;
    const touchAim = Array.from(ptr.values()).some((p) => p.a === 'aim');
    if (S.adsToggle) return aimToggleOn;
    return keys.has(bound) || touchAim;
  };

  const turn = (dx: number, dy: number, k: number) => {
    const S = getSettings();
    const adsFactor = getCurrentAim() ? S.adsSens : 1;
    const scale = k * adsFactor;
    look.yaw -= dx * scale;
    let d = -dy * scale;
    if (d < 0) {
      const used = Math.min(look.recoil, -d);
      look.recoil -= used;
      d += used;
    }
    look.pitch = Math.max(-1.5, Math.min(1.5, look.pitch + d));
  };

  const controller: InputController = {
    editing: false,
    active: false,
    touch: isTouch,
    look,
    isAiming: getCurrentAim,
    kick(amount: number) {
      look.recoil = Math.min(0.16, look.recoil + amount);
      hold = 0.14;
    },
    update(dt: number) {
      hold -= dt;
      if (hold <= 0) look.recoil *= Math.exp(-dt * 15);
    },
    setGrenadeCount(n: number) {
      grenadeCount = n;
      if (grenadeBadge) {
        grenadeBadge.textContent = String(n);
      }
      const gb = buttons.grenade;
      if (gb) {
        const S = getSettings();
        gb.style.opacity = String(n > 0 ? S.btnAlpha : Math.max(0.25, S.btnAlpha * 0.4));
      }
    },
    setSlots(nextSlots: string[], activeWeapon: string) {
      slots = nextSlots;
      currentWeapon = activeWeapon;
    },
    queueSwitchWeapon(weaponId: string) {
      if (slots.includes(weaponId) && weaponId !== currentWeapon) {
        queuedSwitch = weaponId;
      }
    },
    resetAds() {
      aimToggleOn = false;
      controller.layout();
    },
    layout() {
      const S = getSettings();
      // Remove any obsolete button nodes
      (Object.keys(buttons) as TouchAction[]).forEach((k) => {
        if (!VALID_TOUCH_ACTIONS.includes(k)) {
          buttons[k]?.remove();
          delete buttons[k];
        }
      });
      VALID_TOUCH_ACTIONS.forEach((a) => {
        const [x, y, size] = S.layout[a];
        let b = buttons[a];
        if (!b) {
          b = document.createElement('div');
          b.className = 'touch-btn';
          b.dataset.a = a;
          b.setAttribute('role', 'button');
          b.setAttribute('aria-label', TOUCH_LABELS[a]);
          b.innerHTML = BUTTON_ICONS[a];
          Object.assign(b.style, {
            position: 'absolute',
            transform: 'translate(-50%, -50%)',
            borderRadius: '50%',
            background:
              a === 'fire'
                ? 'rgba(201, 67, 47, 0.65)'
                : a === 'grenade'
                  ? 'rgba(138, 96, 36, 0.62)'
                  : 'rgba(16, 22, 21, 0.62)',
            display: 'grid',
            placeItems: 'center',
            color: '#efe3c8',
            userSelect: 'none',
            touchAction: 'none',
          });
          if (a === 'grenade') {
            grenadeBadge = document.createElement('span');
            grenadeBadge.textContent = String(grenadeCount);
            Object.assign(grenadeBadge.style, {
              position: 'absolute',
              right: '-2px',
              bottom: '-2px',
              minWidth: '20px',
              height: '20px',
              padding: '0 4px',
              borderRadius: '999px',
              background: '#e8a33d',
              color: '#181f1e',
              fontSize: '11px',
              fontWeight: '800',
              display: 'grid',
              placeItems: 'center',
              pointerEvents: 'none',
              border: '1.5px solid #181f1e',
            });
            b.appendChild(grenadeBadge);
          }
          touchLayer.appendChild(b);
          buttons[a] = b;
        }
        const px = size * S.btnScale;
        b.style.left = `${x * 100}%`;
        b.style.top = `${y * 100}%`;
        b.style.width = `${px}px`;
        b.style.height = `${px}px`;
        b.style.opacity = String(
          a === 'grenade' && grenadeCount <= 0 ? Math.max(0.25, S.btnAlpha * 0.4) : S.btnAlpha,
        );
        b.style.border = controller.editing
          ? a === selectedEditBtn
            ? '3px solid #f5b84b'
            : '2.5px dashed rgba(232, 163, 61, 0.85)'
          : a === 'aim' && aimToggleOn
            ? '2.5px solid #e8a33d'
            : '2px solid rgba(239, 227, 200, 0.85)';
      });
    },
    reset() {
      keys.clear();
      ptr.clear();
      tapped.clear();
      activeStickId = null;
      crouch = false;
      aimToggleOn = false;
      dragActive = false;
      queuedSwitch = undefined;
      stickEl.style.display = 'none';
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    },
    read(): PlayerCommand {
      const S = getSettings();
      const k = (a: keyof GameSettings['keys']): number => {
        const bound = S.keys[a];
        if (keys.has(bound)) return 1;
        const alt = ARROW_FALLBACK[bound];
        return alt && keys.has(alt) ? 1 : 0;
      };
      const held = (a: TouchAction) =>
        tapped.has(a) || Array.from(ptr.values()).some((p) => p.a === a);
      const heldOnly = (a: TouchAction) =>
        Array.from(ptr.values()).some((p) => p.a === a);
      let mx = k('right') - k('left');
      let my = k('forward') - k('back');
      if (activeStickId !== null) {
        const p = ptr.get(activeStickId);
        if (p && p.kind === 'stick') {
          const x = (p.x - p.ox) / 52;
          const y = (p.oy - p.y) / 52;
          const mag = Math.hypot(x, y);
          if (mag > 0.06) {
            const n = Math.max(1, mag);
            mx = x / n;
            my = y / n;
          } else {
            mx = 0;
            my = 0;
          }
        } else {
          // 防御的クリーンアップ：対応するポインタが失われていたらスティックを確実に解除
          activeStickId = null;
          stickEl.style.display = 'none';
          if (knob) knob.style.transform = 'translate(-50%, -50%)';
        }
      }
      const cmd: PlayerCommand = {
        yaw: look.yaw,
        pitch: look.pitch + look.recoil,
        mx,
        my,
        jump: !!k('jump') || held('jump'),
        crouch: !!k('crouch') || crouch,
        walk: !!k('walk'),
        reload: !!k('reload') || held('reload'),
        fire: !!k('fire') || held('fire'),
        ads: getCurrentAim(),
        grenade: !!k('grenade') || heldOnly('grenade'),
        switchWeapon: queuedSwitch,
      };
      queuedSwitch = undefined;
      tapped.clear();
      return cmd;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('contextmenu', onContext);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('touchend', onTouchEndFallback);
      window.removeEventListener('touchcancel', onTouchEndFallback);
      canvas.removeEventListener('mousedown', onMouseDown);
      touchLayer.removeEventListener('pointerdown', onPointerDown);
      touchLayer.removeEventListener('pointermove', onPointerMove);
      touchLayer.removeEventListener('pointerup', onPointerUp);
      touchLayer.removeEventListener('pointercancel', onPointerUp);
      touchLayer.removeEventListener('lostpointercapture', onPointerUp);
      Object.values(buttons).forEach((b) => b?.remove());
    },
  };

  const cycleWeapon = (dir: 1 | -1 = 1) => {
    if (slots.length <= 1) return;
    const base = queuedSwitch ?? currentWeapon;
    const idx = Math.max(0, slots.indexOf(base));
    const nextIdx = (idx + dir + slots.length) % slots.length;
    const nextId = slots[nextIdx];
    if (nextId !== currentWeapon) queuedSwitch = nextId;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!controller.active) return;
    if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'KeyM') return;
    const S = getSettings();
    if (S.adsToggle && e.code === S.keys.aim && !e.repeat) {
      aimToggleOn = !aimToggleOn;
    }
    if (!e.repeat) {
      if (e.code === S.keys.slot1 && slots[0]) {
        controller.queueSwitchWeapon(slots[0]);
      } else if (e.code === S.keys.slot2) {
        const target = slots.includes('glock19') ? 'glock19' : slots[1];
        if (target) controller.queueSwitchWeapon(target);
      } else if (e.code === S.keys.slot3) {
        const target = slots.includes('knife') ? 'knife' : slots[2];
        if (target) controller.queueSwitchWeapon(target);
      } else if (e.code === S.keys.switchWeapon) {
        cycleWeapon(1);
      }
    }
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  };
  const onWheel = (e: WheelEvent) => {
    if (!controller.active || Math.abs(e.deltaY) < 4) return;
    cycleWeapon(e.deltaY > 0 ? 1 : -1);
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };
  const onBlur = () => controller.reset();
  const onVis = () => {
    if (document.hidden) controller.reset();
  };
  const onMouseDown = (e: MouseEvent) => {
    if (!controller.active || controller.touch) return;
    const S = getSettings();
    const code = `Mouse${e.button}`;
    if (S.adsToggle && code === S.keys.aim) {
      aimToggleOn = !aimToggleOn;
    }
    if (document.pointerLockElement !== canvas) {
      dragActive = true;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      try {
        const p = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
        p?.catch?.(() => {});
      } catch {
        // ignore if pointer lock blocked (e.g. iframe/headless)
      }
    }
    keys.add(code);
  };
  const onMouseUp = (e: MouseEvent) => {
    keys.delete(`Mouse${e.button}`);
    if (e.button === 0 || e.button === 2) {
      dragActive = false;
    }
  };
  const onMouseMove = (e: MouseEvent) => {
    if (!controller.active) return;
    const S = getSettings();
    if (document.pointerLockElement === canvas) {
      if (Math.abs(e.movementX) > 200 || Math.abs(e.movementY) > 200) return;
      turn(e.movementX, e.movementY, 0.0022 * S.sens);
    } else if (dragActive && (e.buttons & 1 || e.buttons & 2)) {
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      if (Math.abs(dx) > 200 || Math.abs(dy) > 200) return;
      turn(dx, dy, 0.0032 * S.sens);
    }
  };
  const onContext = (e: MouseEvent) => {
    if (controller.active) e.preventDefault();
  };

  const releasePointer = (pointerId: number) => {
    const p = ptr.get(pointerId);
    if (!p) return;
    if (p.kind === 'stick' || activeStickId === pointerId) {
      activeStickId = null;
      stickEl.style.display = 'none';
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    }
    ptr.delete(pointerId);
    try {
      if (touchLayer.hasPointerCapture?.(pointerId)) {
        touchLayer.releasePointerCapture(pointerId);
      }
    } catch {
      // ignore capture release errors
    }
  };

  const clearTouchPointers = () => {
    for (const id of Array.from(ptr.keys())) {
      releasePointer(id);
    }
    activeStickId = null;
    stickEl.style.display = 'none';
    if (knob) knob.style.transform = 'translate(-50%, -50%)';
  };

  const onPointerDown = (e: PointerEvent) => {
    if (!controller.active && !controller.editing) return;
    e.preventDefault();
    try {
      touchLayer.setPointerCapture(e.pointerId);
    } catch {
      // ignore if browser/iframe rejects pointer capture
    }
    const btnEl = (e.target as HTMLElement).closest<HTMLElement>('[data-a]');
    const a = btnEl?.dataset.a as TouchAction | undefined;
    const kind: PointerTrack['kind'] = a
      ? 'button'
      : e.clientX < window.innerWidth * 0.45
        ? 'stick'
        : 'look';

    // スティックが既に残っていたら置き換えて常に1本だけ追跡する
    if (kind === 'stick' && activeStickId !== null && activeStickId !== e.pointerId) {
      releasePointer(activeStickId);
    }

    ptr.set(e.pointerId, { kind, a, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
    if (controller.editing) {
      if (a) {
        selectedEditBtn = a;
        onSelectButton?.(a);
        controller.layout();
      }
      return;
    }
    if (a) tapped.add(a);
    if (a === 'crouch') crouch = !crouch;
    if (a === 'swap') cycleWeapon(1);
    if (a === 'aim' && getSettings().adsToggle) {
      aimToggleOn = !aimToggleOn;
      controller.layout();
    }
    if (kind === 'stick') {
      activeStickId = e.pointerId;
      stickEl.style.display = 'block';
      stickEl.style.left = `${e.clientX}px`;
      stickEl.style.top = `${e.clientY}px`;
      if (knob) knob.style.transform = 'translate(-50%, -50%)';
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    // マウス操作中にボタンが離されているのにpointermoveが届いた場合は取りこぼした解放とみなす
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      releasePointer(e.pointerId);
      return;
    }
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    const S = getSettings();
    if (controller.editing) {
      if (p.a) {
        const l = S.layout[p.a];
        l[0] = Math.max(0.06, Math.min(0.94, e.clientX / window.innerWidth));
        l[1] = Math.max(0.12, Math.min(0.92, e.clientY / window.innerHeight));
        controller.layout();
      }
    } else if (p.kind === 'stick' && activeStickId === e.pointerId && knob) {
      const rx = e.clientX - p.ox;
      const ry = e.clientY - p.oy;
      const dist = Math.hypot(rx, ry);
      const maxR = 46;
      const k = dist > maxR ? maxR / dist : 1;
      knob.style.transform = `translate(calc(-50% + ${rx * k}px), calc(-50% + ${ry * k}px))`;
    } else if (p.kind === 'look' || p.a === 'fire' || p.a === 'grenade') {
      turn(dx, dy, 0.005 * S.touchSens);
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!ptr.has(e.pointerId)) return;
    releasePointer(e.pointerId);
    if (controller.editing) saveSettings(getSettings());
  };
  const onTouchEndFallback = (e: TouchEvent) => {
    // 画面上の指がすべて離れたのにポインタが残っていたら一括クリア（iOS/iframeでの取りこぼし対策）
    if (e.touches.length === 0 && ptr.size > 0) {
      clearTouchPointers();
      if (controller.editing) saveSettings(getSettings());
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('pagehide', onBlur);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('mouseup', onMouseUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('contextmenu', onContext);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('touchend', onTouchEndFallback, { passive: true });
  window.addEventListener('touchcancel', onTouchEndFallback, { passive: true });
  canvas.addEventListener('mousedown', onMouseDown);
  touchLayer.addEventListener('pointerdown', onPointerDown);
  touchLayer.addEventListener('pointermove', onPointerMove);
  touchLayer.addEventListener('pointerup', onPointerUp);
  touchLayer.addEventListener('pointercancel', onPointerUp);
  touchLayer.addEventListener('lostpointercapture', onPointerUp);

  controller.layout();
  return controller;
}
