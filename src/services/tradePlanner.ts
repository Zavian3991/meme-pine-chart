import type { DisplayMode, OHLCVCandle, TokenPair } from '../types/chart';
import { scaleCandlesToMarketCap } from './marketData';
import { getCommunityIndicatorById } from '../data/communityIndicators';
import { runIndicatorsInWorker, type PineWorkerJob } from '../pine/workerClient';

export type TradePlanMode = '50_50_zone' | '40_60_confirm';

export interface TradePlan {
  pair: TokenPair;
  displayMode: DisplayMode;
  mode: TradePlanMode;
  maxRiskUsd: number;
  currentValue: number;
  buy1Price: number;
  buy1Usd: number;
  buy2Price: number;
  buy2Usd: number;
  avgEntry: number;
  totalSizeUsd: number;
  stopPrice: number;
  stopPct: number;
  tp1Price: number;
  tp1Pct: number;
  tp1ProfitUsd: number;
  tp2Price: number;
  tp2Pct: number;
  tp2ProfitUsd: number;
  blendedRR: number;
  sourceTags: string[];
}

export interface RecalculateTradePlanInput {
  pair: TokenPair;
  displayMode: DisplayMode;
  mode: TradePlanMode;
  maxRiskUsd: number;
  currentValue: number;
  buy1Price: number;
  buy2Price: number;
  stopPrice: number;
  tp1Price: number;
  tp2Price: number;
  sourceTags?: string[];
}

function computeLastAtr(candles: OHLCVCandle[], period = 14): number {
  if (candles.length === 0) return 0;
  let atr = 0;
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
      atr = sumTR / (i + 1);
    } else {
      atr = (atr * (period - 1) + tr) / period;
    }
  }
  return atr;
}

/**
 * Pure risk & position-sizing math for a 2-buy scale-in plan.
 * Allocates `buy1Weight` (50% for `50_50_zone`, 40% for `40_60_confirm`) to Buy 1 and
 * the remainder to Buy 2, sizes total position so hitting `stopPrice` loses `maxRiskUsd`,
 * and projects 50% scale-out profit at TP1 + 50% runner profit at TP2.
 */
export function recalculateTradePlan(input: RecalculateTradePlanInput): TradePlan {
  const safeRisk =
    Number.isFinite(input.maxRiskUsd) && input.maxRiskUsd > 0
      ? input.maxRiskUsd
      : 50;
  const safeCurrent =
    Number.isFinite(input.currentValue) && input.currentValue > 0
      ? input.currentValue
      : 1;
  const buy1Price =
    Number.isFinite(input.buy1Price) && input.buy1Price > 0
      ? input.buy1Price
      : safeCurrent;
  const buy2Price =
    Number.isFinite(input.buy2Price) && input.buy2Price > 0
      ? input.buy2Price
      : buy1Price * 0.96;

  const buy1Weight = input.mode === '50_50_zone' ? 0.5 : 0.4;
  const buy2Weight = 1 - buy1Weight;

  // Exact dollar-weighted average entry price (harmonic mean of the two buy tranches)
  const avgEntry = 1 / (buy1Weight / buy1Price + buy2Weight / buy2Price);

  const rawStop =
    Number.isFinite(input.stopPrice) && input.stopPrice > 0
      ? input.stopPrice
      : avgEntry * 0.92;
  const stopPrice = Math.min(rawStop, avgEntry * 0.99);

  const riskFrac = Math.max(0.01, (avgEntry - stopPrice) / avgEntry);
  const stopPct = ((stopPrice - avgEntry) / avgEntry) * 100;

  const totalSizeUsd = safeRisk / riskFrac;
  const buy1Usd = totalSizeUsd * buy1Weight;
  const buy2Usd = totalSizeUsd * buy2Weight;

  const tp1Price =
    Number.isFinite(input.tp1Price) && input.tp1Price > avgEntry
      ? input.tp1Price
      : avgEntry * 1.12;
  const tp2Price =
    Number.isFinite(input.tp2Price) && input.tp2Price > tp1Price
      ? input.tp2Price
      : tp1Price * 1.15;

  const tp1Pct = ((tp1Price - avgEntry) / avgEntry) * 100;
  const tp2Pct = ((tp2Price - avgEntry) / avgEntry) * 100;

  // 50% scale at TP1 + 50% runner at TP2
  const tp1ProfitUsd = totalSizeUsd * 0.5 * Math.max(0, (tp1Price - avgEntry) / avgEntry);
  const tp2ProfitUsd = totalSizeUsd * 0.5 * Math.max(0, (tp2Price - avgEntry) / avgEntry);
  const blendedRR = safeRisk > 0 ? (tp1ProfitUsd + tp2ProfitUsd) / safeRisk : 0;

  return {
    pair: input.pair,
    displayMode: input.displayMode,
    mode: input.mode,
    maxRiskUsd: safeRisk,
    currentValue: safeCurrent,
    buy1Price,
    buy1Usd,
    buy2Price,
    buy2Usd,
    avgEntry,
    totalSizeUsd,
    stopPrice,
    stopPct,
    tp1Price,
    tp1Pct,
    tp1ProfitUsd,
    tp2Price,
    tp2Pct,
    tp2ProfitUsd,
    blendedRR,
    sourceTags: input.sourceTags ?? [],
  };
}

