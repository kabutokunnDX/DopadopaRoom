import {
  BRIDGE_COST,
  CHUNKS_PER_SIDE,
  CHUNK_SIZE,
  CIVIC_UPKEEP,
  D4,
  FACILITY_RADIUS,
  GRID_SIZE,
  HIGHWAY_Y,
  LOAN_OFFERS,
  MAX_ACTIVE_LOANS,
  MAX_TOTAL_DEBT,
  MILESTONES,
  MISSIONS,
  ORDINANCES,
  POWER_RADIUS,
  SAVE_STORAGE_KEY,
  SOLAR_POWER_RADIUS,
  TILE_NAMES,
  TOOL_COST,
  WATER_RADIUS,
  ZONE_CAPACITY,
  getCityRank,
  is2x2Tile,
  isCivicOrLandmark,
} from './constants';
import type {
  BoatAgent,
  BudgetBreakdown,
  CarAgent,
  CityStats,
  FloatingEffect,
  GameSpeed,
  GridPoint,
  HighwayCar,
  HudSnapshot,
  LoanRecord,
  MissionDef,
  MissionStatus,
  OrdinanceId,
  PaintResult,
  SkyPlane,
  TileInspectInfo,
  TileKind,
  ToolId,
  VehicleKind,
} from './types';

const N = GRID_SIZE;
const NN = N * N;
const NC = CHUNKS_PER_SIDE;
const HY = HIGHWAY_Y;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function uint8ToB64(arr: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < arr.length; i += step) {
    bin += String.fromCharCode(...arr.subarray(i, i + step));
  }
  return btoa(bin);
}

