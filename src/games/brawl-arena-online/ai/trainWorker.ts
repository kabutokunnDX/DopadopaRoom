/// <reference lib="webworker" />
import {
  DEFAULT_ARENA_BALANCE,
  type ArenaBalanceConfig,
} from '../shared/balance.ts';
import {
  DEFAULT_ROOM_SETTINGS,
  sanitizeRoomSettings,
  type ArenaId,
  type ArenaRoomSettings,
} from '../shared/rules.ts';
import {
  PACKS,
  blankInput,
  computeCpuInput,
  createCpuMemory,
  newState,
  resetRound,
  step,
  type CpuDifficulty,
  type PlayerInput,
} from '../shared/sim.ts';
import {
  AI_HIDDEN_SIZE,
  AI_INPUT_SIZE,
  AI_OUTPUT_SIZE,
  AI_SCHEMA_VERSION,
  applyPerturbation,
  cloneBrain,
  computeAiInput,
  createRandomWeights,
  createSparsePerturbation,
  crossoverWeights,
  mutateWeights,
  type AiBehaviorStats,
  type AiBrain,
} from './brain.ts';

export type TrainOpponentMode = 'mixed' | 'self' | 'easy' | 'normal' | 'hard';

export interface TrainConfig {
  packId: number; // 0..PACKS.length-1, or -1 for all-character rotation
  arenaId: ArenaId | 'random';
  opponentMode: TrainOpponentMode;
  allPatterns?: boolean; // Automatically cycle every pack × enemy × arena × rule × difficulty
  populationSize: number;
  mutationSigma: number;
  matchesPerCandidate: number;
  maxTicksPerMatch: number;
  decisionSkip: number; // 1 (60Hz exact) or 2 (30Hz fast)
  balance?: ArenaBalanceConfig;
  rules?: ArenaRoomSettings;
  seedBrain?: AiBrain | null;
  seedToken?: number;
  brainName?: string;
}

export interface GenerationPoint {
  gen: number;
  bestFitness: number;
  avgFitness: number;
  winRate: number;
  benchmarkWinRate: number;
}

export interface MatchupCombo {
  myPack: number;
  enemyPack: number;
  arenaId: ArenaId;
  wallVision: boolean;
  cratesEnabled: boolean;
}

export interface TrainProgressMessage {
  type: 'progress';
  running: boolean;
  generation: number;
  totalMatches: number;
  totalTicks: number;
  matchesPerSec: number;
  bestFitness: number;
  avgFitness: number;
  winRate: number;
  benchmarkWinRate: number;
  bestBenchmarkWinRate: number;
  benchmarkImproved: boolean;
  champion: AiBrain;
  behavior: AiBehaviorStats;
  history: GenerationPoint[];
  uniqueMatchupsCovered: number;
  totalMatchupPairs: number;
  arenasCovered: number;
  ruleVariantsCovered: number;
  lastComboLabel: string;
  matrixCounts: number[][];
  matrixWins: number[][];
}

export type WorkerInboundMessage =
  | { type: 'start'; config: TrainConfig }
  | { type: 'pause' }
  | { type: 'reset' };

const ALL_ARENAS: readonly ArenaId[] = ['arenaA', 'arenaB', 'arenaC'];
const ALL_RULE_VARIANTS: ReadonlyArray<{ wallVision: boolean; cratesEnabled: boolean }> = [
  { wallVision: true, cratesEnabled: true },
  { wallVision: false, cratesEnabled: true },
  { wallVision: true, cratesEnabled: false },
  { wallVision: false, cratesEnabled: false },
];

