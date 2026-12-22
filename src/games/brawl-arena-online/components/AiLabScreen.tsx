import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Download,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Swords,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ArenaBalanceConfig } from '../shared/balance';
import { ARENA_META_LIST, type ArenaId, type ArenaRoomSettings } from '../shared/rules';
import { PACKS } from '../shared/sim';
import {
  deleteAiBrainFromLibrary,
  describeBrainStyle,
  hasLegacyAiLibrary,
  isValidBrain,
  loadAiLibrary,
  saveAiBrainToLibrary,
  type AiBehaviorStats,
  type AiBrain,
  type StoredAiLibrary,
} from '../ai/brain';
import type {
  GenerationPoint,
  TrainOpponentMode,
  TrainProgressMessage,
  WorkerInboundMessage,
} from '../ai/trainWorker';
import { FighterArt } from './FighterArt';

interface AiLabScreenProps {
  initialPack: number;
  balance: ArenaBalanceConfig;
  rules: ArenaRoomSettings;
  onFightBrain: (brain: AiBrain, packId: number) => void;
  onSpectateBrain: (brain: AiBrain, packId: number, mirror: boolean) => void;
  onBack: () => void;
}

const OPPONENT_OPTIONS: ReadonlyArray<{
  value: TrainOpponentMode;
  label: string;
  desc: string;
}> = [
  { value: 'mixed', label: '混合', desc: '自己対戦＋CPU' },
  { value: 'self', label: '自己対戦', desc: '歴代AI同士' },
  { value: 'easy', label: 'CPU弱', desc: '基礎習得' },
  { value: 'normal', label: 'CPU普', desc: '実戦バランス' },
  { value: 'hard', label: 'CPU強', desc: '高難度特訓' },
];

type SpeedPreset = 'fast' | 'balanced' | 'deep';

const SPEED_PRESETS: Record<
  SpeedPreset,
  {
    label: string;
    populationSize: number;
    matchesPerCandidate: number;
    maxTicksPerMatch: number;
    decisionSkip: number;
  }
> = {
  fast: {
    label: '高速',
    populationSize: 16,
    matchesPerCandidate: 2,
    maxTicksPerMatch: 960,
    decisionSkip: 2,
  },
  balanced: {
    label: '標準',
    populationSize: 20,
    matchesPerCandidate: 3,
    maxTicksPerMatch: 1200,
    decisionSkip: 2,
  },
  deep: {
    label: '精密',
    populationSize: 28,
    matchesPerCandidate: 4,
    maxTicksPerMatch: 1500,
    decisionSkip: 1,
  },
};

function getSlotKey(packId: number): string {
  return packId >= 0 ? `pack_${packId}` : 'pack_all';
}

function formatNum(n: number): string {
  return n.toLocaleString('ja-JP');
}

