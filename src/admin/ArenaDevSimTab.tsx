import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Cpu,
  Download,
  FlaskConical,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import {
  cloneArenaBalance,
  type ArenaBalanceConfig,
} from '../games/brawl-arena-online/shared/balance';
import {
  ARENA_META_LIST,
  DEFAULT_ROOM_SETTINGS,
  getArenaLabel,
  type ArenaId,
  type ArenaRoomSettings,
  type ItemDropRateOption,
  type RoundTimeOption,
  type WinRoundsOption,
} from '../games/brawl-arena-online/shared/rules';
import {
  CPU_DIFFICULTY_LABELS,
  PACKS,
  type CpuDifficulty,
} from '../games/brawl-arena-online/shared/sim';
import type { SimMatchJob, SimMatchResult, WorkerOutMessage } from './arenaSimWorker';

interface ArenaDevSimTabProps {
  savedConfig: ArenaBalanceConfig;
  draftConfig: ArenaBalanceConfig;
}

type SimMode = 'round_robin_1v1' | 'custom_1v1' | 'custom_2v2';
type ArenaSelection = ArenaId | 'all';

interface MatchPattern {
  id: string;
  label: string;
  team0: number[]; // pack IDs
  team1: number[]; // pack IDs
}

interface PackStatSummary {
  packId: number;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  roundsWon: number;
  roundsPlayed: number;
  avgDmg: number;
  avgCrates: number;
  avgDurationSec: number;
}

interface PatternStatSummary {
  id: string;
  label: string;
  team0: number[];
  team1: number[];
  matches: number;
  team0Wins: number;
  team1Wins: number;
  draws: number;
  team0WinRate: number;
  avgDurationSec: number;
  avgScore0: number;
  avgScore1: number;
  avgDmg0: number;
  avgDmg1: number;
}

interface MatrixCell {
  matches: number;
  wins: number;
  draws: number;
}

function packShortName(packId: number): string {
  return PACKS[packId]?.title ?? `P${packId}`;
}

function teamLabel(packs: number[]): string {
  return packs.map(packShortName).join(' + ');
}