// 14-match diverse non-mirror fixed benchmark vs CPU Normal covering all 7 packs,
// all 3 arenas, both left/right spawn sides, and mixed wallVision settings.
const BENCHMARK_FIXTURES: ReadonlyArray<{
  seed: number;
  myPack: number;
  enemyPack: number;
  arenaId: ArenaId;
  swapSides: boolean;
  wallVision: boolean;
}> = [
  { seed: 1001, myPack: 0, enemyPack: 1, arenaId: 'arenaA', swapSides: false, wallVision: true },
  { seed: 1002, myPack: 0, enemyPack: 4, arenaId: 'arenaB', swapSides: true, wallVision: false },
  { seed: 2001, myPack: 1, enemyPack: 0, arenaId: 'arenaA', swapSides: true, wallVision: true },
  { seed: 2002, myPack: 1, enemyPack: 5, arenaId: 'arenaC', swapSides: false, wallVision: true },
  { seed: 3001, myPack: 2, enemyPack: 3, arenaId: 'arenaB', swapSides: false, wallVision: true },
  { seed: 3002, myPack: 2, enemyPack: 0, arenaId: 'arenaC', swapSides: true, wallVision: false },
  { seed: 4001, myPack: 3, enemyPack: 2, arenaId: 'arenaB', swapSides: true, wallVision: true },
  { seed: 4002, myPack: 3, enemyPack: 1, arenaId: 'arenaA', swapSides: false, wallVision: false },
  { seed: 5001, myPack: 4, enemyPack: 5, arenaId: 'arenaC', swapSides: false, wallVision: true },
  { seed: 5002, myPack: 4, enemyPack: 2, arenaId: 'arenaA', swapSides: true, wallVision: true },
  { seed: 6001, myPack: 5, enemyPack: 4, arenaId: 'arenaC', swapSides: true, wallVision: true },
  { seed: 6002, myPack: 5, enemyPack: 3, arenaId: 'arenaB', swapSides: false, wallVision: false },
  { seed: 7001, myPack: 6, enemyPack: 0, arenaId: 'arenaA', swapSides: false, wallVision: true },
  { seed: 7002, myPack: 6, enemyPack: 5, arenaId: 'arenaC', swapSides: true, wallVision: false },
];

let running = false;
let loopTimer: ReturnType<typeof setTimeout> | null = null;
let cfg: TrainConfig | null = null;
let activeSeedToken: number | undefined = undefined;
let population: number[][] = [];
let hallOfFame: number[][] = [];
let generation = 0;
let stagnantGens = 0;
let totalMatches = 0;
let totalTicks = 0;
let champion: AiBrain | null = null;
let lastBenchmarkWr = 0;
let bestBenchmarkWr = -1;
let bestBenchmarkFit = -99999;
let history: GenerationPoint[] = [];

let comboDeck: MatchupCombo[] = [];
let comboCursor = 0;
let ruleVariantIdx = 0;
let matrixCounts: number[][] = [];
let matrixWins: number[][] = [];
let coveredArenas = new Set<ArenaId>();
let coveredRules = new Set<string>();
let lastComboLabel = '';

function createEmptyMatrix(): number[][] {
  return Array.from({ length: PACKS.length }, () =>
    Array.from({ length: PACKS.length }, () => 0)
  );
}

function resetCoverage(): void {
  comboDeck = [];
  comboCursor = 0;
  ruleVariantIdx = 0;
  matrixCounts = createEmptyMatrix();
  matrixWins = createEmptyMatrix();
  coveredArenas = new Set<ArenaId>();
  coveredRules = new Set<string>();
  lastComboLabel = '';
}

function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function refillComboDeck(conf: TrainConfig): void {
  const myPacks =
    conf.packId >= 0 && conf.packId < PACKS.length
      ? [conf.packId]
      : Array.from({ length: PACKS.length }, (_, i) => i);
  const arenas: readonly ArenaId[] =
    conf.allPatterns || conf.arenaId === 'random' ? ALL_ARENAS : [conf.arenaId];

  const deck: MatchupCombo[] = [];
  for (const myPack of myPacks) {
    for (let enemyPack = 0; enemyPack < PACKS.length; enemyPack++) {
      for (const arenaId of arenas) {
        const rv = conf.allPatterns
          ? ALL_RULE_VARIANTS[ruleVariantIdx++ % ALL_RULE_VARIANTS.length]
          : {
              wallVision: conf.rules?.wallVision ?? DEFAULT_ROOM_SETTINGS.wallVision,
              cratesEnabled: conf.rules?.cratesEnabled ?? DEFAULT_ROOM_SETTINGS.cratesEnabled,
            };
        deck.push({
          myPack,
          enemyPack,
          arenaId,
          wallVision: rv.wallVision,
          cratesEnabled: rv.cratesEnabled,
        });
      }
    }
  }
  shuffleInPlace(deck);
  comboDeck = deck;
  comboCursor = 0;
}

