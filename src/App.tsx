import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DisplayMode, OHLCVCandle, Timeframe, TokenPair } from './types/chart';
import type {
  ActiveIndicatorInstance,
  PineExecutionResult,
  SavedIndicator,
} from './types/pine';
import {
  POPULAR_MEMECOINS,
  fetchOHLCV,
  clearOhlcvCache,
  fetchOlderOHLCV,
  getPopularMemecoins,
  searchMemecoins,
  scaleCandlesToMarketCap,
  subscribeLiveTick,
} from './services/marketData';
import {
  clearRecentTokens,
  deleteUserIndicator,
  loadActiveIndicators,
  loadRecentTokens,
  loadSettings,
  loadUserIndicators,
  loadWatchlist,
  recordRecentToken,
  removeRecentToken,
  saveActiveIndicators,
  saveSettings,
  saveUserIndicator,
  toggleWatchlistPair,
  type RecentTokenEntry,
} from './services/storage';
import {
  parsePineMetadata,
  runIndicatorsInWorker,
  type PineWorkerJob,
} from './pine';
import {
  COMMUNITY_INDICATORS,
  DEFAULT_ACTIVE_INDICATOR_IDS,
} from './data/communityIndicators';
import { CONFLUENCE_PRESETS, TopBar, type ConfluencePreset } from './components/TopBar';
import { TradingChart, type RenderedIndicator } from './components/TradingChart';
import {
  IndicatorLibraryModal,
  type IndicatorLibraryTab,
} from './components/IndicatorLibraryModal';
const PineEditorDrawer = lazy(() => import('./components/PineEditorDrawer').then((m) => ({ default: m.PineEditorDrawer })));
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';
import { TokenSearchModal } from './components/TokenSearchModal';
const TradeBriefModal = lazy(() => import('./components/TradeBriefModal').then((m) => ({ default: m.TradeBriefModal })));
const BacktesterModal = lazy(() => import('./components/BacktesterModal').then((m) => ({ default: m.BacktesterModal })));
import { TradePlannerPopover } from './components/TradePlannerPopover';
import {
  generateTradeBrief,
  type TradeBriefReport,
} from './services/tradeBrief';
import {
  runTokenBacktest,
  runWalkForwardAutoTune,
  type BacktestReport,
  type BacktestStrategyResult,
  type WalkForwardResult,
} from './services/backtester';
import {
  buildAutoTradePlan,
  type TradePlan,
  type TradePlanMode,
} from './services/tradePlanner';
import {
  computeMtfConfluence,
  type MtfConfluenceSummary,
} from './services/mtfConfluence';
import {
  fetchRugCheck,
  type RugCheckSummary,
} from './services/rugCheck';

function createDefaultActiveInstances(): ActiveIndicatorInstance[] {
  return DEFAULT_ACTIVE_INDICATOR_IDS.map((id, idx) => ({
    instanceId: `inst-default-${id}-${idx}`,
    indicatorId: id,
    visible: true,
    inputValues: {},
  }));
}

const VALID_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

/**
 * Resolve known URL deep-link pair/timeframe synchronously before the first
 * render so the initial OHLCV fetch targets the linked chart directly instead
 * of fetching the saved/default pair first and burning an extra GeckoTerminal
 * request.
 */
function getInitialPairFromUrl(): TokenPair | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const pairParam = params.get('pair');
    if (!pairParam) return null;
    const chainParam = params.get('chain')?.toLowerCase();
    const localMatch = [...POPULAR_MEMECOINS, ...loadWatchlist()].find(
      (p) =>
        (p.pairAddress.toLowerCase() === pairParam.toLowerCase() ||
          p.baseToken.address.toLowerCase() === pairParam.toLowerCase()) &&
        (!chainParam || p.chainId.toLowerCase() === chainParam)
    );
    return localMatch ?? null;
  } catch {
    return null;
  }
}

function getInitialTimeframeFromUrl(): Timeframe | null {
  if (typeof window === 'undefined') return null;
  try {
    const tfParam = new URLSearchParams(window.location.search).get('tf');
    return tfParam && VALID_TIMEFRAMES.includes(tfParam as Timeframe)
      ? (tfParam as Timeframe)
      : null;
  } catch {
    return null;
  }
}