export const AiLabScreen: React.FC<AiLabScreenProps> = ({
  initialPack,
  balance,
  rules,
  onFightBrain,
  onSpectateBrain,
  onBack,
}) => {
  const [autoAllMode, setAutoAllMode] = useState<boolean>(true);
  const [trainPackId, setTrainPackId] = useState<number>(-1);
  const [arenaChoice, setArenaChoice] = useState<ArenaId | 'random'>('random');
  const [opponentMode, setOpponentMode] = useState<TrainOpponentMode>('mixed');
  const [preset, setPreset] = useState<SpeedPreset>('balanced');
  const [mutationSigma, setMutationSigma] = useState<number>(0.12);
  const [hasLegacy] = useState<boolean>(() => hasLegacyAiLibrary());

  const [library, setLibrary] = useState<StoredAiLibrary>(() => loadAiLibrary());
  const [autoSave, setAutoSave] = useState<boolean>(true);
  const [isRunning, setIsRunning] = useState(false);
  const [generation, setGeneration] = useState<number>(() => {
    const lib = loadAiLibrary();
    return lib['pack_all']?.generation ?? 0;
  });
  const [totalMatches, setTotalMatches] = useState<number>(() => {
    const lib = loadAiLibrary();
    return lib['pack_all']?.totalMatches ?? 0;
  });
  const [totalTicks, setTotalTicks] = useState(0);
  const [matchesPerSec, setMatchesPerSec] = useState(0);
  const [bestFitness, setBestFitness] = useState<number>(() => {
    const lib = loadAiLibrary();
    return lib['pack_all']?.fitness ?? 0;
  });
  const [avgFitness, setAvgFitness] = useState(0);
  const [winRate, setWinRate] = useState<number>(() => {
    const lib = loadAiLibrary();
    const s = lib['pack_all'];
    return s ? Math.round(s.winRate * 1000) / 10 : 0;
  });
  const [benchmarkWinRate, setBenchmarkWinRate] = useState<number>(() => {
    const lib = loadAiLibrary();
    const s = lib['pack_all'];
    return typeof s?.benchmarkWinRate === 'number'
      ? Math.round(s.benchmarkWinRate * 1000) / 10
      : 0;
  });
  const [bestBenchmarkWinRate, setBestBenchmarkWinRate] = useState<number>(() => {
    const lib = loadAiLibrary();
    const s = lib['pack_all'];
    return typeof s?.benchmarkWinRate === 'number'
      ? Math.round(s.benchmarkWinRate * 1000) / 10
      : 0;
  });
  const [champion, setChampion] = useState<AiBrain | null>(() => {
    const lib = loadAiLibrary();
    return lib['pack_all'] ?? null;
  });
  const [behavior, setBehavior] = useState<AiBehaviorStats | null>(() => {
    const lib = loadAiLibrary();
    return lib['pack_all']?.behavior ?? null;
  });
  const [history, setHistory] = useState<GenerationPoint[]>([]);
  const [coverage, setCoverage] = useState<{
    pairs: number;
    totalPairs: number;
    arenas: number;
    ruleVariants: number;
    lastComboLabel: string;
    matrixCounts: number[][];
    matrixWins: number[][];
  }>({
    pairs: 0,
    totalPairs: PACKS.length * PACKS.length,
    arenas: 0,
    ruleVariants: 0,
    lastComboLabel: '',
    matrixCounts: [],
    matrixWins: [],
  });
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const seedTokenRef = useRef<number>(0);
  const autoSaveRef = useRef<boolean>(autoSave);
  autoSaveRef.current = autoSave;

  const ensureWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    const worker = new Worker(new URL('../ai/trainWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (ev: MessageEvent<TrainProgressMessage>) => {
      const msg = ev.data;
      if (!msg || msg.type !== 'progress') return;
      setIsRunning(msg.running);
      setGeneration(msg.generation);
      setTotalMatches(msg.totalMatches);
      setTotalTicks(msg.totalTicks);
      setMatchesPerSec(msg.matchesPerSec);
      setBestFitness(msg.bestFitness);
      setAvgFitness(msg.avgFitness);
      setWinRate(msg.winRate);
      setBenchmarkWinRate(msg.benchmarkWinRate);
      setBestBenchmarkWinRate(msg.bestBenchmarkWinRate);
      setChampion(msg.champion);
      setBehavior(msg.behavior);
      setHistory(msg.history);
      setCoverage({
        pairs: msg.uniqueMatchupsCovered,
        totalPairs: msg.totalMatchupPairs,
        arenas: msg.arenasCovered,
        ruleVariants: msg.ruleVariantsCovered,
        lastComboLabel: msg.lastComboLabel,
        matrixCounts: msg.matrixCounts,
        matrixWins: msg.matrixWins,
      });

      if (
        autoSaveRef.current &&
        msg.champion &&
        (msg.benchmarkImproved || (msg.generation > 0 && msg.generation % 5 === 0))
      ) {
        const key = getSlotKey(msg.champion.packId);
        const updated = saveAiBrainToLibrary(key, msg.champion);
        setLibrary(updated);
        if (msg.benchmarkImproved) {
          setNotice({
            kind: 'ok',
            text: `実力テスト最高記録更新！対CPU普 勝率 ${msg.bestBenchmarkWinRate}%（第${msg.generation}世代）を自動保存しました。`,
          });
        }
      }
    };
    worker.onerror = (err) => {
      setIsRunning(false);
      setNotice({ kind: 'err', text: `学習ワーカーでエラー: ${err.message || '不明なエラー'}` });
    };
    workerRef.current = worker;
    return worker;
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.postMessage({ type: 'pause' } satisfies WorkerInboundMessage);
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const syncSlotPreview = useCallback(
    (packId: number, libSnapshot: StoredAiLibrary) => {
      const saved = libSnapshot[getSlotKey(packId)] ?? null;
      const bmWr =
        typeof saved?.benchmarkWinRate === 'number'
          ? Math.round(saved.benchmarkWinRate * 1000) / 10
          : 0;
      setChampion(saved);
      setBehavior(saved?.behavior ?? null);
      setGeneration(saved?.generation ?? 0);
      setBestFitness(saved?.fitness ?? 0);
      setWinRate(saved ? Math.round(saved.winRate * 1000) / 10 : 0);
      setBenchmarkWinRate(bmWr);
      setBestBenchmarkWinRate(bmWr);
      setAvgFitness(0);
      setTotalMatches(saved?.totalMatches ?? 0);
      setTotalTicks(0);
      setMatchesPerSec(0);
      setHistory([]);
      setCoverage({
        pairs: 0,
        totalPairs: packId >= 0 ? PACKS.length : PACKS.length * PACKS.length,
        arenas: 0,
        ruleVariants: 0,
        lastComboLabel: '',
        matrixCounts: [],
        matrixWins: [],
      });
    },
    []
  );

  const handleToggleAutoAll = (nextAuto: boolean) => {
    if (nextAuto === autoAllMode) return;
    if (isRunning) {
      workerRef.current?.postMessage({ type: 'pause' } satisfies WorkerInboundMessage);
      setIsRunning(false);
    }
    workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);
    setAutoAllMode(nextAuto);
    if (nextAuto) {
      setTrainPackId(-1);
      setArenaChoice('random');
      setOpponentMode('mixed');
      syncSlotPreview(-1, library);
    } else {
      const p = initialPack >= 0 && initialPack < PACKS.length ? initialPack : 0;
      setTrainPackId(p);
      syncSlotPreview(p, library);
    }
    setNotice(null);
  };

  const handleSelectPack = (nextPackId: number) => {
    if (nextPackId === trainPackId) return;
    if (isRunning) {
      workerRef.current?.postMessage({ type: 'pause' } satisfies WorkerInboundMessage);
      setIsRunning(false);
    }
    workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);
    setTrainPackId(nextPackId);
    syncSlotPreview(nextPackId, library);
    setNotice(null);
  };

  const handleStart = () => {
    setNotice(null);
    const worker = ensureWorker();
    const p = SPEED_PRESETS[preset];
    const effectivePackId = autoAllMode ? -1 : trainPackId;
    const seed = champion && champion.packId === effectivePackId ? champion : null;
    const packLabel = autoAllMode
      ? '全パターン万能AI'
      : effectivePackId >= 0
        ? `${PACKS[effectivePackId]?.title ?? 'AI'}（学習AI）`
        : '万能AI';

    worker.postMessage({
      type: 'start',
      config: {
        packId: effectivePackId,
        arenaId: autoAllMode ? 'random' : arenaChoice,
        opponentMode: autoAllMode ? 'mixed' : opponentMode,
        allPatterns: autoAllMode,
        populationSize: p.populationSize,
        mutationSigma,
        matchesPerCandidate: p.matchesPerCandidate,
        maxTicksPerMatch: p.maxTicksPerMatch,
        decisionSkip: p.decisionSkip,
        balance,
        rules,
        seedBrain: seed,
        seedToken: seedTokenRef.current,
        brainName: packLabel,
      },
    } satisfies WorkerInboundMessage);
    setIsRunning(true);
  };

  const handleResumeSaved = (brain: AiBrain) => {
    const worker = ensureWorker();
    if (isRunning) {
      worker.postMessage({ type: 'pause' } satisfies WorkerInboundMessage);
    }
    worker.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);

    const nextPackId = brain.packId >= 0 && brain.packId < PACKS.length ? brain.packId : -1;
    const nextAuto = nextPackId < 0;
    const bmWr =
      typeof brain.benchmarkWinRate === 'number'
        ? Math.round(brain.benchmarkWinRate * 1000) / 10
        : 0;

    setAutoAllMode(nextAuto);
    setTrainPackId(nextPackId);
    if (nextAuto) {
      setArenaChoice('random');
      setOpponentMode('mixed');
    }
    setChampion(brain);
    setBehavior(brain.behavior ?? null);
    setGeneration(brain.generation ?? 0);
    setTotalMatches(brain.totalMatches ?? 0);
    setTotalTicks(0);
    setMatchesPerSec(0);
    setBestFitness(brain.fitness ?? 0);
    setAvgFitness(0);
    setWinRate(Math.round((brain.winRate ?? 0) * 1000) / 10);
    setBenchmarkWinRate(bmWr);
    setBestBenchmarkWinRate(bmWr);
    setHistory([]);
    setCoverage({
      pairs: 0,
      totalPairs: nextAuto ? PACKS.length * PACKS.length : PACKS.length,
      arenas: 0,
      ruleVariants: 0,
      lastComboLabel: '',
      matrixCounts: [],
      matrixWins: [],
    });

    const nextToken = ++seedTokenRef.current;
    const p = SPEED_PRESETS[preset];
    const packLabel = nextAuto
      ? '全パターン万能AI'
      : `${PACKS[nextPackId]?.title ?? 'AI'}（学習AI）`;

    worker.postMessage({
      type: 'start',
      config: {
        packId: nextPackId,
        arenaId: nextAuto ? 'random' : arenaChoice,
        opponentMode: nextAuto ? 'mixed' : opponentMode,
        allPatterns: nextAuto,
        populationSize: p.populationSize,
        mutationSigma,
        matchesPerCandidate: p.matchesPerCandidate,
        maxTicksPerMatch: p.maxTicksPerMatch,
        decisionSkip: p.decisionSkip,
        balance,
        rules,
        seedBrain: brain,
        seedToken: nextToken,
        brainName: packLabel,
      },
    } satisfies WorkerInboundMessage);
    setIsRunning(true);
    setNotice({
      kind: 'ok',
      text: `${nextAuto ? '全パターン万能AI' : PACKS[nextPackId]?.title ?? 'AI'}（第${brain.generation}世代・累計${formatNum(brain.totalMatches || 0)}戦）から続きの学習を開始しました。`,
    });
  };

  const handlePause = () => {
    workerRef.current?.postMessage({ type: 'pause' } satisfies WorkerInboundMessage);
    setIsRunning(false);
  };

  const handleReset = () => {
    workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);
    seedTokenRef.current += 1;
    setIsRunning(false);
    setGeneration(0);
    setTotalMatches(0);
    setTotalTicks(0);
    setMatchesPerSec(0);
    setBestFitness(0);
    setAvgFitness(0);
    setWinRate(0);
    setBenchmarkWinRate(0);
    setBestBenchmarkWinRate(0);
    setChampion(null);
    setBehavior(null);
    setHistory([]);
    setCoverage({
      pairs: 0,
      totalPairs: autoAllMode || trainPackId < 0 ? PACKS.length * PACKS.length : PACKS.length,
      arenas: 0,
      ruleVariants: 0,
      lastComboLabel: '',
      matrixCounts: [],
      matrixWins: [],
    });
    setNotice({ kind: 'ok', text: '学習状態をリセットしました。' });
  };

  const handleSave = () => {
    if (!champion) return;
    const effectivePackId = autoAllMode ? -1 : trainPackId;
    const key = getSlotKey(effectivePackId);
    const updated = saveAiBrainToLibrary(key, {
      ...champion,
      packId: effectivePackId,
      totalMatches: Math.max(champion.totalMatches || 0, totalMatches),
    });
    setLibrary(updated);
    setNotice({ kind: 'ok', text: `第${champion.generation}世代のAIをブラウザに保存しました。` });
  };

  const handleDeleteSaved = (slotKey: string) => {
    const updated = deleteAiBrainFromLibrary(slotKey);
    setLibrary(updated);
    if (slotKey === getSlotKey(autoAllMode ? -1 : trainPackId) && !isRunning) {
      setNotice({ kind: 'ok', text: '保存済みAIを削除しました。' });
    }
  };

  const handleExportJson = () => {
    if (!champion) return;
    const blob = new Blob([JSON.stringify(champion)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const effectivePackId = autoAllMode ? -1 : trainPackId;
    const tag = effectivePackId >= 0 ? `pack${effectivePackId}` : 'all';
    a.download = `brawl-ai-${tag}-gen${champion.generation}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!isValidBrain(parsed)) {
        throw new Error('AIデータの形式が正しくありません。');
      }
      if (isRunning) {
        handlePause();
      }
      workerRef.current?.postMessage({ type: 'reset' } satisfies WorkerInboundMessage);
      seedTokenRef.current += 1;
      const effectivePackId = autoAllMode ? -1 : trainPackId;
      const imported: AiBrain = {
        ...parsed,
        packId: effectivePackId,
        updatedAt: Date.now(),
      };
      const bmWr =
        typeof imported.benchmarkWinRate === 'number'
          ? Math.round(imported.benchmarkWinRate * 1000) / 10
          : 0;
      setChampion(imported);
      setBehavior(imported.behavior ?? null);
      setGeneration(imported.generation);
      setTotalMatches(imported.totalMatches ?? 0);
      setBestFitness(imported.fitness);
      setWinRate(Math.round(imported.winRate * 1000) / 10);
      setBenchmarkWinRate(bmWr);
      setBestBenchmarkWinRate(bmWr);
      setHistory([]);
      const updated = saveAiBrainToLibrary(getSlotKey(effectivePackId), imported);
      setLibrary(updated);
      setNotice({
        kind: 'ok',
        text: `JSONからAI（第${imported.generation}世代）を読み込みました。「学習を再開」で続きから学習できます。`,
      });
    } catch (err) {
      setNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : '読み込みに失敗しました。',
      });
    }
  };

  const chart = useMemo(() => {
    if (history.length === 0) return null;
    const W = 560;
    const H = 155;
    const padL = 38;
    const padR = 12;
    const padT = 12;
    const padB = 22;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const fits = history.flatMap((p) => [p.bestFitness, p.avgFitness]);
    const minF = Math.min(0, ...fits);
    const maxF = Math.max(100, ...fits);
    const spanF = Math.max(1, maxF - minF);

    const xOf = (idx: number) =>
      history.length === 1 ? padL + innerW / 2 : padL + (idx / (history.length - 1)) * innerW;
    const yFit = (v: number) => padT + innerH - ((v - minF) / spanF) * innerH;
    const yWr = (v: number) => padT + innerH - (Math.max(0, Math.min(100, v)) / 100) * innerH;

    const bestPts = history.map((p, i) => `${xOf(i).toFixed(1)},${yFit(p.bestFitness).toFixed(1)}`).join(' ');
    const avgPts = history.map((p, i) => `${xOf(i).toFixed(1)},${yFit(p.avgFitness).toFixed(1)}`).join(' ');
    const wrPts = history.map((p, i) => `${xOf(i).toFixed(1)},${yWr(p.winRate).toFixed(1)}`).join(' ');
    const bmPts = history
      .map((p, i) => `${xOf(i).toFixed(1)},${yWr(p.benchmarkWinRate ?? 0).toFixed(1)}`)
      .join(' ');

    return { W, H, padL, padR, padT, padB, innerH, minF, maxF, bestPts, avgPts, wrPts, bmPts };
  }, [history]);

  const savedEntries = useMemo(
    () => Object.entries(library).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0)),
    [library]
  );

  const playablePackId =
    !autoAllMode && trainPackId >= 0
      ? trainPackId
      : initialPack >= 0 && initialPack < PACKS.length
        ? initialPack
        : 0;

  const coveragePct =
    coverage.totalPairs > 0 ? Math.min(100, Math.round((coverage.pairs / coverage.totalPairs) * 100)) : 0;

  return (
    <div className="overlay-scroll h-full w-full overflow-y-auto bg-[#0B0F17] text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-2.5 py-1.5 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>ロビーへ戻る</span>
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Brain className="w-5 h-5 text-emerald-400 shrink-0" />
            <h1 className="text-base sm:text-lg font-extrabold text-white truncate">
              AI進化学習ラボ（ブラウザ内・ヘッドレス対戦）
            </h1>
          </div>
        </div>
        <div className="hidden sm:block text-xs text-slate-400 whitespace-nowrap">
          外部API不要 · 全組み合わせ自動総当たり対応
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: One-click All-Pattern toggle + optional custom controls + Saved Library */}
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0F17] border border-slate-800">
              <button
                type="button"
                onClick={() => handleToggleAutoAll(true)}
                className={`py-2 px-2 rounded-md text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  autoAllMode
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>全パターンおまかせ</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleAutoAll(false)}
                className={`py-2 px-2 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                  !autoAllMode
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                カスタム設定
              </button>
            </div>

            {autoAllMode ? (
              <div className="rounded-lg bg-[#0B0F17] border border-emerald-500/30 p-3 text-xs space-y-1.5 text-slate-300 leading-relaxed">
                <div className="font-bold text-emerald-300">
                  設定ゼロで全組み合わせを順番に総当たりします
                </div>
                <div className="text-[11px] text-slate-400 space-y-0.5">
                  <div>・自キャラ {PACKS.length}体 × 相手キャラ {PACKS.length}体（全 {PACKS.length * PACKS.length} カード）</div>
                  <div>・Arena A / Arena B / Arena C の全3ステージ</div>
                  <div>・壁越し視認 ON/OFF × 木箱 あり/なし（全4ルール）</div>
                  <div>・CPU弱 / 普 / 強 / 歴代チャンピオン自己対戦を自動巡回</div>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-200">育成するキャラ</span>
                    <span className="text-[11px] text-slate-400">
                      {trainPackId >= 0 ? PACKS[trainPackId]?.title : '全キャラ万能'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PACKS.map((pk) => {
                      const active = trainPackId === pk.id;
                      return (
                        <button
                          key={pk.id}
                          type="button"
                          onClick={() => handleSelectPack(pk.id)}
                          className={`rounded-lg px-1.5 py-1.5 border flex flex-col items-center gap-1 transition-colors cursor-pointer min-w-0 ${
                            active
                              ? 'bg-[#1A2436] border-emerald-400 text-white'
                              : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                          }`}
                        >
                          <FighterArt packId={pk.id} size={28} />
                          <span className="text-[10px] font-bold truncate w-full text-center">
                            {pk.title}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => handleSelectPack(-1)}
                      className={`rounded-lg px-1.5 py-1.5 border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                        trainPackId === -1
                          ? 'bg-[#1A2436] border-emerald-400 text-white'
                          : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-300'
                      }`}
                    >
                      <Brain className="w-6 h-6 text-emerald-400" />
                      <span className="text-[10px] font-bold">万能</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-200">学習アリーナ</span>
                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                    {ARENA_META_LIST.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setArenaChoice(a.id)}
                        className={`py-1.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                          arenaChoice === a.id
                            ? 'bg-sky-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {a.name.replace('Arena ', '')}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setArenaChoice('random')}
                      className={`py-1.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        arenaChoice === 'random'
                          ? 'bg-sky-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      全巡回
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-slate-200">対戦相手カリキュラム</span>
                  <div className="grid grid-cols-5 gap-1">
                    {OPPONENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setOpponentMode(opt.value)}
                        title={opt.desc}
                        className={`py-1.5 px-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                          opponentMode === opt.value
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600 text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-200">学習速度モード</span>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                  {(['fast', 'balanced', 'deep'] as SpeedPreset[]).map((pKey) => (
                    <button
                      key={pKey}
                      type="button"
                      onClick={() => setPreset(pKey)}
                      className={`py-1.5 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        preset === pKey
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {SPEED_PRESETS[pKey].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-200">突然変異幅</span>
                  <span className="font-mono-num text-emerald-300 font-bold">
                    {mutationSigma.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.03}
                  max={0.35}
                  step={0.01}
                  value={mutationSigma}
                  onChange={(e) => setMutationSigma(Number(e.target.value))}
                  className="w-full accent-emerald-400 cursor-pointer"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={handleStart}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {generation > 0
                      ? '学習を再開'
                      : autoAllMode
                        ? '全パターン学習スタート'
                        : '高速学習スタート'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePause}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Pause className="w-4 h-4" />
                  <span>一時停止</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="py-2.5 px-3 rounded-xl bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                title="世代・重みを最初からリセット"
              >
                <RotateCcw className="w-4 h-4" />
                <span>リセット</span>
              </button>
            </div>

            {hasLegacy && savedEntries.length === 0 && (
              <div className="px-3 py-2 rounded-lg border bg-sky-950/50 border-sky-700/60 text-sky-200 text-[11px] leading-relaxed">
                旧バージョンのAI（v2以前）は7体目（グラシア）非対応のため互換性がありません。v3脳で新規学習してください。
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              目安: 数十秒で基礎動作・数分で実戦級 / 全個体で同一シード対戦＋スパース進化（+ε/-ε）により、従来より安定して収束します。
            </p>

            {notice && (
              <div
                className={`px-3 py-2 rounded-lg border text-xs ${
                  notice.kind === 'ok'
                    ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                    : 'bg-rose-950/50 border-rose-700/60 text-rose-200'
                }`}
              >
                {notice.text}
              </div>
            )}
          </div>

          {/* Saved AI Library */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200">保存済みAI（ブラウザ内）</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoSave((v) => !v)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition-colors ${
                    autoSave
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                      : 'bg-slate-800 border-slate-700 text-slate-400'
                  }`}
                  title="記録更新時や5世代ごとに自動保存"
                >
                  自動保存 {autoSave ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={!champion}
                  onClick={handleSave}
                  className="px-2.5 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 disabled:opacity-40 text-[11px] font-bold text-sky-200 flex items-center gap-1 cursor-pointer"
                >
                  <Save className="w-3 h-3" />
                  <span>保存</span>
                </button>
                <button
                  type="button"
                  disabled={!champion}
                  onClick={handleExportJson}
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-[11px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                  title="重みデータをJSONで書き出し"
                >
                  <Download className="w-3 h-3" />
                  <span>出力</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                  title="JSONファイルからAIを読み込み"
                >
                  <Upload className="w-3 h-3" />
                  <span>読込</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e)}
                />
              </div>
            </div>

            {savedEntries.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-3">
                まだ保存済みのAIはありません。学習後に「保存」を押すと次回から続きや対戦ができます。
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[210px] overflow-y-auto overlay-scroll pr-0.5">
                {savedEntries.map(([key, brain]) => {
                  const pk = brain.packId >= 0 ? PACKS[brain.packId] : null;
                  const hasBm = typeof brain.benchmarkWinRate === 'number';
                  return (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#0B0F17] border border-slate-800"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {pk ? (
                          <FighterArt packId={pk.id} size={26} />
                        ) : (
                          <Brain className="w-5 h-5 text-emerald-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {pk ? pk.title : '全パターン万能AI'} · 第{brain.generation}世代
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono-num truncate">
                            {hasBm
                              ? `実力テスト ${Math.round(brain.benchmarkWinRate! * 100)}%`
                              : `勝率 ${Math.round(brain.winRate * 100)}%`}{' '}
                            · 累計{formatNum(brain.totalMatches || 0)}戦
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResumeSaved(brain)}
                          className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-[10px] font-bold text-emerald-200 flex items-center gap-1 cursor-pointer"
                          title="この保存済みAIの重み・世代・累計試合数から学習を続ける"
                        >
                          <Play className="w-2.5 h-2.5" />
                          <span>続きを学習</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onFightBrain(brain, brain.packId >= 0 ? brain.packId : playablePackId)}
                          className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                        >
                          対戦
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(key)}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-950/80 text-slate-400 hover:text-rose-300 cursor-pointer"
                          aria-label="削除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Metrics, Chart, Full Coverage Heatmap, Behavior & Actions */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">世代数</div>
              <div className="mt-0.5 font-mono-num text-xl font-extrabold text-white">
                {generation}
              </div>
            </div>
            <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">累計試合数</div>
              <div className="mt-0.5 font-mono-num text-xl font-extrabold text-sky-300">
                {formatNum(totalMatches)}
              </div>
            </div>
            <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">処理速度</div>
              <div className="mt-0.5 font-mono-num text-lg font-extrabold text-cyan-300">
                {isRunning ? `${formatNum(matchesPerSec)}/秒` : '待機中'}
              </div>
            </div>
            <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">最高スコア</div>
              <div className="mt-0.5 font-mono-num text-xl font-extrabold text-emerald-300">
                {bestFitness}
              </div>
            </div>
            <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] text-slate-400">世代勝率</div>
              <div className="mt-0.5 font-mono-num text-xl font-extrabold text-amber-300">
                {winRate}%
              </div>
            </div>
            <div className="bg-[#131A26] border border-cyan-500/35 rounded-xl p-3">
              <div className="text-[10px] text-cyan-300">実力テスト(対CPU普)</div>
              <div className="mt-0.5 font-mono-num text-xl font-extrabold text-cyan-200">
                {benchmarkWinRate}%
              </div>
              <div className="text-[10px] text-slate-400 font-mono-num">
                最高 {bestBenchmarkWinRate}%
              </div>
            </div>
          </div>

          {/* Learning Curve Chart */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-200">学習グラフ（世代ごとの成長）</span>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                <span className="text-cyan-300 font-semibold">― 実力テスト勝率(対CPU普)</span>
                <span className="text-emerald-300 font-semibold">― 最高スコア</span>
                <span className="text-slate-400 font-semibold">― 平均スコア</span>
                <span className="text-amber-300 font-semibold">― 世代勝率(%)</span>
              </div>
            </div>

            {chart ? (
              <svg
                viewBox={`0 0 ${chart.W} ${chart.H}`}
                className="w-full h-40 rounded-lg bg-[#0B0F17] border border-slate-800/80"
              >
                {[0.25, 0.5, 0.75].map((r) => {
                  const y = chart.padT + chart.innerH * r;
                  return (
                    <line
                      key={r}
                      x1={chart.padL}
                      y1={y}
                      x2={chart.W - chart.padR}
                      y2={y}
                      stroke="#1e293b"
                      strokeDasharray="3 4"
                    />
                  );
                })}
                <text x={4} y={chart.padT + 8} fill="#64748b" fontSize={10}>
                  {Math.round(chart.maxF)}
                </text>
                <text x={4} y={chart.padT + chart.innerH} fill="#64748b" fontSize={10}>
                  {Math.round(chart.minF)}
                </text>
                <text x={chart.padL} y={chart.H - 6} fill="#64748b" fontSize={10}>
                  Gen {history[0].gen}
                </text>
                <text
                  x={chart.W - chart.padR}
                  y={chart.H - 6}
                  fill="#64748b"
                  fontSize={10}
                  textAnchor="end"
                >
                  Gen {history[history.length - 1].gen}
                </text>
                <polyline
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1.6}
                  strokeOpacity={0.65}
                  points={chart.avgPts}
                />
                <polyline
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                  points={chart.wrPts}
                />
                <polyline
                  fill="none"
                  stroke="#34d399"
                  strokeWidth={2.2}
                  points={chart.bestPts}
                />
                <polyline
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth={2.4}
                  points={chart.bmPts}
                />
              </svg>
            ) : (
              <div className="h-40 rounded-lg bg-[#0B0F17] border border-slate-800/80 flex flex-col items-center justify-center text-xs text-slate-500 gap-1.5 px-4 text-center">
                <span>「全パターン学習スタート」または保存済みAIの「続きを学習」を押すと、4世代ごとに固定12試合の実力テスト（全6キャラ・異種対戦・対CPU普）も同時計測します。</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 font-mono-num">
              <span>
                累計演算: {formatNum(totalTicks)} tick（約 {Math.round(totalTicks / 3600)} 分相当）
              </span>
              <span>最新平均スコア: {avgFitness}</span>
            </div>
          </div>

          {/* Full Pattern Coverage Heatmap */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-200">
                全パターン網羅状況（{coverage.pairs}/{coverage.totalPairs} カード · {coveragePct}%）
              </div>
              <div className="text-[11px] text-slate-400 font-mono-num">
                アリーナ {coverage.arenas}/3 · ルール {coverage.ruleVariants}/4
              </div>
            </div>

            {coverage.lastComboLabel && (
              <div className="text-[11px] text-sky-300 font-mono-num truncate">
                直近対戦: {coverage.lastComboLabel}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-center text-[10px]">
                <thead>
                  <tr>
                    <th className="p-1 text-left text-slate-500 font-semibold">自＼敵</th>
                    {PACKS.map((pk) => (
                      <th key={pk.id} className="p-1 text-slate-300 font-bold truncate max-w-[54px]">
                        {pk.title.slice(0, 4)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PACKS.map((rowPk) => {
                    const inactiveRow = !autoAllMode && trainPackId >= 0 && trainPackId !== rowPk.id;
                    return (
                      <tr key={rowPk.id} className={inactiveRow ? 'opacity-25' : ''}>
                        <td className="p-1 text-left text-slate-300 font-bold whitespace-nowrap">
                          {rowPk.title.slice(0, 4)}
                        </td>
                        {PACKS.map((colPk) => {
                          const count = coverage.matrixCounts[rowPk.id]?.[colPk.id] ?? 0;
                          const wins = coverage.matrixWins[rowPk.id]?.[colPk.id] ?? 0;
                          const wr = count > 0 ? Math.round((wins / count) * 100) : null;
                          const cls =
                            count === 0
                              ? 'bg-[#0B0F17] text-slate-600'
                              : wr! >= 60
                                ? 'bg-emerald-500/30 text-emerald-200'
                                : wr! >= 40
                                  ? 'bg-amber-500/25 text-amber-200'
                                  : 'bg-rose-500/25 text-rose-200';
                          return (
                            <td key={colPk.id} className="p-0.5">
                              <div
                                className={`rounded py-1 font-mono-num font-bold ${cls}`}
                                title={`${rowPk.title} vs ${colPk.title}: ${count}戦 / 勝率${wr ?? 0}%`}
                              >
                                {count === 0 ? '—' : `${wr}%`}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Champion Behavior Profile & Test Actions */}
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-200">現在の最強個体（チャンピオンAI）</div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {champion
                    ? `第${champion.generation}世代 · 立ち回り傾向: ${describeBrainStyle(behavior ?? champion.behavior)}`
                    : 'まだ学習個体が存在しません'}
                </div>
              </div>
              {behavior && (
                <div className="text-xs font-mono-num text-sky-300 font-bold">
                  平均間合い {behavior.avgDist}px
                </div>
              )}
            </div>

            {behavior && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                {[
                  { label: '通常攻撃', val: behavior.atkRate, color: 'bg-sky-400' },
                  { label: 'スキル1', val: behavior.s1Rate, color: 'bg-emerald-400' },
                  { label: 'スキル2', val: behavior.s2Rate, color: 'bg-indigo-400' },
                  { label: '回避', val: behavior.dodgeRate, color: 'bg-amber-400' },
                  { label: 'ULT', val: behavior.ultRate, color: 'bg-rose-400' },
                ].map((bar) => {
                  const pct = Math.min(100, Math.round(bar.val * 100));
                  return (
                    <div key={bar.label} className="bg-[#0B0F17] border border-slate-800 rounded-lg p-2">
                      <div className="flex justify-between text-slate-300">
                        <span>{bar.label}</span>
                        <span className="font-mono-num font-bold">{pct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded bg-slate-800 overflow-hidden">
                        <div className={`h-full ${bar.color}`} style={{ width: `${Math.max(pct, 2)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={!champion}
                onClick={() => champion && onFightBrain(champion, playablePackId)}
                className="py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Swords className="w-4 h-4" />
                <span>このAIと戦う</span>
              </button>
              <button
                type="button"
                disabled={!champion}
                onClick={() => champion && onSpectateBrain(champion, playablePackId, false)}
                className="py-2.5 px-4 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 disabled:opacity-40 text-sky-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Eye className="w-4 h-4" />
                <span>AI vs CPU を観戦</span>
              </button>
              <button
                type="button"
                disabled={!champion}
                onClick={() => champion && onSpectateBrain(champion, playablePackId, true)}
                className="py-2.5 px-4 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 disabled:opacity-40 text-emerald-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
              >
                <Eye className="w-4 h-4" />
                <span>AI同士を観戦</span>
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
