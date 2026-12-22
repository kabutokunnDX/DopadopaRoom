import { useEffect, useState } from 'react';
import type { GameComponentProps } from '../registry';
import { LobbyScreen } from './components/LobbyScreen';
import { CharSelectScreen } from './components/CharSelectScreen';
import { BattleView } from './components/BattleView';
import { ControlsSettingsModal } from './components/ControlsSettingsModal';
import { RoomSettingsModal } from './components/RoomSettingsModal';
import { AiLabScreen } from './components/AiLabScreen';
import type { AiBrain } from './ai/brain';
import {
  ARENA_CONTROLS_STORAGE_KEY,
  loadControlsSettings,
  saveControlsSettings,
  type ControlsLayoutSettings,
} from './game/controlsConfig';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { subscribeArenaBalance } from '../../lib/arenaBalance';
import {
  DEFAULT_ARENA_BALANCE,
  getFirstEnabledPack,
  isPackDisabled,
  sanitizeArenaBalance,
  type ArenaBalanceConfig,
} from './shared/balance';
import {
  DEFAULT_ROOM_SETTINGS,
  sanitizeRoomSettings,
  type ArenaRoomSettings,
} from './shared/rules';
import { PACKS, type CpuDifficulty } from './shared/sim';
import {
  gameNet,
  type ChatMessage,
  type LobbyStats,
  type PublicRoomSummary,
  type RoomInfo,
} from './net/client';
import { audio } from './game/audio';

type ScreenMode = 'lobby' | 'select' | 'battle_online' | 'battle_cpu' | 'ai_lab' | 'battle_ai';

export const ARENA_NAME_STORAGE_KEY = 'arena_name';
export const ARENA_ROOM_RULES_STORAGE_KEY = 'arena_room_rules';
export const ARENA_CPU_DIFFICULTY_STORAGE_KEY = 'arena_cpu_difficulty';
const BOOTSTRAPPED_ADMIN_EMAIL = 'danieru.hakka@gmail.com';

function loadCpuDifficulty(): CpuDifficulty {
  try {
    const raw = localStorage.getItem(ARENA_CPU_DIFFICULTY_STORAGE_KEY);
    if (raw === 'easy' || raw === 'normal' || raw === 'hard') return raw;
    return 'normal';
  } catch {
    return 'normal';
  }
}

function saveCpuDifficulty(diff: CpuDifficulty): void {
  try {
    localStorage.setItem(ARENA_CPU_DIFFICULTY_STORAGE_KEY, diff);
  } catch {
    // ignore storage errors
  }
}

function loadRoomSettings(): ArenaRoomSettings {
  try {
    const raw = localStorage.getItem(ARENA_ROOM_RULES_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ROOM_SETTINGS };
    return sanitizeRoomSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_ROOM_SETTINGS };
  }
}

