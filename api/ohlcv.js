// Same-origin OHLCV proxy for the deployed site.
// Primary upstream is GeckoTerminal; when GeckoTerminal is rate-limited or
// missing a pool we fall back to DexScreener's own chart bars (same DEX prices
// the rest of the app uses). Vercel caches successful responses at the edge so
// popular pool/timeframe lookups are shared across visitors.

const GECKO_BASE = 'https://api.geckoterminal.com/api/v2';
const DEXSCREENER_PAIRS_BASE = 'https://api.dexscreener.com/latest/dex/pairs';
const DEXSCREENER_BARS_BASE = 'https://io.dexscreener.com/dex/chart/amm/v3';

const ALLOWED_AGGREGATES = {
  minute: new Set(['1', '5', '15']),
  hour: new Set(['1', '4', '12']),
  day: new Set(['1']),
};

// GeckoTerminal network slug -> DexScreener chainId.
const DEX_CHAIN_BY_NETWORK = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  solana: 'solana',
  base: 'base',
  bsc: 'bsc',
  arbitrum: 'arbitrum',
  polygon_pos: 'polygon',
  polygon: 'polygon',
  avax: 'avalanche',
  avalanche: 'avalanche',
  optimism: 'optimism',
  'sui-network': 'sui',
  sui: 'sui',
  ton: 'ton',
};

// Gecko (kind, aggregate) -> DexScreener bars resolution.
const DEX_RESOLUTION = {
  'minute:1': { res: '1' },
  'minute:5': { res: '5' },
  'minute:15': { res: '15' },
  'hour:1': { res: '60' },
  'hour:4': { res: '240' },
  'hour:12': { res: '720' },
  // DexScreener's bar endpoint tops out at 12h bars; aggregate pairs into 1d.
  'day:1': { res: '720', resampleSeconds: 86400 },
};

const CACHE_CONTROL =
  'public, max-age=60, s-maxage=300, stale-while-revalidate=1800, stale-if-error=86400';
const MEMORY_FRESH_MS = 120_000;
const MEMORY_STALE_MS = 30 * 60_000;
const PAIR_META_TTL_MS = 10 * 60_000;
const MAX_CACHE_ENTRIES = 120;

const NETWORK_RE = /^[a-z0-9_-]{2,32}$/;
const POOL_RE = /^[A-Za-z0-9:_+=.%-]{8,180}$/;

const responseCache = new Map();
const pairMetaCache = new Map();

const BROWSER_HEADERS = {
  Accept: '*/*',
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Origin: 'https://dexscreener.com',
  Referer: 'https://dexscreener.com/',
};

function send(res, status, payload, cacheControl, source) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  if (source) res.setHeader('X-OHLCV-Source', source);
  res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
}

function remember(key, body) {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  responseCache.set(key, { at: Date.now(), body });
}

async function fetchWithTimeout(url, { timeoutMs, headers }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal, headers });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGeckoOhlcv(upstreamUrl) {
  try {
    const upstreamRes = await fetchWithTimeout(upstreamUrl, {
      timeoutMs: 2500,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MemePineChart/1.0',
      },
    });
    const body = await upstreamRes.text();
    if (!upstreamRes.ok) {
      return {
        ok: false,
        status: upstreamRes.status === 404 ? 404 : upstreamRes.status === 429 ? 503 : 502,
        error: `gecko_http_${upstreamRes.status}`,
      };
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      return { ok: false, status: 502, error: 'gecko_invalid_json' };
    }
    const list = parsed?.data?.attributes?.ohlcv_list;
    if (!Array.isArray(list) || list.length === 0) {
      return { ok: false, status: 404, error: 'gecko_empty' };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, status: 504, error: 'upstream_timeout' };
  }
}

