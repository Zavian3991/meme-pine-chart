import type { DisplayMode, OHLCVCandle, Timeframe, TokenPair } from '../types/chart';
import type { PineExecutionResult } from '../types/pine';
import { scaleCandlesToMarketCap } from './marketData';
import { getCommunityIndicatorById } from '../data/communityIndicators';
import { runIndicatorsInWorker, type PineWorkerJob } from '../pine/workerClient';

export interface BacktestConfig {
  startingCapital: number;
  feeRoundTripPct: number;
}

export interface BacktestTrade {
  id: number;
  entryTime: number;
  exitTime: number;
  entryValue: number;
  exitValue: number;
  returnPct: number;
  pnlUsd: number;
  balanceAfter: number;
  exitReason: string;
}

export interface BacktestStrategyResult {
  id: string;
  name: string;
  subtitle: string;
  presetId?: string;
  presetInputOverrides?: Record<string, Record<string, string | number | boolean>>;
  endBalance: number;
  netPnlUsd: number;
  netReturnPct: number;
  totalTrades: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  bestTradePct: number;
  worstTradePct: number;
  trades: BacktestTrade[];
}

export interface BacktestReport {
  pair: TokenPair;
  timeframe: Timeframe;
  displayMode: DisplayMode;
  barCount: number;
  startTime: number;
  endTime: number;
  config: BacktestConfig;
  buyAndHold: BacktestStrategyResult;
  strategies: BacktestStrategyResult[];
  winnerId: string;
  generatedAt: number;
}

export interface WalkForwardResult {
  bestStrategyId: string;
  bestStrategyName: string;
  presetId: string;
  tunedOverrides: Record<string, Record<string, string | number | boolean>>;
  tunedSummary: string;
  inSampleReturnPct: number;
  outOfSampleReturnPct: number;
  outOfSampleEndBalance: number;
  outOfSampleWinRate: number;
  outOfSampleTrades: number;
  outOfSampleMaxDD: number;
  verdict: 'EDGE_CONFIRMED' | 'WEAK_EDGE' | 'UNTRADEABLE_CHOP';
  verdictNote: string;
  testedConfigs: number;
}

const DEFAULT_CONFIG: BacktestConfig = {
  startingCapital: 1000,
  feeRoundTripPct: 1.5,
};

function computeATR(candles: OHLCVCandle[], period = 14): number[] {
  const atr = new Array<number>(candles.length).fill(0);
  let sumTR = 0;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const prevClose = i > 0 ? candles[i - 1].close : c.open;
    const tr = Math.max(
      c.high - c.low,
      Math.abs(c.high - prevClose),
      Math.abs(c.low - prevClose)
    );
    if (i < period) {
      sumTR += tr;
      atr[i] = sumTR / (i + 1);
    } else {
      atr[i] = (atr[i - 1] * (period - 1) + tr) / period;
    }
  }
  return atr;
}

/**
 * Strictly causal rolling 250-row VPVR isolated peak detector.
 * Uses pre-allocated Float64Arrays and adaptive bar stride to run in < 50ms in the browser.
 */
function computeCausalIsolatedPeaks(
  candles: OHLCVCandle[],
  lookback = 250,
  rows = 250,
  maxPeaks = 6
): number[][] {
  const n = candles.length;
  const out: number[][] = new Array(n);
  let lastPeaks: number[] = [];

  const hist = new Float64Array(rows);
  const smooth = new Float64Array(rows);
  const stride = Math.max(3, Math.floor(n / 220));

  for (let endIdx = 0; endIdx < n; endIdx++) {
    if (endIdx < 25) {
      out[endIdx] = [];
      continue;
    }
    if (endIdx % stride !== 0 && lastPeaks.length > 0) {
      out[endIdx] = lastPeaks;
      continue;
    }

    const startIdx = Math.max(0, endIdx - lookback + 1);
    let minLow = Infinity;
    let maxHigh = -Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const c = candles[i];
      if (c.low < minLow) minLow = c.low;
      if (c.high > maxHigh) maxHigh = c.high;
    }

    const range = maxHigh - minLow;
    if (!(range > 0)) {
      out[endIdx] = [];
      continue;
    }

    const step = range / rows;
    const invStep = 1 / step;
    hist.fill(0);

    for (let i = startIdx; i <= endIdx; i++) {
      const c = candles[i];
      if (!(c.volume > 0)) continue;
      const bSpan = c.high - c.low;
      let loRow = Math.floor((c.low - minLow) * invStep);
      let hiRow = Math.floor((c.high - minLow) * invStep);
      if (loRow < 0) loRow = 0;
      else if (loRow >= rows) loRow = rows - 1;
      if (hiRow < 0) hiRow = 0;
      else if (hiRow >= rows) hiRow = rows - 1;

      if (bSpan <= 0 || loRow === hiRow) {
        hist[loRow] += c.volume;
      } else {
        const invSpan = 1 / bSpan;
        for (let r = loRow; r <= hiRow; r++) {
          const rLo = minLow + r * step;
          const rHi = rLo + step;
          const ov = Math.min(c.high, rHi) - Math.max(c.low, rLo);
          if (ov > 0) {
            hist[r] += c.volume * (ov * invSpan);
          }
        }
      }
    }

    let maxVol = 0;
    for (let r = 0; r < rows; r++) {
      const p = r > 0 ? hist[r - 1] : hist[r];
      const nx = r < rows - 1 ? hist[r + 1] : hist[r];
      const v = 0.25 * p + 0.5 * hist[r] + 0.25 * nx;
      smooth[r] = v;
      if (v > maxVol) maxVol = v;
    }

    const threshold = maxVol * 0.08;
    const cands: Array<{ price: number; vol: number }> = [];
    for (let r = 1; r < rows - 1; r++) {
      const v = smooth[r];
      if (v >= smooth[r - 1] && v >= smooth[r + 1] && v > threshold) {
        cands.push({ price: minLow + (r + 0.5) * step, vol: v });
      }
    }

    cands.sort((a, b) => b.vol - a.vol);
    const minSpacing = range * 0.07;
    const sel: number[] = [];
    for (let k = 0; k < cands.length; k++) {
      if (sel.length >= maxPeaks) break;
      const price = cands[k].price;
      let farEnough = true;
      for (let s = 0; s < sel.length; s++) {
        if (Math.abs(sel[s] - price) < minSpacing) {
          farEnough = false;
          break;
        }
      }
      if (farEnough) sel.push(price);
    }

    sel.sort((a, b) => a - b);
    lastPeaks = sel;
    out[endIdx] = sel;
  }

  return out;
}

interface StrategyMeta {
  id: string;
  name: string;
  subtitle: string;
  presetId?: string;
  presetInputOverrides?: Record<string, Record<string, string | number | boolean>>;
}

