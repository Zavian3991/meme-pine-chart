import React, { useEffect } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Compass,
  ExternalLink,
  Flame,
  Gauge,
  Globe,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Target,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type { DisplayMode, TokenPair } from '../types/chart';
import type { TradeBriefReport } from '../services/tradeBrief';
import {
  formatCompactUsd,
  formatPercent,
  formatPrice,
  formatRelativeTime,
  getChainBadge,
} from './TopBar';

interface TradeBriefModalProps {
  isOpen: boolean;
  pair: TokenPair;
  displayMode: DisplayMode;
  report: TradeBriefReport | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onClose: () => void;
}

function formatBriefVal(val: number, displayMode: DisplayMode): string {
  return displayMode === 'mcap' ? formatCompactUsd(val) : formatPrice(val);
}

function getVerdictClasses(tone: TradeBriefReport['verdict']['tone']): {
  container: string;
  badge: string;
  headline: string;
} {
  switch (tone) {
    case 'emerald':
      return {
        container: 'bg-emerald-500/10 border-emerald-500/35',
        badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
        headline: 'text-emerald-300',
      };
    case 'cyan':
      return {
        container: 'bg-cyan-500/10 border-cyan-500/35',
        badge: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
        headline: 'text-cyan-300',
      };
    case 'rose':
      return {
        container: 'bg-rose-500/10 border-rose-500/35',
        badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
        headline: 'text-rose-300',
      };
    case 'amber':
    default:
      return {
        container: 'bg-amber-500/10 border-amber-500/35',
        badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        headline: 'text-amber-300',
      };
  }
}

function getTagPillClass(tag: string): string {
  const upper = tag.toUpperCase();
  if (upper.includes('GOLDEN')) {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  }
  if (upper.includes('BULL OB')) {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  }
  if (upper.includes('FIB+VP')) {
    return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35';
  }
  if (upper.includes('VWAP')) {
    return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35';
  }
  return 'bg-slate-700/40 text-slate-300 border-slate-600/50';
}

