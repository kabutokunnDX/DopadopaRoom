import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameComponentProps } from '../registry';
import { BuildDock } from './components/BuildDock';
import { BudgetModal } from './components/BudgetModal';
import { SaveLoadModal } from './components/SaveLoadModal';
import { StageOverlays } from './components/StageOverlays';
import { StartScreen } from './components/StartScreen';
import { TopHud } from './components/TopHud';
import {
  GRID_SIZE,
  SOUND_STORAGE_KEY,
  THEME_STORAGE_KEY,
  TILE_H,
  TILE_W,
  TOOLS,
} from './game/constants';
import { CityEngine } from './game/engine';
import { renderCity } from './game/renderer';
import {
  type SaveSlotRecord,
  deleteSlot,
  exportCityJson,
  getAutoSaveMeta,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
} from './game/saveManager';
import { soundFX } from './game/sound';
import type {
  Camera,
  GameSpeed,
  GridPoint,
  HudSnapshot,
  OrdinanceId,
  TileInspectInfo,
  ToastItem,
  ToolId,
  ViewMode,
} from './game/types';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function loadSerotoninCitiesRecordSummary(): string | null {
  try {
    const autoMeta = getAutoSaveMeta();
    if (autoMeta) {
      return `${autoMeta.name} · ${autoMeta.year}年${autoMeta.month}月 · $${autoMeta.money.toLocaleString()}`;
    }
    const slots = listSaveSlots().filter((s): s is SaveSlotRecord => s !== null);
    if (slots.length > 0) {
      slots.sort((a, b) => b.savedAt - a.savedAt);
      const latest = slots[0];
      return `${latest.name} · 人口 ${latest.pop.toLocaleString()} (${latest.rank})`;
    }
    return null;
  } catch {
    return null;
  }
}