function finalizeStrategyResult(
  meta: StrategyMeta,
  startingCapital: number,
  endBalance: number,
  maxDrawdownPct: number,
  trades: BacktestTrade[]
): BacktestStrategyResult {
  let wins = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let bestTradePct = 0;
  let worstTradePct = 0;

  for (let i = 0; i < trades.length; i++) {
    const t = trades[i];
    if (t.returnPct > 0) wins++;
    if (t.pnlUsd > 0) grossProfit += t.pnlUsd;
    else if (t.pnlUsd < 0) grossLoss += Math.abs(t.pnlUsd);
    if (i === 0 || t.returnPct > bestTradePct) bestTradePct = t.returnPct;
    if (i === 0 || t.returnPct < worstTradePct) worstTradePct = t.returnPct;
  }

  const profitFactor =
    grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.9 : 0;

  return {
    ...meta,
    endBalance,
    netPnlUsd: endBalance - startingCapital,
    netReturnPct:
      startingCapital > 0
        ? ((endBalance - startingCapital) / startingCapital) * 100
        : 0,
    totalTrades: trades.length,
    winRatePct: trades.length > 0 ? (wins / trades.length) * 100 : 0,
    profitFactor,
    maxDrawdownPct,
    bestTradePct,
    worstTradePct,
    trades,
  };
}

function simulatePreset(
  meta: StrategyMeta,
  candles: OHLCVCandle[],
  atr: number[],
  causalPeaks: number[][],
  config: BacktestConfig,
  getEntry: (i: number) => { slPrice: number } | null,
  customExit?: (i: number, tp1Hit: boolean) => boolean,
  useCustomRunnerTrail = false,
  startIdx = 25,
  endIdx = candles.length - 1
): BacktestStrategyResult {
  const { startingCapital } = config;
  const roundTripFee = Math.max(0, Math.min(0.5, config.feeRoundTripPct / 100));

  let balance = startingCapital;
  let peakBal = startingCapital;
  let maxDD = 0;
  const trades: BacktestTrade[] = [];

  let inPos = false;
  let entryIdx = -1;
  let entryPrice = 0;
  let slPrice = 0;
  let tp1Price = 0;
  let tp1Hit = false;
  let peakSinceTp1 = 0;

  const firstBar = Math.max(0, startIdx);
  const lastBar = Math.min(candles.length - 1, endIdx);

  for (let i = firstBar; i <= lastBar; i++) {
    const c = candles[i];
    const curAtr = atr[i] > 0 ? atr[i] : c.close * 0.025;

    if (inPos) {
      let exitNow = false;
      let exitPrice = c.close;
      let reason = '';

      if (!tp1Hit) {
        if (c.close < slPrice) {
          exitNow = true;
          exitPrice = c.close;
          reason = 'SL';
        } else if (c.high >= tp1Price) {
          tp1Hit = true;
          peakSinceTp1 = c.high;
        } else if (customExit && customExit(i, false)) {
          exitNow = true;
          exitPrice = c.close;
          reason = 'SIG_EXIT';
        }
      } else {
        if (c.high > peakSinceTp1) peakSinceTp1 = c.high;
        const trailStop = useCustomRunnerTrail
          ? entryPrice
          : Math.max(entryPrice, peakSinceTp1 - 1.6 * curAtr);
        if (customExit && customExit(i, true)) {
          exitNow = true;
          exitPrice = c.close;
          reason = 'TP1+SIG';
        } else if (c.close < trailStop) {
          exitNow = true;
          exitPrice = c.close;
          reason = 'TP1+TRAIL';
        }
      }

      if (!exitNow && i === lastBar) {
        exitNow = true;
        exitPrice = c.close;
        reason = tp1Hit ? 'TP1+EOD' : 'EOD';
      }

      if (exitNow) {
        const grossMult = tp1Hit
          ? 0.5 * (tp1Price / entryPrice) + 0.5 * (exitPrice / entryPrice)
          : exitPrice / entryPrice;
        const netMult = grossMult * (1 - roundTripFee);
        const prevBal = balance;
        balance = prevBal * netMult;
        const pnlUsd = balance - prevBal;
        if (balance > peakBal) peakBal = balance;
        const dd = peakBal > 0 ? ((peakBal - balance) / peakBal) * 100 : 0;
        if (dd > maxDD) maxDD = dd;

        trades.push({
          id: trades.length + 1,
          entryTime: candles[entryIdx].time,
          exitTime: c.time,
          entryValue: entryPrice,
          exitValue: entryPrice * grossMult,
          returnPct: (netMult - 1) * 100,
          pnlUsd,
          balanceAfter: balance,
          exitReason: reason,
        });
        inPos = false;
        continue;
      }
    }

    if (!inPos && i < lastBar) {
      const sig = getEntry(i);
      if (sig) {
        entryIdx = i;
        entryPrice = c.close;
        slPrice = Math.min(sig.slPrice, entryPrice - 0.5 * curAtr);
        const minTp = Math.max(entryPrice * 1.04, entryPrice + 1.8 * curAtr);
        const nextPeak = causalPeaks[i].find((p) => p >= minTp);
        tp1Price =
          nextPeak ?? Math.max(entryPrice * 1.06, entryPrice + 2.4 * curAtr);
        tp1Hit = false;
        peakSinceTp1 = c.high;
        inPos = true;
      }
    }
  }

  return finalizeStrategyResult(meta, startingCapital, balance, maxDD, trades);
}

