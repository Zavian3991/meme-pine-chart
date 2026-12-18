import type { DisplayMode, OHLCVCandle, TokenPair } from '../types/chart';
import type { PineExecutionResult } from '../types/pine';
import {
  fetchOHLCV,
  fetchTokenSocialsAndFlow,
  scaleCandlesToMarketCap,
  type TokenFlowSummary,
} from './marketData';
import { fetchRugCheck, type RugCheckSummary } from './rugCheck';
import { getCommunityIndicatorById } from '../data/communityIndicators';
import { runIndicatorsInWorker, type PineWorkerJob } from '../pine/workerClient';

export interface AttentionVelocity {
  score: number;
  label: 'SURGING' | 'ACTIVE' | 'COOLING' | 'QUIET';
  vol1hVsAvgMult: number;
  txns1hVsAvgMult: number;
  buys1hRatioPct: number;
  note: string;
}

export interface ResearchLink {
  id: string;
  label: string;
  url: string;
}

export interface TradeBriefVerdict {
  status: 'ACTIVE_BUY' | 'AT_SUPPORT' | 'WAIT_RESISTANCE' | 'WAIT_MID_RANGE';
  headline: string;
  summary: string;
  tone: 'emerald' | 'cyan' | 'rose' | 'amber';
}

export interface TradeBriefZone {
  id: string;
  title: string;
  priceLow: number;
  priceHigh: number;
  distancePct: number;
  tags: string[];
  invalidation?: number;
}

export interface TradeBriefTarget {
  id: string;
  title: string;
  price: number;
  upsidePct: number;
  kind: 'peak' | 'fib_res' | 'bear_ob' | 'ath' | 'ext';
}

export interface TradeBriefReport {
  pair: TokenPair;
  displayMode: DisplayMode;
  currentValue: number;
  athValue: number;
  generatedAt: number;
  isSimulated: boolean;
  verdict: TradeBriefVerdict;
  buyZones: TradeBriefZone[];
  tpLadder: TradeBriefTarget[];
  bearObsCleared: boolean;
  goldenPocket: { low: number; high: number } | null;
  engine5m: {
    vwap: number | null;
    distFromVwapPct: number | null;
    default4InTrade: boolean;
    default4Stop: number | null;
    runner3InTrade: boolean;
    runner3Stop: number | null;
    lastSignal: string | null;
  };
  flow: TokenFlowSummary;
  rugCheck: RugCheckSummary;
  attention: AttentionVelocity;
  researchLinks: ResearchLink[];
}

/**
 * Compute Attention Velocity (0..100) from DexScreener 1h vs 24h hourly average volume,
 * transaction acceleration, 1h buy-ratio, and active boosts.
 */
export function computeAttentionVelocity(flow: TokenFlowSummary): AttentionVelocity {
  const avgHourlyVol = flow.volume24h > 0 ? flow.volume24h / 24 : 0;
  const vol1hVsAvgMult =
    avgHourlyVol > 0
      ? Number((flow.volume1h / avgHourlyVol).toFixed(2))
      : flow.volume1h > 0
        ? 2
        : 0;

  const txns1h = flow.buys1h + flow.sells1h;
  const txns24h = flow.buys24h + flow.sells24h;
  const avgHourlyTxns = txns24h > 0 ? txns24h / 24 : 0;
  const txns1hVsAvgMult =
    avgHourlyTxns > 0
      ? Number((txns1h / avgHourlyTxns).toFixed(2))
      : txns1h > 0
        ? 2
        : 0;

  const buys1hRatioPct =
    txns1h > 0
      ? Number(((flow.buys1h / txns1h) * 100).toFixed(1))
      : txns24h > 0
        ? Number(((flow.buys24h / txns24h) * 100).toFixed(1))
        : 50;

  const volPts = Math.min(45, vol1hVsAvgMult * 15);
  const txnPts = Math.min(30, txns1hVsAvgMult * 10);
  const buyPts = Math.max(0, Math.min(15, ((buys1hRatioPct - 35) / 35) * 15));
  const boostPts =
    flow.activeBoosts > 0
      ? Math.min(10, 4 + Math.log10(flow.activeBoosts + 1) * 4)
      : 0;

  const score = Math.max(
    0,
    Math.min(100, Math.round(volPts + txnPts + buyPts + boostPts))
  );

  let label: AttentionVelocity['label'];
  if (score >= 70) label = 'SURGING';
  else if (score >= 45) label = 'ACTIVE';
  else if (score >= 22) label = 'COOLING';
  else label = 'QUIET';

  const parts: string[] = [];
  if (vol1hVsAvgMult > 0) parts.push(`1h vol ${vol1hVsAvgMult.toFixed(1)}× avg`);
  if (txns1h > 0) parts.push(`${buys1hRatioPct.toFixed(0)}% buys`);
  if (flow.activeBoosts > 0) parts.push(`${flow.activeBoosts} boosts`);

  const note =
    parts.length > 0
      ? parts.join(' • ')
      : 'Low 1h flow relative to 24h average';

  return {
    score,
    label,
    vol1hVsAvgMult,
    txns1hVsAvgMult,
    buys1hRatioPct,
    note,
  };
}

