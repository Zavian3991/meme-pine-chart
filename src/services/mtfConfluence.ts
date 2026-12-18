import type { OHLCVCandle, TokenPair } from '../types/chart';
import type { PineExecutionResult } from '../types/pine';
import { fetchOHLCV } from './marketData';
import { getCommunityIndicatorById } from '../data/communityIndicators';
import { runIndicatorsInWorker, type PineWorkerJob } from '../pine/workerClient';

export interface MtfTfSummary {
  timeframe: '5m' | '15m' | '1h';
  bias: 'BULL' | 'BEAR' | 'NEUTRAL';
  badge: string;
  detail: string;
  priceVsVwapPct: number | null;
  hasBullDiv: boolean;
  hasBearDiv: boolean;
  inBearOb: boolean;
  atBullSupport: boolean;
}

export interface MtfConfluenceSummary {
  pairAddress: string;
  items: MtfTfSummary[];
  alignedCount: number;
  overallBias: 'BULL' | 'BEAR' | 'MIXED';
  warning: string | null;
  updatedAt: number;
}

const CACHE_TTL_MS = 60_000;
const mtfCache = new Map<string, MtfConfluenceSummary>();

/** Clear the 60s MTF confluence cache (primarily for tests or forced refresh). */
export function clearMtfConfluenceCache(): void {
  mtfCache.clear();
}

function getLatestPlotValue(
  res: PineExecutionResult | undefined,
  needle: string
): { lastBar: number | null; latest: number | null } {
  if (!res) return { lastBar: null, latest: null };
  const lc = needle.toLowerCase();
  const plot = res.plots.find((p) => p.title.toLowerCase().includes(lc));
  if (!plot || plot.data.length === 0) return { lastBar: null, latest: null };
  const lastPt = plot.data[plot.data.length - 1];
  const lastBar =
    lastPt && typeof lastPt.value === 'number' && Number.isFinite(lastPt.value)
      ? lastPt.value
      : null;
  let latest = lastBar;
  if (latest === null) {
    for (let i = plot.data.length - 1; i >= 0; i--) {
      const v = plot.data[i]?.value;
      if (typeof v === 'number' && Number.isFinite(v)) {
        latest = v;
        break;
      }
    }
  }
  return { lastBar, latest };
}

function summarizeTimeframe(
  timeframe: '5m' | '15m' | '1h',
  candles: OHLCVCandle[],
  tvRes: PineExecutionResult | undefined,
  obRes: PineExecutionResult | undefined,
  divRes: PineExecutionResult | undefined
): MtfTfSummary {
  const n = candles.length;
  const lastClose = n > 0 ? candles[n - 1].close : 0;

  const vwapInfo = getLatestPlotValue(tvRes, 'vwap');
  const vwap = vwapInfo.latest;
  const priceVsVwapPct =
    vwap !== null && vwap > 0 && lastClose > 0
      ? ((lastClose - vwap) / vwap) * 100
      : null;

  const trailInfo = getLatestPlotValue(tvRes, 'atr trailing stop');
  const inLongTrade = trailInfo.lastBar !== null;

  let inBearOb = false;
  let atBullSupport = false;
  for (const b of obRes?.boxes ?? []) {
    const low = Math.min(b.top, b.bottom);
    const high = Math.max(b.top, b.bottom);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0) continue;
    const txt = (b.text ?? '').toUpperCase();
    if (
      txt.includes('LIVE BEAR OB') &&
      lastClose >= low * 0.985 &&
      lastClose <= high * 1.015
    ) {
      inBearOb = true;
    }
    if (
      txt.includes('LIVE BULL OB') &&
      lastClose >= low * 0.975 &&
      lastClose <= high * 1.025
    ) {
      atBullSupport = true;
    }
  }

  // Check recent divergence markers within last 10 bars
  const cutoffTime = n > 10 ? candles[n - 11].time : 0;
  let hasBullDiv = false;
  let hasBearDiv = false;
  for (const m of divRes?.markers ?? []) {
    if (m.time < cutoffTime) continue;
    const txt = (m.text ?? '').toUpperCase();
    if (txt.includes('BULL')) hasBullDiv = true;
    if (txt.includes('BEAR')) hasBearDiv = true;
  }

  // Classify bias & badge
  let bias: 'BULL' | 'BEAR' | 'NEUTRAL' = 'NEUTRAL';
  let badge = 'NEUTRAL';
  const details: string[] = [];

  if (inBearOb) {
    bias = 'BEAR';
    badge = 'BEAR OB';
    details.push('Inside Live Bear OB');
  } else if (hasBearDiv && (priceVsVwapPct === null || priceVsVwapPct < 2)) {
    bias = 'BEAR';
    badge = 'BEAR DIV';
    details.push('Recent Bearish Divergence');
  } else if (hasBullDiv) {
    bias = 'BULL';
    badge = 'BULL DIV';
    details.push('Recent Bullish Divergence');
  } else if (inLongTrade) {
    bias = 'BULL';
    badge = 'BULL';
    details.push('Active A+ Long Trend');
  } else if (atBullSupport) {
    bias = 'BULL';
    badge = 'BULL SUP';
    details.push('At Live Bull OB Support');
  } else if (priceVsVwapPct !== null) {
    if (priceVsVwapPct >= 1.5) {
      bias = 'BULL';
      badge = 'BULL';
    } else if (priceVsVwapPct <= -1.5) {
      bias = 'BEAR';
      badge = 'BEAR';
    }
  }

  if (priceVsVwapPct !== null) {
    const sign = priceVsVwapPct >= 0 ? '+' : '';
    details.push(`${sign}${priceVsVwapPct.toFixed(1)}% vs VWAP`);
  }
  if (details.length === 0) {
    details.push('Balanced range');
  }

  return {
    timeframe,
    bias,
    badge,
    detail: details.join(' • '),
    priceVsVwapPct,
    hasBullDiv,
    hasBearDiv,
    inBearOb,
    atBullSupport,
  };
}