function simulateTvEngineFromResult(
  meta: StrategyMeta,
  candles: OHLCVCandle[],
  res: PineExecutionResult | undefined,
  timeToIdx: Map<number, number>,
  config: BacktestConfig,
  startIdx = 0,
  endIdx = candles.length - 1
): BacktestStrategyResult {
  const { startingCapital } = config;
  const roundTripFee = Math.max(0, Math.min(0.5, config.feeRoundTripPct / 100));

  const buyBar = new Set<number>();
  const tpBar = new Set<number>();
  const exitBar = new Set<number>();
  for (const m of res?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx === undefined) continue;
    if (m.text === 'A+ BUY') buyBar.add(idx);
    if (m.text === 'TP') tpBar.add(idx);
    if (m.text === 'EXIT') exitBar.add(idx);
  }

  let balance = startingCapital;
  let peakBal = startingCapital;
  let maxDD = 0;
  const trades: BacktestTrade[] = [];

  let inPos = false;
  let entryIdx = -1;
  let entryPrice = 0;
  let tp1Hit = false;
  let tp1Price = 0;

  const firstBar = Math.max(0, startIdx);
  const lastBar = Math.min(candles.length - 1, endIdx);

  for (let i = firstBar; i <= lastBar; i++) {
    const c = candles[i];
    if (inPos) {
      if (tpBar.has(i) && !tp1Hit) {
        tp1Hit = true;
        tp1Price = c.close;
      }
      if (exitBar.has(i) || i === lastBar) {
        const exitPrice = c.close;
        const grossMult = tp1Hit
          ? 0.5 * (tp1Price / entryPrice) + 0.5 * (exitPrice / entryPrice)
          : exitPrice / entryPrice;
        const netMult = grossMult * (1 - roundTripFee);
        const prevBal = balance;
        balance = prevBal * netMult;
        const pnlUsd = balance - prevBal;
        if (balance > peakBal) peakBal = balance;
        const dd = peakBal > 0 ? ((peakBal - balance) / peakBal) * 100 : 0;
        if (dd > maxDD) maxDD = dd;

        trades.push({
          id: trades.length + 1,
          entryTime: candles[entryIdx].time,
          exitTime: c.time,
          entryValue: entryPrice,
          exitValue: entryPrice * grossMult,
          returnPct: (netMult - 1) * 100,
          pnlUsd,
          balanceAfter: balance,
          exitReason: exitBar.has(i)
            ? tp1Hit
              ? 'TP1+EXIT'
              : 'SL_EXIT'
            : tp1Hit
              ? 'TP1+EOD'
              : 'EOD',
        });
        inPos = false;
        continue;
      }
    }
    if (!inPos && buyBar.has(i) && i < lastBar) {
      inPos = true;
      entryIdx = i;
      entryPrice = c.close;
      tp1Hit = false;
      tp1Price = 0;
    }
  }

  return finalizeStrategyResult(meta, startingCapital, balance, maxDD, trades);
}

type StrategyExitReason = 'SIGNAL' | 'STOP' | 'TRAIL' | 'TP';

/**
 * Simulate a single-position strategy from boolean entry signals and a
 * per-bar exit rule. Exits at bar close with round-trip fee applied.
 */
function simulateStrategy(
  meta: StrategyMeta,
  candles: OHLCVCandle[],
  config: BacktestConfig,
  getEntry: (i: number) => boolean,
  getExit: (i: number, entryPrice: number, peakPrice: number) => StrategyExitReason | null,
  startIdx = 25,
  endIdx = candles.length - 1
): BacktestStrategyResult {
  const { startingCapital } = config;
  const roundTripFee = Math.max(0, Math.min(0.5, config.feeRoundTripPct / 100));

  let balance = startingCapital;
  let peakBal = startingCapital;
  let maxDD = 0;
  const trades: BacktestTrade[] = [];

  let inPos = false;
  let entryIdx = -1;
  let entryPrice = 0;
  let peakPrice = 0;

  const firstBar = Math.max(0, startIdx);
  const lastBar = Math.min(candles.length - 1, endIdx);

  for (let i = firstBar; i <= lastBar; i++) {
    const c = candles[i];

    if (inPos) {
      if (c.high > peakPrice) peakPrice = c.high;
      const signal = i === lastBar ? 'EOD' : getExit(i, entryPrice, peakPrice);
      if (signal) {
        const grossMult = c.close / entryPrice;
        const netMult = grossMult * (1 - roundTripFee);
        const prevBal = balance;
        balance = prevBal * netMult;
        const pnlUsd = balance - prevBal;
        if (balance > peakBal) peakBal = balance;
        const dd = peakBal > 0 ? ((peakBal - balance) / peakBal) * 100 : 0;
        if (dd > maxDD) maxDD = dd;

        trades.push({
          id: trades.length + 1,
          entryTime: candles[entryIdx].time,
          exitTime: c.time,
          entryValue: entryPrice,
          exitValue: c.close,
          returnPct: (netMult - 1) * 100,
          pnlUsd,
          balanceAfter: balance,
          exitReason: signal,
        });
        inPos = false;
        continue;
      }
    }

    if (!inPos && i < lastBar && getEntry(i)) {
      inPos = true;
      entryIdx = i;
      entryPrice = c.close;
      peakPrice = c.high;
    }
  }

  return finalizeStrategyResult(meta, startingCapital, balance, maxDD, trades);
}

/**
 * Estimate additional round-trip AMM price impact (%) based on trade size vs. pool liquidity.
 * Returns 0 for deep pools or invalid inputs; capped at 8% for micro-cap pools.
 */
export function estimateLiquiditySlippagePct(
  tradeSizeUsd: number,
  liquidityUsd: number
): number {
  if (!Number.isFinite(tradeSizeUsd) || !Number.isFinite(liquidityUsd) || tradeSizeUsd <= 0 || liquidityUsd <= 0) {
    return 0;
  }
  const impactPct = (tradeSizeUsd / liquidityUsd) * 100 * 1.5;
  return impactPct < 0.05 ? 0 : Math.min(8, Math.round(impactPct * 100) / 100);
}

/**
 * Run a strictly causal, 100% client-side $1,000 backtest comparing all 10 active MemePine
 * strategies against Buy & Hold on the provided candles.
 */