function nextCombo(conf: TrainConfig): MatchupCombo {
  if (comboCursor >= comboDeck.length) {
    refillComboDeck(conf);
  }
  return comboDeck[comboCursor++];
}

function countCoveredPairs(conf: TrainConfig): { covered: number; total: number } {
  const isSingle = conf.packId >= 0 && conf.packId < PACKS.length;
  let covered = 0;
  if (isSingle) {
    const row = matrixCounts[conf.packId] ?? [];
    for (let c = 0; c < PACKS.length; c++) {
      if ((row[c] ?? 0) > 0) covered++;
    }
    return { covered, total: PACKS.length };
  }
  for (let r = 0; r < PACKS.length; r++) {
    for (let c = 0; c < PACKS.length; c++) {
      if ((matrixCounts[r]?.[c] ?? 0) > 0) covered++;
    }
  }
  return { covered, total: PACKS.length * PACKS.length };
}

function resolveOpponent(
  mode: TrainOpponentMode,
  allPatterns: boolean,
  matchIdx: number,
  gen: number
): { kind: 'cpu'; diff: CpuDifficulty } | { kind: 'ai'; weights: number[] } {
  if (!allPatterns && (mode === 'easy' || mode === 'normal' || mode === 'hard')) {
    return { kind: 'cpu', diff: mode };
  }
  if (!allPatterns && mode === 'self') {
    if (hallOfFame.length > 0 && Math.random() < 0.75) {
      const pick = hallOfFame[Math.floor(Math.random() * hallOfFame.length)];
      return { kind: 'ai', weights: pick };
    }
    return { kind: 'cpu', diff: 'normal' };
  }
  if (allPatterns) {
    const slot = (matchIdx + gen) % 4;
    if (slot === 0) return { kind: 'cpu', diff: 'easy' };
    if (slot === 1) return { kind: 'cpu', diff: 'normal' };
    if (slot === 2) return { kind: 'cpu', diff: 'hard' };
    if (hallOfFame.length > 0) {
      const pick = hallOfFame[Math.floor(Math.random() * hallOfFame.length)];
      return { kind: 'ai', weights: pick };
    }
    return { kind: 'cpu', diff: 'normal' };
  }
  if (matchIdx % 2 === 0 || hallOfFame.length === 0) {
    const diff: CpuDifficulty =
      gen < 8 ? 'easy' : gen < 24 ? 'normal' : matchIdx % 4 === 0 ? 'hard' : 'normal';
    return { kind: 'cpu', diff };
  }
  const pick = hallOfFame[Math.floor(Math.random() * hallOfFame.length)];
  return { kind: 'ai', weights: pick };
}

interface MatchResult {
  fitness: number;
  win: number;
  ticks: number;
  distSum: number;
  decisions: number;
  atkCount: number;
  s1Count: number;
  s2Count: number;
  dodgeCount: number;
  ultCount: number;
  strafeSignSum: number;
}