const GMGN_CHAIN_MAP: Record<string, string> = {
  solana: 'sol',
  ethereum: 'eth',
  base: 'base',
  bsc: 'bsc',
  arbitrum: 'arb',
};

/**
 * Build 1-tap external research & terminal links (X Search CA, Axiom, GMGN, FOMO,
 * DexScreener, RugCheck, Pump.fun) for any token pair.
 */
export function getResearchLinks(pair: TokenPair): ResearchLink[] {
  const addr = pair.baseToken.address;
  const encodedAddr = encodeURIComponent(addr);
  const chain = pair.chainId.toLowerCase();
  const isSolana = chain === 'solana';
  const gmgnChain = GMGN_CHAIN_MAP[chain] ?? 'sol';

  const links: ResearchLink[] = [
    {
      id: 'x-search',
      label: 'X Search (CA)',
      url: `https://x.com/search?q=${encodedAddr}&f=live`,
    },
  ];

  if (isSolana) {
    links.push({
      id: 'axiom',
      label: 'Axiom',
      url: `https://axiom.trade/t/${encodedAddr}`,
    });
  }

  const basedChain = chain === 'ethereum' ? 'eth' : chain;
  links.push(
    {
      id: 'basedbot',
      label: 'BasedBot',
      url: `https://basedbot.app/token/${encodeURIComponent(basedChain)}/${encodedAddr}`,
    },
    {
      id: 'padre',
      label: 'Padre',
      url: `https://trade.padre.gg/trade/${encodeURIComponent(chain)}/${encodedAddr}`,
    },
    {
      id: 'gmgn',
      label: 'GMGN',
      url: `https://gmgn.ai/${gmgnChain}/token/${encodedAddr}`,
    },
    {
      id: 'fomo',
      label: 'FOMO',
      url: 'https://fomo.family',
    },
    {
      id: 'dexscreener',
      label: 'DexScreener',
      url: `https://dexscreener.com/${encodeURIComponent(chain)}/${encodeURIComponent(
        pair.pairAddress
      )}`,
    }
  );

  if (isSolana) {
    links.push(
      {
        id: 'rugcheck',
        label: 'RugCheck',
        url: `https://rugcheck.xyz/tokens/${encodedAddr}`,
      },
      {
        id: 'pumpfun',
        label: 'Pump.fun',
        url: `https://pump.fun/coin/${encodedAddr}`,
      }
    );
  }

  return links;
}

interface RawDemandCandidate {
  title: string;
  low: number;
  high: number;
  tag: string;
  priority: number;
}

function getLastNonNullPlotValue(
  result: PineExecutionResult | undefined,
  titleNeedle: string
): { lastBarValue: number | null; latestValue: number | null } {
  if (!result) return { lastBarValue: null, latestValue: null };
  const needle = titleNeedle.toLowerCase();
  const series = result.plots.find((p) =>
    p.title.toLowerCase().includes(needle)
  );
  if (!series || series.data.length === 0) {
    return { lastBarValue: null, latestValue: null };
  }
  const lastPoint = series.data[series.data.length - 1];
  const lastBarValue =
    lastPoint && typeof lastPoint.value === 'number' && Number.isFinite(lastPoint.value)
      ? lastPoint.value
      : null;

  let latestValue: number | null = lastBarValue;
  if (latestValue === null) {
    for (let i = series.data.length - 1; i >= 0; i--) {
      const v = series.data[i]?.value;
      if (typeof v === 'number' && Number.isFinite(v)) {
        latestValue = v;
        break;
      }
    }
  }
  return { lastBarValue, latestValue };
}

