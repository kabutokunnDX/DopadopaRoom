import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  LogOut,
  Clock,
  SlidersHorizontal,
  Eye,
  ArrowRightLeft,
  Bot,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  ARENA_META_LIST,
  DEFAULT_ROOM_SETTINGS,
  formatRoomRulesParts,
  type ArenaId,
} from '../shared/rules';
import { isPackDisabled, type ArenaBalanceConfig } from '../shared/balance';
import { CPU_DIFFICULTY_LABELS, PACKS, getTeamOf, type CpuDifficulty } from '../shared/sim';
import type { RoomInfo, RoomPlayerInfo } from '../net/client';
import { FighterArt } from './FighterArt';
import { ChatPanel } from './ChatPanel';

interface CharSelectScreenProps {
  room: RoomInfo;
  myRole: 'player' | 'spectator';
  playerIndex: number | null;
  myClientId: string | null;
  balance?: ArenaBalanceConfig;
  isAdmin?: boolean;
  noticeMsg: string | null;
  onSelectPack: (pack: number) => void;
  onToggleReady: (ready: boolean) => void;
  onSetRole?: (role: 'player' | 'spectator', team?: 0 | 1) => void;
  onAddCpu?: (slotIndex: number, pack?: number, difficulty?: CpuDifficulty) => void;
  onRemoveCpu?: (slotIndex: number) => void;
  onUpdateCpu?: (slotIndex: number, patch: { pack?: number; difficulty?: CpuDifficulty }) => void;
  onStartMatch?: () => void;
  onOpenRoomSettings?: () => void;
  onChangeArena?: (arenaId: ArenaId) => void;
  onSendChat: (text: string) => void;
  onLeaveRoom: () => void;
}