/**
 * Automatically snaps a 2-buy scale-in trade plan (Buy 1, Buy 2, Stop, TP1, TP2)
 * to live VPVR+Fib support/resistance and LuxAlgo Order Blocks on the provided candles.
 */
export async function buildAutoTradePlan(
  candles: OHLCVCandle[],
  pair: TokenPair,
  displayMode: DisplayMode,
  maxRiskUsd = 50,
  mode: TradePlanMode = '50_50_zone'
): Promise<TradePlan> {
  const scaled =
    displayMode === 'mcap' ? scaleCandlesToMarketCap(candles, pair) : candles;
  const fallbackVal =
    displayMode === 'mcap'
      ? pair.marketCap || pair.fdv || pair.priceUsd
      : pair.priceUsd;
  const currentValue =
    scaled.length > 0 ? scaled[scaled.length - 1].close : fallbackVal;
  const atr = Math.max(computeLastAtr(scaled, 14), currentValue * 0.02);

  const vpvrScript = getCommunityIndicatorById('vpvr-isolated-peaks');
  const obScript = getCommunityIndicatorById('luxalgo-order-blocks');

  const jobs: PineWorkerJob[] = [];
  if (vpvrScript) {
    jobs.push({
      instanceId: 'plan-vpvr',
      sourceCode: vpvrScript.sourceCode,
      inputValues: { fib_showExt: true },
    });
  }
  if (obScript) {
    jobs.push({
      instanceId: 'plan-ob',
      sourceCode: obScript.sourceCode,
      inputValues: { show_past_obs: false },
    });
  }

  const results =
    scaled.length >= 20 && jobs.length > 0
      ? await runIndicatorsInWorker(jobs, scaled)
      : {};
  const vpvrRes = results['plan-vpvr'];
  const obRes = results['plan-ob'];

  // Collect support zones below or at currentValue
  const supportZones: Array<{ low: number; high: number; tag: string; priority: number }> = [];
  const resistanceLevels: Array<{ price: number; tag: string; priority: number }> = [];

  for (const b of obRes?.boxes ?? []) {
    const low = Math.min(b.top, b.bottom);
    const high = Math.max(b.top, b.bottom);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0) continue;
    const txt = (b.text ?? '').toUpperCase();
    if (txt.includes('LIVE BULL OB') && low <= currentValue * 1.01) {
      supportZones.push({ low, high: Math.min(high, currentValue), tag: 'LIVE BULL OB', priority: 4 });
    } else if (txt.includes('LIVE BEAR OB') && low > currentValue * 1.015) {
      resistanceLevels.push({ price: low, tag: 'LIVE BEAR OB', priority: 5 });
    }
  }

  for (const b of vpvrRes?.boxes ?? []) {
    if ((b.text ?? '').toUpperCase().includes('GOLDEN POCKET')) {
      const low = Math.min(b.top, b.bottom);
      const high = Math.max(b.top, b.bottom);
      if (Number.isFinite(low) && Number.isFinite(high) && low > 0 && low <= currentValue * 1.01) {
        supportZones.push({
          low,
          high: Math.min(high, currentValue),
          tag: 'Golden Pocket',
          priority: 5,
        });
      }
    }
  }

  for (const hl of vpvrRes?.hlines ?? []) {
    const p = hl.price;
    if (!Number.isFinite(p) || p <= 0) continue;
    const title = (hl.title ?? '').trim();
    const color = (hl.color ?? '').toLowerCase();

    if (title.includes('FIB+VP SUP') && p <= currentValue * 1.01) {
      supportZones.push({ low: p * 0.985, high: p, tag: '★ FIB+VP SUP', priority: 5 });
    } else if (title.includes('FIB+VP RES') && p > currentValue * 1.015) {
      resistanceLevels.push({ price: p, tag: '★ FIB+VP RES', priority: 4 });
    } else if (title.includes('TP 1.272') && p > currentValue * 1.02) {
      resistanceLevels.push({ price: p, tag: 'TP 1.272', priority: 3 });
    } else if (title.includes('TP 1.618') && p > currentValue * 1.02) {
      resistanceLevels.push({ price: p, tag: 'TP 1.618', priority: 2 });
    } else if (color.includes('f23645') && p <= currentValue * 1.005) {
      supportZones.push({ low: p * 0.985, high: p, tag: 'Base Floor', priority: 3 });
    } else if (p > currentValue * 1.015) {
      resistanceLevels.push({ price: p, tag: 'VPVR Peak', priority: 2 });
    } else if (p <= currentValue * 1.005) {
      supportZones.push({ low: p * 0.988, high: p, tag: 'VPVR Peak', priority: 2 });
    }
  }

  let ath = currentValue;
  for (const c of scaled) {
    if (c.high > ath) ath = c.high;
  }
  if (ath > currentValue * 1.025) {
    resistanceLevels.push({ price: ath, tag: 'Chart ATH', priority: 3 });
  }

  const sourceTags: string[] = [];

  // Snap Buy 1, Buy 2, Stop
  supportZones.sort((a, b) => {
    const distA = Math.abs(currentValue - a.high);
    const distB = Math.abs(currentValue - b.high);
    return distA - distB;
  });

  let buy1Price: number;
  let buy2Price: number;
  let stopPrice: number;

  if (supportZones.length > 0) {
    const primary = supportZones[0];
    if (!sourceTags.includes(primary.tag)) sourceTags.push(primary.tag);
    buy1Price = primary.high;
    // Use zone bottom or a second deeper support if primary is narrow
    const secondary = supportZones.find(
      (z) => z.high < buy1Price * 0.97 && z.low >= buy1Price * 0.82
    );
    if (secondary && primary.high - primary.low < atr * 0.4) {
      buy2Price = secondary.high;
      if (!sourceTags.includes(secondary.tag)) sourceTags.push(secondary.tag);
      stopPrice = Math.min(secondary.low, buy2Price - 0.6 * atr);
    } else {
      buy2Price = Math.min(primary.low, buy1Price * 0.975);
      stopPrice = Math.min(buy2Price * 0.96, buy2Price - 0.6 * atr);
    }
  } else {
    sourceTags.push('ATR Support Fallback');
    buy1Price = Math.max(currentValue * 0.97, currentValue - 0.8 * atr);
    buy2Price = Math.max(currentValue * 0.93, buy1Price - 1.0 * atr);
    stopPrice = Math.max(buy2Price * 0.94, buy2Price - 0.8 * atr);
  }

  // Snap TP1 and TP2 above max(currentValue, buy1Price)
  const refHigh = Math.max(currentValue, buy1Price);
  const sortedRes = resistanceLevels
    .filter((r) => r.price > refHigh * 1.02)
    .sort((a, b) => a.price - b.price);

  const uniqueRes: Array<{ price: number; tag: string }> = [];
  for (const r of sortedRes) {
    if (
      uniqueRes.every(
        (u) => Math.abs(r.price - u.price) / Math.max(u.price, 1e-12) > 0.03
      )
    ) {
      uniqueRes.push({ price: r.price, tag: r.tag });
    }
  }

  let tp1Price: number;
  let tp2Price: number;

  if (uniqueRes.length >= 2) {
    tp1Price = uniqueRes[0].price;
    tp2Price = uniqueRes[1].price;
    if (!sourceTags.includes(uniqueRes[0].tag)) sourceTags.push(uniqueRes[0].tag);
    if (!sourceTags.includes(uniqueRes[1].tag)) sourceTags.push(uniqueRes[1].tag);
  } else if (uniqueRes.length === 1) {
    tp1Price = uniqueRes[0].price;
    tp2Price = Math.max(tp1Price * 1.14, tp1Price + 2.0 * atr);
    if (!sourceTags.includes(uniqueRes[0].tag)) sourceTags.push(uniqueRes[0].tag);
  } else {
    tp1Price = Math.max(refHigh * 1.1, refHigh + 2.2 * atr);
    tp2Price = Math.max(tp1Price * 1.16, refHigh + 4.2 * atr);
  }

  return recalculateTradePlan({
    pair,
    displayMode,
    mode,
    maxRiskUsd,
    currentValue,
    buy1Price,
    buy2Price,
    stopPrice,
    tp1Price,
    tp2Price,
    sourceTags,
  });
}
