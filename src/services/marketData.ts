import type {
  OHLCVCandle,
  OHLCVFetchResult,
  Timeframe,
  TokenPair,
} from '../types/chart';

const DEXSCREENER_BASE = 'https://api.dexscreener.com/latest/dex';
const GECKOTERMINAL_BASE = 'https://api.geckoterminal.com/api/v2';

/** Timeframe duration in seconds. */
export const TIMEFRAME_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

/** Map DexScreener chainId to GeckoTerminal network slug. */
const GECKO_NETWORK_MAP: Record<string, string> = {
  solana: 'solana',
  ethereum: 'eth',
  base: 'base',
  bsc: 'bsc',
  arbitrum: 'arbitrum',
  polygon: 'polygon_pos',
  avalanche: 'avax',
  optimism: 'optimism',
  sui: 'sui-network',
  ton: 'ton',
};

/** Curated popular memecoins used both as default watchlist/discovery and offline fallback. */
export const POPULAR_MEMECOINS: TokenPair[] = [
  {
    chainId: 'ethereum',
    dexId: 'uniswap',
    pairAddress: '0xA43fe16908251ee70EF74718545e4FE6C5cCEc9f',
    baseToken: {
      address: '0x6982508145454Ce325dDbE47a25d4ec3d2311933',
      name: 'Pepe',
      symbol: 'PEPE',
    },
    quoteToken: { symbol: 'WETH' },
    priceUsd: 0.00001245,
    fdv: 5238000000,
    marketCap: 5238000000,
    priceChange24h: 8.42,
    liquidityUsd: 48200000,
    volume24h: 312000000,
    logoUrl: 'https://assets.coingecko.com/coins/images/29850/small/pepe-token.jpeg',
  },
  {
    chainId: 'solana',
    dexId: 'raydium',
    pairAddress: 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKbdJH3cGe42n',
    baseToken: {
      address: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
      name: 'dogwifhat',
      symbol: 'WIF',
    },
    quoteToken: { symbol: 'SOL' },
    priceUsd: 1.84,
    fdv: 1838000000,
    marketCap: 1838000000,
    priceChange24h: 12.65,
    liquidityUsd: 26500000,
    volume24h: 189000000,
    logoUrl: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
  },
  {
    chainId: 'solana',
    dexId: 'raydium',
    pairAddress: '8QaXeHBrShJTdtN1rWHbp3pDT75e1cW1fA7jT3r8d48b',
    baseToken: {
      address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
      name: 'Bonk',
      symbol: 'BONK',
    },
    quoteToken: { symbol: 'SOL' },
    priceUsd: 0.0000289,
    fdv: 2560000000,
    marketCap: 2150000000,
    priceChange24h: 5.18,
    liquidityUsd: 19400000,
    volume24h: 145000000,
    logoUrl: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
  },
  {
    chainId: 'solana',
    dexId: 'raydium',
    pairAddress: 'FRhB8L7Y9Qq41qZXYLtC2nw8An1RJfLLxRF2x9RwLLMo',
    baseToken: {
      address: '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr',
      name: 'Popcat',
      symbol: 'POPCAT',
    },
    quoteToken: { symbol: 'SOL' },
    priceUsd: 0.942,
    fdv: 923000000,
    marketCap: 923000000,
    priceChange24h: 16.34,
    liquidityUsd: 17800000,
    volume24h: 128000000,
    logoUrl: 'https://assets.coingecko.com/coins/images/33760/small/image.jpg',
  },
  {
    chainId: 'ethereum',
    dexId: 'uniswap',
    pairAddress: '0x52c77b0CB827aFbAD022E6d6CAF2C44452eDbc39',
    baseToken: {
      address: '0xE0f63A424a4439cBE457D80E4f4b51aD25b2c56C',
      name: 'SPX6900',
      symbol: 'SPX6900',
    },
    quoteToken: { symbol: 'WETH' },
    priceUsd: 0.785,
    fdv: 730000000,
    marketCap: 730000000,
    priceChange24h: 21.4,
    liquidityUsd: 14200000,
    volume24h: 64500000,
  },
  {
    chainId: 'ethereum',
    dexId: 'uniswap',
    pairAddress: '0xC2eaB7d33d3cB97692eCB231A5D0e4A649Cb539d',
    baseToken: {
      address: '0xaaeE1A9723aaDB7afA2810263653A34bA2C21C7a',
      name: 'Mog Coin',
      symbol: 'MOG',
    },
    quoteToken: { symbol: 'WETH' },
    priceUsd: 0.00000192,
    fdv: 750000000,
    marketCap: 750000000,
    priceChange24h: -3.24,
    liquidityUsd: 21300000,
    volume24h: 49200000,
  },
  {
    chainId: 'solana',
    dexId: 'raydium',
    pairAddress: '8oT91ooChsr7aHTHha9oJxKTYwUhZ75tjJ6bhtiggG5Y',
    baseToken: {
      address: '2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump',
      name: 'Peanut the Squirrel',
      symbol: 'PNUT',
    },
    quoteToken: { symbol: 'SOL' },
    priceUsd: 0.618,
    fdv: 617000000,
    marketCap: 617000000,
    priceChange24h: 14.82,
    liquidityUsd: 16100000,
    volume24h: 194000000,
  },
  {
    chainId: 'base',
    dexId: 'uniswap',
    pairAddress: '0xBA3F945812a83471d709BCe9C3CA699A19FB46f7',
    baseToken: {
      address: '0x532f27101965dd16442E59d40670FaF5eBB142E4',
      name: 'Brett',
      symbol: 'BRETT',
    },
    quoteToken: { symbol: 'WETH' },
    priceUsd: 0.118,
    fdv: 1170000000,
    marketCap: 1170000000,
    priceChange24h: -1.87,
    liquidityUsd: 18900000,
    volume24h: 58300000,
  },
  {
    chainId: 'solana',
    dexId: 'raydium',
    pairAddress: 'Bzc9NZfMqkXR6fz1DBph7BDf9BroyEf6pnzESP7v5iiw',
    baseToken: {
      address: '9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump',
      name: 'Fartcoin',
      symbol: 'FARTCOIN',
    },
    quoteToken: { symbol: 'SOL' },
    priceUsd: 0.875,
    fdv: 875000000,
    marketCap: 875000000,
    priceChange24h: 34.12,
    liquidityUsd: 22400000,
    volume24h: 241000000,
  },
];