export async function runTokenBacktest(
  candles: OHLCVCandle[],
  pair: TokenPair,
  timeframe: Timeframe,
  displayMode: DisplayMode,
  partialConfig?: Partial<BacktestConfig>
): Promise<BacktestReport> {
  const config: BacktestConfig = {
    startingCapital:
      partialConfig?.startingCapital && partialConfig.startingCapital > 0
        ? partialConfig.startingCapital
        : DEFAULT_CONFIG.startingCapital,
    feeRoundTripPct:
      partialConfig?.feeRoundTripPct !== undefined &&
      partialConfig.feeRoundTripPct >= 0
        ? partialConfig.feeRoundTripPct
        : DEFAULT_CONFIG.feeRoundTripPct,
  };

  const liqSlippagePct =
    config.feeRoundTripPct > 0
      ? estimateLiquiditySlippagePct(config.startingCapital, pair.liquidityUsd)
      : 0;
  const effectiveConfig: BacktestConfig = {
    startingCapital: config.startingCapital,
    feeRoundTripPct: config.feeRoundTripPct + liqSlippagePct,
  };

  const scaledCandles: OHLCVCandle[] =
    displayMode === 'mcap'
      ? scaleCandlesToMarketCap(candles, pair)
      : candles;
  const n = scaledCandles.length;

  const startTime = n > 0 ? scaledCandles[0].time : 0;
  const endTime = n > 0 ? scaledCandles[n - 1].time : 0;

  // Build single batched worker job list for all required indicators
  const jobSpecs: Array<{
    instanceId: string;
    indicatorId: string;
    inputValues: Record<string, string | number | boolean>;
  }> = [
    { instanceId: 'bt-ob', indicatorId: 'luxalgo-order-blocks', inputValues: {} },
    { instanceId: 'bt-bos', indicatorId: 'smart-money-bos', inputValues: {} },
    {
      instanceId: 'bt-sr',
      indicatorId: 'chartprime-sr-retest',
      inputValues: { vpvrStrict: true },
    },
    { instanceId: 'bt-ut', indicatorId: 'ut-bot-alerts', inputValues: {} },
    { instanceId: 'bt-vwap', indicatorId: 'vwap-std-bands', inputValues: {} },
    { instanceId: 'bt-wt', indicatorId: 'wavetrend-oscillator', inputValues: {} },
    { instanceId: 'bt-vpvr', indicatorId: 'vpvr-isolated-peaks', inputValues: {} },
    {
      instanceId: 'bt-tv4',
      indicatorId: 'tv-default-confluence',
      inputValues: { minScore: 4, atrTpMult: 2.4, atrTrailMult: 1.6 },
    },
    {
      instanceId: 'bt-tv3',
      indicatorId: 'tv-default-confluence',
      inputValues: { minScore: 3, atrTpMult: 3.5, atrTrailMult: 2.2 },
    },
    { instanceId: 'bt-pat', indicatorId: 'auto-chart-patterns', inputValues: {} },
    { instanceId: 'bt-cam', indicatorId: 'camarilla-vwap-vpvr', inputValues: {} },
    { instanceId: 'bt-fib', indicatorId: 'vpvr-fib-vol-sniper', inputValues: {} },
  ];

  const jobs: PineWorkerJob[] = [];
  for (const spec of jobSpecs) {
    const ind = getCommunityIndicatorById(spec.indicatorId);
    if (ind) {
      jobs.push({
        instanceId: spec.instanceId,
        sourceCode: ind.sourceCode,
        inputValues: spec.inputValues,
      });
    }
  }

  const workerResults =
    n >= 26 ? await runIndicatorsInWorker(jobs, scaledCandles) : {};

  const utRes = workerResults['bt-ut'];
  const wtRes = workerResults['bt-wt'];
  const bosRes = workerResults['bt-bos'];
  const vwapRes = workerResults['bt-vwap'];
  const obRes = workerResults['bt-ob'];
  const srStrictRes = workerResults['bt-sr'];
  const vpvrRes = workerResults['bt-vpvr'];
  const tv4Res = workerResults['bt-tv4'];
  const tv3Res = workerResults['bt-tv3'];
  const patRes = workerResults['bt-pat'];
  const camRes = workerResults['bt-cam'];
  const fibRes = workerResults['bt-fib'];

  const atr = computeATR(scaledCandles, 14);
  const causalPeaks =
    n >= 26 ? computeCausalIsolatedPeaks(scaledCandles, 250, 250, 6) : [];
  const timeToIdx = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    timeToIdx.set(scaledCandles[i].time, i);
  }

  // Extract causal signals from indicator outputs
  const utSell = new Array<boolean>(n).fill(false);
  for (const m of utRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx !== undefined && m.text === 'SELL') utSell[idx] = true;
  }

  const wt1 = (wtRes?.plots.find((p) => p.title === 'WT1')?.data ?? []).map(
    (d) => d.value
  );
  const wt2 = (wtRes?.plots.find((p) => p.title === 'WT2')?.data ?? []).map(
    (d) => d.value
  );
  const wtBullCross = new Array<boolean>(n).fill(false);
  const wtOverbought = new Array<boolean>(n).fill(false);
  const wtRecovering = new Array<boolean>(n).fill(false);
  for (let i = 1; i < n; i++) {
    const a = wt1[i] ?? null;
    const b = wt2[i] ?? null;
    const pa = wt1[i - 1] ?? null;
    const pb = wt2[i - 1] ?? null;
    if (a !== null && a > 53) wtOverbought[i] = true;
    if (
      a !== null &&
      b !== null &&
      pa !== null &&
      pb !== null &&
      pa <= pb &&
      a > b &&
      a < 0
    ) {
      wtBullCross[i] = true;
    }
    if (a !== null && b !== null) {
      let recentDip = false;
      for (let k = Math.max(0, i - 8); k <= i; k++) {
        const wk = wt1[k] ?? null;
        if (wk !== null && wk < -30) {
          recentDip = true;
          break;
        }
      }
      if (a < -20 || (a > b && recentDip)) wtRecovering[i] = true;
    }
  }

  const bosRecent = new Array<boolean>(n).fill(false);
  let lastBos = -100;
  const bosBars = new Set<number>();
  for (const m of bosRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx !== undefined && m.text?.includes('BOS ↑')) bosBars.add(idx);
  }
  for (let i = 0; i < n; i++) {
    if (bosBars.has(i)) lastBos = i;
    if (i - lastBos <= 12) bosRecent[i] = true;
  }

  const vwap = (vwapRes?.plots.find((p) => p.title === 'VWAP')?.data ?? []).map(
    (d) => d.value
  );
  const lo1 = (
    vwapRes?.plots.find((p) => p.title === '-1σ Band')?.data ?? []
  ).map((d) => d.value);
  const lo2 = (
    vwapRes?.plots.find((p) => p.title === '-2σ Band')?.data ?? []
  ).map((d) => d.value);
  const vwapDipReclaim = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    const c = scaledCandles[i];
    const v = vwap[i] ?? null;
    if (v !== null) {
      const l1 = lo1[i] ?? null;
      const l2 = lo2[i] ?? null;
      const dipLo1 =
        l1 !== null &&
        l2 !== null &&
        c.low <= l1 &&
        c.close > l2 &&
        c.close > c.open;
      const dipVwap = c.low <= v && c.close > v && c.close > c.open;
      if (dipLo1 || dipVwap) vwapDipReclaim[i] = true;
    }
  }

  const bullOBs: Array<{
    activeFrom: number;
    mitigatedAt: number;
    top: number;
    bottom: number;
  }> = [];
  for (const b of obRes?.boxes ?? []) {
    if (b.text === 'LIVE BULL OB' || b.text === 'PAST BULL') {
      const originIdx = timeToIdx.get(b.left);
      if (originIdx === undefined) continue;
      const mitigatedAt = b.extend === 'none' ? (timeToIdx.get(b.right) ?? n) : n;
      bullOBs.push({
        activeFrom: originIdx + 5,
        mitigatedAt,
        top: Math.max(b.top, b.bottom),
        bottom: Math.min(b.top, b.bottom),
      });
    }
  }
  const obTap = new Array<boolean>(n).fill(false);
  const obBottom = new Array<number | null>(n).fill(null);
  for (let i = 0; i < n; i++) {
    const c = scaledCandles[i];
    if (!(c.close > c.open)) continue;
    for (const ob of bullOBs) {
      if (
        i >= ob.activeFrom &&
        i < ob.mitigatedAt &&
        c.low <= ob.top &&
        c.close > ob.bottom
      ) {
        obTap[i] = true;
        obBottom[i] = ob.bottom;
        break;
      }
    }
  }

  const srHvnBull = new Array<boolean>(n).fill(false);
  for (const m of srStrictRes?.markers ?? []) {
    if (m.position === 'belowBar' && m.text === 'R★') {
      const idx = timeToIdx.get(m.time);
      if (idx !== undefined) srHvnBull[idx] = true;
    }
  }

  const vpvrBuyStar = new Array<boolean>(n).fill(false);
  for (const m of vpvrRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx !== undefined && m.text === 'BUY ★') vpvrBuyStar[idx] = true;
  }

  // 1. Dip-Buy Stack
  const dipBuy = simulatePreset(
    {
      id: 'dip-buy',
      name: 'Dip-Buy Stack',
      subtitle: 'VPVR Isolated Peaks + Order Blocks',
      presetId: 'dip-buy',
    },
    scaledCandles,
    atr,
    causalPeaks,
    config,
    (i) => {
      if (!obTap[i]) return null;
      const nearPeak = causalPeaks[i].some(
        (p) =>
          p >= (obBottom[i] ?? scaledCandles[i].low) - 1.5 * atr[i] &&
          p <= scaledCandles[i].high + 1.5 * atr[i]
      );
      return nearPeak || vpvrBuyStar[i]
        ? { slPrice: (obBottom[i] ?? scaledCandles[i].low) - 0.3 * atr[i] }
        : null;
    }
  );

  // 2. High-WR Demand
  const highWr = simulatePreset(
    {
      id: 'high-wr',
      name: 'High-WR Demand',
      subtitle: 'Smart Money BOS + Order Blocks',
      presetId: 'high-wr',
    },
    scaledCandles,
    atr,
    causalPeaks,
    config,
    (i) =>
      obTap[i] && bosRecent[i]
        ? { slPrice: (obBottom[i] ?? scaledCandles[i].low) - 0.3 * atr[i] }
        : null
  );

  // 3. Safe Retest (R★)
  const safeRetest = simulatePreset(
    {
      id: 'safe-retest',
      name: 'Safe Retest (R★)',
      subtitle: 'VPVR Peaks + ChartPrime S/R Strict',
      presetId: 'safe-retest',
    },
    scaledCandles,
    atr,
    causalPeaks,
    config,
    (i) =>
      srHvnBull[i] ? { slPrice: scaledCandles[i].low - 0.35 * atr[i] } : null
  );

  // 4. ATH Runner Stack
  const athRunner = simulatePreset(
    {
      id: 'ath-runner',
      name: 'ATH Runner Stack',
      subtitle: 'VPVR + Order Blocks + UT Bot Trail',
      presetId: 'ath-runner',
    },
    scaledCandles,
    atr,
    causalPeaks,
    config,
    (i) => {
      if (!obTap[i]) return null;
      const nearPeak = causalPeaks[i].some(
        (p) =>
          p >= (obBottom[i] ?? scaledCandles[i].low) - 1.5 * atr[i] &&
          p <= scaledCandles[i].high + 1.5 * atr[i]
      );
      return nearPeak || vpvrBuyStar[i]
        ? { slPrice: (obBottom[i] ?? scaledCandles[i].low) - 0.3 * atr[i] }
        : null;
    },
    (i, tp1) => tp1 && utSell[i],
    true
  );

  // 5. Range Scalp
  const rangeScalp = simulatePreset(
    {
      id: 'range-scalp',
      name: 'Range Scalp',
      subtitle: 'VWAP Bands + WaveTrend Oscillator',
      presetId: 'range-scalp',
    },
    scaledCandles,
    atr,
    causalPeaks,
    config,
    (i) =>
      vwapDipReclaim[i] && (wtBullCross[i] || wtRecovering[i])
        ? { slPrice: scaledCandles[i].low - 0.35 * atr[i] }
        : null,
    (i, tp1) => tp1 && wtOverbought[i]
  );

  // 6. TV Default A+ (4/4)
  const tvDefault4 = simulateTvEngineFromResult(
    {
      id: 'tv-default-4',
      name: 'TV Default A+ (4/4)',
      subtitle: 'EMA 9/21/50 + VWAP + Vol Surge + MFI',
      presetId: 'tv-default-engine',
    },
    scaledCandles,
    tv4Res,
    timeToIdx,
    config
  );

  // 7. TV Default A+ (Runner 3/4)
  const tvRunner3 = simulateTvEngineFromResult(
    {
      id: 'tv-runner-3',
      name: 'TV Default A+ (Runner 3/4)',
      subtitle: '3/4 Confluence • 3.5× TP1 • 2.2× Trail',
      presetId: 'tv-default-engine',
      presetInputOverrides: {
        'tv-default-confluence': {
          minScore: 3,
          atrTpMult: 3.5,
          atrTrailMult: 2.2,
        },
      },
    },
    scaledCandles,
    tv3Res,
    timeToIdx,
    config
  );

  // 8. Auto Chart Patterns v3 (Breakout / Retest -> Breakdown / Fakeout / Trail)
  const patBuy = new Array<boolean>(n).fill(false);
  const patSell = new Array<boolean>(n).fill(false);
  for (const m of patRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx === undefined) continue;
    if (m.text?.includes('BREAK ▲') || m.text?.includes('RETEST ▲')) patBuy[idx] = true;
    if (m.text?.includes('BREAK ▼') || m.text?.includes('FAKEOUT')) patSell[idx] = true;
  }
  const autoPatterns = simulateStrategy(
    {
      id: 'auto-chart-patterns',
      name: 'Auto Chart Patterns v3',
      subtitle: 'Wedge/Triangle Breakouts & Retests • Fakeout Guard',
      presetId: 'patterns-div',
    },
    scaledCandles,
    effectiveConfig,
    (i) => patBuy[i],
    (i, entryPrice, peakPrice) => {
      const c = scaledCandles[i];
      if (patSell[i]) return 'SIGNAL';
      if (c.close <= entryPrice * 0.90) return 'STOP';
      if (peakPrice >= entryPrice * 1.18 && c.close <= peakPrice * 0.92) return 'TRAIL';
      if (c.close >= entryPrice * 1.35) return 'TP';
      return null;
    }
  );

  // 9. Camarilla + VWAP/VPVR Sniper
  const camBuy = new Array<boolean>(n).fill(false);
  const camSell = new Array<boolean>(n).fill(false);
  for (const m of camRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx === undefined) continue;
    if (m.text?.includes('S3 BUY') || m.text?.includes('R4 BREAK')) camBuy[idx] = true;
    if (m.text?.includes('S4 STOP')) camSell[idx] = true;
  }
  const camarillaSniper = simulateStrategy(
    {
      id: 'camarilla-sniper',
      name: 'Camarilla + VPVR Sniper',
      subtitle: 'S3 Reclaim & R4 Breakout • S4 Stop Guard',
      presetId: 'camarilla-sniper',
    },
    scaledCandles,
    effectiveConfig,
    (i) => camBuy[i],
    (i, entryPrice, peakPrice) => {
      const c = scaledCandles[i];
      if (camSell[i]) return 'STOP';
      if (c.close <= entryPrice * 0.91) return 'STOP';
      if (peakPrice >= entryPrice * 1.15 && c.close <= peakPrice * 0.93) return 'TRAIL';
      if (c.close >= entryPrice * 1.30) return 'TP';
      return null;
    }
  );

  // 10. VPVR + Fib Volume Sniper
  const fibBuy = new Array<boolean>(n).fill(false);
  for (const m of fibRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx === undefined) continue;
    if (m.text?.includes('BUY') || m.text?.includes('SNIPER')) fibBuy[idx] = true;
  }
  const fibSniper = simulateStrategy(
    {
      id: 'fib-sniper',
      name: 'VPVR + Fib Volume Sniper',
      subtitle: 'HVN + Auto-Fib Z1/Z2 Buy • Volume Confirmed',
      presetId: 'fib-sniper',
    },
    scaledCandles,
    effectiveConfig,
    (i) => fibBuy[i],
    (i, entryPrice, peakPrice) => {
      const c = scaledCandles[i];
      if (c.close <= entryPrice * 0.90) return 'STOP';
      if (peakPrice >= entryPrice * 1.16 && c.close <= peakPrice * 0.92) return 'TRAIL';
      if (c.close >= entryPrice * 1.32) return 'TP';
      return null;
    }
  );

  // Buy & Hold Benchmark (Bar 25 -> Last Bar, after round-trip fee)
  const bhStartIdx = Math.min(25, Math.max(0, n - 1));
  const roundTripFee = Math.max(0, Math.min(0.5, config.feeRoundTripPct / 100));
  let buyAndHold: BacktestStrategyResult;

  if (n >= 2 && scaledCandles[bhStartIdx].close > 0) {
    const bhEntry = scaledCandles[bhStartIdx].close;
    const bhExit = scaledCandles[n - 1].close;
    const bhMult = (bhExit / bhEntry) * (1 - roundTripFee);
    let bhPeak = bhEntry;
    let bhMaxDD = 0;
    for (let i = bhStartIdx; i < n; i++) {
      if (scaledCandles[i].high > bhPeak) bhPeak = scaledCandles[i].high;
      const dd = bhPeak > 0 ? ((bhPeak - scaledCandles[i].low) / bhPeak) * 100 : 0;
      if (dd > bhMaxDD) bhMaxDD = dd;
    }
    const bhEnd = config.startingCapital * bhMult;
    const bhTrade: BacktestTrade = {
      id: 1,
      entryTime: scaledCandles[bhStartIdx].time,
      exitTime: scaledCandles[n - 1].time,
      entryValue: bhEntry,
      exitValue: bhExit,
      returnPct: (bhMult - 1) * 100,
      pnlUsd: bhEnd - config.startingCapital,
      balanceAfter: bhEnd,
      exitReason: 'HOLD',
    };
    buyAndHold = finalizeStrategyResult(
      {
        id: 'buy-and-hold',
        name: 'Buy & Hold',
        subtitle: `Passive hold (Bar ${bhStartIdx} → Now)`,
      },
      config.startingCapital,
      bhEnd,
      bhMaxDD,
      [bhTrade]
    );
  } else {
    buyAndHold = finalizeStrategyResult(
      {
        id: 'buy-and-hold',
        name: 'Buy & Hold',
        subtitle: 'Insufficient bars',
      },
      config.startingCapital,
      config.startingCapital,
      0,
      []
    );
  }

  const strategies = [
    dipBuy,
    highWr,
    safeRetest,
    athRunner,
    rangeScalp,
    tvDefault4,
    tvRunner3,
    autoPatterns,
    camarillaSniper,
    fibSniper,
  ].sort((a, b) => {
    if (b.endBalance !== a.endBalance) return b.endBalance - a.endBalance;
    if (b.winRatePct !== a.winRatePct) return b.winRatePct - a.winRatePct;
    return a.maxDrawdownPct - b.maxDrawdownPct;
  });

  return {
    pair,
    timeframe,
    displayMode,
    barCount: n,
    startTime,
    endTime,
    config,
    buyAndHold,
    strategies,
    winnerId: strategies[0].id,
    generatedAt: Date.now(),
  };
}

