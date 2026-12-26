import {
  DEFAULT_ARENA_BALANCE,
} from '../shared/balance';
import {
  BOMB_DIST_SPAN,
  BOMB_MIN_DIST,
  PACKS,
  blankInput,
  findNearestEnemy,
  type PlayerInput,
  type SimState,
} from '../shared/sim';
import { audio } from './audio';
import {
  BUTTON_COLORS,
  computeButtonsGeometry,
  computeStickRestGeometry,
  createDefaultControlsSettings,
  getLayoutForOrientation,
  getOrientationForSize,
  type ActionButtonId,
  type ControlsLayoutSettings,
} from './controlsConfig';

export interface TouchButton {
  id: ActionButtonId;
  x: number;
  y: number;
  r: number;
  c: string;
  label: string;
}

export interface StickState {
  id: number;
  ox: number;
  oy: number;
  x: number;
  y: number;
  px: number;
  py: number;
  maxR: number;
}

export interface PointerTrack {
  b: TouchButton['id'];
  r: number;
  sx: number;
  sy: number;
  x: number;
  y: number;
}

export interface ViewportMetrics {
  W: number;
  H: number;
  sc: number;
  ox: number;
  oy: number;
  u: number;
}

interface PendingInputs {
  s1: number;
  s2: number;
  dodge: number;
  ult: number;
  aim: [number, number] | null;
  ap: number | null;
  autoTarget: 's2' | 'ult' | null;
  fromTouch: boolean;
}

export class InputController {
  public ptrs = new Map<number, PointerTrack>();
  public mouse = { x: 0, y: 0, on: false, down: false };
  public keys: Record<string, boolean> = {};
  public pend: PendingInputs = {
    s1: 0,
    s2: 0,
    dodge: 0,
    ult: 0,
    aim: null,
    ap: null,
    autoTarget: null,
    fromTouch: false,
  };
  public stick: StickState | null = null;
  public touchMode = false;
  private dodgeBuf = 0;

  private getMetrics: () => ViewportMetrics;
  private getLocalPack: () => number;
  private getSettings: () => ControlsLayoutSettings;
  private isTouchUiVisible: () => boolean;

  constructor(
    getMetrics: () => ViewportMetrics,
    getLocalPack: () => number,
    getSettings?: () => ControlsLayoutSettings,
    isTouchUiVisible?: () => boolean
  ) {
    this.getMetrics = getMetrics;
    this.getLocalPack = getLocalPack;
    this.getSettings = getSettings ?? createDefaultControlsSettings;
    this.isTouchUiVisible = isTouchUiVisible ?? (() => this.touchMode);
    if (typeof window !== 'undefined') {
      this.touchMode =
        'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
    }
  }

  public getControlsSettings(): ControlsLayoutSettings {
    return this.getSettings();
  }

  public getStickRestGeometry(): { x: number; y: number; maxR: number } {
    const { W, H } = this.getMetrics();
    const { x, y, maxR } = computeStickRestGeometry(W, H, this.getSettings());
    return { x, y, maxR };
  }

  public getLayout(): TouchButton[] {
    const { W, H } = this.getMetrics();
    const pk = PACKS[this.getLocalPack()] ?? PACKS[0];
    const settings = this.getSettings();
    const labels: Record<ActionButtonId, string> = {
      atk: '攻撃',
      s1: pk.s1.n,
      s2: pk.s2.n,
      ult: pk.u.n,
      dodge: '回避',
    };
    return computeButtonsGeometry(W, H, settings).map(({ id, x, y, r }) => ({
      id,
      x,
      y,
      r,
      c: BUTTON_COLORS[id],
      label: labels[id],
    }));
  }

  public slideDeadzone(r: number): number {
    return Math.max(7, r * 0.28);
  }

  public slideMaxDist(r: number): number {
    return Math.max(44, Math.min(82, r * 2.2));
  }

  public slideVector(q: Pick<PointerTrack, 'x' | 'y' | 'sx' | 'sy' | 'r'>): [number, number] | null {
    const dx = q.x - q.sx;
    const dy = q.y - q.sy;
    const l = Math.hypot(dx, dy);
    return l > this.slideDeadzone(q.r) ? [dx / l, dy / l] : null;
  }

  public getManualSlidePower(q: Pick<PointerTrack, 'x' | 'y' | 'sx' | 'sy' | 'r'>): number | null {
    const l = Math.hypot(q.x - q.sx, q.y - q.sy);
    const minL = this.slideDeadzone(q.r);
    if (l <= minL) return null;
    const maxL = this.slideMaxDist(q.r);
    const ratio = Math.max(0, Math.min(1, (l - minL) / Math.max(16, maxL - minL)));
    return 0.05 + ratio * 0.95;
  }