function runSingleHeadlessMatch(
  candidateWeights: number[],
  conf: TrainConfig,
  combo: MatchupCombo,
  opponent: { kind: 'cpu'; diff: CpuDifficulty } | { kind: 'ai'; weights: number[] },
  seed: number,
  swapSides: boolean
): MatchResult {
  const baseRules = sanitizeRoomSettings(conf.rules ?? DEFAULT_ROOM_SETTINGS);
  const roundSec = Math.max(15, Math.ceil(conf.maxTicksPerMatch / 60));
  const trainRules: ArenaRoomSettings = {
    ...baseRules,
    arenaId: combo.arenaId,
    wallVision: combo.wallVision,
    cratesEnabled: combo.cratesEnabled,
    teamSize: 1,
    winRounds: 1,
    roundTimeSec: (roundSec <= 45 ? 45 : roundSec <= 60 ? 60 : 90) as 45 | 60 | 90,
  };

  const myIdx = swapSides ? 1 : 0;
  const enIdx = swapSides ? 0 : 1;
  const packs = swapSides ? [combo.enemyPack, combo.myPack] : [combo.myPack, combo.enemyPack];

  const S = newState(seed, packs, conf.balance ?? DEFAULT_ARENA_BALANCE, trainRules);
  resetRound(S);
  S.phase = 'fight';
  S.timer = conf.maxTicksPerMatch;

  const maxHp = Math.max(1, Math.round((S.balance?.common?.hp ?? 100) * trainRules.hpMul));
  const cpuMem = opponent.kind === 'cpu' ? createCpuMemory(opponent.diff) : null;
  const skip = Math.max(1, Math.min(3, conf.decisionSkip || 2));

  let myIn: PlayerInput = blankInput();
  let enIn: PlayerInput = blankInput();
  const frameInputs: PlayerInput[] = [blankInput(), blankInput()];

  let ticks = 0;
  let distSum = 0;
  let minDist = 1400;
  let stuckTicks = 0;
  let decisions = 0;
  let atkCount = 0;
  let s1Count = 0;
  let s2Count = 0;
  let dodgeCount = 0;
  let ultCount = 0;
  let strafeSignSum = 0;

  while (S.phase === 'fight' && ticks < conf.maxTicksPerMatch) {
    const meBefore = S.players[myIdx];
    const px = meBefore?.x ?? 0;
    const py = meBefore?.y ?? 0;

    if (ticks % skip === 0) {
      myIn = computeAiInput(S, candidateWeights, myIdx);
      enIn =
        opponent.kind === 'cpu'
          ? computeCpuInput(S, cpuMem!, enIdx)
          : computeAiInput(S, opponent.weights, enIdx);

      const me = S.players[myIdx];
      const en = S.players[enIdx];
      if (me && en) {
        const d = Math.hypot(en.x - me.x, en.y - me.y);
        distSum += d;
        if (d < minDist) minDist = d;
      }
      decisions++;
      if (myIn.atk) atkCount++;
      if (myIn.s1) s1Count++;
      if (myIn.s2) s2Count++;
      if (myIn.dodge) dodgeCount++;
      if (myIn.ult) ultCount++;
      strafeSignSum += myIn.my;
    } else {
      // Hold movement & aim smoothly between decisions; only edge-trigger discrete actions
      myIn = { ...myIn, s1: 0, s2: 0, dodge: 0, ult: 0 };
      enIn = { ...enIn, s1: 0, s2: 0, dodge: 0, ult: 0 };
    }

    frameInputs[myIdx] = myIn;
    frameInputs[enIdx] = enIn;
    step(S, frameInputs);
    ticks++;

    const meAfter = S.players[myIdx];
    if (meAfter && meAfter.stun <= 0 && meAfter.hp > 0) {
      const moveCmd = Math.hypot(myIn.mx, myIn.my);
      const moved = Math.hypot(meAfter.x - px, meAfter.y - py);
      if (moveCmd > 0.35 && moved < 0.35) {
        stuckTicks++;
      }
    }
  }

  const me = S.players[myIdx];
  const en = S.players[enIdx];
  const myHp = Math.max(0, me?.hp ?? 0);
  const enHp = Math.max(0, en?.hp ?? 0);
  const dmgDealt = me?.dmgDealt ?? 0;
  const dmgTaken = en?.dmgDealt ?? 0;
  const cratesBroken = Math.min(4, me?.cratesBroken ?? 0);

  let win = 0;
  let winBonus = 0;
  if (enHp <= 0 && myHp > 0) {
    win = 1;
    winBonus = 140 + (1 - ticks / conf.maxTicksPerMatch) * 30 + (myHp / maxHp) * 35;
  } else if (myHp <= 0 && enHp > 0) {
    win = 0;
    winBonus = -25;
  } else if (myHp > enHp) {
    win = 0.65;
    winBonus = 40 + ((myHp - enHp) / maxHp) * 60;
  } else if (myHp < enHp) {
    win = 0;
    winBonus = -18;
  } else {
    win = 0.35;
    winBonus = 0;
  }

  // Smooth honest shaping: reward combat damage, avoiding damage, crates, and reaching combat range.
  // Penalize wall-grinding / getting stuck and completely passive zero-damage runs.
  const closeBonus = minDist > 180 ? Math.max(0, (600 - minDist) / 420) * 14 : 14;
  const stuckPenalty = Math.min(30, stuckTicks * 0.22);
  const passivePenalty = dmgDealt < 1 ? -25 : 0;

  const fitness =
    winBonus +
    dmgDealt * 1.35 -
    dmgTaken * 0.85 +
    cratesBroken * 5 +
    closeBonus -
    stuckPenalty +
    passivePenalty;

  return {
    fitness,
    win,
    ticks,
    distSum,
    decisions,
    atkCount,
    s1Count,
    s2Count,
    dodgeCount,
    ultCount,
    strafeSignSum,
  };
}