class BinaryReader {
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }

  readVarint() {
    let result = 0;
    let shift = 0;
    while (true) {
      if (this.offset >= this.bytes.length) {
        throw new Error('unexpected_eof');
      }
      const byte = this.bytes[this.offset++];
      result |= (byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return result >>> 0;
      shift += 7;
      if (shift > 35) throw new Error('varint_overflow');
    }
  }

  readZigZag() {
    const value = this.readVarint();
    return (value >>> 1) ^ -(value & 1);
  }

  readDouble() {
    if (this.offset + 8 > this.bytes.length) throw new Error('unexpected_eof');
    const value = this.view.getFloat64(this.offset, true);
    this.offset += 8;
    return value;
  }

  readString() {
    const length = this.readZigZag();
    if (length < 0 || this.offset + length > this.bytes.length) {
      throw new Error('bad_string_length');
    }
    const value = new TextDecoder().decode(
      this.bytes.subarray(this.offset, this.offset + length)
    );
    this.offset += length;
    return value;
  }

  readNullableString() {
    const branch = this.readZigZag();
    if (branch === 0) return null;
    if (branch === 1) return this.readString();
    throw new Error('bad_union_branch');
  }
}

/**
 * Decode DexScreener's site-Avro BarsResponse binary into numeric USD candles.
 * Schema: { schemaVersion: string, bars: union[null, Bar[]] }
 */
export function decodeDexScreenerBars(input) {
  const bytes =
    input instanceof Uint8Array
      ? input
      : input instanceof ArrayBuffer
        ? new Uint8Array(input)
        : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  const reader = new BinaryReader(bytes);
  reader.readString(); // schemaVersion, currently "1.0.0"
  const barsBranch = reader.readZigZag();
  if (barsBranch === 0) return [];
  if (barsBranch !== 1) throw new Error('bad_bars_union');
  const count = reader.readZigZag();
  if (count <= 0) return [];

  const bars = [];
  for (let i = 0; i < count; i++) {
    const timestamp = reader.readDouble();
    reader.readString(); // openNative
    const openUsd = reader.readNullableString();
    reader.readString(); // highNative
    const highUsd = reader.readNullableString();
    reader.readString(); // lowNative
    const lowUsd = reader.readNullableString();
    reader.readString(); // closeNative
    const closeUsd = reader.readNullableString();
    const volumeUsd = reader.readNullableString();
    reader.readDouble(); // minBlockNumber
    reader.readDouble(); // maxBlockNumber

    const open = Number.parseFloat(openUsd ?? '');
    const high = Number.parseFloat(highUsd ?? '');
    const low = Number.parseFloat(lowUsd ?? '');
    const close = Number.parseFloat(closeUsd ?? '');
    if (
      !Number.isFinite(timestamp) ||
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      close <= 0
    ) {
      continue;
    }
    const volume = Number.parseFloat(volumeUsd ?? '0');
    const timestampMs = timestamp > 1e12 ? timestamp : timestamp * 1000;
    bars.push({
      time: Math.floor(timestampMs / 1000),
      open,
      high: Math.max(high, open, close),
      low: Math.min(low, open, close),
      close,
      volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
    });
  }
  return bars.sort((a, b) => a.time - b.time);
}