  public slidePower(
    q: Pick<PointerTrack, 'b' | 'x' | 'y' | 'sx' | 'sy' | 'r'>,
    enemyDist?: number,
    minDist = BOMB_MIN_DIST,
    span = BOMB_DIST_SPAN
  ): number {
    const manual = this.getManualSlidePower(q);
    if (manual !== null) return manual;
    if ((q.b === 's2' || q.b === 'ult') && enemyDist !== undefined) {
      return Math.max(0.05, Math.min(1, (enemyDist - minDist) / Math.max(20, span)));
    }
    return q.b === 's2' || q.b === 'ult' ? 0.65 : 0.75;
  }

  public isCancellableButton(id: ActionButtonId): boolean {
    return id === 'ult';
  }

  public getCancelZoneGeometry(): { x: number; y: number; w: number; h: number; top: number } {
    const { W, H } = this.getMetrics();
    const h = Math.max(30, Math.min(48, H * 0.085));
    const top = H - h;
    const x = W * 0.34;
    const w = Math.max(120, W - x - 12);
    return { x, y: top, w, h: h - 4, top };
  }

  public isCancelActive(q: Pick<PointerTrack, 'b' | 'sy' | 'y' | 'r'>): boolean {
    if (!this.isCancellableButton(q.b)) return false;
    const { H } = this.getMetrics();
    const { top } = this.getCancelZoneGeometry();
    const minDragDown = q.sy + Math.min(18, q.r * 0.45);
    const triggerY = Math.min(H - 10, Math.max(top, minDragDown));
    return q.y >= triggerY;
  }

  private updateStickVector(stick: StickState, px: number, py: number): void {
    const { W, H } = this.getMetrics();
    const jcfg = getLayoutForOrientation(this.getSettings(), getOrientationForSize(W, H)).joystick;
    let dx = px - stick.ox;
    let dy = py - stick.oy;
    let l = Math.hypot(dx, dy);

    if (jcfg.mode === 'follow' && l > stick.maxR) {
      const pullX = px - (dx / l) * stick.maxR;
      const pullY = py - (dy / l) * stick.maxR;
      stick.ox = Math.max(stick.maxR + 6, Math.min(W * 0.5 - stick.maxR * 0.4, pullX));
      stick.oy = Math.max(stick.maxR + 40, Math.min(H - stick.maxR - 6, pullY));
      dx = px - stick.ox;
      dy = py - stick.oy;
      l = Math.hypot(dx, dy);
    }

    const deadzone = stick.maxR * 0.12;
    if (l <= deadzone) {
      stick.x = 0;
      stick.y = 0;
    } else {
      const effectiveSpan = (stick.maxR - deadzone) / jcfg.sensitivity;
      const mag = Math.min(1, (l - deadzone) / Math.max(8, effectiveSpan));
      stick.x = (dx / l) * mag;
      stick.y = (dy / l) * mag;
    }
    stick.px = px;
    stick.py = py;
  }