function evaluateBenchmark(
  weights: number[],
  conf: TrainConfig
): { winRate: number; avgFitness: number } {
  let wins = 0;
  let fit = 0;
  const isSingle = conf.packId >= 0 && conf.packId < PACKS.length;
  for (let i = 0; i < BENCHMARK_FIXTURES.length; i++) {
    const f = BENCHMARK_FIXTURES[i];
    const myPack = isSingle ? conf.packId : f.myPack;
    const combo: MatchupCombo = {
      myPack,
      enemyPack: f.enemyPack,
      arenaId: f.arenaId,
      wallVision: f.wallVision,
      cratesEnabled: true,
    };
    const res = runSingleHeadlessMatch(
      weights,
      conf,
      combo,
      { kind: 'cpu', diff: 'normal' },
      f.seed,
      f.swapSides
    );
    wins += res.win;
    fit += res.fitness;
  }
  return {
    winRate: Math.round((wins / BENCHMARK_FIXTURES.length) * 1000) / 10,
    avgFitness: Math.round((fit / BENCHMARK_FIXTURES.length) * 10) / 10,
  };
}

function effectiveSigma(baseSigma: number): number {
  // Smooth annealing so fine-tuning doesn't destroy skills after hundreds of generations,
  // with a modest stagnation rebound to escape local plateaus.
  const decay = 1 / (1 + generation * 0.008);
  const floor = 0.025;
  const rebound = stagnantGens > 15 ? Math.min(1.55, 1 + (stagnantGens - 15) * 0.025) : 1;
  return Math.max(floor, Math.min(0.32, baseSigma * decay * rebound));
}

function initPopulation(conf: TrainConfig): void {
  population = [];
  hallOfFame = [];
  resetCoverage();
  activeSeedToken = conf.seedToken;
  stagnantGens = 0;
  const popSize = Math.max(8, Math.min(40, conf.populationSize));

  if (conf.seedBrain && conf.seedBrain.weights?.length === createRandomWeights().length) {
    const base = conf.seedBrain.weights.slice();
    population.push(base);
    hallOfFame.push(base.slice());
    const halfPairs = Math.floor((popSize - 1) / 2);
    for (let p = 0; p < halfPairs && population.length + 1 < popSize; p++) {
      const d = createSparsePerturbation(conf.mutationSigma * (p < 3 ? 0.7 : 1.1), 0.2);
      population.push(applyPerturbation(base, d, 1));
      population.push(applyPerturbation(base, d, -1));
    }
    while (population.length < popSize) {
      population.push(mutateWeights(base, conf.mutationSigma * 0.5, 0.14));
    }
    generation = conf.seedBrain.generation || 0;
    totalMatches = conf.seedBrain.totalMatches || 0;
    champion = cloneBrain(conf.seedBrain);
    if (typeof conf.seedBrain.benchmarkWinRate === 'number') {
      lastBenchmarkWr = Math.round(conf.seedBrain.benchmarkWinRate * 1000) / 10;
      bestBenchmarkWr = lastBenchmarkWr;
      bestBenchmarkFit = conf.seedBrain.benchmarkFitness ?? -99999;
    } else {
      lastBenchmarkWr = 0;
      bestBenchmarkWr = -1;
      bestBenchmarkFit = -99999;
    }
  } else {
    for (let i = 0; i < popSize; i++) {
      population.push(createRandomWeights());
    }
    generation = 0;
    totalMatches = 0;
    champion = null;
    lastBenchmarkWr = 0;
    bestBenchmarkWr = -1;
    bestBenchmarkFit = -99999;
  }
  totalTicks = 0;
  history = [];
  refillComboDeck(conf);
}

