import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Loader2,
  Play,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type { DisplayMode, Timeframe, TokenPair } from '../types/chart';
import type {
  BacktestReport,
  BacktestStrategyResult,
  WalkForwardResult,
} from '../services/backtester';
import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  getChainBadge,
} from './TopBar';

interface BacktesterModalProps {
  isOpen: boolean;
  pair: TokenPair;
  timeframe: Timeframe;
  displayMode: DisplayMode;
  report: BacktestReport | null;
  isRunning: boolean;
  error: string | null;
  startingCapital: number;
  feeRoundTripPct: number;
  onChangeCapital: (val: number) => void;
  onChangeFee: (val: number) => void;
  onRun: () => void;
  onApplyStrategy: (strategy: BacktestStrategyResult) => void;
  walkForwardResult: WalkForwardResult | null;
  isAutoTuning: boolean;
  walkForwardError: string | null;
  onRunAutoTune: () => void;
  onApplyTuned: (result: WalkForwardResult) => void;
  onClose: () => void;
}

function formatUsdBalance(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 10000) {
    return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: abs >= 100 ? 0 : 2,
    maximumFractionDigits: abs >= 100 ? 0 : 2,
  })}`;
}

function formatSignedUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  const prefix = val > 0 ? '+' : '';
  return `${prefix}${formatUsdBalance(val)}`;
}

function formatProfitFactor(pf: number): string {
  if (!Number.isFinite(pf)) return '∞';
  if (pf >= 99) return '99+';
  return pf.toFixed(2);
}

function formatTradeTime(unixSec: number): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return '—';
  const d = new Date(unixSec * 1000);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${mm}/${dd} ${hh}:${min}`;
}

function formatLevel(val: number, displayMode: DisplayMode): string {
  return displayMode === 'mcap' ? formatCompactUsd(val) : formatPrice(val);
}

