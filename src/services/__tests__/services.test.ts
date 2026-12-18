import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  POPULAR_MEMECOINS,
  generateSimulatedOHLCV,
  scaleCandlesToMarketCap,
  fetchOHLCV,
  fetchOlderOHLCV,
  getPopularMemecoins,
  fetchTokenSocialsAndFlow,
  resampleOHLCV,
  subscribeLiveTick,
  clearOhlcvCache,
  TIMEFRAME_SECONDS,
} from '../marketData';
import {
  generateTradeBrief,
  computeAttentionVelocity,
  getResearchLinks,
} from '../tradeBrief';
import { fetchRugCheck, clearRugCheckCache } from '../rugCheck';
import { estimateLiquiditySlippagePct, runTokenBacktest, runWalkForwardAutoTune } from '../backtester';
import { recalculateTradePlan, buildAutoTradePlan } from '../tradePlanner';
import { computeMtfConfluence, clearMtfConfluenceCache } from '../mtfConfluence';
import {
  loadUserIndicators,
  saveUserIndicator,
  deleteUserIndicator,
  loadActiveIndicators,
  saveActiveIndicators,
  loadWatchlist,
  toggleWatchlistPair,
  isPairInWatchlist,
  loadRecentTokens,
  recordRecentToken,
  removeRecentToken,
  clearRecentTokens,
  loadSettings,
  saveSettings,
} from '../storage';
import type { TokenPair } from '../../types/chart';
import type { SavedIndicator } from '../../types/pine';

describe('marketData', () => {
  it('provides curated popular memecoins including PEPE, WIF, BONK, FARTCOIN', () => {
    const symbols = POPULAR_MEMECOINS.map((p) => p.baseToken.symbol);
    expect(symbols).toContain('PEPE');
    expect(symbols).toContain('WIF');
    expect(symbols).toContain('BONK');
    expect(symbols).toContain('FARTCOIN');
    expect(POPULAR_MEMECOINS.length).toBeGreaterThanOrEqual(9);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates 600 realistic OHLCV candles by default anchored to pair.priceUsd', () => {
    const pepe = POPULAR_MEMECOINS[0];
    const candles = generateSimulatedOHLCV(pepe, '15m');
    expect(candles).toHaveLength(600);

    for (let i = 0; i < candles.length; i++) {
      const c = candles[i];
      expect(c.high).toBeGreaterThanOrEqual(Math.max(c.open, c.close));
      expect(c.low).toBeLessThanOrEqual(Math.min(c.open, c.close));
      expect(c.low).toBeGreaterThan(0);
      expect(c.volume).toBeGreaterThan(0);
      if (i > 0) {
        expect(c.time - candles[i - 1].time).toBe(TIMEFRAME_SECONDS['15m']);
      }
    }

    const last = candles[candles.length - 1];
    expect(last.close).toBeCloseTo(pepe.priceUsd, 10);
  });

  it('fetchOlderOHLCV filters strictly before beforeTimestamp, deduplicates, sorts ascending, and sets hasMore', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    const beforeTs = 1700000000;
    // Build 25 rows descending + 1 row >= beforeTs + 1 duplicate
    const rows: [number, number, number, number, number, number][] = [
      [beforeTs, 1, 1.1, 0.9, 1.05, 100],
      [beforeTs + 300, 1, 1.1, 0.9, 1.05, 100],
    ];
    for (let i = 1; i <= 25; i++) {
      rows.push([beforeTs - i * 300, 1, 1.2, 0.8, 1.1, 500]);
    }
    // Duplicate of first older bar
    rows.push([beforeTs - 300, 1, 1.2, 0.8, 1.1, 500]);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
    } as Response);

    const res = await fetchOlderOHLCV(pepe, '5m', beforeTs);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain('limit=1000');
    expect(calledUrl).toContain(`before_timestamp=${beforeTs}`);
    expect(res.candles).toHaveLength(25);
    expect(res.hasMore).toBe(true);
    expect(res.candles[0].time).toBe(beforeTs - 25 * 300);
    expect(res.candles[res.candles.length - 1].time).toBe(beforeTs - 300);
    expect(res.candles.every((c) => c.time < beforeTs)).toBe(true);
  });

  it('fetchOlderOHLCV returns empty and hasMore=false on fetch error', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('network down'));

    const res = await fetchOlderOHLCV(pepe, '15m', 1700000000);
    expect(res).toEqual({ candles: [], hasMore: false });
  });

  it('supports 30m timeframe with 1800s buckets and resamples 15m GeckoTerminal candles into exact 30m OHLCV bars', async () => {
    expect(TIMEFRAME_SECONDS['30m']).toBe(1800);

    const baseTs = 1700001000 - (1700001000 % 1800); // exact 30m boundary
    const resampled = resampleOHLCV(
      [
        { time: baseTs, open: 10, high: 12, low: 9, close: 11, volume: 100 },
        { time: baseTs + 900, open: 11, high: 15, low: 10.5, close: 14, volume: 250 },
        { time: baseTs + 1800, open: 14, high: 16, low: 13, close: 13.5, volume: 80 },
        { time: baseTs + 2700, open: 13.5, high: 14, low: 11.5, close: 12, volume: 120 },
      ],
      1800
    );

    expect(resampled).toEqual([
      { time: baseTs, open: 10, high: 15, low: 9, close: 14, volume: 350 },
      { time: baseTs + 1800, open: 14, high: 16, low: 11.5, close: 12, volume: 200 },
    ]);

    // Verify fetchOHLCV('30m') calls minute?aggregate=15&limit=1000 and resamples to 30m
    const pepe = POPULAR_MEMECOINS[0];
    const rows15m: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows15m.push([baseTs + i * 900, 1 + i * 0.01, 1.5 + i * 0.01, 0.9, 1.1 + i * 0.01, 50]);
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({ data: { attributes: { ohlcv_list: rows15m } } }),
    } as Response);

    const result = await fetchOHLCV(pepe, '30m');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain('/ohlcv/minute?aggregate=15&limit=1000');
    expect(result.isSimulated).toBe(false);
    expect(result.candles).toHaveLength(12);
    expect(result.candles[1].time - result.candles[0].time).toBe(1800);
    expect(result.candles[0].volume).toBe(100);
  });

  it('scales candles to implied market cap while preserving volume', () => {
    const wif = POPULAR_MEMECOINS[1];
    const candles = generateSimulatedOHLCV(wif, '1h', 50);
    const scaled = scaleCandlesToMarketCap(candles, wif);
    expect(scaled).toHaveLength(50);

    const lastScaled = scaled[scaled.length - 1];
    expect(lastScaled.close).toBeCloseTo(wif.marketCap, -3);
    expect(lastScaled.volume).toBe(candles[candles.length - 1].volume);
  });
});