function emitProgress(
  conf: TrainConfig,
  matchesPerSec: number,
  avgFitness: number,
  benchmarkImproved = false
): void {
  if (!champion) return;
  const { covered, total } = countCoveredPairs(conf);
  const last = history[history.length - 1];
  const msg: TrainProgressMessage = {
    type: 'progress',
    running,
    generation,
    totalMatches,
    totalTicks,
    matchesPerSec,
    bestFitness: last?.bestFitness ?? champion.fitness,
    avgFitness: last?.avgFitness ?? Math.round(avgFitness * 10) / 10,
    winRate: last?.winRate ?? Math.round(champion.winRate * 1000) / 10,
    benchmarkWinRate: lastBenchmarkWr,
    bestBenchmarkWinRate: Math.max(0, bestBenchmarkWr),
    benchmarkImproved,
    champion,
    behavior: champion.behavior ?? {
      avgDist: 200,
      atkRate: 0,
      s1Rate: 0,
      s2Rate: 0,
      dodgeRate: 0,
      ultRate: 0,
      strafeBias: 0,
    },
    history: history.slice(),
    uniqueMatchupsCovered: covered,
    totalMatchupPairs: total,
    arenasCovered: coveredArenas.size,
    ruleVariantsCovered: coveredRules.size,
    lastComboLabel,
    matrixCounts: matrixCounts.map((r) => r.slice()),
    matrixWins: matrixWins.map((r) => r.slice()),
  };
  self.postMessage(msg);
}

