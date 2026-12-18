import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  CheckCircle2,
  Eye,
  Globe,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  Square,
  Swords,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { arenaApiUrl, resolveArenaWsUrl } from '../lib/arenaEndpoint';
import { auth } from '../lib/firebase';

interface RoomSnapshotStatus {
  code: string;
  title: string;
  mode: 'quick' | 'private';
  isPublic: boolean;
  status: 'select' | 'playing' | 'finished';
  fighterCount: number;
  cpuCount: number;
  spectatorCount: number;
  round: number;
  phase: string;
  paused: boolean;
  wins: [number, number];
}

interface ArenaServerStatusResponse {
  ok: boolean;
  running: boolean;
  status: 'running' | 'stopped';
  startedAtMs: number;
  stoppedAtMs: number | null;
  uptimeSec: number;
  restartCount: number;
  tickRateHz: number;
  memoryMb: number;
  heapUsedMb: number;
  onlineClients: number;
  queueCount: number;
  roomCount: number;
  publicRoomCount: number;
  balanceLoadedAtMs: number;
  rooms: RoomSnapshotStatus[];
}

interface HttpProbeResult {
  endpoint: string;
  label: string;
  statusCode: number | null;
  latencyMs: number;
  state: 'ok' | 'stopped' | 'error';
  detail: string;
  checkedAt: number;
}

interface WsTestResult {
  status: 'idle' | 'running' | 'success' | 'failed';
  connectMs: number | null;
  samplesMs: number[];
  minMs: number | null;
  avgMs: number | null;
  maxMs: number | null;
  jitterMs: number | null;
  message: string;
  testedAt: number | null;
}

type ConfirmAction = 'stop' | 'restart' | null;

