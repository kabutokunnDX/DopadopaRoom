import {
  ArrowLeft,
  BarChart3,
  FastForward,
  Home,
  Landmark,
  Moon,
  Pause,
  Play,
  Save,
  ScrollText,
  SkipForward,
  Sun,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameSpeed, HudSnapshot } from '../game/types';

interface TopHudProps {
  hud: HudSnapshot;
  cityName: string;
  speed: GameSpeed;
  muted: boolean;
  dark: boolean;
  missionsOpen: boolean;
  onSetSpeed: (s: GameSpeed) => void;
  onSetTax: (t: number) => void;
  onToggleMute: () => void;
  onToggleTheme: () => void;
  onToggleMissions: () => void;
  onOpenBudget: () => void;
  onOpenPolicies: () => void;
  onOpenLoans: () => void;
  onOpenSaveLoad: () => void;
  onQuickSave: () => void;
  onOpenTitle: () => void;
  onExit?: () => void;
}

function DemandMeter({ label, value }: { label: string; value: number }) {
  const leftPct = value >= 0 ? 50 : 50 + value * 50;
  const widthPct = Math.abs(value) * 50;
  const positive = value >= 0;

  return (
    <div className="flex items-center gap-1.5" title={`${label}需要: ${Math.round(value * 100)}%`}>
      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{label}</span>
      <div className="relative w-10 h-2 bg-slate-200 dark:bg-slate-700 rounded-sm overflow-hidden">
        <div
          className={`absolute top-0 bottom-0 transition-all duration-200 ${
            positive ? 'bg-emerald-500' : 'bg-rose-500'
          }`}
          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
        />
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-400 dark:bg-slate-500" />
      </div>
    </div>
  );
}

export function TopHud({
  hud,
  cityName,
  speed,
  muted,
  dark,
  missionsOpen,
  onSetSpeed,
  onSetTax,
  onToggleMute,
  onToggleTheme,
  onToggleMissions,
  onOpenBudget,
  onOpenPolicies,
  onOpenLoans,
  onOpenSaveLoad,
  onQuickSave,
  onOpenTitle,
  onExit,
}: TopHudProps) {
  return (
    <header className="w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 z-20 shrink-0">
      {/* Left: Brand & Primary City Metrics */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex items-baseline gap-2 pr-2 border-r border-slate-200 dark:border-slate-800">
          <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {cityName}
          </h1>
          <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {hud.rank}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenBudget}
          className="flex items-baseline gap-1.5 text-left rounded-md px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          title="クリックして予算・統計の詳細を見る"
        >
          <span className="text-xs text-slate-500 dark:text-slate-400">資金</span>
          <span
            className={`text-sm font-semibold font-mono-nums ${
              hud.money < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            ${hud.money.toLocaleString()}
          </span>
          {hud.day >= 30 && (
            <span
              className={`text-xs font-mono-nums ${
                hud.lastNet >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              ({hud.lastNet >= 0 ? '+' : ''}
              {hud.lastNet.toLocaleString()})
            </span>
          )}
        </button>

        {hud.totalDebt > 0 && (
          <button
            type="button"
            onClick={onOpenLoans}
            className="flex items-baseline gap-1 text-left rounded-md px-1.5 py-0.5 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap"
            title="借入残高・返済を見る"
          >
            <span className="text-xs">借入</span>
            <span className="text-xs font-semibold font-mono-nums">
              ${hud.totalDebt.toLocaleString()}
            </span>
          </button>
        )}

        <div className="flex items-baseline gap-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">人口</span>
          <span className="text-sm font-semibold font-mono-nums text-slate-900 dark:text-slate-100">
            {Math.round(hud.stats.pop).toLocaleString()}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5">
          <span className="text-xs text-slate-500 dark:text-slate-400">年月</span>
          <span className="text-sm font-medium font-mono-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
            {hud.year}年{hud.month}月
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
          <span className="whitespace-nowrap">
            幸福度{' '}
            <strong className="font-mono-nums text-slate-900 dark:text-slate-100">
              {Math.round(hud.stats.hap)}%
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span className="whitespace-nowrap">
            集客{' '}
            <strong className="font-mono-nums text-slate-900 dark:text-slate-100">
              {hud.stats.totalVisitors.toLocaleString()}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            ·
          </span>
          <span className="whitespace-nowrap">
            車両{' '}
            <strong className="font-mono-nums text-slate-900 dark:text-slate-100">
              {hud.carCount}
            </strong>
          </span>
        </div>
      </div>

      {/* Center / Right: RCI Demand, Tax, Speed, Utility Actions */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2.5 px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
          <DemandMeter label="住" value={hud.demand[0]} />
          <DemandMeter label="商" value={hud.demand[1]} />
          <DemandMeter label="工" value={hud.demand[2]} />
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
          <span>税率</span>
          <input
            type="range"
            min={0}
            max={20}
            value={hud.tax}
            onChange={(e) => onSetTax(Number(e.target.value))}
            className="w-16 accent-emerald-600 cursor-pointer"
          />
          <span className="font-mono-nums font-semibold w-8 text-right text-slate-900 dark:text-slate-100">
            {hud.tax}%
          </span>
        </label>

        {/* Speed Controls */}
        <div
          className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
          role="group"
          aria-label="シミュレーション速度"
        >
          {(
            [
              { s: 0, label: '一時停止', icon: <Pause className="w-3.5 h-3.5" /> },
              { s: 1, label: '標準速度', icon: <Play className="w-3.5 h-3.5" /> },
              { s: 2, label: '2倍速', icon: <FastForward className="w-3.5 h-3.5" /> },
              { s: 4, label: '4倍速', icon: <SkipForward className="w-3.5 h-3.5" /> },
            ] as const
          ).map(({ s, label, icon }) => {
            const active = speed === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onSetSpeed(s)}
                title={label}
                aria-label={label}
                className={`px-2 py-1 rounded-md text-xs font-medium transition-colors flex items-center justify-center ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {icon}
              </button>
            );
          })}
        </div>

        {/* Utility Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleMissions}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              missionsOpen
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="市長ミッション一覧を開く"
          >
            <Target className="w-3.5 h-3.5" />
            <span className="font-mono-nums">
              目標 {hud.completedMissionCount}/{hud.missions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenPolicies}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="都市条例の制定・管理"
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              条例{hud.activeOrdinances.length > 0 ? `(${hud.activeOrdinances.length})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenBudget}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="予算と都市統計"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">統計</span>
          </button>

          <button
            type="button"
            onClick={onOpenLoans}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="融資・借金"
          >
            <Landmark className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">融資</span>
          </button>

          <button
            type="button"
            onClick={onQuickSave}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            title="現在の街をオートセーブ"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">保存</span>
          </button>

          <button
            type="button"
            onClick={onOpenSaveLoad}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap"
          >
            セーブ管理
          </button>

          <button
            type="button"
            onClick={onOpenTitle}
            title="スタート画面に戻る"
            aria-label="スタート画面に戻る"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Home className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            title={muted ? '効果音をオン' : '効果音をミュート'}
            aria-label={muted ? '効果音をオン' : '効果音をミュート'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={dark ? 'ライトモードへ切替' : 'ダークモードへ切替'}
            aria-label={dark ? 'ライトモードへ切替' : 'ダークモードへ切替'}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              title="DopadopaRoomへ戻る"
              aria-label="DopadopaRoomへ戻る"
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ロビー</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