/**
 * Walk-Forward Auto-Optimizer (70% In-Sample training / 30% Out-of-Sample blind validation).
 * Grid-searches 16 parameter variants across Dip-Buy Stack, TV Default A+ Engine, and
 * Safe Retest (R★) in a single off-thread worker batch, picks the highest risk-adjusted
 * In-Sample winner, and validates it strictly Out-of-Sample.
 */
export async function runWalkForwardAutoTune(
  candles: OHLCVCandle[],
  pair: TokenPair,
  _timeframe: Timeframe,
  displayMode: DisplayMode,
  partialConfig?: Partial<BacktestConfig>
): Promise<WalkForwardResult> {
  const config: BacktestConfig = {
    startingCapital:
      partialConfig?.startingCapital && partialConfig.startingCapital > 0
        ? partialConfig.startingCapital
        : DEFAULT_CONFIG.startingCapital,
    feeRoundTripPct:
      partialConfig?.feeRoundTripPct !== undefined &&
      partialConfig.feeRoundTripPct >= 0
        ? partialConfig.feeRoundTripPct
        : DEFAULT_CONFIG.feeRoundTripPct,
  };

  const scaledCandles: OHLCVCandle[] =
    displayMode === 'mcap'
      ? scaleCandlesToMarketCap(candles, pair)
      : candles;
  const n = scaledCandles.length;

  if (n < 60) {
    return {
      bestStrategyId: 'tv-default-4',
      bestStrategyName: 'TV Default A+ Engine',
      presetId: 'tv-default-engine',
      tunedOverrides: {},
      tunedSummary: 'Insufficient history (< 60 bars) for 70/30 Walk-Forward split',
      inSampleReturnPct: 0,
      outOfSampleReturnPct: 0,
      outOfSampleEndBalance: config.startingCapital,
      outOfSampleWinRate: 0,
      outOfSampleTrades: 0,
      outOfSampleMaxDD: 0,
      verdict: 'UNTRADEABLE_CHOP',
      verdictNote: 'Untradeable Chop — Skip or Wait for Better Structure',
      testedConfigs: 0,
    };
  }

  const splitIdx = Math.max(40, Math.min(n - 15, Math.floor(n * 0.7)));
  const atr = computeATR(scaledCandles, 14);
  const causalPeaks = computeCausalIsolatedPeaks(scaledCandles, 250, 250, 6);
  const timeToIdx = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    timeToIdx.set(scaledCandles[i].time, i);
  }

  const obScript = getCommunityIndicatorById('luxalgo-order-blocks');
  const vpvrScript = getCommunityIndicatorById('vpvr-isolated-peaks');
  const tvScript = getCommunityIndicatorById('tv-default-confluence');
  const srScript = getCommunityIndicatorById('chartprime-sr-retest');

  const jobs: PineWorkerJob[] = [];
  if (vpvrScript) {
    jobs.push({
      instanceId: 'wf-vpvr',
      sourceCode: vpvrScript.sourceCode,
      inputValues: {},
    });
  }

  // 6 Dip-Buy Stack variants
  const dipVariants: Array<{
    jobId: string;
    struct_len: number;
    disp_mult: number;
  }> = [];
  for (const struct_len of [4, 6, 8]) {
    for (const disp_mult of [1.0, 1.4]) {
      const jobId = `wf-ob-${struct_len}-${disp_mult}`;
      dipVariants.push({ jobId, struct_len, disp_mult });
      if (obScript) {
        jobs.push({
          instanceId: jobId,
          sourceCode: obScript.sourceCode,
          inputValues: { struct_len, disp_mult },
        });
      }
    }
  }

  // 8 TV Default A+ Engine variants
  const tvVariants: Array<{
    jobId: string;
    minScore: number;
    mfiOsLevel: number;
    atrTpMult: number;
    atrTrailMult: number;
  }> = [
    { jobId: 'wf-tv-1', minScore: 4, mfiOsLevel: 35, atrTpMult: 2.2, atrTrailMult: 1.5 },
    { jobId: 'wf-tv-2', minScore: 4, mfiOsLevel: 30, atrTpMult: 2.2, atrTrailMult: 1.5 },
    { jobId: 'wf-tv-3', minScore: 4, mfiOsLevel: 42, atrTpMult: 3.2, atrTrailMult: 2.2 },
    { jobId: 'wf-tv-4', minScore: 4, mfiOsLevel: 35, atrTpMult: 3.2, atrTrailMult: 2.2 },
    { jobId: 'wf-tv-5', minScore: 3, mfiOsLevel: 30, atrTpMult: 2.2, atrTrailMult: 1.5 },
    { jobId: 'wf-tv-6', minScore: 3, mfiOsLevel: 35, atrTpMult: 2.2, atrTrailMult: 1.5 },
    { jobId: 'wf-tv-7', minScore: 3, mfiOsLevel: 35, atrTpMult: 3.2, atrTrailMult: 2.2 },
    { jobId: 'wf-tv-8', minScore: 3, mfiOsLevel: 42, atrTpMult: 3.2, atrTrailMult: 2.2 },
  ];
  for (const v of tvVariants) {
    if (tvScript) {
      jobs.push({
        instanceId: v.jobId,
        sourceCode: tvScript.sourceCode,
        inputValues: {
          minScore: v.minScore,
          mfiOsLevel: v.mfiOsLevel,
          atrTpMult: v.atrTpMult,
          atrTrailMult: v.atrTrailMult,
        },
      });
    }
  }

  // 2 Safe Retest (R★) variants
  const srVariants: Array<{ jobId: string; leftBars: number }> = [
    { jobId: 'wf-sr-6', leftBars: 6 },
    { jobId: 'wf-sr-10', leftBars: 10 },
  ];
  for (const v of srVariants) {
    if (srScript) {
      jobs.push({
        instanceId: v.jobId,
        sourceCode: srScript.sourceCode,
        inputValues: { leftBars: v.leftBars, rightBars: v.leftBars, vpvrStrict: true },
      });
    }
  }

  const workerResults = await runIndicatorsInWorker(jobs, scaledCandles);

  const vpvrRes = workerResults['wf-vpvr'];
  const vpvrBuyStar = new Array<boolean>(n).fill(false);
  for (const m of vpvrRes?.markers ?? []) {
    const idx = timeToIdx.get(m.time);
    if (idx !== undefined && m.text === 'BUY ★') vpvrBuyStar[idx] = true;
  }

  interface CandidateEval {
    bestStrategyId: string;
    bestStrategyName: string;
    presetId: string;
    tunedOverrides: Record<string, Record<string, string | number | boolean>>;
    tunedSummary: string;
    isRes: BacktestStrategyResult;
    evalOos: () => BacktestStrategyResult;
  }

  const candidates: CandidateEval[] = [];

  // Evaluate Dip-Buy variants on In-Sample [25 .. splitIdx]
  for (const v of dipVariants) {
    const obRes = workerResults[v.jobId];
    const bullOBs: Array<{
      activeFrom: number;
      mitigatedAt: number;
      top: number;
      bottom: number;
    }> = [];
    for (const b of obRes?.boxes ?? []) {
      if (b.text === 'LIVE BULL OB' || b.text === 'PAST BULL') {
        const originIdx = timeToIdx.get(b.left);
        if (originIdx === undefined) continue;
        const mitigatedAt = b.extend === 'none' ? (timeToIdx.get(b.right) ?? n) : n;
        bullOBs.push({
          activeFrom: originIdx + 5,
          mitigatedAt,
          top: Math.max(b.top, b.bottom),
          bottom: Math.min(b.top, b.bottom),
        });
      }
    }
    const obTap = new Array<boolean>(n).fill(false);
    const obBottom = new Array<number | null>(n).fill(null);
    for (let i = 0; i < n; i++) {
      const c = scaledCandles[i];
      if (!(c.close > c.open)) continue;
      for (const ob of bullOBs) {
        if (
          i >= ob.activeFrom &&
          i < ob.mitigatedAt &&
          c.low <= ob.top &&
          c.close > ob.bottom
        ) {
          obTap[i] = true;
          obBottom[i] = ob.bottom;
          break;
        }
      }
    }

    const meta: StrategyMeta = {
      id: v.jobId,
      name: 'Dip-Buy Stack',
      subtitle: `OB Swing ${v.struct_len} • Disp ${v.disp_mult}×`,
      presetId: 'dip-buy',
    };
    const getEntry = (i: number) => {
      if (!obTap[i]) return null;
      const nearPeak = causalPeaks[i].some(
        (p) =>
          p >= (obBottom[i] ?? scaledCandles[i].low) - 1.5 * atr[i] &&
          p <= scaledCandles[i].high + 1.5 * atr[i]
      );
      return nearPeak || vpvrBuyStar[i]
        ? { slPrice: (obBottom[i] ?? scaledCandles[i].low) - 0.3 * atr[i] }
        : null;
    };

    const isRes = simulatePreset(
      meta,
      scaledCandles,
      atr,
      causalPeaks,
      config,
      getEntry,
      undefined,
      false,
      25,
      splitIdx
    );

    candidates.push({
      bestStrategyId: 'dip-buy',
      bestStrategyName: 'Dip-Buy Stack',
      presetId: 'dip-buy',
      tunedOverrides: {
        'luxalgo-order-blocks': {
          struct_len: v.struct_len,
          disp_mult: v.disp_mult,
        },
      },
      tunedSummary: `Order Blocks Swing=${v.struct_len}, Disp=${v.disp_mult}× ATR`,
      isRes,
      evalOos: () =>
        simulatePreset(
          meta,
          scaledCandles,
          atr,
          causalPeaks,
          config,
          getEntry,
          undefined,
          false,
          splitIdx,
          n - 1
        ),
    });
  }

  // Evaluate TV Default A+ variants on In-Sample [25 .. splitIdx]
  for (const v of tvVariants) {
    const tvRes = workerResults[v.jobId];
    const meta: StrategyMeta = {
      id: v.jobId,
      name: `TV Default A+ (${v.minScore}/4)`,
      subtitle: `MFI ${v.mfiOsLevel} • TP ${v.atrTpMult}× • Trail ${v.atrTrailMult}×`,
      presetId: 'tv-default-engine',
    };
    const isRes = simulateTvEngineFromResult(
      meta,
      scaledCandles,
      tvRes,
      timeToIdx,
      config,
      25,
      splitIdx
    );
    candidates.push({
      bestStrategyId: v.minScore === 3 ? 'tv-runner-3' : 'tv-default-4',
      bestStrategyName: `TV Default A+ (${v.minScore}/4)`,
      presetId: 'tv-default-engine',
      tunedOverrides: {
        'tv-default-confluence': {
          minScore: v.minScore,
          mfiOsLevel: v.mfiOsLevel,
          atrTpMult: v.atrTpMult,
          atrTrailMult: v.atrTrailMult,
        },
      },
      tunedSummary: `Score=${v.minScore}/4, MFI≤${v.mfiOsLevel}, TP=${v.atrTpMult}×, Trail=${v.atrTrailMult}×`,
      isRes,
      evalOos: () =>
        simulateTvEngineFromResult(
          meta,
          scaledCandles,
          tvRes,
          timeToIdx,
          config,
          splitIdx,
          n - 1
        ),
    });
  }

  // Evaluate Safe Retest (R★) variants on In-Sample [25 .. splitIdx]
  for (const v of srVariants) {
    const srRes = workerResults[v.jobId];
    const srHvnBull = new Array<boolean>(n).fill(false);
    for (const m of srRes?.markers ?? []) {
      if (m.position === 'belowBar' && m.text === 'R★') {
        const idx = timeToIdx.get(m.time);
        if (idx !== undefined) srHvnBull[idx] = true;
      }
    }
    const meta: StrategyMeta = {
      id: v.jobId,
      name: 'Safe Retest (R★)',
      subtitle: `Pivot ${v.leftBars}/${v.leftBars} • VPVR Strict`,
      presetId: 'safe-retest',
    };
    const getEntry = (i: number) =>
      srHvnBull[i] ? { slPrice: scaledCandles[i].low - 0.35 * atr[i] } : null;

    const isRes = simulatePreset(
      meta,
      scaledCandles,
      atr,
      causalPeaks,
      config,
      getEntry,
      undefined,
      false,
      25,
      splitIdx
    );
    candidates.push({
      bestStrategyId: 'safe-retest',
      bestStrategyName: 'Safe Retest (R★)',
      presetId: 'safe-retest',
      tunedOverrides: {
        'chartprime-sr-retest': {
          leftBars: v.leftBars,
          rightBars: v.leftBars,
          vpvrStrict: true,
        },
      },
      tunedSummary: `S/R Pivot=${v.leftBars}/${v.leftBars}, VPVR HVN Strict`,
      isRes,
      evalOos: () =>
        simulatePreset(
          meta,
          scaledCandles,
          atr,
          causalPeaks,
          config,
          getEntry,
          undefined,
          false,
          splitIdx,
          n - 1
        ),
    });
  }

  // Pick highest risk-adjusted In-Sample winner (never peeking at Out-of-Sample!)
  const scoreInSample = (r: BacktestStrategyResult): number => {
    if (r.totalTrades === 0) return -1e6;
    const tradeBonus = Math.min(r.totalTrades, 4) * 0.5;
    return r.netReturnPct - 0.35 * r.maxDrawdownPct + tradeBonus;
  };

  candidates.sort((a, b) => scoreInSample(b.isRes) - scoreInSample(a.isRes));
  const winner = candidates[0];
  const oosRes = winner.evalOos();

  let verdict: WalkForwardResult['verdict'];
  let verdictNote: string;
  if (oosRes.totalTrades === 0 || oosRes.netReturnPct < -3) {
    verdict = 'UNTRADEABLE_CHOP';
    verdictNote = 'Untradeable Chop — Skip or Wait for Better Structure';
  } else if (oosRes.netReturnPct > 3) {
    verdict = 'EDGE_CONFIRMED';
    verdictNote = `Out-of-Sample edge confirmed (+${oosRes.netReturnPct.toFixed(1)}% across ${oosRes.totalTrades} blind trade${oosRes.totalTrades === 1 ? '' : 's'}).`;
  } else {
    verdict = 'WEAK_EDGE';
    verdictNote = `Marginal Out-of-Sample edge (${oosRes.netReturnPct >= 0 ? '+' : ''}${oosRes.netReturnPct.toFixed(1)}%) — size down or wait for stronger confluence.`;
  }

  return {
    bestStrategyId: winner.bestStrategyId,
    bestStrategyName: winner.bestStrategyName,
    presetId: winner.presetId,
    tunedOverrides: winner.tunedOverrides,
    tunedSummary: winner.tunedSummary,
    inSampleReturnPct: winner.isRes.netReturnPct,
    outOfSampleReturnPct: oosRes.netReturnPct,
    outOfSampleEndBalance: oosRes.endBalance,
    outOfSampleWinRate: oosRes.winRatePct,
    outOfSampleTrades: oosRes.totalTrades,
    outOfSampleMaxDD: oosRes.maxDrawdownPct,
    verdict,
    verdictNote,
    testedConfigs: candidates.length,
  };
}