export const BacktesterModal: React.FC<BacktesterModalProps> = ({
  isOpen,
  pair,
  timeframe,
  displayMode,
  report,
  isRunning,
  error,
  startingCapital,
  feeRoundTripPct,
  onChangeCapital,
  onChangeFee,
  onRun,
  onApplyStrategy,
  walkForwardResult,
  isAutoTuning,
  walkForwardError,
  onRunAutoTune,
  onApplyTuned,
  onClose,
}) => {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const chainBadge = getChainBadge(pair.chainId);
  const effectiveMode = report?.displayMode ?? displayMode;
  const winner = report?.strategies[0] ?? null;
  const buyAndHold = report?.buyAndHold ?? null;
  const cap = report?.config.startingCapital ?? startingCapital;

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center md:justify-center md:p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        data-testid="backtester-modal"
        className="w-full h-[92dvh] md:h-auto md:max-h-[88dvh] md:max-w-3xl bg-[#131722] border-t md:border border-[#2a2e39] rounded-t-2xl md:rounded-xl shadow-2xl shadow-black/80 flex flex-col overflow-hidden safe-top safe-bottom"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Backtester for ${pair.baseToken.symbol}`}
      >
        {/* Mobile sheet drag bar */}
        <div className="md:hidden flex justify-center pt-2 pb-1 bg-[#161b26] shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-600/70" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#2a2e39] bg-[#161b26] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500/25 to-indigo-500/25 border border-violet-400/35 flex items-center justify-center shrink-0">
              <FlaskConical className="w-4 h-4 text-violet-300" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-bold text-slate-100 truncate">
                  {pair.baseToken.symbol} Strategy Backtester
                </h2>
                <span
                  className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border leading-none shrink-0 ${chainBadge.className}`}
                >
                  {chainBadge.label}
                </span>
                <span className="font-mono-num text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 leading-none shrink-0">
                  {report?.timeframe ?? timeframe}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-300 border border-cyan-500/30 leading-none shrink-0">
                  {effectiveMode === 'mcap' ? 'MCAP' : 'Price'}
                </span>
                {report && (
                  <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                    {report.barCount.toLocaleString()} bars
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer shrink-0"
            aria-label="Close backtester"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Strip */}
        <div className="px-4 py-2.5 border-b border-[#2a2e39] bg-[#10141e] flex flex-wrap items-end justify-between gap-2.5 shrink-0">
          <div className="flex items-end gap-2.5 flex-wrap">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Capital ($)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={10}
                step={100}
                value={startingCapital}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v) && v >= 0) onChangeCapital(v);
                }}
                data-testid="backtest-capital-input"
                className="w-28 bg-[#0b0e14] border border-[#2a2e39] focus:border-violet-500 rounded-md px-2.5 py-1.5 text-xs font-mono-num text-slate-100 focus:outline-none"
              />
            </label>

            <label
              className="flex flex-col gap-1"
              title="DEX fee + slippage per trade (e.g. 1.5% Solana DEX, 0.2% CEX)"
            >
              <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Round-Trip Fee (%)
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={25}
                step={0.1}
                value={feeRoundTripPct}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (Number.isFinite(v) && v >= 0) onChangeFee(v);
                }}
                data-testid="backtest-fee-input"
                title="DEX fee + slippage per trade (e.g. 1.5% Solana DEX, 0.2% CEX)"
                className="w-24 bg-[#0b0e14] border border-[#2a2e39] focus:border-violet-500 rounded-md px-2.5 py-1.5 text-xs font-mono-num text-slate-100 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={onRun}
              disabled={isRunning || isAutoTuning}
              data-testid="run-backtest-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-500 hover:to-emerald-500 disabled:opacity-60 text-white text-xs font-semibold shadow-sm transition-all cursor-pointer shrink-0"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Simulating...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Run Simulation</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRunAutoTune}
              disabled={isAutoTuning || isRunning}
              data-testid="auto-tune-btn"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 active:bg-cyan-500/30 border border-cyan-400/45 text-cyan-200 disabled:opacity-60 text-xs font-semibold shadow-sm transition-all cursor-pointer shrink-0"
              title="Walk-Forward 70/30 Auto-Optimizer: grid-searches 16 parameter sets on 70% In-Sample and validates blindly on 30% Out-of-Sample"
            >
              {isAutoTuning ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
                  <span>Auto-Tuning...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Auto-Tune (70/30)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
          {/* Loading Skeleton */}
          {isRunning && (
            <div data-testid="backtest-loading" className="space-y-3">
              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-violet-500/10 border border-violet-500/30 text-xs text-violet-200">
                <Loader2 className="w-4 h-4 text-violet-400 animate-spin shrink-0" />
                <span className="font-medium">
                  Simulating 7 causal strategies + Buy &amp; Hold with {feeRoundTripPct}% round-trip fee...
                </span>
              </div>
              {!report && (
                <div className="space-y-2 animate-pulse">
                  <div className="h-24 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-16 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-16 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-16 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                </div>
              )}
            </div>
          )}

          {/* Error State */}
          {error && !isRunning && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Backtest Failed</span>
              </div>
              <p className="text-xs text-rose-200/80">{error}</p>
            </div>
          )}

          {/* Walk-Forward Auto-Tune Error */}
          {walkForwardError && !isAutoTuning && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-center gap-2 text-xs text-rose-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{walkForwardError}</span>
            </div>
          )}

          {/* Walk-Forward Auto-Tune Result Card */}
          {walkForwardResult && (
            <section
              data-testid="auto-tune-result"
              className={`p-3.5 rounded-xl border space-y-3 ${
                walkForwardResult.verdict === 'EDGE_CONFIRMED'
                  ? 'bg-emerald-500/10 border-emerald-500/40'
                  : walkForwardResult.verdict === 'WEAK_EDGE'
                  ? 'bg-amber-500/10 border-amber-500/40'
                  : 'bg-rose-500/10 border-rose-500/40'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                        walkForwardResult.verdict === 'EDGE_CONFIRMED'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : walkForwardResult.verdict === 'WEAK_EDGE'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>
                        {walkForwardResult.verdict === 'EDGE_CONFIRMED'
                          ? 'EDGE CONFIRMED'
                          : walkForwardResult.verdict === 'WEAK_EDGE'
                          ? 'WEAK EDGE'
                          : 'UNTRADEABLE CHOP — SKIP'}
                      </span>
                    </span>
                    <span className="text-xs font-bold text-slate-100 truncate">
                      {walkForwardResult.bestStrategyName}
                    </span>
                    <span className="text-[10px] font-mono-num text-slate-400">
                      ({walkForwardResult.testedConfigs} configs tested)
                    </span>
                  </div>
                  <p className="text-[11px] text-cyan-200 font-mono-num">
                    {walkForwardResult.tunedSummary}
                  </p>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    {walkForwardResult.verdictNote}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyTuned(walkForwardResult)}
                  data-testid="apply-tuned-btn"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 active:bg-cyan-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Tuned Settings</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-white/10 text-[11px] font-mono-num">
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    In-Sample (70%)
                  </span>
                  <span
                    className={`font-bold ${
                      walkForwardResult.inSampleReturnPct >= 0
                        ? 'text-[#26a69a]'
                        : 'text-[#ef5350]'
                    }`}
                  >
                    {formatPercent(walkForwardResult.inSampleReturnPct)}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    OOS Blind (30%)
                  </span>
                  <span
                    className={`font-bold ${
                      walkForwardResult.outOfSampleReturnPct >= 0
                        ? 'text-[#26a69a]'
                        : 'text-[#ef5350]'
                    }`}
                  >
                    {formatPercent(walkForwardResult.outOfSampleReturnPct)}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    OOS End Bal
                  </span>
                  <span className="font-semibold text-slate-100">
                    {formatUsdBalance(walkForwardResult.outOfSampleEndBalance)}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    OOS Win / Trades
                  </span>
                  <span className="font-semibold text-slate-100">
                    {walkForwardResult.outOfSampleWinRate.toFixed(0)}% ({walkForwardResult.outOfSampleTrades})
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    OOS Max DD
                  </span>
                  <span className="font-semibold text-rose-300">
                    -{Math.abs(walkForwardResult.outOfSampleMaxDD).toFixed(1)}%
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Winner Summary Banner */}
          {report && winner && buyAndHold && (
            <section
              data-testid="backtest-winner-banner"
              className={`p-3.5 rounded-xl border space-y-3 ${
                winner.netReturnPct >= 0
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-amber-500/10 border-amber-500/35'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      <Award className="w-3 h-3" />
                      <span>#1 Best Strategy</span>
                    </span>
                    <span className="text-sm font-bold text-slate-100 truncate">
                      {winner.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-baseline gap-2 font-mono-num">
                    <span className="text-base font-bold text-slate-100">
                      {formatUsdBalance(cap)} → {formatUsdBalance(winner.endBalance)}
                    </span>
                    <span
                      className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                        winner.netReturnPct >= 0
                          ? 'bg-[#26a69a]/20 text-[#26a69a]'
                          : 'bg-[#ef5350]/20 text-[#ef5350]'
                      }`}
                    >
                      {formatPercent(winner.netReturnPct)}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ({formatSignedUsd(winner.netPnlUsd)})
                    </span>
                  </div>
                </div>

                {winner.presetId && (
                  <button
                    type="button"
                    onClick={() => onApplyStrategy(winner)}
                    data-testid="apply-winner-preset-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Apply Winner to Chart</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 text-[11px] font-mono-num">
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    Win Rate / Trades
                  </span>
                  <span className="font-semibold text-slate-100">
                    {winner.winRatePct.toFixed(0)}% ({winner.totalTrades})
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    Max Drawdown
                  </span>
                  <span className="font-semibold text-rose-300">
                    -{Math.abs(winner.maxDrawdownPct).toFixed(1)}%
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    vs Buy &amp; Hold
                  </span>
                  <span
                    className={`font-semibold ${
                      buyAndHold.netReturnPct >= 0 ? 'text-slate-200' : 'text-rose-300'
                    }`}
                  >
                    {formatUsdBalance(buyAndHold.endBalance)} ({formatPercent(buyAndHold.netReturnPct)})
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-400 block">
                    B&amp;H Max DD
                  </span>
                  <span className="font-semibold text-slate-400">
                    -{Math.abs(buyAndHold.maxDrawdownPct).toFixed(1)}%
                  </span>
                </div>
              </div>
            </section>
          )}

          {/* Ranked Strategy Leaderboard */}
          {report && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-200">
                  Ranked Strategy Leaderboard ({report.strategies.length} Active + Benchmark)
                </h3>
                <span className="text-[10px] text-slate-500">
                  Sorted by Ending Balance
                </span>
              </div>

              <div className="space-y-2">
                {report.strategies.map((strat, index) => {
                  const rank = index + 1;
                  const isWinner = strat.id === report.winnerId;
                  const isExpanded = Boolean(expandedIds[strat.id]);
                  const isPos = strat.netReturnPct >= 0;

                  return (
                    <div
                      key={strat.id}
                      data-testid={`backtest-row-${strat.id}`}
                      className={`rounded-lg border overflow-hidden transition-colors ${
                        isWinner
                          ? 'bg-[#131b26] border-emerald-500/40'
                          : 'bg-[#0f131c] border-[#2a2e39]'
                      }`}
                    >
                      <div className="p-3 space-y-2">
                        {/* Top line: Rank + Name + Ending Balance + Apply */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <span
                              className={`font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded border leading-none mt-0.5 shrink-0 ${
                                rank === 1
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : rank === 2
                                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35'
                                  : 'bg-[#1a1f2c] text-slate-400 border-[#2a2e39]'
                              }`}
                            >
                              #{rank}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-100 truncate">
                                {strat.name}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {strat.subtitle}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="text-right font-mono-num">
                              <div className="text-xs font-bold text-slate-100">
                                {formatUsdBalance(strat.endBalance)}
                              </div>
                              <div
                                className={`text-[10px] font-semibold inline-flex items-center gap-0.5 ${
                                  isPos ? 'text-[#26a69a]' : 'text-[#ef5350]'
                                }`}
                              >
                                {isPos ? (
                                  <TrendingUp className="w-2.5 h-2.5" />
                                ) : (
                                  <TrendingDown className="w-2.5 h-2.5" />
                                )}
                                <span>{formatPercent(strat.netReturnPct)}</span>
                              </div>
                            </div>

                            {strat.presetId && (
                              <button
                                type="button"
                                onClick={() => onApplyStrategy(strat)}
                                data-testid={`apply-strategy-${strat.id}`}
                                className="px-2.5 py-1.5 rounded-md bg-indigo-600/85 hover:bg-indigo-500 text-white text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                              >
                                Apply
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Stats Strip + Expand Trade Log */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#2a2e39]/60 text-[11px] font-mono-num text-slate-300">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>
                              <span className="text-slate-500">Trades:</span>{' '}
                              <span className="font-semibold text-slate-200">{strat.totalTrades}</span>
                            </span>
                            <span>
                              <span className="text-slate-500">Win:</span>{' '}
                              <span className="font-semibold text-slate-200">
                                {strat.winRatePct.toFixed(0)}%
                              </span>
                            </span>
                            <span>
                              <span className="text-slate-500">PF:</span>{' '}
                              <span className="font-semibold text-slate-200">
                                {formatProfitFactor(strat.profitFactor)}
                              </span>
                            </span>
                            <span>
                              <span className="text-slate-500">DD:</span>{' '}
                              <span className="font-semibold text-rose-300">
                                -{Math.abs(strat.maxDrawdownPct).toFixed(1)}%
                              </span>
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleExpanded(strat.id)}
                            data-testid={`toggle-trades-${strat.id}`}
                            className="inline-flex items-center gap-1 text-[11px] font-sans font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                          >
                            <span>
                              {strat.trades.length === 0
                                ? 'No trades'
                                : isExpanded
                                ? 'Hide Trades'
                                : `Trade Log (${strat.trades.length})`}
                            </span>
                            {strat.trades.length > 0 &&
                              (isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              ))}
                          </button>
                        </div>
                      </div>

                      {/* Expandable Trade Log */}
                      {isExpanded && strat.trades.length > 0 && (
                        <div className="border-t border-[#2a2e39] bg-[#0b0e14] max-h-56 overflow-y-auto overscroll-contain divide-y divide-[#2a2e39]/50">
                          {strat.trades.map((tr) => {
                            const win = tr.returnPct >= 0;
                            return (
                              <div
                                key={`${strat.id}-tr-${tr.id}`}
                                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-slate-500">#{tr.id}</span>
                                  <span className="text-slate-400">
                                    {formatTradeTime(tr.entryTime)} → {formatTradeTime(tr.exitTime)}
                                  </span>
                                  <span className="text-slate-200">
                                    {formatLevel(tr.entryValue, effectiveMode)} →{' '}
                                    {formatLevel(tr.exitValue, effectiveMode)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-[10px] font-sans px-1.5 py-0.5 rounded bg-[#161b26] text-slate-300 border border-[#2a2e39]">
                                    {tr.exitReason}
                                  </span>
                                  <span
                                    className={`font-semibold ${
                                      win ? 'text-[#26a69a]' : 'text-[#ef5350]'
                                    }`}
                                  >
                                    {formatSignedUsd(tr.pnlUsd)} ({formatPercent(tr.returnPct)})
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Muted Buy & Hold Benchmark Row */}
                {buyAndHold && (
                  <div
                    data-testid="backtest-row-buy-and-hold"
                    className="rounded-lg border border-[#2a2e39]/70 bg-[#0d1119] p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          Benchmark
                        </span>
                        <span className="font-semibold text-slate-300">
                          {buyAndHold.name}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {buyAndHold.subtitle}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 font-mono-num shrink-0">
                      <div>
                        <span className="text-[10px] text-slate-500 mr-1">DD:</span>
                        <span className="text-rose-300/80">
                          -{Math.abs(buyAndHold.maxDrawdownPct).toFixed(1)}%
                        </span>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-200">
                          {formatUsdBalance(buyAndHold.endBalance)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold ${
                            buyAndHold.netReturnPct >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                          }`}
                        >
                          {formatPercent(buyAndHold.netReturnPct)}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Footer Disclaimer */}
        <div className="px-4 py-2.5 border-t border-[#2a2e39] bg-[#161b26] shrink-0">
          <p className="text-[10px] text-slate-500 text-center leading-snug">
            Strictly causal backtest on loaded chart candles (zero future peeking). Past performance does not guarantee future results.
          </p>
        </div>
      </div>
    </div>
  );
};
