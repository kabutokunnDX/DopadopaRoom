import { DEFAULT_ARENA_BALANCE } from '../shared/balance';
import { DEFAULT_ROOM_SETTINGS, hasLineOfSight, raycastWalls, type ArenaId } from '../shared/rules';
import {
  CFG,
  PACKS,
  findNearestEnemy,
  getArenaLayout,
  getArenaWalls,
  getTeamOf,
  getTeamSize,
  isEnemyIndex,
  type PlayerState,
  type SimEvent,
  type SimState,
} from '../shared/sim';
import type { InputController, ViewportMetrics } from './input';
import { BUTTON_IMAGES, type ActionButtonId } from './controlsConfig';
import { audio } from './audio';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  c: string;
  txt?: string;
  ring?: number;
  glow?: boolean;
}

interface TrailDot {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  c: string;
  r: number;
}

interface WindEffect {
  x: number;
  y: number;
  ax: number;
  ay: number;
  r: number;
  life: number;
  maxLife: number;
}

interface ChainEffect {
  x: number;
  y: number;
  x2: number;
  y2: number;
  w: number;
  ov: boolean;
  chains: Array<[number, number, number, number]>;
  life: number;
  maxLife: number;
  seed: number;
}

interface GuideShape {
  len?: number;
  w?: number;
  c?: number;
  r?: number;
  a?: number;
}

const GUIDE: Record<
  number,
  {
    s1: GuideShape;
    s2: GuideShape;
    ult?: GuideShape;
  }
> = {
  0: { s1: { len: 220, w: 64 }, s2: { c: 150 }, ult: { r: 150, a: 1.57 } },
  1: { s1: { len: 165, w: 34 }, s2: { c: 105 }, ult: { len: 700, w: 50 } },
  2: { s1: { len: 600, w: 38 }, s2: { r: 200, a: 1.02 } },
  3: { s1: { c: 32 }, s2: { c: 90 }, ult: { c: 38 } },
  4: { s1: { c: 44 }, s2: { c: 28 }, ult: { c: 34 } },
  5: { s1: { len: 340, w: 26 }, s2: { c: 28 }, ult: { c: 38 } },
  6: { s1: { r: 300, a: 0.28 }, s2: { c: 96 }, ult: { c: 118 } },
  7: { s1: { len: 420, w: 18 }, s2: { c: 88 }, ult: { c: 300 } },
};

const SHARED_BUTTON_IMGS: Partial<Record<ActionButtonId, HTMLImageElement>> = {};
let buttonImgsInitialized = false;

function getSharedButtonImgs(): Partial<Record<ActionButtonId, HTMLImageElement>> {
  if (!buttonImgsInitialized && typeof Image !== 'undefined') {
    buttonImgsInitialized = true;
    (Object.keys(BUTTON_IMAGES) as ActionButtonId[]).forEach((id) => {
      const img = new Image();
      img.src = BUTTON_IMAGES[id];
      SHARED_BUTTON_IMGS[id] = img;
    });
  }
  return SHARED_BUTTON_IMGS;
}

export class ArenaRenderer {
  private particles: Particle[] = [];
  private trails: TrailDot[] = [];
  private winds: WindEffect[] = [];
  private chains: ChainEffect[] = [];
  private shake = 0;
  public cam = { x: 0, y: 0 };
  private buttonImgs: Partial<Record<ActionButtonId, HTMLImageElement>>;
  private staticArenaCanvas: HTMLCanvasElement | null = null;
  private staticArenaKey = '';

  constructor() {
    this.buttonImgs = getSharedButtonImgs();
  }

  public reset(): void {
    this.particles = [];
    this.trails = [];
    this.winds = [];
    this.chains = [];
    this.shake = 0;
    this.cam = { x: 0, y: 0 };
  }

