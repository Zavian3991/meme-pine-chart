import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Target,
  X,
} from 'lucide-react';
import type { DisplayMode, TokenPair } from '../types/chart';
import { getResearchLinks } from '../services/tradeBrief';
import {
  recalculateTradePlan,
  type TradePlan,
  type TradePlanMode,
} from '../services/tradePlanner';
import {
  formatCompactUsd,
  formatPrice,
  getChainBadge,
} from './TopBar';

interface TradePlannerPopoverProps {
  isOpen: boolean;
  pair: TokenPair;
  displayMode: DisplayMode;
  plan: TradePlan | null;
  isLoading: boolean;
  error: string | null;
  onUpdatePlan: (next: TradePlan) => void;
  onAutoSnap: (mode?: TradePlanMode, maxRiskUsd?: number) => void;
  onClose: () => void;
}

function formatUsd(val: number): string {
  if (!Number.isFinite(val)) return '$0';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1000) return `${sign}$${Math.round(abs).toLocaleString('en-US')}`;
  if (abs >= 10) return `${sign}$${abs.toFixed(0)}`;
  return `${sign}$${abs.toFixed(2)}`;
}

function formatLevelDisplay(val: number, mode: DisplayMode): string {
  return mode === 'mcap' ? formatCompactUsd(val) : formatPrice(val);
}

function formatEditableNumber(val: number, mode: DisplayMode): string {
  if (!Number.isFinite(val) || val <= 0) return '';
  if (mode === 'mcap') return String(Math.round(val));
  if (val >= 1) return val.toFixed(4);
  if (val >= 0.01) return val.toFixed(5);
  if (val >= 0.0001) return val.toFixed(6);
  return val.toPrecision(4);
}