export const CharSelectScreen: React.FC<CharSelectScreenProps> = ({
  room,
  myRole,
  playerIndex,
  myClientId,
  balance,
  isAdmin = false,
  noticeMsg,
  onSelectPack,
  onToggleReady,
  onSetRole,
  onAddCpu,
  onRemoveCpu,
  onUpdateCpu,
  onStartMatch,
  onOpenRoomSettings,
  onChangeArena,
  onSendChat,
  onLeaveRoom,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!room.selectDeadline) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const rem = Math.max(0, Math.ceil((room.selectDeadline! - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    update();
    const id = setInterval(update, 300);
    return () => clearInterval(id);
  }, [room.selectDeadline]);

  const ts: 1 | 2 = room.rules?.teamSize === 2 ? 2 : 1;
  const fighters = room.players.filter(
    (p): p is RoomPlayerInfo & { playerIndex: number } =>
      p.role === 'player' && typeof p.playerIndex === 'number'
  );
  const cpus = room.cpus ?? [];
  const spectators = room.players.filter((p) => p.role === 'spectator');
  const team0Slots = ts === 2 ? [0, 1] : [0];
  const team1Slots = ts === 2 ? [2, 3] : [1];
  const team0Fighters = fighters.filter((p) => getTeamOf(p.playerIndex, ts) === 0);
  const team1Fighters = fighters.filter((p) => getTeamOf(p.playerIndex, ts) === 1);
  const team0Cpus = cpus.filter((c) => getTeamOf(c.playerIndex, ts) === 0);
  const team1Cpus = cpus.filter((c) => getTeamOf(c.playerIndex, ts) === 1);
  const team0Count = team0Fighters.length + team0Cpus.length;
  const team1Count = team1Fighters.length + team1Cpus.length;

  const isHost =
    room.mode === 'private' &&
    (room.hostId ? room.hostId === myClientId : myRole === 'player' && playerIndex === 0);

  const me =
    fighters.find((p) => p.id === myClientId) ??
    (myRole === 'player' && playerIndex !== null
      ? fighters.find((p) => p.playerIndex === playerIndex)
      : undefined);

  const myTeam: 0 | 1 | null =
    myRole === 'player' && playerIndex !== null ? getTeamOf(playerIndex, ts) : null;
  const myPack = me?.pack ?? 0;
  const isReady = me?.ready ?? false;
  const canStart = team0Count >= 1 && team1Count >= 1;
  const team0HasRoom = team0Count < ts;
  const team1HasRoom = team1Count < ts;
  const visiblePacks = isAdmin
    ? PACKS
    : PACKS.filter((pk) => !isPackDisabled(balance, pk.id));
  const allowedPackIds = visiblePacks.length > 0 ? visiblePacks.map((pk) => pk.id) : [0];

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyInviteLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}?room=${room.code}#/play/brawl-arena-online`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const renderSlotCard = (slotIdx: number, team: 0 | 1) => {
    const member = fighters.find((p) => p.playerIndex === slotIdx);
    const cpu = !member ? cpus.find((c) => c.playerIndex === slotIdx) : undefined;
    const isMe = member ? member.id === myClientId || (myRole === 'player' && slotIdx === playerIndex) : false;
    const teamColor = team === 0 ? 'text-sky-400' : 'text-rose-400';

    if (!member && !cpu) {
      return (
        <div
          key={slotIdx}
          className="rounded-lg bg-[#0B0F17]/80 border border-dashed border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-500"
        >
          <span>スロット P{slotIdx + 1} · 空き枠</span>
          {isHost && onAddCpu ? (
            <button
              type="button"
              onClick={() => onAddCpu(slotIdx, allowedPackIds[slotIdx % allowedPackIds.length], 'normal')}
              className="px-2.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-[11px] font-bold text-emerald-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              <span>CPU追加</span>
            </button>
          ) : (
            <span>待機中...</span>
          )}
        </div>
      );
    }

    if (cpu) {
      const cpuPack = PACKS[cpu.pack] ?? PACKS[0];
      return (
        <div
          key={slotIdx}
          className="rounded-lg bg-[#0B0F17] border border-emerald-700/50 px-3 py-2 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <FighterArt packId={cpu.pack} size={40} />
              <div className="min-w-0">
                <div className={`text-[10px] font-bold flex items-center gap-1 ${teamColor}`}>
                  <Bot className="w-3 h-3 text-emerald-400" />
                  <span>P{slotIdx + 1} · CPU（{CPU_DIFFICULTY_LABELS[cpu.difficulty]}）</span>
                </div>
                <div className="text-xs font-extrabold text-white truncate">
                  CPU {slotIdx + 1}（{cpuPack.title}）
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {cpuPack.n} · {cpuPack.role}
                </div>
              </div>
            </div>
            {isHost && onRemoveCpu ? (
              <button
                type="button"
                onClick={() => onRemoveCpu(slotIdx)}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-950/70 border border-slate-700 hover:border-rose-600/60 text-[11px] font-bold text-slate-300 hover:text-rose-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                外す
              </button>
            ) : (
              <div className="text-[11px] font-bold text-emerald-400 whitespace-nowrap shrink-0">
                CPU待機
              </div>
            )}
          </div>
          {isHost && onUpdateCpu && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  const curIdx = allowedPackIds.indexOf(cpu.pack);
                  const nextPack = allowedPackIds[(curIdx + 1) % allowedPackIds.length];
                  onUpdateCpu(slotIdx, { pack: nextPack });
                }}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-sky-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                <span>キャラ切替</span>
              </button>
              <div className="flex items-center gap-1">
                {(['easy', 'normal', 'hard'] as const).map((diff) => {
                  const active = cpu.difficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => onUpdateCpu(slotIdx, { difficulty: diff })}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        active
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {CPU_DIFFICULTY_LABELS[diff]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    if (!member) return null;

    const isMemberHost = room.mode === 'private' && (room.hostId ? member.id === room.hostId : slotIdx === 0);

    return (
      <div
        key={slotIdx}
        className={`rounded-lg bg-[#0B0F17] border px-3 py-2 flex items-center justify-between gap-2.5 ${
          isMe
            ? team === 0
              ? 'border-sky-400/70'
              : 'border-rose-400/70'
            : 'border-slate-800'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <FighterArt packId={member.pack} size={40} />
          <div className="min-w-0">
            <div className={`text-[10px] font-bold ${teamColor}`}>
              P{slotIdx + 1}
              {isMe ? '（あなた）' : ''}
              {isMemberHost ? ' · ホスト' : ''}
            </div>
            <div className="text-xs font-extrabold text-white truncate">{member.name}</div>
            <div className="text-[10px] text-slate-400 truncate">
              {PACKS[member.pack]?.title} · {PACKS[member.pack]?.role}
            </div>
          </div>
        </div>
        <div
          className={`text-[11px] font-bold whitespace-nowrap shrink-0 ${
            member.ready ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          {member.ready ? '準備完了' : '選択中'}
        </div>
      </div>
    );
  };

  return (
    <div className="overlay-scroll h-full w-full overflow-y-auto bg-[#0B0F17] text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-4 border-b border-slate-800/80 shrink-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-w-0">
          <h1 className="text-lg sm:text-xl font-extrabold text-white truncate max-w-[260px] sm:max-w-md">
            {room.title || (room.mode === 'quick' ? 'クイックマッチ' : 'ルーム')}
          </h1>
          <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-num whitespace-nowrap">
            <span>{room.mode === 'quick' ? 'クイックマッチ' : room.isPublic ? '公開ルーム' : '非公開ルーム'}</span>
            <span aria-hidden="true">·</span>
            <span>
              コード: <strong className="text-sky-400 text-sm tracking-wider">{room.code}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {secondsLeft !== null && (
            <div className="flex items-center gap-1.5 text-sm font-mono-num font-bold text-amber-400 mr-2">
              <Clock className="w-4 h-4" />
              <span>{secondsLeft}s</span>
            </div>
          )}
          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-3.5 py-2 rounded-lg bg-[#151C28] hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>退出</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 flex flex-col gap-4">
          {noticeMsg && (
            <div className="px-4 py-2.5 rounded-lg bg-amber-950/60 border border-amber-700/60 text-amber-200 text-xs font-medium">
              {noticeMsg}
            </div>
          )}

          {room.mode === 'private' && (
            <div className="bg-[#131A26] border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-300">
                {canStart
                  ? `メンバー揃い済み（${fighters.length + cpus.length}/${ts * 2}枠）。各チーム1体以上で開始できます（観戦CPU戦も可）。`
                  : '招待コードを共有するか、空き枠にCPUを追加してください（観戦に回ってCPU vs CPUも可能です）。'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={copyCode}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'コピー済み' : `コード ${room.code}`}</span>
                </button>
                <button
                  type="button"
                  onClick={copyInviteLink}
                  className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs font-semibold text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'URLコピー済み' : '招待URL'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="bg-[#131A26] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold text-slate-500">対戦ルール</div>
              <div className="text-xs font-semibold text-slate-200">
                {formatRoomRulesParts(room.rules ?? DEFAULT_ROOM_SETTINGS).join(' · ')}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onChangeArena && (
                <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0F17] border border-slate-800">
                  {ARENA_META_LIST.map((arena) => {
                    const active = (room.rules?.arenaId ?? 'arenaA') === arena.id;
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
              )}
              {onOpenRoomSettings && (
                <button
                  type="button"
                  onClick={onOpenRoomSettings}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-slate-700 text-xs font-bold text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>ルール変更</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="bg-[#131A26] border border-sky-500/40 rounded-xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-sky-300">
                  青チーム · 左スタート ({team0Count}/{ts})
                </div>
                {room.mode === 'private' && onSetRole && myTeam !== 0 && (
                  <button
                    type="button"
                    disabled={!team0HasRoom}
                    onClick={() => onSetRole('player', 0)}
                    className="px-2.5 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-sky-500/40 text-[11px] font-bold text-sky-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>{team0HasRoom ? '青に入る' : '満員'}</span>
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2">
                {team0Slots.map((slot) => renderSlotCard(slot, 0))}
              </div>
            </div>

            <div className="bg-[#131A26] border border-rose-500/40 rounded-xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-rose-300">
                  赤チーム · 右スタート ({team1Count}/{ts})
                </div>
                {room.mode === 'private' && onSetRole && myTeam !== 1 && (
                  <button
                    type="button"
                    disabled={!team1HasRoom}
                    onClick={() => onSetRole('player', 1)}
                    className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-rose-500/40 text-[11px] font-bold text-rose-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                    <span>{team1HasRoom ? '赤に入る' : '満員'}</span>
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-2">
                {team1Slots.map((slot) => renderSlotCard(slot, 1))}
              </div>
            </div>
          </div>

          {room.mode === 'private' && (
            <div className="bg-[#131A26] border border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-slate-300">
                  観戦メンバー ({spectators.length}人):
                </span>
                {spectators.length === 0 ? (
                  <span className="text-xs text-slate-500">なし</span>
                ) : (
                  <span className="text-xs text-slate-200 truncate">
                    {spectators
                      .map((s) => `${s.name}${s.id === myClientId ? '(あなた)' : ''}`)
                      .join('、')}
                  </span>
                )}
              </div>
              {onSetRole && myRole === 'player' && (
                <button
                  type="button"
                  onClick={() => onSetRole('spectator')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0F17] hover:bg-slate-800 border border-emerald-500/40 text-xs font-bold text-emerald-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>観戦に回る</span>
                </button>
              )}
            </div>
          )}

          {myRole === 'spectator' && (
            <div className="px-4 py-2.5 rounded-lg bg-emerald-950/50 border border-emerald-700/50 text-emerald-200 text-xs font-medium flex items-center gap-2">
              <Eye className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>現在「観戦モード」です。上のチームボタンから空き枠に入ると参戦できます。</span>
            </div>
          )}

          {(() => {
            const activePack =
              visiblePacks.find((pk) => pk.id === myPack) ??
              (isAdmin ? PACKS[myPack] : undefined) ??
              visiblePacks[0] ??
              PACKS[0];
            const activeDisabled = isPackDisabled(balance, activePack.id);
            const disabled = myRole === 'spectator' || isReady;
            return (
              <div className="bg-[#131A26] border border-slate-800 rounded-xl p-3 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    キャラ選択（{visiblePacks.length}体）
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
                    const active = myRole === 'player' && myPack === pk.id;
                    const pkDisabled = isPackDisabled(balance, pk.id);
                    return (
                      <button
                        key={pk.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => onSelectPack(pk.id)}
                        className={`relative rounded-lg px-2 py-2 border transition-colors flex flex-col items-center text-center gap-1 min-w-0 ${
                          active
                            ? pkDisabled
                              ? 'bg-[#291F0F] border-amber-400 shadow-[0_0_0_1px_rgba(251,191,36,0.35)]'
                              : 'bg-[#1A2436] border-sky-400 shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
                            : pkDisabled
                              ? 'bg-[#17120A] border-amber-700/60 hover:border-amber-500'
                              : 'bg-[#0B0F17] border-slate-800 hover:border-slate-600'
                        } ${disabled ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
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
                        <div className="text-[11px] text-rose-300 truncate">
                          <strong>パッシブ:</strong> {activePack.passive}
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

          <div className="sticky bottom-2 z-20 flex items-center justify-center rounded-xl bg-[#0B0F17]/95 border border-slate-800/90 px-3 py-2.5 backdrop-blur-sm shadow-lg">
            {myRole === 'spectator' ? (
              fighters.length === 0 && isHost && onStartMatch ? (
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartMatch}
                  className="w-full sm:w-auto min-w-[260px] py-3 px-8 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Eye className="w-5 h-5" />
                  <span>
                    {canStart
                      ? 'CPU vs CPU を開始（観戦）'
                      : '各チームにCPUを1体以上追加してください'}
                  </span>
                </button>
              ) : (
                <div className="px-5 py-2.5 rounded-xl bg-[#131A26] border border-emerald-500/40 text-xs sm:text-sm font-bold text-emerald-300 flex items-center gap-2">
                  <Eye className="w-4 h-4" />
                  <span>
                    {fighters.length === 0
                      ? 'CPU vs CPU 観戦待機中（ホストが開始すると始まります）'
                      : '観戦待機中（参戦者が準備完了すると俯瞰観戦へ切り替わります）'}
                  </span>
                </div>
              )
            ) : (
              <button
                type="button"
                disabled={!canStart}
                onClick={() => onToggleReady(!isReady)}
                className={`w-full sm:w-auto min-w-[260px] py-3 px-8 rounded-xl font-extrabold text-sm sm:text-base transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isReady
                    ? 'bg-slate-700 hover:bg-slate-600 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {!canStart
                  ? '相手チームの入室またはCPU追加待ち'
                  : isReady
                    ? '準備完了を解除する'
                    : '準備完了（バトル開始）'}
              </button>
            )}
          </div>
        </section>

        <section className="lg:col-span-5 h-full">
          <ChatPanel
            title="ルームチャット（リアルタイム）"
            messages={room.chat ?? []}
            myClientId={myClientId}
            placeholder="部屋のメンバーにメッセージを送る..."
            quickPhrases={['よろしくお願いします！', '準備OK！', 'もうちょっと待って！', 'ナイス！']}
            onSend={onSendChat}
          />
        </section>
      </main>
    </div>
  );
};