describe('storage (safe fallback without window)', () => {
  beforeEach(() => {
    // Node vitest environment has no window.localStorage; ensure all calls are safe no-ops/defaults
  });

  it('returns safe defaults when localStorage is unavailable', () => {
    expect(loadUserIndicators()).toEqual([]);
    expect(loadActiveIndicators()).toEqual([]);
    expect(loadWatchlist().length).toBeGreaterThan(0);
    const settings = loadSettings();
    expect(settings.timeframe).toBe('15m');
    expect(settings.displayMode).toBe('price');
  });

  it('handles mutations gracefully without throwing', () => {
    const indicator: SavedIndicator = {
      id: 'custom-1',
      name: 'Test EMA',
      shortName: 'TEMA',
      author: 'User',
      description: 'Test',
      category: 'Trend',
      overlay: true,
      sourceCode: '//@version=5\nindicator("Test EMA", overlay=true)\nplot(ta.ema(close, 20))',
      isBuiltIn: false,
      createdAt: Date.now(),
    };
    const saved = saveUserIndicator(indicator);
    expect(saved).toHaveLength(1);
    expect(deleteUserIndicator('custom-1')).toEqual([]);
    saveActiveIndicators([]);
    const nextWatchlist = toggleWatchlistPair(POPULAR_MEMECOINS[0]);
    expect(isPairInWatchlist(POPULAR_MEMECOINS[0].pairAddress, nextWatchlist)).toBe(false);
    const updatedSettings = saveSettings({ displayMode: 'mcap' });
    expect(updatedSettings.displayMode).toBe('mcap');
  });
});

describe('recent tokens history (with localStorage)', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
  };

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('window', { localStorage: mockLocalStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('records, dedupes case-insensitively, moves to front, removes, and clears recent tokens', () => {
    expect(loadRecentTokens()).toEqual([]);

    const pepe = POPULAR_MEMECOINS[0];
    const wif = POPULAR_MEMECOINS[1];

    recordRecentToken(pepe);
    recordRecentToken(wif);
    let list = loadRecentTokens();
    expect(list.map((e) => e.pair.baseToken.symbol)).toEqual(['WIF', 'PEPE']);
    expect(typeof list[0].viewedAt).toBe('number');

    // Re-viewing PEPE with different casing dedupes and moves to front
    const pepeUpper: TokenPair = {
      ...pepe,
      pairAddress: pepe.pairAddress.toUpperCase(),
    };
    list = recordRecentToken(pepeUpper);
    expect(list).toHaveLength(2);
    expect(list[0].pair.baseToken.symbol).toBe('PEPE');

    // Remove one
    list = removeRecentToken(wif.pairAddress.toLowerCase());
    expect(list).toHaveLength(1);
    expect(list[0].pair.baseToken.symbol).toBe('PEPE');

    // Clear all
    clearRecentTokens();
    expect(loadRecentTokens()).toEqual([]);
  });

  it('caps recent tokens at 25 entries', () => {
    const base = POPULAR_MEMECOINS[0];
    for (let i = 0; i < 30; i++) {
      recordRecentToken({
        ...base,
        pairAddress: `0x${String(i).padStart(40, '0')}`,
        baseToken: { ...base.baseToken, symbol: `MEME${i}` },
      });
    }
    const list = loadRecentTokens();
    expect(list).toHaveLength(25);
    expect(list[0].pair.baseToken.symbol).toBe('MEME29');
    expect(list[24].pair.baseToken.symbol).toBe('MEME5');
  });
});

