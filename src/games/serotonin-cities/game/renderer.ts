import {
  BRIDGE_COST,
  CAR_COLORS,
  CHUNK_SIZE,
  FACILITY_RADIUS,
  GRID_SIZE,
  HIGHWAY_Y,
  POWER_RADIUS,
  SOLAR_POWER_RADIUS,
  TILE_H,
  TILE_W,
  TOOL_COST,
  WATER_RADIUS,
  ZONE_BASE_COLORS,
  ZONE_GROUND_COLORS,
  is2x2Tile,
  isCivicOrLandmark,
} from './constants';
import type { CityEngine } from './engine';
import type { Camera, GridPoint, TileKind, ToolId, ViewMode } from './types';

const N = GRID_SIZE;
const CH = CHUNK_SIZE;
const TW = TILE_W;
const TH = TILE_H;
const HY = HIGHWAY_Y;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const shade = (c: readonly [number, number, number], f: number) =>
  `rgb(${Math.min(255, (c[0] * f) | 0)},${Math.min(255, (c[1] * f) | 0)},${Math.min(255, (c[2] * f) | 0)})`;

const varyColor = (c: readonly [number, number, number], v: number): [number, number, number] => [
  Math.max(20, Math.min(245, c[0] + (v % 7) * 6 - 18)),
  Math.max(20, Math.min(245, c[1] + ((v >> 3) % 5) * 6 - 12)),
  Math.max(20, Math.min(245, c[2] + ((v >> 5) % 7) * 5 - 15)),
];

export interface RenderParams {
  ctx: CanvasRenderingContext2D;
  engine: CityEngine;
  cam: Camera;
  width: number;
  height: number;
  dpr: number;
  time: number;
  view: ViewMode;
  tool: ToolId;
  brushSize: 1 | 3;
  hover: GridPoint | null;
  selectedTile: GridPoint | null;
  dark: boolean;
}