interface DexScreenerPairRaw {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  baseToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  quoteToken?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
  priceUsd?: string | number;
  fdv?: number;
  marketCap?: number;
  priceChange?: {
    h1?: number;
    h24?: number;
  };
  liquidity?: {
    usd?: number;
  };
  volume?: {
    h1?: number;
    h24?: number;
  };
  txns?: {
    h1?: { buys?: number; sells?: number };
    h24?: { buys?: number; sells?: number };
  };
  boosts?: {
    active?: number;
  };
  info?: {
    imageUrl?: string;
    websites?: Array<{ label?: string; url?: string }>;
    socials?: Array<{ type?: string; url?: string }>;
  };
}

export interface TokenSocialLink {
  type: string;
  url: string;
  label?: string;
}

export interface TokenFlowSummary {
  liquidityUsd: number;
  volume1h: number;
  volume24h: number;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  priceChange1h: number;
  priceChange24h: number;
  activeBoosts: number;
  websites: TokenSocialLink[];
  socials: TokenSocialLink[];
  socialsHealth: 'strong' | 'thin' | 'none';
  socialsNote: string;
}

function mapDexScreenerPair(raw: DexScreenerPairRaw): TokenPair | null {
  if (!raw.pairAddress || !raw.baseToken?.symbol || !raw.chainId) {
    return null;
  }
  const priceUsd = Number(raw.priceUsd ?? 0);
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    return null;
  }

  const fdv = Number(raw.fdv ?? raw.marketCap ?? 0);
  const marketCap = Number(raw.marketCap ?? raw.fdv ?? 0);

  return {
    chainId: raw.chainId.toLowerCase(),
    dexId: raw.dexId ?? 'dex',
    pairAddress: raw.pairAddress,
    baseToken: {
      address: raw.baseToken.address ?? raw.pairAddress,
      name: raw.baseToken.name ?? raw.baseToken.symbol,
      symbol: raw.baseToken.symbol,
    },
    quoteToken: {
      symbol: raw.quoteToken?.symbol ?? 'USD',
      address: raw.quoteToken?.address,
      name: raw.quoteToken?.name,
    },
    priceUsd,
    fdv: Number.isFinite(fdv) ? fdv : 0,
    marketCap: Number.isFinite(marketCap) ? marketCap : 0,
    priceChange24h: Number(raw.priceChange?.h24 ?? 0) || 0,
    liquidityUsd: Number(raw.liquidity?.usd ?? 0) || 0,
    volume24h: Number(raw.volume?.h24 ?? 0) || 0,
    logoUrl: raw.info?.imageUrl,
  };
}

async function fetchJsonWithTimeout<T>(
  url: string,
  timeoutMs = 5500,
  noStore = false
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      ...(noStore ? { cache: 'no-store' as RequestCache } : {}),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function isLikelyAddress(query: string): boolean {
  const q = query.trim();
  // EVM address (0x + 40 hex chars)
  if (/^0x[a-fA-F0-9]{40}$/.test(q)) return true;
  // Solana base58 address (32–44 alphanumeric chars, no spaces)
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)) return true;
  return false;
}

function filterFallbackCoins(query: string): TokenPair[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...POPULAR_MEMECOINS];
  const matched = POPULAR_MEMECOINS.filter(
    (p) =>
      p.baseToken.symbol.toLowerCase().includes(q) ||
      p.baseToken.name.toLowerCase().includes(q) ||
      p.baseToken.address.toLowerCase() === q ||
      p.pairAddress.toLowerCase() === q
  );
  return matched.length > 0 ? matched : [...POPULAR_MEMECOINS];
}

