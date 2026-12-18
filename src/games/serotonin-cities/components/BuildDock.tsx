import { useState } from 'react';
import { TOOLS } from '../game/constants';
import type { ToolCategory, ToolId } from '../game/types';
import { FacilityIcon } from './FacilityIcon';

interface BuildDockProps {
  activeTool: ToolId;
  expandCost: number;
  money: number;
  onSelectTool: (id: ToolId) => void;
}

const CATEGORIES: { id: ToolCategory; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'basic', label: '区画・道' },
  { id: 'civic', label: '大型・公共' },
  { id: 'infra', label: 'インフラ' },
];

export function BuildDock({ activeTool, expandCost, money, onSelectTool }: BuildDockProps) {
  const [category, setCategory] = useState<ToolCategory>('all');

  const visibleTools =
    category === 'all' ? TOOLS : TOOLS.filter((t) => t.category === category || t.id === 'p');

  return (
    <nav
      aria-label="建築ツール"
      className="w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center gap-3 z-20 shrink-0"
    >
      {/* Category Segmented Filter */}
      <div
        className="hidden md:flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
        role="group"
        aria-label="ツールカテゴリ"
      >
        {CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      {/* Tools Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto touch-pan-x no-scrollbar flex-1">
        {visibleTools.map((t) => {
          const active = activeTool === t.id;
          const displayCost = t.id === 'x' ? expandCost : t.cost;
          const unaffordable = displayCost > 0 && money < displayCost;

          return (
            <button
              key={String(t.id)}
              type="button"
              onClick={() => onSelectTool(t.id)}
              title={`${t.name} (${t.shortDesc}) [キー: ${t.shortcut}]`}
              className={`group relative flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-left transition-all duration-150 shrink-0 min-h-[48px] ${
                active
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                  : 'bg-white dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <FacilityIcon toolId={t.id} name={t.name} active={active} />
              <div className="flex flex-col leading-tight min-w-[46px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold whitespace-nowrap">{t.name}</span>
                  <span
                    className={`text-[10px] font-mono-nums ${
                      active ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {t.shortcut}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`text-[11px] font-mono-nums whitespace-nowrap ${
                      active
                        ? 'text-emerald-50'
                        : unaffordable
                        ? 'text-rose-500 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {displayCost > 0 ? `$${displayCost.toLocaleString()}` : '無料'}
                  </span>
                  {t.size === 2 && (
                    <span
                      className={`text-[10px] font-mono-nums whitespace-nowrap ${
                        active ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      2×2
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