function mergeDemandZones(
  candidates: RawDemandCandidate[],
  currentValue: number
): TradeBriefZone[] {
  const valid = candidates.filter(
    (c) =>
      Number.isFinite(c.low) &&
      Number.isFinite(c.high) &&
      c.low > 0 &&
      c.high > 0 &&
      c.low <= currentValue * 1.015
  );

  // Sort from highest price (closest to current) down to lowest
  valid.sort((a, b) => (b.low + b.high) / 2 - (a.low + a.high) / 2);

  const clusters: Array<{
    low: number;
    high: number;
    tags: string[];
    titles: Array<{ title: string; priority: number }>;
  }> = [];

  for (const cand of valid) {
    const candMid = (cand.low + cand.high) / 2;
    let merged = false;

    for (const cluster of clusters) {
      const clusterMid = (cluster.low + cluster.high) / 2;
      const overlaps =
        cand.high >= cluster.low * 0.985 && cand.low <= cluster.high * 1.015;
      const closeEnough =
        Math.abs(candMid - clusterMid) / Math.max(clusterMid, 1e-12) <= 0.028;

      if (overlaps || closeEnough) {
        cluster.low = Math.min(cluster.low, cand.low);
        cluster.high = Math.max(cluster.high, cand.high);
        if (!cluster.tags.includes(cand.tag)) {
          cluster.tags.push(cand.tag);
        }
        cluster.titles.push({ title: cand.title, priority: cand.priority });
        merged = true;
        break;
      }
    }

    if (!merged) {
      clusters.push({
        low: cand.low,
        high: cand.high,
        tags: [cand.tag],
        titles: [{ title: cand.title, priority: cand.priority }],
      });
    }
  }

  return clusters
    .map((cluster, idx) => {
      cluster.titles.sort((a, b) => b.priority - a.priority);
      const topTitle =
        cluster.tags.length > 1
          ? `Confluent Zone (${cluster.titles[0].title})`
          : cluster.titles[0].title;
      const mid = (cluster.low + cluster.high) / 2;
      const distancePct =
        currentValue > 0 ? ((mid - currentValue) / currentValue) * 100 : 0;

      return {
        id: `buy-zone-${idx}`,
        title: topTitle,
        priceLow: cluster.low,
        priceHigh: cluster.high,
        distancePct,
        tags: cluster.tags,
        invalidation: cluster.low * 0.96,
      };
    })
    .sort((a, b) => Math.abs(a.distancePct) - Math.abs(b.distancePct))
    .slice(0, 4);
}

const TARGET_PRIORITY: Record<TradeBriefTarget['kind'], number> = {
  bear_ob: 5,
  fib_res: 4,
  ath: 3,
  ext: 2,
  peak: 1,
};

function buildTpLadder(
  candidates: Array<{ title: string; price: number; kind: TradeBriefTarget['kind'] }>,
  currentValue: number
): TradeBriefTarget[] {
  const valid = candidates
    .filter(
      (c) =>
        Number.isFinite(c.price) &&
        c.price > currentValue * 1.005
    )
    .sort((a, b) => a.price - b.price);

  const deduped: Array<{
    title: string;
    price: number;
    kind: TradeBriefTarget['kind'];
  }> = [];

  for (const cand of valid) {
    const existingIdx = deduped.findIndex(
      (d) => Math.abs(cand.price - d.price) / Math.max(d.price, 1e-12) <= 0.015
    );
    if (existingIdx >= 0) {
      if (TARGET_PRIORITY[cand.kind] > TARGET_PRIORITY[deduped[existingIdx].kind]) {
        deduped[existingIdx] = cand;
      }
    } else {
      deduped.push(cand);
    }
  }

  return deduped.slice(0, 6).map((t, idx) => ({
    id: `tp-target-${idx}`,
    title: t.title,
    price: t.price,
    upsidePct:
      currentValue > 0 ? ((t.price - currentValue) / currentValue) * 100 : 0,
    kind: t.kind,
  }));
}