/**
 * Search memecoins by ticker, name, or token/pair address using DexScreener,
 * with graceful fallback to the curated popular memecoin list.
 */
export async function searchMemecoins(query: string): Promise<TokenPair[]> {
  const trimmed = query.trim();
  if (!trimmed) {
    return getPopularMemecoins();
  }

  try {
    let rawPairs: DexScreenerPairRaw[] = [];

    if (isLikelyAddress(trimmed)) {
      const tokenData = await fetchJsonWithTimeout<{ pairs?: DexScreenerPairRaw[] }>(
        `${DEXSCREENER_BASE}/tokens/${encodeURIComponent(trimmed)}`
      );
      if (tokenData.pairs && tokenData.pairs.length > 0) {
        rawPairs = tokenData.pairs;
      }
    }

    if (rawPairs.length === 0) {
      const searchData = await fetchJsonWithTimeout<{ pairs?: DexScreenerPairRaw[] }>(
        `${DEXSCREENER_BASE}/search?q=${encodeURIComponent(trimmed)}`
      );
      rawPairs = searchData.pairs ?? [];
    }

    const mapped = rawPairs
      .map(mapDexScreenerPair)
      .filter((p): p is TokenPair => p !== null);

    // Deduplicate by pairAddress and sort by liquidity + volume
    const seen = new Set<string>();
    const unique: TokenPair[] = [];
    for (const pair of mapped) {
      const key = `${pair.chainId}:${pair.pairAddress.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(pair);
      }
    }

    unique.sort((a, b) => {
      const scoreA = a.liquidityUsd * 0.6 + a.volume24h * 0.4;
      const scoreB = b.liquidityUsd * 0.6 + b.volume24h * 0.4;
      return scoreB - scoreA;
    });

    if (unique.length > 0) {
      return unique.slice(0, 25);
    }
  } catch {
    // Fall through to curated fallback
  }

  return filterFallbackCoins(trimmed);
}

/**
 * Fetch live DexScreener data for the curated popular memecoins,
 * falling back instantly to bundled snapshots if offline or rate-limited.
 */
export async function getPopularMemecoins(): Promise<TokenPair[]> {
  try {
    const addresses = POPULAR_MEMECOINS.map((c) => c.baseToken.address).join(',');
    const data = await fetchJsonWithTimeout<{ pairs?: DexScreenerPairRaw[] }>(
      `${DEXSCREENER_BASE}/tokens/${addresses}`,
      4500
    );

    if (!data.pairs || data.pairs.length === 0) {
      return [...POPULAR_MEMECOINS];
    }

    // Pick highest-liquidity pair per baseToken address
    const bestByToken = new Map<string, TokenPair>();
    for (const raw of data.pairs) {
      const mapped = mapDexScreenerPair(raw);
      if (!mapped) continue;
      const key = mapped.baseToken.address.toLowerCase();
      const existing = bestByToken.get(key);
      if (!existing || mapped.liquidityUsd > existing.liquidityUsd) {
        bestByToken.set(key, mapped);
      }
    }

    return POPULAR_MEMECOINS.map((fallback) => {
      const live = bestByToken.get(fallback.baseToken.address.toLowerCase());
      if (!live) return fallback;
      return {
        ...live,
        logoUrl: live.logoUrl ?? fallback.logoUrl,
      };
    });
  } catch {
    return [...POPULAR_MEMECOINS];
  }
}

function isTweetStatusUrl(url: string): boolean {
  return /(?:twitter\.com|x\.com)\/[^/]+\/status\/\d+/i.test(url);
}

function evaluateSocialsHealth(
  websites: TokenSocialLink[],
  socials: TokenSocialLink[]
): { socialsHealth: 'strong' | 'thin' | 'none'; socialsNote: string } {
  if (websites.length === 0 && socials.length === 0) {
    return {
      socialsHealth: 'none',
      socialsNote: 'No website or social channels listed on DexScreener.',
    };
  }

  const realWebsites = websites.filter((w) => !isTweetStatusUrl(w.url));
  const nonStatusSocials = socials.filter((s) => !isTweetStatusUrl(s.url));
  const distinctTypes = new Set(
    nonStatusSocials.map((s) => s.type.toLowerCase())
  );
  const hasTelegramOrDiscord =
    distinctTypes.has('telegram') || distinctTypes.has('discord');
  const hasTwitterProfile =
    distinctTypes.has('twitter') || distinctTypes.has('x');

  if (
    realWebsites.length > 0 ||
    (hasTwitterProfile && hasTelegramOrDiscord) ||
    distinctTypes.size >= 2
  ) {
    const parts: string[] = [];
    if (realWebsites.length > 0) parts.push('website');
    if (hasTwitterProfile) parts.push('X/Twitter');
    if (hasTelegramOrDiscord) parts.push('Telegram/Discord');
    return {
      socialsHealth: 'strong',
      socialsNote: `Verified presence (${parts.join(' + ') || 'multiple channels'}).`,
    };
  }

  const allUrls = [...websites, ...socials].map((l) => l.url);
  if (allUrls.length > 0 && allUrls.every(isTweetStatusUrl)) {
    return {
      socialsHealth: 'thin',
      socialsNote:
        'Only individual X/Twitter post links — no project site or Telegram.',
    };
  }

  return {
    socialsHealth: 'thin',
    socialsNote:
      'Thin social footprint (single channel, no project website or Telegram).',
  };
}

/**
 * Fetch live DexScreener order-flow metrics (1h/24h buys, sells, volume, boosts)
 * and social links for a token pair, with graceful fallback to the pair's cached stats.
 */
export async function fetchTokenSocialsAndFlow(
  pair: TokenPair
): Promise<TokenFlowSummary> {
  const fallback: TokenFlowSummary = {
    liquidityUsd: pair.liquidityUsd || 0,
    volume1h: 0,
    volume24h: pair.volume24h || 0,
    buys1h: 0,
    sells1h: 0,
    buys24h: 0,
    sells24h: 0,
    priceChange1h: 0,
    priceChange24h: pair.priceChange24h || 0,
    activeBoosts: 0,
    websites: [],
    socials: [],
    socialsHealth: 'none',
    socialsNote: 'Live socials & flow unavailable (using cached pair metrics).',
  };

  if (!pair.baseToken?.address) {
    return fallback;
  }

  try {
    const data = await fetchJsonWithTimeout<{ pairs?: DexScreenerPairRaw[] }>(
      `${DEXSCREENER_BASE}/tokens/${encodeURIComponent(pair.baseToken.address)}`,
      5500
    );
    const allPairs = data.pairs ?? [];
    if (allPairs.length === 0) {
      return fallback;
    }

    const chainPairs = allPairs.filter(
      (p) => (p.chainId ?? '').toLowerCase() === pair.chainId.toLowerCase()
    );
    const pools = chainPairs.length > 0 ? chainPairs : allPairs;

    // Sort so matching pairAddress or highest-liquidity pool is primary
    const targetAddr = pair.pairAddress.toLowerCase();
    const sorted = [...pools].sort((a, b) => {
      const aMatch = (a.pairAddress ?? '').toLowerCase() === targetAddr ? 1 : 0;
      const bMatch = (b.pairAddress ?? '').toLowerCase() === targetAddr ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return (Number(b.liquidity?.usd ?? 0) || 0) - (Number(a.liquidity?.usd ?? 0) || 0);
    });

    const primary = sorted[0];

    let liquidityUsd = 0;
    let volume1h = 0;
    let volume24h = 0;
    let buys1h = 0;
    let sells1h = 0;
    let buys24h = 0;
    let sells24h = 0;
    let activeBoosts = 0;

    const seenWebsites = new Set<string>();
    const websites: TokenSocialLink[] = [];
    const seenSocials = new Set<string>();
    const socials: TokenSocialLink[] = [];

    for (const p of sorted) {
      liquidityUsd += Number(p.liquidity?.usd ?? 0) || 0;
      volume1h += Number(p.volume?.h1 ?? 0) || 0;
      volume24h += Number(p.volume?.h24 ?? 0) || 0;
      buys1h += Number(p.txns?.h1?.buys ?? 0) || 0;
      sells1h += Number(p.txns?.h1?.sells ?? 0) || 0;
      buys24h += Number(p.txns?.h24?.buys ?? 0) || 0;
      sells24h += Number(p.txns?.h24?.sells ?? 0) || 0;
      activeBoosts = Math.max(activeBoosts, Number(p.boosts?.active ?? 0) || 0);

      for (const w of p.info?.websites ?? []) {
        if (!w?.url) continue;
        const key = w.url.trim().toLowerCase();
        if (!seenWebsites.has(key)) {
          seenWebsites.add(key);
          websites.push({
            type: 'website',
            url: w.url.trim(),
            label: w.label || 'Website',
          });
        }
      }

      for (const s of p.info?.socials ?? []) {
        if (!s?.url) continue;
        const key = s.url.trim().toLowerCase();
        if (!seenSocials.has(key)) {
          seenSocials.add(key);
          socials.push({
            type: (s.type || 'social').toLowerCase(),
            url: s.url.trim(),
            label: s.type ? s.type.charAt(0).toUpperCase() + s.type.slice(1) : 'Social',
          });
        }
      }
    }

    const { socialsHealth, socialsNote } = evaluateSocialsHealth(websites, socials);

    return {
      liquidityUsd: liquidityUsd > 0 ? liquidityUsd : pair.liquidityUsd || 0,
      volume1h,
      volume24h: volume24h > 0 ? volume24h : pair.volume24h || 0,
      buys1h,
      sells1h,
      buys24h,
      sells24h,
      priceChange1h: Number(primary?.priceChange?.h1 ?? 0) || 0,
      priceChange24h:
        primary?.priceChange?.h24 !== undefined
          ? Number(primary.priceChange.h24) || 0
          : pair.priceChange24h || 0,
      activeBoosts,
      websites,
      socials,
      socialsHealth,
      socialsNote,
    };
  } catch {
    return fallback;
  }
}

/** Deterministic PRNG (mulberry32) so simulated charts feel stable per pair+timeframe. */
function createSeededRandom(seedStr: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate realistic, high-volatility memecoin OHLCV candles anchored to `pair.priceUsd`.
 * Produces accumulation phases, parabolic pumps, sharp pullbacks, and volume spikes.
 */
export function generateSimulatedOHLCV(
  pair: TokenPair,
  timeframe: Timeframe,
  barCount = 600
): OHLCVCandle[] {
  const tfSec = TIMEFRAME_SECONDS[timeframe];
  const nowSec = Math.floor(Date.now() / 1000);
  const latestBarTime = Math.floor(nowSec / tfSec) * tfSec;
  const startTime = latestBarTime - (barCount - 1) * tfSec;

  const rand = createSeededRandom(`${pair.pairAddress}:${timeframe}`);
  const targetClose = pair.priceUsd > 0 ? pair.priceUsd : 0.001;

  // Volatility scales subtly with timeframe
  const tfVolScale: Record<Timeframe, number> = {
    '1m': 0.014,
    '5m': 0.022,
    '15m': 0.032,
    '30m': 0.04,
    '1h': 0.048,
    '4h': 0.075,
    '1d': 0.12,
  };
  const baseVol = tfVolScale[timeframe];

  // Build normalized price path first, then anchor final close to targetClose
  const rawBars: { open: number; high: number; low: number; close: number; volume: number }[] = [];
  let price = 1.0;

  // Regime state machine: accumulation -> pump -> distribution -> pullback
  let regime: 'accum' | 'pump' | 'pullback' | 'chop' = 'accum';
  let regimeBarsLeft = 20 + Math.floor(rand() * 25);

  const avgBarVolumeUsd = Math.max(
    (pair.volume24h || 1_000_000) / Math.max(1, 86400 / tfSec),
    5000
  );

  for (let i = 0; i < barCount; i++) {
    regimeBarsLeft--;
    if (regimeBarsLeft <= 0) {
      const r = rand();
      if (regime === 'accum') {
        regime = r < 0.7 ? 'pump' : 'chop';
        regimeBarsLeft = regime === 'pump' ? 12 + Math.floor(rand() * 22) : 15 + Math.floor(rand() * 20);
      } else if (regime === 'pump') {
        regime = r < 0.75 ? 'pullback' : 'chop';
        regimeBarsLeft = 10 + Math.floor(rand() * 18);
      } else if (regime === 'pullback') {
        regime = r < 0.55 ? 'accum' : 'pump';
        regimeBarsLeft = 14 + Math.floor(rand() * 24);
      } else {
        regime = r < 0.5 ? 'pump' : 'accum';
        regimeBarsLeft = 14 + Math.floor(rand() * 22);
      }
    }

    let drift = 0;
    let volMult = 1.0;
    let volSpike = 1.0;

    if (regime === 'accum') {
      drift = 0.001;
      volMult = 0.65;
      volSpike = 0.65;
    } else if (regime === 'pump') {
      drift = baseVol * 0.42;
      volMult = 1.45;
      volSpike = 2.1;
    } else if (regime === 'pullback') {
      drift = -baseVol * 0.32;
      volMult = 1.25;
      volSpike = 1.5;
    } else {
      drift = 0;
      volMult = 0.95;
      volSpike = 0.9;
    }

    // Approximate normal distribution via Box-Muller-lite (sum of 3 uniforms)
    const gaussian = (rand() + rand() + rand() - 1.5) * 1.15;
    const isBreakoutBar = rand() < 0.055;
    const breakoutKick = isBreakoutBar ? (rand() < 0.6 ? 1 : -1) * baseVol * 2.2 : 0;

    const pctChange = drift + gaussian * baseVol * volMult + breakoutKick;
    const open = price;
    const close = Math.max(open * (1 + pctChange), 0.05);

    const wickUp = Math.abs(rand() * baseVol * volMult * (isBreakoutBar ? 1.8 : 0.9));
    const wickDown = Math.abs(rand() * baseVol * volMult * (isBreakoutBar ? 1.5 : 0.85));

    const high = Math.max(open, close) * (1 + wickUp);
    const low = Math.max(Math.min(open, close) * (1 - wickDown), 0.02);

    const bodyRatio = Math.abs(close - open) / Math.max(open, 1e-9);
    const barVol =
      avgBarVolumeUsd *
      volSpike *
      (0.45 + rand() * 1.1 + (bodyRatio / baseVol) * 0.9) *
      (isBreakoutBar ? 2.6 : 1.0);

    rawBars.push({ open, high, low, close, volume: barVol });
    price = close;
  }

  const finalRawClose = rawBars[rawBars.length - 1]?.close || 1;
  const scale = targetClose / finalRawClose;

  return rawBars.map((b, idx) => ({
    time: startTime + idx * tfSec,
    open: b.open * scale,
    high: b.high * scale,
    low: b.low * scale,
    close: b.close * scale,
    volume: Number(b.volume.toFixed(2)),
  }));
}

function getGeckoTimeframeParams(timeframe: Timeframe): {
  tfPath: string;
  aggregate: number;
  resampleSeconds?: number;
} {
  switch (timeframe) {
    case '1m':
      return { tfPath: 'minute', aggregate: 1 };
    case '5m':
      return { tfPath: 'minute', aggregate: 5 };
    case '15m':
      return { tfPath: 'minute', aggregate: 15 };
    case '30m':
      // GeckoTerminal /ohlcv/minute only supports aggregate=1|5|15; resample 15m -> 30m
      return { tfPath: 'minute', aggregate: 15, resampleSeconds: 1800 };
    case '1h':
      return { tfPath: 'hour', aggregate: 1 };
    case '4h':
      return { tfPath: 'hour', aggregate: 4 };
    case '1d':
      return { tfPath: 'day', aggregate: 1 };
  }
}

/**
 * Resample ascending OHLCV candles into larger fixed-size buckets (in seconds).
 * Used to construct exact 30m candles (1800s) from GeckoTerminal's 15m feed.
 */
export function resampleOHLCV(
  candles: OHLCVCandle[],
  bucketSeconds: number
): OHLCVCandle[] {
  if (!candles.length || !Number.isFinite(bucketSeconds) || bucketSeconds <= 0) {
    return [];
  }
  const buckets = new Map<number, OHLCVCandle>();
  for (const c of candles) {
    const bucketTime = Math.floor(c.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

interface GeckoOHLCVResponse {
  data?: {
    attributes?: {
      ohlcv_list?: [number, number, number, number, number, number][];
    };
  };
}

function parseGeckoOHLCVList(
  rawList: [number, number, number, number, number, number][] | undefined,
  beforeTimestamp?: number
): OHLCVCandle[] {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return [];
  }
  const byTime = new Map<number, OHLCVCandle>();
  for (const item of rawList) {
    if (!Array.isArray(item) || item.length < 6) continue;
    const [time, open, high, low, close, volume] = item.map(Number);
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      continue;
    }
    if (beforeTimestamp !== undefined && time >= beforeTimestamp) {
      continue;
    }
    byTime.set(time, {
      time,
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
    });
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

/**
 * Fetch OHLCV candlesticks for a memecoin pair from GeckoTerminal (up to 1000 bars).
 * Automatically falls back to realistic simulated memecoin candles (600 bars) when the API
 * fails, rate-limits, or returns insufficient data, flagging `isSimulated: true`.
 */
export async function fetchOHLCV(
  pair: TokenPair,
  timeframe: Timeframe
): Promise<OHLCVFetchResult> {
  const cacheKey = `${pair.chainId.toLowerCase()}:${pair.pairAddress.toLowerCase()}:${timeframe}`;
  const cached = ohlcvCache.get(cacheKey);
  if (cached && Date.now() - cached.at < OHLCV_CACHE_TTL_MS) {
    return cached.result;
  }
  const pending = ohlcvInFlight.get(cacheKey);
  if (pending) return pending;

  const task = fetchOHLCVUncached(pair, timeframe)
    .then((result) => {
      if (!result.isSimulated) {
        ohlcvCache.set(cacheKey, { at: Date.now(), result });
      }
      return result;
    })
    .finally(() => {
      ohlcvInFlight.delete(cacheKey);
    });
  ohlcvInFlight.set(cacheKey, task);
  return task;
}

const OHLCV_CACHE_TTL_MS = 15_000;
const ohlcvCache = new Map<string, { at: number; result: OHLCVFetchResult }>();
const ohlcvInFlight = new Map<string, Promise<OHLCVFetchResult>>();

/** Clear the short-lived OHLCV request cache (primarily for tests or forced refresh). */
export function clearOhlcvCache(): void {
  ohlcvCache.clear();
  ohlcvInFlight.clear();
}

function isRetryableHttpError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /^HTTP (429|5\d\d)/.test(msg);
}

async function fetchOHLCVUncached(
  pair: TokenPair,
  timeframe: Timeframe
): Promise<OHLCVFetchResult> {
  const network = GECKO_NETWORK_MAP[pair.chainId.toLowerCase()];

  if (network && pair.pairAddress) {
    const { tfPath, aggregate, resampleSeconds } = getGeckoTimeframeParams(timeframe);
    const url = `${GECKOTERMINAL_BASE}/networks/${network}/pools/${encodeURIComponent(
      pair.pairAddress
    )}/ohlcv/${tfPath}?aggregate=${aggregate}&limit=1000&currency=usd`;

    // Retry rate-limits / transient 5xx with short backoff before ever falling back to
    // simulated candles (a simulated chart on a real token looks "all over the place").
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const json = await fetchJsonWithTimeout<GeckoOHLCVResponse>(url, 8000, true);
        const parsed = parseGeckoOHLCVList(json.data?.attributes?.ohlcv_list);
        const candles = resampleSeconds
          ? resampleOHLCV(parsed, resampleSeconds)
          : parsed;

        if (candles.length >= 10) {
          return {
            candles,
            isSimulated: false,
            source: 'geckoterminal',
          };
        }
        break;
      } catch (err) {
        if (attempt < 2 && isRetryableHttpError(err)) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        break;
      }
    }
  }

  return {
    candles: generateSimulatedOHLCV(pair, timeframe, 600),
    isSimulated: true,
    source: 'simulated',
  };
}

/**
 * Fetch older historical OHLCV candlesticks strictly before `beforeTimestamp` (unix seconds)
 * from GeckoTerminal for infinite scroll-left history loading.
 */
export async function fetchOlderOHLCV(
  pair: TokenPair,
  timeframe: Timeframe,
  beforeTimestamp: number
): Promise<{ candles: OHLCVCandle[]; hasMore: boolean }> {
  const network = GECKO_NETWORK_MAP[pair.chainId.toLowerCase()];
  if (
    !network ||
    !pair.pairAddress ||
    !Number.isFinite(beforeTimestamp) ||
    beforeTimestamp <= 0
  ) {
    return { candles: [], hasMore: false };
  }

  try {
    const { tfPath, aggregate, resampleSeconds } = getGeckoTimeframeParams(timeframe);
    const url = `${GECKOTERMINAL_BASE}/networks/${network}/pools/${encodeURIComponent(
      pair.pairAddress
    )}/ohlcv/${tfPath}?aggregate=${aggregate}&limit=1000&before_timestamp=${Math.floor(
      beforeTimestamp
    )}&currency=usd`;

    const json = await fetchJsonWithTimeout<GeckoOHLCVResponse>(url, 8000);
    const parsed = parseGeckoOHLCVList(
      json.data?.attributes?.ohlcv_list,
      beforeTimestamp
    );
    const candles = resampleSeconds
      ? resampleOHLCV(parsed, resampleSeconds).filter(
          (c) => c.time < beforeTimestamp
        )
      : parsed;

    return {
      candles,
      hasMore: candles.length >= 20,
    };
  } catch {
    return { candles: [], hasMore: false };
  }
}

/**
 * Scale OHLCV candle prices to implied Market Cap ($) using the pair's marketCap/FDV ratio.
 * Volume remains unchanged (already denominated in USD).
 */
export function scaleCandlesToMarketCap(
  candles: OHLCVCandle[],
  pair: TokenPair
): OHLCVCandle[] {
  const refCap = pair.marketCap > 0 ? pair.marketCap : pair.fdv;
  if (!refCap || pair.priceUsd <= 0) {
    return candles;
  }
  const impliedSupply = refCap / pair.priceUsd;
  if (!Number.isFinite(impliedSupply) || impliedSupply <= 0) {
    return candles;
  }

  return candles.map((c) => ({
    time: c.time,
    open: c.open * impliedSupply,
    high: c.high * impliedSupply,
    low: c.low * impliedSupply,
    close: c.close * impliedSupply,
    volume: c.volume,
  }));
}

export interface LiveTickSubscriptionOptions {
  pair: TokenPair;
  timeframe: Timeframe;
  lastCandle: OHLCVCandle;
  isSimulated: boolean;
  onTick: (updatedCandle: OHLCVCandle, isNewBar: boolean) => void;
  onBarRollover?: (bucketTime: number) => void;
  intervalMs?: number;
}

/**
 * Subscribe to live candle updates. Polls DexScreener for the latest pair price
 * with `cache: 'no-store'` every `intervalMs` (default 1750ms) when in live mode
 * (firing an immediate first sync so the chart catches up to live DEX trades right away),
 * or generates smooth realistic ticks when in simulated mode.
 *
 * Returns an unsubscribe cleanup function.
 */
export function subscribeLiveTick(options: LiveTickSubscriptionOptions): () => void {
  const {
    pair,
    timeframe,
    isSimulated,
    onTick,
    onBarRollover,
    intervalMs = 1750,
  } = options;

  let currentCandle: OHLCVCandle = {
    time: options.lastCandle.time,
    open: options.lastCandle.open,
    high: Math.max(
      options.lastCandle.open,
      options.lastCandle.high,
      options.lastCandle.close
    ),
    low: Math.min(
      options.lastCandle.open,
      options.lastCandle.low,
      options.lastCandle.close
    ),
    close: options.lastCandle.close,
    volume: Number.isFinite(options.lastCandle.volume)
      ? Math.max(options.lastCandle.volume, 0)
      : 0,
  };
  let stopped = false;
  let inFlight = false;
  // Out-of-band prices (glitchy DexScreener quotes) must be confirmed by a 2nd consecutive
  // poll before they are allowed to stretch the candle (prevents giant fake wicks).
  let pendingOutlier: number | null = null;
  const tfSec = TIMEFRAME_SECONDS[timeframe];

  const applyPrice = (nextPrice: number, extraVol: number) => {
    if (stopped || !Number.isFinite(nextPrice) || nextPrice <= 0) return;
    if (!Number.isFinite(currentCandle.close) || currentCandle.close <= 0) return;

    // Guard against bogus API outlier prices: a single-tick move beyond +60% / -40% must be
    // confirmed by a second consecutive poll agreeing within 3% before it is accepted.
    const ratio = nextPrice / currentCandle.close;
    if (!Number.isFinite(ratio) || ratio > 50 || ratio < 0.02) return;
    if (!isSimulated && (ratio > 1.6 || ratio < 0.6)) {
      if (
        pendingOutlier !== null &&
        Math.abs(nextPrice - pendingOutlier) / pendingOutlier <= 0.03
      ) {
        pendingOutlier = null; // confirmed -> fall through and accept
      } else {
        pendingOutlier = nextPrice;
        return;
      }
    } else {
      pendingOutlier = null;
    }

    const safeExtraVol = Number.isFinite(extraVol) && extraVol > 0 ? extraVol : 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const bucketTime = Math.floor(nowSec / tfSec) * tfSec;
    // Guarantee monotonic timestamps: never emit a candle older than currentCandle.time
    const targetTime = Math.max(bucketTime, currentCandle.time);

    if (targetTime > currentCandle.time) {
      const open = currentCandle.close;
      const newCandle: OHLCVCandle = {
        time: targetTime,
        open,
        high: Math.max(open, nextPrice),
        low: Math.min(open, nextPrice),
        close: nextPrice,
        volume: safeExtraVol,
      };
      currentCandle = newCandle;
      onTick({ ...newCandle }, true);
      if (!isSimulated && onBarRollover) {
        onBarRollover(targetTime);
      }
    } else {
      // Skip no-op intra-bar updates when neither price nor volume changed
      if (nextPrice === currentCandle.close && safeExtraVol === 0) {
        return;
      }
      const open = currentCandle.open;
      const high = Math.max(open, currentCandle.high, nextPrice);
      const low = Math.min(open, currentCandle.low, nextPrice);
      currentCandle = {
        time: currentCandle.time,
        open,
        high,
        low,
        close: nextPrice,
        volume: currentCandle.volume + safeExtraVol,
      };
      onTick({ ...currentCandle }, false);
    }
  };

  const simulateNextTick = () => {
    const deltaPct = (Math.random() - 0.495) * 0.008;
    const nextPrice = Math.max(currentCandle.close * (1 + deltaPct), 1e-12);
    const extraVol = Math.max(currentCandle.volume * 0.015 * Math.random(), 250);
    applyPrice(nextPrice, extraVol);
  };

  const poll = async () => {
    if (stopped || inFlight) return;

    if (isSimulated) {
      simulateNextTick();
      return;
    }

    inFlight = true;
    try {
      const data = await fetchJsonWithTimeout<{
        pair?: DexScreenerPairRaw;
        pairs?: DexScreenerPairRaw[];
      }>(
        `${DEXSCREENER_BASE}/pairs/${encodeURIComponent(
          pair.chainId
        )}/${encodeURIComponent(pair.pairAddress)}`,
        3000,
        true
      );
      const targetAddr = pair.pairAddress.toLowerCase();
      const raw =
        (data.pair &&
        data.pair.pairAddress?.toLowerCase() === targetAddr
          ? data.pair
          : undefined) ??
        data.pairs?.find((p) => p.pairAddress?.toLowerCase() === targetAddr) ??
        data.pair ??
        data.pairs?.[0];

      const livePrice = Number(raw?.priceUsd ?? 0);
      if (Number.isFinite(livePrice) && livePrice > 0) {
        // Never fabricate volume from price polls: keep the real GeckoTerminal bar volume.
        applyPrice(livePrice, 0);
      }
    } catch {
      // Skip tick cleanly on transient network errors in live mode (avoid fabricating jitter)
    } finally {
      inFlight = false;
    }
  };

  const timerId = setInterval(() => {
    void poll();
  }, intervalMs);

  // In live mode, trigger a fast initial sync right after the current microtask
  // so the last GeckoTerminal candle immediately snaps to live DexScreener price.
  const initialSyncId = !isSimulated
    ? setTimeout(() => {
        void poll();
      }, 150)
    : null;

  return () => {
    stopped = true;
    clearInterval(timerId);
    if (initialSyncId !== null) clearTimeout(initialSyncId);
  };
}
