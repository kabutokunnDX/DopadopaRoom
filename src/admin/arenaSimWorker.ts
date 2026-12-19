import type { ArenaBalanceConfig } from '../games/brawl-arena-online/shared/balance';
import type { ArenaRoomSettings } from '../games/brawl-arena-online/shared/rules';
import {
  computeCpuInput,
  createCpuMemory,
  newState,
  step,
  type CpuDifficulty,
  type PlayerInput,
} from '../games/brawl-arena-online/shared/sim';

export interface SimMatchJob {
  jobId: number;
  patternId: string;
  arenaId: ArenaRoomSettings['arenaId'];
  packs: number[]; // length 2 for 1v1, length 4 for 2v2
  swapped: boolean; // true if team0/team1 positions were swapped for fairness
  seed: number;
  rules: ArenaRoomSettings;
  balance: ArenaBalanceConfig;
  difficulty: CpuDifficulty;
}

export interface SimMatchResult {
  jobId: number;
  patternId: string;
  arenaId: ArenaRoomSettings['arenaId'];
  packs: number[];
  swapped: boolean;
  winner: -1 | 0 | 1; // -1 = draw/timeout guard, 0 = team0, 1 = team1
  wins: [number, number];
  rounds: number;
  fightTicks: number;
  dmgDealt: number[];
  cratesBroken: number[];
}

export type WorkerInMessage =
  | { type: 'run'; jobs: SimMatchJob[] }
  | { type: 'cancel' };

export type WorkerOutMessage =
  | { type: 'result'; result: SimMatchResult }
  | { type: 'done' };

interface WorkerScopeLike {
  onmessage: ((ev: MessageEvent<WorkerInMessage>) => void) | null;
  postMessage: (msg: WorkerOutMessage) => void;
}

const ctx = self as unknown as WorkerScopeLike;

let cancelled = false;

function runSingleMatch(job: SimMatchJob): SimMatchResult {
  const S = newState(job.seed, job.packs, job.balance, job.rules);
  const slotCount = job.packs.length;
  const mems = Array.from({ length: slotCount }, () => createCpuMemory(job.difficulty));
  const roundTicks = Math.max(10, Math.round((job.rules.roundTimeSec ?? 90) * 60));

  // Skip initial menu / countdown immediately for headless throughput
  S.phase = 'fight';
  S.timer = roundTicks;

  let fightTicks = 0;
  // Generous upper bound per match (e.g., max 9 rounds * roundTicks + safety margin)
  const maxFightTicks = Math.max(24_000, job.rules.winRounds * 2 * (roundTicks + 60));

  while ((S.phase as string) !== 'matchEnd' && fightTicks < maxFightTicks) {
    const curPhase: string = S.phase;
    if (curPhase === 'count') {
      S.phase = 'fight';
      S.timer = roundTicks;
      continue;
    }
    if (curPhase === 'roundEnd') {
      S.timer = 1;
      step(S, []);
      continue;
    }

    const inputs: PlayerInput[] = new Array(slotCount);
    for (let i = 0; i < slotCount; i++) {
      inputs[i] = computeCpuInput(S, mems[i], i);
    }
    step(S, inputs);
    fightTicks += 1;
  }

  let winner: -1 | 0 | 1 = -1;
  if (S.winner === 0 || S.winner === 1) {
    winner = S.winner;
  } else if (S.wins[0] > S.wins[1]) {
    winner = 0;
  } else if (S.wins[1] > S.wins[0]) {
    winner = 1;
  }

  return {
    jobId: job.jobId,
    patternId: job.patternId,
    arenaId: job.arenaId,
    packs: job.packs,
    swapped: job.swapped,
    winner,
    wins: [S.wins[0], S.wins[1]],
    rounds: S.round,
    fightTicks,
    dmgDealt: S.players.map((p) => p.dmgDealt),
    cratesBroken: S.players.map((p) => p.cratesBroken),
  };
}

ctx.onmessage = (ev) => {
  const msg = ev.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }
  if (msg.type === 'run') {
    cancelled = false;
    const jobs = msg.jobs;
    for (let i = 0; i < jobs.length; i++) {
      if (cancelled) break;
      const result = runSingleMatch(jobs[i]);
      ctx.postMessage({ type: 'result', result });
    }
    ctx.postMessage({ type: 'done' });
  }
};