describe('subscribeLiveTick safety', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('maintains monotonic timestamps, OHLC invariants, and ignores invalid/outlier live prices', async () => {
    vi.useFakeTimers();
    const wif = POPULAR_MEMECOINS[1];
    const futureTime = Math.floor(Date.now() / 1000) + 3600;
    const lastCandle = {
      time: futureTime,
      open: 1.8,
      high: 1.85,
      low: 1.75,
      close: 1.82,
      volume: 1000,
    };

    const ticks: Array<{ time: number; open: number; high: number; low: number; close: number }> = [];
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      // 1st poll: outlier 1000x price -> must be ignored
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pair: { pairAddress: wif.pairAddress, priceUsd: '9999' } }),
      } as Response)
      // 2nd poll: valid live price -> must update cleanly without going backwards in time
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pair: { pairAddress: wif.pairAddress, priceUsd: '1.90' } }),
      } as Response);

    const unsub = subscribeLiveTick({
      pair: wif,
      timeframe: '15m',
      lastCandle,
      isSimulated: false,
      intervalMs: 1000,
      onTick: (c) => ticks.push(c),
    });

    // 150ms fast initial sync hits mock #1 (outlier 9999 -> must be ignored)
    await vi.advanceTimersByTimeAsync(150);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1] as RequestInit | undefined)?.cache).toBe('no-store');
    expect(ticks).toHaveLength(0);

    // 1000ms interval hits mock #2 (valid 1.90 -> must emit cleanly)
    await vi.advanceTimersByTimeAsync(850);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      `/pairs/${wif.chainId}/${wif.pairAddress}`
    );
    expect(ticks).toHaveLength(1);
    expect(ticks[0].time).toBeGreaterThanOrEqual(lastCandle.time);
    expect(ticks[0].high).toBe(1.9);
    expect(ticks[0].low).toBe(1.75);
    expect(ticks[0].close).toBe(1.9);

    unsub();
  });
});

