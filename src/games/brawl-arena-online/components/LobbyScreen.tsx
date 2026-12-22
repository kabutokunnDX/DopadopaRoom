import React, { useState } from 'react';
import {
  Swords,
  Users,
  KeyRound,
  Bot,
  Volume2,
  VolumeX,
  ArrowRight,
  ArrowLeft,
  Loader2,
  X,
  Sliders,
  SlidersHorizontal,
  DoorOpen,
  Eye,
  Brain,
} from 'lucide-react';
import {
  ARENA_META_LIST,
  formatRoomRulesParts,
  type ArenaId,
  type ArenaRoomSettings,
} from '../shared/rules';
import { isPackDisabled, type ArenaBalanceConfig } from '../shared/balance';
import { CPU_DIFFICULTY_LABELS, PACKS, type CpuDifficulty } from '../shared/sim';
import type { ChatMessage, LobbyStats, PublicRoomSummary } from '../net/client';
import { FighterArt } from './FighterArt';
import { ChatPanel } from './ChatPanel';

interface LobbyScreenProps {
  playerName: string;
  onChangeName: (name: string) => void;
  selectedPack: number;
  onSelectPack: (pack: number) => void;
  balance?: ArenaBalanceConfig;
  isAdmin?: boolean;
  stats: LobbyStats;
  publicRooms: PublicRoomSummary[];
  lobbyChat: ChatMessage[];
  myClientId: string | null;
  connected: boolean;
  rtt: number | null;
  isQueueing: boolean;
  errorMsg: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onOpenControlsSettings: () => void;
  roomSettings: ArenaRoomSettings;
  onOpenRoomSettings: () => void;
  onChangeTeamSize?: (teamSize: 1 | 2) => void;
  onChangeArena?: (arenaId: ArenaId) => void;
  cpuDifficulty?: CpuDifficulty;
  onChangeCpuDifficulty?: (difficulty: CpuDifficulty) => void;
  onJoinQueue: () => void;
  onLeaveQueue: () => void;
  onCreateRoom: (roomName: string, isPublic: boolean) => void;
  onJoinRoom: (code: string, asSpectator?: boolean) => void;
  onSendLobbyChat: (text: string) => void;
  onStartCpu: () => void;
  onOpenAiLab?: () => void;
  onReconnect?: () => void;
  onExitRoomHub?: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  playerName,
  onChangeName,
  selectedPack,
  onSelectPack,
  balance,
  isAdmin = false,
  stats,
  publicRooms,
  lobbyChat,
  myClientId,
  connected,
  rtt,
  isQueueing,
  errorMsg,
  muted,
  onToggleMute,
  onOpenControlsSettings,
  roomSettings,
  onOpenRoomSettings,
  onChangeTeamSize,
  onChangeArena,
  cpuDifficulty = 'normal',
  onChangeCpuDifficulty,
  onJoinQueue,
  onLeaveQueue,
  onCreateRoom,
  onJoinRoom,
  onSendLobbyChat,
  onStartCpu,
  onOpenAiLab,
  onReconnect,
  onExitRoomHub,
}) => {
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [roomNameInput, setRoomNameInput] = useState('');
  const [isPublicRoom, setIsPublicRoom] = useState(true);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCodeInput.trim()) return;
    onJoinRoom(roomCodeInput.trim().toUpperCase());
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom(roomNameInput.trim(), isPublicRoom);
  };

  return (
    <div className="overlay-scroll h-full w-full overflow-y-auto bg-[#0B0F17] text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4 border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {onExitRoomHub && (
            <button
              type="button"
              onClick={onExitRoomHub}
              className="px-2.5 py-1.5 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700/80 text-slate-300 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">DopadopaRoomへ戻る</span>
              <span className="sm:hidden">戻る</span>
            </button>
          )}
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap truncate">
              Brawl Arena Online
            </span>
            <span className="text-xs font-mono-num font-bold text-slate-400 shrink-0">
              v1.5
            </span>
          </div>
        </div>

        <div className="hidden lg:flex items-center gap-3 text-xs text-slate-400 font-mono-num">
          <span>{connected ? `オンライン接続済み (${stats.online}人)` : 'サーバー接続中...'}</span>
          {!connected && onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[11px] font-semibold text-sky-300 cursor-pointer"
            >
              再接続
            </button>
          )}
          <span aria-hidden="true">·</span>
          <span>待機列 {stats.queue}人</span>
          <span aria-hidden="true">·</span>
          <span>ルーム {publicRooms.length}件</span>
          {rtt !== null && connected && (
            <>
              <span aria-hidden="true">·</span>
              <span>応答 {rtt}ms</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenControlsSettings}
            className="px-3 py-2 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sliders className="w-4 h-4 text-amber-400" />
            <span>操作設定</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="px-3 py-2 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700/80 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label={muted ? 'サウンドをオンにする' : 'サウンドをミュートにする'}
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
            <span>{muted ? '消音' : '音声ON'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-5 flex flex-col gap-4">
          <div className="bg-[#131A26] border border-slate-800 rounded-xl p-5 flex flex-col gap-4">
            <div>
              <h1 className="text-2xl font-extrabold text-white tracking-tight">リアルタイム対戦</h1>
              <p className="text-sm text-slate-400 mt-1">
                1vs1 / 2vs2 チーム対戦 · 俯瞰観戦モード対応
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="player-name" className="text-xs font-semibold text-slate-300">
                プレイヤー名
              </label>
              <input
                id="player-name"
                type="text"
                maxLength={14}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="ファイター"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0B0F17] border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>

            {errorMsg && (
              <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-rose-200 text-xs font-medium flex items-center justify-between gap-2">
                <span>{errorMsg}</span>
                {!connected && onReconnect && (
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="px-2.5 py-1 rounded bg-rose-900/70 hover:bg-rose-800 border border-rose-500/50 text-[11px] font-bold text-white shrink-0 cursor-pointer"
                  >
                    再接続
                  </button>
                )}
              </div>
            )}

            {!isQueueing ? (
              <button
                type="button"
                disabled={!connected}
                onClick={onJoinQueue}
                className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-extrabold text-base flex items-center justify-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Swords className="w-5 h-5" />
                <span>クイックマッチ（自動対戦）</span>
              </button>
            ) : (
              <div className="w-full p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 text-amber-400 animate-spin shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-amber-200">対戦相手を探しています...</div>
                    <div className="text-xs text-slate-400">待機列: {stats.queue}人</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLeaveQueue}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>中止</span>
                </button>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="pt-3 border-t border-slate-800/80 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200">新しい部屋を作る</span>
                <div className="flex items-center gap-1.5">
                  {onChangeTeamSize && (
                    <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                      <button
                        type="button"
                        onClick={() => onChangeTeamSize(1)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold font-mono-num cursor-pointer transition-colors ${
                          roomSettings.teamSize === 1
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        1vs1
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeTeamSize(2)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold font-mono-num cursor-pointer transition-colors ${
                          roomSettings.teamSize === 2
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        2vs2
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                    <button
                      type="button"
                      onClick={() => setIsPublicRoom(true)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        isPublicRoom ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      公開
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPublicRoom(false)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                        !isPublicRoom ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      非公開
                    </button>
                  </div>
                </div>
              </div>
              {onChangeArena && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">ステージ</span>
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800 flex-1">
                    {ARENA_META_LIST.map((arena) => {
                      const active = (roomSettings.arenaId ?? 'arenaA') === arena.id;
                      return (
                        <button
                          key={arena.id}
                          type="button"
                          onClick={() => onChangeArena(arena.id)}
                          className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {arena.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-slate-500">部屋作成・CPU戦ルール</div>
                  <div className="text-[11px] text-slate-200 font-medium truncate">
                    {formatRoomRulesParts(roomSettings).join(' · ')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenRoomSettings}
                  className="px-2.5 py-1.5 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>ルール設定</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={roomNameInput}
                  onChange={(e) => setRoomNameInput(e.target.value)}
                  placeholder={`${playerName || 'ファイター'}の部屋`}
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!connected || isQueueing}
                  className="px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Users className="w-4 h-4" />
                  <span>部屋作成</span>
                </button>
              </div>
            </form>

            <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={8}
                  value={roomCodeInput}
                  onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                  placeholder="コードで入室（例: ABCDE）"
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#0B0F17] border border-slate-700 text-xs font-mono-num uppercase text-white placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
              </div>
              <button
                type="submit"
                disabled={!connected || isQueueing || roomCodeInput.trim().length < 4}
                className="px-3 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>参加</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!connected || isQueueing || roomCodeInput.trim().length < 4}
                onClick={() => {
                  if (!roomCodeInput.trim()) return;
                  onJoinRoom(roomCodeInput.trim().toUpperCase(), true);
                }}
                className="px-3 py-2 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 disabled:opacity-45 text-emerald-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>観戦</span>
              </button>
            </form>

            <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
              {onChangeCpuDifficulty && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">CPU強さ</span>
                  <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                    {(['easy', 'normal', 'hard'] as CpuDifficulty[]).map((diff) => {
                      const active = cpuDifficulty === diff;
                      const activeCls =
                        diff === 'easy'
                          ? 'bg-emerald-500 text-slate-950'
                          : diff === 'hard'
                            ? 'bg-rose-500 text-white'
                            : 'bg-sky-500 text-slate-950';
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => onChangeCpuDifficulty(diff)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                            active ? activeCls : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {CPU_DIFFICULTY_LABELS[diff]}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <button
                type="button"
                disabled={isQueueing}
                onClick={onStartCpu}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1C2434] hover:bg-slate-700/80 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Bot className="w-4 h-4 text-emerald-400" />
                <span>
                  CPUと練習マッチ（{roomSettings.teamSize === 2 ? '2vs2・' : ''}{CPU_DIFFICULTY_LABELS[cpuDifficulty]}）
                </span>
              </button>
              {onOpenAiLab && (
                <button
                  type="button"
                  disabled={isQueueing}
                  onClick={onOpenAiLab}
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-950/50 hover:bg-emerald-900/50 border border-emerald-600/50 text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Brain className="w-4 h-4 text-emerald-400" />
                  <span>AI進化学習ラボ（自己対戦・育成）</span>
                </button>
              )}
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 flex flex-col gap-4">
          {(() => {
            const visiblePacks = isAdmin
              ? PACKS
              : PACKS.filter((pk) => !isPackDisabled(balance, pk.id));
            const fallbackPack = visiblePacks[0] ?? PACKS[0];
            const activePack =
              visiblePacks.find((pk) => pk.id === selectedPack) ?? fallbackPack;
            const activeDisabled = isPackDisabled(balance, activePack.id);
            return (
              <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    使用キャラ選択（{visiblePacks.length}体）
                  </span>
                  <span className="text-[11px] text-slate-400 truncate">
                    選択中: <strong className="text-sky-300">{activePack.title}</strong>（{activePack.n}）
                    {activeDisabled && isAdmin ? (
                      <span className="ml-1.5 text-amber-400 font-bold">[非公開・実験]</span>
                    ) : null}
                  </span>
                </div>

                <div className="overlay-scroll grid grid-cols-3 sm:grid-cols-5 gap-1.5 max-h-[184px] overflow-y-auto pr-0.5">
                  {visiblePacks.map((pk) => {
                    const active = activePack.id === pk.id;
                    const pkDisabled = isPackDisabled(balance, pk.id);
                    return (
                      <button
                        key={pk.id}
                        type="button"
                        onClick={() => onSelectPack(pk.id)}
                        className={`relative rounded-lg px-2 py-2 border transition-colors cursor-pointer flex flex-col items-center text-center gap-1 min-w-0 ${
                          active
                            ? pkDisabled
                              ? 'bg-[#291F0F] border-amber-400 shadow-[0_0_0_1px_rgba(251,191,36,0.35)]'
                              : 'bg-[#1A2436] border-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
                            : pkDisabled
                              ? 'bg-[#17120A] border-amber-700/60 hover:border-amber-500'
                              : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        {pkDisabled && isAdmin && (
                          <span className="absolute top-1 right-1 rounded bg-amber-500/20 border border-amber-400/60 px-1 py-0 text-[9px] font-bold text-amber-300 leading-tight">
                            非公開
                          </span>
                        )}
                        <FighterArt packId={pk.id} size={34} />
                        <div className="w-full min-w-0">
                          <div className="text-xs font-extrabold text-white truncate">
                            {pk.title}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">{pk.role}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-1.5">
                  <div className="flex items-center gap-2.5">
                    <FighterArt packId={activePack.id} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-xs font-extrabold text-white">
                          {activePack.title}
                        </span>
                        <span className="text-[11px] text-slate-300">{activePack.n}</span>
                        <span className="text-[10px] text-slate-500">· {activePack.role}</span>
                        {activeDisabled && isAdmin && (
                          <span className="text-[10px] font-bold text-amber-300">
                            （一般非表示・管理者実験用）
                          </span>
                        )}
                      </div>
                      {activePack.passive && (
                        <div className="text-[11px] text-amber-300/95 truncate">
                          <strong>P</strong> {activePack.passive}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-1 text-[11px] text-slate-300 leading-snug">
                    <div>
                      <strong className="text-sky-400">S1 {activePack.s1.n}:</strong>{' '}
                      <span className="text-slate-400">{activePack.s1.d}</span>
                    </div>
                    <div>
                      <strong className="text-emerald-400">S2 {activePack.s2.n}:</strong>{' '}
                      <span className="text-slate-400">{activePack.s2.d}</span>
                    </div>
                    <div>
                      <strong className="text-amber-400">ULT {activePack.u.n}:</strong>{' '}
                      <span className="text-slate-400">{activePack.u.d}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
            <div className="bg-[#131A26] border border-slate-800 rounded-xl flex flex-col overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200">公開ルーム一覧</span>
                <span className="text-[11px] font-mono-num text-slate-400">{publicRooms.length}部屋</span>
              </div>
              <div className="overlay-scroll p-3 flex-1 overflow-y-auto min-h-[210px] max-h-[300px] space-y-2">
                {publicRooms.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-8 text-xs text-slate-500 gap-1.5">
                    <DoorOpen className="w-6 h-6 text-slate-600" />
                    <span>現在公開中の部屋はありません</span>
                    <span>「部屋作成」からいつでも作れます</span>
                  </div>
                ) : (
                  publicRooms.map((r) => {
                    const maxFighters = r.maxFighters ?? (r.rules?.teamSize === 2 ? 4 : 2);
                    const fighterCount = r.fighterCount ?? r.count;
                    const spectatorCount = r.spectatorCount ?? 0;
                    const joinable = fighterCount < maxFighters && r.status === 'select';
                    return (
                      <div
                        key={r.code}
                        className="p-2.5 rounded-lg bg-[#0B0F17] border border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{r.title}</div>
                          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5 font-mono-num">
                            <span>{r.hostName}</span>
                            <span aria-hidden="true">·</span>
                            <span>{r.code}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {fighterCount}/{maxFighters}人
                            </span>
                            {spectatorCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-emerald-400">観戦{spectatorCount}</span>
                              </>
                            )}
                          </div>
                          {r.rules && (
                            <div className="text-[10px] text-slate-500 truncate mt-0.5">
                              {formatRoomRulesParts(r.rules).join(' · ')}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!connected || isQueueing || !joinable}
                            onClick={() => onJoinRoom(r.code, false)}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            {r.status === 'playing'
                              ? '対戦中'
                              : fighterCount >= maxFighters
                                ? '満員'
                                : '入室'}
                          </button>
                          <button
                            type="button"
                            disabled={!connected || isQueueing}
                            onClick={() => onJoinRoom(r.code, true)}
                            title="俯瞰視点で観戦する"
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 disabled:opacity-45 text-emerald-200 text-xs font-bold whitespace-nowrap cursor-pointer flex items-center gap-1"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>観戦</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <ChatPanel
              title="ロビーチャット（リアルタイム）"
              messages={lobbyChat}
              myClientId={myClientId}
              disabled={!connected}
              placeholder="ロビーのみんなに話しかける..."
              quickPhrases={['誰か対戦しよう！', '部屋立てました！', 'よろしく！']}
              onSend={onSendLobbyChat}
            />
          </div>
        </section>
      </main>
    </div>
  );
};
