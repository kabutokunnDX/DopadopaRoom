import { useCallback, useEffect, useRef, useState } from 'react';
import { X, Copy, Check, Wifi, Loader2, Link2, Settings2 } from 'lucide-react';
import { OnlineMatch, validateWsUrl } from '../game/net';
import {
  getSavedFpsServerOverride,
  resolveFpsDefaultWsUrl,
  resolveFpsWsUrl,
  saveFpsServerOverride,
} from '../../../lib/fpsEndpoint';

interface OnlineModalProps {
  open: boolean;
  defaultRoundsToWin: number;
  autoJoinRoomCode?: string | null;
  onAutoJoinConsumed?: () => void;
  onClose: () => void;
  onMatched: (session: OnlineMatch) => void;
  onOpponentLeft: (reason: string) => void;
  onRematchStatus: (ready: number[]) => void;
}

export function OnlineModal({
  open,
  defaultRoundsToWin,
  autoJoinRoomCode,
  onAutoJoinConsumed,
  onClose,
  onMatched,
  onOpponentLeft,
  onRematchStatus,
}: OnlineModalProps) {
  const [serverOverride, setServerOverride] = useState<string>(() => getSavedFpsServerOverride());
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [roomInput, setRoomInput] = useState('');
  const [roundsToWin, setRoundsToWin] = useState<number>(defaultRoundsToWin);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'waiting'>('idle');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef<OnlineMatch | null>(null);
  const matchedHandedOffRef = useRef(false);
  const autoJoinedRef = useRef<string | null>(null);

  useEffect(() => {
    setRoundsToWin(defaultRoundsToWin);
  }, [defaultRoundsToWin]);

  const cleanupPending = useCallback(() => {
    if (pendingRef.current && !matchedHandedOffRef.current) {
      pendingRef.current.dispose();
    }
    pendingRef.current = null;
    matchedHandedOffRef.current = false;
  }, []);

  const connect = useCallback(
    (mode: 'create' | 'join' | 'quickMatch', overrideCode?: string) => {
      setError(null);
      const custom = serverOverride.trim();
      const targetUrl = custom ? validateWsUrl(custom) : resolveFpsWsUrl();
      if (!targetUrl) {
        setError('有効な WebSocket URL（ws:// または wss://）を入力してください。');
        return;
      }
      const code = (overrideCode ?? roomInput).trim().toUpperCase();
      if (mode === 'join' && !/^[A-Z0-9]{4,8}$/.test(code)) {
        setError('ルームコード（英数字4〜8桁）を入力してください。');
        return;
      }
      saveFpsServerOverride(custom);

      cleanupPending();
      setStatus('connecting');
      setRoomCode(null);

      const session = new OnlineMatch(targetUrl, {
        onWaiting: (createdCode) => {
          setRoomCode(createdCode);
          setStatus('waiting');
        },
        onMatched: (matchedSession) => {
          matchedHandedOffRef.current = true;
          pendingRef.current = null;
          setStatus('idle');
          setRoomCode(null);
          onMatched(matchedSession);
        },
        onOpponentLeft,
        onRematchStatus,
        onError: (msg) => {
          setError(msg);
          setStatus('idle');
          setRoomCode(null);
          cleanupPending();
        },
      });
      pendingRef.current = session;

      if (mode === 'create') session.createRoom(roundsToWin);
      else if (mode === 'join') session.joinRoom(code);
      else session.quickMatch(roundsToWin);
    },
    [cleanupPending, onMatched, onOpponentLeft, onRematchStatus, roomInput, roundsToWin, serverOverride],
  );

  useEffect(() => {
    if (!open) {
      cleanupPending();
      setStatus('idle');
      setRoomCode(null);
      setError(null);
      autoJoinedRef.current = null;
    } else if (autoJoinRoomCode && autoJoinedRef.current !== autoJoinRoomCode) {
      autoJoinedRef.current = autoJoinRoomCode;
      setRoomInput(autoJoinRoomCode);
      onAutoJoinConsumed?.();
      connect('join', autoJoinRoomCode);
    }
  }, [open, autoJoinRoomCode, onAutoJoinConsumed, cleanupPending, connect]);

  useEffect(() => () => cleanupPending(), [cleanupPending]);

  if (!open) return null;

  const activeEndpoint = serverOverride.trim() || resolveFpsDefaultWsUrl();

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyInviteLink = async () => {
    if (!roomCode) return;
    try {
      const inviteUrl = `${window.location.origin}${window.location.pathname}?fpsRoom=${roomCode}#/play/fps-duel`;
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCancelWaiting = () => {
    cleanupPending();
    setStatus('idle');
    setRoomCode(null);
    setError(null);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="オンライン対戦"
      style={{ backgroundColor: 'rgba(10, 14, 13, 0.72)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded border border-[#efe3c8]/25 p-6 text-[#efe3c8] shadow-2xl"
        style={{ backgroundColor: 'rgba(24, 31, 30, 0.97)' }}
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#efe3c8]/15 pb-3">
          <h2 className="flex items-center gap-2 text-2xl font-bold tracking-wide text-[#e8a33d]">
            <Wifi className="h-5 w-5" />
            オンライン対戦
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-9 w-9 items-center justify-center rounded border border-[#efe3c8]/20 bg-[#283331] text-[#efe3c8] hover:bg-[#34423f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Waiting / Room Code View */}
        {status === 'waiting' && roomCode ? (
          <div className="flex flex-col items-center gap-4 py-4 text-center">
            <div className="flex items-center gap-2 text-sm font-bold text-[#c9bca0]">
              <Loader2 className="h-4 w-4 animate-spin text-[#e8a33d]" />
              対戦相手の参加を待っています...
            </div>
            <div className="flex items-center gap-3 rounded border border-[#e8a33d]/50 bg-[#1c2322] px-5 py-3">
              <span
                className="font-mono text-3xl font-bold tracking-[0.22em] text-[#e8a33d]"
                data-testid="online-room-code"
              >
                {roomCode}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex h-9 w-9 items-center justify-center rounded border border-[#efe3c8]/25 bg-[#283331] text-[#efe3c8] hover:bg-[#34423f]"
                aria-label="ルームコードをコピー"
              >
                {copiedCode ? <Check className="h-4 w-4 text-[#92f28a]" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyInviteLink}
              className="inline-flex items-center gap-2 rounded border border-[#e8a33d]/45 bg-[#283331] px-4 py-2 text-xs font-bold text-[#e8a33d] transition-colors hover:bg-[#34423f]"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-[#92f28a]" /> : <Link2 className="h-3.5 w-3.5" />}
              {copiedLink ? '招待リンクをコピーしました' : '招待リンクをコピー'}
            </button>
            <p className="text-xs text-[#c9bca0]/85">
              コードまたは招待リンクを相手に共有すると 1v1 対戦が始まります。
            </p>
            <button
              type="button"
              onClick={handleCancelWaiting}
              className="mt-1 min-h-[40px] rounded border border-[#efe3c8]/25 bg-[#283331] px-6 py-2 text-sm font-bold text-[#efe3c8] hover:bg-[#34423f]"
            >
              キャンセル
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Rounds selector */}
            <div className="flex items-center justify-between border-b border-[#efe3c8]/12 pb-3">
              <span className="text-sm text-[#efe3c8]">先取ラウンド数</span>
              <select
                value={roundsToWin}
                onChange={(e) => setRoundsToWin(Number(e.target.value))}
                className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
              >
                <option value={3}>3 ラウンド先取</option>
                <option value={5}>5 ラウンド先取</option>
                <option value={7}>7 ラウンド先取</option>
              </select>
            </div>

            {error && (
              <div
                className="rounded border border-[#c9432f]/60 bg-[#3a1f1c] px-3 py-2 text-xs font-bold text-[#f3a698]"
                data-testid="online-error"
              >
                {error}
              </div>
            )}

            {/* Quick match & Create */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={status === 'connecting'}
                onClick={() => connect('quickMatch')}
                className="min-h-[44px] rounded bg-[#e8a33d] px-4 py-2 text-sm font-bold text-[#181f1e] transition-colors hover:bg-[#f0b04e] disabled:opacity-60"
              >
                {status === 'connecting' ? '接続中...' : 'クイックマッチ'}
              </button>
              <button
                type="button"
                disabled={status === 'connecting'}
                onClick={() => connect('create')}
                className="min-h-[44px] rounded border border-[#efe3c8]/30 bg-[#283331] px-4 py-2 text-sm font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f] disabled:opacity-60"
              >
                ルーム作成
              </button>
            </div>

            {/* Join room */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={roomInput}
                onChange={(e) =>
                  setRoomInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))
                }
                placeholder="ルームコード (例: ABC123)"
                maxLength={8}
                className="min-w-0 flex-1 rounded border border-[#efe3c8]/25 bg-[#1b2221] px-3 py-2 font-mono text-sm tracking-widest text-[#efe3c8] uppercase placeholder:font-sans placeholder:tracking-normal placeholder:text-[#c9bca0]/40 focus:border-[#e8a33d] focus:outline-none"
              />
              <button
                type="button"
                disabled={status === 'connecting'}
                onClick={() => connect('join')}
                className="min-h-[40px] shrink-0 rounded border border-[#e8a33d]/50 bg-[#283331] px-4 py-2 text-sm font-bold text-[#e8a33d] transition-colors hover:bg-[#34423f] disabled:opacity-60"
              >
                参加
              </button>
            </div>

            {/* Collapsible custom server endpoint */}
            <div className="border-t border-[#efe3c8]/12 pt-3">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-medium text-[#c9bca0]/80 hover:text-[#efe3c8]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Settings2 className="h-3.5 w-3.5" />
                  接続先サーバー設定
                </span>
                <span className="font-mono text-[11px] opacity-75">
                  {showServerConfig ? '閉じる' : serverOverride ? 'カスタム' : '自動'}
                </span>
              </button>
              {showServerConfig && (
                <div className="mt-2.5 flex flex-col gap-2">
                  <input
                    type="url"
                    value={serverOverride}
                    onChange={(e) => setServerOverride(e.target.value)}
                    placeholder={resolveFpsDefaultWsUrl()}
                    data-testid="online-server-url"
                    className="rounded border border-[#efe3c8]/25 bg-[#1b2221] px-3 py-2 font-mono text-xs text-[#efe3c8] placeholder:text-[#c9bca0]/40 focus:border-[#e8a33d] focus:outline-none"
                  />
                  <div className="flex items-center justify-between text-[11px] text-[#c9bca0]/70">
                    <span className="truncate pr-2">現在: {activeEndpoint}</span>
                    {serverOverride && (
                      <button
                        type="button"
                        onClick={() => {
                          setServerOverride('');
                          saveFpsServerOverride('');
                        }}
                        className="shrink-0 font-bold text-[#e8a33d] hover:underline"
                      >
                        自動に戻す
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