describe('live feed robustness (chart stability)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    clearOhlcvCache();
  });

  it('never fabricates volume and requires 2 confirming polls before accepting a >60% out-of-band price', async () => {
    vi.useFakeTimers();
    const wif = POPULAR_MEMECOINS[1];
    const lastCandle = {
      time: Math.floor(Date.now() / 1000) + 3600,
      open: 1.0,
      high: 1.02,
      low: 0.98,
      close: 1.0,
      volume: 1234,
    };
    const mk = (p: string) =>
      ({ ok: true, json: async () => ({ pair: { pairAddress: wif.pairAddress, priceUsd: p } }) }) as Response;
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(mk('2.50')) // glitch spike (+150%) -> held back
      .mockResolvedValueOnce(mk('1.01')) // normal -> accepted, clears pending
      .mockResolvedValueOnce(mk('2.50')) // spike again -> held back
      .mockResolvedValueOnce(mk('2.52')); // confirmed within 3% -> accepted

    const ticks: Array<{ high: number; close: number; volume: number }> = [];
    const unsub = subscribeLiveTick({
      pair: wif,
      timeframe: '15m',
      lastCandle,
      isSimulated: false,
      intervalMs: 1000,
      onTick: (c) => ticks.push(c),
    });

    await vi.advanceTimersByTimeAsync(150); // initial sync: 2.50 held
    expect(ticks).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(850); // 1.01 accepted
    expect(ticks).toHaveLength(1);
    expect(ticks[0].high).toBe(1.02);
    expect(ticks[0].volume).toBe(1234); // real volume untouched
    await vi.advanceTimersByTimeAsync(1000); // 2.50 held again
    expect(ticks).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000); // 2.52 confirms
    expect(ticks).toHaveLength(2);
    expect(ticks[1].close).toBe(2.52);
    expect(ticks[1].volume).toBe(1234);
    unsub();
  });

  it('fetchOHLCV dedupes concurrent identical requests, caches live results, and retries HTTP 429 before simulating', async () => {
    clearOhlcvCache();
    const pepe = POPULAR_MEMECOINS[0];
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 30; i++) rows.push([1700000000 + i * 900, 1, 1.1, 0.9, 1.05, 10]);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 429 } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
      } as Response);

    const [a, b, c] = await Promise.all([
      fetchOHLCV(pepe, '15m'),
      fetchOHLCV(pepe, '15m'),
      fetchOHLCV(pepe, '15m'),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1x 429 + 1x retry success, shared by all 3 callers
    expect(a.isSimulated).toBe(false);
    expect(b).toBe(a);
    expect(c).toBe(a);

    const again = await fetchOHLCV(pepe, '15m'); // served from 15s cache
    expect(again).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fetchOHLCV resolves a dead snapshot pool to the live top-liquidity pool instead of simulating', async () => {
    clearOhlcvCache();
    const stalePair = {
      ...POPULAR_MEMECOINS[1],
      pairAddress: 'DEADpool1111111111111111111111111111111111',
      priceUsd: 1.84,
      marketCap: 1838000000,
    };
    const livePool = 'EP2ib6dYdEeqD8MfE2ezHCxX3kP3K2eLKkirfPm5eyMx';
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows.push([1700000000 + i * 900, 0.11, 0.12, 0.1, 0.115, 500]);
    }
    const rawPair = (pairAddress: string, liq: number, price: string) => ({
      chainId: 'solana',
      dexId: 'raydium',
      pairAddress,
      baseToken: {
        address: stalePair.baseToken.address,
        name: stalePair.baseToken.name,
        symbol: stalePair.baseToken.symbol,
      },
      quoteToken: { symbol: 'SOL' },
      priceUsd: price,
      fdv: 115000000,
      marketCap: 115000000,
      priceChange: { h24: -1.2 },
      liquidity: { usd: liq },
      volume: { h24: 75000 },
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/pools/DEADpool')) {
        return { ok: false, status: 404 } as Response;
      }
      if (url.includes(`/tokens/${stalePair.baseToken.address}`)) {
        return {
          ok: true,
          json: async () => ({
            pairs: [
              rawPair('oldShallowPool111111111111111111111111111111', 5000, '1.84'),
              rawPair(livePool, 3200000, '0.1159'),
            ],
          }),
        } as Response;
      }
      if (url.includes(`/pools/${livePool}/ohlcv/`)) {
        return {
          ok: true,
          json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
        } as Response;
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const result = await fetchOHLCV(stalePair, '15m');
    expect(result.isSimulated).toBe(false);
    expect(result.source).toBe('geckoterminal');
    expect(result.candles).toHaveLength(24);
    expect(result.resolvedPair?.pairAddress).toBe(livePool);
    expect(result.resolvedPair?.priceUsd).toBe(0.1159);
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes(`/pools/${livePool}/ohlcv/`))).toBe(true);
    expect(urls.some((u) => u.includes('/pools/DEADpool'))).toBe(true);
  });

  it('reuses recent real candles (not simulated) when a refresh fails, and allows HTTP caching of Gecko OHLCV', async () => {
    clearOhlcvCache();
    const pepe = POPULAR_MEMECOINS[0];
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows.push([1700000000 + i * 300, 1, 1.1, 0.9, 1.05, 50]);
    }
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
      } as Response)
      .mockResolvedValue({ ok: false, status: 429 } as Response);

    const first = await fetchOHLCV(pepe, '5m');
    expect(first.isSimulated).toBe(false);
    expect(first.isStale).toBeUndefined();
    const init = fetchMock.mock.calls[0][1] as RequestInit | undefined;
    expect(init?.cache).toBeUndefined();

    // Past the 60s freshness window, live refresh is rate-limited
    nowSpy.mockReturnValue(1_700_000_000_000 + 61_000);
    const second = await fetchOHLCV(pepe, '5m');
    expect(second.isSimulated).toBe(false);
    expect(second.isStale).toBe(true);
    expect(second.candles).toEqual(first.candles);
    // 1 successful load, then 1 initial 429 + 1 retry on refresh
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('restores persisted real candles after a reload when GeckoTerminal is rate-limited', async () => {
    clearOhlcvCache();
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
    const pepe = POPULAR_MEMECOINS[0];
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows.push([1700000000 + i * 900, 1, 1.1, 0.9, 1.05, 50]);
    }
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
      } as Response)
      .mockResolvedValue({ ok: false, status: 429 } as Response);

    try {
      const first = await fetchOHLCV(pepe, '15m');
      expect(first.isSimulated).toBe(false);
      expect(store.size).toBeGreaterThan(0);

      // Simulate a full page reload: in-memory cache gone, sessionStorage survives.
      clearOhlcvCache();
      nowSpy.mockReturnValue(1_700_000_000_000 + 61_000);
      const second = await fetchOHLCV(pepe, '15m');
      expect(second.isSimulated).toBe(false);
      expect(second.isStale).toBe(true);
      expect(second.candles).toEqual(first.candles);
      expect(second.source).toBe('geckoterminal');
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('uses the same-origin OHLCV proxy on deployed HTTPS hosts and falls back to direct Gecko if the proxy fails', async () => {
    clearOhlcvCache();
    vi.stubGlobal('window', {
      location: { protocol: 'https:', hostname: 'meme-pine-chart.vercel.app' },
    });
    const pepe = POPULAR_MEMECOINS[0];
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows.push([1700000000 + i * 900, 1, 1.1, 0.9, 1.05, 50]);
    }
    let proxyPhase = 1;
    const okJson = () =>
      ({
        ok: true,
        headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
        json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
      }) as Response;
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/ohlcv?')) {
        if (proxyPhase === 1) return okJson();
        return {
          ok: false,
          status: 404,
          headers: new Headers({ 'content-type': 'text/html' }),
        } as Response;
      }
      if (url.includes(`/pools/${pepe.pairAddress}/ohlcv/`)) return okJson();
      throw new Error(`unexpected fetch ${url}`);
    });

    try {
      const first = await fetchOHLCV(pepe, '15m');
      expect(first.isSimulated).toBe(false);
      expect(first.candles).toHaveLength(24);
      const proxyCall = String(fetchMock.mock.calls[0][0]);
      expect(proxyCall.startsWith('/api/ohlcv?')).toBe(true);
      const q = new URL(proxyCall, 'https://meme-pine-chart.vercel.app').searchParams;
      expect(q.get('network')).toBe('eth');
      expect(q.get('pool')).toBe(pepe.pairAddress);
      expect(q.get('kind')).toBe('minute');
      expect(q.get('aggregate')).toBe('15');
      expect(q.get('limit')).toBe('1000');

      // If the function is missing (404 HTML), the client hits GeckoTerminal directly.
      clearOhlcvCache();
      proxyPhase = 2;
      const second = await fetchOHLCV(pepe, '15m');
      expect(second.isSimulated).toBe(false);
      expect(second.candles).toHaveLength(24);
      expect(String(fetchMock.mock.calls[1][0]).startsWith('/api/ohlcv?')).toBe(true);
      expect(String(fetchMock.mock.calls[2][0])).toContain(
        'api.geckoterminal.com/api/v2/networks/eth/pools/'
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('requests 4h candles through the proxy with Gecko hour aggregate=4', async () => {
    clearOhlcvCache();
    vi.stubGlobal('window', {
      location: { protocol: 'https:', hostname: 'meme-pine-chart.vercel.app' },
    });
    const pepe = POPULAR_MEMECOINS[0];
    const rows: [number, number, number, number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      rows.push([1700000000 + i * 14400, 1, 1.1, 0.9, 1.05, 50]);
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json; charset=utf-8' }),
      json: async () => ({ data: { attributes: { ohlcv_list: rows } } }),
    } as Response);
    try {
      const result = await fetchOHLCV(pepe, '4h');
      expect(result.isSimulated).toBe(false);
      const proxyCall = String(fetchMock.mock.calls[0][0]);
      expect(proxyCall.startsWith('/api/ohlcv?')).toBe(true);
      const q = new URL(proxyCall, 'https://meme-pine-chart.vercel.app').searchParams;
      expect(q.get('kind')).toBe('hour');
      expect(q.get('aggregate')).toBe('4');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('getPopularMemecoins fills tokens silently omitted by the bulk DexScreener response', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    const wif = POPULAR_MEMECOINS[1];
    const bulkRaw = {
      chainId: 'ethereum',
      dexId: 'uniswap',
      pairAddress: pepe.pairAddress,
      baseToken: {
        address: pepe.baseToken.address,
        name: pepe.baseToken.name,
        symbol: 'PEPE',
      },
      quoteToken: { symbol: 'WETH' },
      priceUsd: '0.00000400',
      fdv: 1600000000,
      marketCap: 1600000000,
      priceChange: { h24: 1.5 },
      liquidity: { usd: 23000000 },
      volume: { h24: 1300000 },
    };
    const wifRaw = {
      chainId: 'solana',
      dexId: 'raydium',
      pairAddress: wif.pairAddress,
      baseToken: {
        address: wif.baseToken.address,
        name: wif.baseToken.name,
        symbol: 'WIF',
      },
      quoteToken: { symbol: 'SOL' },
      priceUsd: '0.1159',
      fdv: 115800000,
      marketCap: 115800000,
      priceChange: { h24: -1.4 },
      liquidity: { usd: 3300000 },
      volume: { h24: 74400 },
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/tokens/') && url.includes(',')) {
        return { ok: true, json: async () => ({ pairs: [bulkRaw] }) } as Response;
      }
      if (url.includes(`/tokens/${wif.baseToken.address}`)) {
        return { ok: true, json: async () => ({ pairs: [wifRaw] }) } as Response;
      }
      return { ok: true, json: async () => ({ pairs: [] }) } as Response;
    });

    const pairs = await getPopularMemecoins();
    expect(pairs).toHaveLength(POPULAR_MEMECOINS.length);
    expect(pairs[0].priceUsd).toBe(0.000004);
    expect(pairs[1].pairAddress).toBe(wif.pairAddress);
    expect(pairs[1].priceUsd).toBeCloseTo(0.1159, 6);
    // 1 bulk call + individual calls for the 8 omitted tokens
    expect(fetchMock.mock.calls.length).toBe(POPULAR_MEMECOINS.length);
  });
});

