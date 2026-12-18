import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Clock,
  Code2,
  FileCode2,
  Flame,
  FlaskConical,
  Layers,
  LineChart,
  Radio,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Target,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { DisplayMode, Timeframe, TokenPair } from '../types/chart';
import type { RecentTokenEntry } from '../services/storage';
import type { RugCheckSummary } from '../services/rugCheck';

export interface ConfluencePreset {
  id: string;
  name: string;
  subtitle: string;
  indicators: Array<{
    indicatorId: string;
    inputValues?: Record<string, string | number | boolean>;
  }>;
}

export const CONFLUENCE_PRESETS: ConfluencePreset[] = [
  {
    id: 'tv-default-engine',
    name: 'TV Default A+ Engine',
    subtitle: 'EMA + VWAP + Vol Surge + MFI · #1 TV Default formula',
    indicators: [{ indicatorId: 'tv-default-confluence' }],
  },
  {
    id: 'fib-sniper',
    name: 'Fib Sniper',
    subtitle: 'Fib + VPVR Z1/Z2 + Active Vol + Auto TP/Stop',
    indicators: [{ indicatorId: 'vpvr-fib-vol-sniper' }],
  },
  {
    id: 'camarilla-sniper',
    name: 'Camarilla',
    subtitle: 'S4/S3/R3/R4 + VWAP + VPVR HVN Confluence',
    indicators: [{ indicatorId: 'camarilla-vwap-vpvr' }],
  },
  {
    id: 'dip-buy',
    name: 'Dip-Buy Stack',
    subtitle: 'VPVR 250 + Live Order Blocks · Cleanest V-bottoms',
    indicators: [
      {
        indicatorId: 'vpvr-isolated-peaks',
        inputValues: { vp_widthPct: 16, fib_showExt: false },
      },
      {
        indicatorId: 'luxalgo-order-blocks',
        inputValues: { show_past_obs: false, bull_ext_last: 2, bear_ext_last: 2 },
      },
    ],
  },
  {
    id: 'dip-buy-div',
    name: 'Dip-Buy + Div',
    subtitle: 'VPVR 250 + Live OBs + Multi-Divergence (RSI+MFI+OBV)',
    indicators: [
      {
        indicatorId: 'vpvr-isolated-peaks',
        inputValues: { vp_widthPct: 16, fib_showExt: false },
      },
      {
        indicatorId: 'luxalgo-order-blocks',
        inputValues: { show_past_obs: false, bull_ext_last: 2, bear_ext_last: 2 },
      },
      {
        indicatorId: 'multi-divergence-overlay',
      },
    ],
  },
  {
    id: 'dip-buy-path',
    name: 'Dip-Buy + Path',
    subtitle: 'VPVR 250 + Live OBs + Live & Past Liquidity Scenario Path',
    indicators: [
      {
        indicatorId: 'vpvr-isolated-peaks',
        inputValues: { vp_widthPct: 16, fib_showExt: false },
      },
      {
        indicatorId: 'luxalgo-order-blocks',
        inputValues: { show_past_obs: false, bull_ext_last: 2, bear_ext_last: 2 },
      },
      {
        indicatorId: 'liquidity-scenario-path',
      },
    ],
  },
  {
    id: 'high-wr',
    name: 'High-WR Demand',
    subtitle: 'Smart Money BOS + Live Order Blocks · Cleanest entries',
    indicators: [
      { indicatorId: 'smart-money-bos' },
      {
        indicatorId: 'luxalgo-order-blocks',
        inputValues: { show_past_obs: false, bull_ext_last: 2, bear_ext_last: 2 },
      },
    ],
  },
  {
    id: 'safe-retest',
    name: 'Safe Retest (R★)',
    subtitle: 'VPVR 250 + S/R R★ Only · Lowest drawdown',
    indicators: [
      {
        indicatorId: 'vpvr-isolated-peaks',
        inputValues: { vp_widthPct: 16, fib_showExt: false, fib_showEntries: false },
      },
      { indicatorId: 'chartprime-sr-retest', inputValues: { vpvrStrict: true } },
    ],
  },
  {
    id: 'ath-runner',
    name: 'ATH Runner Stack',
    subtitle: 'Live OB + VPVR ATH Targets + UT Bot trailing stop',
    indicators: [
      {
        indicatorId: 'vpvr-isolated-peaks',
        inputValues: {
          vp_widthPct: 16,
          fib_showExt: true,
          fib_showGP: false,
          fib_showEntries: false,
        },
      },
      {
        indicatorId: 'luxalgo-order-blocks',
        inputValues: { show_past_obs: false, bull_ext_last: 2, bear_ext_last: 2 },
      },
      { indicatorId: 'ut-bot-alerts' },
    ],
  },
  {
    id: 'range-scalp',
    name: 'Range Scalp',
    subtitle: 'VWAP Bands + WaveTrend · Sideways mean-reversion',
    indicators: [
      { indicatorId: 'vwap-std-bands' },
      { indicatorId: 'wavetrend-oscillator' },
    ],
  },
  {
    id: 'patterns-div',
    name: 'Patterns + Div',
    subtitle: 'Auto Chart Patterns v3 + Multi-Divergence (RSI+MFI+OBV)',
    indicators: [
      { indicatorId: 'auto-chart-patterns' },
      { indicatorId: 'multi-divergence-overlay' },
    ],
  },
];

