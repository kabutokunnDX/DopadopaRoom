/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Gamepad2, Keyboard, PauseCircle, Play, RotateCcw, Search, Smartphone, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  findGameById,
  GameCatalogEntry,
  GameCategory,
  GAMES_REGISTRY,
} from './games/registry';
import { DOPAMINE_RUN_STORAGE_KEY_BEST } from './games/dopamine-run/DopamineRunGame';
import { GameControlConfig, resolveGameDisplayTitle, subscribeGameConfigs } from './lib/gameConfig';
import { checkVisitorBanned, fetchClientIp, getPersistentDeviceId } from './lib/ipUtils';
import { logPageAccess } from './lib/statsTracker';

const LAST_PLAYED_KEY = 'dopadopa_room_last_played_v1';
const DEFAULT_SEO_TITLE = 'DopadopaRoom – 無料ブラウザゲーム・3Dパルクール・オンライン対戦';
const DEFAULT_SEO_DESCRIPTION =
  'DopadopaRoomは登録・インストール不要で遊べる無料オリジナルWebゲームポータルです。高速3Dパルクール、レトロFPS、無限ボクセルクラフト、2Dオンライン対戦、3DレールアクションをPC・スマホから今すぐプレイしよう！';
const DEFAULT_OG_IMAGE = '/src/assets/images/dopamine_run_key_visual_1796894256762.jpg';

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function readGameIdFromHash(): string | null {
  if (typeof window === 'undefined') return null;
  const match = /^#\/?play\/([a-zA-Z0-9_-]+)$/.exec(window.location.hash.trim());
  if (match) {
    return findGameById(match[1]) ? match[1] : null;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const fpsRoomParam = params.get('fpsRoom');
    if (fpsRoomParam && fpsRoomParam.trim().length >= 4 && findGameById('fps-duel')) {
      return 'fps-duel';
    }
    const roomParam = params.get('room');
    if (roomParam && roomParam.trim().length >= 4 && findGameById('brawl-arena-online')) {
      return 'brawl-arena-online';
    }
  } catch {
    // Ignore malformed search query
  }
  return null;
}