describe('fetchTokenSocialsAndFlow & generateTradeBrief', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('classifies socialsHealth as strong, thin (tweet-only), or none and aggregates flow', async () => {
    const wif = POPULAR_MEMECOINS[1];

    // Strong: real website + twitter + telegram
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        pairs: [
          {
            chainId: wif.chainId,
            pairAddress: wif.pairAddress,
            liquidity: { usd: 500000 },
            volume: { h1: 120000, h24: 2500000 },
            txns: { h1: { buys: 80, sells: 40 }, h24: { buys: 1200, sells: 900 } },
            priceChange: { h1: 4.5, h24: 18.2 },
            boosts: { active: 10 },
            info: {
              websites: [{ label: 'Website', url: 'https://dogwifcoin.org' }],
              socials: [
                { type: 'twitter', url: 'https://x.com/dogwifcoin' },
                { type: 'telegram', url: 'https://t.me/dogwifcoin' },
              ],
            },
          },
        ],
      }),
    } as Response);

    const strong = await fetchTokenSocialsAndFlow(wif);
    expect(strong.socialsHealth).toBe('strong');
    expect(strong.buys1h).toBe(80);
    expect(strong.sells1h).toBe(40);
    expect(strong.activeBoosts).toBe(10);
    expect(strong.websites).toHaveLength(1);
    expect(strong.socials).toHaveLength(2);

    // Thin: only an X /status/ post link
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        pairs: [
          {
            chainId: wif.chainId,
            pairAddress: wif.pairAddress,
            info: {
              websites: [],
              socials: [{ type: 'twitter', url: 'https://x.com/random/status/123456789' }],
            },
          },
        ],
      }),
    } as Response);

    const thin = await fetchTokenSocialsAndFlow(wif);
    expect(thin.socialsHealth).toBe('thin');

    // None: offline fallback
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('offline'));
    const none = await fetchTokenSocialsAndFlow(wif);
    expect(none.socialsHealth).toBe('none');
    expect(none.liquidityUsd).toBe(wif.liquidityUsd);
  });

  it('generateTradeBrief executes 15m + 5m Pine engines and synthesizes a complete TradeBriefReport', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    // Reject network so fetchOHLCV deterministically uses 600-bar simulated candles and fetchTokenSocialsAndFlow uses fallback
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline-test'));

    const report = await generateTradeBrief(pepe, 'mcap');
    expect(report.pair.baseToken.symbol).toBe('PEPE');
    expect(report.displayMode).toBe('mcap');
    expect(report.isSimulated).toBe(true);
    expect(report.currentValue).toBeGreaterThan(0);
    expect(report.athValue).toBeGreaterThanOrEqual(report.currentValue);
    expect(['ACTIVE_BUY', 'AT_SUPPORT', 'WAIT_RESISTANCE', 'WAIT_MID_RANGE']).toContain(
      report.verdict.status
    );
    expect(report.verdict.headline.length).toBeGreaterThan(0);
    expect(report.engine5m.vwap).not.toBeNull();
    expect(report.buyZones.length).toBeLessThanOrEqual(4);
    expect(report.tpLadder.length).toBeLessThanOrEqual(6);
    for (const t of report.tpLadder) {
      expect(t.price).toBeGreaterThan(report.currentValue);
      expect(t.upsidePct).toBeGreaterThan(0);
    }
    // PEPE is on Ethereum, which is supported via GoPlus; offline fetch degrades to UNKNOWN
    expect(report.rugCheck.supported).toBe(true);
    expect(report.rugCheck.status).toBe('UNKNOWN');
    expect(report.attention.score).toBeGreaterThanOrEqual(0);
    expect(report.attention.score).toBeLessThanOrEqual(100);
    expect(report.researchLinks.some((l) => l.id === 'x-search')).toBe(true);
    expect(report.researchLinks.some((l) => l.id === 'dexscreener')).toBe(true);
  });

  it('fetchRugCheck handles non-Solana pairs, parses Solana reports, excludes LP from top10, and caches 120s', async () => {
    clearRugCheckCache();
    const suiUnsupported = { ...POPULAR_MEMECOINS[0], chainId: 'sui' };
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const unsupported = await fetchRugCheck(suiUnsupported);
    expect(unsupported.supported).toBe(false);
    expect(unsupported.status).toBe('UNKNOWN');
    expect(fetchSpy).not.toHaveBeenCalled();

    // EVM GoPlus check on Ethereum
    const pepeEth = POPULAR_MEMECOINS[0];
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        result: {
          [pepeEth.baseToken.address.toLowerCase()]: {
            is_honeypot: '0',
            buy_tax: '0',
            sell_tax: '0',
            is_mintable: '0',
            is_proxy: '0',
            owner_address: '0x0000000000000000000000000000000000000000',
            holders: [{ address: '0x1', percent: '0.05', is_contract: 0 }],
            lp_holders: [{ percent: '0.95', is_locked: 1 }],
          },
        },
      }),
    } as Response);
    const evmSafe = await fetchRugCheck(pepeEth);
    expect(evmSafe.supported).toBe(true);
    expect(evmSafe.status).toBe('SAFE');
    expect(evmSafe.lpLockedPct).toBeCloseTo(95, 1);
    fetchSpy.mockClear();

    const wifSol = POPULAR_MEMECOINS[1];
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        rugged: false,
        score_normalised: 12,
        token: { mintAuthority: null, freezeAuthority: null },
        markets: [{ pubkey: 'LP_POOL_ADDR', lp: { lpLockedPct: 98.5 } }],
        topHolders: [
          { address: 'LP_POOL_ADDR', pct: 40.0 },
          { address: 'HOLDER_1', pct: 5.5 },
          { address: 'HOLDER_2', pct: 4.5 },
        ],
        risks: [
          { name: 'Info note', description: 'Low', level: 'info', score: 1 },
        ],
      }),
    } as Response);

    const safe = await fetchRugCheck(wifSol);
    expect(safe.supported).toBe(true);
    expect(safe.status).toBe('SAFE');
    expect(safe.score).toBe(12);
    expect(safe.mintAuthorityRenounced).toBe(true);
    expect(safe.freezeAuthorityRenounced).toBe(true);
    expect(safe.lpLockedPct).toBe(98.5);
    expect(safe.top10HoldersPct).toBeCloseTo(10.0, 2);

    // Cached second call should not hit fetch again
    const cached = await fetchRugCheck(wifSol);
    expect(cached.fetchedAt).toBe(safe.fetchedAt);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Danger case on a different Solana mint
    clearRugCheckCache();
    const bonkSol = POPULAR_MEMECOINS[2];
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        rugged: false,
        score_normalised: 75,
        token: { mintAuthority: 'ACTIVE_MINT', freezeAuthority: null },
        topHolders: [{ address: 'WHALE', pct: 52 }],
        risks: [
          { name: 'Low info', description: '', level: 'info', score: 5 },
          { name: 'High whale', description: '52% held', level: 'danger', score: 80 },
          { name: 'Warn item', description: '', level: 'warn', score: 25 },
        ],
      }),
    } as Response);

    const danger = await fetchRugCheck(bonkSol);
    expect(danger.status).toBe('DANGER');
    expect(danger.mintAuthorityRenounced).toBe(false);
    expect(danger.risks[0].level).toBe('danger');
    expect(danger.risks[1].level).toBe('warn');
  });

  it('computeAttentionVelocity and getResearchLinks return accurate scores and chain-appropriate URLs', () => {
    const surging = computeAttentionVelocity({
      liquidityUsd: 250_000,
      volume1h: 350_000,
      volume24h: 2_400_000, // 3.5x hourly avg
      buys1h: 220,
      sells1h: 80, // 73.3% buys
      buys24h: 1200,
      sells24h: 1200, // 3.0x hourly avg
      priceChange1h: 18,
      priceChange24h: 45,
      activeBoosts: 100,
      websites: [],
      socials: [],
      socialsHealth: 'none',
      socialsNote: '',
    });
    expect(surging.label).toBe('SURGING');
    expect(surging.score).toBeGreaterThanOrEqual(70);
    expect(surging.vol1hVsAvgMult).toBeCloseTo(3.5, 1);

    const quiet = computeAttentionVelocity({
      liquidityUsd: 100_000,
      volume1h: 1_000,
      volume24h: 240_000,
      buys1h: 2,
      sells1h: 4,
      buys24h: 500,
      sells24h: 500,
      priceChange1h: -2,
      priceChange24h: -10,
      activeBoosts: 0,
      websites: [],
      socials: [],
      socialsHealth: 'none',
      socialsNote: '',
    });
    expect(quiet.label).toBe('QUIET');
    expect(quiet.score).toBeLessThan(22);

    const solLinks = getResearchLinks(POPULAR_MEMECOINS[1]);
    expect(solLinks.map((l) => l.id)).toEqual([
      'x-search',
      'axiom',
      'basedbot',
      'padre',
      'gmgn',
      'fomo',
      'dexscreener',
      'rugcheck',
      'pumpfun',
    ]);
    expect(solLinks.find((l) => l.id === 'gmgn')?.url).toContain('/sol/token/');

    const ethLinks = getResearchLinks(POPULAR_MEMECOINS[0]);
    expect(ethLinks.map((l) => l.id)).toEqual([
      'x-search',
      'basedbot',
      'padre',
      'gmgn',
      'fomo',
      'dexscreener',
    ]);
    expect(ethLinks.find((l) => l.id === 'gmgn')?.url).toContain('/eth/token/');
  });
});