  public processEvents(
    events: SimEvent[],
    localIdx: number,
    playAudio = true,
    teamSize: 1 | 2 = 1
  ): void {
    const isSpectator = localIdx < 0;
    for (const e of events) {
      if (e.t === 'hit') {
        this.shake = Math.min(9, 2.5 + e.d / 3);
        if (playAudio) audio.hit(e.d);
        const hitCol = isSpectator
          ? getTeamOf(e.i, teamSize) === 0
            ? '#7dd3fc'
            : '#fda4af'
          : !isEnemyIndex(localIdx, e.i, teamSize)
            ? '#fda4af'
            : '#fef08a';
        for (let i = 0; i < 9; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 1.5 + Math.random() * 4;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 18,
            maxLife: 18,
            size: 3,
            c: hitCol,
            glow: true,
          });
        }
        this.particles.push({
          txt: `-${Math.round(e.d)}`,
          x: e.x,
          y: e.y - 18,
          vx: (Math.random() - 0.5) * 0.6,
          vy: -0.9,
          life: 38,
          maxLife: 38,
          size: 13,
          c: e.d >= 12 ? '#fb7185' : '#fde047',
        });
      } else if (e.t === 'punch') {
        if (playAudio) audio.punch();
        for (let i = 0; i < 4; i++) {
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: (Math.random() - 0.5) * 2.5,
            vy: (Math.random() - 0.5) * 2.5,
            life: 10,
            maxLife: 10,
            size: 3,
            c: '#ffffff',
          });
        }
      } else if (e.t === 'dodge') {
        if (playAudio) audio.dodge();
        this.particles.push({
          ring: 24,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 12,
          maxLife: 12,
          size: 2,
          c: '#94a3b8',
        });
      } else if (e.t === 'shot') {
        if (playAudio) audio.shot(e.dot, e.big);
        if (e.big) {
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1 + Math.random() * 2.5;
            this.particles.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              life: 16,
              maxLife: 16,
              size: 4,
              c: i % 2 === 0 ? '#c084fc' : '#4ade80',
              glow: true,
            });
          }
        }
      } else if (e.t === 'crate' || e.t === 'break') {
        const isBreak = e.t === 'break';
        if (playAudio) {
          if (isBreak) audio.crateBreak();
          else audio.crate();
        }
        const count = isBreak ? 14 : 5;
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (isBreak ? 2 : 1) + Math.random() * 3.5;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: isBreak ? 26 : 16,
            maxLife: isBreak ? 26 : 16,
            size: isBreak ? 4.5 : 3,
            c: i % 2 === 0 ? '#c68b45' : '#855422',
          });
        }
      } else if (e.t === 'wave') {
        if (playAudio) audio.wave();
        this.shake = Math.max(this.shake, 7);
        this.particles.push({
          ring: e.r,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 18,
          maxLife: 18,
          size: 5,
          c: '#fb7185',
        });
        this.particles.push({
          ring: e.r * 0.72,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 14,
          maxLife: 14,
          size: 3.5,
          c: '#fde047',
        });
        for (let i = 0; i < 16; i++) {
          const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.2;
          const sp = 4 + Math.random() * 5;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 16,
            maxLife: 16,
            size: 4.5,
            c: i % 2 === 0 ? '#fb7185' : '#fbbf24',
            glow: true,
          });
        }
      } else if (e.t === 'stamp') {
        if (playAudio) audio.stamp();
        this.shake = Math.max(this.shake, 8.5);
        this.particles.push({
          ring: e.r,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 20,
          maxLife: 20,
          size: 5.5,
          c: '#d97706',
        });
        this.particles.push({
          ring: e.r * 0.65,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 15,
          maxLife: 15,
          size: 3.5,
          c: '#fde68a',
        });
        for (let i = 0; i < 18; i++) {
          const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.2;
          const sp = 3 + Math.random() * 4.5;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 18,
            maxLife: 18,
            size: 4.5,
            c: i % 3 === 0 ? '#fef3c7' : i % 2 === 0 ? '#b45309' : '#78350f',
          });
        }
      } else if (e.t === 'burrow') {
        if (e.r && e.r > 0) {
          if (playAudio) audio.stamp();
          this.shake = Math.max(this.shake, 4.5);
          this.particles.push({
            ring: e.r,
            x: e.x,
            y: e.y,
            vx: 0,
            vy: 0,
            life: 16,
            maxLife: 16,
            size: 4,
            c: '#d97706',
          });
          this.particles.push({
            ring: e.r * 0.65,
            x: e.x,
            y: e.y,
            vx: 0,
            vy: 0,
            life: 12,
            maxLife: 12,
            size: 3,
            c: '#fde68a',
          });
          for (let k = 0; k < 14; k++) {
            const a = (Math.PI * 2 * k) / 14 + Math.random() * 0.25;
            const sp = 2.4 + Math.random() * 3.8;
            this.particles.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              life: 16,
              maxLife: 16,
              size: 4,
              c: k % 3 === 0 ? '#fef3c7' : k % 2 === 0 ? '#b45309' : '#78350f',
            });
          }
        } else {
          if (playAudio) audio.burrow();
          this.particles.push({
            ring: 28,
            x: e.x,
            y: e.y,
            vx: 0,
            vy: 0,
            life: 14,
            maxLife: 14,
            size: 3,
            c: '#b45309',
          });
          for (let k = 0; k < 10; k++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.4 + Math.random() * 2.8;
            this.particles.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              life: 16,
              maxLife: 16,
              size: 3.5,
              c: k % 2 === 0 ? '#92400e' : '#d97706',
            });
          }
        }
      } else if (e.t === 'wind') {
        if (playAudio) audio.wind();
        this.shake = Math.max(this.shake, 4.5);
        this.winds.push({
          x: e.x,
          y: e.y,
          ax: e.ax,
          ay: e.ay,
          r: e.r,
          life: 18,
          maxLife: 18,
        });
        const baseAng = Math.atan2(e.ay, e.ax);
        for (let i = 0; i < 18; i++) {
          const ang = baseAng + (Math.random() - 0.5) * 1.7;
          const sp = 5 + Math.random() * 7;
          this.particles.push({
            x: e.x + Math.cos(ang) * 16,
            y: e.y + Math.sin(ang) * 16,
            vx: Math.cos(ang) * sp,
            vy: Math.sin(ang) * sp,
            life: 14 + Math.floor(Math.random() * 6),
            maxLife: 20,
            size: 3.5,
            c: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#6ee7b7' : '#a7f3d0',
          });
        }
      } else if (e.t === 'sat') {
        if (playAudio) audio.satellite(e.mode);
        this.particles.push({
          ring: e.mode === 'summon' ? 48 : 26,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 16,
          maxLife: 16,
          size: 3,
          c: '#a78bfa',
        });
        const count = e.mode === 'summon' ? 10 : 6;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const sp = 1.6 + Math.random() * 2.8;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 14,
            maxLife: 14,
            size: 3,
            c: i % 2 === 0 ? '#c4b5fd' : '#38bdf8',
            glow: true,
          });
        }
      } else if (e.t === 'swing') {
        if (playAudio) audio.swing();
        this.particles.push({
          ring: 38,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 16,
          maxLife: 16,
          size: 3.5,
          c: '#a78bfa',
        });
        for (let i = 0; i < 10; i++) {
          const a = (Math.PI * 2 * i) / 10;
          const sp = 2.4 + Math.random() * 2.5;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 16,
            maxLife: 16,
            size: 3.2,
            c: i % 2 === 0 ? '#c4b5fd' : '#fde68a',
          });
        }
      } else if (e.t === 'bh') {
        if (playAudio) audio.blackhole();
        this.shake = Math.max(this.shake, 6.5);
        this.particles.push({
          ring: Math.max(40, e.r * 2.2),
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 20,
          maxLife: 20,
          size: 4,
          c: '#7c3aed',
        });
        this.particles.push({
          ring: Math.max(20, e.r),
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 14,
          maxLife: 14,
          size: 3,
          c: '#e2e8f0',
        });
        for (let i = 0; i < 14; i++) {
          const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.2;
          const sp = 2.2 + Math.random() * 3.5;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 18,
            maxLife: 18,
            size: 3.5,
            c: i % 3 === 0 ? '#e2e8f0' : i % 2 === 0 ? '#a78bfa' : '#1e1b4b',
          });
        }
      } else if (e.t === 'chain') {
        const isOv = Boolean(e.ov);
        if (playAudio) audio.electricChain(isOv);
        this.shake = Math.max(this.shake, isOv ? 5.5 : 3.2);
        this.chains.push({
          x: e.x,
          y: e.y,
          x2: e.x2,
          y2: e.y2,
          w: e.w,
          ov: isOv,
          chains: e.chains ?? [],
          life: isOv ? 18 : 15,
          maxLife: isOv ? 18 : 15,
          seed: Math.random() * 1000,
        });
        for (let i = 0; i < (isOv ? 14 : 9); i++) {
          const t = Math.random();
          const px = e.x + (e.x2 - e.x) * t;
          const py = e.y + (e.y2 - e.y) * t;
          const a = Math.random() * Math.PI * 2;
          const sp = 1.2 + Math.random() * 2.8;
          this.particles.push({
            x: px,
            y: py,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 10 + Math.random() * 6,
            maxLife: 16,
            size: isOv ? 3.5 : 2.6,
            c: i % 2 === 0 ? '#fef08a' : '#facc15',
            glow: true,
          });
        }
      } else if (e.t === 'ov') {
        if (playAudio) audio.overVoltage();
        this.shake = Math.max(this.shake, 6.5);
        this.particles.push({
          ring: 68,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 20,
          maxLife: 20,
          size: 4,
          c: '#facc15',
        });
        this.particles.push({
          ring: 42,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 14,
          maxLife: 14,
          size: 3,
          c: '#fefce8',
        });
        for (let i = 0; i < 16; i++) {
          const a = (Math.PI * 2 * i) / 16;
          const sp = 2.6 + Math.random() * 3.2;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 16,
            maxLife: 16,
            size: 3.4,
            c: i % 2 === 0 ? '#fef9c3' : '#eab308',
            glow: true,
          });
        }
      } else if (e.t === 'iceShield') {
        if (playAudio) audio.punch();
        const isShatter = e.mode === 'shatter';
        if (isShatter) this.shake = Math.max(this.shake, 5.2);
        this.particles.push({
          ring: isShatter ? e.r ?? 96 : 44,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: isShatter ? 18 : 14,
          maxLife: isShatter ? 18 : 14,
          size: isShatter ? 4 : 3,
          c: '#67e8f9',
        });
        const count = isShatter ? 16 : 9;
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count + Math.random() * 0.2;
          const sp = (isShatter ? 3.2 : 1.5) + Math.random() * 2.8;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: isShatter ? 18 : 14,
            maxLife: isShatter ? 18 : 14,
            size: isShatter ? 4 : 3,
            c: i % 2 === 0 ? '#ecfeff' : '#22d3ee',
            glow: true,
          });
        }
      } else if (e.t === 'blizzard') {
        if (playAudio) audio.wind();
        this.shake = Math.max(this.shake, 5.5);
        this.particles.push({
          ring: e.r,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 22,
          maxLife: 22,
          size: 4,
          c: '#22d3ee',
        });
        for (let i = 0; i < 18; i++) {
          const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.25;
          const sp = 2.0 + Math.random() * 4.2;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 20,
            maxLife: 20,
            size: 3.6,
            c: i % 3 === 0 ? '#ecfeff' : i % 2 === 0 ? '#67e8f9' : '#0891b2',
            glow: true,
          });
        }
      } else if (e.t === 'ricochet') {
        if (playAudio) audio.ricochet();
        this.particles.push({
          ring: 18,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 10,
          maxLife: 10,
          size: 2.4,
          c: '#fcd34d',
        });
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.3;
          const sp = 1.8 + Math.random() * 2.8;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 12,
            maxLife: 12,
            size: 2.8,
            c: i % 2 === 0 ? '#fcd34d' : '#34d399',
            glow: true,
          });
        }
      } else if (e.t === 'mine') {
        if (playAudio) audio.mine(e.mode);
        if (e.mode === 'place') {
          this.particles.push({
            ring: 24,
            x: e.x,
            y: e.y,
            vx: 0,
            vy: 0,
            life: 14,
            maxLife: 14,
            size: 2.5,
            c: '#34d399',
          });
        } else {
          this.shake = Math.max(this.shake, 7.5);
          this.particles.push({
            ring: e.r ?? 88,
            x: e.x,
            y: e.y,
            vx: 0,
            vy: 0,
            life: 18,
            maxLife: 18,
            size: 4.5,
            c: '#fcd34d',
          });
          for (let i = 0; i < 20; i++) {
            const a = (Math.PI * 2 * i) / 20 + Math.random() * 0.2;
            const sp = 2.4 + Math.random() * 4.8;
            this.particles.push({
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * sp,
              vy: Math.sin(a) * sp,
              life: 18,
              maxLife: 18,
              size: 3.6,
              c: i % 3 === 0 ? '#fef3c7' : i % 2 === 0 ? '#34d399' : '#f59e0b',
              glow: true,
            });
          }
        }
      } else if (e.t === 'turret') {
        if (playAudio) audio.turret(e.mode);
        this.shake = Math.max(this.shake, e.mode === 'deploy' ? 4.5 : 6.0);
        this.particles.push({
          ring: e.mode === 'deploy' ? 42 : 52,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 16,
          maxLife: 16,
          size: 3.2,
          c: e.mode === 'deploy' ? '#34d399' : '#f59e0b',
        });
        for (let i = 0; i < (e.mode === 'deploy' ? 12 : 18); i++) {
          const a = (Math.PI * 2 * i) / (e.mode === 'deploy' ? 12 : 18) + Math.random() * 0.25;
          const sp = 1.6 + Math.random() * 3.8;
          this.particles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: 16,
            maxLife: 16,
            size: 3.2,
            c: i % 2 === 0 ? '#fcd34d' : '#10b981',
            glow: true,
          });
        }
      } else if (e.t === 'ult') {
        if (playAudio) audio.ult();
        this.shake = 7;
        this.particles.push({
          ring: 65,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 18,
          maxLife: 18,
          size: 3,
          c: '#fbbf24',
        });
      } else if (e.t === 'item') {
        if (playAudio) audio.item();
        const label = e.kind === 'heal' ? '+25 HP' : e.kind === 'ult' ? '+40% ULT' : 'ATK UP';
        const col = e.kind === 'heal' ? '#34d399' : e.kind === 'ult' ? '#fbbf24' : '#fb7185';
        this.particles.push({
          ring: 32,
          x: e.x,
          y: e.y,
          vx: 0,
          vy: 0,
          life: 14,
          maxLife: 14,
          size: 3,
          c: col,
        });
        this.particles.push({
          txt: label,
          x: e.x,
          y: e.y - 14,
          vx: 0,
          vy: -0.8,
          life: 36,
          maxLife: 36,
          size: 11,
          c: col,
        });
      } else if (e.t === 'fightStart') {
        if (playAudio) audio.fightStart();
      } else if (e.t === 'roundEnd') {
        if (playAudio && e.w >= 0 && !isSpectator) {
          audio.roundResult(e.w === getTeamOf(localIdx, teamSize));
        }
      }
    }
    if (this.particles.length > 260) {
      this.particles.splice(0, this.particles.length - 260);
    }
    if (this.chains.length > 24) {
      this.chains.splice(0, this.chains.length - 24);
    }
    if (this.winds.length > 24) {
      this.winds.splice(0, this.winds.length - 24);
    }
  }

  private isFriendlyOwner(S: SimState, localIdx: number, ownerIdx: number): boolean {
    const ts = getTeamSize(S);
    if (localIdx < 0) return getTeamOf(ownerIdx, ts) === 0;
    return !isEnemyIndex(localIdx, ownerIdx, ts);
  }

  private getPlayerColor(S: SimState, localIdx: number, targetIdx: number): string {
    const ts = getTeamSize(S);
    if (localIdx < 0) return getTeamOf(targetIdx, ts) === 0 ? '#38bdf8' : '#fb7185';
    if (targetIdx === localIdx) return '#38bdf8';
    if (!isEnemyIndex(localIdx, targetIdx, ts)) return '#2dd4bf';
    return '#fb7185';
  }

  private isTargetVisible(S: SimState, localIdx: number, targetIdx: number): boolean {
    if (localIdx < 0) return true;
    if (targetIdx === localIdx) return true;
    const ts = getTeamSize(S);
    if (!isEnemyIndex(localIdx, targetIdx, ts)) return true;
    const target = S.players[targetIdx];
    if (target && target.burrow > 0 && S.phase !== 'roundEnd' && S.phase !== 'matchEnd') {
      return false;
    }
    if ((S.rules ?? DEFAULT_ROOM_SETTINGS).wallVision) return true;
    if (S.phase === 'roundEnd' || S.phase === 'matchEnd') return true;
    const me = S.players[localIdx];
    if (!me || !target || target.hp <= 0) return true;
    return hasLineOfSight(me.x, me.y, target.x, target.y, getArenaWalls(S.rules?.arenaId));
  }

  public draw(
    g: CanvasRenderingContext2D,
    S: SimState,
    localIdx: number,
    playerNames: string[],
    metrics: ViewportMetrics,
    input: InputController,
    showTouchControls: boolean
  ): void {
    const { W, H, sc, ox, oy, u } = metrics;
    const isSpectator = localIdx < 0;
    const me = !isSpectator ? S.players[localIdx] : undefined;
    const viewW = isSpectator ? CFG.W : CFG.VW;
    const viewH = isSpectator ? CFG.H : CFG.VH;
    const ts = getTeamSize(S);

    g.fillStyle = '#090d14';
    g.fillRect(0, 0, W, H);

    g.save();
    const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake ? (Math.random() - 0.5) * this.shake : 0;
    this.shake *= 0.84;
    if (this.shake < 0.25) this.shake = 0;

    if (isSpectator) {
      this.cam.x = 0;
      this.cam.y = 0;
    } else if (me) {
      const targetCamX = Math.max(0, Math.min(CFG.W - CFG.VW, me.x - CFG.VW / 2));
      const targetCamY = Math.max(0, Math.min(CFG.H - CFG.VH, me.y - CFG.VH / 2));
      if (this.cam.x === 0 && this.cam.y === 0 && S.tick < 5) {
        this.cam.x = targetCamX;
        this.cam.y = targetCamY;
      } else {
        this.cam.x += (targetCamX - this.cam.x) * 0.22;
        this.cam.y += (targetCamY - this.cam.y) * 0.22;
      }
    }

    g.translate(ox + sx, oy + sy);
    g.scale(sc, sc);
    g.beginPath();
    g.rect(0, 0, viewW, viewH);
    g.clip();
    g.translate(-this.cam.x, -this.cam.y);

    const arenaId = S.rules?.arenaId ?? 'arenaA';
    const staticCanvas = this.ensureStaticArena(arenaId, ts);
    if (staticCanvas) {
      g.drawImage(staticCanvas, 0, 0);
    } else {
      this.drawArenaFloor(g, ts, arenaId);
      this.drawWalls(g, arenaId);
    }
    this.drawCrates(g, S);
    this.drawItems(g, S);
    if (!isSpectator && me && me.hp > 0) {
      this.drawAimGuides(g, S, localIdx, metrics, input);
    }
    this.drawDecoys(g, S, localIdx);
    this.drawBlackHoles(g, S, localIdx);
    this.drawBlizzards(g, S, localIdx);
    this.drawMines(g, S, localIdx);
    this.drawTurrets(g, S, localIdx);
    this.drawUltEffects(g, S, localIdx);

    for (let i = 0; i < S.players.length; i++) {
      const p = S.players[i];
      if (!p || p.hp <= 0) continue;
      if (!this.isTargetVisible(S, localIdx, i)) continue;
      if (
        p.rush > 0 ||
        p.glide > 0 ||
        p.dodge > 0 ||
        p.burrow > 0 ||
        p.swing > 0 ||
        (p.dcOn ?? 0) > 0 ||
        (p.ovT ?? 0) > 0 ||
        (p.ultT > 0 && p.ultK === 3)
      ) {
        this.trails.push({
          x: p.x,
          y: p.y,
          life: p.burrow > 0 ? 14 : 10,
          maxLife: p.burrow > 0 ? 14 : 10,
          c:
            p.burrow > 0
              ? '#92400e'
              : p.ultK === 3 && p.ultT > 0
                ? '#d97706'
                : (p.dcOn ?? 0) > 0 || (p.ovT ?? 0) > 0
                  ? '#facc15'
                  : p.swing > 0
                    ? '#a78bfa'
                    : this.getPlayerColor(S, localIdx, i),
          r: p.burrow > 0 ? 10 : CFG.R * 0.85,
        });
        if (this.trails.length >= 140) {
          this.trails.shift();
        }
      }
    }
    this.drawTrails(g);
    this.drawPlayers(g, S, localIdx, playerNames);
    this.drawSatellites(g, S, localIdx);
    this.drawShots(g, S, localIdx);
    this.drawBombs(g, S, localIdx);
    this.drawWinds(g);
    this.drawChains(g);
    this.drawParticles(g);
    if (!isSpectator && me && me.hp > 0) {
      this.drawDarkness(g, me);
      for (let i = 0; i < S.players.length; i++) {
        if (!isEnemyIndex(localIdx, i, ts)) continue;
        const enemy = S.players[i];
        if (!enemy || enemy.hp <= 0) continue;
        if (this.isTargetVisible(S, localIdx, i)) {
          this.drawEnemyIndicator(g, enemy);
        }
      }
    }

    g.restore();

    g.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    g.lineWidth = 2;
    g.strokeRect(ox, oy, viewW * sc, viewH * sc);

    if (!isSpectator && showTouchControls && (S.phase === 'fight' || S.phase === 'count')) {
      this.drawTouchUI(g, S, localIdx, input, u);
    }
  }

  private ensureStaticArena(arenaId: ArenaId, teamSize: 1 | 2): HTMLCanvasElement | null {
    if (typeof document === 'undefined') return null;
    const key = `${arenaId}_${teamSize}`;
    if (this.staticArenaCanvas && this.staticArenaKey === key) {
      return this.staticArenaCanvas;
    }
    const c = this.staticArenaCanvas ?? document.createElement('canvas');
    if (c.width !== CFG.W || c.height !== CFG.H) {
      c.width = CFG.W;
      c.height = CFG.H;
    }
    const cg = c.getContext('2d');
    if (!cg) return null;
    cg.clearRect(0, 0, CFG.W, CFG.H);
    this.drawArenaFloor(cg, teamSize, arenaId);
    this.drawWalls(cg, arenaId);
    this.staticArenaCanvas = c;
    this.staticArenaKey = key;
    return c;
  }

  private drawArenaFloor(
    g: CanvasRenderingContext2D,
    teamSize: 1 | 2,
    arenaId: ArenaId = 'arenaA'
  ): void {
    const isB = arenaId === 'arenaB';
    const isC = arenaId === 'arenaC';

    g.fillStyle = isB ? '#18121d' : isC ? '#0d191c' : '#131a26';
    g.fillRect(0, 0, CFG.W, CFG.H);

    const tile = 50;
    for (let x = 0; x < CFG.W; x += tile) {
      for (let y = 0; y < CFG.H; y += tile) {
        if (((x / tile + y / tile) & 1) === 0) {
          g.fillStyle = isB
            ? 'rgba(251, 113, 133, 0.025)'
            : isC
              ? 'rgba(52, 211, 153, 0.025)'
              : 'rgba(255, 255, 255, 0.02)';
          g.fillRect(x, y, tile, tile);
        }
      }
    }

    g.strokeStyle = isB ? '#291d2f' : isC ? '#152d32' : '#1c2638';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= CFG.W; x += 50) {
      g.moveTo(x, 0);
      g.lineTo(x, CFG.H);
    }
    for (let y = 0; y <= CFG.H; y += 50) {
      g.moveTo(0, y);
      g.lineTo(CFG.W, y);
    }
    g.stroke();

    const cx = CFG.W / 2;
    const cy = CFG.H / 2;
    g.strokeStyle = isB
      ? 'rgba(244, 63, 94, 0.16)'
      : isC
        ? 'rgba(45, 212, 191, 0.18)'
        : 'rgba(148, 163, 184, 0.13)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(cx, 24);
    g.lineTo(cx, CFG.H - 24);
    g.stroke();

    if (isC) {
      // Cyber diamond center zone for Arena C
      g.beginPath();
      g.moveTo(cx, cy - 135);
      g.lineTo(cx + 135, cy);
      g.lineTo(cx, cy + 135);
      g.lineTo(cx - 135, cy);
      g.closePath();
      g.stroke();
    } else {
      g.beginPath();
      g.arc(cx, cy, 112, 0, Math.PI * 2);
      g.stroke();
    }

    g.strokeStyle = isB
      ? 'rgba(251, 146, 60, 0.2)'
      : isC
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(245, 158, 11, 0.16)';
    g.beginPath();
    g.arc(cx, cy, 56, 0, Math.PI * 2);
    g.stroke();

    const drawPad = (px: number, py: number, fill: string, stroke: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.arc(px, py, 34, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = stroke;
      g.lineWidth = 1.5;
      g.stroke();
    };
    const layout = getArenaLayout(arenaId);
    const spawns = teamSize === 2 ? layout.spawns2v2 : layout.spawns1v1;
    spawns.forEach(([sx, sy], idx) => {
      const isBlue = teamSize === 2 ? idx < 2 : idx === 0;
      drawPad(
        sx,
        sy,
        isBlue ? 'rgba(56, 189, 248, 0.09)' : 'rgba(251, 113, 133, 0.09)',
        isBlue ? 'rgba(56, 189, 248, 0.24)' : 'rgba(251, 113, 133, 0.24)'
      );
    });

    g.strokeStyle = isB ? '#4c2c3c' : isC ? '#1f494f' : '#334155';
    g.lineWidth = 6;
    g.strokeRect(3, 3, CFG.W - 6, CFG.H - 6);
  }

  private drawWalls(g: CanvasRenderingContext2D, arenaId: ArenaId = 'arenaA'): void {
    const isB = arenaId === 'arenaB';
    const isC = arenaId === 'arenaC';
    const baseFill = isB ? '#38222c' : isC ? '#16353a' : '#283344';
    const faceFill = isB ? '#523240' : isC ? '#214d54' : '#3e4c63';
    const topBevel = isB ? '#a35d71' : isC ? '#2dd4bf' : '#64748b';
    const borderCol = isB ? '#1d1018' : isC ? '#0a1f22' : '#141c28';
    const rivetCol = isB ? '#fda4af' : isC ? '#5eead4' : '#94a3b8';

    for (const [x, y, w, h] of getArenaWalls(arenaId)) {
      g.fillStyle = 'rgba(0, 0, 0, 0.45)';
      g.fillRect(x + 5, y + 6, w, h);

      g.fillStyle = baseFill;
      g.fillRect(x, y, w, h);

      g.fillStyle = faceFill;
      g.fillRect(x + 2, y + 2, w - 4, h - 5);

      g.fillStyle = topBevel;
      g.fillRect(x + 3, y + 3, w - 6, 3);

      g.strokeStyle = borderCol;
      g.lineWidth = 1.5;
      g.strokeRect(x, y, w, h);

      g.fillStyle = rivetCol;
      const inset = 5;
      g.fillRect(x + inset, y + inset, 2, 2);
      g.fillRect(x + w - inset - 2, y + inset, 2, 2);
      g.fillRect(x + inset, y + h - inset - 2, 2, 2);
      g.fillRect(x + w - inset - 2, y + h - inset - 2, 2, 2);
    }
  }

  private drawCrates(g: CanvasRenderingContext2D, S: SimState): void {
    for (const c of S.crates) {
      const x = c.x - 14;
      const y = c.y - 14;

      g.fillStyle = 'rgba(0, 0, 0, 0.4)';
      g.fillRect(x + 3, y + 4, 28, 28);

      g.fillStyle = c.hp === 1 ? '#8a5526' : '#a86e33';
      g.fillRect(x, y, 28, 28);

      g.fillStyle = '#c48644';
      g.fillRect(x + 2, y + 2, 24, 5);

      g.strokeStyle = '#5a3614';
      g.lineWidth = 2;
      g.strokeRect(x, y, 28, 28);

      g.strokeStyle = '#6e4219';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + 3, y + 3);
      g.lineTo(x + 25, y + 25);
      g.moveTo(x + 25, y + 3);
      g.lineTo(x + 3, y + 25);
      g.stroke();

      g.fillStyle = '#475569';
      g.fillRect(x, y, 5, 5);
      g.fillRect(x + 23, y, 5, 5);
      g.fillRect(x, y + 23, 5, 5);
      g.fillRect(x + 23, y + 23, 5, 5);

      if (c.hp < 3) {
        g.strokeStyle = '#1f1206';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(c.x - 7, c.y - 6);
        g.lineTo(c.x - 1, c.y + 1);
        g.lineTo(c.x + 6, c.y - 3);
        if (c.hp === 1) {
          g.moveTo(c.x + 1, c.y + 1);
          g.lineTo(c.x + 8, c.y + 8);
        }
        g.stroke();

        for (let k = 0; k < 3; k++) {
          g.fillStyle = k < c.hp ? '#fbbf24' : 'rgba(0,0,0,0.5)';
          g.fillRect(c.x - 10 + k * 7, y - 6, 5, 3);
        }
      }
    }
  }

  private drawItems(g: CanvasRenderingContext2D, S: SimState): void {
    for (const it of S.items) {
      const bob = Math.sin(S.tick * 0.12 + it.id) * 2.5;
      const y = it.y + bob;
      const color =
        it.type === 'heal' ? '#10b981' : it.type === 'ult' ? '#f59e0b' : '#f43f5e';
      const glow =
        it.type === 'heal'
          ? 'rgba(16, 185, 129, 0.28)'
          : it.type === 'ult'
            ? 'rgba(245, 158, 11, 0.28)'
            : 'rgba(244, 63, 94, 0.28)';

      g.fillStyle = 'rgba(0, 0, 0, 0.35)';
      g.beginPath();
      g.ellipse(it.x, it.y + 9, 8, 4, 0, 0, Math.PI * 2);
      g.fill();

      const pulse = 12 + Math.sin(S.tick * 0.15 + it.id) * 2.5;
      g.fillStyle = glow;
      g.beginPath();
      g.arc(it.x, y, pulse, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = color;
      g.beginPath();
      g.arc(it.x, y, 9, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.stroke();

      g.fillStyle = '#090d14';
      g.font = 'bold 11px Outfit, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const sym = it.type === 'heal' ? '+' : it.type === 'ult' ? 'U' : '▲';
      g.fillText(sym, it.x, y + 0.5);
      g.textBaseline = 'alphabetic';
    }
  }

  private drawAimGuides(
    g: CanvasRenderingContext2D,
    S: SimState,
    localIdx: number,
    metrics: ViewportMetrics,
    input: InputController
  ): void {
    const me = S.players[localIdx];
    if (!me) return;
    const nearest = findNearestEnemy(S, localIdx, true);
    const pkn = S.packs[localIdx] ?? 0;
    const { ox, oy, sc } = metrics;

    const guides: Array<{
      b: 'atk' | 's1' | 's2' | 'ult' | 'dodge';
      m?: boolean;
      q?: { b: 'atk' | 's1' | 's2' | 'ult' | 'dodge'; x: number; y: number; sx: number; sy: number; r: number };
    }> = [];
    for (const q of input.ptrs.values()) {
      if (q.b === 'atk' || q.b === 'dodge' || input.isCancelActive(q)) continue;
      if (me.burrow > 0 && q.b !== 's1') continue;
      guides.push({ b: q.b, q });
    }

    for (const item of guides) {
      let a: [number, number] | null = null;
      if (item.m) {
        a = [(input.mouse.x - ox) / sc + this.cam.x - me.x, (input.mouse.y - oy) / sc + this.cam.y - me.y];
      } else if (item.q) {
        const sv = input.slideVector(item.q);
        a = sv ?? (nearest ? [nearest.player.x - me.x, nearest.player.y - me.y] : [me.fx, me.fy]);
      }
      if (!a) continue;
      const l = Math.hypot(a[0], a[1]) || 1;
      const ang = Math.atan2(a[1] / l, a[0] / l);
      const G =
        item.b === 's1' || item.b === 's2' || item.b === 'ult'
          ? GUIDE[pkn]?.[item.b]
          : undefined;
      if (!G) continue;

      const B = S.balance ?? DEFAULT_ARENA_BALANCE;
      g.save();
      g.translate(me.x, me.y);
      g.fillStyle = 'rgba(56, 189, 248, 0.16)';
      g.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      g.lineWidth = 1.8;

      if (pkn === 0 && item.b === 's1') {
        const ap = item.q ? input.slidePower(item.q) : 0.75;
        const dashLen = Math.round(B.pack0.s1MinFrames + ap * B.pack0.s1SpanFrames) * B.pack0.s1Spd;
        const width = B.pack0.s1HitRadius * 2 + 16;
        g.rotate(ang);
        g.fillRect(0, -width / 2, dashLen, width);
        g.strokeRect(0, -width / 2, dashLen, width);
        g.beginPath();
        g.arc(dashLen, 0, width / 2, -Math.PI / 2, Math.PI / 2);
        g.fill();
        g.stroke();
      } else if (pkn === 0 && item.b === 's2') {
        g.beginPath();
        g.arc(0, 0, B.pack0.s2Radius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 0 && item.b === 'ult') {
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, B.pack0.ultRange, ang - 1.57, ang + 1.57);
        g.closePath();
        g.fill();
        g.stroke();
      } else if (pkn === 1 && item.b === 's1') {
        const ap = item.q ? input.slidePower(item.q) : 0.75;
        const stepLen = Math.round(B.pack1.s1MinFrames + ap * B.pack1.s1SpanFrames) * B.pack1.s1Spd;
        const width = G.w ?? 34;
        g.rotate(ang);
        g.fillRect(0, -width / 2, stepLen, width);
        g.strokeRect(0, -width / 2, stepLen, width);
        g.beginPath();
        g.arc(stepLen, 0, width / 2, -Math.PI / 2, Math.PI / 2);
        g.fill();
        g.stroke();
      } else if (pkn === 1 && item.b === 's2') {
        const enemyDist = nearest?.dist;
        const minDist = B.pack1.s2MinDist;
        const span = Math.max(20, B.pack1.s2MaxDist - minDist);
        const ap = item.q ? input.slidePower(item.q, enemyDist, minDist, span) : 0.65;
        const dist = minDist + ap * span;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const tx = Math.max(24, Math.min(CFG.W - 24, me.x + ux * dist)) - me.x;
        const ty = Math.max(24, Math.min(CFG.H - 24, me.y + uy * dist)) - me.y;
        const blastR = B.pack1.s2Radius;

        g.setLineDash([6, 5]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(tx, ty);
        g.stroke();
        g.setLineDash([]);

        g.beginPath();
        g.arc(tx, ty, blastR, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 1 && item.b === 'ult') {
        g.rotate(ang);
        g.fillRect(0, -B.pack1.ultWidth / 2, B.pack1.ultRange, B.pack1.ultWidth);
        g.strokeRect(0, -B.pack1.ultWidth / 2, B.pack1.ultRange, B.pack1.ultWidth);
      } else if (pkn === 2 && item.b === 's1') {
        const shotLen = B.pack2.s1Spd * B.pack2.s1Life;
        const shotW = B.pack2.s1Radius * 2;
        g.rotate(ang);
        g.fillRect(0, -shotW / 2, shotLen, shotW);
        g.strokeRect(0, -shotW / 2, shotLen, shotW);
      } else if (pkn === 2 && item.b === 's2') {
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, B.pack2.s2Radius, ang - 1.02, ang + 1.02);
        g.closePath();
        g.fill();
        g.stroke();
      } else if (pkn === 3 && item.b === 's1') {
        if (me.burrow > 0) {
          g.fillStyle = 'rgba(245, 158, 11, 0.2)';
          g.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          g.beginPath();
          g.arc(0, 0, B.pack3.s1ExitRadius, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        } else {
          g.fillStyle = 'rgba(217, 119, 6, 0.18)';
          g.strokeStyle = 'rgba(217, 119, 6, 0.8)';
          g.beginPath();
          g.arc(0, 0, 26, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      } else if (pkn === 3 && item.b === 's2') {
        const off = B.pack3.s2Offset;
        const sx = Math.max(CFG.R, Math.min(CFG.W - CFG.R, me.x + Math.cos(ang) * off)) - me.x;
        const sy = Math.max(CFG.R, Math.min(CFG.H - CFG.R, me.y + Math.sin(ang) * off)) - me.y;
        g.fillStyle = 'rgba(217, 119, 6, 0.2)';
        g.strokeStyle = 'rgba(245, 158, 11, 0.85)';
        g.setLineDash([5, 4]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(sx, sy);
        g.stroke();
        g.setLineDash([]);
        g.beginPath();
        g.arc(sx, sy, B.pack3.s2Radius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 3 && item.b === 'ult') {
        g.fillStyle = 'rgba(245, 158, 11, 0.18)';
        g.strokeStyle = 'rgba(251, 191, 36, 0.85)';
        g.beginPath();
        g.arc(0, 0, B.pack3.ultRadius + CFG.R, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 4 && item.b === 's1') {
        if (me.satC > 0) {
          const shotLen = B.pack4.s1ShotSpd * B.pack4.s1ShotLife;
          const shotW = B.pack4.s1ShotRadius * 2;
          g.save();
          g.rotate(ang);
          g.fillStyle = 'rgba(167, 139, 250, 0.2)';
          g.strokeStyle = 'rgba(196, 181, 253, 0.9)';
          g.setLineDash([6, 4]);
          g.fillRect(0, -shotW / 2, shotLen, shotW);
          g.strokeRect(0, -shotW / 2, shotLen, shotW);
          g.setLineDash([]);
          g.restore();
        } else {
          g.fillStyle = 'rgba(139, 92, 246, 0.14)';
          g.strokeStyle = 'rgba(167, 139, 250, 0.85)';
          g.beginPath();
          g.arc(0, 0, B.pack4.s1OrbitRadius, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          for (let k = 0; k < 3; k++) {
            const aOrb = ang + (k * Math.PI * 2) / 3;
            g.fillStyle = '#c4b5fd';
            g.beginPath();
            g.arc(
              Math.cos(aOrb) * B.pack4.s1OrbitRadius,
              Math.sin(aOrb) * B.pack4.s1OrbitRadius,
              4.5,
              0,
              Math.PI * 2
            );
            g.fill();
          }
        }
      } else if (pkn === 4 && item.b === 's2') {
        g.fillStyle = 'rgba(167, 139, 250, 0.18)';
        g.strokeStyle = 'rgba(196, 181, 253, 0.88)';
        g.beginPath();
        g.arc(0, 0, CFG.R + 20, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 4 && item.b === 'ult') {
        const enemyDist = nearest?.dist;
        const minDist = B.pack4.ultMinDist;
        const span = Math.max(20, B.pack4.ultMaxDist - minDist);
        const ap = item.q ? input.slidePower(item.q, enemyDist, minDist, span) : 0.65;
        const dist = minDist + ap * span;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const tx = Math.max(24, Math.min(CFG.W - 24, me.x + ux * dist)) - me.x;
        const ty = Math.max(24, Math.min(CFG.H - 24, me.y + uy * dist)) - me.y;

        g.strokeStyle = 'rgba(167, 139, 250, 0.78)';
        g.setLineDash([6, 5]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(tx, ty);
        g.stroke();
        g.setLineDash([]);

        g.fillStyle = 'rgba(124, 58, 237, 0.12)';
        g.strokeStyle = 'rgba(167, 139, 250, 0.62)';
        g.beginPath();
        g.arc(tx, ty, B.pack4.ultPullRadius, 0, Math.PI * 2);
        g.fill();
        g.stroke();

        g.fillStyle = 'rgba(2, 4, 8, 0.72)';
        g.strokeStyle = '#e2e8f0';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(tx, ty, B.pack4.ultCoreRadius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 5 && item.b === 's1') {
        const isOv = (me.ovT ?? 0) > 0;
        const maxLen = B.pack5.s1Range * (isOv ? B.pack5.ultS1RangeMul : 1);
        const len = isOv
          ? maxLen
          : raycastWalls(me.x, me.y, Math.cos(ang), Math.sin(ang), maxLen, getArenaWalls(S.rules?.arenaId));
        const w = B.pack5.s1Width * (isOv ? B.pack5.ultS1WidthMul : 1);
        g.save();
        g.rotate(ang);
        g.fillStyle = isOv ? 'rgba(250, 204, 21, 0.24)' : 'rgba(234, 179, 8, 0.16)';
        g.strokeStyle = isOv ? 'rgba(254, 240, 138, 0.95)' : 'rgba(250, 204, 21, 0.85)';
        g.fillRect(0, -w / 2, len, w);
        g.strokeRect(0, -w / 2, len, w);
        // Zigzag centerline preview
        g.beginPath();
        g.strokeStyle = 'rgba(254, 249, 195, 0.75)';
        g.lineWidth = isOv ? 2.4 : 1.6;
        const steps = 8;
        g.moveTo(0, 0);
        for (let k = 1; k < steps; k++) {
          g.lineTo((len * k) / steps, (k % 2 === 0 ? -1 : 1) * (w * 0.28));
        }
        g.lineTo(len, 0);
        g.stroke();
        g.restore();
      } else if (pkn === 5 && item.b === 's2') {
        g.fillStyle = 'rgba(250, 204, 21, 0.16)';
        g.strokeStyle = 'rgba(253, 224, 71, 0.88)';
        g.beginPath();
        g.arc(0, 0, CFG.R + 18, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 5 && item.b === 'ult') {
        g.fillStyle = 'rgba(250, 204, 21, 0.2)';
        g.strokeStyle = 'rgba(254, 240, 138, 0.95)';
        g.beginPath();
        g.arc(0, 0, CFG.R + 26, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 6 && item.b === 's1') {
        const len = B.pack6.s1Spd * B.pack6.s1Life;
        const count = Math.max(1, Math.round(B.pack6.s1Count));
        const spread = B.pack6.s1Spread;
        const halfW = Math.max(4, B.pack6.s1Radius);
        g.fillStyle = 'rgba(103, 232, 249, 0.16)';
        g.strokeStyle = 'rgba(165, 243, 252, 0.85)';
        for (let k = 0; k < count; k++) {
          const off = count === 1 ? 0 : (k - (count - 1) / 2) * spread;
          g.save();
          g.rotate(ang + off);
          g.fillRect(0, -halfW, len, halfW * 2);
          g.strokeRect(0, -halfW, len, halfW * 2);
          g.restore();
        }
      } else if (pkn === 6 && item.b === 's2') {
        g.fillStyle = 'rgba(34, 211, 238, 0.16)';
        g.strokeStyle = 'rgba(165, 243, 252, 0.88)';
        g.beginPath();
        g.arc(0, 0, B.pack6.s2PulseRadius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 6 && item.b === 'ult') {
        const enemyDist = nearest?.dist;
        const minDist = B.pack6.ultMinDist;
        const span = Math.max(20, B.pack6.ultMaxDist - minDist);
        const ap = item.q ? input.slidePower(item.q, enemyDist, minDist, span) : 0.65;
        const dist = minDist + ap * span;
        const tx = Math.max(24, Math.min(CFG.W - 24, me.x + Math.cos(ang) * dist)) - me.x;
        const ty = Math.max(24, Math.min(CFG.H - 24, me.y + Math.sin(ang) * dist)) - me.y;
        g.strokeStyle = 'rgba(103, 232, 249, 0.82)';
        g.setLineDash([6, 5]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(tx, ty);
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = 'rgba(8, 145, 178, 0.2)';
        g.strokeStyle = 'rgba(165, 243, 252, 0.85)';
        g.beginPath();
        g.arc(tx, ty, B.pack6.ultRadius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (pkn === 7 && item.b === 's1') {
        const len = B.pack7.s1Spd * B.pack7.s1Life * 0.7;
        const w = B.pack7.s1Radius * 2;
        g.rotate(ang);
        g.fillStyle = 'rgba(16, 185, 129, 0.22)';
        g.strokeStyle = 'rgba(252, 211, 77, 0.8)';
        g.fillRect(0, -w / 2, len, w);
        g.strokeRect(0, -w / 2, len, w);
      } else if (pkn === 7 && item.b === 's2') {
        const mx = Math.max(24, Math.min(CFG.W - 24, me.x + Math.cos(ang) * B.pack7.s2Offset)) - me.x;
        const my = Math.max(24, Math.min(CFG.H - 24, me.y + Math.sin(ang) * B.pack7.s2Offset)) - me.y;
        g.fillStyle = 'rgba(16, 185, 129, 0.22)';
        g.strokeStyle = 'rgba(252, 211, 77, 0.82)';
        g.beginPath();
        g.arc(mx, my, B.pack7.s2BlastRadius, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.beginPath();
        g.arc(mx, my, B.pack7.s2TrigRadius, 0, Math.PI * 2);
        g.stroke();
      } else if (pkn === 7 && item.b === 'ult') {
        const enemyDist = nearest?.dist;
        const minDist = B.pack7.ultMinDist;
        const span = Math.max(20, B.pack7.ultMaxDist - minDist);
        const ap = item.q ? input.slidePower(item.q, enemyDist, minDist, span) : 0.65;
        const dist = minDist + ap * span;
        const tx = Math.max(28, Math.min(CFG.W - 28, me.x + Math.cos(ang) * dist)) - me.x;
        const ty = Math.max(28, Math.min(CFG.H - 28, me.y + Math.sin(ang) * dist)) - me.y;
        g.strokeStyle = 'rgba(52, 211, 153, 0.82)';
        g.setLineDash([6, 5]);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(tx, ty);
        g.stroke();
        g.fillStyle = 'rgba(5, 150, 105, 0.1)';
        g.strokeStyle = 'rgba(252, 211, 77, 0.55)';
        g.beginPath();
        g.arc(tx, ty, B.pack7.ultRange, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.setLineDash([]);
        g.fillStyle = 'rgba(52, 211, 153, 0.55)';
        g.strokeStyle = '#fef3c7';
        g.beginPath();
        g.arc(tx, ty, 14, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (G.c) {
        g.beginPath();
        g.arc(0, 0, G.c, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else if (G.a && G.r) {
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, G.r, ang - G.a, ang + G.a);
        g.closePath();
        g.fill();
        g.stroke();
      } else if (G.len && G.w) {
        g.rotate(ang);
        g.fillRect(0, -G.w / 2, G.len, G.w);
        g.strokeRect(0, -G.w / 2, G.len, G.w);
      }
      g.restore();
    }
  }

  private drawDecoys(
    g: CanvasRenderingContext2D,
    S: SimState,
    localIdx: number
  ): void {
    const me = localIdx >= 0 ? S.players[localIdx] : undefined;
    const wallVision = (S.rules ?? DEFAULT_ROOM_SETTINGS).wallVision;
    const walls = getArenaWalls(S.rules?.arenaId);
    const endPhase = S.phase === 'roundEnd' || S.phase === 'matchEnd';
    for (const d of S.decoys) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, d.o);
      if (!isFriendly && localIdx >= 0 && !wallVision && !endPhase && me && !hasLineOfSight(me.x, me.y, d.x, d.y, walls)) {
        continue;
      }
      const teamCol = this.getPlayerColor(S, localIdx, d.o);
      g.save();
      g.globalAlpha = 0.62;
      const ang = Math.atan2(d.vy, d.vx);
      g.translate(d.x, d.y);
      g.rotate(ang);
      this.drawFighterSprite(g, 2, teamCol, 0, 0, false, S.tick);
      g.restore();
    }
  }

  private drawUltEffects(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const B = S.balance ?? DEFAULT_ARENA_BALANCE;
    for (let i = 0; i < S.players.length; i++) {
      const p = S.players[i];
      if (!p || p.hp <= 0) continue;
      const isFriendly = this.isFriendlyOwner(S, localIdx, i);
      if (p.ultT > 0 && p.ultK === 1) {
        const beamRange = B.pack1.ultRange;
        const beamWidth = B.pack1.ultWidth;
        g.save();
        g.strokeStyle = isFriendly ? 'rgba(56, 189, 248, 0.45)' : 'rgba(251, 113, 133, 0.45)';
        g.lineWidth = beamWidth + 4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + p.ux * beamRange, p.y + p.uy * beamRange);
        g.stroke();

        g.strokeStyle = '#e0f2fe';
        g.lineWidth = Math.max(6, beamWidth * 0.28 + Math.sin(S.tick * 0.8) * 3);
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x + p.ux * beamRange, p.y + p.uy * beamRange);
        g.stroke();
        g.restore();
      }
      if (p.ultT > 0 && p.ultK === 0) {
        const a = Math.atan2(p.uy, p.ux);
        g.fillStyle = isFriendly ? 'rgba(56, 189, 248, 0.22)' : 'rgba(244, 63, 94, 0.24)';
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.arc(p.x, p.y, B.pack0.ultRange + 2, a - 1.57, a + 1.57);
        g.closePath();
        g.fill();
        g.strokeStyle = isFriendly ? 'rgba(56, 189, 248, 0.72)' : 'rgba(251, 113, 133, 0.72)';
        g.lineWidth = 2.5;
        g.stroke();
      }
      if (p.ultT > 0 && p.ultK === 3) {
        const r = B.pack3.ultRadius;
        g.save();
        g.translate(p.x, p.y);
        g.fillStyle = 'rgba(217, 119, 6, 0.16)';
        g.beginPath();
        g.arc(0, 0, r + 4, 0, Math.PI * 2);
        g.fill();

        g.strokeStyle = '#fbbf24';
        g.lineWidth = 2.5;
        g.stroke();

        g.rotate(S.tick * 0.55);
        for (let b = 0; b < 4; b++) {
          g.rotate(Math.PI / 2);
          g.fillStyle = b % 2 === 0 ? '#d97706' : '#fef3c7';
          g.beginPath();
          g.moveTo(CFG.R - 2, -6);
          g.lineTo(r + 5, 0);
          g.lineTo(CFG.R - 2, 6);
          g.closePath();
          g.fill();
        }
        g.restore();
      }
    }
  }

  private drawTrails(g: CanvasRenderingContext2D): void {
    this.trails = this.trails.filter((tr) => {
      tr.life--;
      g.globalAlpha = (tr.life / tr.maxLife) * 0.3;
      g.fillStyle = tr.c;
      g.beginPath();
      g.arc(tr.x, tr.y, tr.r * (tr.life / tr.maxLife), 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      return tr.life > 0;
    });
  }

  private drawFighterSprite(
    g: CanvasRenderingContext2D,
    packId: number,
    teamCol: string,
    atkT: number,
    atkSide: number,
    boosted: boolean,
    tick: number
  ): void {
    const pk = PACKS[packId] ?? PACKS[0];
    const punchReach = atkT > 0 ? Math.sin((atkT / 10) * Math.PI) * 11 : 0;
    const leftExtend = atkT > 0 && atkSide === 0 ? punchReach : 0;
    const rightExtend = atkT > 0 && atkSide === 1 ? punchReach : 0;

    if (boosted) {
      g.strokeStyle = '#fbbf24';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(0, 0, CFG.R + 5 + Math.sin(tick * 0.25) * 1.5, 0, Math.PI * 2);
      g.stroke();
    }

    g.strokeStyle = teamCol;
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(0, 0, CFG.R + 2, 0, Math.PI * 2);
    g.stroke();

    if (packId === 0) {
      g.strokeStyle = '#fb7185';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(-10, -4);
      g.lineTo(-20 - Math.sin(tick * 0.2) * 2, -9);
      g.moveTo(-10, 4);
      g.lineTo(-19 + Math.sin(tick * 0.2) * 2, 8);
      g.stroke();

      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.8;
      g.stroke();

      g.fillStyle = '#fef08a';
      g.beginPath();
      g.arc(4, 0, 4, 0, Math.PI * 2);
      g.fill();

      const drawFist = (yOff: number, ext: number) => {
        g.fillStyle = '#ffe4c4';
        g.beginPath();
        g.arc(10 + ext, yOff, 6.5, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#fb7185';
        g.lineWidth = 2;
        g.stroke();
      };
      drawFist(-11, leftExtend);
      drawFist(11, rightExtend);
    } else if (packId === 1) {
      g.fillStyle = '#1e3a8a';
      g.beginPath();
      g.moveTo(-6, -15);
      g.lineTo(4, -10);
      g.lineTo(4, 10);
      g.lineTo(-6, 15);
      g.closePath();
      g.fill();

      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#e0f2fe';
      g.lineWidth = 1.8;
      g.stroke();

      g.fillStyle = '#38bdf8';
      g.fillRect(4, -7, 6, 14);

      g.fillStyle = '#bae6fd';
      g.beginPath();
      g.arc(11 + leftExtend, -10, 5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#38bdf8';
      g.beginPath();
      g.arc(12 + rightExtend, 10, 6, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.stroke();
    } else if (packId === 2) {
      g.save();
      g.rotate(tick * 0.05);
      g.strokeStyle = 'rgba(192, 132, 252, 0.55)';
      g.lineWidth = 1.5;
      g.setLineDash([4, 4]);
      g.beginPath();
      g.arc(0, 0, CFG.R + 6, 0, Math.PI * 2);
      g.stroke();
      g.restore();

      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#f3e8ff';
      g.lineWidth = 1.8;
      g.stroke();

      g.fillStyle = '#581c87';
      g.beginPath();
      g.moveTo(-14, -7);
      g.lineTo(6, 0);
      g.lineTo(-14, 7);
      g.closePath();
      g.fill();

      g.fillStyle = '#d8b4fe';
      g.beginPath();
      g.arc(12 + leftExtend, -11, 5.2, 0, Math.PI * 2);
      g.arc(12 + rightExtend, 11, 5.2, 0, Math.PI * 2);
      g.fill();
    } else if (packId === 4) {
      // Tilted cosmic planetary ring
      g.save();
      g.rotate(-0.42);
      g.strokeStyle = 'rgba(167, 139, 250, 0.72)';
      g.lineWidth = 2.4;
      g.beginPath();
      g.ellipse(0, 0, CFG.R + 7, CFG.R * 0.44, 0, Math.PI * 0.08, Math.PI * 0.92);
      g.stroke();
      g.restore();

      // Black base planetoid body
      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#e2e8f0';
      g.lineWidth = 1.7;
      g.stroke();

      // Inner event horizon crescent & golden singularity core
      g.strokeStyle = '#a78bfa';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, CFG.R - 4.5, -Math.PI * 0.75, Math.PI * 0.75);
      g.stroke();

      g.fillStyle = '#c4b5fd';
      g.beginPath();
      g.arc(3.5, 0, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fde68a';
      g.beginPath();
      g.arc(4.2, 0, 2, 0, Math.PI * 2);
      g.fill();

      // Front tilted ring arc
      g.save();
      g.rotate(-0.42);
      g.strokeStyle = '#c4b5fd';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(0, 0, CFG.R + 7, CFG.R * 0.44, 0, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
      g.restore();

      // Obsidian gauntlets
      const drawOrbFist = (yOff: number, ext: number) => {
        g.fillStyle = '#090d14';
        g.beginPath();
        g.arc(10 + ext, yOff, 5.4, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#a78bfa';
        g.lineWidth = 1.8;
        g.stroke();
      };
      drawOrbFist(-10.5, leftExtend);
      drawOrbFist(10.5, rightExtend);
    } else if (packId === 5) {
      // Electric static ring behind fighter
      g.save();
      g.rotate(tick * 0.16);
      g.strokeStyle = 'rgba(253, 224, 71, 0.75)';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a0 = (k * Math.PI * 2) / 6;
        const aMid = a0 + 0.22;
        g.moveTo(Math.cos(a0) * (CFG.R + 3), Math.sin(a0) * (CFG.R + 3));
        g.lineTo(Math.cos(aMid) * (CFG.R + 8.5), Math.sin(aMid) * (CFG.R + 8.5));
        g.lineTo(Math.cos(a0 + 0.44) * (CFG.R + 3), Math.sin(a0 + 0.44) * (CFG.R + 3));
      }
      g.stroke();
      g.restore();

      // Yellow base body
      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fef9c3';
      g.lineWidth = 2;
      g.stroke();

      // Dark contrast lightning visor & bolt emblem
      g.fillStyle = '#422006';
      g.beginPath();
      g.moveTo(-6, -7);
      g.lineTo(5, 0);
      g.lineTo(-6, 7);
      g.closePath();
      g.fill();
      g.fillStyle = '#fef08a';
      g.beginPath();
      g.moveTo(2, -7);
      g.lineTo(-2, -1);
      g.lineTo(3, -1);
      g.lineTo(-2, 7);
      g.lineTo(6, -1);
      g.lineTo(1, -1);
      g.closePath();
      g.fill();

      // Spark gauntlets
      const drawSparkFist = (yOff: number, ext: number) => {
        g.fillStyle = '#facc15';
        g.beginPath();
        g.arc(11 + ext, yOff, 5.2, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#fefce8';
        g.lineWidth = 1.6;
        g.stroke();
      };
      drawSparkFist(-10.5, leftExtend);
      drawSparkFist(10.5, rightExtend);
    } else if (packId === 6) {
      // Rotating hexagonal frost halo behind fighter
      g.save();
      g.rotate(tick * 0.045);
      g.strokeStyle = 'rgba(103, 232, 249, 0.65)';
      g.lineWidth = 1.6;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI * 2) / 6;
        const r = CFG.R + 6.5;
        if (k === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      g.closePath();
      g.stroke();
      g.restore();

      // Cryo knight body
      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#cffafe';
      g.lineWidth = 2;
      g.stroke();

      // Diamond ice crest visor
      g.fillStyle = '#164e63';
      g.beginPath();
      g.moveTo(0, -10);
      g.lineTo(8, 0);
      g.lineTo(0, 10);
      g.lineTo(-8, 0);
      g.closePath();
      g.fill();
      g.fillStyle = '#ecfeff';
      g.beginPath();
      g.moveTo(3, -5);
      g.lineTo(8.5, 0);
      g.lineTo(3, 5);
      g.lineTo(-1, 0);
      g.closePath();
      g.fill();

      // Left crystal lance + right ice buckler
      g.fillStyle = '#67e8f9';
      g.beginPath();
      g.moveTo(8 + leftExtend, -14.5);
      g.lineTo(22 + leftExtend, -10);
      g.lineTo(8 + leftExtend, -5.5);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ecfeff';
      g.lineWidth = 1.4;
      g.stroke();

      g.fillStyle = '#a5f3fc';
      g.beginPath();
      g.moveTo(8 + rightExtend, 5.5);
      g.lineTo(15 + rightExtend, 4.5);
      g.lineTo(18 + rightExtend, 10.5);
      g.lineTo(15 + rightExtend, 16);
      g.lineTo(8 + rightExtend, 14.5);
      g.closePath();
      g.fill();
      g.strokeStyle = '#ecfeff';
      g.lineWidth = 1.4;
      g.stroke();
    } else if (packId === 7) {
      // Rotating brass gear halo behind fighter
      g.save();
      g.rotate(tick * 0.04);
      g.strokeStyle = 'rgba(252, 211, 77, 0.72)';
      g.lineWidth = 4;
      g.setLineDash([6, 5]);
      g.beginPath();
      g.arc(0, 0, CFG.R + 5.5, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.restore();

      // Emerald engineer body
      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#d1fae5';
      g.lineWidth = 2;
      g.stroke();

      // Clockwork visor & brass lens
      g.fillStyle = '#064e3b';
      g.beginPath();
      g.roundRect(-6, -8, 15, 16, 4);
      g.fill();
      g.strokeStyle = '#fcd34d';
      g.lineWidth = 1.4;
      g.stroke();
      g.fillStyle = '#fcd34d';
      g.beginPath();
      g.arc(4, 0, 4.2, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ecfdf5';
      g.beginPath();
      g.arc(5.2, 0, 1.8, 0, Math.PI * 2);
      g.fill();

      // Left gear-blaster & right brass gauntlet
      g.fillStyle = '#34d399';
      g.strokeStyle = '#fcd34d';
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect(7 + leftExtend, -15, 13, 8, 2);
      g.fill();
      g.stroke();

      g.fillStyle = '#fcd34d';
      g.beginPath();
      g.arc(13 + rightExtend, 10.5, 6.2, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#ecfdf5';
      g.lineWidth = 1.4;
      g.stroke();
    } else {
      g.fillStyle = '#451a03';
      g.beginPath();
      g.arc(-4, 0, CFG.R + 1, Math.PI * 0.55, Math.PI * 1.45);
      g.closePath();
      g.fill();

      g.fillStyle = pk.c;
      g.beginPath();
      g.arc(0, 0, CFG.R - 1, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fde68a';
      g.lineWidth = 1.8;
      g.stroke();

      // Visor / earth armor ridge
      g.fillStyle = '#fef3c7';
      g.fillRect(3, -6, 6, 12);
      g.fillStyle = '#78350f';
      g.fillRect(-7, -7, 7, 14);

      // Drill claw gauntlets
      const drawClaw = (yOff: number, ext: number) => {
        g.fillStyle = '#d97706';
        g.beginPath();
        g.moveTo(8 + ext, yOff - 5.5);
        g.lineTo(20 + ext, yOff);
        g.lineTo(8 + ext, yOff + 5.5);
        g.closePath();
        g.fill();
        g.strokeStyle = '#fef3c7';
        g.lineWidth = 1.4;
        g.stroke();
      };
      drawClaw(-10, leftExtend);
      drawClaw(10, rightExtend);
    }
  }

  private drawPlayers(
    g: CanvasRenderingContext2D,
    S: SimState,
    localIdx: number,
    playerNames: string[]
  ): void {
    const hpMul = (S.rules ?? DEFAULT_ROOM_SETTINGS).hpMul;
    const maxHp = Math.max(1, Math.round((S.balance ?? DEFAULT_ARENA_BALANCE).common.hp * hpMul));
    const ts = getTeamSize(S);
    const isSpectator = localIdx < 0;

    S.players.forEach((p: PlayerState, i: number) => {
      if (!p) return;
      if (S.inactiveSlots?.includes(i)) return;
      if (!this.isTargetVisible(S, localIdx, i)) return;

      const teamCol = this.getPlayerColor(S, localIdx, i);
      if (p.hp <= 0) {
        g.save();
        g.globalAlpha = 0.45;
        g.strokeStyle = teamCol;
        g.lineWidth = 1.8;
        g.setLineDash([4, 3]);
        g.beginPath();
        g.arc(p.x, p.y, CFG.R, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.font = 'bold 10px "JetBrains Mono", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = teamCol;
        g.fillText('KO', p.x, p.y);
        g.textBaseline = 'alphabetic';
        g.restore();
        return;
      }

      const isSpinningUlt = p.ultT > 0 && p.ultK === 3;
      const ang = isSpinningUlt ? S.tick * 0.65 : Math.atan2(p.fy, p.fx);
      const isFriendly = this.isFriendlyOwner(S, localIdx, i);
      const isTeammate = !isSpectator && i !== localIdx && !isEnemyIndex(localIdx, i, ts);

      if (p.burrow > 0) {
        g.save();
        g.translate(p.x, p.y);
        const ripple = CFG.R + 4 + Math.sin(S.tick * 0.3) * 2;
        g.strokeStyle = teamCol;
        g.lineWidth = 2;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.arc(0, 0, ripple, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);

        g.fillStyle = 'rgba(120, 53, 15, 0.88)';
        g.beginPath();
        g.ellipse(0, 2, CFG.R + 2, CFG.R * 0.72, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#d97706';
        g.lineWidth = 2;
        g.stroke();

        g.globalAlpha = 0.36;
        g.rotate(ang);
        this.drawFighterSprite(g, S.packs[i] ?? 3, teamCol, p.atkT, p.atkSide, p.boost > 0, S.tick);
        g.restore();
      } else {
        g.fillStyle = 'rgba(0, 0, 0, 0.42)';
        g.beginPath();
        g.ellipse(p.x, p.y + 11, CFG.R, CFG.R * 0.55, 0, 0, Math.PI * 2);
        g.fill();

        g.save();
        if (!isSpinningUlt && (p.dodge > 0 || p.inv > 0)) {
          g.globalAlpha = 0.45;
        }
        g.translate(p.x, p.y);
        if (p.swing > 0) {
          g.save();
          g.rotate(S.tick * 0.22);
          g.strokeStyle = 'rgba(167, 139, 250, 0.85)';
          g.lineWidth = 2;
          g.beginPath();
          g.arc(0, 0, CFG.R + 8, 0, Math.PI * 0.75);
          g.stroke();
          g.beginPath();
          g.arc(0, 0, CFG.R + 8, Math.PI, Math.PI * 1.75);
          g.stroke();
          g.restore();
        }
        if ((p.ovT ?? 0) > 0 || (p.dcOn ?? 0) > 0) {
          const isOv = (p.ovT ?? 0) > 0;
          g.save();
          g.rotate(S.tick * (isOv ? 0.42 : 0.28));
          g.strokeStyle = isOv ? '#fef08a' : 'rgba(250, 204, 21, 0.9)';
          g.lineWidth = isOv ? 2.6 : 1.8;
          const bolts = isOv ? 6 : 4;
          const br = CFG.R + (isOv ? 11 : 7);
          for (let k = 0; k < bolts; k++) {
            const ba = (k * Math.PI * 2) / bolts;
            g.beginPath();
            g.moveTo(Math.cos(ba) * (br - 3), Math.sin(ba) * (br - 3));
            g.lineTo(Math.cos(ba + 0.18) * (br + 4), Math.sin(ba + 0.18) * (br + 4));
            g.lineTo(Math.cos(ba + 0.34) * (br - 2), Math.sin(ba + 0.34) * (br - 2));
            g.stroke();
          }
          g.restore();
        }
        if ((p.iceShieldT ?? 0) > 0) {
          g.save();
          g.rotate(-S.tick * 0.08);
          const sr = CFG.R + 9 + Math.sin(S.tick * 0.25) * 1.2;
          g.fillStyle = 'rgba(34, 211, 238, 0.16)';
          g.strokeStyle = 'rgba(165, 243, 252, 0.92)';
          g.lineWidth = 2.4;
          g.beginPath();
          for (let k = 0; k < 6; k++) {
            const ha = (k * Math.PI * 2) / 6;
            if (k === 0) g.moveTo(Math.cos(ha) * sr, Math.sin(ha) * sr);
            else g.lineTo(Math.cos(ha) * sr, Math.sin(ha) * sr);
          }
          g.closePath();
          g.fill();
          g.stroke();
          g.restore();
        }
        if ((p.slow ?? 0) > 0) {
          g.save();
          g.strokeStyle = 'rgba(103, 232, 249, 0.85)';
          g.lineWidth = 1.8;
          g.setLineDash([3, 3]);
          g.beginPath();
          g.arc(0, 0, CFG.R + 5, 0, Math.PI * 2);
          g.stroke();
          g.setLineDash([]);
          g.restore();
        }
        g.rotate(ang);
        this.drawFighterSprite(g, S.packs[i] ?? 0, teamCol, p.atkT, p.atkSide, p.boost > 0, S.tick);
        g.restore();
      }

      if (p.satC > 0) {
        const orbR = (S.balance ?? DEFAULT_ARENA_BALANCE).pack4.s1OrbitRadius;
        g.save();
        g.strokeStyle = isFriendly ? 'rgba(167, 139, 250, 0.24)' : 'rgba(251, 113, 133, 0.24)';
        g.lineWidth = 1.2;
        g.setLineDash([4, 5]);
        g.beginPath();
        g.arc(p.x, p.y, orbR, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
        g.restore();
      }

      const bw = 34;
      const bx = p.x - bw / 2;
      const by = p.y - 29;
      g.fillStyle = 'rgba(9, 13, 20, 0.85)';
      g.fillRect(bx - 1, by - 1, bw + 2, 6);
      g.fillStyle = teamCol;
      g.fillRect(bx, by, bw * Math.max(0, Math.min(1, p.hp / maxHp)), 4);

      if ((S.packs[i] ?? 0) === 5) {
        const eRatio = (p.ovT ?? 0) > 0 ? 1 : Math.max(0, Math.min(1, (p.elec ?? 100) / 100));
        const ey = p.y + CFG.R + 7;
        g.fillStyle = 'rgba(9, 13, 20, 0.88)';
        g.fillRect(bx - 1, ey - 1, bw + 2, 6);
        g.fillStyle = (p.ovT ?? 0) > 0 ? '#fef08a' : (p.dcOn ?? 0) > 0 ? '#fde047' : '#eab308';
        g.fillRect(bx, ey, bw * eRatio, 4);
      }

      const tags: string[] = [];
      if (p.burrow > 0) tags.push('潜伏');
      if (isSpinningUlt) tags.push('無敵');
      if (p.swing > 0) tags.push('加速');
      if ((p.ovT ?? 0) > 0) tags.push('OV');
      else if ((p.dcOn ?? 0) > 0) tags.push('放電');
      if ((p.iceShieldT ?? 0) > 0) tags.push('氷盾');
      if ((p.slow ?? 0) > 0) tags.push('減速');
      if (p.dot > 0) tags.push('毒');
      if (p.boost > 0) tags.push('強化');
      const baseName = playerNames[i] ?? `P${i + 1}`;
      const label = (isTeammate ? `[味方] ${baseName}` : baseName) + (tags.length ? ` [${tags.join('/')}]` : '');
      g.font = 'bold 10px "Noto Sans JP", sans-serif';
      g.textAlign = 'center';
      g.fillStyle = 'rgba(0, 0, 0, 0.75)';
      g.fillText(label, p.x + 1, by - 4);
      g.fillStyle = isTeammate ? '#99f6e4' : isFriendly ? '#e0f2fe' : '#ffe4e6';
      g.fillText(label, p.x, by - 5);
    });
  }

  private drawSatellites(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const B = S.balance ?? DEFAULT_ARENA_BALANCE;
    const orbR = B.pack4.s1OrbitRadius;
    const satR = B.pack4.s1ShotRadius;
    for (let i = 0; i < S.players.length; i++) {
      const p = S.players[i];
      if (!p || p.hp <= 0 || p.satC <= 0) continue;
      if (S.inactiveSlots?.includes(i)) continue;
      if (!this.isTargetVisible(S, localIdx, i)) continue;
      const isFriendly = this.isFriendlyOwner(S, localIdx, i);
      const ringCol = isFriendly ? '#a78bfa' : '#fb7185';
      for (let k = 0; k < p.satC; k++) {
        const sa = p.satA + (k * Math.PI * 2) / 3;
        const sx = p.x + Math.cos(sa) * orbR;
        const sy = p.y + Math.sin(sa) * orbR;

        g.save();
        g.translate(sx, sy);
        g.fillStyle = isFriendly ? 'rgba(139, 92, 246, 0.24)' : 'rgba(244, 63, 94, 0.24)';
        g.beginPath();
        g.arc(0, 0, satR * 1.45, 0, Math.PI * 2);
        g.fill();

        g.rotate(S.tick * 0.14 + k);
        g.strokeStyle = isFriendly ? 'rgba(196, 181, 253, 0.72)' : 'rgba(253, 164, 175, 0.72)';
        g.lineWidth = 1.4;
        g.setLineDash([3, 3]);
        g.beginPath();
        g.arc(0, 0, satR + 3, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);

        g.fillStyle = '#090d14';
        g.beginPath();
        g.arc(0, 0, satR, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = ringCol;
        g.lineWidth = 2;
        g.stroke();

        g.fillStyle = '#e0e7ff';
        g.beginPath();
        g.arc(0, 0, Math.max(2.2, satR * 0.34), 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }

  private drawBlackHoles(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const list = S.blackHoles ?? [];
    for (const bh of list) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, bh.o);
      const fadeIn = Math.min(1, (bh.t + 1) / 8);
      const fadeOut = Math.min(1, Math.max(0, (bh.maxT - bh.t) / 10));
      const scale = Math.max(0.25, Math.min(fadeIn, fadeOut));
      const pullR = bh.pullR * scale;
      const coreR = bh.coreR * scale;

      g.save();
      g.translate(bh.x, bh.y);

      const grad = g.createRadialGradient(0, 0, coreR * 0.6, 0, 0, pullR);
      grad.addColorStop(0, isFriendly ? 'rgba(124, 58, 237, 0.34)' : 'rgba(225, 29, 72, 0.32)');
      grad.addColorStop(0.45, isFriendly ? 'rgba(91, 33, 182, 0.14)' : 'rgba(159, 18, 57, 0.14)');
      grad.addColorStop(1, 'rgba(2, 4, 8, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, pullR, 0, Math.PI * 2);
      g.fill();

      g.save();
      g.rotate(S.tick * 0.03);
      g.setLineDash([8, 7]);
      g.strokeStyle = isFriendly ? 'rgba(167, 139, 250, 0.48)' : 'rgba(251, 113, 133, 0.52)';
      g.lineWidth = 1.8;
      g.beginPath();
      g.arc(0, 0, pullR, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.restore();

      // Inward swirling gravity arcs
      for (let k = 0; k < 4; k++) {
        const phase = ((S.tick * 0.04 + k * 0.25) % 1);
        const ar = pullR - (pullR - coreR * 1.1) * phase;
        const a0 = S.tick * 0.07 + k * (Math.PI / 2);
        g.strokeStyle = isFriendly
          ? `rgba(196, 181, 253, ${(1 - phase) * 0.55})`
          : `rgba(253, 164, 175, ${(1 - phase) * 0.55})`;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, Math.max(coreR, ar), a0, a0 + 0.95);
        g.stroke();
      }

      // Accretion halo around black event horizon rim
      g.strokeStyle = isFriendly ? 'rgba(167, 139, 250, 0.8)' : 'rgba(251, 113, 133, 0.85)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, 0, coreR + 2, 0, Math.PI * 2);
      g.stroke();

      // Pitch-black singularity core & crisp rim ("中心の黒い縁")
      g.fillStyle = '#020408';
      g.beginPath();
      g.arc(0, 0, coreR, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = '#e2e8f0';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, coreR, 0, Math.PI * 2);
      g.stroke();

      g.restore();
    }
  }

  private drawBlizzards(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const list = S.blizzards ?? [];
    for (const bz of list) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, bz.o);
      const fadeIn = Math.min(1, (bz.t + 1) / 10);
      const fadeOut = Math.min(1, Math.max(0, (bz.maxT - bz.t) / 12));
      const scale = Math.max(0.25, Math.min(fadeIn, fadeOut));
      const r = bz.r * scale;

      g.save();
      g.translate(bz.x, bz.y);

      const grad = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
      grad.addColorStop(0, isFriendly ? 'rgba(165, 243, 252, 0.34)' : 'rgba(251, 113, 133, 0.28)');
      grad.addColorStop(0.65, isFriendly ? 'rgba(8, 145, 178, 0.22)' : 'rgba(225, 29, 72, 0.18)');
      grad.addColorStop(1, 'rgba(8, 145, 178, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.fill();

      g.save();
      g.rotate(S.tick * 0.05);
      g.strokeStyle = isFriendly ? 'rgba(103, 232, 249, 0.72)' : 'rgba(253, 164, 175, 0.72)';
      g.lineWidth = 2;
      g.setLineDash([10, 8]);
      g.beginPath();
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);

      for (let k = 0; k < 6; k++) {
        const sa = (k * Math.PI * 2) / 6;
        g.strokeStyle = 'rgba(236, 254, 255, 0.55)';
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(0, 0, r * (0.35 + (k % 3) * 0.2), sa, sa + 0.85);
        g.stroke();
      }
      g.restore();

      // Drifting snow flakes
      for (let k = 0; k < 10; k++) {
        const ang = S.tick * 0.08 + k * 0.628;
        const dist = ((k * 37 + S.tick * 1.4) % Math.max(20, r * 0.92));
        const fx = Math.cos(ang) * dist;
        const fy = Math.sin(ang) * dist;
        g.fillStyle = isFriendly ? '#ecfeff' : '#ffe4e6';
        g.beginPath();
        g.arc(fx, fy, 2.2, 0, Math.PI * 2);
        g.fill();
      }

      g.restore();
    }
  }

  private drawMines(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const mines = S.mines ?? [];
    if (mines.length === 0) return;
    const me = localIdx >= 0 ? S.players[localIdx] : undefined;
    const wallVision = (S.rules ?? DEFAULT_ROOM_SETTINGS).wallVision;
    const walls = getArenaWalls(S.rules?.arenaId);
    const endPhase = S.phase === 'roundEnd' || S.phase === 'matchEnd';

    for (const m of mines) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, m.o);
      if (
        !isFriendly &&
        localIdx >= 0 &&
        !wallVision &&
        !endPhase &&
        me &&
        !hasLineOfSight(me.x, me.y, m.x, m.y, walls)
      ) {
        continue;
      }

      const armed = m.t >= m.armT;
      const pulse = 0.5 + 0.5 * Math.sin(S.tick * (armed ? 0.24 : 0.08) + m.id);
      g.save();
      g.translate(m.x, m.y);
      g.globalAlpha = isFriendly ? 0.95 : armed ? 0.16 + pulse * 0.1 : 0.42;

      // Trigger radius ring (visible to allies or while arming)
      if (isFriendly || !armed) {
        g.strokeStyle = isFriendly ? 'rgba(52, 211, 153, 0.35)' : 'rgba(251, 113, 133, 0.24)';
        g.lineWidth = 1.2;
        g.setLineDash([4, 4]);
        g.beginPath();
        g.arc(0, 0, m.trigR, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);
      }

      // Mine body
      g.fillStyle = '#064e3b';
      g.beginPath();
      g.arc(0, 0, isFriendly ? 11 : 8, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = isFriendly ? '#fcd34d' : '#fb7185';
      g.lineWidth = isFriendly ? 2 : 1.4;
      g.stroke();

      // Blinking core
      g.fillStyle = armed
        ? pulse > 0.55
          ? isFriendly
            ? '#34d399'
            : '#f43f5e'
          : '#fcd34d'
        : '#64748b';
      g.beginPath();
      g.arc(0, 0, isFriendly ? 4.5 : 2.8, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  private drawTurrets(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    const turrets = S.turrets ?? [];
    if (turrets.length === 0) return;
    const me = localIdx >= 0 ? S.players[localIdx] : undefined;
    const wallVision = (S.rules ?? DEFAULT_ROOM_SETTINGS).wallVision;
    const walls = getArenaWalls(S.rules?.arenaId);
    const endPhase = S.phase === 'roundEnd' || S.phase === 'matchEnd';

    for (const tr of turrets) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, tr.o);
      if (
        !isFriendly &&
        localIdx >= 0 &&
        !wallVision &&
        !endPhase &&
        me &&
        !hasLineOfSight(me.x, me.y, tr.x, tr.y, walls)
      ) {
        continue;
      }

      const teamCol = isFriendly ? '#34d399' : '#fb7185';
      g.save();
      g.translate(tr.x, tr.y);

      // Range ring
      g.strokeStyle = isFriendly ? 'rgba(52, 211, 153, 0.14)' : 'rgba(251, 113, 133, 0.14)';
      g.lineWidth = 1.2;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.arc(0, 0, tr.range, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);

      // Ground shadow & base tripod
      g.fillStyle = 'rgba(0, 0, 0, 0.35)';
      g.beginPath();
      g.ellipse(0, 4, 18, 12, 0, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = '#064e3b';
      g.strokeStyle = teamCol;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(0, 0, 15, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      // Rotating brass turret head + dual barrels
      g.save();
      g.rotate(tr.ang);
      g.fillStyle = '#fcd34d';
      g.strokeStyle = '#0f172a';
      g.lineWidth = 1.3;
      g.fillRect(6, -6.5, 16, 4.5);
      g.strokeRect(6, -6.5, 16, 4.5);
      g.fillRect(6, 2, 16, 4.5);
      g.strokeRect(6, 2, 16, 4.5);

      g.fillStyle = '#059669';
      g.strokeStyle = '#fef3c7';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(0, 0, 9.5, 0, Math.PI * 2);
      g.fill();
      g.stroke();

      g.fillStyle = teamCol;
      g.beginPath();
      g.arc(2.5, 0, 3.2, 0, Math.PI * 2);
      g.fill();
      g.restore();

      // HP bar above turret
      const maxHp = Math.max(1, tr.maxHp);
      const hpPct = Math.max(0, Math.min(1, tr.hp / maxHp));
      const bw = 34;
      const bh = 4.5;
      const bx = -bw / 2;
      const by = -26;
      g.fillStyle = 'rgba(0, 0, 0, 0.65)';
      g.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      g.fillStyle = teamCol;
      g.fillRect(bx, by, bw * hpPct, bh);

      g.restore();
    }
  }

  private drawShots(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    for (const s of S.shots) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, s.o);
      if (s.kind === 'sat') {
        const ringCol = isFriendly ? '#a78bfa' : '#fb7185';
        g.strokeStyle = isFriendly ? 'rgba(139, 92, 246, 0.42)' : 'rgba(244, 63, 94, 0.42)';
        g.lineWidth = s.r * 1.4;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x - s.vx * 2.4, s.y - s.vy * 2.4);
        g.stroke();

        g.save();
        g.translate(s.x, s.y);
        g.rotate(S.tick * 0.25 + s.id);
        g.strokeStyle = isFriendly ? 'rgba(196, 181, 253, 0.78)' : 'rgba(253, 164, 175, 0.78)';
        g.lineWidth = 1.5;
        g.setLineDash([3, 3]);
        g.beginPath();
        g.arc(0, 0, s.r + 3.2, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([]);

        g.fillStyle = '#090d14';
        g.beginPath();
        g.arc(0, 0, s.r, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = ringCol;
        g.lineWidth = 2.1;
        g.stroke();

        g.fillStyle = '#e0e7ff';
        g.beginPath();
        g.arc(0, 0, Math.max(2.2, s.r * 0.36), 0, Math.PI * 2);
        g.fill();
        g.restore();
        continue;
      }
      if (s.kind === 'ice') {
        const ang = Math.atan2(s.vy, s.vx);
        g.strokeStyle = isFriendly ? 'rgba(34, 211, 238, 0.42)' : 'rgba(244, 63, 94, 0.42)';
        g.lineWidth = s.r * 1.1;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x - s.vx * 2.6, s.y - s.vy * 2.6);
        g.stroke();

        g.save();
        g.translate(s.x, s.y);
        g.rotate(ang);
        g.fillStyle = isFriendly ? '#67e8f9' : '#fda4af';
        g.beginPath();
        g.moveTo(s.r * 1.65, 0);
        g.lineTo(-s.r * 0.2, -s.r * 0.78);
        g.lineTo(-s.r * 1.35, 0);
        g.lineTo(-s.r * 0.2, s.r * 0.78);
        g.closePath();
        g.fill();
        g.strokeStyle = '#ecfeff';
        g.lineWidth = 1.4;
        g.stroke();
        g.restore();
        continue;
      }
      if (s.kind === 'gear') {
        g.strokeStyle = isFriendly ? 'rgba(52, 211, 153, 0.42)' : 'rgba(244, 63, 94, 0.42)';
        g.lineWidth = s.r * 1.1;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x - s.vx * 2.4, s.y - s.vy * 2.4);
        g.stroke();

        g.save();
        g.translate(s.x, s.y);
        g.rotate(S.tick * 0.35 + s.id);
        g.fillStyle = isFriendly ? '#fcd34d' : '#fb7185';
        g.strokeStyle = isFriendly ? '#059669' : '#881337';
        g.lineWidth = 2;
        g.beginPath();
        const teeth = 6;
        for (let k = 0; k < teeth * 2; k++) {
          const a = (k * Math.PI) / teeth;
          const rad = k % 2 === 0 ? s.r * 1.25 : s.r * 0.78;
          if (k === 0) g.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = '#064e3b';
        g.beginPath();
        g.arc(0, 0, Math.max(2.2, s.r * 0.35), 0, Math.PI * 2);
        g.fill();
        g.restore();
        continue;
      }
      if (s.kind === 'turret') {
        const ang = Math.atan2(s.vy, s.vx);
        g.save();
        g.translate(s.x, s.y);
        g.rotate(ang);
        g.fillStyle = isFriendly ? '#fcd34d' : '#fda4af';
        g.strokeStyle = isFriendly ? '#059669' : '#9f1239';
        g.lineWidth = 1.4;
        g.beginPath();
        g.roundRect(-s.r * 1.5, -s.r * 0.65, s.r * 3, s.r * 1.3, s.r * 0.5);
        g.fill();
        g.stroke();
        g.restore();
        continue;
      }
      const isBig = s.r >= 15;
      if (isBig) {
        const pulse = 1 + Math.sin(S.tick * 0.35 + s.id) * 0.1;

        g.strokeStyle = 'rgba(147, 51, 234, 0.45)';
        g.lineWidth = s.r * 1.45;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x - s.vx * 3.8, s.y - s.vy * 3.8);
        g.stroke();

        g.fillStyle = 'rgba(74, 222, 128, 0.22)';
        g.beginPath();
        g.arc(s.x, s.y, s.r * 1.38 * pulse, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#7e22ce';
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#4ade80';
        g.beginPath();
        g.arc(s.x, s.y, s.r * 0.56, 0, Math.PI * 2);
        g.fill();

        for (let b = 0; b < 3; b++) {
          const ang = S.tick * 0.2 + b * ((Math.PI * 2) / 3);
          g.fillStyle = '#e9d5ff';
          g.beginPath();
          g.arc(
            s.x + Math.cos(ang) * (s.r * 0.72),
            s.y + Math.sin(ang) * (s.r * 0.72),
            3.2,
            0,
            Math.PI * 2
          );
          g.fill();
        }

        g.strokeStyle = isFriendly ? '#d8b4fe' : '#fda4af';
        g.lineWidth = 2.2;
        g.beginPath();
        g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        g.stroke();
        continue;
      }

      const core = s.dot ? '#d8b4fe' : isFriendly ? '#7dd3fc' : '#fda4af';
      const outer = s.dot ? '#9333ea' : isFriendly ? '#0284c7' : '#e11d48';

      g.strokeStyle = outer;
      g.lineWidth = s.r * 1.4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(s.x - s.vx * 1.8, s.y - s.vy * 1.8);
      g.stroke();

      g.fillStyle = core;
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = '#ffffff';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  private drawBombs(g: CanvasRenderingContext2D, S: SimState, localIdx: number): void {
    for (const b of S.bombs) {
      const isFriendly = this.isFriendlyOwner(S, localIdx, b.o);
      const u = Math.min(1, b.t / Math.max(1, b.maxT));
      const arcH = Math.sin(u * Math.PI) * 58;
      const dangerCol = isFriendly ? 'rgba(56, 189, 248, 0.7)' : 'rgba(251, 113, 133, 0.85)';
      const dangerFill = isFriendly ? 'rgba(56, 189, 248, 0.08)' : 'rgba(251, 113, 133, 0.14)';

      g.save();
      g.fillStyle = dangerFill;
      g.beginPath();
      g.arc(b.tx, b.ty, b.r, 0, Math.PI * 2);
      g.fill();

      g.setLineDash([7, 5]);
      g.strokeStyle = dangerCol;
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);

      g.strokeStyle = isFriendly ? '#bae6fd' : '#fecdd3';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(b.tx, b.ty, Math.max(6, b.r * u), 0, Math.PI * 2);
      g.stroke();

      const shadowScale = 1 - Math.sin(u * Math.PI) * 0.35;
      g.fillStyle = 'rgba(0, 0, 0, 0.42)';
      g.beginPath();
      g.ellipse(b.x, b.y + 4, 10 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2);
      g.fill();

      const by = b.y - arcH;
      const bombR = 9 + Math.sin(u * Math.PI) * 3;
      g.fillStyle = '#1e293b';
      g.beginPath();
      g.arc(b.x, by, bombR, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = isFriendly ? '#38bdf8' : '#fb7185';
      g.lineWidth = 2.4;
      g.stroke();

      const blink = Math.floor(b.t / 4) % 2 === 0;
      g.fillStyle = blink ? '#fbbf24' : '#ef4444';
      g.beginPath();
      g.arc(b.x, by, bombR * 0.45, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }

  private drawWinds(g: CanvasRenderingContext2D): void {
    this.winds = this.winds.filter((w) => {
      w.life--;
      const progress = 1 - w.life / w.maxLife;
      const alpha = Math.max(0, w.life / w.maxLife);
      const ang = Math.atan2(w.ay, w.ax);
      const spread = 1.02;

      g.save();
      g.translate(w.x, w.y);

      g.globalAlpha = alpha * 0.24;
      g.fillStyle = '#6ee7b7';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, w.r * Math.min(1, 0.35 + progress * 0.75), ang - spread, ang + spread);
      g.closePath();
      g.fill();

      for (let k = 0; k < 3; k++) {
        const arcR = w.r * Math.min(1, progress * (0.7 + k * 0.22) + 0.15);
        g.globalAlpha = alpha * (0.85 - k * 0.2);
        g.strokeStyle = k === 0 ? '#ffffff' : k === 1 ? '#a7f3d0' : '#34d399';
        g.lineWidth = 5 - k;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(0, 0, arcR, ang - spread * 0.9, ang + spread * 0.9);
        g.stroke();
      }

      g.restore();
      return w.life > 0;
    });
  }

  private drawZigzagBolt(
    g: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    amp: number,
    segments: number,
    seed: number,
    life: number
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    g.beginPath();
    g.moveTo(x1, y1);
    for (let k = 1; k < segments; k++) {
      const t = k / segments;
      const dir = k % 2 === 0 ? -1 : 1;
      const jitter = Math.sin(seed + k * 7.3 + life * 1.9) * 0.45 + dir * 0.75;
      const off = jitter * amp;
      g.lineTo(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
    }
    g.lineTo(x2, y2);
    g.stroke();
  }

  private drawChains(g: CanvasRenderingContext2D): void {
    this.chains = this.chains.filter((ch) => {
      ch.life--;
      const alpha = Math.max(0, ch.life / ch.maxLife);
      const len = Math.hypot(ch.x2 - ch.x, ch.y2 - ch.y) || 1;
      const segs = Math.max(6, Math.min(18, Math.round(len / 28)));
      const amp = Math.max(8, Math.min(28, ch.w * 0.55));

      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';

      // Soft wide electric corridor glow
      g.globalAlpha = alpha * (ch.ov ? 0.28 : 0.18);
      g.strokeStyle = '#eab308';
      g.lineWidth = ch.w * (ch.ov ? 1.15 : 0.95);
      g.beginPath();
      g.moveTo(ch.x, ch.y);
      g.lineTo(ch.x2, ch.y2);
      g.stroke();

      // Main outer jagged bolt
      g.globalAlpha = alpha * 0.92;
      g.strokeStyle = ch.ov ? '#fde047' : '#facc15';
      g.lineWidth = ch.ov ? 9 : 6.5;
      this.drawZigzagBolt(g, ch.x, ch.y, ch.x2, ch.y2, amp, segs, ch.seed, ch.life);

      // Secondary counter-phase lightning ribbon
      g.globalAlpha = alpha * 0.72;
      g.strokeStyle = '#fef08a';
      g.lineWidth = ch.ov ? 4.5 : 3;
      this.drawZigzagBolt(g, ch.x, ch.y, ch.x2, ch.y2, amp * 0.72, segs + 2, ch.seed + 31.7, ch.life);

      // Hot white core
      g.globalAlpha = alpha;
      g.strokeStyle = '#ffffff';
      g.lineWidth = ch.ov ? 3 : 2;
      this.drawZigzagBolt(g, ch.x, ch.y, ch.x2, ch.y2, amp * 0.55, segs, ch.seed + 3.1, ch.life);

      // 2v2 chain arcs jumping to nearby second enemy
      for (const [cx1, cy1, cx2, cy2] of ch.chains) {
        const cLen = Math.hypot(cx2 - cx1, cy2 - cy1) || 1;
        const cSegs = Math.max(5, Math.min(12, Math.round(cLen / 26)));
        g.globalAlpha = alpha * 0.9;
        g.strokeStyle = '#facc15';
        g.lineWidth = ch.ov ? 7 : 5;
        this.drawZigzagBolt(g, cx1, cy1, cx2, cy2, 12, cSegs, ch.seed + 19.4, ch.life);
        g.globalAlpha = alpha;
        g.strokeStyle = '#fefce8';
        g.lineWidth = 2;
        this.drawZigzagBolt(g, cx1, cy1, cx2, cy2, 9, cSegs, ch.seed + 19.4, ch.life);
      }

      g.restore();
      return ch.life > 0;
    });
  }

  private drawParticles(g: CanvasRenderingContext2D): void {
    this.particles = this.particles.filter((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.life--;
      const alpha = Math.max(0, p.life / p.maxLife);
      g.globalAlpha = alpha;
      if (p.txt) {
        g.font = `bold ${p.size}px "JetBrains Mono", sans-serif`;
        g.textAlign = 'center';
        g.fillStyle = '#000000';
        g.fillText(p.txt, p.x + 1, p.y + 1);
        g.fillStyle = p.c;
        g.fillText(p.txt, p.x, p.y);
      } else if (p.ring) {
        g.strokeStyle = p.c;
        g.lineWidth = p.size;
        g.beginPath();
        g.arc(p.x, p.y, p.ring * (1 - p.life / p.maxLife), 0, Math.PI * 2);
        g.stroke();
      } else {
        g.fillStyle = p.c;
        g.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      g.globalAlpha = 1;
      return p.life > 0;
    });
  }

  private drawDarkness(g: CanvasRenderingContext2D, me: PlayerState): void {
    if (me.dark <= 0) return;
    const grad = g.createRadialGradient(me.x, me.y, 44, me.x, me.y, 130);
    grad.addColorStop(0, 'rgba(6, 4, 15, 0.05)');
    grad.addColorStop(0.65, 'rgba(6, 4, 15, 0.92)');
    grad.addColorStop(1, 'rgba(3, 2, 10, 0.99)');
    g.fillStyle = grad;
    g.fillRect(this.cam.x, this.cam.y, CFG.VW, CFG.VH);
  }

  private drawEnemyIndicator(g: CanvasRenderingContext2D, enemy: PlayerState): void {
    const sx = enemy.x - this.cam.x;
    const sy = enemy.y - this.cam.y;
    if (sx >= 0 && sy >= 0 && sx <= CFG.VW && sy <= CFG.VH) return;

    const cx = Math.max(22, Math.min(CFG.VW - 22, sx));
    const cy = Math.max(22, Math.min(CFG.VH - 22, sy));
    const an = Math.atan2(sy - CFG.VH / 2, sx - CFG.VW / 2);

    g.save();
    g.translate(this.cam.x + cx, this.cam.y + cy);
    g.rotate(an);
    g.fillStyle = '#fb7185';
    g.strokeStyle = '#ffffff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(13, 0);
    g.lineTo(-7, -8);
    g.lineTo(-4, 0);
    g.lineTo(-7, 8);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  private drawTouchUI(
    g: CanvasRenderingContext2D,
    S: SimState,
    localIdx: number,
    input: InputController,
    _u: number
  ): void {
    const me = S.players[localIdx];
    const pkId = S.packs[localIdx] ?? 0;
    const B = S.balance ?? DEFAULT_ARENA_BALANCE;
    const s1MaxCd =
      pkId === 0
        ? B.pack0.s1Cd
        : pkId === 1
          ? B.pack1.s1Cd
          : pkId === 2
            ? B.pack2.s1Cd
            : pkId === 3
              ? B.pack3.s1Cd
              : pkId === 4
                ? B.pack4.s1Cd
                : pkId === 6
                  ? B.pack6.s1Cd
                  : pkId === 7
                    ? B.pack7.s1Cd
                    : (me.ovT ?? 0) > 0
                      ? Math.max(1, Math.round(B.pack5.s1Cd * B.pack5.ultS1CdMul))
                      : B.pack5.s1Cd;
    const s2MaxCd =
      pkId === 0
        ? B.pack0.s2Cd
        : pkId === 1
          ? B.pack1.s2Cd
          : pkId === 2
            ? B.pack2.s2Cd
            : pkId === 3
              ? B.pack3.s2Cd
              : pkId === 4
                ? B.pack4.s2Cd
                : pkId === 6
                  ? B.pack6.s2Cd
                  : pkId === 7
                    ? B.pack7.s2Cd
                    : B.pack5.s2Cd;
    const dodgeMaxCd = B.common.dodgeCd;

    const settings = input.getControlsSettings();
    const rest = input.getStickRestGeometry();

    if (input.stick) {
      const s = input.stick;
      const knobX = s.ox + s.x * s.maxR;
      const knobY = s.oy + s.y * s.maxR;
      const knobR = s.maxR * 0.44;

      g.save();
      g.globalAlpha = Math.min(1, settings.opacity + 0.05);

      g.fillStyle = 'rgba(11, 15, 23, 0.42)';
      g.beginPath();
      g.arc(s.ox, s.oy, s.maxR, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      g.lineWidth = 2.5;
      g.stroke();

      if (Math.hypot(s.x, s.y) > 0.08) {
        g.strokeStyle = 'rgba(125, 211, 252, 0.55)';
        g.lineWidth = 3;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(s.ox, s.oy);
        g.lineTo(knobX, knobY);
        g.stroke();
      }

      g.fillStyle = 'rgba(56, 189, 248, 0.62)';
      g.beginPath();
      g.arc(knobX, knobY, knobR, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#e0f2fe';
      g.lineWidth = 2;
      g.stroke();

      g.restore();
    } else {
      g.save();
      g.globalAlpha = settings.opacity * 0.55;
      g.fillStyle = 'rgba(11, 15, 23, 0.25)';
      g.beginPath();
      g.arc(rest.x, rest.y, rest.maxR, 0, Math.PI * 2);
      g.fill();
      g.setLineDash([5, 5]);
      g.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      g.lineWidth = 1.8;
      g.stroke();
      g.setLineDash([]);

      g.fillStyle = 'rgba(56, 189, 248, 0.28)';
      g.beginPath();
      g.arc(rest.x, rest.y, rest.maxR * 0.4, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(224, 242, 254, 0.4)';
      g.lineWidth = 1.5;
      g.stroke();
      g.restore();
    }

    const isBurrowing = me.burrow > 0;
    for (const b of input.getLayout()) {
      const q = [...input.ptrs.values()].find((ptr) => ptr.b === b.id);
      const isCancellingBtn = Boolean(q && input.isCancelActive(q));
      const isBurrowCancelBtn = isBurrowing && b.id === 's1';
      const isSatFireBtn = pkId === 4 && me.satC > 0 && b.id === 's1';
      const isLockedByBurrow = isBurrowing && b.id !== 's1';
      let cdRatio = 0;
      let cdFrames = 0;
      if (b.id === 'ult') {
        cdRatio = Math.max(0, 1 - me.ult / 100);
      } else if (b.id === 'dodge') {
        cdFrames = me.cd.dodge;
        cdRatio = me.cd.dodge / Math.max(1, dodgeMaxCd);
      } else if (b.id === 's1') {
        if (isSatFireBtn) {
          cdFrames = me.satFireCd;
          cdRatio = me.satFireCd / Math.max(1, B.pack4.s1FireInterval);
        } else if (!isBurrowCancelBtn) {
          cdFrames = me.cd.s1;
          cdRatio = me.cd.s1 / Math.max(1, s1MaxCd);
        }
      } else if (b.id === 's2') {
        if (pkId === 5) {
          cdFrames = 0;
          cdRatio = 0;
        } else {
          cdFrames = me.cd.s2;
          cdRatio = me.cd.s2 / Math.max(1, s2MaxCd);
        }
      }

      const ready = cdRatio <= 0;
      const baseOpacity = settings.opacity;
      g.save();
      g.globalAlpha = q
        ? Math.min(1, baseOpacity + 0.1)
        : isLockedByBurrow
          ? baseOpacity * 0.3
          : ready
            ? baseOpacity
            : baseOpacity * 0.52;

      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.save();
      g.clip();

      const img = this.buttonImgs[b.id];
      if (img && img.complete && img.naturalWidth > 0) {
        g.drawImage(img, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      } else {
        g.fillStyle = b.c;
        g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }

      if (isBurrowCancelBtn) {
        g.fillStyle = 'rgba(180, 83, 9, 0.55)';
        g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      } else if (isSatFireBtn && cdRatio <= 0) {
        g.fillStyle = 'rgba(124, 58, 237, 0.42)';
        g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      } else if (cdRatio > 0) {
        g.fillStyle = 'rgba(7, 10, 16, 0.72)';
        g.beginPath();
        g.moveTo(b.x, b.y);
        g.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + cdRatio * Math.PI * 2);
        g.closePath();
        g.fill();
      }
      if (isCancellingBtn) {
        g.fillStyle = 'rgba(225, 29, 72, 0.62)';
        g.fillRect(b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
      }
      g.restore();

      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      if (isCancellingBtn) {
        g.strokeStyle = '#fda4af';
        g.lineWidth = 3;
      } else if (isBurrowCancelBtn) {
        g.strokeStyle = '#fbbf24';
        g.lineWidth = 3;
      } else if (isSatFireBtn) {
        g.strokeStyle = '#a78bfa';
        g.lineWidth = 3;
      } else if (b.id === 'ult' && ready && !isLockedByBurrow) {
        g.strokeStyle = '#fde047';
        g.lineWidth = 3;
      } else if (q) {
        g.strokeStyle = '#ffffff';
        g.lineWidth = 2.5;
      } else {
        g.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        g.lineWidth = 1.5;
      }
      g.stroke();

      g.globalAlpha = isLockedByBurrow ? 0.45 : 1;

      if (isCancellingBtn) {
        g.font = `bold ${Math.max(14, b.r * 0.65)}px Outfit, sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#ffffff';
        g.fillText('×', b.x, b.y);
        g.textBaseline = 'alphabetic';
      } else if (isBurrowCancelBtn) {
        g.font = `bold ${Math.max(11, b.r * 0.4)}px "JetBrains Mono", monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const remText = (me.burrow / 60).toFixed(1);
        g.fillStyle = '#000000';
        g.fillText(remText, b.x + 1, b.y - b.r * 0.12 + 1);
        g.fillStyle = '#fef3c7';
        g.fillText(remText, b.x, b.y - b.r * 0.12);
        g.textBaseline = 'alphabetic';
      } else if (cdFrames > 0) {
        g.font = `bold ${Math.max(11, b.r * 0.42)}px "JetBrains Mono", monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#000000';
        const secText = (cdFrames / 60).toFixed(1);
        g.fillText(secText, b.x + 1, b.y + 1);
        g.fillStyle = '#ffffff';
        g.fillText(secText, b.x, b.y);
        g.textBaseline = 'alphabetic';
      }

      if (settings.showLabels || isBurrowCancelBtn || isSatFireBtn) {
        const displayLabel = isBurrowCancelBtn
          ? '解除'
          : isSatFireBtn
            ? `発射(${me.satC})`
            : pkId === 5 && b.id === 's2'
              ? (me.ovT ?? 0) > 0
                ? '∞'
                : `${Math.round(me.elec ?? 100)}%`
              : b.label;
        const fontSize = Math.max(9, b.r * (displayLabel.length > 3 ? 0.25 : 0.3));
        g.font = `bold ${fontSize}px "Noto Sans JP", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        const ly = b.y + b.r - 3;
        g.fillStyle = 'rgba(0, 0, 0, 0.9)';
        g.fillText(displayLabel, b.x + 1, ly + 1);
        g.fillStyle = isBurrowCancelBtn
          ? '#fde68a'
          : isSatFireBtn
            ? '#ddd6fe'
            : pkId === 5 && b.id === 's2'
              ? '#fef08a'
              : '#f8fafc';
        g.fillText(displayLabel, b.x, ly);
        g.textBaseline = 'alphabetic';
      }

      if (pkId === 5 && b.id === 's2') {
        const barW = b.r * 1.9;
        const barH = 6;
        const barX = b.x - barW / 2;
        const barY = b.y + b.r + 5;
        const isOv = (me.ovT ?? 0) > 0;
        const eRatio = isOv ? 1 : Math.max(0, Math.min(1, (me.elec ?? 100) / 100));
        g.fillStyle = 'rgba(9, 13, 20, 0.9)';
        g.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        g.fillStyle = isOv ? '#fef08a' : (me.dcOn ?? 0) > 0 ? '#fde047' : '#eab308';
        g.fillRect(barX, barY, barW * eRatio, barH);
      }

      g.restore();

      if (q && !isCancellingBtn && q.b !== 'atk' && q.b !== 'dodge') {
        const s = input.slideVector(q);
        if (s) {
          const dragLen = Math.hypot(q.x - q.sx, q.y - q.sy);
          const dragRatio = Math.max(0.25, Math.min(1, dragLen / input.slideMaxDist(q.r)));
          const tipX = b.x + s[0] * b.r * 1.65 * dragRatio;
          const tipY = b.y + s[1] * b.r * 1.65 * dragRatio;
          g.strokeStyle = '#ffffff';
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(b.x, b.y);
          g.lineTo(tipX, tipY);
          g.stroke();
          g.fillStyle = '#38bdf8';
          g.beginPath();
          g.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    const heldSkill = [...input.ptrs.values()].find((ptr) => input.isCancellableButton(ptr.b));
    if (heldSkill) {
      const hovering = input.isCancelActive(heldSkill);
      const cz = input.getCancelZoneGeometry();
      const rad = Math.min(14, cz.h * 0.45);

      g.save();
      g.beginPath();
      g.roundRect(cz.x, cz.y, cz.w, cz.h, rad);
      g.fillStyle = hovering ? 'rgba(225, 29, 72, 0.88)' : 'rgba(15, 23, 42, 0.82)';
      g.fill();

      g.lineWidth = hovering ? 2.5 : 1.5;
      g.strokeStyle = hovering ? '#ffffff' : 'rgba(244, 63, 94, 0.72)';
      if (!hovering) g.setLineDash([6, 4]);
      g.stroke();
      g.setLineDash([]);

      const fontSize = Math.max(11, Math.min(14, cz.h * 0.42));
      g.font = `bold ${fontSize}px "Noto Sans JP", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = hovering ? '#ffffff' : '#fda4af';
      const label = hovering ? '× 離してULTキャンセル' : '× 一番下まで下げてキャンセル';
      g.fillText(label, cz.x + cz.w / 2, cz.y + cz.h / 2 + 0.5);
      g.textBaseline = 'alphabetic';
      g.restore();
    }
  }
}
