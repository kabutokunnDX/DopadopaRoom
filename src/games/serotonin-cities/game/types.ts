export type ToolId =
  | 'p'
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19
  | 'b'
  | 'x';

export type TileKind =
  | 0
  | 1
  | 2
  | 3
  | 4
  | 5
  | 6
  | 7
  | 8
  | 9
  | 10
  | 11
  | 12
  | 13
  | 14
  | 15
  | 16
  | 17
  | 18
  | 19;

export type ViewMode = 0 | 1 | 2 | 3 | 4 | 5; // 0: Normal, 1: Power, 2: Water, 3: Pollution, 4: Traffic, 5: Civic/Gathering

export type GameSpeed = 0 | 1 | 2 | 4;

export type ToolCategory = 'all' | 'basic' | 'infra' | 'civic';

export type VehicleKind = 'sedan' | 'truck' | 'bus';

export type OrdinanceId = 'free_transit' | 'eco_green' | 'tourism_fest' | 'startup_subsidy';

export interface OrdinanceDef {
  id: OrdinanceId;
  name: string;
  desc: string;
  baseCost: number;
  perPopCost: number;
}

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  reward: number;
}

export interface MissionStatus extends MissionDef {
  completed: boolean;
  progressText: string;
  progressRatio: number; // 0..1
}

export interface ToolDef {
  id: ToolId;
  name: string;
  shortDesc: string;
  cost: number;
  shortcut: string;
  category: Exclude<ToolCategory, 'all'>;
  supportsBrush?: boolean;
  size?: 1 | 2;
  effectRadius?: number;
}

export interface GridPoint {
  x: number;
  y: number;
}

export interface Camera {
  x: number;
  y: number;
  z: number;
}

export interface CarAgent {
  p: number[];
  k: number;
  t: number;
  sp: number;
  trips: number;
  col: number;
  kind: VehicleKind;
}

export interface HighwayCar {
  x: number;
  dr: 1 | -1;
  sp: number;
  col: number;
  kind: VehicleKind;
}

export interface BoatAgent {
  y: number;
  dr: 1 | -1;
  sp: number;
  kind: 'ferry' | 'barge';
  col: number;
}

export interface SkyPlane {
  x: number;
  y: number;
  vx: number;
  vy: number;
  kind: 'plane' | 'heli';
}

export interface FloatingEffect {
  gx: number;
  gy: number;
  text: string;
  color: string;
  age: number;
  ttl: number;
}

export interface LoanOffer {
  id: string;
  label: string;
  amount: number;
  termMonths: number;
  interestRate: number; // e.g. 0.08 = 8% total fee
  monthlyPayment: number;
}

export interface LoanRecord {
  id: string;
  label: string;
  principal: number;
  totalWithInterest: number;
  remaining: number;
  monthlyPayment: number;
  monthsLeft: number;
}

export interface CityStats {
  pop: number;
  cj: number;
  ij: number;
  hap: number;
  un: number;
  cR: number;
  cC: number;
  cI: number;
  totalVisitors: number;
}

export interface BudgetBreakdown {
  resTax: number;
  comTax: number;
  indTax: number;
  totalIncome: number;
  roadUpkeep: number;
  bridgeUpkeep: number;
  powerUpkeep: number;
  waterUpkeep: number;
  parkUpkeep: number;
  civicUpkeep: number;
  ordinanceUpkeep: number;
  loanPayment: number;
  totalUpkeep: number;
  netMonthly: number;
  counts: {
    roads: number;
    bridges: number;
    powerPlants: number;
    solarPlants: number;
    waterTowers: number;
    parks: number;
    schools: number;
    hospitals: number;
    stations: number;
    fireStations: number;
    malls: number;
    stadiums: number;
    plazas: number;
    universities: number;
    cityHalls: number;
    resBuildings: number;
    comBuildings: number;
    indBuildings: number;
  };
}

export interface TileInspectInfo {
  x: number;
  y: number;
  type: TileKind;
  name: string;
  level: number;
  occupancy: number;
  hasPower: boolean;
  hasWater: boolean;
  hasRoadAccess: boolean;
  isBridge: boolean;
  pollution: number;
  landValue: number;
  hasTree: boolean;
  owned: boolean;
  trafficDensity: number;
  zoneIssue: 0 | 1 | 2; // 0: ok, 1: missing utility, 2: far from road
  footprintSize: 1 | 2;
  visitors: number;
  civicBonus: number;
  hasSafety: boolean;
  hasEducation: boolean;
}

export interface HudSnapshot {
  money: number;
  day: number;
  year: number;
  month: number;
  speed: GameSpeed;
  tax: number;
  lastNet: number;
  jam: number;
  carCount: number;
  totalDebt: number;
  activeLoans: LoanRecord[];
  activeOrdinances: OrdinanceId[];
  missions: MissionStatus[];
  completedMissionCount: number;
  stats: CityStats;
  demand: [number, number, number];
  advisorText: string;
  advisorTone: 'neutral' | 'warn' | 'good';
  expandCost: number;
  ownedChunks: number;
  totalChunks: number;
  rank: string;
  reachedMilestones: number[];
  budget: BudgetBreakdown;
}

export interface PaintResult {
  placed: number;
  expanded: boolean;
  demolished: number;
  bridgesBuilt: number;
  errorToast?: string;
  infoToast?: string;
}

export interface ToastItem {
  id: number;
  message: string;
  tone: 'info' | 'warn' | 'milestone';
}
