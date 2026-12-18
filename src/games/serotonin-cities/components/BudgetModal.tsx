import { useEffect, useState } from 'react';
import { CheckCircle2, Landmark, ScrollText, X } from 'lucide-react';
import { LOAN_OFFERS, MAX_ACTIVE_LOANS, MAX_TOTAL_DEBT, MILESTONES, ORDINANCES } from '../game/constants';
import type { HudSnapshot, OrdinanceId } from '../game/types';

interface BudgetModalProps {
  open: boolean;
  initialTab?: 'budget' | 'policies' | 'loans';
  hud: HudSnapshot;
  cityName: string;
  onClose: () => void;
  onTakeLoan: (offerId: string) => void;
  onRepayLoan: (loanId: string) => void;
  onToggleOrdinance: (id: OrdinanceId) => void;
}

export function BudgetModal({
  open,
  initialTab = 'budget',
  hud,
  cityName,
  onClose,
  onTakeLoan,
  onRepayLoan,
  onToggleOrdinance,
}: BudgetModalProps) {
  const [tab, setTab] = useState<'budget' | 'policies' | 'loans'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const { budget, stats } = hud;
  const jobsTotal = Math.round(stats.cj + stats.ij);
  const unempPct = Math.round(stats.un * 100);
  const jamPct = Math.round(hud.jam * 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {cityName} — 財政・条例・融資
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-nums">
              {hud.year}年{hud.month}月 · {hud.rank} · 開放エリア {hud.ownedChunks}/{hud.totalChunks}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="px-5 pt-3 pb-0 flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('budget')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              tab === 'budget'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            予算・都市統計
          </button>
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'policies'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>都市条例</span>
            {hud.activeOrdinances.length > 0 && (
              <span className="font-mono-nums text-[11px] text-emerald-600 dark:text-emerald-400">
                ({hud.activeOrdinances.length})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setTab('loans')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap ${
              tab === 'loans'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>融資・借金</span>
            {hud.totalDebt > 0 && (
              <span className="font-mono-nums text-[11px] text-amber-600 dark:text-amber-400">
                (${hud.totalDebt.toLocaleString()})
              </span>
            )}
          </button>
        </div>

        {tab === 'budget' ? (
          <div className="p-5 space-y-6 max-h-[70vh] overflow-y-auto overlay-scroll">
            {/* Revenue & Upkeep Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    月次税収（税率 {hud.tax}%）
                  </h3>
                  <span className="text-sm font-bold font-mono-nums text-emerald-600 dark:text-emerald-400">
                    +${budget.totalIncome.toLocaleString()}
                  </span>
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>住宅税 ({budget.counts.resBuildings}棟)</dt>
                    <dd className="font-mono-nums">+${budget.resTax.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>商業税 ({budget.counts.comBuildings}棟)</dt>
                    <dd className="font-mono-nums">+${budget.comTax.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>工業税 ({budget.counts.indBuildings}棟)</dt>
                    <dd className="font-mono-nums">+${budget.indTax.toLocaleString()}</dd>
                  </div>
                </dl>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="flex items-baseline justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200">月次支出</h3>
                  <span className="text-sm font-bold font-mono-nums text-rose-600 dark:text-rose-400">
                    -${budget.totalUpkeep.toLocaleString()}
                  </span>
                </div>
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>道路維持 ({budget.counts.roads}マス)</dt>
                    <dd className="font-mono-nums">-${budget.roadUpkeep.toLocaleString()}</dd>
                  </div>
                  {budget.counts.bridges > 0 && (
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <dt>橋梁維持 ({budget.counts.bridges}マス)</dt>
                      <dd className="font-mono-nums">-${budget.bridgeUpkeep.toLocaleString()}</dd>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>
                      発電所 (火{budget.counts.powerPlants} / クリーン{budget.counts.solarPlants})
                    </dt>
                    <dd className="font-mono-nums">-${budget.powerUpkeep.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>給水塔 ({budget.counts.waterTowers}基)</dt>
                    <dd className="font-mono-nums">-${budget.waterUpkeep.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>公園 ({budget.counts.parks}区画)</dt>
                    <dd className="font-mono-nums">-${budget.parkUpkeep.toLocaleString()}</dd>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300">
                    <dt>
                      公共・大型施設 (
                      {budget.counts.schools +
                        budget.counts.hospitals +
                        budget.counts.fireStations +
                        budget.counts.stations +
                        budget.counts.malls +
                        budget.counts.universities +
                        budget.counts.stadiums +
                        budget.counts.plazas +
                        budget.counts.cityHalls}
                      件)
                    </dt>
                    <dd className="font-mono-nums">-${budget.civicUpkeep.toLocaleString()}</dd>
                  </div>
                  {budget.ordinanceUpkeep > 0 && (
                    <div className="flex justify-between text-sky-600 dark:text-sky-400">
                      <dt>都市条例コスト ({hud.activeOrdinances.length}件)</dt>
                      <dd className="font-mono-nums">-${budget.ordinanceUpkeep.toLocaleString()}</dd>
                    </div>
                  )}
                  {budget.loanPayment > 0 && (
                    <div className="flex justify-between text-amber-600 dark:text-amber-400 font-medium">
                      <dt>ローン返済 ({hud.activeLoans.length}件)</dt>
                      <dd className="font-mono-nums">-${budget.loanPayment.toLocaleString()}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>

            {/* Landmark Counts Summary */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 px-1">
              <span>学校 {budget.counts.schools}</span>
              <span aria-hidden="true">·</span>
              <span>病院 {budget.counts.hospitals}</span>
              <span aria-hidden="true">·</span>
              <span>防災署 {budget.counts.fireStations}</span>
              <span aria-hidden="true">·</span>
              <span>交通ハブ駅 {budget.counts.stations}</span>
              <span aria-hidden="true">·</span>
              <span>大型モール {budget.counts.malls}</span>
              <span aria-hidden="true">·</span>
              <span>大学 {budget.counts.universities}</span>
              <span aria-hidden="true">·</span>
              <span>スタジアム {budget.counts.stadiums}</span>
              <span aria-hidden="true">·</span>
              <span>中央広場 {budget.counts.plazas}</span>
              <span aria-hidden="true">·</span>
              <span>市庁舎タワー {budget.counts.cityHalls}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                総集客 {stats.totalVisitors.toLocaleString()}人
              </span>
            </div>

            {/* Net Summary & Key Indicators */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">月間収支見込</div>
                <div
                  className={`text-base font-bold font-mono-nums mt-0.5 ${
                    budget.netMonthly >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {budget.netMonthly >= 0 ? '+' : ''}${budget.netMonthly.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">雇用枠 (商/工)</div>
                <div className="text-base font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {jobsTotal.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">失業率</div>
                <div className="text-base font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {unempPct}%
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">道路混雑度</div>
                <div className="text-base font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {jamPct}%
                </div>
              </div>
            </div>

            {/* Milestones */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2.5">
                人口マイルストーン
              </h3>
              <div className="flex flex-wrap gap-2">
                {MILESTONES.map((m) => {
                  const done = hud.reachedMilestones.includes(m) || stats.pop >= m;
                  return (
                    <div
                      key={m}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-mono-nums ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {done && <CheckCircle2 className="w-3.5 h-3.5" />}
                      <span>{m.toLocaleString()}人</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : tab === 'policies' ? (
          <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto overlay-scroll">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>街の方向性を決める都市条例をいつでも施行・解除できます</span>
              <span className="font-mono-nums font-semibold text-slate-900 dark:text-slate-100">
                月額合計: -${budget.ordinanceUpkeep.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ORDINANCES.map((ord) => {
                const active = hud.activeOrdinances.includes(ord.id);
                const monthlyCost = Math.round(ord.baseCost + stats.pop * ord.perPopCost);
                return (
                  <div
                    key={ord.id}
                    className={`p-4 rounded-xl border flex flex-col justify-between gap-3 transition-colors ${
                      active
                        ? 'border-emerald-500/60 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {ord.name}
                        </span>
                        <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
                          -${monthlyCost.toLocaleString()}/月
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ord.desc}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleOrdinance(ord.id)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {active ? '施行中（クリックで解除）' : '条例を施行する'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-5 max-h-[70vh] overflow-y-auto overlay-scroll">
            {/* Debt Summary */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">現在の借入残高</div>
                <div className="text-lg font-bold font-mono-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  ${hud.totalDebt.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                    / 上限 ${MAX_TOTAL_DEBT.toLocaleString()}（最大{MAX_ACTIVE_LOANS}件）
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">毎月の返済額</div>
                <div className="text-base font-bold font-mono-nums text-amber-600 dark:text-amber-400 mt-0.5">
                  -${budget.loanPayment.toLocaleString()} / 月
                </div>
              </div>
            </div>

            {/* Loan Offers */}
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2.5">
                新規融資の申し込み
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {LOAN_OFFERS.map((offer) => {
                  const disabled =
                    hud.activeLoans.length >= MAX_ACTIVE_LOANS ||
                    hud.totalDebt + offer.amount > MAX_TOTAL_DEBT;
                  return (
                    <div
                      key={offer.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3 bg-white dark:bg-slate-900"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {offer.label}
                        </div>
                        <div className="text-lg font-bold font-mono-nums text-emerald-600 dark:text-emerald-400 mt-1">
                          +${offer.amount.toLocaleString()}
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-nums">
                          <div>期間: {offer.termMonths}ヶ月 · 利率 {Math.round(offer.interestRate * 100)}%</div>
                          <div>毎月返済: -${offer.monthlyPayment.toLocaleString()}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onTakeLoan(offer.id)}
                        className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        借り入れる
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Loans */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2.5">
                返済中の融資（{hud.activeLoans.length}件）
              </h3>
              {hud.activeLoans.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  現在借入中の融資はありません。大型施設やエリア拡張の資金調達に利用できます。
                </p>
              ) : (
                <div className="space-y-2">
                  {hud.activeLoans.map((loan) => {
                    const canRepay = hud.money >= loan.remaining;
                    return (
                      <div
                        key={loan.id}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {loan.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-nums mt-0.5">
                            残高 ${loan.remaining.toLocaleString()} · 残り {loan.monthsLeft}ヶ月 · 月額 -${loan.monthlyPayment.toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canRepay}
                          onClick={() => onRepayLoan(loan.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                        >
                          一括返済 (${loan.remaining.toLocaleString()})
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