export const TradePlannerPopover: React.FC<TradePlannerPopoverProps> = ({
  isOpen,
  pair,
  displayMode,
  plan,
  isLoading,
  error,
  onUpdatePlan,
  onAutoSnap,
  onClose,
}) => {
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

  const patchPlan = (
    overrides: Partial<{
      mode: TradePlanMode;
      maxRiskUsd: number;
      buy1Price: number;
      buy2Price: number;
      stopPrice: number;
      tp1Price: number;
      tp2Price: number;
    }>
  ) => {
    if (!plan) return;
    const next = recalculateTradePlan({
      pair: plan.pair,
      displayMode: plan.displayMode,
      mode: overrides.mode ?? plan.mode,
      maxRiskUsd: overrides.maxRiskUsd ?? plan.maxRiskUsd,
      currentValue: plan.currentValue,
      buy1Price: overrides.buy1Price ?? plan.buy1Price,
      buy2Price: overrides.buy2Price ?? plan.buy2Price,
      stopPrice: overrides.stopPrice ?? plan.stopPrice,
      tp1Price: overrides.tp1Price ?? plan.tp1Price,
      tp2Price: overrides.tp2Price ?? plan.tp2Price,
      sourceTags: plan.sourceTags,
    });
    onUpdatePlan(next);
  };

  const handleNumChange = (
    field: 'maxRiskUsd' | 'buy1Price' | 'buy2Price' | 'stopPrice' | 'tp1Price' | 'tp2Price',
    raw: string
  ) => {
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    patchPlan({ [field]: parsed });
  };

  const rrTone =
    !plan || plan.blendedRR < 1.5
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
      : plan.blendedRR >= 2.5
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35';

  return (
    <div
      data-testid="trade-planner-panel"
      className="fixed inset-x-0 bottom-0 z-40 md:inset-x-auto md:bottom-10 md:left-3 md:w-80 bg-[#131722]/96 backdrop-blur-md border-t md:border border-[#2a2e39] rounded-t-2xl md:rounded-xl shadow-2xl shadow-black/80 flex flex-col max-h-[82dvh] md:max-h-[calc(100dvh-110px)] overflow-hidden safe-bottom"
      role="dialog"
      aria-label={`2-Buy Trade Planner for ${pair.baseToken.symbol}`}
    >
      {/* Mobile drag bar */}
      <div className="md:hidden flex justify-center pt-2 pb-0.5 bg-[#161b26] shrink-0">
        <div className="w-10 h-1 rounded-full bg-slate-600/70" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#2a2e39] bg-[#161b26] shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Target className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-bold text-slate-100 truncate">
            {pair.baseToken.symbol} 2-Buy Planner
          </span>
          <span
            className={`text-[9px] font-semibold px-1 py-0.5 rounded border leading-none shrink-0 ${chainBadge.className}`}
          >
            {chainBadge.label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onAutoSnap(plan?.mode, plan?.maxRiskUsd)}
            disabled={isLoading}
            data-testid="trade-planner-autosnap"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1e222d] hover:bg-[#262c3b] border border-[#2a2e39] text-[10px] font-semibold text-cyan-300 disabled:opacity-50 transition-colors cursor-pointer"
            title="Auto-snap Buy 1, Buy 2, Stop, TP1, and TP2 to live VPVR & Order Block levels"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Auto-Snap</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer"
            aria-label="Close trade planner"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5">
        {isLoading && !plan && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Snapping levels to live VPVR &amp; Order Blocks...</span>
          </div>
        )}

        {error && !isLoading && (
          <div className="flex items-center gap-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {plan && (
          <>
            {/* Mode Toggle + Max Risk */}
            <div className="flex items-end justify-between gap-2">
              <div
                className="flex items-center bg-[#0b0e14] border border-[#2a2e39] rounded-md p-0.5 flex-1"
                role="group"
                aria-label="Scale-in mode"
              >
                <button
                  type="button"
                  onClick={() => patchPlan({ mode: '50_50_zone' })}
                  data-testid="planner-mode-5050"
                  className={`flex-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    plan.mode === '50_50_zone'
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  50/50 Zone
                </button>
                <button
                  type="button"
                  onClick={() => patchPlan({ mode: '40_60_confirm' })}
                  data-testid="planner-mode-4060"
                  className={`flex-1 px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    plan.mode === '40_60_confirm'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  40/60 Confirm
                </button>
              </div>

              <label className="flex flex-col gap-0.5 w-24 shrink-0">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-slate-400">
                  Max Risk ($)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step={10}
                  value={plan.maxRiskUsd}
                  onChange={(e) => handleNumChange('maxRiskUsd', e.target.value)}
                  data-testid="planner-risk-input"
                  className="w-full bg-[#0b0e14] border border-[#2a2e39] focus:border-emerald-500 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
                />
              </label>
            </div>

            {/* Editable Levels Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-emerald-400">
                  Buy 1 ({displayMode === 'mcap' ? 'MCAP' : 'Price'})
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={formatEditableNumber(plan.buy1Price, displayMode)}
                  onChange={(e) => handleNumChange('buy1Price', e.target.value)}
                  data-testid="planner-buy1-input"
                  className="w-full bg-[#0b0e14] border border-emerald-500/35 focus:border-emerald-400 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-emerald-300">
                  Buy 2 ({displayMode === 'mcap' ? 'MCAP' : 'Price'})
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={formatEditableNumber(plan.buy2Price, displayMode)}
                  onChange={(e) => handleNumChange('buy2Price', e.target.value)}
                  data-testid="planner-buy2-input"
                  className="w-full bg-[#0b0e14] border border-emerald-500/35 focus:border-emerald-400 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-cyan-300">
                  TP1 (50% Scale)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={formatEditableNumber(plan.tp1Price, displayMode)}
                  onChange={(e) => handleNumChange('tp1Price', e.target.value)}
                  data-testid="planner-tp1-input"
                  className="w-full bg-[#0b0e14] border border-cyan-500/35 focus:border-cyan-400 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] uppercase tracking-wider font-semibold text-cyan-400">
                  TP2 (Runner)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="any"
                  value={formatEditableNumber(plan.tp2Price, displayMode)}
                  onChange={(e) => handleNumChange('tp2Price', e.target.value)}
                  data-testid="planner-tp2-input"
                  className="w-full bg-[#0b0e14] border border-cyan-500/35 focus:border-cyan-400 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
                />
              </label>
            </div>

            <label className="flex flex-col gap-0.5">
              <span className="text-[9px] uppercase tracking-wider font-semibold text-rose-400 flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" />
                <span>Stop-Loss Invalidation</span>
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                value={formatEditableNumber(plan.stopPrice, displayMode)}
                onChange={(e) => handleNumChange('stopPrice', e.target.value)}
                data-testid="planner-stop-input"
                className="w-full bg-[#0b0e14] border border-rose-500/40 focus:border-rose-400 rounded px-2 py-1 text-xs font-mono-num text-slate-100 focus:outline-none"
              />
            </label>

            {/* Summary Grid + Blended R:R */}
            <div className="p-2.5 rounded-lg bg-[#0b0e14] border border-[#2a2e39] space-y-2 font-mono-num text-[11px]">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#2a2e39]/70">
                <span className="text-[10px] font-sans font-semibold text-slate-300">
                  Blended Risk / Reward
                </span>
                <span
                  data-testid="planner-blended-rr"
                  className={`text-xs font-bold px-2 py-0.5 rounded-full border ${rrTone}`}
                >
                  {plan.blendedRR.toFixed(2)}R
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Buy 1</span>
                  <span className="font-semibold text-emerald-300">{formatUsd(plan.buy1Usd)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Buy 2</span>
                  <span className="font-semibold text-emerald-300">{formatUsd(plan.buy2Usd)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Avg Entry</span>
                  <span className="font-semibold text-slate-100">
                    {formatLevelDisplay(plan.avgEntry, displayMode)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Size</span>
                  <span className="font-semibold text-slate-100">
                    {formatUsd(plan.totalSizeUsd)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">TP1 (+{plan.tp1Pct.toFixed(0)}%)</span>
                  <span className="font-semibold text-cyan-300">
                    +{formatUsd(plan.tp1ProfitUsd)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">TP2 (+{plan.tp2Pct.toFixed(0)}%)</span>
                  <span className="font-semibold text-emerald-300">
                    +{formatUsd(plan.tp2ProfitUsd)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-[#2a2e39]/70 text-[10px]">
                <span className="text-rose-400 font-semibold">
                  Max Loss: -{formatUsd(plan.maxRiskUsd)} (-{Math.abs(plan.stopPct).toFixed(1)}%)
                </span>
                <span className="text-slate-500 font-sans">Live chart overlay ON</span>
              </div>
            </div>

            {plan.sourceTags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {plan.sourceTags.slice(0, 4).map((tag, i) => (
                  <span
                    key={`tag-${i}-${tag}`}
                    className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-[#161b26] text-slate-400 border border-[#2a2e39]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* 1-Click Terminal Execution Links */}
            <div className="pt-1.5 border-t border-[#2a2e39]/70 flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0">Execute:</span>
              <div className="flex flex-wrap items-center gap-1 justify-end">
                {getResearchLinks(pair)
                  .filter((l) => l.id === 'basedbot' || l.id === 'padre' || l.id === 'axiom' || l.id === 'gmgn')
                  .slice(0, 3)
                  .map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-0.5 rounded bg-[#161b26] hover:bg-emerald-500/20 border border-[#2a2e39] hover:border-emerald-500/50 text-[10px] font-semibold text-slate-200 hover:text-emerald-300 transition-colors"
                    >
                      {link.label} ↗
                    </a>
                  ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