export function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price === 0) return '$0.00';
  const abs = Math.abs(price);
  if (abs >= 1000) {
    return `$${price.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (abs >= 1) return `$${price.toFixed(4)}`;
  if (abs >= 0.01) return `$${price.toFixed(5)}`;
  if (abs >= 0.0001) return `$${price.toFixed(6)}`;
  if (abs >= 0.000001) return `$${price.toFixed(8)}`;
  return `$${price.toExponential(3)}`;
}

export function formatRawNumber(val: number): string {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(val / 1e3).toFixed(2)}K`;
  if (abs >= 1) return val.toFixed(3);
  if (abs >= 0.01) return val.toFixed(4);
  if (abs >= 0.0001) return val.toFixed(6);
  if (abs > 0) return val.toFixed(8);
  return '0';
}

export function formatCompactUsd(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '$0';
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(2)}M`;
  if (val >= 1e3) return `$${(val / 1e3).toFixed(1)}K`;
  return `$${val.toFixed(0)}`;
}

export function formatPercent(val: number): string {
  if (!Number.isFinite(val)) return '0.00%';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function getChainBadge(chainId: string): { label: string; className: string } {
  const c = chainId.toLowerCase();
  switch (c) {
    case 'solana':
      return {
        label: 'SOL',
        className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      };
    case 'ethereum':
    case 'eth':
      return {
        label: 'ETH',
        className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
      };
    case 'base':
      return {
        label: 'BASE',
        className: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
      };
    case 'bsc':
      return {
        label: 'BSC',
        className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      };
    case 'arbitrum':
      return {
        label: 'ARB',
        className: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
      };
    default:
      return {
        label: chainId.slice(0, 4).toUpperCase(),
        className: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
      };
  }
}

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

interface TopBarProps {
  selectedPair: TokenPair;
  livePrice: number;
  popularPairs: TokenPair[];
  recentTokens: RecentTokenEntry[];
  timeframe: Timeframe;
  displayMode: DisplayMode;
  isLogScale: boolean;
  isSimulated: boolean;
  isLoadingCandles: boolean;
  activeIndicatorCount: number;
  activeIndicatorIds: string[];
  isEditorOpen: boolean;
  onSelectPair: (pair: TokenPair) => void;
  onRemoveRecentToken: (pairAddress: string) => void;
  onClearRecentTokens: () => void;
  onOpenTokenSearch: () => void;
  onChangeTimeframe: (tf: Timeframe) => void;
  onChangeDisplayMode: (mode: DisplayMode) => void;
  onToggleLogScale: () => void;
  onApplyPreset: (preset: ConfluencePreset) => void;
  onOpenIndicatorLibrary: (initialTab: 'import' | 'community' | 'my') => void;
  onToggleEditor: () => void;
  onOpenTradeBrief: () => void;
  onOpenBacktester: () => void;
  onToggleTradePlanner: () => void;
  isTradePlannerOpen: boolean;
  rugCheck?: RugCheckSummary | null;
}

export const TopBar: React.FC<TopBarProps> = React.memo(({
  selectedPair,
  livePrice,
  recentTokens,
  timeframe,
  displayMode,
  isLogScale,
  isSimulated,
  isLoadingCandles,
  activeIndicatorCount,
  activeIndicatorIds,
  isEditorOpen,
  onSelectPair,
  onRemoveRecentToken,
  onClearRecentTokens,
  onOpenTokenSearch,
  onChangeTimeframe,
  onChangeDisplayMode,
  onToggleLogScale,
  onApplyPreset,
  onOpenIndicatorLibrary,
  onToggleEditor,
  onOpenTradeBrief,
  onOpenBacktester,
  onToggleTradePlanner,
  isTradePlannerOpen,
  rugCheck = null,
}) => {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isPresetsOpen, setIsPresetsOpen] = useState(false);
  const historyContainerRef = useRef<HTMLDivElement>(null);
  const presetsContainerRef = useRef<HTMLDivElement>(null);

  const activePresetId = useMemo(() => {
    const activeSorted = [...activeIndicatorIds].sort().join(',');
    for (const preset of CONFLUENCE_PRESETS) {
      const presetSorted = preset.indicators
        .map((i) => i.indicatorId)
        .sort()
        .join(',');
      if (activeSorted === presetSorted) return preset.id;
    }
    return null;
  }, [activeIndicatorIds]);

  useEffect(() => {
    if (!isHistoryOpen && !isPresetsOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        isHistoryOpen &&
        historyContainerRef.current &&
        !historyContainerRef.current.contains(e.target as Node)
      ) {
        setIsHistoryOpen(false);
      }
      if (
        isPresetsOpen &&
        presetsContainerRef.current &&
        !presetsContainerRef.current.contains(e.target as Node)
      ) {
        setIsPresetsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsHistoryOpen(false);
        setIsPresetsOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isHistoryOpen, isPresetsOpen]);
  const chainBadge = getChainBadge(selectedPair.chainId);
  const isPositive = selectedPair.priceChange24h >= 0;

  const currentMcap =
    selectedPair.priceUsd > 0 && selectedPair.marketCap > 0
      ? (livePrice / selectedPair.priceUsd) * selectedPair.marketCap
      : selectedPair.marketCap || selectedPair.fdv;

  return (
    <header className="shrink-0 bg-[#131722] border-b border-[#2a2e39] select-none z-20 safe-top">
      <div className="flex flex-col md:flex-row md:flex-wrap md:min-h-12 md:items-center md:justify-between md:px-2.5 md:py-1.5 md:gap-x-2 md:gap-y-1.5">
        {/* Row 1 on mobile (<md): Brand + Token Selector + Presets + Indicators. Unwrapped on desktop via md:contents */}
        <div className="flex items-center justify-between gap-1.5 px-2 py-1.5 border-b border-[#2a2e39]/70 md:contents">
          {/* Left: Brand + Active Token Selector + Ultrawide Stats */}
          <div className="flex items-center gap-1.5 md:gap-2 min-w-0 md:shrink-0 md:order-1 md:mr-auto">
            {/* Brand */}
            <div className="flex items-center gap-1.5 pr-1.5 md:pr-2 border-r border-[#2a2e39] shrink-0">
              <div className="w-7 h-7 rounded-md bg-gradient-to-br from-emerald-500/25 via-cyan-500/20 to-indigo-500/30 border border-emerald-400/30 flex items-center justify-center shadow-inner">
                <Flame className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="hidden sm:flex flex-col leading-none">
                <span className="text-[13px] font-bold tracking-tight text-slate-100">
                  Meme<span className="text-emerald-400">Pine</span>
                </span>
                <span className="text-[9px] uppercase tracking-widest text-slate-500 font-medium">
                  Terminal
                </span>
              </div>
            </div>

            {/* Active Token Selector Button */}
            <button
              type="button"
              onClick={onOpenTokenSearch}
              data-testid="token-selector-btn"
              className="group flex items-center gap-1.5 md:gap-2 px-2 md:px-2.5 py-1.5 rounded-md bg-[#1e222d] hover:bg-[#252a38] active:bg-[#2a3040] border border-[#2a2e39] hover:border-slate-600/80 transition-colors cursor-pointer min-w-0 shrink md:shrink-0"
              title="Search memecoins by symbol, name, or contract address"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-400 transition-colors shrink-0" />
              <span className="text-xs font-bold text-slate-100 tracking-tight truncate">
                {selectedPair.baseToken.symbol}
                <span className="hidden sm:inline text-slate-500 font-normal">
                  /{selectedPair.quoteToken.symbol}
                </span>
              </span>
              <span
                className={`hidden sm:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border leading-none shrink-0 ${chainBadge.className}`}
              >
                {chainBadge.label}
              </span>
              <span className="font-mono-num text-[11px] md:text-xs font-semibold text-slate-100 shrink-0">
                {formatPrice(livePrice)}
              </span>
              <span
                className={`font-mono-num text-[10px] md:text-[11px] font-semibold px-1 md:px-1.5 py-0.5 rounded leading-none shrink-0 ${
                  isPositive
                    ? 'bg-[#26a69a]/15 text-[#26a69a]'
                    : 'bg-[#ef5350]/15 text-[#ef5350]'
                }`}
              >
                {formatPercent(selectedPair.priceChange24h)}
              </span>
              {!isLoadingCandles && isSimulated && (
                <span
                  data-testid="topbar-sim-badge"
                  title="Simulated demo candles — live DEX OHLCV unavailable for this pool/timeframe"
                  className="font-mono-num text-[9px] md:text-[10px] font-bold px-1 md:px-1.5 py-0.5 rounded leading-none shrink-0 bg-amber-500/15 text-amber-300 border border-amber-500/40"
                >
                  SIM
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-300 shrink-0" />
            </button>

            {/* Compact On-Chain Safety Shield Pill (opens Trade Brief) */}
            {(() => {
              const isKnown = Boolean(
                rugCheck && rugCheck.supported && rugCheck.status !== 'UNKNOWN'
              );
              const label = !isKnown
                ? '—'
                : rugCheck!.status === 'SAFE'
                ? 'SAFE'
                : rugCheck!.status === 'WARN'
                ? 'WARN'
                : 'RISK';
              const toneClass = !isKnown
                ? 'hidden sm:inline-flex bg-[#1e222d] hover:bg-[#252a38] text-slate-400 border-[#2a2e39]'
                : rugCheck!.status === 'SAFE'
                ? 'inline-flex bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : rugCheck!.status === 'WARN'
                ? 'inline-flex bg-amber-500/12 hover:bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'inline-flex bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-500/45';
              return (
                <button
                  type="button"
                  onClick={onOpenTradeBrief}
                  data-testid="safety-pill"
                  className={`items-center gap-1 px-1.5 py-1.5 rounded-md border text-[10px] font-bold tracking-wide transition-colors cursor-pointer shrink-0 ${toneClass}`}
                  title={
                    isKnown
                      ? `RugCheck On-Chain Safety: ${rugCheck!.status} — Click for full Trade Brief`
                      : 'On-Chain Safety (Solana RugCheck) — Click for full Trade Brief'
                  }
                >
                  {isKnown && rugCheck!.status === 'SAFE' ? (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  ) : isKnown ? (
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ShieldQuestion className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className={isKnown ? 'inline' : 'hidden xl:inline'}>{label}</span>
                </button>
              );
            })()}

            {/* Memecoin Key Metrics (MCAP / LIQ / VOL / Feed) — ultrawide >=1720px only */}
            <div className="hidden min-[1720px]:flex items-center gap-3 pl-2 border-l border-[#2a2e39] text-[11px] shrink-0">
              <div className="flex flex-col leading-tight">
                <span className="text-[9px] uppercase tracking-wider text-slate-500">MCAP</span>
                <span className="font-mono-num font-semibold text-slate-200">
                  {formatCompactUsd(currentMcap)}
                </span>
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-[9px] uppercase tracking-wider text-slate-500">LIQ</span>
                <span className="font-mono-num font-semibold text-slate-200">
                  {formatCompactUsd(selectedPair.liquidityUsd)}
                </span>
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-[9px] uppercase tracking-wider text-slate-500">24H VOL</span>
                <span className="font-mono-num font-semibold text-slate-200">
                  {formatCompactUsd(selectedPair.volume24h)}
                </span>
              </div>
              <div
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${
                  isLoadingCandles
                    ? 'bg-slate-800 text-slate-400 border-slate-700'
                    : isSimulated
                    ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                    : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                }`}
                title={
                  isSimulated
                    ? 'Simulated high-volatility memecoin feed (live DEX API unavailable or rate-limited)'
                    : 'Live on-chain DEX market feed via GeckoTerminal & DexScreener'
                }
              >
                <Radio className={`w-2.5 h-2.5 ${!isSimulated && !isLoadingCandles ? 'animate-pulse' : ''}`} />
                <span>{isLoadingCandles ? 'SYNC' : isSimulated ? 'SIM' : 'LIVE'}</span>
              </div>
            </div>
          </div>

          {/* Mobile Row 1 Right / Desktop Right Cluster: Presets + Indicators */}
          <div className="flex items-center gap-1 md:gap-1.5 shrink-0 md:order-3">
            {/* 1-Click Confluence Presets Dropdown */}
            <div ref={presetsContainerRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsHistoryOpen(false);
                  setIsPresetsOpen((v) => !v);
                }}
                data-testid="presets-btn"
                className={`flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                  isPresetsOpen || activePresetId
                    ? 'bg-indigo-500/15 text-indigo-200 border-indigo-500/40 hover:bg-indigo-500/20'
                    : 'bg-[#1e222d] hover:bg-[#262b38] text-slate-200 border-[#2a2e39] hover:border-slate-600'
                }`}
                title="Switch between curated 1-click confluence indicator stacks"
              >
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                <span className="hidden 2xl:inline">Presets</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {isPresetsOpen && (
                <div
                  data-testid="presets-dropdown"
                  className="fixed top-[calc(3rem+env(safe-area-inset-top,0px))] left-2 right-2 sm:left-auto sm:right-2 sm:w-80 md:absolute md:top-full md:right-0 md:left-auto md:mt-1.5 md:w-80 max-w-[calc(100vw-16px)] max-h-[72dvh] overflow-y-auto overscroll-contain bg-[#131722] border border-[#2a2e39] rounded-xl shadow-2xl shadow-black/75 z-50"
                >
                  <div className="flex items-center justify-between px-3 py-2 bg-[#161b26] border-b border-[#2a2e39] sticky top-0 z-10">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                      <Layers className="w-3.5 h-3.5 text-indigo-400" />
                      <span>Confluence Presets</span>
                    </div>
                    <span className="text-[10px] font-medium text-slate-400">
                      1-Click Stacks
                    </span>
                  </div>

                  <div className="divide-y divide-[#2a2e39]/60">
                    {CONFLUENCE_PRESETS.map((preset) => {
                      const isActive = preset.id === activePresetId;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          data-testid={`preset-item-${preset.id}`}
                          onClick={() => {
                            onApplyPreset(preset);
                            setIsPresetsOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            isActive
                              ? 'bg-indigo-500/15 border-l-2 border-l-indigo-400'
                              : 'hover:bg-[#1e222d] active:bg-[#252b3b]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-slate-100 truncate">
                                {preset.name}
                              </span>
                              {isActive && (
                                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                              {preset.subtitle}
                            </p>
                          </div>
                          <span className="font-mono-num text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#0b0e14] text-cyan-300 border border-[#2a2e39] shrink-0">
                            {preset.indicators.length} ind
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Indicators Library Button */}
            <button
              type="button"
              onClick={() => onOpenIndicatorLibrary('community')}
              data-testid="indicators-btn"
              className="flex items-center gap-1 md:gap-1.5 px-2 md:px-2.5 py-1.5 rounded-md bg-[#1e222d] hover:bg-[#262b38] active:bg-[#2c3344] border border-[#2a2e39] hover:border-slate-600 text-xs font-medium text-slate-200 transition-colors cursor-pointer shrink-0"
              title="Open Indicators Library"
            >
              <LineChart className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden 2xl:inline">Indicators</span>
              {activeIndicatorCount > 0 && (
                <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {activeIndicatorCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Row 2 on mobile (<md): Horizontally scrollable Brief + Backtest + Timeframes + MCAP/Price + Log + History + Import + Editor */}
        <div className="flex items-center gap-1.5 px-2 py-1.5 overflow-x-auto no-scrollbar overscroll-x-contain md:overflow-visible md:flex-wrap md:p-0 md:order-2">
          {/* 1-Tap Trade Brief CTA */}
          <button
            type="button"
            onClick={onOpenTradeBrief}
            data-testid="trade-brief-btn"
            className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-cyan-500/12 hover:bg-cyan-500/20 active:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            title="1-Tap Trade Brief: 15m Dip-Buy Zones, TP Ladder, 5m TV Default A+, and Live Flow"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-400" />
            <span>Brief</span>
          </button>

          {/* In-App $1,000 Backtester CTA */}
          <button
            type="button"
            onClick={onOpenBacktester}
            data-testid="backtest-btn"
            className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-violet-500/12 hover:bg-violet-500/20 active:bg-violet-500/25 border border-violet-500/40 text-violet-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
            title="Run $1,000 Causal Strategy Backtester on current chart candles"
          >
            <FlaskConical className="w-3.5 h-3.5 text-violet-300" />
            <span className="inline md:hidden 2xl:inline">Backtest</span>
          </button>

          {/* 2-Buy Trade Planner Toggle */}
          <button
            type="button"
            onClick={onToggleTradePlanner}
            data-testid="trade-plan-btn"
            className={`flex items-center gap-1 px-2 py-1.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
              isTradePlannerOpen
                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                : 'bg-emerald-500/12 hover:bg-emerald-500/20 active:bg-emerald-500/25 border-emerald-500/40 text-emerald-200'
            }`}
            title="2-Buy Trade Planner & On-Chart Risk/Reward Visualizer"
          >
            <Target className="w-3.5 h-3.5 text-emerald-400" />
            <span className="inline md:hidden 2xl:inline">Plan</span>
          </button>

          {/* Timeframe Selector */}
          <div
            className="flex items-center bg-[#0b0e14] border border-[#2a2e39] rounded-md p-0.5 shrink-0"
            role="group"
            aria-label="Chart timeframe"
          >
            {TIMEFRAMES.map((tf) => {
              const active = tf === timeframe;
              return (
                <button
                  key={tf}
                  type="button"
                  onClick={() => onChangeTimeframe(tf)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold font-mono-num transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-indigo-500/25 text-indigo-200 shadow-xs'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e222d]'
                  }`}
                >
                  {tf}
                </button>
              );
            })}
          </div>

          {/* Price / MCAP Segmented Toggle */}
          <div
            className="flex items-center bg-[#0b0e14] border border-[#2a2e39] rounded-md p-0.5 shrink-0"
            role="group"
            aria-label="Display mode"
          >
            <button
              type="button"
              onClick={() => onChangeDisplayMode('price')}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                displayMode === 'price'
                  ? 'bg-[#1e222d] text-slate-100'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              Price
            </button>
            <button
              type="button"
              onClick={() => onChangeDisplayMode('mcap')}
              className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                displayMode === 'mcap'
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              MCAP
            </button>
          </div>

          {/* Log Scale Toggle */}
          <button
            type="button"
            onClick={onToggleLogScale}
            className={`px-2 py-1.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
              isLogScale
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                : 'bg-[#1e222d] text-slate-400 border-[#2a2e39] hover:text-slate-200'
            }`}
            title="Toggle logarithmic price scale"
          >
            Log
          </button>

          {/* Recently Viewed Tokens History Dropdown */}
          <div ref={historyContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setIsPresetsOpen(false);
                setIsHistoryOpen((v) => !v);
              }}
              data-testid="recent-history-btn"
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                isHistoryOpen
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-[#1e222d] hover:bg-[#252a38] text-slate-300 border-[#2a2e39] hover:border-slate-600'
              }`}
              title="Recently viewed tokens history"
            >
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span className="inline md:hidden 2xl:inline">History</span>
              {recentTokens.length > 0 && (
                <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-[#0b0e14] text-slate-300 border border-[#2a2e39]">
                  {recentTokens.length}
                </span>
              )}
            </button>

            {isHistoryOpen && (
              <div
                data-testid="recent-history-dropdown"
                className="fixed top-[calc(5.5rem+env(safe-area-inset-top,0px))] left-2 right-2 sm:left-auto sm:right-2 sm:w-80 md:absolute md:top-full md:right-0 md:left-auto md:mt-1.5 md:w-80 max-w-[calc(100vw-16px)] bg-[#131722] border border-[#2a2e39] rounded-xl shadow-2xl shadow-black/75 overflow-hidden z-50"
              >
                <div className="flex items-center justify-between px-3 py-2 bg-[#161b26] border-b border-[#2a2e39]">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Clock className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Recently Viewed</span>
                  </div>
                  {recentTokens.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onClearRecentTokens()}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="max-h-72 sm:max-h-80 overflow-y-auto overscroll-contain divide-y divide-[#2a2e39]/60">
                  {recentTokens.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No recently viewed tokens yet.
                    </div>
                  ) : (
                    recentTokens.map((entry) => {
                      const { pair, viewedAt } = entry;
                      const badge = getChainBadge(pair.chainId);
                      const isCurrent =
                        pair.pairAddress.toLowerCase() ===
                        selectedPair.pairAddress.toLowerCase();
                      const isUp = pair.priceChange24h >= 0;

                      return (
                        <div
                          key={`${pair.chainId}:${pair.pairAddress}`}
                          onClick={() => {
                            onSelectPair(pair);
                            setIsHistoryOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-indigo-500/12 border-l-2 border-l-indigo-400'
                              : 'hover:bg-[#1e222d] active:bg-[#252b3b]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-100 truncate">
                                {pair.baseToken.symbol}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                /{pair.quoteToken.symbol}
                              </span>
                              <span
                                className={`text-[9px] font-semibold px-1 py-0.5 rounded border leading-none ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                              <span className="truncate">{pair.baseToken.name}</span>
                              <span>·</span>
                              <span className="shrink-0">{formatRelativeTime(viewedAt)}</span>
                            </div>
                          </div>

                          <div className="text-right font-mono-num shrink-0">
                            <div className="text-[11px] font-semibold text-slate-100">
                              {formatPrice(pair.priceUsd)}
                            </div>
                            <div
                              className={`text-[10px] font-semibold ${
                                isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'
                              }`}
                            >
                              {formatPercent(pair.priceChange24h)}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveRecentToken(pair.pairAddress);
                            }}
                            className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0"
                            title="Remove from history"
                            aria-label={`Remove ${pair.baseToken.symbol} from history`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="hidden md:block h-5 w-px bg-[#2a2e39] mx-0.5 shrink-0" />

          {/* Import Pine Script Primary CTA */}
          <button
            type="button"
            onClick={() => onOpenIndicatorLibrary('import')}
            data-testid="import-pine-btn"
            className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white text-xs font-semibold shadow-sm shadow-indigo-950/50 transition-colors cursor-pointer shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">
              Import<span className="inline md:hidden 2xl:inline"> Pine</span>
            </span>
          </button>

          {/* Pine Editor Drawer Toggle */}
          <button
            type="button"
            onClick={onToggleEditor}
            data-testid="pine-editor-btn"
            className={`flex items-center gap-1.5 px-2 md:px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              isEditorOpen
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-[#1e222d] hover:bg-[#262b38] text-slate-300 border-[#2a2e39]'
            }`}
            title="Toggle Pine Script Editor Drawer"
          >
            {isEditorOpen ? (
              <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Code2 className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span className="hidden 2xl:inline">Pine Editor</span>
          </button>
        </div>
      </div>
    </header>
  );
});
TopBar.displayName = 'TopBar';