/**
 * Run a full 100% client-side multi-timeframe confluence analysis (15m VPVR+Fib & LuxAlgo OBs +
 * 5m TV Default Confluence 4/4 & Runner 3/4 + DexScreener socials & order flow) to synthesize
 * an actionable Trade Brief report.
 */
export async function generateTradeBrief(
  pair: TokenPair,
  displayMode: DisplayMode
): Promise<TradeBriefReport> {
  const [res15mFetch, res5mFetch, flow, rugCheck] = await Promise.all([
    fetchOHLCV(pair, '15m'),
    fetchOHLCV(pair, '5m'),
    fetchTokenSocialsAndFlow(pair),
    fetchRugCheck(pair),
  ]);

  const candles15m: OHLCVCandle[] =
    displayMode === 'mcap'
      ? scaleCandlesToMarketCap(res15mFetch.candles, pair)
      : res15mFetch.candles;
  const candles5m: OHLCVCandle[] =
    displayMode === 'mcap'
      ? scaleCandlesToMarketCap(res5mFetch.candles, pair)
      : res5mFetch.candles;

  const vpvrScript = getCommunityIndicatorById('vpvr-isolated-peaks');
  const obScript = getCommunityIndicatorById('luxalgo-order-blocks');
  const tvConfScript = getCommunityIndicatorById('tv-default-confluence');

  // Execute 15m and 5m batches sequentially so workerClient's batch coalescer
  // never supersedes the 15m batch with the 5m batch.
  const jobs15m: PineWorkerJob[] = [];
  if (vpvrScript) {
    jobs15m.push({
      instanceId: 'brief-vpvr-15m',
      sourceCode: vpvrScript.sourceCode,
      inputValues: { fib_showExt: true },
    });
  }
  if (obScript) {
    jobs15m.push({
      instanceId: 'brief-ob-15m',
      sourceCode: obScript.sourceCode,
      inputValues: { show_past_obs: false },
    });
  }

  const jobs5m: PineWorkerJob[] = [];
  if (tvConfScript) {
    jobs5m.push(
      {
        instanceId: 'brief-tv4-5m',
        sourceCode: tvConfScript.sourceCode,
        inputValues: {},
      },
      {
        instanceId: 'brief-tv3-5m',
        sourceCode: tvConfScript.sourceCode,
        inputValues: { minScore: 3, atrTpMult: 3.5, atrTrailMult: 2.2 },
      }
    );
  }

  const results15m = await runIndicatorsInWorker(jobs15m, candles15m);
  const results5m = await runIndicatorsInWorker(jobs5m, candles5m);

  const vpvrRes = results15m['brief-vpvr-15m'];
  const obRes = results15m['brief-ob-15m'];
  const tv4Res = results5m['brief-tv4-5m'];
  const tv3Res = results5m['brief-tv3-5m'];

  const fallbackCurrent =
    displayMode === 'mcap'
      ? pair.marketCap || pair.fdv || pair.priceUsd
      : pair.priceUsd;
  const currentValue =
    candles5m[candles5m.length - 1]?.close ??
    candles15m[candles15m.length - 1]?.close ??
    fallbackCurrent;

  let athValue = currentValue;
  for (const c of candles15m) {
    if (c.high > athValue) athValue = c.high;
  }
  for (const c of candles5m) {
    if (c.high > athValue) athValue = c.high;
  }

  // 1. Extract Order Blocks (15m)
  const liveBullObs: Array<{ low: number; high: number }> = [];
  const liveBearObs: Array<{ low: number; high: number }> = [];
  for (const b of obRes?.boxes ?? []) {
    const low = Math.min(b.top, b.bottom);
    const high = Math.max(b.top, b.bottom);
    if (!Number.isFinite(low) || !Number.isFinite(high) || low <= 0) continue;
    const text = (b.text ?? '').toUpperCase();
    if (text.includes('LIVE BULL OB')) {
      liveBullObs.push({ low, high });
    } else if (text.includes('LIVE BEAR OB')) {
      liveBearObs.push({ low, high });
    }
  }
  const bearObsCleared = liveBearObs.length === 0;

  // 2. Extract Golden Pocket & VPVR/Fib hlines (15m)
  let goldenPocket: { low: number; high: number } | null = null;
  for (const b of vpvrRes?.boxes ?? []) {
    if ((b.text ?? '').toUpperCase().includes('GOLDEN POCKET')) {
      const low = Math.min(b.top, b.bottom);
      const high = Math.max(b.top, b.bottom);
      if (Number.isFinite(low) && Number.isFinite(high) && low > 0) {
        goldenPocket = { low, high };
        break;
      }
    }
  }

  const demandCandidates: RawDemandCandidate[] = [];
  const targetCandidates: Array<{
    title: string;
    price: number;
    kind: TradeBriefTarget['kind'];
  }> = [];

  if (goldenPocket) {
    demandCandidates.push({
      title: 'Golden Pocket (0.618–0.65)',
      low: goldenPocket.low,
      high: goldenPocket.high,
      tag: 'Golden Pocket',
      priority: 5,
    });
  }

  for (const ob of liveBullObs) {
    demandCandidates.push({
      title: '15m Live Bull OB',
      low: ob.low,
      high: ob.high,
      tag: 'LIVE BULL OB',
      priority: 4,
    });
  }

  for (const ob of liveBearObs) {
    targetCandidates.push({
      title: '15m Live Bear OB',
      price: ob.low > currentValue * 1.005 ? ob.low : (ob.low + ob.high) / 2,
      kind: 'bear_ob',
    });
  }

  for (const hl of vpvrRes?.hlines ?? []) {
    const price = hl.price;
    if (!Number.isFinite(price) || price <= 0) continue;
    const title = (hl.title ?? '').trim();
    const color = (hl.color ?? '').toLowerCase();

    if (title.includes('FIB+VP SUP')) {
      demandCandidates.push({
        title: '★ Fib + VPVR Support',
        low: price * 0.992,
        high: price * 1.008,
        tag: '★ FIB+VP SUP',
        priority: 5,
      });
    } else if (title.includes('FIB+VP RES')) {
      targetCandidates.push({
        title: '★ Fib + VPVR Resistance',
        price,
        kind: 'fib_res',
      });
    } else if (title.includes('TP 1.272')) {
      targetCandidates.push({
        title: 'Fib Ext 1.272',
        price,
        kind: 'ext',
      });
    } else if (title.includes('TP 1.618')) {
      targetCandidates.push({
        title: 'Fib Ext 1.618',
        price,
        kind: 'ext',
      });
    } else if (color.includes('f23645')) {
      if (price <= currentValue * 1.01) {
        demandCandidates.push({
          title: 'VPVR Base Floor / POC',
          low: price * 0.99,
          high: price * 1.01,
          tag: 'Base Floor',
          priority: 3,
        });
      }
    } else {
      // Blue VPVR isolated peak
      if (price <= currentValue * 1.005) {
        demandCandidates.push({
          title: 'VPVR Volume Peak',
          low: price * 0.992,
          high: price * 1.008,
          tag: 'VPVR Peak',
          priority: 2,
        });
      } else {
        targetCandidates.push({
          title: 'VPVR Volume Peak',
          price,
          kind: 'peak',
        });
      }
    }
  }

  if (athValue > currentValue * 1.015) {
    targetCandidates.push({
      title: 'Chart ATH',
      price: athValue,
      kind: 'ath',
    });
  }

  const buyZones = mergeDemandZones(demandCandidates, currentValue);
  const tpLadder = buildTpLadder(targetCandidates, currentValue);

  // 3. Extract 5m TV Default Confluence Engine state
  const vwapInfo = getLastNonNullPlotValue(tv4Res, 'vwap');
  const vwap = vwapInfo.latestValue;
  const distFromVwapPct =
    vwap !== null && vwap > 0
      ? ((currentValue - vwap) / vwap) * 100
      : null;

  const def4Trail = getLastNonNullPlotValue(tv4Res, 'atr trailing stop');
  const default4InTrade = def4Trail.lastBarValue !== null;
  const default4Stop = def4Trail.lastBarValue;

  const run3Trail = getLastNonNullPlotValue(tv3Res, 'atr trailing stop');
  const runner3InTrade = run3Trail.lastBarValue !== null;
  const runner3Stop = run3Trail.lastBarValue;

  const markers5m = tv4Res?.markers ?? [];
  const lastMarker =
    markers5m.length > 0 ? markers5m[markers5m.length - 1] : null;
  let lastSignal: string | null = null;
  let hasFreshAPlusBuy = false;

  if (lastMarker && candles5m.length > 0) {
    const label = lastMarker.text || 'SIGNAL';
    const lastBarTime = candles5m[candles5m.length - 1].time;
    const barsAgo = Math.max(
      0,
      Math.round((lastBarTime - lastMarker.time) / 300)
    );
    lastSignal =
      barsAgo === 0
        ? `${label} (now)`
        : `${label} (${barsAgo} bar${barsAgo === 1 ? '' : 's'} ago)`;
    if (label.toUpperCase().includes('A+ BUY') && barsAgo <= 3) {
      hasFreshAPlusBuy = true;
    }
  }

  // 4. Synthesize Verdict
  const insideBearOb = liveBearObs.some(
    (ob) => currentValue >= ob.low * 0.99 && currentValue <= ob.high * 1.01
  );
  const overextendedAboveVwap =
    distFromVwapPct !== null && distFromVwapPct > 12;

  const nearGoldenPocket =
    goldenPocket !== null &&
    currentValue >= goldenPocket.low * 0.965 &&
    currentValue <= goldenPocket.high * 1.035;
  const nearStrongSupport =
    nearGoldenPocket ||
    buyZones.some(
      (z) =>
        Math.abs(z.distancePct) <= 3.5 &&
        z.tags.some(
          (t) =>
            t === 'Golden Pocket' ||
            t === '★ FIB+VP SUP' ||
            t === 'LIVE BULL OB'
        )
    );

  let verdict: TradeBriefVerdict;
  if (insideBearOb || overextendedAboveVwap) {
    const reason = insideBearOb
      ? 'Price is trading directly inside a 15m Live Bearish Order Block.'
      : `Price is stretched +${distFromVwapPct?.toFixed(1)}% above 5m VWAP.`;
    verdict = {
      status: 'WAIT_RESISTANCE',
      headline: insideBearOb
        ? 'Wait — Inside Bearish Order Block'
        : 'Wait — Stretched Above 5m VWAP',
      summary: `${reason} Avoid chasing resistance; wait for a pullback into a demand zone or a clean breakout retest.`,
      tone: 'rose',
    };
  } else if (default4InTrade || hasFreshAPlusBuy) {
    verdict = {
      status: 'ACTIVE_BUY',
      headline: 'Active 5m A+ Buy Trend',
      summary:
        '5m TV Default Confluence (4/4) is actively in a long trend with ATR trailing stop protection. Manage risk to the trail floor and scale out into the TP ladder.',
      tone: 'emerald',
    };
  } else if (nearStrongSupport) {
    verdict = {
      status: 'AT_SUPPORT',
      headline: 'At Key Support — Watch for 5m Trigger',
      summary:
        'Price is testing a high-confluence 15m demand zone (Golden Pocket / Fib+VPVR / Bull OB). Watch for a 5m A+ BUY or Runner 3/4 trigger.',
      tone: 'cyan',
    };
  } else {
    verdict = {
      status: 'WAIT_MID_RANGE',
      headline: 'Mid-Range — Wait for Dip or Breakout',
      summary:
        'No active 5m 4/4 entry and price sits between key demand and supply zones. Set alerts at the top buy zone or wait for fresh confluence.',
      tone: 'amber',
    };
  }

  return {
    pair,
    displayMode,
    currentValue,
    athValue,
    generatedAt: Date.now(),
    isSimulated: res15mFetch.isSimulated || res5mFetch.isSimulated,
    verdict,
    buyZones,
    tpLadder,
    bearObsCleared,
    goldenPocket,
    engine5m: {
      vwap,
      distFromVwapPct,
      default4InTrade,
      default4Stop,
      runner3InTrade,
      runner3Stop,
      lastSignal,
    },
    flow,
    rugCheck,
    attention: computeAttentionVelocity(flow),
    researchLinks: getResearchLinks(pair),
  };
}