export const App: React.FC = () => {
  const initialSettings = useMemo(() => loadSettings(), []);

  const [popularPairs, setPopularPairs] = useState<TokenPair[]>(POPULAR_MEMECOINS);
  const [selectedPair, setSelectedPair] = useState<TokenPair>(
    () =>
      getInitialPairFromUrl() ??
      initialSettings.selectedPair ??
      POPULAR_MEMECOINS[0]
  );
  const [watchlist, setWatchlist] = useState<TokenPair[]>(() => loadWatchlist());
  const [recentTokens, setRecentTokens] = useState<RecentTokenEntry[]>(() =>
    loadRecentTokens()
  );
  const [timeframe, setTimeframe] = useState<Timeframe>(
    () => getInitialTimeframeFromUrl() ?? initialSettings.timeframe
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>(initialSettings.displayMode);
  const [isLogScale, setIsLogScale] = useState(false);

  // Market candle state
  const [rawCandles, setRawCandles] = useState<OHLCVCandle[]>([]);
  const [isSimulated, setIsSimulated] = useState(false);
  const [isLoadingCandles, setIsLoadingCandles] = useState(true);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [isLoadingMoreHistory, setIsLoadingMoreHistory] = useState(false);
  const [livePrice, setLivePrice] = useState<number>(selectedPair.priceUsd);

  const loadingMoreRef = useRef(false);
  const activePairTfRef = useRef(`${selectedPair.pairAddress}:${timeframe}`);
  activePairTfRef.current = `${selectedPair.pairAddress}:${timeframe}`;
  const selectedPairRef = useRef(selectedPair);
  selectedPairRef.current = selectedPair;

  // Indicators state
  const [userIndicators, setUserIndicators] = useState<SavedIndicator[]>(() =>
    loadUserIndicators()
  );
  const [activeInstances, setActiveInstances] = useState<ActiveIndicatorInstance[]>(() => {
    const saved = loadActiveIndicators();
    return saved.length > 0 ? saved : createDefaultActiveInstances();
  });

  // UI overlays / modals / drawer
  const [isTokenSearchOpen, setIsTokenSearchOpen] = useState(false);
  const [libraryModal, setLibraryModal] = useState<{
    open: boolean;
    tab: IndicatorLibraryTab;
  }>({ open: false, tab: 'community' });
  const [settingsInstanceId, setSettingsInstanceId] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editorIndicatorId, setEditorIndicatorId] = useState<string | null>(
    DEFAULT_ACTIVE_INDICATOR_IDS[0] ?? null
  );
  const [tradeBriefOpen, setTradeBriefOpen] = useState(false);
  const [tradeBriefReport, setTradeBriefReport] = useState<TradeBriefReport | null>(null);
  const [tradeBriefLoading, setTradeBriefLoading] = useState(false);
  const [tradeBriefError, setTradeBriefError] = useState<string | null>(null);
  const tradeBriefRequestIdRef = useRef(0);
  const [backtestOpen, setBacktestOpen] = useState(false);
  const [backtestReport, setBacktestReport] = useState<BacktestReport | null>(null);
  const [backtestRunning, setBacktestRunning] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestCapital, setBacktestCapital] = useState(1000);
  const [backtestFee, setBacktestFee] = useState(1.5);
  const backtestRequestIdRef = useRef(0);
  const [walkForwardResult, setWalkForwardResult] = useState<WalkForwardResult | null>(null);
  const [walkForwardRunning, setWalkForwardRunning] = useState(false);
  const [walkForwardError, setWalkForwardError] = useState<string | null>(null);
  const walkForwardRequestIdRef = useRef(0);

  // Feature #1: On-Chart 2-Buy Trade Planner
  const [tradePlanOpen, setTradePlanOpen] = useState(false);
  const [tradePlan, setTradePlan] = useState<TradePlan | null>(null);
  const [tradePlanLoading, setTradePlanLoading] = useState(false);
  const [tradePlanError, setTradePlanError] = useState<string | null>(null);
  const tradePlanRequestIdRef = useRef(0);

  // Feature #2: Live Multi-Timeframe Confluence Strip (5m · 15m · 1h)
  const [mtfConfluence, setMtfConfluence] = useState<MtfConfluenceSummary | null>(null);
  const [mtfLoading, setMtfLoading] = useState(false);
  const mtfRequestIdRef = useRef(0);

  // On-Chain Safety (RugCheck) pill in TopBar
  const [rugCheck, setRugCheck] = useState<RugCheckSummary | null>(null);

  // Refresh popular memecoins live in background
  useEffect(() => {
    let cancelled = false;
    void getPopularMemecoins().then((pairs) => {
      if (cancelled || pairs.length === 0) return;
      setPopularPairs(pairs);

      // The bundled curated snapshot can contain old pool addresses and stale
      // prices. If the current selection came from that snapshot (initial
      // default, saved settings, recent token, or deep link), replace it with
      // the live refreshed entry so the chart loads the token's real pool.
      // A pool explicitly chosen elsewhere (search result / watchlist) is kept.
      setSelectedPair((prev) => {
        const prevChain = prev.chainId.toLowerCase();
        const prevToken = prev.baseToken.address.toLowerCase();
        const live = pairs.find(
          (p) =>
            p.chainId.toLowerCase() === prevChain &&
            p.baseToken.address.toLowerCase() === prevToken
        );
        if (!live) return prev;
        const curated = POPULAR_MEMECOINS.find(
          (c) =>
            c.chainId.toLowerCase() === prevChain &&
            c.baseToken.address.toLowerCase() === prevToken
        );
        const prevPair = prev.pairAddress.toLowerCase();
        const livePair = live.pairAddress.toLowerCase();
        const isCuratedSnapshot =
          Boolean(curated) && prevPair === curated!.pairAddress.toLowerCase();
        // Older builds saved wildly stale snapshot prices (e.g. WIF $1.84 vs
        // live $0.12). Treat a large price mismatch as a stale saved entry too.
        const priceDiverged =
          prev.priceUsd > 0 &&
          live.priceUsd > 0 &&
          Math.abs(prev.priceUsd - live.priceUsd) /
            Math.max(prev.priceUsd, live.priceUsd) >
            0.2;
        if (livePair === prevPair || isCuratedSnapshot || priceDiverged) {
          return {
            ...live,
            logoUrl: live.logoUrl ?? curated?.logoUrl ?? prev.logoUrl,
          };
        }
        return prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch OHLCV whenever the selected pool or timeframe changes.
  // Depends on chain/pool/timeframe (not the whole pair object) so a background
  // quote/metrics refresh for the same pool does not reload candles or trigger
  // another history/MTF fetch.
  useEffect(() => {
    const pair = selectedPairRef.current;
    let cancelled = false;
    let unsubscribeTick: (() => void) | null = null;

    setIsLoadingCandles(true);
    setRawCandles([]);
    setHasMoreHistory(false);
    setIsLoadingMoreHistory(false);
    loadingMoreRef.current = false;
    setLivePrice(pair.priceUsd);

    void fetchOHLCV(pair, timeframe).then((res) => {
      if (cancelled) return;
      const effectivePair = res.resolvedPair ?? pair;
      setRawCandles(res.candles);
      setIsSimulated(res.isSimulated);
      setHasMoreHistory(!res.isSimulated && res.candles.length >= 20);
      setIsLoadingCandles(false);

      // If the requested pool was dead, adopt the resolved live pool + fresh
      // token metrics so the URL, header and live-tick poller all stay in sync.
      if (
        res.resolvedPair &&
        res.resolvedPair.pairAddress.toLowerCase() !== pair.pairAddress.toLowerCase()
      ) {
        const resolved = res.resolvedPair;
        setSelectedPair((prev) =>
          prev.pairAddress.toLowerCase() === pair.pairAddress.toLowerCase()
            ? resolved
            : prev
        );
        setPopularPairs((prev) =>
          prev.map((p) =>
            p.chainId.toLowerCase() === resolved.chainId.toLowerCase() &&
            p.baseToken.address.toLowerCase() ===
              resolved.baseToken.address.toLowerCase()
              ? { ...p, ...resolved }
              : p
          )
        );
      }

      const last = res.candles[res.candles.length - 1];
      if (last) {
        setLivePrice(last.close);
        unsubscribeTick = subscribeLiveTick({
          pair: effectivePair,
          timeframe,
          lastCandle: last,
          isSimulated: res.isSimulated,
          intervalMs: 1750,
          onBarRollover: () => {
            if (cancelled) return;
            clearOhlcvCache();
            fetchOHLCV(effectivePair, timeframe).then((fresh) => {
              if (cancelled || fresh.isSimulated || fresh.candles.length === 0) return;
              setRawCandles((prev) => {
                if (prev.length === 0) return fresh.candles;
                const byTime = new Map(prev.map((c) => [c.time, c]));
                for (const c of fresh.candles.slice(-4)) {
                  byTime.set(c.time, c);
                }
                return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
              });
            }).catch(() => {});
          },
          onTick: (updatedCandle, isNewBar) => {
            if (cancelled) return;
            setLivePrice(updatedCandle.close);
            setRawCandles((prev) => {
              if (prev.length === 0) return [updatedCandle];
              if (isNewBar) {
                return [...prev, updatedCandle];
              }
              const next = prev.slice();
              next[next.length - 1] = updatedCandle;
              return next;
            });
          },
        });
      }
    });

    return () => {
      cancelled = true;
      if (unsubscribeTick) unsubscribeTick();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPair.chainId, selectedPair.pairAddress, timeframe]);

  // Persist active indicators
  useEffect(() => {
    saveActiveIndicators(activeInstances);
  }, [activeInstances]);

  // Record every viewed token into Recently Viewed History
  useEffect(() => {
    setRecentTokens(recordRecentToken(selectedPair));
  }, [selectedPair]);

  // Deep-link URL hydration (?chain=...&pair=...&tf=...&preset=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tfParam = params.get('tf') as Timeframe | null;
      const validTfs: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
      if (tfParam && validTfs.includes(tfParam)) {
        setTimeframe(tfParam);
      }
      const presetParam = params.get('preset');
      if (presetParam) {
        const foundPreset = CONFLUENCE_PRESETS.find((p) => p.id === presetParam);
        if (foundPreset) {
          const now = Date.now();
          setActiveInstances(
            foundPreset.indicators.map((item, idx) => ({
              instanceId: `inst-url-${foundPreset.id}-${item.indicatorId}-${now}-${idx}`,
              indicatorId: item.indicatorId,
              visible: true,
              inputValues: { ...(item.inputValues ?? {}) },
            }))
          );
        }
      }
      const pairParam = params.get('pair');
      const chainParam = params.get('chain')?.toLowerCase();
      if (pairParam) {
        const localMatch = [...POPULAR_MEMECOINS, ...watchlist].find(
          (p) =>
            (p.pairAddress.toLowerCase() === pairParam.toLowerCase() ||
              p.baseToken.address.toLowerCase() === pairParam.toLowerCase()) &&
            (!chainParam || p.chainId.toLowerCase() === chainParam)
        );
        if (localMatch) {
          setSelectedPair((prev) =>
            prev.chainId.toLowerCase() === localMatch.chainId.toLowerCase() &&
            prev.pairAddress.toLowerCase() === localMatch.pairAddress.toLowerCase()
              ? prev
              : localMatch
          );
        } else {
          searchMemecoins(pairParam)
            .then((hits) => {
              const best = chainParam
                ? hits.find((h) => h.chainId.toLowerCase() === chainParam) ?? hits[0]
                : hits[0];
              if (best) setSelectedPair(best);
            })
            .catch(() => {});
        }
      }
    } catch {
      // Ignore malformed URL params
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep URL query params synced for shareable/bookmarkable charts
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('chain', selectedPair.chainId);
      url.searchParams.set('pair', selectedPair.pairAddress);
      url.searchParams.set('tf', timeframe);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, [selectedPair.chainId, selectedPair.pairAddress, timeframe]);

  // Persist workspace settings
  useEffect(() => {
    saveSettings({
      selectedPair,
      timeframe,
      displayMode,
    });
  }, [selectedPair, timeframe, displayMode]);

  // Scale candles for Price vs MCAP mode
  const displayCandles = useMemo(() => {
    if (displayMode === 'mcap') {
      return scaleCandlesToMarketCap(rawCandles, selectedPair);
    }
    return rawCandles;
  }, [rawCandles, displayMode, selectedPair]);

  // Map of all known indicators (community + user)
  const allIndicatorsMap = useMemo(() => {
    const map = new Map<string, SavedIndicator>();
    for (const ind of COMMUNITY_INDICATORS) {
      map.set(ind.id, ind);
    }
    for (const ind of userIndicators) {
      map.set(ind.id, ind);
    }
    return map;
  }, [userIndicators]);

  // Off-thread Pine Script execution results keyed by instanceId
  // Kept across recalculations so the chart never flickers or freezes.
  // Fast live intra-bar ticks (every 1.75s) update the chart immediately, while
  // heavy Pine indicator recalculation is throttled to once every 7s on intra-bar
  // ticks (and runs immediately on pair/tf/displayMode/indicator/settings/new-bar changes).
  const [executionResults, setExecutionResults] = useState<
    Record<string, PineExecutionResult>
  >({});
  const lastPineContextKeyRef = useRef<string>('');
  const lastPineBarCountRef = useRef<number>(0);
  const lastPineFirstTimeRef = useRef<number>(0);
  const lastPineRunAtRef = useRef<number>(0);
  const pineThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (pineThrottleTimerRef.current !== null) {
      clearTimeout(pineThrottleTimerRef.current);
      pineThrottleTimerRef.current = null;
    }

    if (displayCandles.length === 0 || activeInstances.length === 0) {
      if (activeInstances.length === 0) {
        setExecutionResults({});
      }
      return;
    }

    const jobs: PineWorkerJob[] = [];
    for (const instance of activeInstances) {
      const indicator = allIndicatorsMap.get(instance.indicatorId);
      if (!indicator) continue;
      jobs.push({
        instanceId: instance.instanceId,
        sourceCode: indicator.sourceCode,
        inputValues: instance.inputValues,
      });
    }

    if (jobs.length === 0) {
      setExecutionResults({});
      return;
    }

    const contextKey = `${selectedPair.pairAddress}:${timeframe}:${displayMode}:${JSON.stringify(
      jobs.map((j) => [j.instanceId, j.sourceCode.length, j.inputValues])
    )}`;
    const firstTime = displayCandles[0].time;
    const isStructuralChange =
      contextKey !== lastPineContextKeyRef.current ||
      displayCandles.length !== lastPineBarCountRef.current ||
      firstTime !== lastPineFirstTimeRef.current;

    let cancelled = false;
    const executeNow = () => {
      lastPineContextKeyRef.current = contextKey;
      lastPineBarCountRef.current = displayCandles.length;
      lastPineFirstTimeRef.current = firstTime;
      lastPineRunAtRef.current = Date.now();
      void runIndicatorsInWorker(jobs, displayCandles).then((results) => {
        if (!cancelled) {
          setExecutionResults(results);
        }
      });
    };

    const elapsed = Date.now() - lastPineRunAtRef.current;
    const INTRA_BAR_THROTTLE_MS = 7000;

    if (isStructuralChange || elapsed >= INTRA_BAR_THROTTLE_MS) {
      executeNow();
    } else {
      pineThrottleTimerRef.current = setTimeout(() => {
        pineThrottleTimerRef.current = null;
        if (!cancelled) executeNow();
      }, INTRA_BAR_THROTTLE_MS - elapsed);
    }

    return () => {
      cancelled = true;
      if (pineThrottleTimerRef.current !== null) {
        clearTimeout(pineThrottleTimerRef.current);
        pineThrottleTimerRef.current = null;
      }
    };
  }, [
    activeInstances,
    allIndicatorsMap,
    displayCandles,
    displayMode,
    selectedPair.pairAddress,
    timeframe,
  ]);

  // Combine active instances with latest off-thread Pine execution results
  const renderedIndicators = useMemo<RenderedIndicator[]>(() => {
    return activeInstances
      .map((instance): RenderedIndicator | null => {
        const indicator = allIndicatorsMap.get(instance.indicatorId);
        if (!indicator) return null;

        const existing = executionResults[instance.instanceId];
        if (existing) {
          const effectiveIndicator: SavedIndicator =
            existing.metadata.overlay !== indicator.overlay
              ? { ...indicator, overlay: existing.metadata.overlay }
              : indicator;
          return {
            instance,
            indicator: effectiveIndicator,
            result: existing,
          };
        }

        // Brief placeholder while worker computes initial result for a newly-added indicator
        const parsed = parsePineMetadata(indicator.sourceCode);
        return {
          instance,
          indicator,
          result: {
            metadata: parsed.metadata,
            plots: [],
            markers: [],
            hlines: [],
            fills: [],
            bgColors: [],
            boxes: [],
            lines: [],
            errors: parsed.errors,
            warnings: [],
          },
        };
      })
      .filter((x): x is RenderedIndicator => x !== null);
  }, [activeInstances, allIndicatorsMap, executionResults]);

  // Metadata parser helper passed to modal & drawer
  const parseMetadataOnly = useCallback(
    (sourceCode: string) => parsePineMetadata(sourceCode).metadata,
    []
  );

  const handleLoadMoreHistory = useCallback(() => {
    if (
      loadingMoreRef.current ||
      !hasMoreHistory ||
      isSimulated ||
      rawCandles.length === 0
    ) {
      return;
    }
    const oldestTime = rawCandles[0].time;
    const requestKey = `${selectedPair.pairAddress}:${timeframe}`;
    loadingMoreRef.current = true;
    setIsLoadingMoreHistory(true);

    void fetchOlderOHLCV(selectedPair, timeframe, oldestTime)
      .then(({ candles: older, hasMore }) => {
        if (activePairTfRef.current !== requestKey) return;
        setHasMoreHistory(hasMore);
        if (older.length > 0) {
          setRawCandles((prev) => {
            const byTime = new Map<number, OHLCVCandle>();
            for (const c of older) byTime.set(c.time, c);
            for (const c of prev) byTime.set(c.time, c);
            return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
          });
        }
      })
      .finally(() => {
        if (activePairTfRef.current === requestKey) {
          loadingMoreRef.current = false;
          setIsLoadingMoreHistory(false);
        }
      });
  }, [hasMoreHistory, isSimulated, rawCandles, selectedPair, timeframe]);

  // Handlers
  const handleSelectPair = useCallback((pair: TokenPair) => {
    setSelectedPair(pair);
  }, []);

  const handleToggleWatchlist = useCallback((pair: TokenPair) => {
    setWatchlist(toggleWatchlistPair(pair));
  }, []);

  const handleRemoveRecentToken = useCallback((pairAddress: string) => {
    setRecentTokens(removeRecentToken(pairAddress));
  }, []);

  const handleClearRecentTokens = useCallback(() => {
    clearRecentTokens();
    setRecentTokens([]);
  }, []);

  const handleAddIndicatorToChart = useCallback((indicator: SavedIndicator) => {
    const instance: ActiveIndicatorInstance = {
      instanceId: `inst-${indicator.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      indicatorId: indicator.id,
      visible: true,
      inputValues: {},
    };
    setActiveInstances((prev) => [...prev, instance]);
  }, []);

  const handleApplyPreset = useCallback((preset: ConfluencePreset) => {
    const now = Date.now();
    const nextInstances: ActiveIndicatorInstance[] = preset.indicators.map(
      (item, idx) => ({
        instanceId: `inst-preset-${preset.id}-${item.indicatorId}-${now}-${idx}`,
        indicatorId: item.indicatorId,
        visible: true,
        inputValues: item.inputValues ? { ...item.inputValues } : {},
      })
    );
    setActiveInstances(nextInstances);
    setSettingsInstanceId(null);
  }, []);

  const handleSaveUserIndicator = useCallback(
    (indicator: SavedIndicator, addToChart: boolean) => {
      const updated = saveUserIndicator(indicator);
      setUserIndicators(updated);
      if (addToChart) {
        handleAddIndicatorToChart(indicator);
      }
    },
    [handleAddIndicatorToChart]
  );

  const handleDeleteUserIndicator = useCallback((indicatorId: string) => {
    const updated = deleteUserIndicator(indicatorId);
    setUserIndicators(updated);
    setActiveInstances((prev) => prev.filter((inst) => inst.indicatorId !== indicatorId));
    setEditorIndicatorId((prev) => (prev === indicatorId ? null : prev));
  }, []);

  const handleToggleVisibility = useCallback((instanceId: string) => {
    setActiveInstances((prev) =>
      prev.map((inst) =>
        inst.instanceId === instanceId ? { ...inst, visible: !inst.visible } : inst
      )
    );
  }, []);

  const handleRemoveIndicator = useCallback((instanceId: string) => {
    setActiveInstances((prev) => prev.filter((inst) => inst.instanceId !== instanceId));
    setSettingsInstanceId((prev) => (prev === instanceId ? null : prev));
  }, []);

  const handleChangeInput = useCallback(
    (instanceId: string, inputId: string, value: string | number | boolean) => {
      setActiveInstances((prev) =>
        prev.map((inst) =>
          inst.instanceId === instanceId
            ? {
                ...inst,
                inputValues: {
                  ...inst.inputValues,
                  [inputId]: value,
                },
              }
            : inst
        )
      );
    },
    []
  );

  const handleResetInputDefaults = useCallback((instanceId: string) => {
    setActiveInstances((prev) =>
      prev.map((inst) =>
        inst.instanceId === instanceId ? { ...inst, inputValues: {} } : inst
      )
    );
  }, []);

  const handleOpenInEditor = useCallback((indicatorId: string) => {
    setEditorIndicatorId(indicatorId);
    setIsEditorOpen(true);
  }, []);

  const handleInspectInEditor = useCallback((indicator: SavedIndicator) => {
    setEditorIndicatorId(indicator.id);
    setIsEditorOpen(true);
  }, []);

  const handleApplyEditorCode = useCallback(
    (indicatorId: string, updatedCode: string) => {
      const target = allIndicatorsMap.get(indicatorId);
      const { metadata } = parsePineMetadata(updatedCode);

      if (!target || target.isBuiltIn) {
        // Fork built-in community script into a user script & swap active instances
        const newId = `user-fork-${Date.now()}`;
        const forked: SavedIndicator = {
          id: newId,
          name: metadata.title || (target ? `${target.name} (Custom)` : 'Custom Script'),
          shortName: metadata.shortTitle || metadata.title || 'Custom',
          author: 'Custom',
          description: target
            ? `Forked from ${target.name}`
            : `Custom Pine Script v${metadata.version}`,
          category: metadata.overlay ? 'Overlay' : 'Oscillator',
          overlay: metadata.overlay,
          sourceCode: updatedCode,
          isBuiltIn: false,
          createdAt: Date.now(),
        };
        const updatedList = saveUserIndicator(forked);
        setUserIndicators(updatedList);
        setEditorIndicatorId(newId);

        setActiveInstances((prev) => {
          const hasMatching = prev.some((i) => i.indicatorId === indicatorId);
          if (hasMatching) {
            return prev.map((i) =>
              i.indicatorId === indicatorId ? { ...i, indicatorId: newId } : i
            );
          }
          return [
            ...prev,
            {
              instanceId: `inst-${newId}-${Date.now()}`,
              indicatorId: newId,
              visible: true,
              inputValues: {},
            },
          ];
        });
      } else {
        // Update existing user script in place
        const updatedInd: SavedIndicator = {
          ...target,
          name: metadata.title || target.name,
          shortName: metadata.shortTitle || metadata.title || target.shortName,
          overlay: metadata.overlay,
          category: metadata.overlay ? 'Overlay' : 'Oscillator',
          sourceCode: updatedCode,
        };
        const updatedList = saveUserIndicator(updatedInd);
        setUserIndicators(updatedList);
      }
    },
    [allIndicatorsMap]
  );

  const handleSaveEditorAsNew = useCallback(
    (sourceCode: string) => {
      const trimmed = sourceCode.trim();
      if (!trimmed) return;
      const { metadata } = parsePineMetadata(trimmed);
      const newId = `user-${Date.now()}`;
      const saved: SavedIndicator = {
        id: newId,
        name: metadata.title || 'New Pine Script',
        shortName: metadata.shortTitle || metadata.title || 'Custom',
        author: 'Custom',
        description: `Saved from Pine Editor (v${metadata.version})`,
        category: metadata.overlay ? 'Overlay' : 'Oscillator',
        overlay: metadata.overlay,
        sourceCode: trimmed,
        isBuiltIn: false,
        createdAt: Date.now(),
      };
      const updated = saveUserIndicator(saved);
      setUserIndicators(updated);
      setEditorIndicatorId(newId);
      handleAddIndicatorToChart(saved);
    },
    [handleAddIndicatorToChart]
  );

  // Resolve currently selected settings item
  const settingsRendered = useMemo(
    () =>
      settingsInstanceId
        ? renderedIndicators.find((r) => r.instance.instanceId === settingsInstanceId) ?? null
        : null,
    [settingsInstanceId, renderedIndicators]
  );

  // Resolve currently edited indicator & its live diagnostics
  const editorIndicator = useMemo(() => {
    if (editorIndicatorId && allIndicatorsMap.has(editorIndicatorId)) {
      return allIndicatorsMap.get(editorIndicatorId) ?? null;
    }
    const firstActive = activeInstances[0];
    if (firstActive) {
      return allIndicatorsMap.get(firstActive.indicatorId) ?? null;
    }
    return COMMUNITY_INDICATORS[0] ?? null;
  }, [editorIndicatorId, allIndicatorsMap, activeInstances]);

  const editorDiagnostics = useMemo(() => {
    if (!editorIndicator) return { errors: [] as string[], warnings: [] as string[] };
    const matched = renderedIndicators.find(
      (r) => r.indicator.id === editorIndicator.id
    );
    if (matched) {
      return {
        errors: matched.result.errors,
        warnings: matched.result.warnings,
      };
    }
    const parsed = parsePineMetadata(editorIndicator.sourceCode);
    return { errors: parsed.errors, warnings: [] as string[] };
  }, [editorIndicator, renderedIndicators]);

  const handleOpenTokenSearch = useCallback(() => setIsTokenSearchOpen(true), []);
  const handleToggleLogScale = useCallback(() => setIsLogScale((v) => !v), []);
  const handleOpenIndicatorLibrary = useCallback(
    (tab: IndicatorLibraryTab) => setLibraryModal({ open: true, tab }),
    []
  );
  const handleToggleEditor = useCallback(() => setIsEditorOpen((v) => !v), []);
  const handleOpenSettings = useCallback(
    (instanceId: string) => setSettingsInstanceId(instanceId),
    []
  );

  const runTradeBrief = useCallback((pair: TokenPair, mode: DisplayMode) => {
    const reqId = ++tradeBriefRequestIdRef.current;
    setTradeBriefLoading(true);
    setTradeBriefError(null);
    void generateTradeBrief(pair, mode)
      .then((report) => {
        if (tradeBriefRequestIdRef.current !== reqId) return;
        setTradeBriefReport(report);
      })
      .catch((err: unknown) => {
        if (tradeBriefRequestIdRef.current !== reqId) return;
        setTradeBriefError(
          err instanceof Error ? err.message : 'Unable to generate Trade Brief.'
        );
      })
      .finally(() => {
        if (tradeBriefRequestIdRef.current === reqId) {
          setTradeBriefLoading(false);
        }
      });
  }, []);

  const handleOpenTradeBrief = useCallback(() => {
    setTradeBriefOpen(true);
  }, []);

  const handleRefreshTradeBrief = useCallback(() => {
    runTradeBrief(selectedPair, displayMode);
  }, [runTradeBrief, selectedPair, displayMode]);

  useEffect(() => {
    if (!tradeBriefOpen) return;
    setTradeBriefReport((prev) =>
      prev &&
      prev.pair.pairAddress === selectedPair.pairAddress &&
      prev.displayMode === displayMode
        ? prev
        : null
    );
    runTradeBrief(selectedPair, displayMode);
  }, [tradeBriefOpen, selectedPair, displayMode, runTradeBrief]);

  const executeBacktest = useCallback(
    (
      candles: OHLCVCandle[],
      pair: TokenPair,
      tf: Timeframe,
      mode: DisplayMode,
      capital: number,
      feePct: number
    ) => {
      if (candles.length === 0) {
        setBacktestError('Waiting for chart candles to finish loading...');
        setBacktestRunning(false);
        return;
      }
      const reqId = ++backtestRequestIdRef.current;
      setBacktestRunning(true);
      setBacktestError(null);
      void runTokenBacktest(candles, pair, tf, mode, {
        startingCapital: capital > 0 ? capital : 1000,
        feeRoundTripPct: feePct >= 0 ? feePct : 1.5,
      })
        .then((report) => {
          if (backtestRequestIdRef.current !== reqId) return;
          setBacktestReport(report);
        })
        .catch((err: unknown) => {
          if (backtestRequestIdRef.current !== reqId) return;
          setBacktestError(
            err instanceof Error ? err.message : 'Unable to run strategy backtest.'
          );
        })
        .finally(() => {
          if (backtestRequestIdRef.current === reqId) {
            setBacktestRunning(false);
          }
        });
    },
    []
  );

  const handleOpenBacktester = useCallback(() => {
    setBacktestOpen(true);
  }, []);

  const handleRunBacktest = useCallback(() => {
    executeBacktest(
      rawCandles,
      selectedPair,
      timeframe,
      displayMode,
      backtestCapital,
      backtestFee
    );
  }, [
    executeBacktest,
    rawCandles,
    selectedPair,
    timeframe,
    displayMode,
    backtestCapital,
    backtestFee,
  ]);

  useEffect(() => {
    if (!backtestOpen || rawCandles.length === 0) return;
    setBacktestReport((prev) =>
      prev &&
      prev.pair.pairAddress === selectedPair.pairAddress &&
      prev.timeframe === timeframe &&
      prev.displayMode === displayMode
        ? prev
        : null
    );
    executeBacktest(
      rawCandles,
      selectedPair,
      timeframe,
      displayMode,
      backtestCapital,
      backtestFee
    );
    // Auto-run when opening or switching pair/timeframe/displayMode (manual Run button handles capital/fee edits)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backtestOpen, selectedPair, timeframe, displayMode, rawCandles.length > 0]);

  const handleApplyBacktestStrategy = useCallback(
    (strategy: BacktestStrategyResult) => {
      if (!strategy.presetId) return;
      const preset = CONFLUENCE_PRESETS.find((p) => p.id === strategy.presetId);
      if (!preset) return;
      const now = Date.now();
      const nextInstances: ActiveIndicatorInstance[] = preset.indicators.map(
        (item, idx) => {
          const override = strategy.presetInputOverrides?.[item.indicatorId];
          return {
            instanceId: `inst-bt-${strategy.id}-${item.indicatorId}-${now}-${idx}`,
            indicatorId: item.indicatorId,
            visible: true,
            inputValues: {
              ...(item.inputValues ?? {}),
              ...(override ?? {}),
            },
          };
        }
      );
      setActiveInstances(nextInstances);
      setSettingsInstanceId(null);
      setBacktestOpen(false);
    },
    []
  );

  // Feature #4: Walk-Forward Auto-Tune (70% IS / 30% OOS)
  const handleRunAutoTune = useCallback(() => {
    if (rawCandles.length === 0) {
      setWalkForwardError('Waiting for chart candles to finish loading...');
      return;
    }
    const reqId = ++walkForwardRequestIdRef.current;
    setWalkForwardRunning(true);
    setWalkForwardError(null);
    void runWalkForwardAutoTune(rawCandles, selectedPair, timeframe, displayMode, {
      startingCapital: backtestCapital > 0 ? backtestCapital : 1000,
      feeRoundTripPct: backtestFee >= 0 ? backtestFee : 1.5,
    })
      .then((res) => {
        if (walkForwardRequestIdRef.current !== reqId) return;
        setWalkForwardResult(res);
      })
      .catch((err: unknown) => {
        if (walkForwardRequestIdRef.current !== reqId) return;
        setWalkForwardError(
          err instanceof Error ? err.message : 'Unable to run walk-forward auto-tune.'
        );
      })
      .finally(() => {
        if (walkForwardRequestIdRef.current === reqId) {
          setWalkForwardRunning(false);
        }
      });
  }, [rawCandles, selectedPair, timeframe, displayMode, backtestCapital, backtestFee]);

  const handleApplyTuned = useCallback((res: WalkForwardResult) => {
    const preset = CONFLUENCE_PRESETS.find((p) => p.id === res.presetId);
    if (!preset) return;
    const now = Date.now();
    const nextInstances: ActiveIndicatorInstance[] = preset.indicators.map((item, idx) => {
      const override = res.tunedOverrides[item.indicatorId];
      return {
        instanceId: `inst-wf-${res.bestStrategyId}-${item.indicatorId}-${now}-${idx}`,
        indicatorId: item.indicatorId,
        visible: true,
        inputValues: {
          ...(item.inputValues ?? {}),
          ...(override ?? {}),
        },
      };
    });
    setActiveInstances(nextInstances);
    setSettingsInstanceId(null);
    setBacktestOpen(false);
  }, []);

  // Reset walk-forward result when pair/timeframe/mode changes
  useEffect(() => {
    setWalkForwardResult(null);
    setWalkForwardError(null);
  }, [selectedPair.pairAddress, timeframe, displayMode]);

  // Feature #1: Auto-Snap 2-Buy Trade Planner
  const runAutoTradePlan = useCallback(
    (mode: TradePlanMode = '50_50_zone', maxRiskUsd = 50) => {
      if (rawCandles.length === 0) return;
      const reqId = ++tradePlanRequestIdRef.current;
      setTradePlanLoading(true);
      setTradePlanError(null);
      void buildAutoTradePlan(rawCandles, selectedPair, displayMode, maxRiskUsd, mode)
        .then((plan) => {
          if (tradePlanRequestIdRef.current !== reqId) return;
          setTradePlan(plan);
        })
        .catch((err: unknown) => {
          if (tradePlanRequestIdRef.current !== reqId) return;
          setTradePlanError(
            err instanceof Error ? err.message : 'Unable to build auto trade plan.'
          );
        })
        .finally(() => {
          if (tradePlanRequestIdRef.current === reqId) {
            setTradePlanLoading(false);
          }
        });
    },
    [rawCandles, selectedPair, displayMode]
  );

  const handleToggleTradePlanner = useCallback(() => {
    setTradePlanOpen((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!tradePlanOpen || rawCandles.length === 0) return;
    const needsSnap =
      !tradePlan ||
      tradePlan.pair.pairAddress !== selectedPair.pairAddress ||
      tradePlan.displayMode !== displayMode;
    if (needsSnap) {
      runAutoTradePlan(tradePlan?.mode ?? '50_50_zone', tradePlan?.maxRiskUsd ?? 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tradePlanOpen, selectedPair.pairAddress, displayMode, rawCandles.length > 0]);

  // Feature #2: Live Multi-Timeframe Confluence Strip (5m · 15m · 1h)
  useEffect(() => {
    const pair = selectedPairRef.current;
    const reqId = ++mtfRequestIdRef.current;
    setMtfLoading(true);
    setMtfConfluence((prev) =>
      prev && prev.pairAddress.toLowerCase() === pair.pairAddress.toLowerCase()
        ? prev
        : null
    );
    void computeMtfConfluence(pair)
      .then((summary) => {
        if (mtfRequestIdRef.current !== reqId) return;
        setMtfConfluence(summary);
      })
      .catch(() => {
        // Non-blocking background HUD — silently ignore network failures
      })
      .finally(() => {
        if (mtfRequestIdRef.current === reqId) {
          setMtfLoading(false);
        }
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPair.chainId, selectedPair.pairAddress]);

  // Background RugCheck safety fetch for TopBar safety pill (stale-request guarded)
  useEffect(() => {
    const pair = selectedPairRef.current;
    let cancelled = false;
    setRugCheck((prev) =>
      prev && prev.mint.toLowerCase() === pair.baseToken.address.toLowerCase()
        ? prev
        : null
    );
    void fetchRugCheck(pair).then((summary) => {
      if (!cancelled) {
        setRugCheck(summary);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPair.chainId, selectedPair.baseToken.address]);

  const activeIndicatorIds = useMemo(
    () => activeInstances.map((i) => i.indicatorId),
    [activeInstances]
  );

  return (
    <div className="h-dvh w-full flex flex-col bg-[#0b0e14] text-[#d1d4dc] overflow-hidden safe-bottom">
      <TopBar
        selectedPair={selectedPair}
        livePrice={livePrice}
        popularPairs={popularPairs}
        recentTokens={recentTokens}
        timeframe={timeframe}
        displayMode={displayMode}
        isLogScale={isLogScale}
        isSimulated={isSimulated}
        isLoadingCandles={isLoadingCandles}
        activeIndicatorCount={activeInstances.length}
        activeIndicatorIds={activeIndicatorIds}
        isEditorOpen={isEditorOpen}
        onSelectPair={handleSelectPair}
        onRemoveRecentToken={handleRemoveRecentToken}
        onClearRecentTokens={handleClearRecentTokens}
        onOpenTokenSearch={handleOpenTokenSearch}
        onChangeTimeframe={setTimeframe}
        onChangeDisplayMode={setDisplayMode}
        onToggleLogScale={handleToggleLogScale}
        onApplyPreset={handleApplyPreset}
        onOpenIndicatorLibrary={handleOpenIndicatorLibrary}
        onToggleEditor={handleToggleEditor}
        onOpenTradeBrief={handleOpenTradeBrief}
        onOpenBacktester={handleOpenBacktester}
        onToggleTradePlanner={handleToggleTradePlanner}
        isTradePlannerOpen={tradePlanOpen}
        rugCheck={rugCheck}
      />

      <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <TradingChart
          pair={selectedPair}
          timeframe={timeframe}
          displayMode={displayMode}
          isLogScale={isLogScale}
          isSimulated={isSimulated}
          candles={displayCandles}
          renderedIndicators={renderedIndicators}
          hasMoreHistory={hasMoreHistory}
          isLoadingMoreHistory={isLoadingMoreHistory}
          activeTradePlan={tradePlanOpen ? tradePlan : null}
          mtfConfluence={mtfConfluence}
          mtfLoading={mtfLoading}
          onSelectTimeframe={setTimeframe}
          onLoadMoreHistory={handleLoadMoreHistory}
          onToggleVisibility={handleToggleVisibility}
          onOpenSettings={handleOpenSettings}
          onOpenInEditor={handleOpenInEditor}
          onRemoveIndicator={handleRemoveIndicator}
        />

        <Suspense fallback={null}>
          <PineEditorDrawer
          isOpen={isEditorOpen}
          indicator={editorIndicator}
          parseMetadata={parseMetadataOnly}
          errors={editorDiagnostics.errors}
          warnings={editorDiagnostics.warnings}
          onApplyToChart={handleApplyEditorCode}
          onSaveAsNew={handleSaveEditorAsNew}
          onClose={() => setIsEditorOpen(false)}
          />
        </Suspense>
      </main>

      <TokenSearchModal
        isOpen={isTokenSearchOpen}
        selectedPair={selectedPair}
        popularPairs={popularPairs}
        watchlist={watchlist}
        recentTokens={recentTokens}
        onSelectPair={handleSelectPair}
        onToggleWatchlist={handleToggleWatchlist}
        onRemoveRecentToken={handleRemoveRecentToken}
        onClearRecentTokens={handleClearRecentTokens}
        onClose={() => setIsTokenSearchOpen(false)}
      />

      <IndicatorLibraryModal
        isOpen={libraryModal.open}
        initialTab={libraryModal.tab}
        communityIndicators={COMMUNITY_INDICATORS}
        userIndicators={userIndicators}
        activeInstances={activeInstances}
        parseMetadata={parseMetadataOnly}
        onAddIndicatorToChart={handleAddIndicatorToChart}
        onSaveUserIndicator={handleSaveUserIndicator}
        onDeleteUserIndicator={handleDeleteUserIndicator}
        onInspectInEditor={handleInspectInEditor}
        onClose={() => setLibraryModal((prev) => ({ ...prev, open: false }))}
      />

      <IndicatorSettingsModal
        isOpen={Boolean(settingsRendered)}
        instance={settingsRendered?.instance ?? null}
        indicator={settingsRendered?.indicator ?? null}
        inputs={settingsRendered?.result.metadata.inputs ?? []}
        onChangeInput={handleChangeInput}
        onResetDefaults={handleResetInputDefaults}
        onClose={() => setSettingsInstanceId(null)}
      />

      <Suspense fallback={null}>
        <TradeBriefModal
        isOpen={tradeBriefOpen}
        pair={selectedPair}
        displayMode={displayMode}
        report={tradeBriefReport}
        isLoading={tradeBriefLoading}
        error={tradeBriefError}
        onRefresh={handleRefreshTradeBrief}
        onClose={() => setTradeBriefOpen(false)}
      />

      <BacktesterModal
        isOpen={backtestOpen}
        pair={selectedPair}
        timeframe={timeframe}
        displayMode={displayMode}
        report={backtestReport}
        isRunning={backtestRunning}
        error={backtestError}
        startingCapital={backtestCapital}
        feeRoundTripPct={backtestFee}
        onChangeCapital={setBacktestCapital}
        onChangeFee={setBacktestFee}
        onRun={handleRunBacktest}
        onApplyStrategy={handleApplyBacktestStrategy}
        walkForwardResult={walkForwardResult}
        isAutoTuning={walkForwardRunning}
        walkForwardError={walkForwardError}
        onRunAutoTune={handleRunAutoTune}
        onApplyTuned={handleApplyTuned}
        onClose={() => setBacktestOpen(false)}
        />
      </Suspense>

      <TradePlannerPopover
        isOpen={tradePlanOpen}
        pair={selectedPair}
        displayMode={displayMode}
        plan={tradePlan}
        isLoading={tradePlanLoading}
        error={tradePlanError}
        onUpdatePlan={setTradePlan}
        onAutoSnap={runAutoTradePlan}
        onClose={() => setTradePlanOpen(false)}
      />
    </div>
  );
};

export default App;