function downloadCsv(filename: string, rows: string[][]): void {
  const csv = rows
    .map((cols) =>
      cols
        .map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function getWinRateColorClass(rate: number): string {
  if (rate >= 60) return 'bg-emerald-900/60 text-emerald-200 border-emerald-700/60';
  if (rate >= 54) return 'bg-emerald-950/70 text-emerald-300 border-emerald-800/50';
  if (rate <= 40) return 'bg-red-900/60 text-red-200 border-red-700/60';
  if (rate <= 46) return 'bg-red-950/70 text-red-300 border-red-800/50';
  return 'bg-zinc-900/80 text-zinc-200 border-zinc-700/60';
}

export const ArenaDevSimTab: React.FC<ArenaDevSimTabProps> = ({
  savedConfig,
  draftConfig,
}) => {
  const defaultWorkers = useMemo(() => {
    if (typeof navigator === 'undefined') return 4;
    return Math.max(1, Math.min(6, navigator.hardwareConcurrency || 4));
  }, []);

  const [mode, setMode] = useState<SimMode>('round_robin_1v1');
  const [includeMirrors, setIncludeMirrors] = useState(false);
  const [arenaSel, setArenaSel] = useState<ArenaSelection>('arenaA');
  const [balanceSource, setBalanceSource] = useState<'draft' | 'saved'>('draft');
  const [difficulty, setDifficulty] = useState<CpuDifficulty>('hard');
  const [matchesPerPattern, setMatchesPerPattern] = useState(20);
  const [swapSides, setSwapSides] = useState(true);
  const [workerCount, setWorkerCount] = useState(defaultWorkers);

  const [winRounds, setWinRounds] = useState<WinRoundsOption>(DEFAULT_ROOM_SETTINGS.winRounds);
  const [roundTimeSec, setRoundTimeSec] = useState<RoundTimeOption>(DEFAULT_ROOM_SETTINGS.roundTimeSec);
  const [itemDropRate, setItemDropRate] = useState<ItemDropRateOption>(DEFAULT_ROOM_SETTINGS.itemDropRate);
  const [cratesEnabled, setCratesEnabled] = useState<boolean>(DEFAULT_ROOM_SETTINGS.cratesEnabled);
  const [wallVision, setWallVision] = useState<boolean>(DEFAULT_ROOM_SETTINGS.wallVision);

  // Custom patterns for 1v1 and 2v2
  const [customPatterns1v1, setCustomPatterns1v1] = useState<MatchPattern[]>([
    { id: 'c1_0', label: `${packShortName(0)} vs ${packShortName(1)}`, team0: [0], team1: [1] },
    { id: 'c1_1', label: `${packShortName(0)} vs ${packShortName(3)}`, team0: [0], team1: [3] },
  ]);
  const [customPatterns2v2, setCustomPatterns2v2] = useState<MatchPattern[]>([
    { id: 'c2_0', label: `${teamLabel([0, 1])} vs ${teamLabel([2, 3])}`, team0: [0, 1], team1: [2, 3] },
    { id: 'c2_1', label: `${teamLabel([0, 4])} vs ${teamLabel([1, 2])}`, team0: [0, 4], team1: [1, 2] },
  ]);

  const [addP0a, setAddP0a] = useState(0);
  const [addP0b, setAddP0b] = useState(1);
  const [addP1a, setAddP1a] = useState(2);
  const [addP1b, setAddP1b] = useState(4);

  const [running, setRunning] = useState(false);
  const [totalJobs, setTotalJobs] = useState(0);
  const [completedJobs, setCompletedJobs] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [results, setResults] = useState<SimMatchResult[]>([]);
  const [lastRunMeta, setLastRunMeta] = useState<{
    mode: SimMode;
    arenaSel: ArenaSelection;
    difficulty: CpuDifficulty;
    balanceLabel: string;
    patterns: MatchPattern[];
  } | null>(null);

  const workersRef = useRef<Worker[]>([]);
  const bufferRef = useRef<SimMatchResult[]>([]);
  const startedAtRef = useRef<number>(0);
  const doneWorkersRef = useRef<number>(0);
  const flushTimerRef = useRef<number | null>(null);
  const activeRunIdRef = useRef<number>(0);

  const isDraftDifferent = useMemo(
    () => JSON.stringify(draftConfig) !== JSON.stringify(savedConfig),
    [draftConfig, savedConfig]
  );

  const activePatterns = useMemo<MatchPattern[]>(() => {
    if (mode === 'round_robin_1v1') {
      const list: MatchPattern[] = [];
      for (let i = 0; i < PACKS.length; i++) {
        for (let j = includeMirrors ? i : i + 1; j < PACKS.length; j++) {
          list.push({
            id: `rr_${i}_${j}`,
            label: `${packShortName(i)} vs ${packShortName(j)}`,
            team0: [i],
            team1: [j],
          });
        }
      }
      return list;
    }
    if (mode === 'custom_1v1') return customPatterns1v1;
    return customPatterns2v2;
  }, [mode, includeMirrors, customPatterns1v1, customPatterns2v2]);

  const plannedArenas = useMemo<ArenaId[]>(
    () => (arenaSel === 'all' ? ARENA_META_LIST.map((a) => a.id) : [arenaSel]),
    [arenaSel]
  );

  const plannedTotalMatches = activePatterns.length * plannedArenas.length * matchesPerPattern;

  const stopWorkers = useCallback(() => {
    activeRunIdRef.current += 1;
    if (flushTimerRef.current !== null) {
      window.clearInterval(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    for (const w of workersRef.current) {
      try {
        w.postMessage({ type: 'cancel' });
        w.terminate();
      } catch {
        // ignore
      }
    }
    workersRef.current = [];
    setRunning(false);
    setResults([...bufferRef.current]);
    setCompletedJobs(bufferRef.current.length);
    if (startedAtRef.current > 0) {
      setElapsedMs(performance.now() - startedAtRef.current);
    }
  }, []);

  useEffect(() => {
    return () => {
      stopWorkers();
    };
  }, [stopWorkers]);

  const handleStart = useCallback(() => {
    if (activePatterns.length === 0) return;
    stopWorkers();

    const runId = activeRunIdRef.current;
    const balance = cloneArenaBalance(balanceSource === 'draft' ? draftConfig : savedConfig);
    const jobs: SimMatchJob[] = [];
    let jobId = 0;
    const baseSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;

    for (const pattern of activePatterns) {
      for (const arenaId of plannedArenas) {
        const rules: ArenaRoomSettings = {
          arenaId,
          teamSize: mode === 'custom_2v2' ? 2 : 1,
          winRounds,
          wallVision,
          cratesEnabled,
          itemDropRate,
          roundTimeSec,
          ultChargeMul: 1,
          hpMul: 1,
        };
        for (let m = 0; m < matchesPerPattern; m++) {
          const swapped = swapSides && m % 2 === 1;
          const packs = swapped
            ? [...pattern.team1, ...pattern.team0]
            : [...pattern.team0, ...pattern.team1];
          jobs.push({
            jobId,
            patternId: pattern.id,
            arenaId,
            packs,
            swapped,
            seed: (baseSeed + jobId * 2654435761) >>> 0,
            rules,
            balance,
            difficulty,
          });
          jobId += 1;
        }
      }
    }

    bufferRef.current = [];
    doneWorkersRef.current = 0;
    startedAtRef.current = performance.now();
    setResults([]);
    setCompletedJobs(0);
    setTotalJobs(jobs.length);
    setElapsedMs(0);
    setRunning(true);
    setLastRunMeta({
      mode,
      arenaSel,
      difficulty,
      balanceLabel: balanceSource === 'draft' ? '編集中ドラフト数値' : '本番保存済み数値',
      patterns: activePatterns.map((p) => ({ ...p, team0: [...p.team0], team1: [...p.team1] })),
    });

    const actualWorkers = Math.max(1, Math.min(workerCount, jobs.length));
    const buckets: SimMatchJob[][] = Array.from({ length: actualWorkers }, () => []);
    for (let i = 0; i < jobs.length; i++) {
      buckets[i % actualWorkers].push(jobs[i]);
    }

    const spawned: Worker[] = [];
    for (let wi = 0; wi < actualWorkers; wi++) {
      const worker = new Worker(new URL('./arenaSimWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
        if (activeRunIdRef.current !== runId) return;
        const msg = ev.data;
        if (msg.type === 'result') {
          bufferRef.current.push(msg.result);
        } else if (msg.type === 'done') {
          doneWorkersRef.current += 1;
          worker.terminate();
          if (doneWorkersRef.current >= actualWorkers) {
            if (flushTimerRef.current !== null) {
              window.clearInterval(flushTimerRef.current);
              flushTimerRef.current = null;
            }
            workersRef.current = [];
            setResults([...bufferRef.current]);
            setCompletedJobs(bufferRef.current.length);
            setElapsedMs(performance.now() - startedAtRef.current);
            setRunning(false);
          }
        }
      };
      worker.onerror = () => {
        if (activeRunIdRef.current !== runId) return;
        doneWorkersRef.current += 1;
        worker.terminate();
        if (doneWorkersRef.current >= actualWorkers) {
          stopWorkers();
        }
      };
      worker.postMessage({ type: 'run', jobs: buckets[wi] });
      spawned.push(worker);
    }

    workersRef.current = spawned;
    flushTimerRef.current = window.setInterval(() => {
      if (activeRunIdRef.current !== runId) return;
      setCompletedJobs(bufferRef.current.length);
      setElapsedMs(performance.now() - startedAtRef.current);
      setResults([...bufferRef.current]);
    }, 150);
  }, [
    activePatterns,
    arenaSel,
    balanceSource,
    cratesEnabled,
    difficulty,
    draftConfig,
    itemDropRate,
    matchesPerPattern,
    mode,
    plannedArenas,
    roundTimeSec,
    savedConfig,
    stopWorkers,
    swapSides,
    wallVision,
    winRounds,
    workerCount,
  ]);

  const handleAddPattern = () => {
    const id = `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (mode === 'custom_1v1') {
      const t0 = [addP0a];
      const t1 = [addP1a];
      setCustomPatterns1v1((prev) => [
        ...prev,
        { id, label: `${packShortName(addP0a)} vs ${packShortName(addP1a)}`, team0: t0, team1: t1 },
      ]);
    } else if (mode === 'custom_2v2') {
      const t0 = [addP0a, addP0b];
      const t1 = [addP1a, addP1b];
      setCustomPatterns2v2((prev) => [
        ...prev,
        { id, label: `${teamLabel(t0)} vs ${teamLabel(t1)}`, team0: t0, team1: t1 },
      ]);
    }
  };

  const handleRemovePattern = (id: string) => {
    if (mode === 'custom_1v1') {
      setCustomPatterns1v1((prev) => prev.filter((p) => p.id !== id));
    } else if (mode === 'custom_2v2') {
      setCustomPatterns2v2((prev) => prev.filter((p) => p.id !== id));
    }
  };

  // Compute aggregate statistics from results
  const stats = useMemo(() => {
    const packMap = new Map<
      number,
      {
        matches: number;
        wins: number;
        losses: number;
        draws: number;
        roundsWon: number;
        roundsPlayed: number;
        totalDmg: number;
        totalCrates: number;
        totalTicks: number;
      }
    >();
    for (const p of PACKS) {
      packMap.set(p.id, {
        matches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        roundsWon: 0,
        roundsPlayed: 0,
        totalDmg: 0,
        totalCrates: 0,
        totalTicks: 0,
      });
    }

    const matrix: MatrixCell[][] = Array.from({ length: PACKS.length }, () =>
      Array.from({ length: PACKS.length }, () => ({ matches: 0, wins: 0, draws: 0 }))
    );

    const patternAcc = new Map<
      string,
      {
        id: string;
        label: string;
        team0: number[];
        team1: number[];
        matches: number;
        team0Wins: number;
        team1Wins: number;
        draws: number;
        totalTicks: number;
        totalScore0: number;
        totalScore1: number;
        totalDmg0: number;
        totalDmg1: number;
      }
    >();
    if (lastRunMeta) {
      for (const pat of lastRunMeta.patterns) {
        patternAcc.set(pat.id, {
          id: pat.id,
          label: pat.label,
          team0: pat.team0,
          team1: pat.team1,
          matches: 0,
          team0Wins: 0,
          team1Wins: 0,
          draws: 0,
          totalTicks: 0,
          totalScore0: 0,
          totalScore1: 0,
          totalDmg0: 0,
          totalDmg1: 0,
        });
      }
    }

    const arenaPackWins = new Map<ArenaId, Map<number, { wins: number; matches: number }>>();
    for (const a of ARENA_META_LIST) {
      const m = new Map<number, { wins: number; matches: number }>();
      for (const p of PACKS) m.set(p.id, { wins: 0, matches: 0 });
      arenaPackWins.set(a.id, m);
    }

    for (const r of results) {
      const ts = r.packs.length >= 4 ? 2 : 1;
      const totalRounds = r.wins[0] + r.wins[1];

      // Per-slot pack stats (uses actual slot order in r.packs)
      for (let i = 0; i < r.packs.length; i++) {
        const pk = r.packs[i];
        const team = i < ts ? 0 : 1;
        const entry = packMap.get(pk);
        if (entry) {
          entry.matches += 1;
          if (r.winner === -1) entry.draws += 1;
          else if (r.winner === team) entry.wins += 1;
          else entry.losses += 1;
          entry.roundsWon += r.wins[team];
          entry.roundsPlayed += totalRounds;
          entry.totalDmg += r.dmgDealt[i] ?? 0;
          entry.totalCrates += r.cratesBroken[i] ?? 0;
          entry.totalTicks += r.fightTicks;
        }
        const am = arenaPackWins.get(r.arenaId)?.get(pk);
        if (am) {
          am.matches += 1;
          if (r.winner === team) am.wins += 1;
        }
      }

      // 1v1 matrix
      if (ts === 1 && r.packs.length === 2) {
        const p0 = r.packs[0];
        const p1 = r.packs[1];
        if (p0 !== p1) {
          const c01 = matrix[p0][p1];
          const c10 = matrix[p1][p0];
          c01.matches += 1;
          c10.matches += 1;
          if (r.winner === 0) c01.wins += 1;
          else if (r.winner === 1) c10.wins += 1;
          else {
            c01.draws += 1;
            c10.draws += 1;
          }
        } else {
          // mirror match
          const cm = matrix[p0][p0];
          cm.matches += 1;
          if (r.winner === -1) cm.draws += 1;
          else cm.wins += 0.5;
        }
      }

      // Normalize pattern stats back to original (un-swapped) team0 / team1
      const pa = patternAcc.get(r.patternId);
      if (pa) {
        pa.matches += 1;
        pa.totalTicks += r.fightTicks;
        const t0Win = r.swapped ? r.winner === 1 : r.winner === 0;
        const t1Win = r.swapped ? r.winner === 0 : r.winner === 1;
        if (t0Win) pa.team0Wins += 1;
        else if (t1Win) pa.team1Wins += 1;
        else pa.draws += 1;

        const score0 = r.swapped ? r.wins[1] : r.wins[0];
        const score1 = r.swapped ? r.wins[0] : r.wins[1];
        pa.totalScore0 += score0;
        pa.totalScore1 += score1;

        const rawDmgA = r.dmgDealt.slice(0, ts).reduce((s, v) => s + v, 0);
        const rawDmgB = r.dmgDealt.slice(ts).reduce((s, v) => s + v, 0);
        pa.totalDmg0 += r.swapped ? rawDmgB : rawDmgA;
        pa.totalDmg1 += r.swapped ? rawDmgA : rawDmgB;
      }
    }

    const packSummaries: PackStatSummary[] = PACKS.map((p) => {
      const e = packMap.get(p.id)!;
      const denom = e.wins + e.losses;
      return {
        packId: p.id,
        matches: e.matches,
        wins: e.wins,
        losses: e.losses,
        draws: e.draws,
        winRate: denom > 0 ? (e.wins / denom) * 100 : 0,
        roundsWon: e.roundsWon,
        roundsPlayed: e.roundsPlayed,
        avgDmg: e.matches > 0 ? e.totalDmg / e.matches : 0,
        avgCrates: e.matches > 0 ? e.totalCrates / e.matches : 0,
        avgDurationSec: e.matches > 0 ? e.totalTicks / e.matches / 60 : 0,
      };
    }).sort((a, b) => b.winRate - a.winRate);

    const patternSummaries: PatternStatSummary[] = Array.from(patternAcc.values()).map((pa) => {
      const denom = pa.team0Wins + pa.team1Wins;
      return {
        id: pa.id,
        label: pa.label,
        team0: pa.team0,
        team1: pa.team1,
        matches: pa.matches,
        team0Wins: pa.team0Wins,
        team1Wins: pa.team1Wins,
        draws: pa.draws,
        team0WinRate: denom > 0 ? (pa.team0Wins / denom) * 100 : 0,
        avgDurationSec: pa.matches > 0 ? pa.totalTicks / pa.matches / 60 : 0,
        avgScore0: pa.matches > 0 ? pa.totalScore0 / pa.matches : 0,
        avgScore1: pa.matches > 0 ? pa.totalScore1 / pa.matches : 0,
        avgDmg0: pa.matches > 0 ? pa.totalDmg0 / pa.matches : 0,
        avgDmg1: pa.matches > 0 ? pa.totalDmg1 / pa.matches : 0,
      };
    });

    const activeArenas = Array.from(new Set(results.map((r) => r.arenaId)));
    return { packSummaries, matrix, patternSummaries, arenaPackWins, activeArenas };
  }, [results, lastRunMeta]);

  const progressPct = totalJobs > 0 ? Math.min(100, (completedJobs / totalJobs) * 100) : 0;
  const matchesPerSec = elapsedMs > 50 ? (completedJobs / (elapsedMs / 1000)).toFixed(1) : '—';

  const handleExportSummaryCsv = () => {
    downloadCsv('brawl_arena_devsim_summary.csv', [
      ['キャラID', 'キャラ名', '試合数', '勝', '敗', '引分', '勝率(%)', 'ラウンド勝率(%)', '平均与ダメ', '平均木箱破壊', '平均試合時間(秒)'],
      ...stats.packSummaries.map((s) => [
        String(s.packId),
        packShortName(s.packId),
        String(s.matches),
        String(s.wins),
        String(s.losses),
        String(s.draws),
        s.winRate.toFixed(1),
        s.roundsPlayed > 0 ? ((s.roundsWon / s.roundsPlayed) * 100).toFixed(1) : '0.0',
        s.avgDmg.toFixed(1),
        s.avgCrates.toFixed(1),
        s.avgDurationSec.toFixed(1),
      ]),
    ]);
  };

  const handleExportMatchesCsv = () => {
    downloadCsv('brawl_arena_devsim_matches.csv', [
      ['ジョブID', 'パターンID', 'アリーナ', '左右入替', '使用キャラ', '勝者チーム', 'スコア0', 'スコア1', 'ラウンド数', '戦闘時間(秒)', '与ダメ配列'],
      ...results.map((r) => [
        String(r.jobId),
        r.patternId,
        r.arenaId,
        r.swapped ? 'YES' : 'NO',
        r.packs.map(packShortName).join('|'),
        r.winner === -1 ? 'DRAW' : `Team${r.winner}`,
        String(r.wins[0]),
        String(r.wins[1]),
        String(r.rounds),
        (r.fightTicks / 60).toFixed(1),
        r.dmgDealt.map((v) => v.toFixed(1)).join('|'),
      ]),
    ]);
  };

  return (
    <section className="mt-4 space-y-5">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-zinc-800 bg-zinc-950 p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <FlaskConical className="h-4 w-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">
              デベロッパーモード: 並列 CPU バランス検証シミュレーター
            </h2>
            <span className="border border-emerald-700/70 bg-emerald-950/50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
              Fly.io CPU消費: 0 (ブラウザ内 Web Worker 並列実行)
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            同じ物理エンジン・CPU AI を使って、複数組み合わせの試合を端末上で高速並列実行し、キャラ勝率・相性・平均ダメージを統計集計します。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {running ? (
            <button
              type="button"
              onClick={stopWorkers}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-red-600 bg-red-900/70 px-4 py-2 text-xs font-bold text-white transition hover:bg-red-800"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              実行を停止
            </button>
          ) : (
            <button
              type="button"
              disabled={plannedTotalMatches <= 0}
              onClick={handleStart}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-cyan-500/80 bg-cyan-600/25 px-4 py-2 text-xs font-bold text-cyan-100 transition hover:bg-cyan-600/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {plannedTotalMatches.toLocaleString()} 試合を並列実行
            </button>
          )}
        </div>
      </div>

      {/* Config Grid */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Column 1: Mode & Match Settings */}
        <div className="space-y-3 border border-zinc-800 bg-zinc-950 p-4 text-xs">
          <div className="font-semibold text-zinc-200">検証モード・基本設定</div>

          <div className="grid grid-cols-3 border border-zinc-800 bg-black">
            {(
              [
                ['round_robin_1v1', '1v1 総当たり'],
                ['custom_1v1', '1v1 指定'],
                ['custom_2v2', '2v2 指定'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                disabled={running}
                onClick={() => setMode(k)}
                className={`cursor-pointer px-2 py-1.5 text-[11px] font-semibold transition ${
                  mode === k
                    ? 'bg-cyan-950/70 text-cyan-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === 'round_robin_1v1' && (
            <label className="flex cursor-pointer items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={includeMirrors}
                disabled={running}
                onChange={(e) => setIncludeMirrors(e.target.checked)}
                className="accent-cyan-500"
              />
              ミラーマッチ（同キャラ戦）を含める
            </label>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400">アリーナ</label>
              <select
                value={arenaSel}
                disabled={running}
                onChange={(e) => setArenaSel(e.target.value as ArenaSelection)}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 text-xs text-zinc-100"
              >
                {ARENA_META_LIST.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.subtitle})
                  </option>
                ))}
                <option value="all">全アリーナ横断 (3種)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400">CPU難易度</label>
              <select
                value={difficulty}
                disabled={running}
                onChange={(e) => setDifficulty(e.target.value as CpuDifficulty)}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 text-xs text-zinc-100"
              >
                {(['easy', 'normal', 'hard'] as CpuDifficulty[]).map((d) => (
                  <option key={d} value={d}>
                    {CPU_DIFFICULTY_LABELS[d]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-zinc-400">使用する数値パラメータ</label>
            <div className="mt-1 grid grid-cols-2 border border-zinc-800 bg-black">
              <button
                type="button"
                disabled={running}
                onClick={() => setBalanceSource('draft')}
                className={`cursor-pointer px-2 py-1.5 text-[11px] font-semibold ${
                  balanceSource === 'draft'
                    ? 'bg-amber-950/70 text-amber-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                数値設定ドラフト{isDraftDifferent ? ' *' : ''}
              </button>
              <button
                type="button"
                disabled={running}
                onClick={() => setBalanceSource('saved')}
                className={`cursor-pointer px-2 py-1.5 text-[11px] font-semibold ${
                  balanceSource === 'saved'
                    ? 'bg-emerald-950/70 text-emerald-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                本番保存済み値
              </button>
            </div>
            {balanceSource === 'draft' && isDraftDifferent && (
              <p className="mt-1 text-[10px] text-amber-300">
                ※ 未保存の変更内容をそのまま本番反映前にテストします
              </p>
            )}
          </div>
        </div>

        {/* Column 2: Throughput & Rules */}
        <div className="space-y-3 border border-zinc-800 bg-zinc-950 p-4 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
            <Cpu className="h-3.5 w-3.5 text-amber-400" />
            実行数・ルール設定
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400">1組合せあたりの試合数</label>
              <input
                type="number"
                min={2}
                max={200}
                value={matchesPerPattern}
                disabled={running}
                onChange={(e) =>
                  setMatchesPerPattern(Math.max(1, Math.min(200, Number(e.target.value) || 1)))
                }
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400">同時並列スレッド数</label>
              <select
                value={workerCount}
                disabled={running}
                onChange={(e) => setWorkerCount(Number(e.target.value))}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 font-mono text-xs text-white"
              >
                {[1, 2, 4, 6, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} 並列 (Web Worker)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[11px] text-zinc-400">先取本数</label>
              <select
                value={winRounds}
                disabled={running}
                onChange={(e) => setWinRounds(Number(e.target.value) as WinRoundsOption)}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1 text-xs text-zinc-100"
              >
                {([1, 2, 3, 4, 5] as WinRoundsOption[]).map((w) => (
                  <option key={w} value={w}>
                    BO{w * 2 - 1} ({w}本)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400">制限時間</label>
              <select
                value={roundTimeSec}
                disabled={running}
                onChange={(e) => setRoundTimeSec(Number(e.target.value) as RoundTimeOption)}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1 text-xs text-zinc-100"
              >
                {([45, 60, 90, 120] as RoundTimeOption[]).map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}秒
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400">ドロップ率</label>
              <select
                value={itemDropRate}
                disabled={running || !cratesEnabled}
                onChange={(e) => setItemDropRate(Number(e.target.value) as ItemDropRateOption)}
                className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1 text-xs text-zinc-100 disabled:opacity-40"
              >
                <option value={0}>0%</option>
                <option value={0.25}>25%</option>
                <option value={0.5}>50%</option>
                <option value={1}>100%</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-[11px] text-zinc-300">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={swapSides}
                disabled={running}
                onChange={(e) => setSwapSides(e.target.checked)}
                className="accent-cyan-500"
              />
              左右サイド交互入替
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={cratesEnabled}
                disabled={running}
                onChange={(e) => setCratesEnabled(e.target.checked)}
                className="accent-cyan-500"
              />
              木箱あり
            </label>
            <label className="flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={wallVision}
                disabled={running}
                onChange={(e) => setWallVision(e.target.checked)}
                className="accent-cyan-500"
              />
              壁越し視認ON
            </label>
          </div>
        </div>

        {/* Column 3: Pattern List / Custom Builder */}
        <div className="space-y-2.5 border border-zinc-800 bg-zinc-950 p-4 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-200">
              <Bot className="h-3.5 w-3.5 text-emerald-400" />
              対戦パターン ({activePatterns.length} 組)
            </div>
            <span className="font-mono text-[11px] text-zinc-400">
              計 {plannedTotalMatches.toLocaleString()} 試合
            </span>
          </div>

          {mode === 'round_robin_1v1' ? (
            <div className="max-h-40 overflow-y-auto border border-zinc-900 bg-black/50 p-2.5 text-[11px] text-zinc-400">
              全{PACKS.length}キャラの総当たり（{activePatterns.length}カード × {plannedArenas.length}アリーナ × {matchesPerPattern}戦）を自動で並列実行します。
              <div className="mt-2 flex flex-wrap gap-1">
                {activePatterns.map((p) => (
                  <span
                    key={p.id}
                    className="border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                  >
                    {p.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-1.5 border border-zinc-900 bg-black/60 p-2">
                <select
                  value={addP0a}
                  onChange={(e) => setAddP0a(Number(e.target.value))}
                  className="border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-100"
                >
                  {PACKS.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                {mode === 'custom_2v2' && (
                  <select
                    value={addP0b}
                    onChange={(e) => setAddP0b(Number(e.target.value))}
                    className="border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-100"
                  >
                    {PACKS.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                )}
                <span className="font-mono text-[10px] text-zinc-500">vs</span>
                <select
                  value={addP1a}
                  onChange={(e) => setAddP1a(Number(e.target.value))}
                  className="border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-100"
                >
                  {PACKS.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                {mode === 'custom_2v2' && (
                  <select
                    value={addP1b}
                    onChange={(e) => setAddP1b(Number(e.target.value))}
                    className="border border-zinc-800 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-100"
                  >
                    {PACKS.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={running}
                  onClick={handleAddPattern}
                  className="inline-flex cursor-pointer items-center gap-1 border border-emerald-700 bg-emerald-950/50 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-900/60"
                >
                  <Plus className="h-3 w-3" />
                  追加
                </button>
              </div>

              <div className="max-h-28 space-y-1 overflow-y-auto">
                {activePatterns.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-zinc-500">
                    組み合わせを追加してください
                  </div>
                ) : (
                  activePatterns.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between border border-zinc-900 bg-black/40 px-2.5 py-1 font-mono text-[11px] text-zinc-200"
                    >
                      <span className="truncate">{p.label}</span>
                      <button
                        type="button"
                        disabled={running}
                        onClick={() => handleRemovePattern(p.id)}
                        className="cursor-pointer p-0.5 text-zinc-500 hover:text-red-400"
                        title="削除"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Progress Bar */}
      {(running || totalJobs > 0) && (
        <div className="space-y-2 border border-zinc-800 bg-zinc-950 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className={running ? 'font-bold text-cyan-300' : 'font-bold text-emerald-300'}>
                {running ? '並列シミュレーション実行中...' : 'シミュレーション完了'}
              </span>
              <span className="text-zinc-200">
                {completedJobs.toLocaleString()} / {totalJobs.toLocaleString()} 試合 ({progressPct.toFixed(1)}%)
              </span>
              {lastRunMeta && (
                <span className="text-zinc-400">
                  [{lastRunMeta.balanceLabel} / {CPU_DIFFICULTY_LABELS[lastRunMeta.difficulty]}]
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-zinc-400">
              <span>経過: {(elapsedMs / 1000).toFixed(2)}s</span>
              <span>速度: {matchesPerSec} 試合/秒</span>
              {!running && results.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleExportSummaryCsv}
                    className="inline-flex cursor-pointer items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:border-cyan-500"
                  >
                    <Download className="h-3 w-3" />
                    集計CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMatchesCsv}
                    className="inline-flex cursor-pointer items-center gap-1 border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-200 hover:border-cyan-500"
                  >
                    <Download className="h-3 w-3" />
                    全試合CSV
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="h-2 w-full overflow-hidden bg-zinc-900">
            <div
              className={`h-full transition-all duration-150 ${
                running ? 'bg-cyan-400' : 'bg-emerald-400'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Results Area */}
      {results.length > 0 && (
        <div className="space-y-5">
          {/* Character Ranking Table */}
          <div className="overflow-x-auto border border-zinc-800 bg-zinc-950">
            <div className="border-b border-zinc-800 px-4 py-2.5 text-xs font-bold text-white">
              キャラ別 総合勝率ランキング（{results.length.toLocaleString()} 試合集計）
            </div>
            <table className="w-full min-w-[780px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900/80 font-mono text-[11px] text-zinc-400">
                  <th className="px-3 py-2">順位</th>
                  <th className="px-3 py-2">ファイター</th>
                  <th className="px-3 py-2">試合数</th>
                  <th className="px-3 py-2">勝 - 敗 (分)</th>
                  <th className="px-3 py-2 w-56">勝率</th>
                  <th className="px-3 py-2">R勝率</th>
                  <th className="px-3 py-2">平均与ダメ</th>
                  <th className="px-3 py-2">平均木箱</th>
                  <th className="px-3 py-2">平均時間</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-900 font-mono">
                {stats.packSummaries.map((s, idx) => {
                  const pk = PACKS[s.packId];
                  const rRate =
                    s.roundsPlayed > 0 ? (s.roundsWon / s.roundsPlayed) * 100 : 0;
                  return (
                    <tr key={s.packId} className="hover:bg-zinc-900/40">
                      <td className="px-3 py-2.5 text-zinc-400">#{idx + 1}</td>
                      <td className="px-3 py-2.5 font-sans">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0"
                            style={{ backgroundColor: pk?.accent ?? '#fff' }}
                          />
                          <span className="font-bold text-white">{pk?.title}</span>
                          <span className="text-[11px] text-zinc-500">{pk?.role}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-zinc-300">{s.matches}</td>
                      <td className="px-3 py-2.5 text-zinc-200">
                        {s.wins} - {s.losses}
                        {s.draws > 0 ? ` (${s.draws})` : ''}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="h-2.5 flex-1 bg-zinc-900">
                            <div
                              className={`h-full ${
                                s.winRate >= 55
                                  ? 'bg-emerald-400'
                                  : s.winRate <= 45
                                    ? 'bg-red-400'
                                    : 'bg-amber-400'
                              }`}
                              style={{ width: `${Math.min(100, s.winRate)}%` }}
                            />
                          </div>
                          <span className="w-12 text-right font-bold text-white">
                            {s.matches > 0 ? `${s.winRate.toFixed(1)}%` : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-zinc-300">
                        {s.roundsPlayed > 0 ? `${rRate.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-cyan-300">{s.avgDmg.toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-amber-200">{s.avgCrates.toFixed(1)}</td>
                      <td className="px-3 py-2.5 text-zinc-400">{s.avgDurationSec.toFixed(1)}s</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 1v1 Matchup Heatmap Matrix */}
          {lastRunMeta?.mode !== 'custom_2v2' && (
            <div className="overflow-x-auto border border-zinc-800 bg-zinc-950 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-white">
                  1vs1 相性マトリクス（行キャラから見た勝率）
                </h3>
                <span className="font-mono text-[10px] text-zinc-500">
                  緑: 有利 (54%+) / 灰: 互角 / 赤: 不利 (46%-)
                </span>
              </div>
              <table className="w-full min-w-[640px] border-collapse text-center font-mono text-xs">
                <thead>
                  <tr>
                    <th className="border border-zinc-800 bg-zinc-900 px-2 py-2 text-left text-[11px] text-zinc-400">
                      行 vs 列
                    </th>
                    {PACKS.map((p) => (
                      <th
                        key={p.id}
                        className="border border-zinc-800 bg-zinc-900 px-2 py-2 font-sans text-[11px] font-bold text-zinc-200"
                      >
                        {p.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PACKS.map((rowP) => (
                    <tr key={rowP.id}>
                      <th className="border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-left font-sans text-[11px] font-bold text-white">
                        {rowP.title}
                      </th>
                      {PACKS.map((colP) => {
                        const cell = stats.matrix[rowP.id][colP.id];
                        if (cell.matches === 0) {
                          return (
                            <td
                              key={colP.id}
                              className="border border-zinc-800 bg-black/40 px-2 py-2 text-zinc-600"
                            >
                              —
                            </td>
                          );
                        }
                        const denom = cell.matches - cell.draws;
                        const rate = denom > 0 ? (cell.wins / denom) * 100 : 50;
                        return (
                          <td
                            key={colP.id}
                            className={`border px-2 py-2 ${
                              rowP.id === colP.id
                                ? 'border-zinc-800 bg-zinc-900/40 text-zinc-400'
                                : getWinRateColorClass(rate)
                            }`}
                          >
                            <div className="font-bold">{rate.toFixed(1)}%</div>
                            <div className="text-[10px] opacity-75">n={cell.matches}</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pattern Breakdown Table */}
          <div className="overflow-x-auto border border-zinc-800 bg-zinc-950">
            <div className="border-b border-zinc-800 px-4 py-2.5 text-xs font-bold text-white">
              組み合わせパターン別 成績（左右入替補正済み）
            </div>
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-900/80 font-mono text-[11px] text-zinc-400">
                  <th className="px-3 py-2">対戦カード</th>
                  <th className="px-3 py-2">試合数</th>
                  <th className="px-3 py-2">左勝 - 右勝 (分)</th>
                  <th className="px-3 py-2">左チーム勝率</th>
                  <th className="px-3 py-2">平均スコア</th>
                  <th className="px-3 py-2">平均与ダメ (左 / 右)</th>
                  <th className="px-3 py-2">平均時間</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-900 font-mono">
                {stats.patternSummaries.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-900/40">
                    <td className="px-3 py-2 font-sans font-semibold text-zinc-100">
                      {p.label}
                    </td>
                    <td className="px-3 py-2 text-zinc-300">{p.matches}</td>
                    <td className="px-3 py-2 text-zinc-200">
                      {p.team0Wins} - {p.team1Wins}
                      {p.draws > 0 ? ` (${p.draws})` : ''}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          p.team0WinRate >= 55
                            ? 'font-bold text-emerald-300'
                            : p.team0WinRate <= 45
                              ? 'font-bold text-red-300'
                              : 'text-zinc-200'
                        }
                      >
                        {p.matches > 0 ? `${p.team0WinRate.toFixed(1)}%` : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-zinc-300">
                      {p.avgScore0.toFixed(2)} - {p.avgScore1.toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-cyan-300">
                      {p.avgDmg0.toFixed(1)} / {p.avgDmg1.toFixed(1)}
                    </td>
                    <td className="px-3 py-2 text-zinc-400">{p.avgDurationSec.toFixed(1)}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Multi-Arena Comparison */}
          {stats.activeArenas.length > 1 && (
            <div className="overflow-x-auto border border-zinc-800 bg-zinc-950 p-4">
              <h3 className="mb-3 text-xs font-bold text-white">アリーナ別 キャラ勝率比較</h3>
              <table className="w-full min-w-[600px] border-collapse text-center font-mono text-xs">
                <thead>
                  <tr>
                    <th className="border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-left text-[11px] text-zinc-400">
                      アリーナ
                    </th>
                    {PACKS.map((p) => (
                      <th
                        key={p.id}
                        className="border border-zinc-800 bg-zinc-900 px-2 py-2 font-sans text-[11px] font-bold text-zinc-200"
                      >
                        {p.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.activeArenas.map((arenaId) => (
                    <tr key={arenaId}>
                      <th className="border border-zinc-800 bg-zinc-900/70 px-2.5 py-2 text-left font-sans text-[11px] font-bold text-white">
                        {getArenaLabel(arenaId)}
                      </th>
                      {PACKS.map((p) => {
                        const cell = stats.arenaPackWins.get(arenaId)?.get(p.id);
                        const rate =
                          cell && cell.matches > 0 ? (cell.wins / cell.matches) * 100 : 0;
                        return (
                          <td
                            key={p.id}
                            className={`border px-2 py-2 ${
                              cell && cell.matches > 0
                                ? getWinRateColorClass(rate)
                                : 'border-zinc-800 text-zinc-600'
                            }`}
                          >
                            {cell && cell.matches > 0 ? `${rate.toFixed(1)}%` : '—'}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