describe('runTokenBacktest', () => {
  it('simulates all 7 active strategies + Buy & Hold with accurate fee deduction and valid trade logs', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    const candles = generateSimulatedOHLCV(pepe, '15m', 300);

    const report = await runTokenBacktest(candles, pepe, '15m', 'mcap', {
      startingCapital: 1000,
      feeRoundTripPct: 1.5,
    });

    expect(report.pair.baseToken.symbol).toBe('PEPE');
    expect(report.timeframe).toBe('15m');
    expect(report.displayMode).toBe('mcap');
    expect(report.barCount).toBe(300);
    expect(report.config).toEqual({ startingCapital: 1000, feeRoundTripPct: 1.5 });
    expect(report.strategies).toHaveLength(10);
    expect(estimateLiquiditySlippagePct(1000, 10000)).toBeGreaterThan(0);
    expect(estimateLiquiditySlippagePct(1000, 50_000_000)).toBe(0);
    expect(report.winnerId).toBe(report.strategies[0].id);

    // Sorted descending by endBalance
    for (let i = 1; i < report.strategies.length; i++) {
      expect(report.strategies[i - 1].endBalance).toBeGreaterThanOrEqual(
        report.strategies[i].endBalance
      );
    }

    // Check Runner 3/4 preset overrides are preserved
    const runner3 = report.strategies.find((s) => s.id === 'tv-runner-3');
    expect(runner3?.presetId).toBe('tv-default-engine');
    expect(runner3?.presetInputOverrides?.['tv-default-confluence']).toEqual({
      minScore: 3,
      atrTpMult: 3.5,
      atrTrailMult: 2.2,
    });

    // Validate trade log invariants across all strategies + buyAndHold
    for (const strat of [...report.strategies, report.buyAndHold]) {
      expect(strat.totalTrades).toBe(strat.trades.length);
      expect(Number.isFinite(strat.profitFactor)).toBe(true);
      expect(strat.maxDrawdownPct).toBeGreaterThanOrEqual(0);
      expect(strat.netPnlUsd).toBeCloseTo(strat.endBalance - 1000, 6);
      for (const t of strat.trades) {
        expect(t.entryTime).toBeLessThanOrEqual(t.exitTime);
        expect(t.entryValue).toBeGreaterThan(0);
        expect(t.exitValue).toBeGreaterThan(0);
        expect(t.balanceAfter).toBeGreaterThan(0);
      }
      if (strat.trades.length > 0) {
        expect(strat.trades[strat.trades.length - 1].balanceAfter).toBeCloseTo(
          strat.endBalance,
          6
        );
      }
    }

    // Verify exact round-trip fee deduction on Buy & Hold (0% vs 2%)
    const reportZeroFee = await runTokenBacktest(candles, pepe, '15m', 'mcap', {
      startingCapital: 1000,
      feeRoundTripPct: 0,
    });
    const reportTwoPctFee = await runTokenBacktest(candles, pepe, '15m', 'mcap', {
      startingCapital: 1000,
      feeRoundTripPct: 2.0,
    });
    expect(reportTwoPctFee.buyAndHold.endBalance).toBeCloseTo(
      reportZeroFee.buyAndHold.endBalance * 0.98,
      6
    );
  });

  it('runWalkForwardAutoTune grid-searches 16 configs on 70% IS and validates blindly on 30% OOS', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    const candles = generateSimulatedOHLCV(pepe, '15m', 260);

    const wf = await runWalkForwardAutoTune(candles, pepe, '15m', 'mcap', {
      startingCapital: 1000,
      feeRoundTripPct: 1.5,
    });
    expect(wf.testedConfigs).toBe(16);
    expect(['EDGE_CONFIRMED', 'WEAK_EDGE', 'UNTRADEABLE_CHOP']).toContain(wf.verdict);
    expect(wf.presetId.length).toBeGreaterThan(0);
    expect(wf.tunedSummary.length).toBeGreaterThan(0);
    expect(Number.isFinite(wf.inSampleReturnPct)).toBe(true);
    expect(Number.isFinite(wf.outOfSampleReturnPct)).toBe(true);
    expect(wf.outOfSampleEndBalance).toBeGreaterThan(0);

    // Guard < 60 bars cleanly
    const shortWf = await runWalkForwardAutoTune(candles.slice(0, 40), pepe, '15m', 'mcap');
    expect(shortWf.verdict).toBe('UNTRADEABLE_CHOP');
    expect(shortWf.testedConfigs).toBe(0);
  });
});