function b64ToUint8(b64: string, len: number): Uint8Array | null {
  try {
    const bin = atob(b64);
    if (bin.length !== len) return null;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function float32ToB64(arr: Float32Array): string {
  return uint8ToB64(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
}

function b64ToFloat32(b64: string, len: number): Float32Array | null {
  const bytes = b64ToUint8(b64, len * 4);
  if (!bytes) return null;
  return new Float32Array(bytes.buffer);
}

interface SerializedCity {
  version: 1;
  cityName?: string;
  money: number;
  day: number;
  tax: number;
  lastNet: number;
  milestones: number[];
  reachedMilestones: number[];
  type: string;
  lv: string;
  tree: string;
  vr: string;
  oc: string;
  own: string;
  part?: string;
  bridge?: string;
  loans?: LoanRecord[];
  ordinances?: OrdinanceId[];
  completedMissions?: string[];
}

interface GatheringDestination {
  roadIdx: number;
  weight: number;
  tileType: TileKind;
}

export class CityEngine {
  public readonly type = new Uint8Array(NN);
  public readonly part = new Uint8Array(NN); // 2x2 sub-index: 0=(0,0), 1=(1,0), 2=(0,1), 3=(1,1)
  public readonly bridge = new Uint8Array(NN); // 1 = player road bridge over river tile
  public readonly lv = new Uint8Array(NN);
  public readonly tree = new Uint8Array(NN);
  public readonly pw = new Uint8Array(NN);
  public readonly wt = new Uint8Array(NN);
  public readonly vr = new Uint8Array(NN);
  public readonly conn = new Uint8Array(NN);
  public readonly zs = new Uint8Array(NN);
  public readonly dens = new Uint8Array(NN);
  public readonly oc = new Float32Array(NN);
  public readonly hl = new Float32Array(NN);
  public readonly pol = new Float32Array(NN);
  public readonly civicAura = new Float32Array(NN);
  public readonly schoolAura = new Float32Array(NN);
  public readonly hospitalAura = new Float32Array(NN);
  public readonly safetyAura = new Float32Array(NN);
  public readonly transitMit = new Float32Array(NN);
  public readonly visitors = new Float32Array(NN);
  public readonly buildAnim = new Float32Array(NN);
  public readonly own = new Uint8Array(NC * NC);

  private readonly par = new Int32Array(NN);
  private readonly stamp = new Int32Array(NN);
  private stampId = 0;

  public cityName = 'ニュータウン';
  public money = 20000;
  public day = 0;
  public speed: GameSpeed = 1;
  public tax = 9;
  public jam = 0;
  public lastNet = 0;
  public ramps: number[] = [];
  public cars: CarAgent[] = [];
  public hw: HighwayCar[] = [];
  public boats: BoatAgent[] = [];
  public planes: SkyPlane[] = [];
  public effects: FloatingEffect[] = [];
  public riverXs: number[] = new Array(N).fill(72);

  public dem: [number, number, number] = [0, 0, 0];
  public stats: CityStats = {
    pop: 0,
    cj: 0,
    ij: 0,
    hap: 50,
    un: 0,
    cR: 0,
    cC: 0,
    cI: 0,
    totalVisitors: 0,
  };

  private readonly buildingsByType: Record<2 | 3 | 4, number[]> = {
    2: [],
    3: [],
    4: [],
  };
  private gatheringDests: GatheringDestination[] = [];

  private pendingMilestones: number[] = [...MILESTONES];
  public reachedMilestones: number[] = [];
  public loans: LoanRecord[] = [];
  public activeOrdinances: OrdinanceId[] = [];
  public completedMissions: string[] = [];

  private bridgeCountCached = 0;
  private solarCountCached = 0;
  private civicServiceCountCached = 0;
  private grandLandmarkCountCached = 0;
  private totalBuildingsCached = 0;

  public onMilestone?: (pop: number) => void;
  public onDeficit?: () => void;
  public onLoanPaidOff?: (label: string) => void;
  public onMissionComplete?: (mission: MissionDef) => void;

  constructor() {
    this.initNewMap();
  }

  public initNewMap() {
    this.type.fill(0);
    this.part.fill(0);
    this.bridge.fill(0);
    this.lv.fill(0);
    this.tree.fill(0);
    this.pw.fill(0);
    this.wt.fill(0);
    this.conn.fill(0);
    this.zs.fill(0);
    this.dens.fill(0);
    this.oc.fill(0);
    this.hl.fill(0);
    this.pol.fill(0);
    this.civicAura.fill(0);
    this.schoolAura.fill(0);
    this.hospitalAura.fill(0);
    this.safetyAura.fill(0);
    this.transitMit.fill(0);
    this.visitors.fill(0);
    this.buildAnim.fill(0);
    this.own.fill(0);
    this.own[4] = 1;

    this.money = 20000;
    this.day = 0;
    this.speed = 1;
    this.tax = 9;
    this.jam = 0;
    this.lastNet = 0;
    this.cars = [];
    this.hw = [];
    this.boats = [];
    this.planes = [];
    this.effects = [];
    this.gatheringDests = [];
    this.pendingMilestones = [...MILESTONES];
    this.reachedMilestones = [];
    this.loans = [];
    this.activeOrdinances = [];
    this.completedMissions = [];

    const riverPhase = Math.random() * 4;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = y * N + x;
        this.vr[i] = (Math.random() * 256) | 0;
        const rc = 72 + Math.sin(y * 0.12 + riverPhase) * 7 + Math.sin(y * 0.05) * 6;
        if (Math.abs(x - rc) < 2.2) {
          this.type[i] = 9;
        } else if (Math.random() < 0.07) {
          this.tree[i] = 1;
        }
      }
    }

    for (let x = 0; x < N; x++) {
      const i = HY * N + x;
      this.type[i] = 8;
      this.tree[i] = 0;
    }

    // Starting Power Plant and Water Tower in center chunk
    this.type[41 * N + 44] = 6;
    this.tree[41 * N + 44] = 0;
    this.type[41 * N + 48] = 7;
    this.tree[41 * N + 48] = 0;

    this.computeRiverPath();
    this.calcCov();
    this.computeConn();
    this.computeStats();
  }

  private computeRiverPath() {
    let lastX = 72;
    for (let y = 0; y < N; y++) {
      let sum = 0;
      let cnt = 0;
      for (let x = 0; x < N; x++) {
        const idx = y * N + x;
        if (this.type[idx] === 9 || this.bridge[idx] === 1) {
          sum += x;
          cnt++;
        }
      }
      if (cnt > 0) {
        lastX = sum / cnt;
      }
      this.riverXs[y] = lastX;
    }
  }

  public getRiverX(y: number): number {
    const clampedY = clamp(y, 0, N - 1.001);
    const y0 = Math.floor(clampedY);
    const y1 = Math.min(N - 1, y0 + 1);
    const f = clampedY - y0;
    return this.riverXs[y0] * (1 - f) + this.riverXs[y1] * f;
  }

  public hasOrdinance(id: OrdinanceId): boolean {
    return this.activeOrdinances.includes(id);
  }

  public toggleOrdinance(id: OrdinanceId): { active: boolean; def: (typeof ORDINANCES)[number] } {
    const def = ORDINANCES.find((o) => o.id === id)!;
    const idx = this.activeOrdinances.indexOf(id);
    if (idx >= 0) {
      this.activeOrdinances.splice(idx, 1);
      this.computeStats();
      return { active: false, def };
    }
    this.activeOrdinances.push(id);
    this.computeStats();
    return { active: true, def };
  }

  public addEffect(gx: number, gy: number, text: string, color: string, ttl = 1.6) {
    if (this.effects.length > 24) this.effects.shift();
    this.effects.push({ gx, gy, text, color, age: 0, ttl });
  }

  public inOwn(x: number, y: number): boolean {
    if (x < 0 || y < 0 || x >= N || y >= N) return false;
    return this.own[(y >> 5) * NC + (x >> 5)] === 1;
  }

  public getExpandCost(): number {
    let count = 0;
    for (let i = 0; i < this.own.length; i++) count += this.own[i];
    return 3000 + 2500 * count;
  }

  public isBridgeTile(x: number, y: number): boolean {
    const idx = y * N + x;
    if (this.bridge[idx] === 1) return true;
    if (y !== HY) return false;
    for (const dy of [-1, 1] as const) {
      const ny: number = y + dy;
      if (ny >= 0 && ny < N) {
        const nIdx = ny * N + x;
        if (this.type[nIdx] === 9 || this.bridge[nIdx] === 1) return true;
      }
    }
    return false;
  }

  public getAnchor(x: number, y: number): GridPoint {
    const i = y * N + x;
    if (!is2x2Tile(this.type[i])) return { x, y };
    const p = this.part[i];
    return {
      x: x - (p & 1),
      y: y - ((p >> 1) & 1),
    };
  }

  public cellsFor(target: GridPoint, tool: ToolId, brushSize: 1 | 3): GridPoint[] {
    if (typeof tool === 'number' && is2x2Tile(tool)) {
      const out: GridPoint[] = [];
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const x = target.x + dx;
          const y = target.y + dy;
          if (x >= 0 && y >= 0 && x < N && y < N) out.push({ x, y });
        }
      }
      return out;
    }
    const k = typeof tool === 'number' && tool >= 2 && tool <= 5 ? brushSize : 1;
    const out: GridPoint[] = [];
    const h = k >> 1;
    for (let a = 0; a < k; a++) {
      for (let b = 0; b < k; b++) {
        const x = target.x + a - h;
        const y = target.y + b - h;
        if (x >= 0 && y >= 0 && x < N && y < N) out.push({ x, y });
      }
    }
    return out;
  }

  public canPlace2x2(x: number, y: number): { ok: boolean; reason?: string } {
    if (x < 0 || y < 0 || x + 1 >= N || y + 1 >= N) {
      return { ok: false, reason: 'マップ端のため2×2施設を置けません' };
    }
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (!this.inOwn(nx, ny)) {
          return { ok: false, reason: '未開放エリアにかかっています' };
        }
        if (this.type[ny * N + nx] !== 0) {
          return { ok: false, reason: '2×2の空き地が必要です（道路や川には置けません）' };
        }
      }
    }
    return { ok: true };
  }

  public bresenhamLine(a: GridPoint, b: GridPoint): GridPoint[] {
    const r: GridPoint[] = [];
    let x = a.x;
    let y = a.y;
    const dx = Math.abs(b.x - x);
    const dy = -Math.abs(b.y - y);
    const sx = x < b.x ? 1 : -1;
    const sy = y < b.y ? 1 : -1;
    let e = dx + dy;
    for (;;) {
      r.push({ x, y });
      if (x === b.x && y === b.y) break;
      const e2 = 2 * e;
      if (e2 >= dy) {
        e += dy;
        x += sx;
      }
      if (e2 <= dx) {
        e += dx;
        y += sy;
      }
    }
    return r;
  }

  private clearTile(i: number) {
    this.lv[i] = 0;
    this.oc[i] = 0;
    this.tree[i] = 0;
    this.part[i] = 0;
    this.visitors[i] = 0;
  }

  private spend(cost: number): boolean {
    if (this.money < cost) return false;
    this.money -= cost;
    return true;
  }

  public paintStroke(
    from: GridPoint | null,
    to: GridPoint,
    tool: ToolId,
    brushSize: 1 | 3,
    first: boolean
  ): PaintResult {
    const result: PaintResult = { placed: 0, expanded: false, demolished: 0, bridgesBuilt: 0 };
    if (tool === 'p') return result;
    if (tool === 'x' && !first) return result;

    // 2x2 facilities and utilities only place on click or single-point anchor
    const isSingleStamp =
      tool === 'x' ||
      (typeof tool === 'number' && (tool === 6 || tool === 7 || tool === 16 || isCivicOrLandmark(tool)));

    if (isSingleStamp && !first) return result;

    const seg = from && !isSingleStamp ? this.bresenhamLine(from, to) : [to];
    let dirtyMask = 0;

    for (const s of seg) {
      if (typeof tool === 'number' && is2x2Tile(tool)) {
        const res = this.placeCell(s.x, s.y, tool, first);
        dirtyMask |= res.mask;
        if (res.placed) result.placed++;
        if (res.error && !result.errorToast) result.errorToast = res.error;
        continue;
      }

      const cells = this.cellsFor(s, tool, brushSize);
      for (const c of cells) {
        const res = this.placeCell(c.x, c.y, tool, first);
        dirtyMask |= res.mask;
        if (res.placed) result.placed++;
        if (res.bridgeBuilt) result.bridgesBuilt++;
        if (res.demolished) result.demolished++;
        if (res.expanded) {
          result.expanded = true;
          result.infoToast = 'エリアを開放しました。道路や橋・発電所・給水塔をつなごう';
        }
        if (res.error && !result.errorToast) {
          result.errorToast = res.error;
        }
      }
    }

    if (dirtyMask & 1) this.calcCov();
    if (dirtyMask & 2) this.computeConn();
    if (result.placed || result.demolished || result.expanded) {
      this.computeStats();
      this.evaluateMissions();
    }

    return result;
  }

  private placeCell(
    x: number,
    y: number,
    tool: ToolId,
    first: boolean
  ): {
    mask: number;
    placed?: boolean;
    bridgeBuilt?: boolean;
    demolished?: boolean;
    expanded?: boolean;
    error?: string;
  } {
    const i = y * N + x;
    const t = this.type[i];

    if (tool === 'x') {
      if (!first || this.inOwn(x, y)) return { mask: 0 };
      const cx = x >> 5;
      const cy = y >> 5;
      const adjacentOwned = D4.some(([dx, dy]) => {
        const nx = cx + dx;
        const ny = cy + dy;
        return nx >= 0 && ny >= 0 && nx < NC && ny < NC && this.own[ny * NC + nx] === 1;
      });
      if (!adjacentOwned) {
        return { mask: 0, error: '隣り合ったエリアだけ開放できます' };
      }
      const cost = this.getExpandCost();
      if (!this.spend(cost)) {
        return { mask: 0, error: `資金が足りません（拡張には $${cost.toLocaleString()} 必要）` };
      }
      this.own[cy * NC + cx] = 1;
      this.addEffect(x + 0.5, y + 0.5, 'エリア開放!', '#10b981', 1.8);
      return { mask: 2, expanded: true };
    }

    if (!this.inOwn(x, y)) {
      return { mask: 0, error: first ? '未開放エリアです。拡張ツールで開放できます' : undefined };
    }

    if (t === 8) return { mask: 0 };

    if (tool === 'b') {
      if (t === 9 || (!t && !this.tree[i])) return { mask: 0 };
      if (!this.spend(2)) return { mask: 0, error: '資金が足りません' };

      if (this.bridge[i] === 1) {
        this.bridge[i] = 0;
        this.type[i] = 9;
        this.clearTile(i);
        return { mask: 2, demolished: true };
      }

      if (is2x2Tile(t)) {
        const { x: ax, y: ay } = this.getAnchor(x, y);
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = (ay + dy) * N + (ax + dx);
            this.type[idx] = 0;
            this.clearTile(idx);
          }
        }
        return { mask: 1, demolished: true };
      }

      this.type[i] = 0;
      this.clearTile(i);
      const mask = (t === 6 || t === 7 || t === 16 ? 1 : 0) | (t === 1 ? 2 : 0);
      return { mask, demolished: true };
    }

    // Build road or bridge over river
    if (tool === 1) {
      if (t === 9) {
        if (!this.spend(BRIDGE_COST)) {
          return { mask: 0, error: first ? `橋の建設には $${BRIDGE_COST} 必要です` : undefined };
        }
        this.type[i] = 1;
        this.bridge[i] = 1;
        this.clearTile(i);
        this.buildAnim[i] = 1;
        this.addEffect(x + 0.5, y + 0.5, `橋 -$${BRIDGE_COST}`, '#38bdf8', 1.2);
        return { mask: 2, placed: true, bridgeBuilt: true };
      }
      if (t === 1 || t >= 6) return { mask: 0 };
      if (!this.spend(10)) return { mask: 0, error: '資金が足りません' };
      this.type[i] = 1;
      this.bridge[i] = 0;
      this.clearTile(i);
      this.buildAnim[i] = 0.7;
      return { mask: 2, placed: true };
    }

    if (t === 9) return { mask: 0 };

    if (typeof tool === 'number' && tool >= 2 && tool <= 5) {
      if (t === tool || t === 1 || t >= 6) return { mask: 0 };
      const cost = TOOL_COST[tool] ?? 20;
      if (!this.spend(cost)) return { mask: 0, error: '資金が足りません' };
      this.type[i] = tool;
      this.clearTile(i);
      this.buildAnim[i] = 0.65;
      return { mask: 0, placed: true };
    }

    if (tool === 6 || tool === 7 || tool === 16) {
      if (t !== 0) return { mask: 0, error: first ? '空き地にのみ建設できます' : undefined };
      const cost = TOOL_COST[tool] ?? 300;
      if (!this.spend(cost)) {
        return { mask: 0, error: `資金が足りません（$${cost.toLocaleString()} 必要）` };
      }
      this.type[i] = tool;
      this.tree[i] = 0;
      this.part[i] = 0;
      this.buildAnim[i] = 1;
      this.addEffect(x + 0.5, y + 0.5, `${TILE_NAMES[tool]}`, '#facc15', 1.4);
      return { mask: 1, placed: true };
    }

    if (typeof tool === 'number' && isCivicOrLandmark(tool)) {
      const cost = TOOL_COST[tool] ?? 500;
      if (is2x2Tile(tool)) {
        const check = this.canPlace2x2(x, y);
        if (!check.ok) {
          return { mask: 0, error: check.reason };
        }
        if (!this.spend(cost)) {
          return { mask: 0, error: `資金が足りません（$${cost.toLocaleString()} 必要）` };
        }
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const idx = (y + dy) * N + (x + dx);
            this.type[idx] = tool;
            this.part[idx] = (dy << 1) | dx;
            this.tree[idx] = 0;
            this.lv[idx] = 1;
            this.oc[idx] = 1;
            this.visitors[idx] = 0;
            this.buildAnim[idx] = 1;
          }
        }
        this.addEffect(x + 1, y + 1, `${TILE_NAMES[tool]} 完成!`, '#34d399', 1.7);
        return { mask: 0, placed: true };
      }

      if (t !== 0) return { mask: 0, error: '空き地にのみ建設できます' };
      if (!this.spend(cost)) {
        return { mask: 0, error: `資金が足りません（$${cost.toLocaleString()} 必要）` };
      }
      this.type[i] = tool;
      this.part[i] = 0;
      this.tree[i] = 0;
      this.lv[i] = 1;
      this.oc[i] = 1;
      this.visitors[i] = 0;
      this.buildAnim[i] = 1;
      this.addEffect(x + 0.5, y + 0.5, `${TILE_NAMES[tool]}`, '#34d399', 1.4);
      return { mask: 0, placed: true };
    }

    return { mask: 0 };
  }

  public calcCov() {
    this.pw.fill(0);
    this.wt.fill(0);
    for (let i = 0; i < NN; i++) {
      const t = this.type[i];
      if (t !== 6 && t !== 7 && t !== 16) continue;
      const r = t === 6 ? POWER_RADIUS : t === 16 ? SOLAR_POWER_RADIUS : WATER_RADIUS;
      const arr = t === 7 ? this.wt : this.pw;
      const x0 = i % N;
      const y0 = (i / N) | 0;
      const yMin = Math.max(0, y0 - r);
      const yMax = Math.min(N - 1, y0 + r);
      const xMin = Math.max(0, x0 - r);
      const xMax = Math.min(N - 1, x0 + r);
      const rSq = r * r;
      for (let y = yMin; y <= yMax; y++) {
        for (let x = xMin; x <= xMax; x++) {
          if ((x - x0) ** 2 + (y - y0) ** 2 <= rSq) {
            arr[y * N + x] = 1;
          }
        }
      }
    }
  }

  public computeConn() {
    this.conn.fill(0);
    this.ramps = [];
    const q: number[] = [];

    for (let x = 0; x < N; x++) {
      for (const y of [HY - 1, HY + 1]) {
        const i = y * N + x;
        if (this.type[i] === 1 && this.inOwn(x, y)) {
          this.conn[i] = 1;
          q.push(i);
          this.ramps.push(i);
        }
      }
    }

    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      const x = u % N;
      const y = (u / N) | 0;
      for (const [dx, dy] of D4) {
        const X = x + dx;
        const Y = y + dy;
        if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
        const v = Y * N + X;
        if (this.type[v] === 1 && !this.conn[v]) {
          this.conn[v] = 1;
          q.push(v);
        }
      }
    }
  }

  public nearRoad(x: number, y: number): number {
    for (let b = -2; b <= 2; b++) {
      for (let a = -2; a <= 2; a++) {
        const X = x + a;
        const Y = y + b;
        if (X >= 0 && Y >= 0 && X < N && Y < N && this.conn[Y * N + X]) {
          return Y * N + X;
        }
      }
    }
    return -1;
  }

  public nearRoadForFootprint(ax: number, ay: number, size: 1 | 2): number {
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const r = this.nearRoad(ax + dx, ay + dy);
        if (r >= 0) return r;
      }
    }
    return -1;
  }

  public hasUtilitiesForFootprint(ax: number, ay: number, size: 1 | 2): { power: boolean; water: boolean } {
    let power = false;
    let water = false;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const idx = (ay + dy) * N + (ax + dx);
        if (this.pw[idx] === 1) power = true;
        if (this.wt[idx] === 1) water = true;
      }
    }
    return { power, water };
  }

  private addRadialEffect(
    cx: number,
    cy: number,
    r: number,
    target: Float32Array,
    maxVal: number,
    mode: 'add' | 'sub' = 'add'
  ) {
    const yMin = Math.max(0, Math.floor(cy - r));
    const yMax = Math.min(N - 1, Math.ceil(cy + r));
    const xMin = Math.max(0, Math.floor(cx - r));
    const xMax = Math.min(N - 1, Math.ceil(cx + r));
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (d <= r) {
          const val = maxVal * (1 - d / (r + 0.5));
          const idx = y * N + x;
          if (mode === 'add') target[idx] += val;
          else target[idx] = Math.max(0, target[idx] - val);
        }
      }
    }
  }

  public computeStats() {
    let pop = 0;
    let cj = 0;
    let ij = 0;
    let cR = 0;
    let cC = 0;
    let cI = 0;
    let hs = 0;
    let hn = 0;
    let totalVisitors = 0;
    let stadiumDemandBoost = 0;
    let mallDemandBoost = 0;
    let cityHallCount = 0;

    let bridgeCount = 0;
    let solarCount = 0;
    let civicServiceCount = 0;
    let grandLandmarkCount = 0;
    let totalBuildings = 0;

    this.buildingsByType[2].length = 0;
    this.buildingsByType[3].length = 0;
    this.buildingsByType[4].length = 0;
    this.gatheringDests = [];
    this.pol.fill(0);
    this.civicAura.fill(0);
    this.schoolAura.fill(0);
    this.hospitalAura.fill(0);
    this.safetyAura.fill(0);
    this.transitMit.fill(0);

    const hasEco = this.hasOrdinance('eco_green');
    const hasFreeTransit = this.hasOrdinance('free_transit');
    const hasTourism = this.hasOrdinance('tourism_fest');
    const hasStartup = this.hasOrdinance('startup_subsidy');
    const polMult = hasEco ? 0.65 : 1;

    // 1. Industrial & Thermal Power pollution
    for (let i = 0; i < NN; i++) {
      if (this.bridge[i]) bridgeCount++;
      const t = this.type[i];
      if (t === 16) solarCount++;

      if (t === 6) {
        const x0 = i % N;
        const y0 = (i / N) | 0;
        this.addRadialEffect(x0, y0, 5, this.pol, 12 * polMult);
        continue;
      }

      if (t !== 4 || !this.lv[i]) continue;
      const x0 = i % N;
      const y0 = (i / N) | 0;
      const a = this.lv[i] * 14 * polMult;
      for (let b = -7; b <= 7; b++) {
        for (let c = -7; c <= 7; c++) {
          const X = x0 + c;
          const Y = y0 + b;
          if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
          const d = Math.hypot(b, c);
          if (d < 7.5) {
            this.pol[Y * N + X] += a * (1 - d / 7.5);
          }
        }
      }
    }

    // 2. Parks & Civic/Large Gathering Facilities
    for (let i = 0; i < NN; i++) {
      const t = this.type[i];
      if (t === 5) {
        const x = i % N;
        const y = (i / N) | 0;
        this.addRadialEffect(x, y, 4, this.civicAura, 6);
        this.addRadialEffect(x, y, 4, this.pol, 4, 'sub');
        continue;
      }

      if (!isCivicOrLandmark(t) || this.part[i] !== 0) continue;

      if (t === 10 || t === 11 || t === 17) civicServiceCount++;
      if (t === 14 || t === 18 || t === 19) grandLandmarkCount++;

      const ax = i % N;
      const ay = (i / N) | 0;
      const size: 1 | 2 = is2x2Tile(t) ? 2 : 1;
      const centerX = ax + (size === 2 ? 0.5 : 0);
      const centerY = ay + (size === 2 ? 0.5 : 0);
      const utils = this.hasUtilitiesForFootprint(ax, ay, size);
      const roadIdx = this.nearRoadForFootprint(ax, ay, size);
      const active = utils.power && utils.water && roadIdx >= 0;

      const radius = FACILITY_RADIUS[t as TileKind] ?? 8;

      if (!active) {
        this.visitors[i] = Math.max(0, this.visitors[i] * 0.85);
        continue;
      }

      if (t === 10) {
        // School
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 10);
        this.addRadialEffect(centerX, centerY, radius, this.schoolAura, 1);
        this.gatheringDests.push({ roadIdx, weight: 2, tileType: 10 });
      } else if (t === 11) {
        // Hospital
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 10);
        this.addRadialEffect(centerX, centerY, radius, this.hospitalAura, 0.7);
        this.gatheringDests.push({ roadIdx, weight: 2, tileType: 11 });
      } else if (t === 12) {
        // Transit Hub Station
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 8);
        this.addRadialEffect(centerX, centerY, radius, this.transitMit, 0.65);
        this.gatheringDests.push({ roadIdx, weight: 4, tileType: 12 });
      } else if (t === 13) {
        // Shopping Mall (2x2)
        cC += 50;
        cj += 50;
        mallDemandBoost += 0.12;
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 14);
        this.gatheringDests.push({ roadIdx, weight: 7, tileType: 13 });
      } else if (t === 14) {
        // Stadium (2x2)
        stadiumDemandBoost += 0.16;
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 20);
        this.gatheringDests.push({ roadIdx, weight: 10, tileType: 14 });
      } else if (t === 15) {
        // Central Plaza (2x2)
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 16);
        this.addRadialEffect(centerX, centerY, 8, this.pol, 18, 'sub');
        this.gatheringDests.push({ roadIdx, weight: 5, tileType: 15 });
      } else if (t === 17) {
        // Fire & Safety Station (1x1)
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 11);
        this.addRadialEffect(centerX, centerY, radius, this.safetyAura, 1);
        this.gatheringDests.push({ roadIdx, weight: 2, tileType: 17 });
      } else if (t === 18) {
        // University Campus (2x2)
        cC += 35;
        cj += 35;
        mallDemandBoost += 0.08;
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 15);
        this.addRadialEffect(centerX, centerY, radius, this.schoolAura, 1.6);
        this.gatheringDests.push({ roadIdx, weight: 6, tileType: 18 });
      } else if (t === 19) {
        // City Hall Tower (2x2)
        cityHallCount++;
        cC += 40;
        cj += 40;
        this.addRadialEffect(centerX, centerY, radius, this.civicAura, 22);
        this.addRadialEffect(centerX, centerY, radius, this.safetyAura, 0.6);
        this.gatheringDests.push({ roadIdx, weight: 8, tileType: 19 });
      }

      totalVisitors += Math.round(this.visitors[i]);
    }

    // 3. RCI Zones
    for (let i = 0; i < NN; i++) {
      const l = this.lv[i];
      if (!l) continue;
      const t = this.type[i];
      if (t !== 2 && t !== 3 && t !== 4) continue;
      totalBuildings++;
      const x = i % N;
      const y = (i / N) | 0;
      this.buildingsByType[t].push(i);

      if (t === 2) {
        const cp = ZONE_CAPACITY[2][l];
        cR += cp;
        pop += cp * this.oc[i];
        let h = 62;
        for (let b = -4; b <= 4; b++) {
          for (let a = -4; a <= 4; a++) {
            const X = x + a;
            const Y = y + b;
            if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
            const q = this.type[Y * N + X];
            if (q === 5) h += 3;
            else if (q === 3 && this.lv[Y * N + X]) h += 1;
            else if (q === 9 || this.bridge[Y * N + X]) h += 1.2; // Scenic riverfront bonus
          }
        }
        h += Math.min(28, this.civicAura[i] * 0.85);
        h += Math.min(7, this.safetyAura[i] * 5);
        const hospShield = Math.min(0.65, this.hospitalAura[i]);
        h -= Math.min(35, this.pol[i] * 0.35 * (1 - hospShield));
        if (!this.pw[i] || !this.wt[i]) h -= 25;
        this.hl[i] = h;
        hs += clamp(h, 0, 100);
        hn++;
      } else if (t === 3) {
        const cp = ZONE_CAPACITY[3][l];
        cC += cp;
        cj += cp * this.oc[i];
      } else if (t === 4) {
        const cp = ZONE_CAPACITY[4][l];
        cI += cp;
        ij += cp * this.oc[i];
      }
    }

    this.bridgeCountCached = bridgeCount;
    this.solarCountCached = solarCount;
    this.civicServiceCountCached = civicServiceCount;
    this.grandLandmarkCountCached = grandLandmarkCount;
    this.totalBuildingsCached = totalBuildings;

    const workers = pop * 0.6;
    const jobs = cj + ij;
    const un = workers > 5 ? Math.max(0, workers - jobs) / workers : 0;
    const tp = (this.tax - 12) * 0.012;
    const ob = this.ramps.length ? 1 : 0;

    const tourismBoost = hasTourism ? 0.18 : 0;
    const startupBoost = hasStartup ? 0.14 : 0;

    this.dem = [
      clamp(
        ((jobs + 12 - workers * 0.9) / (jobs + workers + 24)) * 2 +
          0.25 * ob -
          tp -
          (cR - pop) * 0.004 +
          mallDemandBoost * 0.5,
        -1,
        1
      ),
      clamp(
        ((pop * 0.25 - cj + 4) / (pop * 0.25 + cj + 8)) * 1.6 +
          0.2 * ob -
          tp -
          (cC - cj) * 0.004 +
          stadiumDemandBoost +
          mallDemandBoost +
          tourismBoost +
          startupBoost,
        -1,
        1
      ),
      clamp(
        ((workers - jobs + 4) / (workers + jobs + 10)) * 1.5 +
          0.3 * ob -
          tp -
          (cI - ij) * 0.004 +
          startupBoost,
        -1,
        1
      ),
    ];

    const ordinanceHappyBonus = (hasFreeTransit ? 4 : 0) + (hasEco ? 3 : 0) + Math.min(8, cityHallCount * 4);
    const hap = hn
      ? clamp(
          hs / hn -
            un * 35 -
            Math.max(0, this.tax - 15) * 0.65 +
            Math.max(0, 10 - this.tax) * 0.6 -
            this.jam * 15 +
            ordinanceHappyBonus,
          0,
          100
        )
      : 50;

    this.stats = { pop, cj, ij, hap, un, cR, cC, cI, totalVisitors };
  }

  private isMissionMet(id: string): { met: boolean; cur: number; target: number; unit: string } {
    let ownedChunks = 0;
    for (let i = 0; i < this.own.length; i++) ownedChunks += this.own[i];
    const pop = Math.round(this.stats.pop);

    switch (id) {
      case 'connect_highway':
        return { met: this.ramps.length > 0, cur: Math.min(1, this.ramps.length), target: 1, unit: '箇所' };
      case 'pop_100':
        return { met: pop >= 100, cur: Math.min(100, pop), target: 100, unit: '人' };
      case 'zones_12':
        return { met: this.totalBuildingsCached >= 12, cur: Math.min(12, this.totalBuildingsCached), target: 12, unit: '棟' };
      case 'build_bridge':
        return { met: this.bridgeCountCached > 0, cur: Math.min(1, this.bridgeCountCached), target: 1, unit: '本' };
      case 'civic_service':
        return { met: this.civicServiceCountCached > 0, cur: Math.min(1, this.civicServiceCountCached), target: 1, unit: '件' };
      case 'clean_energy':
        return { met: this.solarCountCached > 0, cur: Math.min(1, this.solarCountCached), target: 1, unit: '基' };
      case 'pop_800':
        return { met: pop >= 800, cur: Math.min(800, pop), target: 800, unit: '人' };
      case 'expand_2':
        return { met: ownedChunks >= 3, cur: Math.min(3, ownedChunks), target: 3, unit: '区画' };
      case 'grand_landmark':
        return { met: this.grandLandmarkCountCached > 0, cur: Math.min(1, this.grandLandmarkCountCached), target: 1, unit: '件' };
      case 'metropolis_3000':
        return {
          met: pop >= 3000 && this.stats.hap >= 72,
          cur: Math.min(3000, pop),
          target: 3000,
          unit: '人',
        };
      default:
        return { met: false, cur: 0, target: 1, unit: '' };
    }
  }

  public evaluateMissions() {
    for (const m of MISSIONS) {
      if (this.completedMissions.includes(m.id)) continue;
      const check = this.isMissionMet(m.id);
      if (check.met) {
        this.completedMissions.push(m.id);
        this.money += m.reward;
        this.onMissionComplete?.(m);
      }
    }
  }

  public getMissionsStatus(): MissionStatus[] {
    return MISSIONS.map((m) => {
      const done = this.completedMissions.includes(m.id);
      const check = this.isMissionMet(m.id);
      const ratio = done ? 1 : clamp(check.cur / Math.max(1, check.target), 0, 1);
      return {
        ...m,
        completed: done,
        progressText: done ? '達成済' : `${check.cur.toLocaleString()}/${check.target.toLocaleString()}${check.unit}`,
        progressRatio: ratio,
      };
    });
  }

  public tick() {
    this.computeStats();
    const pen = Math.max(0, this.tax - 15) * 0.65 + this.jam * 15 + this.stats.un * 35;
    const tourismMult = this.hasOrdinance('tourism_fest') ? 1.25 : 1;
    const startupGrowthMult = this.hasOrdinance('startup_subsidy') ? 1.35 : 1;

    for (let i = 0; i < NN; i++) {
      const t = this.type[i];

      // Update visitor counts on active gathering landmarks
      if (isCivicOrLandmark(t) && this.part[i] === 0) {
        const ax = i % N;
        const ay = (i / N) | 0;
        const size: 1 | 2 = is2x2Tile(t) ? 2 : 1;
        const utils = this.hasUtilitiesForFootprint(ax, ay, size);
        const roadIdx = this.nearRoadForFootprint(ax, ay, size);
        if (utils.power && utils.water && roadIdx >= 0) {
          const basePopFactor = Math.max(40, this.stats.pop);
          const rampBonus = this.ramps.length ? 1.25 : 0.75;
          const mult =
            t === 14
              ? 0.42
              : t === 19
              ? 0.36
              : t === 13
              ? 0.28
              : t === 18
              ? 0.26
              : t === 12
              ? 0.24
              : t === 15
              ? 0.18
              : t === 10
              ? 0.14
              : 0.11;
          const maxCap = t === 14 ? 2800 : t === 19 ? 2200 : t === 13 || t === 18 ? 1400 : 900;
          const targetVis = Math.min(
            maxCap,
            Math.round((basePopFactor * mult * rampBonus + (t === 14 ? 85 : t === 13 || t === 18 || t === 19 ? 50 : 20)) * tourismMult)
          );
          this.visitors[i] += (targetVis - this.visitors[i]) * 0.15;
        } else {
          this.visitors[i] = Math.max(0, this.visitors[i] * 0.7);
        }
        continue;
      }

      if (t < 2 || t > 4) continue;
      const x = i % N;
      const y = (i / N) | 0;
      const ok = this.pw[i] === 1 && this.wt[i] === 1;
      const dd = this.dem[t - 2];

      if (!this.lv[i]) {
        const nr = this.nearRoad(x, y) >= 0;
        this.zs[i] = !nr ? 2 : !ok ? 1 : 0;
        const eduBoost = t === 2 ? Math.min(0.1, this.schoolAura[i] * 0.04) : 0;
        const startupBoost = t >= 3 ? startupGrowthMult : 1;
        if (ok && nr && dd > 0.05 && Math.random() < (0.06 + 0.2 * dd + eduBoost) * startupBoost) {
          this.lv[i] = 1;
          this.oc[i] = 0;
          this.buildAnim[i] = 0.85;
        }
        continue;
      }

      const acc = this.nearRoad(x, y) >= 0;
      const eduUpgradeMult = t === 2 ? 1 + Math.min(1.1, this.schoolAura[i] * 0.6 + this.safetyAura[i] * 0.2) : startupGrowthMult;
      if (!ok) {
        if (Math.random() < 0.04) this.lv[i]--;
      } else if (dd < -0.6 && Math.random() < 0.003) {
        this.lv[i]--;
      } else if (
        this.lv[i] < 3 &&
        dd > 0.15 &&
        this.stats.hap > 45 &&
        this.oc[i] > 0.8 &&
        Math.random() < 0.05 * dd * eduUpgradeMult
      ) {
        this.lv[i]++;
        this.buildAnim[i] = 1;
        if (this.lv[i] === 3) {
          this.addEffect(x + 0.5, y + 0.5, 'Lv.3 発展!', '#fbbf24', 1.3);
        }
      }

      if (!this.lv[i]) {
        this.oc[i] = 0;
        continue;
      }

      const tg =
        !ok || !acc
          ? 0
          : t === 2
          ? clamp((this.hl[i] - pen - 10) / 40, 0, 1)
          : clamp(0.5 + dd * 0.5, 0.2, 1);

      this.oc[i] += clamp(tg - this.oc[i], -0.03, 0.03);
    }

    this.day++;
    if (this.day % 30 === 0) {
      const b = this.getBudgetBreakdown();
      this.lastNet = b.netMonthly;
      this.money += b.netMonthly;

      // Subtle floating cash pop near center of owned city
      if (b.netMonthly !== 0) {
        const sign = b.netMonthly >= 0 ? '+' : '';
        this.addEffect(
          46,
          46,
          `月次収支 ${sign}$${b.netMonthly.toLocaleString()}`,
          b.netMonthly >= 0 ? '#10b981' : '#f43f5e',
          1.9
        );
      }

      // Advance loan repayments
      if (this.loans.length > 0) {
        const nextLoans: LoanRecord[] = [];
        for (const loan of this.loans) {
          loan.monthsLeft -= 1;
          loan.remaining = Math.max(0, loan.remaining - loan.monthlyPayment);
          if (loan.monthsLeft <= 0 || loan.remaining <= 0) {
            this.onLoanPaidOff?.(loan.label);
          } else {
            nextLoans.push(loan);
          }
        }
        this.loans = nextLoans;
      }

      if (this.money < 0) {
        this.onDeficit?.();
      }
    }

    this.evaluateMissions();

    while (this.pendingMilestones.length && this.stats.pop >= this.pendingMilestones[0]) {
      const m = this.pendingMilestones.shift()!;
      this.reachedMilestones.push(m);
      this.onMilestone?.(m);
    }
  }

  private bfs(s: number, g: number): number[] | null {
    this.stampId++;
    const st = this.stampId;
    const q = [s];
    this.stamp[s] = st;
    this.par[s] = -1;

    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      if (u === g) break;
      const x = u % N;
      const y = (u / N) | 0;
      for (const [dx, dy] of D4) {
        const X = x + dx;
        const Y = y + dy;
        if (X < 0 || Y < 0 || X >= N || Y >= N) continue;
        const v = Y * N + X;
        if (this.stamp[v] === st || !this.conn[v]) continue;
        this.stamp[v] = st;
        this.par[v] = u;
        q.push(v);
      }
    }

    if (this.stamp[g] !== st) return null;
    const p: number[] = [];
    for (let v = g; v !== -1; v = this.par[v]) p.push(v);
    return p.reverse();
  }

  private rndZone(ts: readonly (2 | 3 | 4)[]): number {
    const avail = ts.filter((t) => this.buildingsByType[t].length > 0);
    if (!avail.length) return -1;
    const list = this.buildingsByType[avail[(Math.random() * avail.length) | 0]];
    return list[(Math.random() * list.length) | 0];
  }

  private pickGatheringDest(): GatheringDestination | null {
    if (!this.gatheringDests.length) return null;
    let totalW = 0;
    for (const d of this.gatheringDests) totalW += d.weight;
    let r = Math.random() * totalW;
    for (const d of this.gatheringDests) {
      r -= d.weight;
      if (r <= 0) return d;
    }
    return this.gatheringDests[0];
  }

  private chooseVehicleKind(destTag: 'industrial' | 'landmark' | 'highway' | 'city'): VehicleKind {
    const r = Math.random();
    if (destTag === 'industrial' || destTag === 'highway') {
      if (r < 0.42) return 'truck';
      if (r < 0.56) return 'bus';
      return 'sedan';
    }
    if (destTag === 'landmark') {
      if (r < 0.28) return 'bus';
      if (r < 0.4) return 'truck';
      return 'sedan';
    }
    if (r < 0.14) return 'truck';
    if (r < 0.26) return 'bus';
    return 'sedan';
  }

  private makePath(from?: number): { path: number[]; kind: VehicleKind } | null {
    let o = from;
    let fromHighway = false;
    if (o === undefined) {
      if (this.ramps.length && Math.random() < (this.gatheringDests.length ? 0.3 : 0.22)) {
        o = this.ramps[(Math.random() * this.ramps.length) | 0];
        fromHighway = true;
      } else {
        const z = this.rndZone([2]);
        if (z < 0) return null;
        o = this.nearRoad(z % N, (z / N) | 0);
      }
    }
    if (o === undefined || o < 0) return null;

    let g = -1;
    let tag: 'industrial' | 'landmark' | 'highway' | 'city' = fromHighway ? 'highway' : 'city';

    if (this.gatheringDests.length && Math.random() < 0.42) {
      const dest = this.pickGatheringDest();
      if (dest) {
        g = dest.roadIdx;
        tag = dest.tileType === 12 || dest.tileType === 13 || dest.tileType === 14 || dest.tileType === 18 || dest.tileType === 19 ? 'landmark' : 'city';
      }
    } else if (Math.random() < 0.15 && this.ramps.length) {
      g = this.ramps[(Math.random() * this.ramps.length) | 0];
      tag = 'highway';
    } else {
      const z = this.rndZone(Math.random() < 0.75 ? [3, 4] : [2, 3, 4]);
      if (z >= 0) {
        g = this.nearRoad(z % N, (z / N) | 0);
        if (this.type[z] === 4) tag = 'industrial';
      }
    }

    if (g < 0 || g === o || !this.conn[o]) return null;
    const p = this.bfs(o, g);
    if (!p || p.length <= 1) return null;
    return { path: p, kind: this.chooseVehicleKind(tag) };
  }

  public updateCars(dt: number) {
    // Decay build pop animations & floating world labels even when paused for snappy UI feel
    for (let i = 0; i < NN; i++) {
      if (this.buildAnim[i] > 0) {
        this.buildAnim[i] = Math.max(0, this.buildAnim[i] - dt * 2.1);
      }
    }
    this.effects = this.effects.filter((ef) => {
      ef.age += dt;
      return ef.age < ef.ttl;
    });

    if (!this.speed) return;
    const sm = Math.min(this.speed, 3);
    const hasFreeTransit = this.hasOrdinance('free_transit');
    this.dens.fill(0);
    for (const c of this.cars) {
      this.dens[c.p[c.k]]++;
    }

    let jm = 0;
    const visitorBonus = Math.min(55, (this.stats.totalVisitors / 40) | 0);
    const transitCarReduction = hasFreeTransit ? 0.85 : 1;
    const target = Math.min(
      220,
      Math.round((((this.stats.pop / 8 + (this.stats.cj + this.stats.ij) / 12) | 0) + visitorBonus) * transitCarReduction)
    );

    if (this.cars.length < target && Math.random() < 0.55) {
      const res = this.makePath();
      if (res) {
        const speedBase = res.kind === 'truck' ? 0.68 : res.kind === 'bus' ? 0.76 : 0.9;
        this.cars.push({
          p: res.path,
          k: 0,
          t: 0,
          sp: speedBase + Math.random() * 0.4,
          trips: 1 + ((Math.random() * 3) | 0),
          col: (Math.random() * 6) | 0,
          kind: res.kind,
        });
      }
    } else if (this.cars.length > target + 5) {
      this.cars.pop();
    }

    this.cars = this.cars.filter((c) => {
      const tileIdx = c.p[c.k];
      const rawD = this.dens[tileIdx];
      const mit = Math.min(0.8, this.transitMit[tileIdx] + (hasFreeTransit ? 0.25 : 0));
      const effD = rawD * (1 - mit);
      if (effD > 3) jm++;
      c.t += (dt * 1.6 * c.sp * sm) / (1 + Math.max(0, effD - 2) * 0.45);
      while (c.t >= 1) {
        c.t -= 1;
        c.k++;
        if (c.k >= c.p.length - 1) {
          if (--c.trips <= 0) return false;
          const np = this.makePath(c.p[c.p.length - 1]);
          if (!np) return false;
          c.p = np.path;
          c.k = 0;
        }
      }
      return this.conn[c.p[c.k]] === 1 && this.conn[c.p[c.k + 1]] === 1;
    });

    this.jam += ((this.cars.length > 10 ? jm / this.cars.length : 0) - this.jam) * 0.1;

    if (this.hw.length < 12 + Math.min(35, (this.stats.pop / 75) | 0) && Math.random() < 0.12) {
      const dr: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      const r = Math.random();
      const kind: VehicleKind = r < 0.34 ? 'truck' : r < 0.46 ? 'bus' : 'sedan';
      this.hw.push({
        x: dr > 0 ? 0 : N - 1,
        dr,
        sp: (kind === 'truck' ? 0.78 : 0.95) + Math.random() * 0.5,
        col: (Math.random() * 6) | 0,
        kind,
      });
    }

    this.hw = this.hw.filter((h) => {
      h.x += h.dr * dt * 3.2 * h.sp * sm;
      return h.x >= 0 && h.x < N;
    });

    // River boats
    const targetBoats = 4 + Math.min(4, (this.stats.pop / 600) | 0);
    if (this.boats.length < targetBoats && Math.random() < 0.08) {
      const dr: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
      this.boats.push({
        y: dr > 0 ? 0 : N - 1,
        dr,
        sp: 0.75 + Math.random() * 0.5,
        kind: Math.random() < 0.48 ? 'ferry' : 'barge',
        col: (Math.random() * 6) | 0,
      });
    }
    this.boats = this.boats.filter((b) => {
      b.y += b.dr * dt * 1.4 * b.sp * sm;
      return b.y >= 0 && b.y < N;
    });

    // Sky planes / helicopters (appear once city grows)
    const targetPlanes = this.stats.pop >= 1200 ? 2 : this.stats.pop >= 200 ? 1 : 0;
    if (this.planes.length < targetPlanes && Math.random() < 0.025) {
      const fromLeft = Math.random() < 0.5;
      const isHeli = Math.random() < 0.45;
      this.planes.push({
        x: fromLeft ? -4 : N + 4,
        y: 22 + Math.random() * 52,
        vx: (fromLeft ? 1 : -1) * (isHeli ? 2.4 : 4.2),
        vy: (Math.random() - 0.5) * 1.2,
        kind: isHeli ? 'heli' : 'plane',
      });
    }
    this.planes = this.planes.filter((pl) => {
      pl.x += pl.vx * dt * sm;
      pl.y += pl.vy * dt * sm;
      return pl.x > -8 && pl.x < N + 8 && pl.y > -8 && pl.y < N + 8;
    });
  }

  public getTotalDebt(): number {
    let sum = 0;
    for (const l of this.loans) sum += l.remaining;
    return Math.round(sum);
  }

  public getMonthlyLoanPayment(): number {
    let sum = 0;
    for (const l of this.loans) sum += l.monthlyPayment;
    return Math.round(sum);
  }

  public takeLoan(offerId: string): { ok: boolean; error?: string; loan?: LoanRecord } {
    const offer = LOAN_OFFERS.find((o) => o.id === offerId);
    if (!offer) return { ok: false, error: 'ローン条件が見つかりません' };
    if (this.loans.length >= MAX_ACTIVE_LOANS) {
      return { ok: false, error: `同時に組める融資は最大${MAX_ACTIVE_LOANS}件までです` };
    }
    const currentPrincipalDebt = this.loans.reduce((acc, l) => acc + l.remaining, 0);
    if (currentPrincipalDebt + offer.amount > MAX_TOTAL_DEBT) {
      return { ok: false, error: `借入残高の上限（$${MAX_TOTAL_DEBT.toLocaleString()}）を超えています` };
    }
    const totalWithInterest = Math.round(offer.amount * (1 + offer.interestRate));
    const loan: LoanRecord = {
      id: `${offer.id}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      label: offer.label,
      principal: offer.amount,
      totalWithInterest,
      remaining: totalWithInterest,
      monthlyPayment: offer.monthlyPayment,
      monthsLeft: offer.termMonths,
    };
    this.loans.push(loan);
    this.money += offer.amount;
    return { ok: true, loan };
  }

  public repayLoan(loanId: string): { ok: boolean; error?: string } {
    const idx = this.loans.findIndex((l) => l.id === loanId);
    if (idx < 0) return { ok: false, error: '対象の融資が見つかりません' };
    const loan = this.loans[idx];
    if (this.money < loan.remaining) {
      return { ok: false, error: `一括返済には $${loan.remaining.toLocaleString()} 必要です` };
    }
    this.money -= loan.remaining;
    this.loans.splice(idx, 1);
    return { ok: true };
  }

  public getBudgetBreakdown(): BudgetBreakdown {
    let roads = 0;
    let bridges = 0;
    let powerPlants = 0;
    let solarPlants = 0;
    let waterTowers = 0;
    let parks = 0;
    let schools = 0;
    let hospitals = 0;
    let stations = 0;
    let fireStations = 0;
    let malls = 0;
    let stadiums = 0;
    let plazas = 0;
    let universities = 0;
    let cityHalls = 0;
    let resBuildings = 0;
    let comBuildings = 0;
    let indBuildings = 0;
    let civicUpkeep = 0;

    for (let i = 0; i < NN; i++) {
      const t = this.type[i];
      if (t === 1) {
        if (this.bridge[i]) bridges++;
        else roads++;
      } else if (t === 6) powerPlants++;
      else if (t === 16) solarPlants++;
      else if (t === 7) waterTowers++;
      else if (t === 5) parks++;
      else if (t === 2 && this.lv[i] > 0) resBuildings++;
      else if (t === 3 && this.lv[i] > 0) comBuildings++;
      else if (t === 4 && this.lv[i] > 0) indBuildings++;
      else if (isCivicOrLandmark(t) && this.part[i] === 0) {
        civicUpkeep += CIVIC_UPKEEP[t as TileKind] ?? 0;
        if (t === 10) schools++;
        else if (t === 11) hospitals++;
        else if (t === 12) stations++;
        else if (t === 17) fireStations++;
        else if (t === 13) malls++;
        else if (t === 14) stadiums++;
        else if (t === 15) plazas++;
        else if (t === 18) universities++;
        else if (t === 19) cityHalls++;
      }
    }

    const cityHallTaxMult = 1 + Math.min(0.2, cityHalls * 0.08);
    const tourismTaxMult = this.hasOrdinance('tourism_fest') ? 1.1 : 1;

    const resTax = Math.round((this.tax / 100) * (this.stats.pop * 12) * cityHallTaxMult);
    const comTax = Math.round((this.tax / 100) * (this.stats.cj * 25) * cityHallTaxMult * tourismTaxMult);
    const indTax = Math.round((this.tax / 100) * (this.stats.ij * 30) * cityHallTaxMult);
    const totalIncome = resTax + comTax + indTax;

    const roadUpkeep = Math.round(roads * 0.8);
    const bridgeUpkeep = Math.round(bridges * 3);
    const powerUpkeep = powerPlants * 120 + solarPlants * 45;
    const waterUpkeep = waterTowers * 40;
    const parkUpkeep = parks * 6;

    let ordinanceUpkeep = 0;
    for (const ordId of this.activeOrdinances) {
      const def = ORDINANCES.find((o) => o.id === ordId);
      if (def) {
        ordinanceUpkeep += Math.round(def.baseCost + this.stats.pop * def.perPopCost);
      }
    }

    const loanPayment = this.getMonthlyLoanPayment();
    const totalUpkeep = Math.round(
      roadUpkeep + bridgeUpkeep + powerUpkeep + waterUpkeep + parkUpkeep + civicUpkeep + ordinanceUpkeep + loanPayment
    );
    const netMonthly = totalIncome - totalUpkeep;

    return {
      resTax,
      comTax,
      indTax,
      totalIncome,
      roadUpkeep,
      bridgeUpkeep,
      powerUpkeep,
      waterUpkeep,
      parkUpkeep,
      civicUpkeep,
      ordinanceUpkeep,
      loanPayment,
      totalUpkeep,
      netMonthly,
      counts: {
        roads,
        bridges,
        powerPlants,
        solarPlants,
        waterTowers,
        parks,
        schools,
        hospitals,
        stations,
        fireStations,
        malls,
        stadiums,
        plazas,
        universities,
        cityHalls,
        resBuildings,
        comBuildings,
        indBuildings,
      },
    };
  }

  public getAdvisor(): { text: string; tone: 'neutral' | 'warn' | 'good' } {
    let nr = 0;
    let np = 0;
    let nw = 0;
    let z = 0;
    let bd = 0;
    let e1 = 0;
    let e2 = 0;
    let inactiveCivic = 0;

    for (let i = 0; i < NN; i++) {
      const t = this.type[i];
      if (t === 6 || t === 16) np++;
      if (t === 7) nw++;
      if (t === 1) nr++;
      if (t >= 2 && t <= 4) {
        z++;
        if (this.lv[i]) bd++;
        else if (this.zs[i] === 1) e1++;
        else if (this.zs[i] === 2) e2++;
      }
      if (isCivicOrLandmark(t) && this.part[i] === 0) {
        const ax = i % N;
        const ay = (i / N) | 0;
        const size: 1 | 2 = is2x2Tile(t) ? 2 : 1;
        const u = this.hasUtilitiesForFootprint(ax, ay, size);
        const r = this.nearRoadForFootprint(ax, ay, size);
        if (!u.power || !u.water || r < 0) inactiveCivic++;
      }
    }

    if (!nr) return { text: '灰色の太いハイウェイに向けて道路を引こう', tone: 'neutral' };
    if (!this.ramps.length) return { text: '道路をハイウェイにつなごう（外の街と未接続）', tone: 'warn' };
    if (!np) return { text: '火力発電所またはクリーン発電所を置こう', tone: 'warn' };
    if (!nw) return { text: '給水塔を置こう', tone: 'warn' };
    if (inactiveCivic > 0) return { text: '大型施設・公共施設に道路・電気・水道をつなごう', tone: 'warn' };
    if (!z) return { text: '道路の近くに住宅・商業・工業エリアを塗ろう', tone: 'neutral' };
    if (e1 > z * 0.25) return { text: '空き区画（赤）に電気か水道が届いていません', tone: 'warn' };
    if (e2 > z * 0.25) return { text: '空き区画（黄）が道路から遠いです（道路から2マス以内）', tone: 'warn' };
    if (!bd) return { text: '区画の整備完了。建物の建設を待とう', tone: 'neutral' };
    if (this.jam > 0.2) return { text: '一部で渋滞中。交通ハブ駅や公共交通条例が効果的です', tone: 'warn' };
    if (this.stats.un > 0.2) return { text: '仕事が足りない。商業・工業・大型モールを増やそう', tone: 'warn' };
    if (this.dem[0] > 0.4) return { text: '住宅の需要が高まっています', tone: 'good' };
    if (this.dem[1] > 0.4) return { text: '商業の需要が高まっています', tone: 'good' };
    if (this.dem[2] > 0.4) return { text: '工業の需要が高まっています', tone: 'good' };
    return { text: '街は順調に発展しています（川に橋をかけることもできます）', tone: 'good' };
  }

  public inspectTile(x: number, y: number): TileInspectInfo | null {
    if (x < 0 || y < 0 || x >= N || y >= N) return null;
    const i = y * N + x;
    const t = this.type[i] as TileKind;
    const anchor = this.getAnchor(x, y);
    const aIdx = anchor.y * N + anchor.x;
    const size: 1 | 2 = is2x2Tile(t) ? 2 : 1;

    let hasPower = this.pw[i] === 1;
    let hasWater = this.wt[i] === 1;
    let hasRoadAccess = t === 1 ? this.conn[i] === 1 : this.nearRoad(x, y) >= 0;

    if (size === 2) {
      const u = this.hasUtilitiesForFootprint(anchor.x, anchor.y, 2);
      hasPower = u.power;
      hasWater = u.water;
      hasRoadAccess = this.nearRoadForFootprint(anchor.x, anchor.y, 2) >= 0;
    }

    const isBr = this.bridge[i] === 1;

    return {
      x: anchor.x,
      y: anchor.y,
      type: t,
      name: isBr ? '橋（道路）' : TILE_NAMES[t] || '空き地',
      level: this.lv[aIdx],
      occupancy: Math.round(this.oc[aIdx] * 100),
      hasPower,
      hasWater,
      hasRoadAccess,
      isBridge: isBr,
      pollution: Math.round(this.pol[i]),
      landValue: Math.round(this.hl[aIdx]),
      hasTree: this.tree[i] === 1,
      owned: this.inOwn(x, y),
      trafficDensity: this.dens[i],
      zoneIssue: (this.zs[i] as 0 | 1 | 2) || 0,
      footprintSize: size,
      visitors: Math.round(this.visitors[aIdx]),
      civicBonus: Math.round(this.civicAura[i]),
      hasSafety: this.safetyAura[i] > 0.1,
      hasEducation: this.schoolAura[i] > 0.1,
    };
  }

  public getHudSnapshot(): HudSnapshot {
    let ownedChunks = 0;
    for (let i = 0; i < this.own.length; i++) ownedChunks += this.own[i];
    const advisor = this.getAdvisor();
    const missions = this.getMissionsStatus();
    return {
      money: Math.round(this.money),
      day: this.day,
      year: 2000 + ((this.day / 360) | 0),
      month: (((this.day / 30) | 0) % 12) + 1,
      speed: this.speed,
      tax: this.tax,
      lastNet: this.lastNet,
      jam: this.jam,
      carCount: this.cars.length,
      totalDebt: this.getTotalDebt(),
      activeLoans: this.loans.map((l) => ({ ...l })),
      activeOrdinances: [...this.activeOrdinances],
      missions,
      completedMissionCount: missions.filter((m) => m.completed).length,
      stats: { ...this.stats },
      demand: [...this.dem] as [number, number, number],
      advisorText: advisor.text,
      advisorTone: advisor.tone,
      expandCost: this.getExpandCost(),
      ownedChunks,
      totalChunks: NC * NC,
      rank: getCityRank(this.stats.pop),
      reachedMilestones: [...this.reachedMilestones],
      budget: this.getBudgetBreakdown(),
    };
  }

  public exportPayload(): SerializedCity & { cityName: string } {
    return {
      version: 1,
      cityName: this.cityName,
      money: this.money,
      day: this.day,
      tax: this.tax,
      lastNet: this.lastNet,
      milestones: [...this.pendingMilestones],
      reachedMilestones: [...this.reachedMilestones],
      loans: this.loans.map((l) => ({ ...l })),
      ordinances: [...this.activeOrdinances],
      completedMissions: [...this.completedMissions],
      type: uint8ToB64(this.type),
      lv: uint8ToB64(this.lv),
      tree: uint8ToB64(this.tree),
      vr: uint8ToB64(this.vr),
      oc: float32ToB64(this.oc),
      own: uint8ToB64(this.own),
      part: uint8ToB64(this.part),
      bridge: uint8ToB64(this.bridge),
    };
  }

  public importPayload(data: unknown): boolean {
    try {
      if (!data || typeof data !== 'object') return false;
      const d = data as Partial<SerializedCity>;
      if (d.version !== 1 || !d.type || !d.lv || !d.tree || !d.vr || !d.oc || !d.own) {
        return false;
      }

      const t = b64ToUint8(d.type, NN);
      const l = b64ToUint8(d.lv, NN);
      const tr = b64ToUint8(d.tree, NN);
      const v = b64ToUint8(d.vr, NN);
      const o = b64ToFloat32(d.oc, NN);
      const ow = b64ToUint8(d.own, NC * NC);
      const prt = d.part ? b64ToUint8(d.part, NN) : null;
      const brg = d.bridge ? b64ToUint8(d.bridge, NN) : null;

      if (!t || !l || !tr || !v || !o || !ow) return false;

      this.type.set(t);
      this.lv.set(l);
      this.tree.set(tr);
      this.vr.set(v);
      this.oc.set(o);
      this.own.set(ow);
      if (prt) this.part.set(prt);
      else this.part.fill(0);
      if (brg) this.bridge.set(brg);
      else this.bridge.fill(0);
      this.visitors.fill(0);
      this.buildAnim.fill(0);

      this.cityName = typeof d.cityName === 'string' && d.cityName.trim() ? d.cityName.trim() : 'ニュータウン';
      this.money = typeof d.money === 'number' ? d.money : 20000;
      this.day = typeof d.day === 'number' ? d.day : 0;
      this.tax = typeof d.tax === 'number' ? d.tax : 9;
      this.lastNet = typeof d.lastNet === 'number' ? d.lastNet : 0;
      this.pendingMilestones = Array.isArray(d.milestones) ? d.milestones : [...MILESTONES];
      this.reachedMilestones = Array.isArray(d.reachedMilestones) ? d.reachedMilestones : [];
      this.loans = Array.isArray(d.loans) ? d.loans.map((ln) => ({ ...ln })) : [];
      this.activeOrdinances = Array.isArray(d.ordinances) ? [...d.ordinances] : [];
      this.completedMissions = Array.isArray(d.completedMissions) ? [...d.completedMissions] : [];

      this.cars = [];
      this.hw = [];
      this.boats = [];
      this.planes = [];
      this.effects = [];
      this.computeRiverPath();
      this.calcCov();
      this.computeConn();
      this.computeStats();
      return true;
    } catch {
      return false;
    }
  }

  public saveToStorage(): boolean {
    try {
      localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.exportPayload()));
      return true;
    } catch {
      return false;
    }
  }

  public loadFromStorage(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      return this.importPayload(JSON.parse(raw));
    } catch {
      return false;
    }
  }
}