function getTargetKindStyle(kind: TradeBriefReport['tpLadder'][number]['kind']): {
  label: string;
  className: string;
} {
  switch (kind) {
    case 'bear_ob':
      return {
        label: 'OB',
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
      };
    case 'fib_res':
      return {
        label: 'FIB',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
    case 'ath':
      return {
        label: 'ATH',
        className: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
      };
    case 'ext':
      return {
        label: 'EXT',
        className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
      };
    case 'peak':
    default:
      return {
        label: 'VP',
        className: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
      };
  }
}

function getSocialsHealthBadge(health: TradeBriefReport['flow']['socialsHealth']): {
  label: string;
  className: string;
} {
  switch (health) {
    case 'strong':
      return {
        label: 'Strong',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      };
    case 'thin':
      return {
        label: 'Thin',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
    case 'none':
    default:
      return {
        label: 'None',
        className: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
      };
  }
}

function getRugCheckStatusStyle(
  supported: boolean,
  status: TradeBriefReport['rugCheck']['status']
): { label: string; badgeClass: string } {
  if (!supported || status === 'UNKNOWN') {
    return {
      label: 'N/A',
      badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
    };
  }
  switch (status) {
    case 'SAFE':
      return {
        label: 'SAFE',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
      };
    case 'WARN':
      return {
        label: 'WARN',
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
      };
    case 'DANGER':
    default:
      return {
        label: 'DANGER',
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
      };
  }
}

function getAttentionStyle(label: TradeBriefReport['attention']['label']): {
  badgeClass: string;
  barClass: string;
} {
  switch (label) {
    case 'SURGING':
      return {
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        barClass: 'bg-emerald-400',
      };
    case 'ACTIVE':
      return {
        badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
        barClass: 'bg-cyan-400',
      };
    case 'COOLING':
      return {
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        barClass: 'bg-amber-400',
      };
    case 'QUIET':
    default:
      return {
        badgeClass: 'bg-slate-700/40 text-slate-300 border-slate-600/50',
        barClass: 'bg-slate-500',
      };
  }
}

export const TradeBriefModal: React.FC<TradeBriefModalProps> = ({
  isOpen,
  pair,
  displayMode,
  report,
  isLoading,
  error,
  onRefresh,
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
  const effectiveMode = report?.displayMode ?? displayMode;
  const currentVal =
    report?.currentValue ??
    (displayMode === 'mcap' ? pair.marketCap || pair.fdv : pair.priceUsd);

  const verdictStyle = report ? getVerdictClasses(report.verdict.tone) : null;
  const socialsStyle = report
    ? getSocialsHealthBadge(report.flow.socialsHealth)
    : null;

  const buys24 = report?.flow.buys24h ?? 0;
  const sells24 = report?.flow.sells24h ?? 0;
  const totalTx24 = buys24 + sells24;
  const buyPct24 = totalTx24 > 0 ? (buys24 / totalTx24) * 100 : 50;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        data-testid="trade-brief-modal"
        className="w-full h-[92dvh] md:h-full md:w-[460px] md:max-w-[92vw] bg-[#131722] border-t md:border-t-0 md:border-l border-[#2a2e39] rounded-t-2xl md:rounded-none shadow-2xl shadow-black/80 flex flex-col overflow-hidden safe-top safe-bottom"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Trade Brief for ${pair.baseToken.symbol}`}
      >
        {/* Mobile drag handle indicator */}
        <div className="md:hidden flex justify-center pt-2 pb-1 bg-[#161b26] shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-600/70" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[#2a2e39] bg-[#161b26] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-400/35 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-cyan-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-bold text-slate-100 truncate">
                  {pair.baseToken.symbol} Trade Brief
                </h2>
                <span
                  className={`text-[9px] font-semibold px-1.5 py-0.5 rounded border leading-none shrink-0 ${chainBadge.className}`}
                >
                  {chainBadge.label}
                </span>
                {report?.isSimulated && (
                  <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded border bg-amber-500/10 text-amber-300 border-amber-500/30 leading-none shrink-0">
                    SIM
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#0b0e14] border border-[#2a2e39] text-cyan-300">
                  {effectiveMode === 'mcap' ? 'MCAP ' : ''}
                  {formatBriefVal(currentVal, effectiveMode)}
                </span>
                {report && (
                  <span className="text-[10px] text-slate-500 truncate">
                    Updated {formatRelativeTime(report.generatedAt)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              data-testid="trade-brief-refresh"
              className="p-1.5 rounded-md text-slate-300 hover:text-cyan-300 hover:bg-[#1e222d] border border-[#2a2e39] disabled:opacity-50 transition-colors cursor-pointer"
              title="Refresh Trade Brief"
              aria-label="Refresh Trade Brief"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-cyan-400' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-100 hover:bg-[#1e222d] transition-colors cursor-pointer"
              aria-label="Close trade brief"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
          {/* Loading State */}
          {isLoading && (
            <div
              data-testid="trade-brief-loading"
              className="space-y-3"
            >
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200">
                <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
                <span className="font-medium">
                  Analyzing 15m Dip-Buy Stack + 5m TV Default A+ + Live Flow...
                </span>
              </div>
              {!report && (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-20 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-28 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-28 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                  <div className="h-24 rounded-xl bg-[#1a1f2c] border border-[#2a2e39]" />
                </div>
              )}
            </div>
          )}

          {/* Error State */}
          {error && !isLoading && (
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Failed to generate Trade Brief</span>
              </div>
              <p className="text-xs text-rose-200/80">{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            </div>
          )}

          {/* Report Sections */}
          {report && verdictStyle && socialsStyle && (
            <>
              {/* 1. Verdict Banner */}
              <section
                data-testid="trade-brief-verdict"
                className={`p-3.5 rounded-xl border ${verdictStyle.container} space-y-1.5`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${verdictStyle.badge}`}
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{report.verdict.status.replace(/_/g, ' ')}</span>
                  </span>
                  {report.athValue > 0 && (
                    <span className="font-mono-num text-[10px] text-slate-400">
                      ATH {formatBriefVal(report.athValue, effectiveMode)}
                    </span>
                  )}
                </div>
                <h3 className={`text-sm font-bold leading-snug ${verdictStyle.headline}`}>
                  {report.verdict.headline}
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {report.verdict.summary}
                </p>
              </section>

              {/* 2. Buy Zones Below Price */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <ArrowDownRight className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Buy Zones Below Price</span>
                  </div>
                  <span className="text-[10px] text-slate-500">
                    15m VPVR + OB + Fib
                  </span>
                </div>

                {report.buyZones.length === 0 ? (
                  <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] text-xs text-slate-400">
                    No confluent demand zones detected below current price.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {report.buyZones.map((zone) => {
                      const lowStr = formatBriefVal(zone.priceLow, effectiveMode);
                      const highStr = formatBriefVal(zone.priceHigh, effectiveMode);
                      const rangeStr =
                        Math.abs(zone.priceHigh - zone.priceLow) /
                          Math.max(zone.priceLow, 1e-12) <
                        0.002
                          ? highStr
                          : `${lowStr} – ${highStr}`;

                      return (
                        <div
                          key={zone.id}
                          className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-100 truncate">
                                {zone.title}
                              </div>
                              <div className="font-mono-num text-xs font-bold text-emerald-300 mt-0.5">
                                {rangeStr}
                              </div>
                            </div>
                            <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-300 border border-emerald-500/30 shrink-0">
                              -{Math.abs(zone.distancePct).toFixed(1)}%
                            </span>
                          </div>

                          {zone.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {zone.tags.map((tag) => (
                                <span
                                  key={`${zone.id}-${tag}`}
                                  className={`text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border ${getTagPillClass(
                                    tag
                                  )}`}
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}

                          {zone.invalidation !== undefined && zone.invalidation > 0 && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-400 font-mono-num pt-0.5 border-t border-[#2a2e39]/60">
                              <ShieldAlert className="w-3 h-3 text-rose-400 shrink-0" />
                              <span>
                                Invalidation &lt; {formatBriefVal(zone.invalidation, effectiveMode)}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. Take-Profit & Resistance Ladder */}
              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <Target className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Take-Profit & Resistance Ladder</span>
                  </div>
                  {report.bearObsCleared && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/40">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Blue-Sky — All Bear OBs Cleared</span>
                    </span>
                  )}
                </div>

                {report.tpLadder.length === 0 ? (
                  <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] text-xs text-slate-400">
                    No overhead targets found above current price.
                  </div>
                ) : (
                  <div className="rounded-lg bg-[#0f131c] border border-[#2a2e39] divide-y divide-[#2a2e39]/60 overflow-hidden">
                    {report.tpLadder.map((tp) => {
                      const kindStyle = getTargetKindStyle(tp.kind);
                      return (
                        <div
                          key={tp.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded border leading-none shrink-0 ${kindStyle.className}`}
                            >
                              {kindStyle.label}
                            </span>
                            <span className="text-slate-200 font-medium truncate">
                              {tp.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono-num">
                            <span className="font-semibold text-slate-100">
                              {formatBriefVal(tp.price, effectiveMode)}
                            </span>
                            <span className="inline-flex items-center text-[11px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/12 text-cyan-300 border border-cyan-500/25 min-w-[54px] justify-end">
                              +{tp.upsidePct.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 4. 5m TV Default A+ Engine Strip */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <Activity className="w-3.5 h-3.5 text-indigo-400" />
                    <span>5m TV Default A+ Engine</span>
                  </div>
                  {report.engine5m.lastSignal && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                      Last: {report.engine5m.lastSignal}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {/* 5m VWAP */}
                  <div className="p-2.5 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      5m VWAP
                    </div>
                    <div className="font-mono-num text-xs font-bold text-slate-100 truncate">
                      {report.engine5m.vwap !== null
                        ? formatBriefVal(report.engine5m.vwap, effectiveMode)
                        : '—'}
                    </div>
                    <div
                      className={`font-mono-num text-[10px] font-semibold ${
                        report.engine5m.distFromVwapPct === null
                          ? 'text-slate-500'
                          : report.engine5m.distFromVwapPct > 10
                          ? 'text-rose-400'
                          : report.engine5m.distFromVwapPct >= 0
                          ? 'text-emerald-400'
                          : 'text-amber-300'
                      }`}
                    >
                      {report.engine5m.distFromVwapPct !== null
                        ? `${formatPercent(report.engine5m.distFromVwapPct)} vs VWAP`
                        : 'No VWAP'}
                    </div>
                  </div>

                  {/* Default 4/4 */}
                  <div className="p-2.5 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Default 4/4
                    </div>
                    <div>
                      {report.engine5m.default4InTrade ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                          <ArrowUpRight className="w-3 h-3" />
                          IN LONG
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          Waiting
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400 truncate">
                      {report.engine5m.default4InTrade && report.engine5m.default4Stop !== null
                        ? `Stop ${formatBriefVal(report.engine5m.default4Stop, effectiveMode)}`
                        : 'Awaiting 4/4'}
                    </div>
                  </div>

                  {/* Runner 3/4 */}
                  <div className="p-2.5 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                      Runner 3/4
                    </div>
                    <div>
                      {report.engine5m.runner3InTrade ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
                          <ArrowUpRight className="w-3 h-3" />
                          IN LONG
                        </span>
                      ) : (
                        <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                          Waiting
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400 truncate">
                      {report.engine5m.runner3InTrade && report.engine5m.runner3Stop !== null
                        ? `Stop ${formatBriefVal(report.engine5m.runner3Stop, effectiveMode)}`
                        : 'Awaiting 3/4'}
                    </div>
                  </div>
                </div>
              </section>

              {/* 5. Live Flow & Socials Check */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Live Flow & Socials Check</span>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${socialsStyle.className}`}
                  >
                    Socials: {socialsStyle.label}
                  </span>
                </div>

                <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-3">
                  {/* Socials note + clickable links */}
                  <div className="space-y-2">
                    <p className="text-[11px] text-slate-300 leading-snug">
                      {report.flow.socialsNote}
                    </p>
                    {(report.flow.websites.length > 0 || report.flow.socials.length > 0) && (
                      <div className="flex flex-wrap gap-1.5">
                        {report.flow.websites.map((w, idx) => (
                          <a
                            key={`web-${idx}-${w.url}`}
                            href={w.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1a202e] hover:bg-[#232b3d] border border-[#2a2e39] text-[11px] font-medium text-cyan-300 transition-colors"
                          >
                            <Globe className="w-3 h-3" />
                            <span>{w.label || 'Website'}</span>
                            <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
                          </a>
                        ))}
                        {report.flow.socials.map((s, idx) => (
                          <a
                            key={`soc-${idx}-${s.url}`}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1a202e] hover:bg-[#232b3d] border border-[#2a2e39] text-[11px] font-medium text-slate-200 capitalize transition-colors"
                          >
                            <span>{s.label || s.type}</span>
                            <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Liquidity / Volume / Change Grid */}
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#2a2e39]/70 text-[11px]">
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        Liquidity
                      </div>
                      <div className="font-mono-num font-semibold text-slate-100">
                        {formatCompactUsd(report.flow.liquidityUsd)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        1h Vol
                      </div>
                      <div className="font-mono-num font-semibold text-slate-100">
                        {formatCompactUsd(report.flow.volume1h)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        24h Vol
                      </div>
                      <div className="font-mono-num font-semibold text-slate-100">
                        {formatCompactUsd(report.flow.volume24h)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        1h Change
                      </div>
                      <div
                        className={`font-mono-num font-semibold ${
                          report.flow.priceChange1h >= 0
                            ? 'text-[#26a69a]'
                            : 'text-[#ef5350]'
                        }`}
                      >
                        {formatPercent(report.flow.priceChange1h)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        24h Change
                      </div>
                      <div
                        className={`font-mono-num font-semibold ${
                          report.flow.priceChange24h >= 0
                            ? 'text-[#26a69a]'
                            : 'text-[#ef5350]'
                        }`}
                      >
                        {formatPercent(report.flow.priceChange24h)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9px] uppercase tracking-wider text-slate-500">
                        Boosts
                      </div>
                      <div className="font-mono-num font-semibold text-amber-300 inline-flex items-center gap-1">
                        {report.flow.activeBoosts > 0 ? (
                          <>
                            <Flame className="w-3 h-3" />
                            <span>{report.flow.activeBoosts}</span>
                          </>
                        ) : (
                          <span className="text-slate-500">0</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 24h Buys vs. Sells Ratio Bar */}
                  <div className="space-y-1.5 pt-2 border-t border-[#2a2e39]/70">
                    <div className="flex items-center justify-between text-[11px] font-mono-num">
                      <span className="text-[#26a69a] font-semibold">
                        24h Buys: {buys24.toLocaleString()} ({buyPct24.toFixed(0)}%)
                      </span>
                      <span className="text-[#ef5350] font-semibold">
                        Sells: {sells24.toLocaleString()} ({(100 - buyPct24).toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#ef5350]/80 overflow-hidden flex">
                      <div
                        className="h-full bg-[#26a69a] transition-all duration-300"
                        style={{ width: `${Math.max(4, Math.min(96, buyPct24))}%` }}
                      />
                    </div>
                    {(report.flow.buys1h > 0 || report.flow.sells1h > 0) && (
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-500">
                        <span>1h Buys: {report.flow.buys1h.toLocaleString()}</span>
                        <span>1h Sells: {report.flow.sells1h.toLocaleString()}</span>
                      </div>
                    )}
                  </div>
                </div>
              </section>
              {/* 6. On-Chain Safety (RugCheck) */}
              {report.rugCheck && (() => {
                const rc = report.rugCheck;
                const rcStyle = getRugCheckStatusStyle(rc.supported, rc.status);
                return (
                  <section data-testid="rugcheck-card" className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                        {rc.status === 'SAFE' ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                        ) : rc.status === 'DANGER' || rc.status === 'WARN' ? (
                          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <ShieldQuestion className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span>On-Chain Safety (RugCheck)</span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${rcStyle.badgeClass}`}
                      >
                        {rcStyle.label}
                      </span>
                    </div>

                    <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-2.5">
                      {rc.rugged && (
                        <div className="flex items-center gap-2 px-2.5 py-2 rounded-md bg-rose-500/20 border border-rose-500/50 text-xs font-bold text-rose-200">
                          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                          <span>RUGGED — High Risk / Flagged by RugCheck</span>
                        </div>
                      )}

                      {!rc.supported ? (
                        <p className="text-[11px] text-slate-400 leading-snug">
                          RugCheck automated audit is Solana-only. Use DexScreener or GMGN links below to inspect contract safety on this chain.
                        </p>
                      ) : (
                        <>
                          <div className="grid grid-cols-4 gap-2 text-[11px] font-mono-num">
                            <div>
                              <div className="text-[9px] uppercase tracking-wider text-slate-500">
                                Score
                              </div>
                              <div className="font-semibold text-slate-100">
                                {rc.score !== null ? rc.score : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] uppercase tracking-wider text-slate-500">
                                Top 10
                              </div>
                              <div
                                className={`font-semibold ${
                                  rc.top10HoldersPct === null
                                    ? 'text-slate-400'
                                    : rc.top10HoldersPct >= 45
                                    ? 'text-rose-400'
                                    : rc.top10HoldersPct >= 25
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                                }`}
                              >
                                {rc.top10HoldersPct !== null
                                  ? `${rc.top10HoldersPct.toFixed(1)}%`
                                  : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] uppercase tracking-wider text-slate-500">
                                LP Locked
                              </div>
                              <div className="font-semibold text-slate-100">
                                {rc.lpLockedPct !== null
                                  ? `${rc.lpLockedPct.toFixed(0)}%`
                                  : '—'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[9px] uppercase tracking-wider text-slate-500">
                                Mint / Frz
                              </div>
                              <div className="font-semibold flex items-center gap-1.5">
                                <span
                                  className={
                                    rc.mintAuthorityRenounced === true
                                      ? 'text-emerald-400'
                                      : rc.mintAuthorityRenounced === false
                                      ? 'text-rose-400'
                                      : 'text-slate-500'
                                  }
                                  title="Mint authority renounced"
                                >
                                  {rc.mintAuthorityRenounced === true
                                    ? '✓M'
                                    : rc.mintAuthorityRenounced === false
                                    ? '✕M'
                                    : '—M'}
                                </span>
                                <span
                                  className={
                                    rc.freezeAuthorityRenounced === true
                                      ? 'text-emerald-400'
                                      : rc.freezeAuthorityRenounced === false
                                      ? 'text-rose-400'
                                      : 'text-slate-500'
                                  }
                                  title="Freeze authority renounced"
                                >
                                  {rc.freezeAuthorityRenounced === true
                                    ? '✓F'
                                    : rc.freezeAuthorityRenounced === false
                                    ? '✕F'
                                    : '—F'}
                                </span>
                              </div>
                            </div>
                          </div>

                          {rc.risks.length > 0 && (
                            <div className="space-y-1.5 pt-2 border-t border-[#2a2e39]/70">
                              {rc.risks.slice(0, 4).map((risk, idx) => (
                                <div
                                  key={`rc-risk-${idx}-${risk.name}`}
                                  className={`px-2 py-1.5 rounded border text-[11px] leading-snug ${
                                    risk.level === 'danger'
                                      ? 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                                      : risk.level === 'warn'
                                      ? 'bg-amber-500/12 border-amber-500/35 text-amber-200'
                                      : 'bg-slate-800/70 border-slate-700 text-slate-300'
                                  }`}
                                >
                                  <div className="font-semibold">{risk.name}</div>
                                  {risk.description && (
                                    <div className="text-[10px] opacity-80 mt-0.5">
                                      {risk.description}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </section>
                );
              })()}

              {/* 7. Attention Velocity (0-100) */}
              {report.attention && (() => {
                const att = report.attention;
                const attStyle = getAttentionStyle(att.label);
                return (
                  <section data-testid="attention-card" className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                        <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Attention Velocity</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-num text-xs font-bold text-slate-100">
                          {att.score}/100
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${attStyle.badgeClass}`}
                        >
                          {att.label}
                        </span>
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-[#0f131c] border border-[#2a2e39] space-y-2.5">
                      <div className="h-2 w-full rounded-full bg-[#1a202e] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${attStyle.barClass}`}
                          style={{ width: `${Math.max(3, Math.min(100, att.score))}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-num">
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-500">
                            1h Vol vs Avg
                          </div>
                          <div className="font-semibold text-slate-100">
                            {att.vol1hVsAvgMult.toFixed(1)}×
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-500">
                            1h Txns vs Avg
                          </div>
                          <div className="font-semibold text-slate-100">
                            {att.txns1hVsAvgMult.toFixed(1)}×
                          </div>
                        </div>
                        <div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-500">
                            1h Buy Pressure
                          </div>
                          <div
                            className={`font-semibold ${
                              att.buys1hRatioPct >= 55
                                ? 'text-[#26a69a]'
                                : att.buys1hRatioPct <= 45
                                ? 'text-[#ef5350]'
                                : 'text-slate-200'
                            }`}
                          >
                            {att.buys1hRatioPct.toFixed(0)}%
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-400 leading-snug">
                        {att.note}
                      </p>
                    </div>
                  </section>
                );
              })()}

              {/* 8. 1-Tap Terminal & X Research Links */}
              {report.researchLinks && report.researchLinks.length > 0 && (
                <section data-testid="research-links" className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <Compass className="w-3.5 h-3.5 text-indigo-400" />
                    <span>1-Tap Terminal &amp; X Research</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {report.researchLinks.map((link) => (
                      <a
                        key={link.id}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#161b26] hover:bg-[#22293a] border border-[#2a2e39] hover:border-slate-600 text-[11px] font-semibold text-slate-200 transition-colors"
                      >
                        <span>{link.label}</span>
                        <ExternalLink className="w-3 h-3 text-slate-400" />
                      </a>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer Disclaimer */}
        <div className="px-4 py-2.5 border-t border-[#2a2e39] bg-[#161b26] shrink-0">
          <p className="text-[10px] text-slate-500 text-center leading-snug">
            Automated indicator readout — not financial advice. Always wait for candle close confirmation.
          </p>
        </div>
      </aside>
    </div>
  );
};