function saveRoomSettings(rules: ArenaRoomSettings): void {
  try {
    localStorage.setItem(ARENA_ROOM_RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // ignore storage errors
  }
}

export function loadBrawlArenaRecordSummary(): string | null {
  try {
    const savedName = localStorage.getItem(ARENA_NAME_STORAGE_KEY)?.trim();
    const hasCustomControls = Boolean(localStorage.getItem(ARENA_CONTROLS_STORAGE_KEY));
    if (savedName && hasCustomControls) {
      return `プレイヤー名 ${savedName} · 操作配置 保存済み`;
    }
    if (savedName) {
      return `プレイヤー名 ${savedName}`;
    }
    if (hasCustomControls) {
      return '操作レイアウト 保存済み';
    }
    return null;
  } catch {
    return null;
  }
}

export default function BrawlArenaGame({ onExit }: GameComponentProps) {
  const [screen, setScreen] = useState<ScreenMode>('lobby');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(ARENA_NAME_STORAGE_KEY) || 'ファイター';
    } catch {
      return 'ファイター';
    }
  });
  const [selectedPack, setSelectedPack] = useState<number>(0);
  const [connected, setConnected] = useState<boolean>(false);
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [rtt, setRtt] = useState<number | null>(null);
  const [stats, setStats] = useState<LobbyStats>({ online: 1, queue: 0, rooms: 0 });
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [lobbyChat, setLobbyChat] = useState<ChatMessage[]>([]);
  const [isQueueing, setIsQueueing] = useState<boolean>(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [myRole, setMyRole] = useState<'player' | 'spectator'>('player');
  const [playerIndex, setPlayerIndex] = useState<number | null>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [muted, setMuted] = useState<boolean>(() => audio.isMuted());
  const [cpuPacks, setCpuPacks] = useState<number[]>([0, 1]);
  const [cpuDifficulty, setCpuDifficulty] = useState<CpuDifficulty>(() => loadCpuDifficulty());
  const [controlsSettings, setControlsSettings] = useState<ControlsLayoutSettings>(() =>
    loadControlsSettings()
  );
  const [controlsOpen, setControlsOpen] = useState<boolean>(false);
  const [roomSettings, setRoomSettings] = useState<ArenaRoomSettings>(() => loadRoomSettings());
  const [roomSettingsMode, setRoomSettingsMode] = useState<'lobby' | 'host' | null>(null);
  const [balance, setBalance] = useState<ArenaBalanceConfig>(() =>
    sanitizeArenaBalance(DEFAULT_ARENA_BALANCE)
  );
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [aiMatch, setAiMatch] = useState<{
    brains: Array<AiBrain | null>;
    packs: number[];
    names: string[];
    isSpectator: boolean;
  } | null>(null);

  useEffect(() => {
    const unsubBal = subscribeArenaBalance((rec) => {
      setBalance(rec.config);
    });
    return unsubBal;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      if (!user) {
        setIsAdmin(false);
        gameNet.setAuthToken(null);
        return;
      }
      try {
        const token = await user.getIdToken();
        if (cancelled) return;
        gameNet.setAuthToken(token);
        if (user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified) {
          setIsAdmin(true);
          return;
        }
        const snap = await getDoc(doc(db, 'admins', user.uid));
        if (!cancelled) {
          setIsAdmin(snap.exists());
        }
      } catch {
        if (!cancelled) {
          setIsAdmin(false);
          gameNet.setAuthToken(null);
        }
      }
    });
    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!isAdmin && isPackDisabled(balance, selectedPack)) {
      setSelectedPack(getFirstEnabledPack(balance, PACKS.length));
    }
  }, [isAdmin, balance, selectedPack]);

  useEffect(() => {
    const unsub = gameNet.subscribe((ev) => {
      if (ev.type === 'connected') {
        setConnected(true);
        setMyClientId(ev.clientId || null);
        setStats(ev.stats);
        setPublicRooms(ev.publicRooms);
        setLobbyChat(ev.lobbyChat);
        if (ev.balance) {
          setBalance(sanitizeArenaBalance(ev.balance));
        }
        setErrorMsg(null);

        const params = new URLSearchParams(window.location.search);
        const autoRoom = params.get('room');
        if (autoRoom && autoRoom.trim().length >= 4) {
          let savedName = 'ファイター';
          try {
            savedName = localStorage.getItem(ARENA_NAME_STORAGE_KEY) || 'ファイター';
          } catch {
            savedName = 'ファイター';
          }
          gameNet.joinRoom(autoRoom.trim().toUpperCase(), savedName, 0);
          params.delete('room');
          const rest = params.toString();
          const nextUrl =
            window.location.pathname +
            (rest ? `?${rest}` : '') +
            window.location.hash;
          window.history.replaceState({}, '', nextUrl);
        }
      } else if (ev.type === 'disconnected') {
        setConnected(false);
        setIsQueueing(false);
        setScreen((prev) => {
          if (prev === 'battle_cpu' || prev === 'battle_online' || prev === 'select') {
            return prev;
          }
          setRoom(null);
          return 'lobby';
        });
        setErrorMsg('サーバーとの接続が切断されました。再接続しています...');
      } else if (ev.type === 'arena:balance') {
        setBalance(sanitizeArenaBalance(ev.balance));
      } else if (ev.type === 'admin:status') {
        setIsAdmin(ev.isAdmin);
      } else if (ev.type === 'lobby:stats') {
        setConnected(true);
        setStats(ev.stats);
        setErrorMsg((prev) => (prev?.includes('切断') ? null : prev));
      } else if (ev.type === 'lobby:rooms') {
        setConnected(true);
        setPublicRooms(ev.rooms);
        setErrorMsg((prev) => (prev?.includes('切断') ? null : prev));
      } else if (ev.type === 'lobby:chat_msg') {
        setLobbyChat((prev) => {
          if (prev.some((m) => m.id === ev.message.id)) return prev;
          return [...prev.slice(-39), ev.message];
        });
      } else if (ev.type === 'pong') {
        setConnected(true);
        setRtt(ev.rtt);
        setErrorMsg((prev) => (prev?.includes('切断') ? null : prev));
      } else if (ev.type === 'game:state') {
        setConnected(true);
        setErrorMsg((prev) => (prev?.includes('切断') ? null : prev));
      } else if (ev.type === 'queue:waiting') {
        setIsQueueing(true);
        setErrorMsg(null);
      } else if (ev.type === 'queue:left') {
        setIsQueueing(false);
      } else if (ev.type === 'room:joined') {
        setConnected(true);
        setIsQueueing(false);
        setErrorMsg(null);
        setNoticeMsg(null);
        setMyRole(ev.role);
        setPlayerIndex(ev.playerIndex);
        setRoom(ev.room);
        if (ev.room.status === 'playing' || ev.room.status === 'finished') {
          setScreen('battle_online');
        } else {
          setScreen('select');
        }
      } else if (ev.type === 'room:update') {
        setConnected(true);
        setErrorMsg((prev) => (prev?.includes('切断') ? null : prev));
        setRoom(ev.room);
        const cid = gameNet.clientId;
        if (cid) {
          const me = ev.room.players.find((p) => p.id === cid);
          if (me) {
            setMyRole(me.role);
            setPlayerIndex(me.playerIndex);
          }
        }
        if (ev.room.status === 'playing' || ev.room.status === 'finished') {
          setScreen('battle_online');
        } else if (ev.room.status === 'select') {
          setScreen('select');
        }
      } else if (ev.type === 'room:chat_msg') {
        setRoom((prev) => {
          if (!prev) return prev;
          if (prev.chat.some((m) => m.id === ev.message.id)) return prev;
          return {
            ...prev,
            chat: [...prev.chat.slice(-59), ev.message],
          };
        });
      } else if (ev.type === 'room:left') {
        setRoom(null);
        setMyRole('player');
        setPlayerIndex(0);
        setNoticeMsg(null);
        setScreen('lobby');
      } else if (ev.type === 'room:opponent_left') {
        setNoticeMsg(ev.message);
        setScreen((prev) => (prev === 'battle_online' ? 'lobby' : prev));
        setRoom((prev) => {
          if (prev?.mode === 'quick') {
            setErrorMsg(ev.message);
            return null;
          }
          return prev;
        });
      } else if (ev.type === 'room:error') {
        setErrorMsg(ev.message);
      }
    });
    gameNet.connect();

    return () => {
      unsub();
      gameNet.disconnect();
    };
  }, []);

  const handleChangeName = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem(ARENA_NAME_STORAGE_KEY, name);
    } catch {
      // ignore storage errors
    }
  };

  const handleToggleMute = () => {
    const next = audio.toggleMute();
    setMuted(next);
    if (!next) audio.click();
  };

  const handleOpenControls = () => {
    audio.click();
    setControlsOpen(true);
  };

  const handleSaveControls = (next: ControlsLayoutSettings) => {
    audio.click();
    setControlsSettings(next);
    saveControlsSettings(next);
  };

  const handleJoinQueue = () => {
    audio.unlock();
    audio.click();
    setErrorMsg(null);
    gameNet.joinQueue(playerName || 'ファイター', selectedPack);
  };

  const handleLeaveQueue = () => {
    audio.click();
    gameNet.leaveQueue();
  };

  const handleCreateRoom = (roomName: string, isPublic: boolean) => {
    audio.unlock();
    audio.click();
    setErrorMsg(null);
    gameNet.createRoom(playerName || 'ファイター', selectedPack, roomName, isPublic, roomSettings);
  };

  const handleSaveRoomSettings = (next: ArenaRoomSettings) => {
    audio.click();
    const clean = sanitizeRoomSettings(next);
    setRoomSettings(clean);
    saveRoomSettings(clean);
    const isRoomHost =
      room?.mode === 'private' &&
      (room.hostId ? room.hostId === myClientId : myRole === 'player' && playerIndex === 0);
    if (roomSettingsMode === 'host' && isRoomHost) {
      gameNet.updateRoomRules(clean);
    }
  };

  const handleJoinRoom = (code: string, asSpectator = false) => {
    audio.unlock();
    audio.click();
    setErrorMsg(null);
    gameNet.joinRoom(code, playerName || 'ファイター', selectedPack, asSpectator);
  };

  const handleSetRole = (role: 'player' | 'spectator', team?: 0 | 1) => {
    audio.click();
    setErrorMsg(null);
    gameNet.setRoomRole(role, team);
  };

  const handleSendRoomChat = (text: string) => {
    gameNet.sendRoomChat(text);
  };

  const handleSendLobbyChat = (text: string) => {
    gameNet.sendLobbyChat(text, playerName || 'ファイター');
  };

  const handleStartCpu = () => {
    audio.unlock();
    audio.click();
    const pool = isAdmin
      ? PACKS.map((pk) => pk.id)
      : PACKS.filter((pk) => !isPackDisabled(balance, pk.id)).map((pk) => pk.id);
    const pick = () => (pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : 0);
    const myPick = !isAdmin && isPackDisabled(balance, selectedPack)
      ? getFirstEnabledPack(balance, PACKS.length)
      : selectedPack;
    if (roomSettings.teamSize === 2) {
      setCpuPacks([myPick, pick(), pick(), pick()]);
    } else {
      setCpuPacks([myPick, pick()]);
    }
    setScreen('battle_cpu');
  };

  const handleExitToLobby = () => {
    audio.click();
    if (screen === 'battle_online' || screen === 'select') {
      gameNet.leaveRoom();
    }
    setRoom(null);
    setNoticeMsg(null);
    setScreen('lobby');
  };

  const handleExitToHub = () => {
    audio.click();
    if (isQueueing) {
      gameNet.leaveQueue();
    }
    if (screen === 'battle_online' || screen === 'select') {
      gameNet.leaveRoom();
    }
    gameNet.disconnect();
    onExit?.();
  };

  const renderMainScreen = () => {
    if (screen === 'select' && room) {
      const isRoomHost =
        room.mode === 'private' &&
        (room.hostId ? room.hostId === myClientId : myRole === 'player' && playerIndex === 0);
      return (
        <CharSelectScreen
          room={room}
          myRole={myRole}
          playerIndex={playerIndex}
          myClientId={myClientId}
          balance={balance}
          isAdmin={isAdmin}
          noticeMsg={noticeMsg}
          onSelectPack={(pk) => {
            audio.click();
            setSelectedPack(pk);
            gameNet.selectPack(pk);
          }}
          onToggleReady={(ready) => {
            audio.click();
            gameNet.setReady(ready);
          }}
          onSetRole={room.mode === 'private' ? handleSetRole : undefined}
          onAddCpu={
            isRoomHost
              ? (slotIndex, pack, difficulty) => {
                  audio.click();
                  gameNet.addCpu(slotIndex, pack, difficulty);
                }
              : undefined
          }
          onRemoveCpu={
            isRoomHost
              ? (slotIndex) => {
                  audio.click();
                  gameNet.removeCpu(slotIndex);
                }
              : undefined
          }
          onUpdateCpu={
            isRoomHost
              ? (slotIndex, patch) => {
                  audio.click();
                  gameNet.updateCpu(slotIndex, patch);
                }
              : undefined
          }
          onStartMatch={
            isRoomHost
              ? () => {
                  audio.unlock();
                  audio.click();
                  gameNet.startMatch();
                }
              : undefined
          }
          onOpenRoomSettings={
            isRoomHost
              ? () => {
                  audio.click();
                  setRoomSettingsMode('host');
                }
              : undefined
          }
          onChangeArena={
            isRoomHost
              ? (arenaId) => {
                  audio.click();
                  const next = sanitizeRoomSettings({
                    ...(room.rules ?? DEFAULT_ROOM_SETTINGS),
                    arenaId,
                  });
                  setRoomSettings(next);
                  saveRoomSettings(next);
                  gameNet.updateRoomRules(next);
                }
              : undefined
          }
          onSendChat={handleSendRoomChat}
          onLeaveRoom={handleExitToLobby}
        />
      );
    }

    if (screen === 'battle_online' && room) {
      const slotCount = (room.rules?.teamSize ?? 1) === 2 ? 4 : 2;
      const names = Array.from({ length: slotCount }, (_, idx) => {
        const found = room.players.find((p) => p.role === 'player' && p.playerIndex === idx);
        if (found) return found.name;
        const cpu = room.cpus?.find((c) => c.playerIndex === idx);
        if (cpu) return `CPU (${PACKS[cpu.pack]?.title ?? ''})`;
        return `P${idx + 1}`;
      });
      const packs = Array.from({ length: slotCount }, (_, idx) => {
        const found = room.players.find((p) => p.role === 'player' && p.playerIndex === idx);
        if (found) return found.pack;
        const cpu = room.cpus?.find((c) => c.playerIndex === idx);
        if (cpu) return cpu.pack;
        return idx % PACKS.length;
      });
      const isSpec = myRole === 'spectator' || playerIndex === null;
      return (
        <BattleView
          mode="online"
          localIndex={isSpec ? -1 : playerIndex}
          isSpectator={isSpec}
          playerNames={names}
          initialPacks={packs}
          room={room}
          myClientId={myClientId}
          rtt={rtt}
          muted={muted}
          balance={balance}
          rules={room.rules ?? DEFAULT_ROOM_SETTINGS}
          controlsSettings={controlsSettings}
          onToggleMute={handleToggleMute}
          onOpenControlsSettings={handleOpenControls}
          onSendChat={handleSendRoomChat}
          onExitToLobby={handleExitToLobby}
        />
      );
    }

    if (screen === 'ai_lab') {
      return (
        <AiLabScreen
          initialPack={selectedPack}
          balance={balance}
          rules={roomSettings}
          onFightBrain={(brain, aiPackId) => {
            audio.unlock();
            audio.click();
            const aiLabel = `学習AI(G${brain.generation})`;
            setAiMatch({
              brains: [null, brain],
              packs: [selectedPack, aiPackId],
              names: [playerName || 'あなた', aiLabel],
              isSpectator: false,
            });
            setScreen('battle_ai');
          }}
          onSpectateBrain={(brain, aiPackId, mirror) => {
            audio.unlock();
            audio.click();
            const enemyPack = mirror ? aiPackId : Math.floor(Math.random() * PACKS.length);
            const aiLabel = `学習AI(G${brain.generation})`;
            setAiMatch({
              brains: mirror ? [brain, brain] : [brain, null],
              packs: [aiPackId, enemyPack],
              names: mirror ? [`${aiLabel} A`, `${aiLabel} B`] : [aiLabel, `CPU(${PACKS[enemyPack]?.title ?? ''})`],
              isSpectator: true,
            });
            setScreen('battle_ai');
          }}
          onBack={() => {
            audio.click();
            setScreen('lobby');
          }}
        />
      );
    }

    if (screen === 'battle_ai' && aiMatch) {
      return (
        <BattleView
          mode="cpu"
          localIndex={aiMatch.isSpectator ? -1 : 0}
          isSpectator={aiMatch.isSpectator}
          playerNames={aiMatch.names}
          initialPacks={aiMatch.packs}
          room={null}
          myClientId={null}
          rtt={null}
          muted={muted}
          balance={balance}
          rules={{ ...roomSettings, teamSize: 1 }}
          cpuDifficulty={cpuDifficulty}
          customBrains={aiMatch.brains}
          controlsSettings={controlsSettings}
          onToggleMute={handleToggleMute}
          onOpenControlsSettings={handleOpenControls}
          onSendChat={() => {}}
          onExitToLobby={() => {
            audio.click();
            setScreen('ai_lab');
          }}
        />
      );
    }

    if (screen === 'battle_cpu') {
      const is2v2 = roomSettings.teamSize === 2;
      return (
        <BattleView
          mode="cpu"
          localIndex={0}
          isSpectator={false}
          playerNames={
            is2v2 ? [playerName || 'あなた', '味方CPU', '敵CPU 1', '敵CPU 2'] : [playerName || 'あなた', 'CPU']
          }
          initialPacks={
            is2v2 ? (cpuPacks.length === 4 ? cpuPacks : [selectedPack, 1, 2, 0]) : cpuPacks.slice(0, 2)
          }
          room={null}
          myClientId={null}
          rtt={null}
          muted={muted}
          balance={balance}
          rules={roomSettings}
          cpuDifficulty={cpuDifficulty}
          controlsSettings={controlsSettings}
          onToggleMute={handleToggleMute}
          onOpenControlsSettings={handleOpenControls}
          onSendChat={() => {}}
          onExitToLobby={handleExitToLobby}
        />
      );
    }

    return (
      <LobbyScreen
        playerName={playerName}
        onChangeName={handleChangeName}
        selectedPack={selectedPack}
        balance={balance}
        isAdmin={isAdmin}
        onSelectPack={(pk) => {
          audio.click();
          setSelectedPack(pk);
        }}
        stats={stats}
        publicRooms={publicRooms}
        lobbyChat={lobbyChat}
        myClientId={myClientId}
        connected={connected}
        rtt={rtt}
        isQueueing={isQueueing}
        errorMsg={errorMsg}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenControlsSettings={handleOpenControls}
        roomSettings={roomSettings}
        onChangeTeamSize={(teamSize) => handleSaveRoomSettings({ ...roomSettings, teamSize })}
        onChangeArena={(arenaId) => handleSaveRoomSettings({ ...roomSettings, arenaId })}
        onOpenRoomSettings={() => {
          audio.click();
          setRoomSettingsMode('lobby');
        }}
        cpuDifficulty={cpuDifficulty}
        onChangeCpuDifficulty={(diff) => {
          audio.click();
          setCpuDifficulty(diff);
          saveCpuDifficulty(diff);
        }}
        onJoinQueue={handleJoinQueue}
        onLeaveQueue={handleLeaveQueue}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onSendLobbyChat={handleSendLobbyChat}
        onStartCpu={handleStartCpu}
        onOpenAiLab={() => {
          audio.unlock();
          audio.click();
          setScreen('ai_lab');
        }}
        onReconnect={() => {
          audio.click();
          gameNet.reconnectNow();
        }}
        onExitRoomHub={onExit ? handleExitToHub : undefined}
      />
    );
  };

  return (
    <div className="fixed inset-0 w-full h-full bg-[#0B0F17] text-slate-100 overflow-hidden">
      {renderMainScreen()}
      {!connected && (screen === 'battle_online' || screen === 'select') && (
        <div className="pointer-events-none fixed top-16 sm:top-20 inset-x-0 z-40 flex justify-center px-3">
          <div className="pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-amber-950/90 border border-amber-400/50 text-amber-100 text-xs font-bold shadow-lg backdrop-blur-sm">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
            <span>回線が切断されました。元の対戦へ自動復帰中…</span>
            <button
              type="button"
              onClick={() => {
                audio.click();
                gameNet.retryConnect();
              }}
              className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 text-amber-200 transition-colors"
            >
              今すぐ再接続
            </button>
          </div>
        </div>
      )}
      <ControlsSettingsModal
        open={controlsOpen}
        initialSettings={controlsSettings}
        previewPackId={selectedPack}
        onSave={handleSaveControls}
        onClose={() => setControlsOpen(false)}
      />
      <RoomSettingsModal
        open={roomSettingsMode !== null}
        initialSettings={
          roomSettingsMode === 'host' && room?.rules ? room.rules : roomSettings
        }
        title={roomSettingsMode === 'host' ? 'ルームの対戦ルール変更' : '部屋作成・CPU戦ルール設定'}
        submitLabel={roomSettingsMode === 'host' ? 'ルームに反映する' : '設定を保存する'}
        onSave={handleSaveRoomSettings}
        onClose={() => setRoomSettingsMode(null)}
      />
    </div>
  );
}