export function renderCity({
  ctx,
  engine,
  cam,
  width,
  height,
  dpr,
  time,
  view,
  tool,
  brushSize,
  hover,
  selectedTile,
  dark,
}: RenderParams) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = dark ? '#0e1722' : '#dbe7ee';
  ctx.fillRect(0, 0, width, height);

  ctx.setTransform(dpr * cam.z, 0, 0, dpr * cam.z, dpr * cam.x, dpr * cam.y);

  const isVisible = (sx: number, sy: number) => {
    const px = cam.x + sx * cam.z;
    const py = cam.y + sy * cam.z;
    return (
      px > -TW * 2.5 * cam.z &&
      px < width + TW * 2.5 * cam.z &&
      py > -TH * 3 * cam.z &&
      py - 160 * cam.z < height
    );
  };

  const drawDiamond = (sx: number, sy: number, fill: string | null, stroke?: string | null, lw = 1) => {
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + TW / 2, sy + TH / 2);
    ctx.lineTo(sx, sy + TH);
    ctx.lineTo(sx - TW / 2, sy + TH / 2);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  const drawBox = (
    cx: number,
    cy: number,
    w: number,
    h: number,
    col: readonly [number, number, number],
    z0 = 0,
    litWindows = false
  ) => {
    const a = (TW / 2) * w;
    const b = (TH / 2) * w;
    const y0 = cy - z0;

    if (!z0 && h > 8) {
      const o = h * 0.45;
      ctx.fillStyle = dark ? 'rgba(0,0,0,0.28)' : 'rgba(15,25,38,0.16)';
      ctx.beginPath();
      ctx.moveTo(cx, y0 + b);
      ctx.lineTo(cx + a, y0);
      ctx.lineTo(cx + a + o, y0 + o / 2);
      ctx.lineTo(cx + o, y0 + b + o / 2);
      ctx.fill();
    }

    ctx.fillStyle = shade(col, dark ? 0.72 : 0.82);
    ctx.beginPath();
    ctx.moveTo(cx - a, y0);
    ctx.lineTo(cx, y0 + b);
    ctx.lineTo(cx, y0 + b - h);
    ctx.lineTo(cx - a, y0 - h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(col, dark ? 0.52 : 0.64);
    ctx.beginPath();
    ctx.moveTo(cx, y0 + b);
    ctx.lineTo(cx + a, y0);
    ctx.lineTo(cx + a, y0 - h);
    ctx.lineTo(cx, y0 + b - h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(col, dark ? 0.96 : 1.07);
    ctx.beginPath();
    ctx.moveTo(cx, y0 - b - h);
    ctx.lineTo(cx + a, y0 - h);
    ctx.lineTo(cx, y0 + b - h);
    ctx.lineTo(cx - a, y0 - h);
    ctx.closePath();
    ctx.fill();

    if (h > 14) {
      ctx.strokeStyle = litWindows && dark ? 'rgba(255, 224, 130, 0.58)' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = litWindows && dark ? 1.25 : 1;
      ctx.beginPath();
      for (let k = 1; k * 7 < h - 3; k++) {
        const o = y0 - k * 7;
        ctx.moveTo(cx - a + 1.5, o);
        ctx.lineTo(cx, o + b);
        ctx.lineTo(cx + a - 1.5, o);
      }
      ctx.stroke();
    }
  };

  const drawPitchedRoof = (
    cx: number,
    cy: number,
    w: number,
    wallH: number,
    roofH: number,
    roofCol: readonly [number, number, number]
  ) => {
    const a = (TW / 2) * w;
    const b = (TH / 2) * w;
    const base = cy - wallH;
    const peakY = base - roofH;

    ctx.fillStyle = shade(roofCol, 1.05);
    ctx.beginPath();
    ctx.moveTo(cx - a, base);
    ctx.lineTo(cx, base + b);
    ctx.lineTo(cx, peakY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(roofCol, 0.78);
    ctx.beginPath();
    ctx.moveTo(cx, base + b);
    ctx.lineTo(cx + a, base);
    ctx.lineTo(cx, peakY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(roofCol, 0.9);
    ctx.beginPath();
    ctx.moveTo(cx - a, base);
    ctx.lineTo(cx, base - b);
    ctx.lineTo(cx, peakY);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(roofCol, 0.7);
    ctx.beginPath();
    ctx.moveTo(cx, base - b);
    ctx.lineTo(cx + a, base);
    ctx.lineTo(cx, peakY);
    ctx.closePath();
    ctx.fill();
  };

  const drawTree = (x: number, y: number, scale = 1) => {
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 1, 6 * scale, 3 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5a3d28';
    ctx.fillRect(x - 1.5 * scale, y - 6 * scale, 3 * scale, 7 * scale);
    ctx.fillStyle = dark ? '#2f7f3c' : '#3f9a4a';
    ctx.beginPath();
    ctx.arc(x, y - 12 * scale, 7 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dark ? '#45a152' : '#5cba60';
    ctx.beginPath();
    ctx.arc(x - 2 * scale, y - 14 * scale, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawCrowdDots = (mx: number, my: number, count: number, spreadX: number, spreadY: number) => {
    const n = Math.min(14, Math.max(2, Math.floor(count / 35)));
    for (let k = 0; k < n; k++) {
      const ang = time * 1.4 + k * 1.9;
      const px = mx + Math.cos(ang + k) * spreadX * (0.4 + ((k * 37) % 10) / 16);
      const py = my + Math.sin(ang * 0.8 + k * 2.1) * spreadY * (0.4 + ((k * 29) % 10) / 16);
      ctx.fillStyle = k % 3 === 0 ? '#f43f5e' : k % 3 === 1 ? '#f59e0b' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const isRoadLike = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < N && y < N && (engine.type[y * N + x] === 1 || engine.type[y * N + x] === 8);

  const drawRiverWaterTile = (x: number, y: number, sx: number, sy: number, cx: number, cy: number) => {
    const w = (Math.sin(time * 1.6 + x * 0.7 + y * 0.5) * 8) | 0;
    const col = dark ? `rgb(${30 + w},${88 + w},${138 + w})` : `rgb(${54 + w},${144 + w},${196 + w})`;
    drawDiamond(sx, sy, col, null);

    // Subtle animated water shimmer
    if (((x * 7 + y * 13) & 3) === 0) {
      const shift = Math.sin(time * 2.2 + x + y) * 4;
      ctx.strokeStyle = dark ? 'rgba(186, 230, 253, 0.24)' : 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 6 + shift, cy);
      ctx.lineTo(cx + 4 + shift, cy + 2);
      ctx.stroke();
    }
  };

  const drawRoadTile = (
    x: number,
    y: number,
    sx: number,
    sy: number,
    cx: number,
    cy: number,
    isPlayerBridge: boolean
  ) => {
    if (isPlayerBridge) {
      drawRiverWaterTile(x, y, sx, sy, cx, cy);
      // Bridge piers in river
      ctx.fillStyle = dark ? '#475569' : '#64748b';
      ctx.fillRect(cx - 3, cy + TH * 0.45, 6, 7);
    }

    const sidewalkCol = isPlayerBridge
      ? dark
        ? '#64748b'
        : '#cbd5e1'
      : dark
      ? '#47515e'
      : '#9aa4b2';
    const asphaltCol = dark ? '#262c35' : '#3a414c';
    const curbCol = isPlayerBridge
      ? dark
        ? 'rgba(226,232,240,0.45)'
        : 'rgba(100,116,139,0.55)'
      : dark
      ? 'rgba(15,23,42,0.45)'
      : 'rgba(51,65,85,0.28)';

    // Base sidewalk / bridge deck diamond
    drawDiamond(sx, sy, sidewalkCol, curbCol, isPlayerBridge ? 1.2 : 0.8);

    // Determine connections to N/S/E/W
    const nE = isRoadLike(x + 1, y);
    const nW = isRoadLike(x - 1, y);
    const nS = isRoadLike(x, y + 1);
    const nN = isRoadLike(x, y - 1);
    const connCount = (nE ? 1 : 0) + (nW ? 1 : 0) + (nS ? 1 : 0) + (nN ? 1 : 0);

    // Inset asphalt pad
    const padW = (TW / 2) * 0.62;
    const padH = (TH / 2) * 0.62;
    ctx.fillStyle = asphaltCol;
    ctx.beginPath();
    ctx.moveTo(cx, cy - padH);
    ctx.lineTo(cx + padW, cy);
    ctx.lineTo(cx, cy + padH);
    ctx.lineTo(cx - padW, cy);
    ctx.closePath();
    ctx.fill();

    const drawArm = (dx: number, dy: number) => {
      const ex = ((dx - dy) * TW) / 4;
      const ey = ((dx + dy) * TH) / 4;
      const px = ((-dy - dx) * TW) / 2 * 0.31;
      const py = ((-dy + dx) * TH) / 2 * 0.31;

      ctx.fillStyle = asphaltCol;
      ctx.beginPath();
      ctx.moveTo(cx - px, cy - py);
      ctx.lineTo(cx + px, cy + py);
      ctx.lineTo(cx + ex + px, cy + ey + py);
      ctx.lineTo(cx + ex - px, cy + ey - py);
      ctx.closePath();
      ctx.fill();

      // Curb / bridge parapet rail
      ctx.strokeStyle = isPlayerBridge
        ? '#e2e8f0'
        : dark
        ? 'rgba(148,163,184,0.35)'
        : 'rgba(226,232,240,0.6)';
      ctx.lineWidth = isPlayerBridge ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(cx - px, cy - py);
      ctx.lineTo(cx + ex - px, cy + ey - py);
      ctx.moveTo(cx + px, cy + py);
      ctx.lineTo(cx + ex + px, cy + ey + py);
      ctx.stroke();

      if (connCount >= 3) {
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)';
        ctx.lineWidth = 1.4;
        for (const s of [-0.18, 0, 0.18]) {
          const sx1 = cx + ex * 0.68 + ((-dy - dx) * TW) / 2 * s;
          const sy1 = cy + ey * 0.68 + ((-dy + dx) * TH) / 2 * s;
          const sx2 = cx + ex * 0.92 + ((-dy - dx) * TW) / 2 * s;
          const sy2 = cy + ey * 0.92 + ((-dy + dx) * TH) / 2 * s;
          ctx.beginPath();
          ctx.moveTo(sx1, sy1);
          ctx.lineTo(sx2, sy2);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = 'rgba(250, 224, 130, 0.72)';
        ctx.lineWidth = 1.3;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx + ex * 0.15, cy + ey * 0.15);
        ctx.lineTo(cx + ex, cy + ey);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    if (nE) drawArm(1, 0);
    if (nW) drawArm(-1, 0);
    if (nS) drawArm(0, 1);
    if (nN) drawArm(0, -1);

    // Night streetlamp glow at connected road nodes
    if (dark && engine.conn[y * N + x] && ((x + y) & 1) === 0) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 8, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Pass 1: Terrain, Roads, Bridges, Highway, Overlays, Chunk boundaries
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const sx = ((x - y) * TW) / 2;
      const sy = ((x + y) * TH) / 2;
      if (!isVisible(sx, sy)) continue;

      const t = engine.type[i];
      const cx = sx;
      const cy = sy + TH / 2;

      if (t === 1) {
        drawRoadTile(x, y, sx, sy, cx, cy, engine.bridge[i] === 1);
        if (view === 4) {
          const d = engine.dens[i];
          const trafficCol =
            d > 3
              ? 'rgba(239, 68, 68, 0.65)'
              : d >= 2
              ? 'rgba(245, 158, 11, 0.55)'
              : engine.conn[i]
              ? 'rgba(34, 197, 94, 0.35)'
              : 'rgba(100, 116, 139, 0.4)';
          drawDiamond(sx, sy, trafficCol);
        }
      } else if (t === 9) {
        drawRiverWaterTile(x, y, sx, sy, cx, cy);
      } else {
        let col: string;
        if (ZONE_GROUND_COLORS[t as keyof typeof ZONE_GROUND_COLORS]) {
          col = ZONE_GROUND_COLORS[t as keyof typeof ZONE_GROUND_COLORS]!;
        } else {
          const f = 0.97 + (engine.vr[i] / 256) * 0.06;
          col = dark
            ? `rgb(${(78 * f) | 0},${(128 * f) | 0},${(74 * f) | 0})`
            : `rgb(${(124 * f) | 0},${(192 * f) | 0},${(106 * f) | 0})`;
        }

        drawDiamond(sx, sy, col, t >= 2 && t <= 4 ? 'rgba(0,0,0,0.12)' : null);
      }

      if (t === 8) {
        const isBridge = engine.isBridgeTile(x, y);
        if (isBridge) {
          ctx.fillStyle = dark ? '#475569' : '#64748b';
          ctx.fillRect(sx - 2, sy + TH, 4, 8);
        }

        ctx.strokeStyle = 'rgba(203, 213, 225, 0.75)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sx - TW * 0.42, sy + TH * 0.42);
        ctx.lineTo(sx + TW * 0.08, sy + TH * 0.92);
        ctx.moveTo(sx - TW * 0.08, sy + TH * 0.08);
        ctx.lineTo(sx + TW * 0.42, sy + TH * 0.58);
        ctx.stroke();

        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - TW / 4, cy - TH / 4);
        ctx.lineTo(cx + TW / 4, cy + TH / 4);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.62)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        for (const off of [-0.14, 0.14]) {
          const ox = -off * (TW / 2);
          const oy = off * (TH / 2);
          ctx.beginPath();
          ctx.moveTo(cx - TW / 4 + ox, cy - TH / 4 + oy);
          ctx.lineTo(cx + TW / 4 + ox, cy + TH / 4 + oy);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        if (isBridge) {
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + TW / 2, sy + TH / 2);
          ctx.moveTo(sx - TW / 2, sy + TH / 2);
          ctx.lineTo(sx, sy + TH);
          ctx.stroke();
        }
      }

      // Layer overlays
      if (view === 1 || view === 2) {
        const covered = view === 1 ? engine.pw[i] === 1 : engine.wt[i] === 1;
        drawDiamond(
          sx,
          sy,
          covered
            ? view === 1
              ? 'rgba(250, 204, 21, 0.38)'
              : 'rgba(56, 189, 248, 0.38)'
            : 'rgba(15, 23, 42, 0.34)'
        );
      } else if (view === 3) {
        const p = engine.pol[i];
        if (p > 1) {
          drawDiamond(sx, sy, `rgba(168, 85, 247, ${Math.min(0.72, p / 32)})`);
        }
      } else if (view === 5) {
        const aura = engine.civicAura[i];
        if (aura > 0.5) {
          drawDiamond(sx, sy, `rgba(16, 185, 129, ${Math.min(0.65, aura / 26)})`);
        } else if (engine.transitMit[i] > 0.05) {
          drawDiamond(sx, sy, `rgba(56, 189, 248, ${Math.min(0.42, engine.transitMit[i] * 0.7)})`);
        }
      }

      if (!engine.inOwn(x, y)) {
        drawDiamond(sx, sy, dark ? 'rgba(6, 11, 19, 0.5)' : 'rgba(20, 30, 45, 0.34)');
      }

      if (t >= 2 && t <= 4 && !engine.lv[i] && engine.zs[i]) {
        drawDiamond(
          sx,
          sy,
          engine.zs[i] === 1 ? 'rgba(239, 68, 68, 0.32)' : 'rgba(245, 158, 11, 0.32)'
        );
      }

      if (x % CH === 0 || y % CH === 0) {
        ctx.strokeStyle = dark ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.58)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (x % CH === 0) {
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - TW / 2, sy + TH / 2);
        }
        if (y % CH === 0) {
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + TW / 2, sy + TH / 2);
        }
        ctx.stroke();
      }
    }
  }

  // Pass 2: Oriented 3D Vehicles & River Boats
  const drawOrientedBox = (
    gx: number,
    gy: number,
    fx: number,
    fy: number,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
    z0: number,
    z1: number,
    col: readonly [number, number, number]
  ) => {
    const rx = -fy;
    const ry = fx;
    const proj = (u: number, v: number, z: number): [number, number] => {
      const px = gx + u * fx + v * rx;
      const py = gy + u * fy + v * ry;
      return [((px - py) * TW) / 2, ((px + py) * TH) / 2 - z];
    };

    const pts = [
      proj(u1, v1, z0),
      proj(u1, v0, z0),
      proj(u0, v0, z0),
      proj(u0, v1, z0),
    ];
    const tops = [
      proj(u1, v1, z1),
      proj(u1, v0, z1),
      proj(u0, v0, z1),
      proj(u0, v1, z1),
    ];

    let maxIdx = 0;
    for (let k = 1; k < 4; k++) {
      if (pts[k][1] > pts[maxIdx][1]) maxIdx = k;
    }
    const prevIdx = (maxIdx + 3) % 4;
    const nextIdx = (maxIdx + 1) % 4;

    ctx.fillStyle = shade(col, dark ? 0.72 : 0.8);
    ctx.beginPath();
    ctx.moveTo(pts[prevIdx][0], pts[prevIdx][1]);
    ctx.lineTo(pts[maxIdx][0], pts[maxIdx][1]);
    ctx.lineTo(tops[maxIdx][0], tops[maxIdx][1]);
    ctx.lineTo(tops[prevIdx][0], tops[prevIdx][1]);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(col, dark ? 0.54 : 0.64);
    ctx.beginPath();
    ctx.moveTo(pts[maxIdx][0], pts[maxIdx][1]);
    ctx.lineTo(pts[nextIdx][0], pts[nextIdx][1]);
    ctx.lineTo(tops[nextIdx][0], tops[nextIdx][1]);
    ctx.lineTo(tops[maxIdx][0], tops[maxIdx][1]);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = shade(col, dark ? 0.98 : 1.08);
    ctx.beginPath();
    ctx.moveTo(tops[0][0], tops[0][1]);
    ctx.lineTo(tops[1][0], tops[1][1]);
    ctx.lineTo(tops[2][0], tops[2][1]);
    ctx.lineTo(tops[3][0], tops[3][1]);
    ctx.closePath();
    ctx.fill();
  };

  // River boats (drawn beneath bridges? Wait: boats pass under bridges if drawn before roads or look neat on river;
  // since terrain pass already ran, draw boats only when not directly under bridge tile!)
  for (const b of engine.boats) {
    const gx = engine.getRiverX(b.y) + (b.dr > 0 ? 0.45 : -0.45);
    const gy = b.y;
    const ti = Math.floor(clamp(gy, 0, N - 1)) * N + Math.floor(clamp(gx, 0, N - 1));
    if (engine.bridge[ti] === 1 || Math.abs(gy - HY) < 0.7) continue;

    const sx = ((gx - gy) * TW) / 2;
    const sy = ((gx + gy) * TH) / 2;
    if (!isVisible(sx, sy)) continue;

    // Wake ripple
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
    ctx.lineWidth = 1.2;
    const wy = gy - b.dr * 0.45;
    const wsx = ((gx - wy) * TW) / 2;
    const wsy = ((gx + wy) * TH) / 2;
    ctx.beginPath();
    ctx.moveTo(wsx - 4, wsy - 1);
    ctx.lineTo(sx, sy);
    ctx.lineTo(wsx + 4, wsy + 1);
    ctx.stroke();

    if (b.kind === 'ferry') {
      drawOrientedBox(gx, gy, 0, b.dr, -0.32, 0.34, -0.14, 0.14, 0.5, 4.2, [245, 248, 252]);
      drawOrientedBox(gx, gy, 0, b.dr, -0.16, 0.2, -0.1, 0.1, 4.2, 7.2, [37, 150, 190]);
    } else {
      const bargeCol = CAR_COLORS[b.col % CAR_COLORS.length];
      drawOrientedBox(gx, gy, 0, b.dr, -0.4, 0.38, -0.16, 0.16, 0.5, 3.4, [96, 108, 122]);
      drawOrientedBox(gx, gy, 0, b.dr, -0.25, 0.15, -0.11, 0.11, 3.4, 6.2, bargeCol);
    }
  }

  const drawVehicle = (
    gx: number,
    gy: number,
    fx: number,
    fy: number,
    colIdx: number,
    kind: 'sedan' | 'truck' | 'bus'
  ) => {
    const sx = ((gx - gy) * TW) / 2;
    const sy = ((gx + gy) * TH) / 2;
    if (!isVisible(sx, sy - TH / 2)) return;

    const paint = CAR_COLORS[colIdx % CAR_COLORS.length];

    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(sx + 1, sy + 1, kind === 'sedan' ? 6 : 8.5, kind === 'sedan' ? 3 : 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    if (kind === 'truck') {
      const cargoCol: [number, number, number] = colIdx % 2 === 0 ? [236, 240, 246] : [206, 214, 224];
      drawOrientedBox(gx, gy, fx, fy, -0.21, 0.04, -0.092, 0.092, 1.0, 6.8, cargoCol);
      drawOrientedBox(gx, gy, fx, fy, 0.05, 0.18, -0.082, 0.082, 0.6, 5.4, paint);
      drawOrientedBox(gx, gy, fx, fy, 0.11, 0.185, -0.072, 0.072, 3.0, 4.6, [45, 62, 82]);
    } else if (kind === 'bus') {
      const busCol: [number, number, number] =
        colIdx % 3 === 0 ? [37, 132, 214] : colIdx % 3 === 1 ? [34, 165, 118] : [234, 168, 42];
      drawOrientedBox(gx, gy, fx, fy, -0.21, 0.21, -0.085, 0.085, 0.6, 6.0, busCol);
      drawOrientedBox(gx, gy, fx, fy, -0.18, 0.205, -0.087, 0.087, 3.1, 4.8, [40, 56, 76]);
      drawOrientedBox(gx, gy, fx, fy, -0.19, 0.19, -0.07, 0.07, 6.0, 6.6, [242, 246, 250]);
    } else {
      drawOrientedBox(gx, gy, fx, fy, -0.145, 0.145, -0.078, 0.078, 0.4, 2.9, paint);
      drawOrientedBox(gx, gy, fx, fy, -0.075, 0.06, -0.064, 0.064, 2.9, 4.8, shadeArr(paint, 1.04));
      drawOrientedBox(gx, gy, fx, fy, -0.055, 0.065, -0.066, 0.066, 3.1, 4.3, [42, 58, 78]);
    }

    const rx = -fy;
    const ry = fx;
    const frontU = kind === 'sedan' ? 0.15 : kind === 'truck' ? 0.185 : 0.215;
    for (const vSide of [-0.045, 0.045]) {
      const hx = gx + frontU * fx + vSide * rx;
      const hy = gy + frontU * fy + vSide * ry;
      const hsx = ((hx - hy) * TW) / 2;
      const hsy = ((hx + hy) * TH) / 2 - 1.6;
      ctx.fillStyle = dark ? '#fef08a' : '#fffbeb';
      ctx.beginPath();
      ctx.arc(hsx, hsy, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  for (const c of engine.cars) {
    const a = c.p[c.k];
    const b = c.p[c.k + 1];
    const ax = a % N;
    const ay = (a / N) | 0;
    const dx = (b % N) - ax;
    const dy = ((b / N) | 0) - ay;
    const len = Math.hypot(dx, dy) || 1;
    const fx = dx / len;
    const fy = dy / len;
    drawVehicle(ax + 0.5 + dx * c.t - dy * 0.18, ay + 0.5 + dy * c.t + dx * 0.18, fx, fy, c.col, c.kind);
  }

  for (const h of engine.hw) {
    drawVehicle(h.x, HY + 0.5 + (h.dr > 0 ? 0.2 : -0.2), h.dr, 0, h.col, h.kind);
  }

  // Pass 3: Trees, Buildings, Utility Structures, 2x2 Landmarks
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const sx = ((x - y) * TW) / 2;
      const sy = ((x + y) * TH) / 2;
      if (!isVisible(sx, sy)) continue;

      const t = engine.type[i];
      const l = engine.lv[i];
      const cx = sx;
      const cy = sy + TH / 2;
      const v = engine.vr[i];
      const anim = engine.buildAnim[i];
      const popScale = anim > 0 ? 1 - anim * 0.28 : 1;

      if (engine.tree[i]) {
        drawTree(cx - 6, cy + 2);
        if (v & 1) drawTree(cx + 8, cy - 3);
      }

      if (t === 5) {
        drawDiamond(sx, sy + 4, '#cbd5e1', null);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 5, 2.5, 0, 0, Math.PI * 2);
        ctx.fill();
        drawTree(cx - 11, cy);
        drawTree(cx + 10, cy - 4);
        drawTree(cx + 1, cy + 7);
      }

      if (t === 2 && l) {
        const c = varyColor(ZONE_BASE_COLORS[2], v);
        if (l === 1) {
          drawBox(cx - 9, cy + 1, 0.34, 9 * popScale, c, 0, true);
          drawPitchedRoof(cx - 9, cy + 1, 0.36, 9 * popScale, 5 * popScale, [196, 102, 76]);
          drawBox(cx + 9, cy - 3, 0.34, 10 * popScale, varyColor(ZONE_BASE_COLORS[2], v >> 2), 0, true);
          drawPitchedRoof(cx + 9, cy - 3, 0.36, 10 * popScale, 5 * popScale, [110, 134, 168]);
        } else if (l === 2) {
          drawBox(cx, cy, 0.62, 24 * popScale, c, 0, true);
        } else {
          drawBox(cx + 6, cy - 3, 0.42, 46 * popScale, varyColor(ZONE_BASE_COLORS[2], v >> 1), 0, true);
          drawBox(cx - 6, cy + 4, 0.4, 34 * popScale, c, 0, true);
        }
      }

      if (t === 3 && l) {
        const c = varyColor(ZONE_BASE_COLORS[3], v);
        if (l === 1) {
          drawBox(cx, cy, 0.7, 12 * popScale, c, 0, true);
        } else if (l === 2) {
          drawBox(cx, cy, 0.72, 26 * popScale, c, 0, true);
        } else {
          const h3 = 46 * popScale;
          drawBox(cx, cy + 2, 0.62, h3, c, 0, true);
          drawBox(cx, cy + 2, 0.34, 7 * popScale, shadeArr(c, 1.1), h3);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy + 2 - h3 - 7 * popScale);
          ctx.lineTo(cx, cy + 2 - h3 - 20 * popScale);
          ctx.stroke();
        }
      }

      if (t === 4 && l) {
        const c = varyColor(ZONE_BASE_COLORS[4], v);
        if (l === 1) {
          drawBox(cx, cy, 0.8, 12 * popScale, c);
        } else {
          drawBox(cx - 8, cy + 3, 0.6, 16 * popScale, c);
          drawBox(cx + 10, cy - 4, 0.4, (l === 2 ? 22 : 26) * popScale, varyColor(ZONE_BASE_COLORS[4], v >> 2));
        }
        if (l === 3) {
          drawBox(cx + 16, cy - 8, 0.16, 40 * popScale, [120, 122, 128]);
          const puff = (time * 14) % 12;
          ctx.fillStyle = 'rgba(232,236,240,0.62)';
          ctx.beginPath();
          ctx.arc(cx + 16 + Math.sin(time * 2) * 3, cy - 52 - puff, 4 + puff / 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (t === 6) {
        drawBox(cx, cy + 3, 0.8, 18 * popScale, ZONE_BASE_COLORS[6], 0, true);
        drawBox(cx - 10, cy + 4, 0.24, 6 * popScale, [234, 179, 8], 18 * popScale);
        drawBox(cx + 10, cy - 3, 0.2, 38 * popScale, [110, 114, 122]);
        const puff = (time * 12) % 14;
        ctx.fillStyle = 'rgba(244,244,248,0.58)';
        ctx.beginPath();
        ctx.arc(cx + 10 + Math.sin(time * 1.5) * 2, cy - 46 - puff, 4.5 + puff / 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 16: Clean Solar & Wind Power Plant (1x1)
      if (t === 16) {
        // Control substation
        drawBox(cx - 10, cy + 4, 0.3, 10 * popScale, [226, 234, 244], 0, true);
        // Tilted blue solar panel rows
        drawBox(cx + 4, cy + 5, 0.38, 3, [37, 99, 235]);
        drawBox(cx + 12, cy + 1, 0.34, 3, [59, 130, 246]);
        // Wind turbine mast
        const hubX = cx - 4;
        const hubY = cy - 34 * popScale;
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(hubX, cy - 2);
        ctx.lineTo(hubX, hubY);
        ctx.stroke();

        // Spinning 3-blade rotor
        const baseAngle = time * 2.7 + (v % 10);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.8;
        for (let b = 0; b < 3; b++) {
          const ang = baseAngle + (b * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(hubX, hubY);
          ctx.lineTo(hubX + Math.cos(ang) * 12, hubY + Math.sin(ang) * 12);
          ctx.stroke();
        }
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(hubX, hubY, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      if (t === 7) {
        drawBox(cx, cy, 0.28, 26 * popScale, [188, 194, 204]);
        drawBox(cx, cy, 0.6, 12 * popScale, ZONE_BASE_COLORS[7], 26 * popScale);
        drawBox(cx, cy, 0.36, 3 * popScale, [224, 238, 250], 38 * popScale);
      }

      // 10: School (1x1)
      if (t === 10) {
        drawBox(cx - 6, cy + 2, 0.56, 14 * popScale, [196, 108, 80], 0, true);
        drawPitchedRoof(cx - 6, cy + 2, 0.58, 14 * popScale, 7, [82, 92, 110]);
        drawBox(cx + 9, cy - 4, 0.26, 26 * popScale, [184, 96, 70], 0, true);
        drawPitchedRoof(cx + 9, cy - 4, 0.28, 26 * popScale, 7, [66, 76, 94]);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(cx + 9, cy - 23 * popScale, 2.5, 0, Math.PI * 2);
        ctx.fill();
        drawTree(cx - 14, cy + 6, 0.8);
      }

      // 11: Hospital (1x1)
      if (t === 11) {
        drawBox(cx, cy, 0.78, 24 * popScale, [238, 242, 247], 0, true);
        drawBox(cx - 8, cy + 3, 0.42, 10 * popScale, [226, 232, 240], 24 * popScale);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(cx + 3, cy - 29 * popScale, 8, 2.6);
        ctx.fillRect(cx + 5.7, cy - 31.7 * popScale, 2.6, 8);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(cx - 8, cy - 32 * popScale, 6, 3, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 12: Transit Hub Station (1x1)
      if (t === 12) {
        drawBox(cx, cy + 2, 0.85, 6 * popScale, [148, 163, 184]);
        drawBox(cx, cy + 2, 0.7, 13 * popScale, [120, 178, 224], 6 * popScale, true);
        drawBox(cx - 2, cy + 2, 0.52, 4 * popScale, [226, 242, 255], 19 * popScale);
        if (engine.visitors[i] > 10) {
          drawCrowdDots(cx, cy + 8, engine.visitors[i], 14, 6);
        }
      }

      // 17: Fire & Safety Station (1x1)
      if (t === 17) {
        drawBox(cx - 3, cy + 2, 0.72, 14 * popScale, [216, 76, 66], 0, true);
        drawBox(cx + 10, cy - 4, 0.25, 28 * popScale, [196, 66, 56], 0, true);
        // Garage bay doors
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(cx - 10, cy + 1, 5, 6);
        ctx.fillRect(cx - 3, cy + 4, 5, 6);
        // Beacon on hose tower
        ctx.fillStyle = dark ? '#fca5a5' : '#ef4444';
        ctx.beginPath();
        ctx.arc(cx + 10, cy - 33 * popScale, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2x2 Large Landmarks — rendered at frontmost tile part === 3
      if (is2x2Tile(t) && engine.part[i] === 3) {
        const anchor = engine.getAnchor(x, y);
        const aIdx = anchor.y * N + anchor.x;
        const mx = cx;
        const my = cy - TH / 2;
        const visCount = engine.visitors[aIdx];
        const utils = engine.hasUtilitiesForFootprint(anchor.x, anchor.y, 2);
        const roadOk = engine.nearRoadForFootprint(anchor.x, anchor.y, 2) >= 0;

        if (t === 13) {
          // Shopping Mall (2x2)
          drawBox(mx, my + 2, 1.62, 16 * popScale, [228, 232, 238], 0, true);
          drawBox(mx, my - 2, 1.15, 11 * popScale, [110, 180, 236], 16 * popScale, true);
          drawBox(mx, my - 2, 0.65, 5 * popScale, [175, 224, 252], 27 * popScale);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(mx - 12, my + 12, 8, 4);
          ctx.fillStyle = '#3b82f6';
          ctx.fillRect(mx - 4, my + 14, 8, 4);
          ctx.fillStyle = '#eab308';
          ctx.fillRect(mx + 4, my + 12, 8, 4);
          drawTree(mx - 36, my + 8, 0.85);
          drawTree(mx + 36, my + 8, 0.85);
          if (visCount > 15) {
            drawCrowdDots(mx, my + 22, visCount, 24, 10);
          }
        } else if (t === 14) {
          // Stadium (2x2)
          ctx.fillStyle = dark ? 'rgba(0,0,0,0.35)' : 'rgba(15,25,38,0.2)';
          ctx.beginPath();
          ctx.ellipse(mx + 5, my + 4, 52, 26, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.ellipse(mx, my + 2, 48, 24, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.ellipse(mx, my - 6, 48, 24, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.ellipse(mx, my - 12, 46, 23, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#3b82f6';
          ctx.beginPath();
          ctx.ellipse(mx, my - 11, 35, 17, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.ellipse(mx, my - 9, 25, 12, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.ellipse(mx, my - 9, 5, 2.5, 0, 0, Math.PI * 2);
          ctx.stroke();

          const towers: [number, number][] = [
            [mx - 38, my - 10],
            [mx + 38, my - 10],
            [mx - 20, my - 26],
            [mx + 20, my + 6],
          ];
          for (const [tx, ty] of towers) {
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(tx, ty - 18);
            ctx.stroke();

            ctx.fillStyle = visCount > 20 || dark ? '#fef08a' : '#e2e8f0';
            ctx.fillRect(tx - 4, ty - 20, 8, 3);
            if (visCount > 20 && dark) {
              ctx.fillStyle = 'rgba(254, 240, 138, 0.25)';
              ctx.beginPath();
              ctx.arc(tx, ty - 18, 8, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          if (visCount > 20) {
            drawCrowdDots(mx, my + 16, visCount, 30, 10);
          }
        } else if (t === 15) {
          // Central Plaza (2x2)
          ctx.fillStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(mx, my - TH);
          ctx.lineTo(mx + TW * 0.72, my);
          ctx.lineTo(mx, my + TH);
          ctx.lineTo(mx - TW * 0.72, my);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.ellipse(mx + 18, my - 2, 13, 6.5, 0.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#94a3b8';
          ctx.beginPath();
          ctx.ellipse(mx - 4, my + 1, 13, 6.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#60a5fa';
          ctx.beginPath();
          ctx.ellipse(mx - 4, my, 10, 4.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f1f5f9';
          ctx.fillRect(mx - 5.5, my - 9, 3, 9);
          ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
          const sp = Math.abs(Math.sin(time * 4)) * 4;
          ctx.beginPath();
          ctx.arc(mx - 4, my - 11 - sp, 2.2, 0, Math.PI * 2);
          ctx.fill();

          drawTree(mx - 30, my - 4, 0.95);
          drawTree(mx + 2, my - 22, 0.95);
          drawTree(mx - 18, my + 18, 0.95);
          drawTree(mx + 28, my + 12, 0.9);
          if (visCount > 10) {
            drawCrowdDots(mx, my + 4, visCount, 24, 11);
          }
        } else if (t === 18) {
          // University Campus (2x2)
          drawBox(mx - 12, my + 2, 0.78, 22 * popScale, [178, 102, 78], 0, true);
          drawPitchedRoof(mx - 12, my + 2, 0.8, 22 * popScale, 9, [72, 84, 104]);
          // Domed rotunda hall
          drawBox(mx + 14, my - 4, 0.62, 18 * popScale, [224, 218, 206], 0, true);
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.ellipse(mx + 14, my - 25 * popScale, 12, 7, 0, Math.PI, Math.PI * 2);
          ctx.fill();
          // Clock spire
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(mx - 12, my - 20 * popScale, 3, 0, Math.PI * 2);
          ctx.fill();

          drawTree(mx - 32, my + 10, 0.85);
          drawTree(mx + 30, my + 12, 0.85);
          drawTree(mx + 2, my + 20, 0.8);
          if (visCount > 12) {
            drawCrowdDots(mx, my + 16, visCount, 25, 10);
          }
        } else if (t === 19) {
          // City Hall Tower (2x2)
          drawBox(mx, my + 2, 1.56, 10 * popScale, [226, 232, 240], 0, true);
          drawBox(mx, my, 1.05, 22 * popScale, [196, 212, 232], 10 * popScale, true);
          drawBox(mx, my - 2, 0.68, 44 * popScale, [96, 165, 224], 32 * popScale, true);
          drawBox(mx, my - 2, 0.36, 10 * popScale, [250, 204, 21], 76 * popScale);
          const spireTop = my - 2 - (86 + 22) * popScale;
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(mx, my - 2 - 86 * popScale);
          ctx.lineTo(mx, spireTop);
          ctx.stroke();

          ctx.fillStyle = dark ? '#fde047' : '#f59e0b';
          ctx.beginPath();
          ctx.arc(mx, spireTop, 3, 0, Math.PI * 2);
          ctx.fill();

          drawTree(mx - 36, my + 8, 0.85);
          drawTree(mx + 36, my + 8, 0.85);
          if (visCount > 15) {
            drawCrowdDots(mx, my + 20, visCount, 26, 10);
          }
        }

        if (!utils.power || !utils.water || !roadOk) {
          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 5);
          ctx.font = '16px sans-serif';
          const badge = !roadOk ? '🛣️' : !utils.power ? '⚡' : '💧';
          ctx.fillText(badge, mx - 8, my - 44);
          ctx.globalAlpha = 1;
        }
      }

      // 1x1 civic utility badge check
      if (isCivicOrLandmark(t) && !is2x2Tile(t)) {
        const roadOk = engine.nearRoad(x, y) >= 0;
        if (!engine.pw[i] || !engine.wt[i] || !roadOk) {
          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 5);
          ctx.font = '15px sans-serif';
          const badge = !roadOk ? '🛣️' : !engine.pw[i] ? '⚡' : '💧';
          ctx.fillText(badge, cx - 8, cy - 38);
          ctx.globalAlpha = 1;
        }
      }

      if (t >= 2 && t <= 4 && l && (!engine.pw[i] || !engine.wt[i])) {
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 5);
        ctx.font = '15px sans-serif';
        ctx.fillText(engine.pw[i] ? '💧' : '⚡', cx - 8, cy - 34 - l * 10);
        ctx.globalAlpha = 1;
      } else if (l && engine.oc[i] < 0.1 && t < 5) {
        ctx.globalAlpha = 0.85;
        ctx.font = 'bold 11px sans-serif';
        ctx.fillStyle = '#fef08a';
        ctx.fillText('空', cx - 5, cy - 30 - l * 10);
        ctx.globalAlpha = 1;
      }
    }
  }

  // Pass 3.5: Soft drifting cloud shadows & Sky Planes/Helicopters
  for (let c = 0; c < 4; c++) {
    const cgx = ((time * 1.1 + c * 28) % (N + 20)) - 10;
    const cgy = 14 + c * 21;
    const csx = ((cgx - cgy) * TW) / 2;
    const csy = ((cgx + cgy) * TH) / 2;
    if (!isVisible(csx, csy)) continue;
    ctx.fillStyle = dark ? 'rgba(2, 6, 23, 0.12)' : 'rgba(15, 23, 42, 0.055)';
    ctx.beginPath();
    ctx.ellipse(csx, csy, 110, 48, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const pl of engine.planes) {
    const psx = ((pl.x - pl.y) * TW) / 2;
    const psy = ((pl.x + pl.y) * TH) / 2;
    const alt = pl.kind === 'plane' ? 115 : 75;
    if (!isVisible(psx, psy)) continue;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.beginPath();
    ctx.ellipse(psx + 28, psy + 14, pl.kind === 'plane' ? 11 : 6, pl.kind === 'plane' ? 4.5 : 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const dirX = pl.vx >= 0 ? 1 : -1;
    const ay = psy - alt;
    if (pl.kind === 'plane') {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(psx, ay, 14, 3.8, 0.18 * dirX, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(psx - 2, ay);
      ctx.lineTo(psx - 10 * dirX, ay - 9);
      ctx.lineTo(psx + 4 * dirX, ay);
      ctx.lineTo(psx - 8 * dirX, ay + 9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(psx - 12 * dirX, ay - 4, 4, 4);
    } else {
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.ellipse(psx, ay, 7.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(psx - 8 * dirX, ay);
      ctx.lineTo(psx - 14 * dirX, ay - 1);
      ctx.stroke();
      const rot = Math.sin(time * 28) * 11;
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(psx - rot, ay - 5);
      ctx.lineTo(psx + rot, ay - 3);
      ctx.stroke();
    }
  }

  // Pass 4: Selected tile outline (supports 2x2)
  if (selectedTile) {
    const selIdx = selectedTile.y * N + selectedTile.x;
    const t = engine.type[selIdx];
    if (is2x2Tile(t)) {
      const anchor = engine.getAnchor(selectedTile.x, selectedTile.y);
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const sx = ((anchor.x + dx - (anchor.y + dy)) * TW) / 2;
          const sy = ((anchor.x + dx + anchor.y + dy) * TH) / 2;
          drawDiamond(sx, sy, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 2);
        }
      }
    } else {
      const sx = ((selectedTile.x - selectedTile.y) * TW) / 2;
      const sy = ((selectedTile.x + selectedTile.y) * TH) / 2;
      drawDiamond(sx, sy, 'rgba(56, 189, 248, 0.2)', '#38bdf8', 2);
    }
  }

  // Pass 5: Hover & Placement Preview
  if (hover && tool !== 'p') {
    if (tool === 'x') {
      if (!engine.inOwn(hover.x, hover.y)) {
        const x0 = (hover.x >> 5) << 5;
        const y0 = (hover.y >> 5) << 5;
        for (let y = y0; y < y0 + CH; y++) {
          for (let x = x0; x < x0 + CH; x++) {
            drawDiamond(((x - y) * TW) / 2, ((x + y) * TH) / 2, 'rgba(250, 204, 21, 0.26)');
          }
        }
      }
    } else {
      const cs = engine.cellsFor(hover, tool, brushSize);
      const hoverIdx = hover.y * N + hover.x;
      const isBridgeHover = tool === 1 && engine.type[hoverIdx] === 9;
      const cost = isBridgeHover ? BRIDGE_COST : (TOOL_COST[tool] ?? 0);
      const is2x2 = typeof tool === 'number' && is2x2Tile(tool);
      const valid2x2 = is2x2 ? engine.canPlace2x2(hover.x, hover.y).ok : true;
      const canAfford = engine.money >= cost && valid2x2;

      const radius =
        tool === 6
          ? POWER_RADIUS
          : tool === 16
          ? SOLAR_POWER_RADIUS
          : tool === 7
          ? WATER_RADIUS
          : typeof tool === 'number'
          ? FACILITY_RADIUS[tool as TileKind]
          : undefined;

      if (radius) {
        const cxH = hover.x + (is2x2 ? 0.5 : 0);
        const cyH = hover.y + (is2x2 ? 0.5 : 0);
        const previewCol =
          tool === 6 || tool === 16
            ? 'rgba(250, 204, 21, 0.2)'
            : tool === 7
            ? 'rgba(56, 189, 248, 0.2)'
            : 'rgba(16, 185, 129, 0.18)';

        for (let y = Math.max(0, Math.floor(cyH - radius)); y <= Math.min(N - 1, Math.ceil(cyH + radius)); y++) {
          for (let x = Math.max(0, Math.floor(cxH - radius)); x <= Math.min(N - 1, Math.ceil(cxH + radius)); x++) {
            if ((x - cxH) ** 2 + (y - cyH) ** 2 <= radius * radius) {
              drawDiamond(((x - y) * TW) / 2, ((x + y) * TH) / 2, previewCol);
            }
          }
        }
      }

      for (const q of cs) {
        drawDiamond(
          ((q.x - q.y) * TW) / 2,
          ((q.x + q.y) * TH) / 2,
          canAfford
            ? isBridgeHover
              ? 'rgba(56, 189, 248, 0.36)'
              : 'rgba(255,255,255,0.32)'
            : 'rgba(239,68,68,0.44)',
          canAfford ? (isBridgeHover ? '#38bdf8' : '#ffffff') : '#ef4444',
          1.5
        );
      }
    }
  } else if (hover && tool === 'p') {
    const sx = ((hover.x - hover.y) * TW) / 2;
    const sy = ((hover.x + hover.y) * TH) / 2;
    drawDiamond(sx, sy, 'rgba(255,255,255,0.16)', 'rgba(255,255,255,0.6)', 1.2);
  }

  // Pass 6: Floating World Effects
  if (engine.effects.length > 0) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 12px sans-serif';
    for (const ef of engine.effects) {
      const p = ef.age / ef.ttl;
      const sx = ((ef.gx - ef.gy) * TW) / 2;
      const sy = ((ef.gx + ef.gy) * TH) / 2 - 22 - p * 26;
      if (!isVisible(sx, sy)) continue;
      ctx.globalAlpha = Math.max(0, 1 - p * p);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.strokeText(ef.text, sx, sy);
      ctx.fillStyle = ef.color;
      ctx.fillText(ef.text, sx, sy);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'start';
  }
}

function shadeArr(c: readonly [number, number, number], f: number): [number, number, number] {
  return [
    Math.min(255, (c[0] * f) | 0),
    Math.min(255, (c[1] * f) | 0),
    Math.min(255, (c[2] * f) | 0),
  ];
}
