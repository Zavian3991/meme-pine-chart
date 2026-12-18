import { describe, it, expect, vi, afterEach } from 'vitest';
import handler, { decodeDexScreenerBars, resampleCandles } from '../api/ohlcv.js';

function writeVarint(value) {
  let n = value >>> 0;
  const out = [];
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n >>>= 7;
  }
  out.push(n);
  return out;
}

function zigzag(value) {
  return (value << 1) ^ (value >> 31);
}

function writeString(value) {
  const bytes = Array.from(new TextEncoder().encode(value));
  return [...writeVarint(zigzag(bytes.length)), ...bytes];
}

function writeNullableString(value) {
  if (value === null) return [0];
  return [...writeVarint(zigzag(1)), ...writeString(value)];
}

function writeDouble(value) {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, true);
  return Array.from(new Uint8Array(buf));
}

function encodeBars(bars) {
  const out = [...writeString('1.0.0'), ...writeVarint(zigzag(1))];
  out.push(...writeVarint(zigzag(bars.length)));
  for (const bar of bars) {
    out.push(...writeDouble(bar.timestamp));
    out.push(...writeString(bar.openNative ?? '1'));
    out.push(...writeNullableString(bar.openUsd));
    out.push(...writeString(bar.highNative ?? '1'));
    out.push(...writeNullableString(bar.highUsd));
    out.push(...writeString(bar.lowNative ?? '1'));
    out.push(...writeNullableString(bar.lowUsd));
    out.push(...writeString(bar.closeNative ?? '1'));
    out.push(...writeNullableString(bar.closeUsd));
    out.push(...writeNullableString(bar.volumeUsd ?? null));
    out.push(...writeDouble(1));
    out.push(...writeDouble(2));
  }
  return Uint8Array.from(out);
}

function mockRes() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(key, value) {
      this.headers[key.toLowerCase()] = value;
    },
    end(body) {
      this.body = body;
    },
  };
}

async function callHandler(query) {
  const res = mockRes();
  await handler(
    { method: 'GET', url: `/api/ohlcv?${new URLSearchParams(query).toString()}` },
    res
  );
  return res;
}

describe('OHLCV proxy function', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('decodes DexScreener binary bars and resamples 12h bars to daily buckets', () => {
    const bars = decodeDexScreenerBars(
      encodeBars([
        {
          timestamp: Date.UTC(2026, 0, 2, 12),
          openUsd: '1.2',
          highUsd: '1.4',
          lowUsd: '1.1',
          closeUsd: '1.3',
          volumeUsd: '10',
        },
        {
          timestamp: Date.UTC(2026, 0, 2, 0),
          openUsd: '1.0',
          highUsd: '1.3',
          lowUsd: '0.9',
          closeUsd: '1.2',
          volumeUsd: '5',
        },
      ])
    );
    expect(bars).toHaveLength(2);
    expect(bars[0].time).toBeLessThan(bars[1].time);
    expect(bars[1].close).toBe(1.3);

    const daily = resampleCandles(bars, 86400);
    expect(daily).toHaveLength(1);
    expect(daily[0]).toMatchObject({
      open: 1,
      high: 1.4,
      low: 0.9,
      close: 1.3,
      volume: 15,
    });
  });

  it('accepts hour aggregate=4 and proxies a successful GeckoTerminal response', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => [
      1797000000 + i * 14400,
      1,
      1.1,
      0.9,
      1.05,
      10,
    ]);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ data: { attributes: { ohlcv_list: rows } } }),
    }));

    const res = await callHandler({
      network: 'solana',
      pool: 'ProxyTestPool111111111111111111111111111111',
      kind: 'hour',
      aggregate: '4',
      limit: '1000',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-ohlcv-source']).toBe('geckoterminal');
    const upstream = String(fetchMock.mock.calls[0][0]);
    expect(upstream).toContain('/ohlcv/hour?');
    expect(upstream).toContain('aggregate=4');
  });

  it('falls back to DexScreener bars when GeckoTerminal returns 429', async () => {
    const pairAddress = 'ProxyFallbackPool1111111111111111111111111';
    const quoteAddress = 'So11111111111111111111111111111111111111112';
    const binary = encodeBars(
      Array.from({ length: 12 }, (_, i) => ({
        timestamp: Date.UTC(2026, 0, 1, 0, 15 * i),
        openUsd: '0.1',
        highUsd: '0.12',
        lowUsd: '0.09',
        closeUsd: '0.11',
        volumeUsd: '50',
      }))
    );
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('api.geckoterminal.com')) {
        return { ok: false, status: 429, text: async () => '' };
      }
      if (url.includes('api.dexscreener.com/latest/dex/pairs')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            pair: {
              chainId: 'solana',
              dexId: 'raydium',
              pairAddress,
              labels: [],
              quoteToken: { address: quoteAddress },
              baseToken: { address: 'BaseToken111', symbol: 'TEST' },
            },
          }),
        };
      }
      if (url.includes('io.dexscreener.com/dex/chart/amm/v3/solamm/bars/')) {
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () =>
            binary.buffer.slice(
              binary.byteOffset,
              binary.byteOffset + binary.byteLength
            ),
        };
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const res = await callHandler({
      network: 'solana',
      pool: pairAddress,
      kind: 'minute',
      aggregate: '15',
      limit: '1000',
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['x-ohlcv-source']).toBe('dexscreener');
    const body = JSON.parse(res.body);
    const list = body.data.attributes.ohlcv_list;
    expect(list).toHaveLength(12);
    expect(list[0][4]).toBeCloseTo(0.11);
    expect(list[0][5]).toBe(50);
    expect(fetchMock.mock.calls.length).toBe(3);
  });

  it('rejects unsupported kind/aggregate combinations', async () => {
    const res = await callHandler({
      network: 'solana',
      pool: 'ProxyTestPool111111111111111111111111111111',
      kind: 'hour',
      aggregate: '30',
      limit: '1000',
    });
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toBe('invalid_params');
  });
});