function runOneGeneration(): void {
  if (!running || !cfg) return;
  const conf = cfg;
  const t0 = performance.now();
  const popSize = population.length;
  const matchesPer = Math.max(2, Math.min(8, conf.matchesPerCandidate));
  const useAll = Boolean(conf.allPatterns);

  // Common Random Numbers (CRN): every candidate in this generation faces the EXACT
  // same scenarios, opponents, and RNG seeds so selection compares real skill, not luck.
  const genCombos: MatchupCombo[] = [];
  const genOpps: Array<{ kind: 'cpu'; diff: CpuDifficulty } | { kind: 'ai'; weights: number[] }> = [];
  const genSeeds: number[] = [];
  const baseSeed = ((generation + 1) * 2654435761) >>> 0;

  for (let m = 0; m < matchesPer; m++) {
    genCombos.push(nextCombo(conf));
    genOpps.push(resolveOpponent(conf.opponentMode, useAll, m, generation));
    genSeeds.push((baseSeed + m * 10007) >>> 0);
  }

  const scored: Array<{
    weights: number[];
    fitness: number;
    winRate: number;
    behavior: AiBehaviorStats;
  }> = [];

  let genMatches = 0;
  let genTicks = 0;

  for (let i = 0; i < popSize; i++) {
    const w = population[i];
    let fitSum = 0;
    let winSum = 0;
    let distSum = 0;
    let decSum = 0;
    let atkSum = 0;
    let s1Sum = 0;
    let s2Sum = 0;
    let dodgeSum = 0;
    let ultSum = 0;
    let strafeSum = 0;

    for (let m = 0; m < matchesPer; m++) {
      const combo = genCombos[m];
      const opp = genOpps[m];
      const res = runSingleHeadlessMatch(w, conf, combo, opp, genSeeds[m], m % 2 === 1);
      fitSum += res.fitness;
      winSum += res.win;
      genMatches++;
      genTicks += res.ticks;
      distSum += res.distSum;
      decSum += res.decisions;
      atkSum += res.atkCount;
      s1Sum += res.s1Count;
      s2Sum += res.s2Count;
      dodgeSum += res.dodgeCount;
      ultSum += res.ultCount;
      strafeSum += res.strafeSignSum;

      if (matrixCounts[combo.myPack] && matrixWins[combo.myPack]) {
        matrixCounts[combo.myPack][combo.enemyPack] += 1;
        matrixWins[combo.myPack][combo.enemyPack] += res.win;
      }
      coveredArenas.add(combo.arenaId);
      coveredRules.add(`${combo.wallVision ? 1 : 0}_${combo.cratesEnabled ? 1 : 0}`);
    }

    const denom = Math.max(1, decSum);
    scored.push({
      weights: w,
      fitness: fitSum / matchesPer,
      winRate: winSum / matchesPer,
      behavior: {
        avgDist: Math.round(distSum / denom),
        atkRate: atkSum / denom,
        s1Rate: s1Sum / denom,
        s2Rate: s2Sum / denom,
        dodgeRate: dodgeSum / denom,
        ultRate: ultSum / denom,
        strafeBias: strafeSum / denom,
      },
    });
  }

  const lastCombo = genCombos[genCombos.length - 1];
  if (lastCombo) {
    const myTitle = PACKS[lastCombo.myPack]?.title ?? `P${lastCombo.myPack}`;
    const enTitle = PACKS[lastCombo.enemyPack]?.title ?? `P${lastCombo.enemyPack}`;
    const arenaLabel =
      lastCombo.arenaId === 'arenaB'
        ? 'Arena B'
        : lastCombo.arenaId === 'arenaC'
          ? 'Arena C'
          : 'Arena A';
    const rvLabel = `壁視認${lastCombo.wallVision ? 'ON' : 'OFF'}・木箱${lastCombo.cratesEnabled ? 'あり' : 'なし'}`;
    lastComboLabel = `${myTitle} vs ${enTitle} · ${arenaLabel} · ${rvLabel}`;
  }

  scored.sort((a, b) => b.fitness - a.fitness);

  const best = scored[0];
  const avgFitness = scored.reduce((s, x) => s + x.fitness, 0) / scored.length;

  generation++;
  totalMatches += genMatches;
  totalTicks += genTicks;

  // Periodic apples-to-apples fixed 12-match benchmark vs CPU Normal
  let benchmarkImproved = false;
  let benchmarkFit = champion?.benchmarkFitness ?? best.fitness;
  let ranBenchmark = false;
  if (generation === 1 || bestBenchmarkWr < 0 || generation % 4 === 0 || !champion) {
    ranBenchmark = true;
    const bm = evaluateBenchmark(best.weights, conf);
    lastBenchmarkWr = bm.winRate;
    benchmarkFit = bm.avgFitness;
    const beatWr = bm.winRate > bestBenchmarkWr;
    const tiedButStronger =
      Math.abs(bm.winRate - bestBenchmarkWr) < 0.05 && bm.avgFitness > bestBenchmarkFit;
    if (beatWr || tiedButStronger || bestBenchmarkWr < 0) {
      bestBenchmarkWr = bm.winRate;
      bestBenchmarkFit = bm.avgFitness;
      benchmarkImproved = true;
      stagnantGens = 0;
    } else {
      stagnantGens++;
    }
  } else {
    stagnantGens++;
  }

  const elapsedSec = Math.max(0.001, (performance.now() - t0) / 1000);
  const matchesPerSec = Math.round(genMatches / elapsedSec);

  if (benchmarkImproved || hallOfFame.length === 0) {
    hallOfFame.push(best.weights.slice());
    if (hallOfFame.length > 10) {
      hallOfFame.shift();
    }
  }

  const bestWinRate = best.winRate;
  const shouldUpdateChampion = !champion || (ranBenchmark && benchmarkImproved);

  if (shouldUpdateChampion) {
    champion = {
      version: AI_SCHEMA_VERSION,
      name:
        conf.brainName ||
        (conf.packId >= 0
          ? `${PACKS[conf.packId]?.title ?? 'AI'} v3 Mk.${generation}`
          : `全パターン万能AI v3 Mk.${generation}`),
      packId: conf.packId,
      generation,
      fitness: Math.round(best.fitness * 10) / 10,
      winRate: Math.round(bestWinRate * 1000) / 1000,
      benchmarkWinRate: Math.round(lastBenchmarkWr * 10) / 1000,
      benchmarkFitness: Math.round(benchmarkFit * 10) / 10,
      totalMatches,
      updatedAt: Date.now(),
      inSize: AI_INPUT_SIZE,
      hidSize: AI_HIDDEN_SIZE,
      outSize: AI_OUTPUT_SIZE,
      weights: best.weights.slice(),
      behavior: best.behavior,
    };
  } else if (champion) {
    champion = {
      ...champion,
      generation,
      totalMatches,
      updatedAt: Date.now(),
    };
  }

  history.push({
    gen: generation,
    bestFitness: Math.round(best.fitness * 10) / 10,
    avgFitness: Math.round(avgFitness * 10) / 10,
    winRate: Math.round(bestWinRate * 1000) / 10,
    benchmarkWinRate: lastBenchmarkWr,
  });
  if (history.length > 120) {
    history.shift();
  }

  // Next generation: protected champion + latest elite + antithetic (+e/-e) sparse pairs
  // + fine-tune crossovers + 1 fresh/wide explorer to prevent stagnation.
  const nextPop: number[][] = [];
  const anchor = champion ? champion.weights : best.weights;
  nextPop.push(anchor.slice());
  if (best.weights !== anchor && nextPop.length < popSize) {
    nextPop.push(best.weights.slice());
  }

  const sigma = effectiveSigma(conf.mutationSigma);
  const pairTarget = Math.max(2, Math.floor((popSize - nextPop.length) * 0.35));
  for (let p = 0; p < pairTarget && nextPop.length + 1 < popSize; p++) {
    const parent = p % 2 === 0 ? anchor : scored[Math.min(p, scored.length - 1)].weights;
    const d = createSparsePerturbation(sigma, p < 2 ? 0.16 : 0.28);
    nextPop.push(applyPerturbation(parent, d, 1));
    nextPop.push(applyPerturbation(parent, d, -1));
  }

  const parentPoolSize = Math.max(2, Math.min(scored.length, Math.floor(popSize * 0.3)));
  while (nextPop.length < popSize - 1) {
    const p1 = scored[Math.floor(Math.random() * parentPoolSize)].weights;
    const p2 = scored[Math.floor(Math.random() * parentPoolSize)].weights;
    if (Math.random() < 0.5) {
      nextPop.push(crossoverWeights(p1, p2, sigma * 0.75, 0.12));
    } else {
      nextPop.push(mutateWeights(p1, sigma * 0.65, 0.12));
    }
  }
  while (nextPop.length < popSize) {
    nextPop.push(
      Math.random() < 0.35
        ? createRandomWeights()
        : mutateWeights(anchor, sigma * 1.65, 0.42)
    );
  }
  population = nextPop;

  emitProgress(conf, matchesPerSec, avgFitness, benchmarkImproved);

  if (running) {
    loopTimer = setTimeout(runOneGeneration, 0);
  }
}