export default function SerotoninCitiesGame({ onExit }: GameComponentProps) {
  const engineRef = useRef<CityEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new CityEngine();
  }
  const engine = engineRef.current;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const camRef = useRef<Camera>({ x: 0, y: 0, z: 0.9 });
  const sizeRef = useRef<{ w: number; h: number; dpr: number }>({ w: 1200, h: 720, dpr: 1 });
  const hoverRef = useRef<GridPoint | null>(null);
  const selectedRef = useRef<GridPoint | null>(null);
  const panRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const paintingRef = useRef(false);
  const lastCellRef = useRef<GridPoint | null>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const wasMultiTouchRef = useRef(false);

  const [tool, setTool] = useState<ToolId>(1);
  const toolRef = useRef<ToolId>(1);
  const [brushSize, setBrushSize] = useState<1 | 3>(1);
  const brushRef = useRef<1 | 3>(1);
  const [viewMode, setViewMode] = useState<ViewMode>(0);
  const viewRef = useRef<ViewMode>(0);
  const [speed, setSpeed] = useState<GameSpeed>(1);
  const [cityName, setCityName] = useState<string>(engine.cityName);

  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });
  const darkRef = useRef(dark);

  const [muted, setMuted] = useState<boolean>(() => {
    try {
      const m = localStorage.getItem(SOUND_STORAGE_KEY) === '1';
      soundFX.muted = m;
      return m;
    } catch {
      return false;
    }
  });

  const [hud, setHud] = useState<HudSnapshot>(() => engine.getHudSnapshot());
  const [inspectInfo, setInspectInfo] = useState<TileInspectInfo | null>(null);
  const [lockedInspect, setLockedInspect] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);

  const [screen, setScreen] = useState<'TITLE' | 'PLAYING'>('TITLE');
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetTab, setBudgetTab] = useState<'budget' | 'policies' | 'loans'>('budget');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveSlots, setSaveSlots] = useState<(SaveSlotRecord | null)[]>(() => listSaveSlots());
  const [missionsOpen, setMissionsOpen] = useState(false);
  const [minimapOpen, setMinimapOpen] = useState(true);

  const handleExitToLobby = useCallback(() => {
    engine.saveToStorage();
    document.documentElement.classList.remove('dark');
    onExit?.();
  }, [engine, onExit]);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info', duration = 3000) => {
      const id = toastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, duration);
    },
    []
  );

  useEffect(() => {
    toolRef.current = tool;
  }, [tool]);

  useEffect(() => {
    brushRef.current = brushSize;
  }, [brushSize]);

  useEffect(() => {
    viewRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    darkRef.current = dark;
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  // Clean up theme class and persist city state when leaving SerotoninCities
  useEffect(() => {
    return () => {
      engine.saveToStorage();
      document.documentElement.classList.remove('dark');
    };
  }, [engine]);

  const fitView = useCallback(() => {
    const { w, h } = sizeRef.current;
    const z = clamp(w / 960, 0.65, 1.15);
    camRef.current = {
      z,
      x: w / 2 - 80 * z,
      y: h / 2 - 1420 * z,
    };
  }, []);

  const jumpToGrid = useCallback((gx: number, gy: number) => {
    const { w, h } = sizeRef.current;
    const z = camRef.current.z;
    const wx = ((gx - gy) * TILE_W) / 2;
    const wy = ((gx + gy) * TILE_H) / 2;
    camRef.current = {
      z,
      x: w / 2 - wx * z,
      y: h / 2 - wy * z,
    };
  }, []);

  const zoomAt = useCallback((px: number, py: number, factor: number) => {
    const cam = camRef.current;
    const nextZ = clamp(cam.z * factor, 0.3, 2.6);
    const k = nextZ / cam.z;
    camRef.current = {
      z: nextZ,
      x: px - (px - cam.x) * k,
      y: py - (py - cam.y) * k,
    };
  }, []);

  const refreshInspect = useCallback(() => {
    const target = selectedRef.current ?? hoverRef.current;
    if (!target) {
      setInspectInfo(null);
      return;
    }
    setInspectInfo(engine.inspectTile(target.x, target.y));
  }, [engine]);

  // Initial load from autosave & callbacks
  useEffect(() => {
    engine.onMilestone = (pop) => {
      soundFX.playMilestone();
      pushToast(`祝・人口 ${pop.toLocaleString()} 人を達成しました！`, 'milestone', 4500);
      engine.saveToStorage();
    };
    engine.onDeficit = () => {
      pushToast('資金が赤字です。税率を上げるか支出・融資を見直しましょう', 'warn', 4000);
    };
    engine.onLoanPaidOff = (label) => {
      soundFX.playMilestone();
      pushToast(`融資「${label}」を完済しました！`, 'milestone', 3800);
    };
    engine.onMissionComplete = (m) => {
      soundFX.playCoin();
      pushToast(`ミッション達成「${m.title}」 +$${m.reward.toLocaleString()}`, 'milestone', 4200);
      engine.saveToStorage();
    };

    engine.loadFromStorage();
    setCityName(engine.cityName);
    setHud(engine.getHudSnapshot());
  }, [engine, pushToast]);

  // Auto-save interval & page visibility save
  useEffect(() => {
    const timer = window.setInterval(() => {
      engine.saveToStorage();
    }, 12000);
    const handleHide = () => {
      engine.saveToStorage();
    };
    window.addEventListener('beforeunload', handleHide);
    document.addEventListener('visibilitychange', handleHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', handleHide);
      document.removeEventListener('visibilitychange', handleHide);
    };
  }, [engine]);

  // ResizeObserver & main animation loop
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let initializedFit = false;
    const handleResize = () => {
      const r = stage.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, r.width);
      const h = Math.max(1, r.height);
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      if (!initializedFit) {
        initializedFit = true;
        fitView();
      }
    };

    handleResize();
    const ro = new ResizeObserver(handleResize);
    ro.observe(stage);

    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    let simTime = 0;
    let frameCount = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      simTime += dt;

      if (engine.speed > 0) {
        acc += dt * engine.speed;
        while (acc > 0.35) {
          acc -= 0.35;
          engine.tick();
        }
      }

      engine.updateCars(dt);

      const { w, h, dpr } = sizeRef.current;
      renderCity({
        ctx,
        engine,
        cam: camRef.current,
        width: w,
        height: h,
        dpr,
        time: simTime,
        view: viewRef.current,
        tool: toolRef.current,
        brushSize: brushRef.current,
        hover: hoverRef.current,
        selectedTile: selectedRef.current,
        dark: darkRef.current,
      });

      if (frameCount++ % 6 === 0) {
        setHud(engine.getHudSnapshot());
        const t = selectedRef.current ?? hoverRef.current;
        if (t) {
          setInspectInfo(engine.inspectTile(t.x, t.y));
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [engine, fitView]);

  const pickCell = useCallback((clientX: number, clientY: number): GridPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const { w, h } = sizeRef.current;
    const cam = camRef.current;
    const wx = (((clientX - r.left) * w) / r.width - cam.x) / cam.z;
    const wy = (((clientY - r.top) * h) / r.height - cam.y) / cam.z;
    const x = Math.floor((wy / (TILE_H / 2) + wx / (TILE_W / 2)) / 2);
    const y = Math.floor((wy / (TILE_H / 2) - wx / (TILE_W / 2)) / 2);
    return x >= 0 && y >= 0 && x < GRID_SIZE && y < GRID_SIZE ? { x, y } : null;
  }, []);

  const applyPaint = useCallback(
    (pt: GridPoint | null, first: boolean) => {
      if (!pt) return;
      const curTool = toolRef.current;
      const res = engine.paintStroke(
        first ? null : lastCellRef.current,
        pt,
        curTool,
        brushRef.current,
        first
      );
      lastCellRef.current = pt;

      if (res.expanded) {
        soundFX.playExpand();
        if (res.infoToast) pushToast(res.infoToast, 'info', 4200);
        engine.saveToStorage();
      } else if (res.demolished > 0) {
        soundFX.playDemolish();
      } else if (res.bridgesBuilt > 0) {
        soundFX.playPlace('bridge');
      } else if (res.placed > 0) {
        if (curTool === 1) soundFX.playPlace('road');
        else if (curTool === 5 || curTool === 15) soundFX.playPlace('park');
        else if (curTool === 13 || curTool === 14 || curTool === 18 || curTool === 19) soundFX.playExpand();
        else if (curTool === 6 || curTool === 7 || curTool === 16 || (typeof curTool === 'number' && curTool >= 10)) {
          soundFX.playPlace('utility');
        } else soundFX.playPlace('zone');
      } else if (res.errorToast) {
        soundFX.playError();
        pushToast(res.errorToast, 'warn', 2600);
      }

      if (res.placed > 0 || res.demolished > 0 || res.expanded) {
        setHud(engine.getHudSnapshot());
      }
    },
    [engine, pushToast]
  );

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: clientX, y: clientY };
    const r = canvas.getBoundingClientRect();
    const { w, h } = sizeRef.current;
    return {
      x: ((clientX - r.left) * w) / Math.max(1, r.width),
      y: ((clientY - r.top) * h) / Math.max(1, r.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size >= 2) {
      wasMultiTouchRef.current = true;
      paintingRef.current = false;
      panRef.current = null;
      const pts = Array.from(pointersRef.current.values());
      const p1 = toCanvasCoords(pts[0].x, pts[0].y);
      const p2 = toCanvasCoords(pts[1].x, pts[1].y);
      pinchRef.current = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
      };
      return;
    }

    wasMultiTouchRef.current = false;
    const cell = pickCell(e.clientX, e.clientY);
    hoverRef.current = cell;
    refreshInspect();

    if (e.button === 1 || e.button === 2 || toolRef.current === 'p') {
      panRef.current = { x: e.clientX, y: e.clientY, moved: false };
    } else {
      paintingRef.current = true;
      lastCellRef.current = null;
      applyPaint(cell, true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const p1 = toCanvasCoords(pts[0].x, pts[0].y);
      const p2 = toCanvasCoords(pts[1].x, pts[1].y);
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;

      if (pinchRef.current) {
        camRef.current.x += midX - pinchRef.current.midX;
        camRef.current.y += midY - pinchRef.current.midY;
        if (pinchRef.current.dist > 4 && dist > 4) {
          zoomAt(midX, midY, dist / pinchRef.current.dist);
        }
      }
      pinchRef.current = { dist, midX, midY };
      return;
    }

    const cell = pickCell(e.clientX, e.clientY);
    hoverRef.current = cell;

    if (panRef.current) {
      const dx = e.clientX - panRef.current.x;
      const dy = e.clientY - panRef.current.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        panRef.current.moved = true;
      }
      camRef.current.x += dx;
      camRef.current.y += dy;
      panRef.current.x = e.clientX;
      panRef.current.y = e.clientY;
    } else if (paintingRef.current && !wasMultiTouchRef.current) {
      applyPaint(cell, false);
    }

    if (!selectedRef.current) {
      refreshInspect();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }

    if (
      !wasMultiTouchRef.current &&
      pointersRef.current.size === 0 &&
      panRef.current &&
      !panRef.current.moved &&
      toolRef.current === 'p' &&
      e.button === 0
    ) {
      const cell = pickCell(e.clientX, e.clientY);
      if (cell) {
        selectedRef.current = cell;
        setLockedInspect(true);
        setInspectInfo(engine.inspectTile(cell.x, cell.y));
      } else {
        selectedRef.current = null;
        setLockedInspect(false);
        setInspectInfo(null);
      }
    }

    if (pointersRef.current.size === 0) {
      wasMultiTouchRef.current = false;
    }
    paintingRef.current = false;
    panRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 0.89);
  };

  const handleQuickSave = useCallback(() => {
    const ok = engine.saveToStorage();
    if (ok) {
      soundFX.playPlace('park');
      pushToast(`「${engine.cityName}」を保存しました`, 'info', 2200);
    } else {
      soundFX.playError();
      pushToast('保存に失敗しました', 'warn', 2600);
    }
  }, [engine, pushToast]);

  const handleSetSpeed = useCallback(
    (s: GameSpeed) => {
      engine.speed = s;
      setSpeed(s);
      setHud(engine.getHudSnapshot());
    },
    [engine]
  );

  const handleSetTax = useCallback(
    (t: number) => {
      engine.tax = t;
      setHud(engine.getHudSnapshot());
    },
    [engine]
  );

  const handleToggleBrush = useCallback(() => {
    setBrushSize((prev) => {
      const next = prev === 1 ? 3 : 1;
      pushToast(
        next === 1 ? 'ブラシサイズ: 1×1 マス' : 'ブラシサイズ: 3×3 マス（住宅・商業・工業・公園）',
        'info',
        2200
      );
      return next;
    });
  }, [pushToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleQuickSave();
        return;
      }

      if (e.key === 'Escape') {
        if (saveModalOpen) setSaveModalOpen(false);
        else if (budgetOpen) setBudgetOpen(false);
        else if (missionsOpen) setMissionsOpen(false);
        else if (screen === 'TITLE' && onExit) handleExitToLobby();
        else {
          selectedRef.current = null;
          setLockedInspect(false);
          refreshInspect();
        }
        return;
      }

      if (screen === 'TITLE') return;

      const step = 44;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || k === 'a') camRef.current.x += step;
      else if (e.key === 'ArrowRight' || k === 'd') camRef.current.x -= step;
      else if (e.key === 'ArrowUp' || k === 'w') camRef.current.y += step;
      else if (e.key === 'ArrowDown' || k === 's') camRef.current.y -= step;
      else if (e.key === ' ') {
        e.preventDefault();
        handleSetSpeed(engine.speed === 0 ? 1 : 0);
      } else if (k === 'b') {
        handleToggleBrush();
      } else if (k === 'm') {
        setMinimapOpen((v) => !v);
      } else {
        const matchedTool = TOOLS.find((t) => t.shortcut.toLowerCase() === k);
        if (matchedTool) setTool(matchedTool.id);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    budgetOpen,
    engine,
    handleExitToLobby,
    handleQuickSave,
    handleSetSpeed,
    handleToggleBrush,
    missionsOpen,
    onExit,
    refreshInspect,
    saveModalOpen,
    screen,
  ]);

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      soundFX.muted = next;
      try {
        localStorage.setItem(SOUND_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleRenameCity = (name: string) => {
    engine.cityName = name;
    setCityName(name);
  };

  const handleSaveSlot = (idx: 0 | 1 | 2) => {
    const rec = saveToSlot(idx, engine, cityName);
    if (rec) {
      setSaveSlots(listSaveSlots());
      soundFX.playPlace('park');
      pushToast(`スロット #${idx + 1}「${rec.name}」に保存しました`, 'info', 2500);
    } else {
      soundFX.playError();
      pushToast('スロットへの保存に失敗しました', 'warn', 2500);
    }
  };

  const handleLoadSlot = (idx: 0 | 1 | 2) => {
    const rec = loadFromSlot(idx, engine);
    if (rec) {
      setCityName(engine.cityName);
      setSpeed(engine.speed);
      setHud(engine.getHudSnapshot());
      setSaveModalOpen(false);
      setScreen('PLAYING');
      fitView();
      soundFX.playExpand();
      pushToast(`スロット #${idx + 1}「${rec.name}」をロードしました`, 'info', 2600);
    } else {
      soundFX.playError();
      pushToast('データの読み込みに失敗しました', 'warn', 2600);
    }
  };

  const handleDeleteSlot = (idx: 0 | 1 | 2) => {
    deleteSlot(idx);
    setSaveSlots(listSaveSlots());
    pushToast(`スロット #${idx + 1} を削除しました`, 'info', 2000);
  };

  const handleLoadAutoSave = () => {
    const ok = engine.loadFromStorage();
    if (ok) {
      setCityName(engine.cityName);
      setSpeed(engine.speed);
      setHud(engine.getHudSnapshot());
      setSaveModalOpen(false);
      setScreen('PLAYING');
      fitView();
      soundFX.playExpand();
      pushToast(`オートセーブ「${engine.cityName}」を復元しました`, 'info', 2600);
    } else {
      soundFX.playError();
      pushToast('オートセーブデータが見つかりません', 'warn', 2500);
    }
  };

  const handleContinueFromTitle = () => {
    setScreen('PLAYING');
    fitView();
    soundFX.playExpand();
    pushToast(`「${engine.cityName}」を再開しました`, 'info', 2600);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (engine.importPayload(parsed)) {
        engine.saveToStorage();
        setCityName(engine.cityName);
        setSpeed(engine.speed);
        setHud(engine.getHudSnapshot());
        setSaveModalOpen(false);
        setScreen('PLAYING');
        fitView();
        soundFX.playExpand();
        pushToast(`「${engine.cityName}」をインポートしました`, 'info', 2800);
      } else {
        soundFX.playError();
        pushToast('無効なセーブファイル形式です', 'warn', 2800);
      }
    } catch {
      soundFX.playError();
      pushToast('ファイルの読み込みに失敗しました', 'warn', 2800);
    }
  };

  const handleNewCity = (customName = 'ニュータウン') => {
    engine.initNewMap();
    engine.cityName = customName;
    engine.saveToStorage();
    setCityName(engine.cityName);
    setSpeed(engine.speed);
    setHud(engine.getHudSnapshot());
    selectedRef.current = null;
    setLockedInspect(false);
    setInspectInfo(null);
    setSaveModalOpen(false);
    setScreen('PLAYING');
    fitView();
    soundFX.playExpand();
    pushToast('灰色の太いハイウェイから道路を引いて街を外とつなごう', 'info', 5000);
  };

  const handleTakeLoan = (offerId: string) => {
    const res = engine.takeLoan(offerId);
    if (res.ok && res.loan) {
      soundFX.playExpand();
      setHud(engine.getHudSnapshot());
      engine.saveToStorage();
      pushToast(
        `${res.loan.label}（+$${res.loan.principal.toLocaleString()}）を借り入れました`,
        'info',
        3200
      );
    } else if (res.error) {
      soundFX.playError();
      pushToast(res.error, 'warn', 2800);
    }
  };

  const handleRepayLoan = (loanId: string) => {
    const res = engine.repayLoan(loanId);
    if (res.ok) {
      soundFX.playMilestone();
      setHud(engine.getHudSnapshot());
      engine.saveToStorage();
      pushToast('融資を一括返済しました！', 'milestone', 3000);
    } else if (res.error) {
      soundFX.playError();
      pushToast(res.error, 'warn', 2800);
    }
  };

  const handleToggleOrdinance = (id: OrdinanceId) => {
    const res = engine.toggleOrdinance(id);
    soundFX.playPlace(res.active ? 'park' : 'road');
    setHud(engine.getHudSnapshot());
    engine.saveToStorage();
    pushToast(
      res.active ? `条例「${res.def.name}」を施行しました` : `条例「${res.def.name}」を解除しました`,
      res.active ? 'info' : 'info',
      2400
    );
  };

  const autoSaveMeta = getAutoSaveMeta();

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#dbe7ee] dark:bg-[#0e1722] text-slate-900 dark:text-slate-100 select-none antialiased">
      <TopHud
        hud={hud}
        cityName={cityName}
        speed={speed}
        muted={muted}
        dark={dark}
        missionsOpen={missionsOpen}
        onSetSpeed={handleSetSpeed}
        onSetTax={handleSetTax}
        onToggleMute={handleToggleMute}
        onToggleTheme={() => setDark((d) => !d)}
        onToggleMissions={() => setMissionsOpen((v) => !v)}
        onOpenBudget={() => {
          setBudgetTab('budget');
          setBudgetOpen(true);
        }}
        onOpenPolicies={() => {
          setBudgetTab('policies');
          setBudgetOpen(true);
        }}
        onOpenLoans={() => {
          setBudgetTab('loans');
          setBudgetOpen(true);
        }}
        onOpenSaveLoad={() => {
          setSaveSlots(listSaveSlots());
          setSaveModalOpen(true);
        }}
        onQuickSave={handleQuickSave}
        onOpenTitle={() => {
          engine.saveToStorage();
          setSaveSlots(listSaveSlots());
          setScreen('TITLE');
        }}
        onExit={onExit ? handleExitToLobby : undefined}
      />

      <main ref={stageRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`absolute inset-0 w-full h-full touch-none block ${
            tool === 'p' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
          }`}
        />

        {screen === 'PLAYING' && (
          <StageOverlays
            engine={engine}
            camRef={camRef}
            viewportSize={sizeRef.current}
            dark={dark}
            advisorText={hud.advisorText}
            advisorTone={hud.advisorTone}
            viewMode={viewMode}
            brushSize={brushSize}
            inspectInfo={inspectInfo}
            lockedInspect={lockedInspect}
            toasts={toasts}
            missions={hud.missions}
            missionsOpen={missionsOpen}
            minimapOpen={minimapOpen}
            onSetViewMode={setViewMode}
            onFitView={fitView}
            onToggleBrush={handleToggleBrush}
            onClearInspect={() => {
              selectedRef.current = null;
              setLockedInspect(false);
              setInspectInfo(null);
            }}
            onToggleMissions={() => setMissionsOpen((v) => !v)}
            onToggleMinimap={() => setMinimapOpen((v) => !v)}
            onJumpToGrid={jumpToGrid}
          />
        )}
      </main>

      <BuildDock
        activeTool={tool}
        expandCost={hud.expandCost}
        money={hud.money}
        onSelectTool={setTool}
      />

      {screen === 'TITLE' && !saveModalOpen && (
        <StartScreen
          hasAutoSave={Boolean(autoSaveMeta)}
          autoSaveName={autoSaveMeta?.name}
          autoSaveYearMonth={
            autoSaveMeta ? `${autoSaveMeta.year}年${autoSaveMeta.month}月` : undefined
          }
          defaultCityName={cityName}
          slots={saveSlots}
          onContinueAutoSave={handleContinueFromTitle}
          onStartNewCity={handleNewCity}
          onOpenSaveSlots={() => {
            setSaveSlots(listSaveSlots());
            setSaveModalOpen(true);
          }}
          onExit={onExit ? handleExitToLobby : undefined}
        />
      )}

      <BudgetModal
        open={budgetOpen}
        initialTab={budgetTab}
        hud={hud}
        cityName={cityName}
        onClose={() => setBudgetOpen(false)}
        onTakeLoan={handleTakeLoan}
        onRepayLoan={handleRepayLoan}
        onToggleOrdinance={handleToggleOrdinance}
      />

      <SaveLoadModal
        open={saveModalOpen}
        cityName={cityName}
        slots={saveSlots}
        hasAutoSave={Boolean(autoSaveMeta)}
        onClose={() => setSaveModalOpen(false)}
        onRenameCity={handleRenameCity}
        onSaveSlot={handleSaveSlot}
        onLoadSlot={handleLoadSlot}
        onDeleteSlot={handleDeleteSlot}
        onLoadAutoSave={handleLoadAutoSave}
        onExportJson={() => {
          exportCityJson(engine);
          pushToast('セーブファイルを書き出しました', 'info', 2200);
        }}
        onImportJson={handleImportJson}
        onNewCity={() => handleNewCity('ニュータウン')}
      />
    </div>
  );
}