  public attach(canvas: HTMLCanvasElement): () => void {
    const capturePointer = (pointerId: number) => {
      try {
        canvas.setPointerCapture(pointerId);
      } catch {
        // ignore if unsupported
      }
    };

    const releasePointerCaptureSafe = (pointerId: number) => {
      try {
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const touchActive = e.pointerType !== 'mouse' || this.isTouchUiVisible();

      if (e.pointerType === 'mouse' && !this.isTouchUiVisible()) {
        this.mouse.x = px;
        this.mouse.y = py;
        this.mouse.on = true;
        this.mouse.down = true;
        return;
      }

      if (e.pointerType !== 'mouse') {
        this.touchMode = true;
        this.mouse.on = false;
        this.mouse.down = false;
      }

      if (!touchActive) return;

      const { W, H } = this.getMetrics();
      let btn: TouchButton | undefined;
      let bestRatio = Infinity;
      for (const b of this.getLayout()) {
        const d = Math.hypot(px - b.x, py - b.y);
        if (d <= b.r * 1.18) {
          const ratio = d / b.r;
          if (ratio < bestRatio) {
            bestRatio = ratio;
            btn = b;
          }
        }
      }
      if (btn) {
        capturePointer(e.pointerId);
        this.ptrs.set(e.pointerId, {
          b: btn.id,
          r: btn.r,
          sx: px,
          sy: py,
          x: px,
          y: py,
        });
        if (btn.id === 'dodge') {
          this.pend.dodge = 1;
          this.dodgeBuf = 8;
        }
      } else if (!this.stick && px < W * 0.52) {
        capturePointer(e.pointerId);
        const rest = this.getStickRestGeometry();
        const jcfg = getLayoutForOrientation(this.getSettings(), getOrientationForSize(W, H)).joystick;
        const ox = jcfg.mode === 'fixed' ? rest.x : px;
        const oy = jcfg.mode === 'fixed' ? rest.y : py;
        const stick: StickState = {
          id: e.pointerId,
          ox,
          oy,
          x: 0,
          y: 0,
          px,
          py,
          maxR: rest.maxR,
        };
        this.updateStickVector(stick, px, py);
        this.stick = stick;
      } else if (e.pointerType === 'mouse' && !this.isTouchUiVisible()) {
        this.mouse.x = px;
        this.mouse.y = py;
        this.mouse.on = true;
        this.mouse.down = true;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        e.pointerType === 'mouse' &&
        e.buttons === 0 &&
        (this.mouse.down || (this.stick && this.stick.id === e.pointerId) || this.ptrs.has(e.pointerId))
      ) {
        onPointerUp(e);
      }
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (e.pointerType === 'mouse' && !this.isTouchUiVisible()) {
        this.mouse.x = px;
        this.mouse.y = py;
        this.mouse.on = true;
      }

      if (this.stick && this.stick.id === e.pointerId) {
        this.updateStickVector(this.stick, px, py);
      }
      const q = this.ptrs.get(e.pointerId);
      if (q) {
        q.x = px;
        q.y = py;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      releasePointerCaptureSafe(e.pointerId);
      if (e.pointerType === 'mouse') {
        this.mouse.down = false;
      }
      if (this.stick && this.stick.id === e.pointerId) {
        this.stick = null;
      }
      const q = this.ptrs.get(e.pointerId);
      if (q) {
        if (q.b === 's1' || q.b === 's2' || q.b === 'ult') {
          if (this.isCancelActive(q)) {
            audio.cancel();
          } else {
            this.pend[q.b] = 1;
            this.pend.fromTouch = true;
            this.pend.aim = this.slideVector(q);
            const manual = this.getManualSlidePower(q);
            this.pend.ap = manual;
            this.pend.autoTarget =
              manual === null ? (q.b === 's2' ? 's2' : q.b === 'ult' ? 'ult' : null) : null;
          }
        }
        this.ptrs.delete(e.pointerId);
      }
    };

    const onPointerCancel = (e: PointerEvent) => {
      releasePointerCaptureSafe(e.pointerId);
      if (e.pointerType === 'mouse') {
        this.mouse.down = false;
      }
      if (this.stick && this.stick.id === e.pointerId) {
        this.stick = null;
      }
      this.ptrs.delete(e.pointerId);
    };

    const onDefaultPrevent = (e: Event) => {
      e.preventDefault();
    };

    const releaseAll = () => {
      this.stick = null;
      this.ptrs.clear();
      this.mouse.down = false;
      for (const k of Object.keys(this.keys)) {
        this.keys[k] = false;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'KeyQ') this.pend.s1 = 1;
      if (e.code === 'KeyE') this.pend.s2 = 1;
      if (e.code === 'KeyR') this.pend.ult = 1;
      if (e.code === 'Space') {
        this.pend.dodge = 1;
        this.dodgeBuf = 8;
        e.preventDefault();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('touchstart', onDefaultPrevent, { passive: false });
    canvas.addEventListener('touchmove', onDefaultPrevent, { passive: false });
    canvas.addEventListener('contextmenu', onDefaultPrevent);
    canvas.addEventListener('dragstart', onDefaultPrevent);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('blur', releaseAll);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('touchstart', onDefaultPrevent);
      canvas.removeEventListener('touchmove', onDefaultPrevent);
      canvas.removeEventListener('contextmenu', onDefaultPrevent);
      canvas.removeEventListener('dragstart', onDefaultPrevent);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('blur', releaseAll);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }

  public clearPending(): void {
    this.pend.s1 = 0;
    this.pend.s2 = 0;
    this.pend.dodge = 0;
    this.pend.ult = 0;
    this.pend.aim = null;
    this.pend.ap = null;
    this.pend.autoTarget = null;
    this.pend.fromTouch = false;
    this.dodgeBuf = 0;
  }

  private clearSampledPending(): void {
    this.pend.s1 = 0;
    this.pend.s2 = 0;
    this.pend.dodge = 0;
    this.pend.ult = 0;
    this.pend.aim = null;
    this.pend.ap = null;
    this.pend.autoTarget = null;
    this.pend.fromTouch = false;
  }

  public sample(S: SimState, localIdx: number, cam: { x: number; y: number }): PlayerInput {
    const I = blankInput();
    if (this.stick) {
      I.mx = this.stick.x;
      I.my = this.stick.y;
    }
    I.mx += (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) - (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0);
    I.my += (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0) - (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0);

    let aim: [number, number] | null = this.pend.aim;
    let ap: number | null = this.pend.ap;
    let touchS2Held = false;

    for (const q of this.ptrs.values()) {
      if (q.b === 'atk') {
        I.atk = 1;
        if (!aim && !this.pend.fromTouch) {
          aim = this.slideVector(q);
        }
      } else if (!this.isCancelActive(q)) {
        if (q.b === 's2') touchS2Held = true;
        if (!aim && !this.pend.fromTouch) {
          aim = this.slideVector(q);
        }
        if ((q.b === 's1' || q.b === 's2' || q.b === 'ult') && ap === null && !this.pend.autoTarget) {
          ap = this.getManualSlidePower(q);
        }
      }
    }

    const me = S.players[localIdx];
    const pkId = S.packs[localIdx] ?? 0;
    const nearest = findNearestEnemy(S, localIdx, true);
    const bal = S.balance ?? DEFAULT_ARENA_BALANCE;
    const minBombDist = bal.pack1.s2MinDist;
    const bombSpan = Math.max(20, bal.pack1.s2MaxDist - minBombDist);
    const minBhDist = bal.pack4.ultMinDist;
    const bhSpan = Math.max(20, bal.pack4.ultMaxDist - minBhDist);
    const minBzDist = bal.pack6.ultMinDist;
    const bzSpan = Math.max(20, bal.pack6.ultMaxDist - minBzDist);
    const minTurDist = bal.pack7.ultMinDist;
    const turSpan = Math.max(20, bal.pack7.ultMaxDist - minTurDist);

    if (ap === null && this.pend.autoTarget && me && nearest) {
      if (this.pend.autoTarget === 's2' && pkId === 1) {
        ap = Math.max(0.05, Math.min(1, (nearest.dist - minBombDist) / bombSpan));
      } else if (this.pend.autoTarget === 'ult' && pkId === 4) {
        ap = Math.max(0.05, Math.min(1, (nearest.dist - minBhDist) / bhSpan));
      } else if (this.pend.autoTarget === 'ult' && pkId === 6) {
        ap = Math.max(0.05, Math.min(1, (nearest.dist - minBzDist) / bzSpan));
      } else if (this.pend.autoTarget === 'ult' && pkId === 7) {
        ap = Math.max(0.05, Math.min(1, (nearest.dist - minTurDist) / turSpan));
      }
    }

    if (!this.isTouchUiVisible() && !this.pend.fromTouch && this.ptrs.size === 0 && this.mouse.on && me) {
      const { ox, oy, sc } = this.getMetrics();
      const dx = (this.mouse.x - ox) / sc + cam.x - me.x;
      const dy = (this.mouse.y - oy) / sc + cam.y - me.y;
      const dist = Math.hypot(dx, dy);
      if (!aim && dist > 4) {
        aim = [dx, dy];
      }
      if (ap === null) {
        if (this.pend.s2 && pkId === 1) {
          ap = Math.max(0.05, Math.min(1, (dist - minBombDist) / bombSpan));
        } else if (this.pend.ult && pkId === 4) {
          ap = Math.max(0.05, Math.min(1, (dist - minBhDist) / bhSpan));
        } else if (this.pend.ult && pkId === 6) {
          ap = Math.max(0.05, Math.min(1, (dist - minBzDist) / bzSpan));
        } else if (this.pend.ult && pkId === 7) {
          ap = Math.max(0.05, Math.min(1, (dist - minTurDist) / turSpan));
        } else if (dist > 4) {
          ap = Math.max(0.05, Math.min(1, dist / 320));
        }
      }
    }

    if (this.mouse.down || this.keys.KeyJ) I.atk = 1;
    if (aim) {
      I.ax = aim[0];
      I.ay = aim[1];
    }
    I.ap = ap ?? (this.pend.s2 || (this.pend.ult && (pkId === 4 || pkId === 6 || pkId === 7)) ? 0.65 : 0.75);

    I.s1 = this.pend.s1 | 0;
    I.s2 = pkId === 5 ? (this.keys.KeyE || touchS2Held ? 1 : 0) : this.pend.s2 | 0;
    I.ult = this.pend.ult | 0;

    const canDodgeNow =
      Boolean(me) &&
      me.hp > 0 &&
      me.cd.dodge <= 0 &&
      me.dodge <= 0 &&
      me.stun <= 0 &&
      me.rush <= 0 &&
      me.glide <= 0 &&
      me.burrow <= 0;
    if (this.pend.dodge || this.dodgeBuf > 0) {
      if (canDodgeNow) {
        I.dodge = 1;
        this.dodgeBuf = 0;
      } else {
        if (this.pend.dodge) {
          this.dodgeBuf = 8;
        } else {
          this.dodgeBuf--;
        }
        I.dodge = 0;
      }
    } else {
      I.dodge = 0;
    }

    this.clearSampledPending();
    return I;
  }
}