self.onmessage = (ev: MessageEvent<WorkerInboundMessage>) => {
  const data = ev.data;
  if (!data) return;

  if (data.type === 'start') {
    const tokenChanged =
      data.config.seedToken !== undefined && data.config.seedToken !== activeSeedToken;
    const isFresh =
      tokenChanged ||
      !cfg ||
      cfg.packId !== data.config.packId ||
      Boolean(cfg.allPatterns) !== Boolean(data.config.allPatterns) ||
      population.length !== Math.max(8, Math.min(40, data.config.populationSize));
    cfg = data.config;
    if (isFresh || population.length === 0) {
      initPopulation(data.config);
    } else {
      refillComboDeck(data.config);
    }
    running = true;
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(runOneGeneration, 0);
  } else if (data.type === 'pause') {
    running = false;
    if (loopTimer) {
      clearTimeout(loopTimer);
      loopTimer = null;
    }
    if (cfg && champion) {
      emitProgress(cfg, 0, history[history.length - 1]?.avgFitness ?? champion.fitness, false);
    }
  } else if (data.type === 'reset') {
    running = false;
    if (loopTimer) {
      clearTimeout(loopTimer);
      loopTimer = null;
    }
    activeSeedToken = undefined;
    stagnantGens = 0;
    if (cfg) {
      initPopulation({ ...cfg, seedBrain: null });
    } else {
      population = [];
      hallOfFame = [];
      generation = 0;
      totalMatches = 0;
      totalTicks = 0;
      champion = null;
      lastBenchmarkWr = 0;
      bestBenchmarkWr = -1;
      bestBenchmarkFit = -99999;
      history = [];
      resetCoverage();
    }
  }
};