function readLastPlayedId(): string | null {
  try {
    const id = localStorage.getItem(LAST_PLAYED_KEY);
    return findGameById(id) ? id : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [activeGameId, setActiveGameId] = useState<string | null>(() => readGameIdFromHash());
  const [lastPlayedId, setLastPlayedId] = useState<string | null>(() => readLastPlayedId());
  const [selectedCategory, setSelectedCategory] = useState<'all' | GameCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectingGame, setInspectingGame] = useState<GameCatalogEntry | null>(null);
  const [recordRefreshTick, setRecordRefreshTick] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [gameConfigs, setGameConfigs] = useState<Record<string, GameControlConfig>>({});
  const [visitorBanned, setVisitorBanned] = useState(false);
  const adminTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });

  const handleHeaderBrandTap = useCallback((e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const now = Date.now();
    if (now - adminTapRef.current.lastAt > 2500) {
      adminTapRef.current.count = 1;
    } else {
      adminTapRef.current.count += 1;
    }
    adminTapRef.current.lastAt = now;

    if (adminTapRef.current.count >= 5) {
      adminTapRef.current.count = 0;
      adminTapRef.current.lastAt = 0;
      window.location.assign('/admin');
      return;
    }
    if (window.scrollY > 4) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const isGameEnabled = useCallback(
    (gameId: string | null | undefined) => {
      if (!gameId) return false;
      return gameConfigs[gameId]?.enabled !== false;
    },
    [gameConfigs]
  );

  const getDisplayTitle = useCallback(
    (game: GameCatalogEntry) => resolveGameDisplayTitle(game.id, game.title, gameConfigs),
    [gameConfigs]
  );

  const activeGame = useMemo(() => findGameById(activeGameId), [activeGameId]);
  const activeGameConfig = activeGame ? gameConfigs[activeGame.id] : undefined;
  const activeGameEnabled = activeGame ? isGameEnabled(activeGame.id) : false;

  const ActiveGameComponent = useMemo(() => {
    if (!activeGame) return null;
    return React.lazy(activeGame.loadComponent);
  }, [activeGame]);

  // Subscribe to per-game distribution status in real time
  useEffect(() => {
    const ids = GAMES_REGISTRY.map((g) => g.id);
    return subscribeGameConfigs(ids, setGameConfigs);
  }, []);

  // Log DopadopaRoom entry and check app-wide IP/device ban
  useEffect(() => {
    let mounted = true;
    const touchEnabled = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    void logPageAccess(touchEnabled, { pagePath: '/', gameId: 'hub' }).catch(() => {});

    void (async () => {
      try {
        const deviceId = getPersistentDeviceId();
        const ip = await fetchClientIp();
        const banned = await checkVisitorBanned(ip, deviceId);
        if (mounted && banned) {
          if (document.pointerLockElement) {
            try {
              document.exitPointerLock();
            } catch {}
          }
          setVisitorBanned(true);
        }
      } catch {
        // Ignore transient network errors on ban check
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  // Log active game launch (covers both catalog click and direct hash navigation)
  useEffect(() => {
    if (!activeGame || !activeGameEnabled || visitorBanned) return;
    const touchEnabled = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    void logPageAccess(touchEnabled, {
      pagePath: `/play/${activeGame.id}`,
      gameId: activeGame.id,
    }).catch(() => {});
  }, [activeGame, activeGameEnabled, visitorBanned]);

  // Lock viewport touch/scroll behavior only while an enabled game is actively mounted
  useEffect(() => {
    if (activeGame && activeGameEnabled && !visitorBanned) {
      document.documentElement.classList.add('dopadopa-in-game');
    } else {
      document.documentElement.classList.remove('dopadopa-in-game');
    }
    return () => {
      document.documentElement.classList.remove('dopadopa-in-game');
    };
  }, [activeGame, activeGameEnabled, visitorBanned]);

  // Release pointer lock automatically if an active game becomes disabled live
  useEffect(() => {
    if (activeGame && !activeGameEnabled && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore pointer lock exit errors
      }
    }
  }, [activeGame, activeGameEnabled]);

  // Sync browser Back/Forward navigation with active game hash
  useEffect(() => {
    const handleHashChange = () => {
      const nextId = readGameIdFromHash();
      setActiveGameId(nextId);
      if (!nextId) {
        setRecordRefreshTick((t) => t + 1);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Update document title, canonical URL, and social SEO metadata dynamically
  useEffect(() => {
    const title = activeGame
      ? `${getDisplayTitle(activeGame)} (${activeGame.categoryLabel}) — DopadopaRoom`
      : DEFAULT_SEO_TITLE;
    const description = activeGame ? activeGame.description : DEFAULT_SEO_DESCRIPTION;
    const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
    const imageUrl = `${window.location.origin}${activeGame ? activeGame.coverImage : DEFAULT_OG_IMAGE}`;

    document.title = title;
    upsertCanonicalLink(canonicalUrl);
    upsertMetaTag('name', 'description', description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:image', imageUrl);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);
    upsertMetaTag('name', 'twitter:image', imageUrl);

    const ldScript = document.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
    if (ldScript && ldScript.textContent) {
      try {
        const data = JSON.parse(ldScript.textContent);
        const nodes = Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
        let changed = false;
        const siteRootUrl = `${window.location.origin}/`;
        for (const node of nodes) {
          if (
            node &&
            typeof node === 'object' &&
            (node['@type'] === 'WebSite' || node['@type'] === 'WebApplication') &&
            node.url !== siteRootUrl
          ) {
            node.url = siteRootUrl;
            changed = true;
          }
        }
        if (changed) {
          ldScript.textContent = JSON.stringify(data);
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    }
  }, [activeGame, getDisplayTitle]);

  const launchGame = useCallback(
    (gameId: string) => {
      if (!findGameById(gameId) || !isGameEnabled(gameId) || visitorBanned) return;
      setInspectingGame(null);
      setLastPlayedId(gameId);
      try {
        localStorage.setItem(LAST_PLAYED_KEY, gameId);
      } catch {
        // Ignore storage errors
      }
      const targetHash = `#/play/${gameId}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      setActiveGameId(gameId);
    },
    [isGameEnabled, visitorBanned]
  );

  const exitToRoom = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore pointer lock exit errors
      }
    }
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    setActiveGameId(null);
    setRecordRefreshTick((t) => t + 1);
  }, []);

  const primaryHeaderTarget = useMemo(() => {
    const last = findGameById(lastPlayedId);
    if (last && isGameEnabled(last.id)) return last;
    return GAMES_REGISTRY.find((g) => isGameEnabled(g.id)) ?? null;
  }, [lastPlayedId, isGameEnabled]);

  const handlePrimaryHeaderAction = useCallback(() => {
    if (primaryHeaderTarget) {
      launchGame(primaryHeaderTarget.id);
    }
  }, [primaryHeaderTarget, launchGame]);

  const handleResetParkourRecord = useCallback(() => {
    try {
      localStorage.removeItem(DOPAMINE_RUN_STORAGE_KEY_BEST);
    } catch {
      // Ignore storage errors
    }
    setRecordRefreshTick((t) => t + 1);
  }, []);

  // Available categories dynamically derived from registered games
  const availableCategories = useMemo(() => {
    const present = new Set<GameCategory>(GAMES_REGISTRY.map((g) => g.category));
    const list: ('all' | GameCategory)[] = ['all'];
    (['action', 'shooter', 'sandbox', 'simulation', 'online', 'puzzle', 'other'] as GameCategory[]).forEach((cat) => {
      if (present.has(cat)) list.push(cat);
    });
    return list;
  }, []);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAMES_REGISTRY.filter((game) => {
      const matchesCat = selectedCategory === 'all' || game.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        getDisplayTitle(game).toLowerCase().includes(q) ||
        game.title.toLowerCase().includes(q) ||
        game.categoryLabel.toLowerCase().includes(q) ||
        game.description.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery, getDisplayTitle]);

  const recordsList = useMemo(() => {
    void recordRefreshTick;
    return GAMES_REGISTRY.map((game) => ({
      game,
      summary: game.getRecordSummary ? game.getRecordSummary() : null,
    }));
  }, [recordRefreshTick]);

  const lastPlayedGame = useMemo(() => findGameById(lastPlayedId), [lastPlayedId]);
  const enabledCount = useMemo(
    () => GAMES_REGISTRY.filter((g) => isGameEnabled(g.id)).length,
    [isGameEnabled]
  );

  // App-wide IP / Persistent Device Ban Screen
  if (visitorBanned) {
    return (
      <div className="min-h-screen bg-[#0b0e12] text-[#eef2f3] flex items-center justify-center px-6">
        <div className="max-w-md w-full bg-[#131820] border border-red-900/70 rounded-lg p-7 text-center space-y-3">
          <div className="mx-auto w-11 h-11 rounded-md bg-red-950/60 border border-red-800/70 flex items-center justify-center text-red-400">
            <Ban className="w-5 h-5" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#f5f7f8]">
            アクセスが制限されています
          </h1>
          <p className="text-sm text-[#a6b2be] leading-relaxed">
            現在の接続元または端末からは DopadopaRoom をご利用いただけません。
          </p>
        </div>
      </div>
    );
  }

  // Guard Direct Hash / Live Disablement for Active Game
  if (activeGame && !activeGameEnabled) {
    const reasonText =
      activeGameConfig?.disabledReason ||
      '現在メンテナンス・調整のため配信を一時停止しています。しばらくしてから再度お試しください。';
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#0b0e12] text-[#eef2f3] px-6">
        <div className="max-w-md w-full bg-[#131820] border border-white/15 rounded-lg p-7 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-md bg-red-950/50 border border-red-800/60 flex items-center justify-center text-[#f87171]">
            <PauseCircle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#f87171]">配信停止中</p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#f5f7f8]">
              {getDisplayTitle(activeGame)}
            </h1>
            <p className="text-sm text-[#b3bec9] leading-relaxed">{reasonText}</p>
          </div>
          <button
            type="button"
            onClick={exitToRoom}
            className="inline-flex items-center justify-center px-5 py-2.5 text-sm font-bold text-white bg-[#e8541e] hover:bg-[#f26530] rounded-md transition-colors cursor-pointer"
          >
            DopadopaRoomへ戻る
          </button>
        </div>
      </div>
    );
  }

  // Active Game Fullscreen Mount
  if (activeGame && ActiveGameComponent) {
    return (
      <Suspense
        fallback={
          <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#0b0e12] text-[#eef2f3] px-6">
            <div className="text-center space-y-3">
              <p className="font-display text-2xl font-bold tracking-tight">
                {getDisplayTitle(activeGame)}
              </p>
              <p className="text-sm text-[#95a2b0]">ゲームを読み込んでいます...</p>
              <button
                type="button"
                onClick={exitToRoom}
                className="mt-4 inline-flex items-center px-4 py-2 text-xs font-semibold text-[#c9d3dc] border border-white/15 rounded-md hover:border-white/30 hover:text-white transition-colors cursor-pointer"
              >
                DopadopaRoomへ戻る
              </button>
            </div>
          </div>
        }
      >
        <ActiveGameComponent onExit={exitToRoom} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0e12] text-[#eef2f3] flex flex-col">
      {/* Top Navigation Bar (3-Zone Contract) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0e12]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={handleHeaderBrandTap}
            className="font-display text-xl font-extrabold tracking-tight text-[#f5f7f8] whitespace-nowrap shrink-0 touch-manipulation select-none inline-flex items-baseline gap-2"
          >
            <span>DopadopaRoom</span>
            <span className="font-mono-hud text-xs font-semibold text-[#9aa6b2] tracking-normal">
              v1.5
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9aa6b2]">
            <a
              href="#catalog"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              ゲーム一覧
            </a>
            <a
              href="#records"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              プレイ記録
            </a>
            <a
              href="#guide"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              操作ガイド
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={!primaryHeaderTarget}
              onClick={handlePrimaryHeaderAction}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                primaryHeaderTarget
                  ? 'text-white bg-[#e8541e] hover:bg-[#f26530] cursor-pointer'
                  : 'text-[#8e9ba8] bg-[#1b222c] border border-white/10 cursor-not-allowed'
              }`}
            >
              {primaryHeaderTarget ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {lastPlayedGame && isGameEnabled(lastPlayedGame.id)
                    ? `${getDisplayTitle(lastPlayedGame)}を再開`
                    : '今すぐ遊ぶ'}
                </>
              ) : (
                <>
                  <PauseCircle className="w-3.5 h-3.5" />
                  配信停止中
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Compact Editorial Hero */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pt-10 pb-8 sm:pt-14 sm:pb-10 border-b border-white/10">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs sm:text-sm text-[#95a2b0] tracking-wide">
              配信中 {enabledCount} / {GAMES_REGISTRY.length}作品 · ブラウザで即プレイ
            </p>
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight text-[#f5f7f8] leading-[1.12] [text-wrap:balance]">
              DopadopaRoom
            </h1>
            <p className="text-sm sm:text-base text-[#b3bec9] leading-relaxed">
              高速3DパルクールやハードコアなレトロFPS、無限ブロッククラフトまで、自作ウェブゲームをひとつの空間に集約したゲームルーム。好きなタイトルを選んでそのまま起動できます。
            </p>
          </div>
        </section>

        {/* Game Catalog Section */}
        <section id="catalog" className="max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-6">
          {/* Filter & Search Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="ジャンルで絞り込む"
              className="inline-flex items-center gap-1 p-1 bg-[#131820] border border-white/10 rounded-lg self-start overflow-x-auto max-w-full"
            >
              {availableCategories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#e8541e] text-white'
                        : 'text-[#a3b0bd] hover:text-white'
                    }`}
                  >
                    {CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#7c8896] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="タイトル・ジャンルで検索"
                aria-label="ゲームを検索"
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#131820] border border-white/10 rounded-md text-[#eef2f3] placeholder-[#73808e] focus:outline-none focus:border-[#e8541e] transition-colors"
              />
            </div>
          </div>

          {/* Game Grid */}
          {filteredGames.length === 0 ? (
            <div className="bg-[#131820] border border-white/10 rounded-lg p-10 text-center space-y-3">
              <p className="text-base font-semibold text-[#e6edf2]">
                条件に一致するゲームが見つかりません
              </p>
              <p className="text-sm text-[#95a2b0]">
                検索キーワードやジャンルフィルタをリセットして再度お試しください。
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('all');
                  setSearchQuery('');
                }}
                className="mt-2 inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-[#1f2733] hover:bg-[#2a3444] border border-white/15 rounded-md transition-colors cursor-pointer"
              >
                すべて表示
              </button>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                filteredGames.length >= 3 ? 'lg:grid-cols-3' : ''
              } gap-6`}
            >
              {filteredGames.map((game) => {
                const recordSummary = game.getRecordSummary ? game.getRecordSummary() : null;
                const isImgBroken = Boolean(brokenImages[game.id]);
                const cfg = gameConfigs[game.id];
                const enabled = cfg?.enabled !== false;
                const displayTitle = getDisplayTitle(game);
                const disabledNotice =
                  !enabled && cfg?.disabledReason
                    ? cfg.disabledReason
                    : '現在メンテナンスのため配信を一時停止しています';

                return (
                  <article
                    key={game.id}
                    className={`group bg-[#131820] border rounded-lg overflow-hidden flex flex-col transition-colors ${
                      enabled
                        ? 'border-white/10 hover:border-white/25'
                        : 'border-red-900/40 opacity-85'
                    }`}
                  >
                    {/* 16:9 Key Visual */}
                    <div className="relative aspect-video w-full overflow-hidden bg-gradient-to-br from-[#19232d] via-[#12171e] to-[#0b0e12]">
                      {!isImgBroken ? (
                        <img
                          src={game.coverImage}
                          alt={`${displayTitle}（${game.categoryLabel}）ゲーム画面`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [game.id]: true }))
                          }
                          className={`w-full h-full object-cover object-center transition-transform duration-300 ${
                            enabled ? 'group-hover:scale-[1.03]' : 'grayscale opacity-45'
                          }`}
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#7c8997]">
                          <Gamepad2 className="w-10 h-10" />
                          <span className="font-display text-sm font-bold">{displayTitle}</span>
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-t from-[#131820] via-transparent to-transparent opacity-85"
                      />
                    </div>

                    {/* Card Content */}
                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#93a0ae]">
                          <span>{game.categoryLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>{game.perspective}</span>
                          <span aria-hidden="true">·</span>
                          <span>{game.devices}</span>
                          {!enabled && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[#f87171]">配信停止中</span>
                            </>
                          )}
                        </div>

                        <h2 className="font-display text-2xl font-bold tracking-tight text-[#f5f7f8]">
                          {displayTitle}
                        </h2>

                        <p className="text-sm text-[#b7c2cd] leading-relaxed">
                          {game.description}
                        </p>
                      </div>

                      <div className="space-y-4 pt-3 border-t border-white/10">
                        <div
                          className={`font-mono-hud text-xs min-h-[1.25rem] ${
                            enabled ? 'text-[#98a6b3]' : 'text-[#fca5a5]'
                          }`}
                        >
                          {enabled
                            ? recordSummary
                              ? recordSummary
                              : '未プレイ / 記録なし'
                            : disabledNotice}
                        </div>

                        <div className="flex items-center gap-3">
                          {enabled ? (
                            <button
                              type="button"
                              onClick={() => launchGame(game.id)}
                              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#e8541e] hover:bg-[#f26530] text-white text-sm font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <Play className="w-4 h-4 fill-current" />
                              プレイする
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#1b222c] border border-white/10 text-[#8e9ba8] text-sm font-bold rounded-md cursor-not-allowed whitespace-nowrap shrink-0"
                            >
                              <PauseCircle className="w-4 h-4" />
                              配信停止中
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setInspectingGame(game)}
                            className="px-4 py-2.5 bg-[#1b222c] hover:bg-[#242e3b] border border-white/10 text-[#d3dde6] text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            操作を見る
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Records & Guide Section */}
        <section className="max-w-6xl mx-auto px-5 sm:px-8 pb-14 pt-4 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Player Records */}
          <div
            id="records"
            className="bg-[#131820] border border-white/10 rounded-lg p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#f5f7f8]">
                ローカル記録
              </h2>
              <button
                type="button"
                onClick={handleResetParkourRecord}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9aa6b2] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                パルクール記録を初期化
              </button>
            </div>

            <div className="divide-y divide-white/10">
              {recordsList.map(({ game, summary }) => (
                <div
                  key={game.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#e8eef3]">{getDisplayTitle(game)}</div>
                    <div className="text-xs text-[#8e9ba8]">{game.categoryLabel}</div>
                  </div>
                  <div className="font-mono-hud text-xs sm:text-sm text-[#c7d2dc] text-right">
                    {summary ?? '記録なし'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Guide */}
          <div
            id="guide"
            className="bg-[#131820] border border-white/10 rounded-lg p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-bold text-[#f5f7f8]">
              操作・切り替えについて
            </h2>
            <div className="space-y-3 text-sm text-[#b3bec9] leading-relaxed">
              <p className="flex items-start gap-2.5">
                <Keyboard className="w-4 h-4 text-[#e8541e] shrink-0 mt-0.5" />
                <span>
                  PCでのプレイ中は <span className="font-mono-hud text-[#eef2f3]">Esc</span> キーで一時停止画面を開き、「DopadopaRoomへ戻る」からいつでもゲーム一覧に戻れます。
                </span>
              </p>
              <p className="flex items-start gap-2.5">
                <Smartphone className="w-4 h-4 text-[#e8541e] shrink-0 mt-0.5" />
                <span>
                  スマートフォン・タブレットでは画面上のポーズボタン、またはブラウザの戻る操作からロビーに復帰できます。
                </span>
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-6">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#7e8b98]">
          <span>DopadopaRoom</span>
          <span>収録ゲーム数: {GAMES_REGISTRY.length}</span>
        </div>
      </footer>

      {/* Controls Detail Modal */}
      {inspectingGame && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="controls-modal-title"
          onClick={() => setInspectingGame(null)}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#131820] border border-white/15 rounded-lg p-6 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-[#93a0ae]">
                  {inspectingGame.categoryLabel} · {inspectingGame.perspective}
                </p>
                <h3
                  id="controls-modal-title"
                  className="font-display text-2xl font-bold text-[#f5f7f8] mt-1"
                >
                  {getDisplayTitle(inspectingGame)} 操作方法
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectingGame(null)}
                aria-label="閉じる"
                className="p-2 text-[#9aa6b2] hover:text-white rounded-md transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-[#c7d2dc] leading-relaxed">
              <div className="space-y-1">
                <div className="text-xs font-bold text-[#eef2f3]">PC操作</div>
                <p>{inspectingGame.controls.pc}</p>
              </div>
              <div className="pt-3 border-t border-white/10 space-y-1">
                <div className="text-xs font-bold text-[#eef2f3]">スマホ / タッチ操作</div>
                <p>{inspectingGame.controls.touch}</p>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setInspectingGame(null)}
                className="px-4 py-2 text-sm font-medium text-[#b5c1cd] hover:text-white transition-colors cursor-pointer"
              >
                閉じる
              </button>
              {isGameEnabled(inspectingGame.id) ? (
                <button
                  type="button"
                  onClick={() => launchGame(inspectingGame.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#e8541e] hover:bg-[#f26530] text-white text-sm font-bold rounded-md transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  このゲームを遊ぶ
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1b222c] border border-white/10 text-[#8e9ba8] text-sm font-bold rounded-md cursor-not-allowed"
                >
                  <PauseCircle className="w-4 h-4" />
                  配信停止中
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