/**
 * Compute live Multi-Timeframe Confluence across 5m, 15m, and 1h (cached 60s per pair).
 * Slices to the last 300 bars per timeframe and runs sequential worker batches so
 * `workerClient` coalescing never collides across timeframes.
 */
export async function computeMtfConfluence(
  pair: TokenPair
): Promise<MtfConfluenceSummary> {
  const cacheKey = pair.pairAddress.toLowerCase();
  const cached = mtfCache.get(cacheKey);
  if (cached && Date.now() - cached.updatedAt < CACHE_TTL_MS) {
    return cached;
  }

  const [res5m, res15m, res1h] = await Promise.all([
    fetchOHLCV(pair, '5m'),
    fetchOHLCV(pair, '15m'),
    fetchOHLCV(pair, '1h'),
  ]);

  const tvScript = getCommunityIndicatorById('tv-default-confluence');
  const obScript = getCommunityIndicatorById('luxalgo-order-blocks');
  const divScript = getCommunityIndicatorById('multi-divergence-overlay');

  const tfEntries: Array<{ tf: '5m' | '15m' | '1h'; candles: OHLCVCandle[] }> = [
    { tf: '5m', candles: res5m.candles.slice(-300) },
    { tf: '15m', candles: res15m.candles.slice(-300) },
    { tf: '1h', candles: res1h.candles.slice(-300) },
  ];

  const items: MtfTfSummary[] = [];

  for (const { tf, candles } of tfEntries) {
    const jobs: PineWorkerJob[] = [];
    if (tvScript) {
      jobs.push({
        instanceId: `mtf-tv-${tf}`,
        sourceCode: tvScript.sourceCode,
        inputValues: {},
      });
    }
    if (obScript) {
      jobs.push({
        instanceId: `mtf-ob-${tf}`,
        sourceCode: obScript.sourceCode,
        inputValues: { show_past_obs: false },
      });
    }
    if (divScript) {
      jobs.push({
        instanceId: `mtf-div-${tf}`,
        sourceCode: divScript.sourceCode,
        inputValues: {},
      });
    }

    const res =
      candles.length >= 20 && jobs.length > 0
        ? await runIndicatorsInWorker(jobs, candles)
        : {};

    items.push(
      summarizeTimeframe(
        tf,
        candles,
        res[`mtf-tv-${tf}`],
        res[`mtf-ob-${tf}`],
        res[`mtf-div-${tf}`]
      )
    );
  }

  const tf5m = items[0];
  const tf15m = items[1];
  const tf1h = items[2];

  const bullCount = items.filter((i) => i.bias === 'BULL').length;
  const bearCount = items.filter((i) => i.bias === 'BEAR').length;

  let overallBias: 'BULL' | 'BEAR' | 'MIXED' = 'MIXED';
  let alignedCount = 0;

  if (bullCount >= 2 && bearCount === 0) {
    overallBias = 'BULL';
    alignedCount = bullCount;
  } else if (bearCount >= 2 && bullCount === 0) {
    overallBias = 'BEAR';
    alignedCount = bearCount;
  } else {
    alignedCount = Math.max(bullCount, bearCount);
  }

  let warning: string | null = null;
  if (
    tf5m.bias === 'BULL' &&
    (tf15m.inBearOb || tf15m.bias === 'BEAR' || tf1h.inBearOb || tf1h.bias === 'BEAR')
  ) {
    warning = '5m bounce into higher-TF resistance';
  }

  const summary: MtfConfluenceSummary = {
    pairAddress: pair.pairAddress,
    items,
    alignedCount,
    overallBias,
    warning,
    updatedAt: Date.now(),
  };

  mtfCache.set(cacheKey, summary);
  return summary;
}