function formatUptime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}時間 ${m}分 ${rem}秒`;
  if (m > 0) return `${m}分 ${rem}秒`;
  return `${rem}秒`;
}

function formatTime(ms: number | null | undefined): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString('ja-JP', { hour12: false });
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export const ArenaServerStatusTab: React.FC = () => {
  const [status, setStatus] = useState<ArenaServerStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lastHttpPoll, setLastHttpPoll] = useState<{
    code: number | null;
    latencyMs: number;
    ok: boolean;
    checkedAt: number;
  } | null>(null);

  const [controlBusy, setControlBusy] = useState<'start' | 'stop' | 'restart' | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [controlNotice, setControlNotice] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [httpProbes, setHttpProbes] = useState<HttpProbeResult[]>([]);
  const [httpTesting, setHttpTesting] = useState(false);

  const [wsTest, setWsTest] = useState<WsTestResult>({
    status: 'idle',
    connectMs: null,
    samplesMs: [],
    minMs: null,
    avgMs: null,
    maxMs: null,
    jitterMs: null,
    message: '未実行',
    testedAt: null,
  });

  const activeWsRef = useRef<WebSocket | null>(null);
  const activeTimersRef = useRef<number[]>([]);
  const mountedRef = useRef(true);

  const cleanupWsTest = useCallback(() => {
    for (const tid of activeTimersRef.current) {
      window.clearTimeout(tid);
    }
    activeTimersRef.current = [];
    if (activeWsRef.current) {
      const ws = activeWsRef.current;
      activeWsRef.current = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'Test finished');
        }
      } catch {
        // ignore close error
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupWsTest();
    };
  }, [cleanupWsTest]);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    const t0 = performance.now();
    try {
      const res = await fetch(arenaApiUrl('/api/arena/status'), { cache: 'no-store' });
      const latencyMs = round1(performance.now() - t0);
      setLastHttpPoll({
        code: res.status,
        latencyMs,
        ok: res.ok,
        checkedAt: Date.now(),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as ArenaServerStatusResponse;
      setStatus(data);
    } catch (err) {
      const latencyMs = round1(performance.now() - t0);
      setLastHttpPoll((prev) => ({
        code: prev?.code ?? null,
        latencyMs,
        ok: false,
        checkedAt: Date.now(),
      }));
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchStatus();
    const id = window.setInterval(() => {
      void fetchStatus();
    }, 5000);
    return () => window.clearInterval(id);
  }, [fetchStatus]);

  const runServerControl = useCallback(
    async (action: 'start' | 'stop' | 'restart') => {
      setConfirmAction(null);
      setControlBusy(action);
      setControlNotice(null);
      try {
        const idToken = await auth.currentUser?.getIdToken();
        if (!idToken) {
          throw new Error('管理者ログイン情報が取得できませんでした。再ログインしてください。');
        }
        const res = await fetch(arenaApiUrl(`/api/arena/server/${action}`), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          cache: 'no-store',
        });
        const body = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          restartCount?: number;
        };
        if (!res.ok || !body.ok) {
          throw new Error(body.error || `HTTP ${res.status}`);
        }
        const label =
          action === 'start'
            ? '対戦サーバーを起動しました。'
            : action === 'stop'
              ? '対戦サーバーを停止しました（新規WebSocket接続と進行中ルームを終了）。'
              : `対戦サーバーを再起動しました（通算 ${body.restartCount ?? 1} 回目）。`;
        setControlNotice({ kind: 'success', text: label });
        await fetchStatus();
      } catch (err) {
        setControlNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'サーバー操作に失敗しました。',
        });
      } finally {
        setControlBusy(null);
      }
    },
    [fetchStatus]
  );

  const runHttpDiagnostics = useCallback(async () => {
    setHttpTesting(true);
    const targets = [
      { endpoint: '/api/arena/status', url: arenaApiUrl('/api/arena/status'), label: 'ステータス API' },
      { endpoint: '/api/arena/health', url: arenaApiUrl('/api/arena/health'), label: 'ヘルスチェック API' },
      { endpoint: '/api/client-ip', url: '/api/client-ip', label: 'クライアントIP API' },
    ];

    const results: HttpProbeResult[] = [];
    for (const target of targets) {
      const t0 = performance.now();
      try {
        const res = await fetch(target.url, { cache: 'no-store' });
        const latencyMs = round1(performance.now() - t0);
        let detail = `HTTP ${res.status}`;
        let state: HttpProbeResult['state'] = res.ok ? 'ok' : 'error';

        if (target.endpoint === '/api/arena/health' && res.status === 503) {
          state = 'stopped';
          detail = 'HTTP 503 (サーバー停止中応答)';
        } else if (res.ok) {
          detail = `HTTP ${res.status} OK`;
        }

        results.push({
          endpoint: target.endpoint,
          label: target.label,
          statusCode: res.status,
          latencyMs,
          state,
          detail,
          checkedAt: Date.now(),
        });
      } catch (err) {
        const latencyMs = round1(performance.now() - t0);
        results.push({
          endpoint: target.endpoint,
          label: target.label,
          statusCode: null,
          latencyMs,
          state: 'error',
          detail: err instanceof Error ? err.message : '通信失敗',
          checkedAt: Date.now(),
        });
      }
    }

    if (mountedRef.current) {
      setHttpProbes(results);
      setHttpTesting(false);
    }
  }, []);

  const runWsLatencyTest = useCallback(() => {
    cleanupWsTest();

    const wsUrl = resolveArenaWsUrl();

    setWsTest({
      status: 'running',
      connectMs: null,
      samplesMs: [],
      minMs: null,
      avgMs: null,
      maxMs: null,
      jitterMs: null,
      message: 'WebSocket へ接続中...',
      testedAt: null,
    });

    const connectStart = performance.now();
    let connectMs: number | null = null;
    let opened = false;
    let welcomed = false;
    let finished = false;
    const pingCount = 5;
    const sentAtByToken = new Map<number, number>();
    const samples: number[] = [];

    const ws = new WebSocket(wsUrl);
    activeWsRef.current = ws;

    const failTest = (msg: string) => {
      if (finished) return;
      finished = true;
      cleanupWsTest();
      if (!mountedRef.current) return;
      setWsTest({
        status: 'failed',
        connectMs,
        samplesMs: samples.map(round1),
        minMs: null,
        avgMs: null,
        maxMs: null,
        jitterMs: null,
        message: msg,
        testedAt: Date.now(),
      });
    };

    const completeTest = () => {
      if (finished) return;
      finished = true;
      cleanupWsTest();
      if (!mountedRef.current) return;
      if (samples.length === 0) {
        setWsTest({
          status: 'failed',
          connectMs,
          samplesMs: [],
          minMs: null,
          avgMs: null,
          maxMs: null,
          jitterMs: null,
          message: 'Ping 応答が受信できませんでした。',
          testedAt: Date.now(),
        });
        return;
      }
      const rounded = samples.map(round1);
      const minMs = round1(Math.min(...samples));
      const maxMs = round1(Math.max(...samples));
      const avgMs = round1(samples.reduce((acc, v) => acc + v, 0) / samples.length);
      let jitter = 0;
      if (samples.length >= 2) {
        let diffSum = 0;
        for (let i = 1; i < samples.length; i++) {
          diffSum += Math.abs(samples[i] - samples[i - 1]);
        }
        jitter = round1(diffSum / (samples.length - 1));
      }

      setWsTest({
        status: 'success',
        connectMs,
        samplesMs: rounded,
        minMs,
        avgMs,
        maxMs,
        jitterMs: jitter,
        message: `接続・往復遅延テスト完了 (${samples.length}/${pingCount} 応答)`,
        testedAt: Date.now(),
      });
    };

    const timeoutId = window.setTimeout(() => {
      if (!opened) {
        failTest('WebSocket 接続がタイムアウトしました（サーバー停止中または遮断）。');
      } else if (samples.length > 0) {
        completeTest();
      } else {
        failTest('Ping 応答がタイムアウトしました。');
      }
    }, 6000);
    activeTimersRef.current.push(timeoutId);

    const startPingSequence = () => {
      for (let i = 0; i < pingCount; i++) {
        const tid = window.setTimeout(() => {
          if (finished || ws.readyState !== WebSocket.OPEN) return;
          const token = i + 1;
          sentAtByToken.set(token, performance.now());
          ws.send(JSON.stringify({ type: 'ping', t: token }));
        }, i * 85);
        activeTimersRef.current.push(tid);
      }
    };

    ws.onopen = () => {
      opened = true;
      connectMs = round1(performance.now() - connectStart);
      if (mountedRef.current) {
        setWsTest((prev) => ({
          ...prev,
          connectMs,
          message: 'ハンドシェイク成功。遅延 (Ping/Pong) を計測中...',
        }));
      }
      // Start ping sequence immediately if welcome arrives or after 150ms fallback
      const fallbackTid = window.setTimeout(() => {
        if (!welcomed && !finished) {
          welcomed = true;
          startPingSequence();
        }
      }, 150);
      activeTimersRef.current.push(fallbackTid);
    };

    ws.onmessage = (ev) => {
      if (finished) return;
      try {
        const data = JSON.parse(String(ev.data)) as { type?: string; t?: number };
        if (data.type === 'welcome' && !welcomed) {
          welcomed = true;
          startPingSequence();
          return;
        }
        if (data.type === 'pong' && typeof data.t === 'number') {
          const sentAt = sentAtByToken.get(data.t);
          if (sentAt !== undefined) {
            const rtt = Math.max(0.1, performance.now() - sentAt);
            samples.push(rtt);
            if (mountedRef.current) {
              setWsTest((prev) => ({
                ...prev,
                samplesMs: samples.map(round1),
              }));
            }
            if (samples.length >= pingCount) {
              completeTest();
            }
          }
        }
      } catch {
        // ignore malformed packets
      }
    };

    ws.onerror = () => {
      failTest(
        'WebSocket 接続に失敗しました（対戦サーバーが停止中、または通信が拒否されました）。'
      );
    };

    ws.onclose = (ev) => {
      if (!finished) {
        if (!opened) {
          failTest(`WebSocket 接続が拒否されました (Code ${ev.code || 1006})。`);
        } else if (samples.length > 0) {
          completeTest();
        } else {
          failTest(`WebSocket 接続が切断されました (Code ${ev.code})。`);
        }
      }
    };
  }, [cleanupWsTest]);

  const isRunning = status?.running ?? true;

  return (
    <section className="space-y-4">
      {/* Header & Lifecycle Controls */}
      <div className="border border-zinc-800 bg-zinc-950 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-white">
              <Server className={`h-4 w-4 ${isRunning ? 'text-emerald-400' : 'text-red-400'}`} />
              <span>Brawl Arena オンライン対戦サーバー状態</span>
              {status && (
                <span
                  className={`border px-2 py-0.5 text-[11px] font-bold ${
                    isRunning
                      ? 'border-emerald-600/70 bg-emerald-950/60 text-emerald-300'
                      : 'border-red-600/70 bg-red-950/60 text-red-300'
                  }`}
                >
                  {isRunning ? '稼働中 (RUNNING)' : '停止中 (STOPPED)'}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
              <span>5秒ごとに自動更新中（WebSocket リアルタイム対戦エンジン）</span>
              {status && (
                <>
                  <span className="font-mono text-zinc-300">
                    再起動回数: {status.restartCount} 回
                  </span>
                  <span className="font-mono text-zinc-300">
                    Tick: {status.tickRateHz}Hz
                  </span>
                  <span className="font-mono text-zinc-300">
                    メモリ: {status.heapUsedMb}MB / RSS {status.memoryMb}MB
                  </span>
                  {isRunning ? (
                    <span className="font-mono text-zinc-400">
                      起動時刻: {formatTime(status.startedAtMs)}
                    </span>
                  ) : (
                    <span className="font-mono text-red-300">
                      停止時刻: {formatTime(status.stoppedAtMs)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void fetchStatus()}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              今すぐ更新
            </button>

            <button
              type="button"
              disabled={controlBusy !== null || isRunning}
              onClick={() => void runServerControl('start')}
              className="inline-flex cursor-pointer items-center gap-1.5 border border-emerald-700 bg-emerald-950/70 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:border-emerald-500 hover:bg-emerald-900/70 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" />
              {controlBusy === 'start' ? '起動中...' : 'サーバー起動'}
            </button>

            {confirmAction === 'stop' ? (
              <div className="inline-flex items-center gap-1.5 border border-red-700 bg-red-950/60 px-2 py-1">
                <span className="text-[11px] font-semibold text-red-200">全対戦を切断して停止？</span>
                <button
                  type="button"
                  disabled={controlBusy !== null}
                  onClick={() => void runServerControl('stop')}
                  className="cursor-pointer bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-500 disabled:opacity-50"
                >
                  停止実行
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="cursor-pointer border border-zinc-600 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-zinc-400"
                >
                  キャンセル
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={controlBusy !== null || !isRunning}
                onClick={() => setConfirmAction('stop')}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-red-800 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-200 hover:border-red-500 hover:bg-red-900/60 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Square className="h-3.5 w-3.5" />
                {controlBusy === 'stop' ? '停止中...' : 'サーバー停止'}
              </button>
            )}

            {confirmAction === 'restart' ? (
              <div className="inline-flex items-center gap-1.5 border border-amber-700 bg-amber-950/60 px-2 py-1">
                <span className="text-[11px] font-semibold text-amber-200">接続をリセットして再起動？</span>
                <button
                  type="button"
                  disabled={controlBusy !== null}
                  onClick={() => void runServerControl('restart')}
                  className="cursor-pointer bg-amber-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-amber-500 disabled:opacity-50"
                >
                  再起動実行
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="cursor-pointer border border-zinc-600 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300 hover:border-zinc-400"
                >
                  キャンセル
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={controlBusy !== null}
                onClick={() => setConfirmAction('restart')}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-amber-700 bg-amber-950/60 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:border-amber-500 hover:bg-amber-900/60 disabled:opacity-50"
              >
                <RotateCcw className={`h-3.5 w-3.5 ${controlBusy === 'restart' ? 'animate-spin' : ''}`} />
                {controlBusy === 'restart' ? '再起動中...' : 'サーバー再起動'}
              </button>
            )}
          </div>
        </div>

        {controlNotice && (
          <div
            className={`mt-3 border px-3 py-2 text-xs ${
              controlNotice.kind === 'success'
                ? 'border-emerald-700/70 bg-emerald-950/40 text-emerald-200'
                : 'border-red-700/70 bg-red-950/40 text-red-200'
            }`}
          >
            {controlNotice.text}
          </div>
        )}
      </div>

      {error && (
        <div className="border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          ステータス取得エラー: {error}
        </div>
      )}

      {status && (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Users className="h-3.5 w-3.5 text-sky-400" />
                <span>オンライン接続数</span>
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-white">
                {status.onlineClients}
              </div>
            </div>
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Swords className="h-3.5 w-3.5 text-amber-400" />
                <span>クイック待機列</span>
              </div>
              <div className="mt-1 font-mono text-2xl font-bold text-amber-300">
                {status.queueCount}
              </div>
            </div>
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="text-[11px] text-zinc-400">稼働ルーム数</div>
              <div className="mt-1 font-mono text-2xl font-bold text-emerald-300">
                {status.roomCount}
                <span className="ml-1.5 text-xs font-normal text-zinc-500">
                  (公開 {status.publicRoomCount})
                </span>
              </div>
            </div>
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="text-[11px] text-zinc-400">サーバー稼働時間</div>
              <div className="mt-1 font-mono text-base font-bold text-cyan-300">
                {isRunning ? formatUptime(status.uptimeSec) : '停止中'}
              </div>
            </div>
          </div>

          {/* Diagnostics: HTTP Status + WebSocket Connection & Latency Test */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {/* HTTP Communication Status */}
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  <Globe className="h-4 w-4 text-sky-400" />
                  <span>HTTP 通信ステータス</span>
                </div>
                <button
                  type="button"
                  disabled={httpTesting}
                  onClick={() => void runHttpDiagnostics()}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-sky-700 bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:border-sky-500 disabled:opacity-50"
                >
                  <Activity className={`h-3.5 w-3.5 ${httpTesting ? 'animate-pulse' : ''}`} />
                  {httpTesting ? 'チェック中...' : 'HTTP疎通チェック'}
                </button>
              </div>

              <div className="mt-3 border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-zinc-400">定期ポーリング (/api/arena/status)</span>
                  {lastHttpPoll ? (
                    <span className="font-mono">
                      <span
                        className={
                          lastHttpPoll.ok ? 'font-bold text-emerald-300' : 'font-bold text-red-300'
                        }
                      >
                        HTTP {lastHttpPoll.code ?? 'ERR'}
                      </span>
                      <span className="mx-2 text-zinc-600">|</span>
                      <span className="text-cyan-300">{lastHttpPoll.latencyMs} ms</span>
                      <span className="mx-2 text-zinc-600">|</span>
                      <span className="text-zinc-400">{formatTime(lastHttpPoll.checkedAt)}</span>
                    </span>
                  ) : (
                    <span className="text-zinc-500">待機中</span>
                  )}
                </div>
              </div>

              <div className="mt-2 space-y-1.5">
                {httpProbes.length === 0 ? (
                  <p className="py-3 text-center text-xs text-zinc-500">
                    「HTTP疎通チェック」を押すと各エンドポイントの応答コードと遅延を測定します。
                  </p>
                ) : (
                  httpProbes.map((probe) => (
                    <div
                      key={probe.endpoint}
                      className="flex flex-wrap items-center justify-between gap-2 border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-zinc-200">{probe.label}</div>
                        <div className="font-mono text-[11px] text-zinc-500">{probe.endpoint}</div>
                      </div>
                      <div className="text-right font-mono">
                        <span
                          className={`inline-block border px-1.5 py-0.5 text-[10px] font-bold ${
                            probe.state === 'ok'
                              ? 'border-emerald-700 bg-emerald-950/60 text-emerald-300'
                              : probe.state === 'stopped'
                                ? 'border-amber-700 bg-amber-950/60 text-amber-300'
                                : 'border-red-700 bg-red-950/60 text-red-300'
                          }`}
                        >
                          {probe.detail}
                        </span>
                        <div className="mt-0.5 text-[11px] text-cyan-300">
                          {probe.latencyMs} ms ({formatTime(probe.checkedAt)})
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* WebSocket Connection & Latency Test */}
            <div className="border border-zinc-800 bg-zinc-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-white">
                  {wsTest.status === 'failed' ? (
                    <WifiOff className="h-4 w-4 text-red-400" />
                  ) : (
                    <Wifi className="h-4 w-4 text-emerald-400" />
                  )}
                  <span>WebSocket 接続・遅延テスト (Ping / RTT)</span>
                </div>
                <button
                  type="button"
                  disabled={wsTest.status === 'running'}
                  onClick={runWsLatencyTest}
                  className="inline-flex cursor-pointer items-center gap-1.5 border border-emerald-700 bg-emerald-950/60 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:border-emerald-500 disabled:opacity-50"
                >
                  <Activity className={`h-3.5 w-3.5 ${wsTest.status === 'running' ? 'animate-pulse' : ''}`} />
                  {wsTest.status === 'running' ? '計測中...' : 'WS接続・遅延テスト'}
                </button>
              </div>

              <div
                className={`mt-3 border px-3 py-2 text-xs ${
                  wsTest.status === 'success'
                    ? 'border-emerald-800/80 bg-emerald-950/30 text-emerald-200'
                    : wsTest.status === 'failed'
                      ? 'border-red-800/80 bg-red-950/30 text-red-200'
                      : wsTest.status === 'running'
                        ? 'border-sky-800/80 bg-sky-950/30 text-sky-200'
                        : 'border-zinc-800 bg-zinc-900/40 text-zinc-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {wsTest.status === 'success' && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {wsTest.message}
                  </span>
                  {wsTest.testedAt && (
                    <span className="font-mono text-[11px] opacity-80">
                      {formatTime(wsTest.testedAt)}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="border border-zinc-800 bg-zinc-900/40 p-2.5">
                  <div className="text-[10px] text-zinc-400">接続確立</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-sky-300">
                    {wsTest.connectMs !== null ? `${wsTest.connectMs} ms` : '—'}
                  </div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/40 p-2.5">
                  <div className="text-[10px] text-zinc-400">平均 RTT</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
                    {wsTest.avgMs !== null ? `${wsTest.avgMs} ms` : '—'}
                  </div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/40 p-2.5">
                  <div className="text-[10px] text-zinc-400">最小 / 最大</div>
                  <div className="mt-0.5 font-mono text-xs font-bold text-zinc-200">
                    {wsTest.minMs !== null && wsTest.maxMs !== null
                      ? `${wsTest.minMs} / ${wsTest.maxMs} ms`
                      : '—'}
                  </div>
                </div>
                <div className="border border-zinc-800 bg-zinc-900/40 p-2.5">
                  <div className="text-[10px] text-zinc-400">ジッター</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-amber-300">
                    {wsTest.jitterMs !== null ? `${wsTest.jitterMs} ms` : '—'}
                  </div>
                </div>
              </div>

              {wsTest.samplesMs.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-zinc-400">Ping計測値:</span>
                  {wsTest.samplesMs.map((ms, idx) => (
                    <span
                      key={idx}
                      className="border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-cyan-300"
                    >
                      #{idx + 1}: {ms} ms
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Active Rooms Table */}
          <div className="border border-zinc-800 bg-zinc-950">
            <div className="border-b border-zinc-800 px-4 py-2.5 text-xs font-semibold text-zinc-300">
              稼働中の対戦ルーム ({status.rooms.length} 件)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 bg-zinc-900/70 font-mono text-[11px] text-zinc-400">
                    <th className="px-3 py-2">コード</th>
                    <th className="px-3 py-2">ルーム名</th>
                    <th className="px-3 py-2">種別</th>
                    <th className="px-3 py-2">状態</th>
                    <th className="px-3 py-2">参加人数</th>
                    <th className="px-3 py-2">進行</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {status.rooms.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-zinc-500">
                        {isRunning
                          ? '現在稼働中のルームはありません。'
                          : 'サーバー停止中のため、稼働中のルームはありません。'}
                      </td>
                    </tr>
                  ) : (
                    status.rooms.map((r) => (
                      <tr key={r.code}>
                        <td className="px-3 py-2 font-mono font-bold text-sky-300">{r.code}</td>
                        <td className="px-3 py-2 text-zinc-200">{r.title}</td>
                        <td className="px-3 py-2 text-zinc-400">
                          {r.mode === 'quick'
                            ? 'クイック'
                            : r.isPublic
                              ? '公開部屋'
                              : '非公開部屋'}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`inline-block border px-1.5 py-0.5 text-[10px] font-semibold ${
                              r.paused
                                ? 'border-amber-600 bg-amber-950/60 text-amber-200'
                                : r.status === 'playing'
                                  ? 'border-emerald-600 bg-emerald-950/60 text-emerald-200'
                                  : r.status === 'finished'
                                    ? 'border-zinc-700 bg-zinc-900 text-zinc-300'
                                    : 'border-sky-700 bg-sky-950/60 text-sky-200'
                            }`}
                          >
                            {r.paused
                              ? '一時停止(復帰待ち)'
                              : r.status === 'playing'
                                ? `対戦中 (${r.phase})`
                                : r.status === 'finished'
                                  ? '決着'
                                  : 'キャラ選択'}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-zinc-300">
                          <span className="inline-flex items-center gap-2">
                            <span>対人 {r.fighterCount}</span>
                            {r.cpuCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-emerald-300">
                                <Bot className="h-3 w-3" />
                                {r.cpuCount}
                              </span>
                            )}
                            {r.spectatorCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 text-cyan-300">
                                <Eye className="h-3 w-3" />
                                {r.spectatorCount}
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-zinc-400">
                          R{r.round} ({r.wins[0]} - {r.wins[1]})
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