describe('tradePlanner', () => {
  it('recalculateTradePlan computes exact 50/50 and 40/60 risk sizing and blended R:R', () => {
    const pepe = POPULAR_MEMECOINS[0];
    const plan50 = recalculateTradePlan({
      pair: pepe,
      displayMode: 'mcap',
      mode: '50_50_zone',
      maxRiskUsd: 50,
      currentValue: 100_000,
      buy1Price: 100_000,
      buy2Price: 100_000,
      stopPrice: 90_000, // 10% risk -> $500 total size
      tp1Price: 120_000, // +20% on 50% = +$50
      tp2Price: 140_000, // +40% on 50% = +$100 -> total +$150 => 3.0R
      sourceTags: ['Golden Pocket'],
    });
    expect(plan50.totalSizeUsd).toBeCloseTo(500, 4);
    expect(plan50.buy1Usd).toBeCloseTo(250, 4);
    expect(plan50.buy2Usd).toBeCloseTo(250, 4);
    expect(plan50.stopPct).toBeCloseTo(-10, 4);
    expect(plan50.tp1ProfitUsd).toBeCloseTo(50, 4);
    expect(plan50.tp2ProfitUsd).toBeCloseTo(100, 4);
    expect(plan50.blendedRR).toBeCloseTo(3.0, 4);

    const plan40 = recalculateTradePlan({
      pair: pepe,
      displayMode: 'mcap',
      mode: '40_60_confirm',
      maxRiskUsd: 100,
      currentValue: 100_000,
      buy1Price: 100_000,
      buy2Price: 95_000,
      stopPrice: 88_000,
      tp1Price: 115_000,
      tp2Price: 130_000,
    });
    expect(plan40.buy1Usd).toBeCloseTo(plan40.totalSizeUsd * 0.4, 4);
    expect(plan40.buy2Usd).toBeCloseTo(plan40.totalSizeUsd * 0.6, 4);
    expect(plan40.avgEntry).toBeGreaterThan(95_000);
    expect(plan40.avgEntry).toBeLessThan(100_000);
  });

  it('buildAutoTradePlan snaps levels cleanly on 250-bar candles', async () => {
    const wif = POPULAR_MEMECOINS[1];
    const candles = generateSimulatedOHLCV(wif, '15m', 250);
    const plan = await buildAutoTradePlan(candles, wif, 'mcap', 50, '50_50_zone');
    expect(plan.stopPrice).toBeLessThan(plan.avgEntry);
    expect(plan.tp1Price).toBeGreaterThan(plan.avgEntry);
    expect(plan.tp2Price).toBeGreaterThan(plan.tp1Price);
    expect(plan.totalSizeUsd).toBeGreaterThan(0);
    expect(plan.blendedRR).toBeGreaterThan(0);
  });
});

describe('mtfConfluence', () => {
  afterEach(() => {
    clearMtfConfluenceCache();
    vi.restoreAllMocks();
  });

  it('computes 5m/15m/1h confluence summary and caches for 60s', async () => {
    const pepe = POPULAR_MEMECOINS[0];
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline-test'));

    const first = await computeMtfConfluence(pepe);
    expect(first.pairAddress).toBe(pepe.pairAddress);
    expect(first.items.map((i) => i.timeframe)).toEqual(['5m', '15m', '1h']);
    expect(['BULL', 'BEAR', 'MIXED']).toContain(first.overallBias);
    expect(first.alignedCount).toBeGreaterThanOrEqual(0);
    expect(first.alignedCount).toBeLessThanOrEqual(3);

    // Second call within 60s returns cached summary with identical updatedAt
    const second = await computeMtfConfluence(pepe);
    expect(second.updatedAt).toBe(first.updatedAt);
  });
});