export function resampleCandles(candles, bucketSeconds) {
  if (!candles.length || !Number.isFinite(bucketSeconds) || bucketSeconds <= 0) {
    return [];
  }
  const buckets = new Map();
  for (const candle of candles) {
    const bucketTime = Math.floor(candle.time / bucketSeconds) * bucketSeconds;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: candle.open,
        high: candle.high,
        low: candle.low,
        close: candle.close,
        volume: candle.volume,
      });
    } else {
      existing.high = Math.max(existing.high, candle.high);
      existing.low = Math.min(existing.low, candle.low);
      existing.close = candle.close;
      existing.volume += candle.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

function ammIdCandidates(chainId, pair) {
  const explicit =
    pair?.type?.value?.a ?? pair?.type?.value?.ammId ?? pair?.ammId ?? null;
  if (typeof explicit === 'string' && explicit.trim()) {
    return [explicit.trim().toLowerCase()];
  }
  const dex = String(pair?.dexId ?? '').toLowerCase();
  const labels = (Array.isArray(pair?.labels) ? pair.labels : []).map((l) =>
    String(l).toLowerCase()
  );

  if (chainId === 'solana') {
    if (dex === 'pumpswap') return ['pumpfundex', 'pumpfun'];
    if (dex === 'pumpfun') return ['pumpfun', 'pumpfundex'];
    if (dex === 'metadao') return ['metadao'];
    if (dex === 'meteora') {
      return labels.includes('dyn2') ? ['meteora', 'solamm'] : ['solamm', 'meteora'];
    }
    if (
      [
        'raydium',
        'orca',
        'fluxbeam',
        'lifinity',
        'phoenix',
        'openbook',
        'whirlpools',
      ].includes(dex)
    ) {
      return ['solamm', 'meteora'];
    }
    return ['solamm', dex].filter(Boolean);
  }

  if (dex === 'uniswap') {
    return labels.includes('v4') ? ['uniswapv4', 'uniswap'] : ['uniswap'];
  }
  if (dex === 'sushiswap') return ['uniswap', 'sushiswap'];
  if (dex === 'pancakeswap') {
    return labels.includes('v3') ? ['pcsv3', 'pcs'] : ['pcs', 'pcsv2', 'pcsv3'];
  }
  if (dex === 'aerodrome') return ['velov2', 'uniswap', 'aerodrome'];
  if (dex === 'velodrome') return ['velov2', 'uniswap', 'velodrome'];
  if (dex === 'baseswap') return ['uniswap', 'baseswap'];
  return [dex, 'uniswap'].filter(Boolean);
}

async function getDexPairMeta(chainId, pairAddress) {
  const key = `${chainId}:${pairAddress.toLowerCase()}`;
  const cached = pairMetaCache.get(key);
  if (cached && Date.now() - cached.at < PAIR_META_TTL_MS) {
    return cached.pair;
  }
  try {
    const res = await fetchWithTimeout(
      `${DEXSCREENER_PAIRS_BASE}/${encodeURIComponent(chainId)}/${encodeURIComponent(
        pairAddress
      )}`,
      {
        timeoutMs: 1800,
        headers: { Accept: 'application/json' },
      }
    );
    if (!res.ok) return cached?.pair ?? null;
    const data = await res.json();
    const rows = Array.isArray(data?.pairs)
      ? data.pairs
      : data?.pair
        ? [data.pair]
        : [];
    if (rows.length === 0) return cached?.pair ?? null;
    const match =
      rows.find(
        (row) =>
          String(row?.pairAddress ?? '').toLowerCase() ===
          pairAddress.toLowerCase()
      ) ?? rows[0];
    const pair = {
      pairAddress: match?.pairAddress ?? pairAddress,
      dexId: match?.dexId,
      labels: match?.labels,
      quoteAddress: match?.quoteToken?.address,
      type: match?.type,
    };
    if (!pair.quoteAddress) return cached?.pair ?? null;
    if (pairMetaCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = pairMetaCache.keys().next().value;
      if (oldest !== undefined) pairMetaCache.delete(oldest);
    }
    pairMetaCache.set(key, { at: Date.now(), pair });
    return pair;
  } catch {
    return cached?.pair ?? null;
  }
}

async function fetchDexScreenerOhlcv({
  network,
  pairAddress,
  kind,
  aggregate,
  limit,
  beforeTimestamp,
}) {
  const chainId = DEX_CHAIN_BY_NETWORK[network];
  const resolution = DEX_RESOLUTION[`${kind}:${aggregate}`];
  if (!chainId || !resolution) return null;
  const pair = await getDexPairMeta(chainId, pairAddress);
  if (!pair || !pair.quoteAddress) return null;

  // DexScreener caps count-back at 999 bars.
  const countBack = Math.max(1, Math.min(999, limit));
  const candidates = ammIdCandidates(chainId, pair);
  for (const ammId of candidates) {
    const barsUrl =
      `${DEXSCREENER_BARS_BASE}/${encodeURIComponent(ammId)}/bars/` +
      `${encodeURIComponent(chainId)}/${encodeURIComponent(pair.pairAddress)}` +
      `?res=${resolution.res}&cb=${countBack}&q=${encodeURIComponent(pair.quoteAddress)}`;
    try {
      const res = await fetchWithTimeout(barsUrl, {
        timeoutMs: 1800,
        headers: BROWSER_HEADERS,
      });
      if (res.status === 403 || res.status === 429 || res.status >= 500) {
        return null;
      }
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bars;
      try {
        bars = decodeDexScreenerBars(bytes);
      } catch {
        continue;
      }
      if (bars.length === 0) continue;

      if (resolution.resampleSeconds) {
        bars = resampleCandles(bars, resolution.resampleSeconds);
      }
      if (Number.isFinite(beforeTimestamp) && beforeTimestamp > 0) {
        bars = bars.filter((candle) => candle.time < beforeTimestamp);
      }
      if (bars.length === 0) return null;
      return JSON.stringify({
        data: {
          attributes: {
            ohlcv_list: bars.map((candle) => [
              candle.time,
              candle.open,
              candle.high,
              candle.low,
              candle.close,
              candle.volume,
            ]),
          },
        },
      });
    } catch {
      return null;
    }
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return send(res, 405, { error: 'method_not_allowed' }, 'no-store');
  }

  let params;
  try {
    params = new URL(req.url, 'http://localhost').searchParams;
  } catch {
    return send(res, 400, { error: 'bad_request' }, 'no-store');
  }

  const network = params.get('network') || '';
  const pairAddress = params.get('pool') || '';
  const kind = params.get('kind') || '';
  const aggregate = params.get('aggregate') || '';
  const limitRaw = params.get('limit') || '1000';
  const beforeRaw = params.get('before');

  if (
    !NETWORK_RE.test(network) ||
    !POOL_RE.test(pairAddress) ||
    pairAddress.includes('..') ||
    !ALLOWED_AGGREGATES[kind]?.has(aggregate) ||
    !/^\d{1,4}$/.test(limitRaw)
  ) {
    return send(res, 400, { error: 'invalid_params' }, 'no-store');
  }

  const limit = Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    return send(res, 400, { error: 'invalid_limit' }, 'no-store');
  }

  let beforeTimestamp;
  if (beforeRaw !== null && beforeRaw !== '') {
    if (!/^\d{1,12}$/.test(beforeRaw)) {
      return send(res, 400, { error: 'invalid_before' }, 'no-store');
    }
    beforeTimestamp = Number(beforeRaw);
  }

  const cacheKey = `${network}|${pairAddress}|${kind}|${aggregate}|${limit}|${
    beforeRaw ?? ''
  }`;
  const cached = responseCache.get(cacheKey);
  if (cached && Date.now() - cached.at < MEMORY_FRESH_MS) {
    return send(res, 200, cached.body, CACHE_CONTROL, 'memory');
  }

  const upstream = new URL(
    `${GECKO_BASE}/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(
      pairAddress
    )}/ohlcv/${kind}`
  );
  upstream.searchParams.set('aggregate', aggregate);
  upstream.searchParams.set('limit', String(limit));
  upstream.searchParams.set('currency', 'usd');
  if (beforeTimestamp !== undefined) {
    upstream.searchParams.set('before_timestamp', String(beforeTimestamp));
  }

  const gecko = await fetchGeckoOhlcv(upstream.toString());
  if (gecko.ok) {
    remember(cacheKey, gecko.body);
    return send(res, 200, gecko.body, CACHE_CONTROL, 'geckoterminal');
  }

  // GeckoTerminal rate-limited / missing this pool -> use DexScreener bars.
  const dexBody = await fetchDexScreenerOhlcv({
    network,
    pairAddress,
    kind,
    aggregate,
    limit,
    beforeTimestamp,
  });
  if (dexBody) {
    remember(cacheKey, dexBody);
    return send(res, 200, dexBody, CACHE_CONTROL, 'dexscreener');
  }

  // Last resort: serve this warm instance's recent successful response.
  if (cached && Date.now() - cached.at < MEMORY_STALE_MS) {
    return send(
      res,
      200,
      cached.body,
      'public, max-age=30, s-maxage=60, stale-while-revalidate=600',
      'memory-stale'
    );
  }

  return send(
    res,
    gecko.status === 404 ? 404 : 503,
    { error: gecko.error || 'upstream_unavailable' },
    'no-store'
  );
}
