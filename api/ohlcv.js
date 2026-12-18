// Same-origin OHLCV proxy for the deployed site.
// Vercel caches successful responses at the edge (s-maxage), so popular
// pool/timeframe lookups are shared across visitors and do not burn each
// visitor's GeckoTerminal IP rate-limit bucket. Client falls back to direct
// GeckoTerminal requests if this function is unavailable or fails.

const GECKO_BASE = 'https://api.geckoterminal.com/api/v2';
const ALLOWED_KINDS = new Set(['minute', 'hour', 'day']);
const ALLOWED_AGGREGATES = new Set(['1', '5', '15', '30', '60', '240', '1440']);
const NETWORK_RE = /^[a-z0-9_-]{2,32}$/;
const POOL_RE = /^[A-Za-z0-9:_+=.%-]{8,180}$/;

function send(res, status, payload, cacheControl) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(typeof payload === 'string' ? payload : JSON.stringify(payload));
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
  const pool = params.get('pool') || '';
  const kind = params.get('kind') || '';
  const aggregate = params.get('aggregate') || '';
  const limitRaw = params.get('limit') || '1000';
  const beforeRaw = params.get('before');

  if (
    !NETWORK_RE.test(network) ||
    !POOL_RE.test(pool) ||
    pool.includes('..') ||
    !ALLOWED_KINDS.has(kind) ||
    !ALLOWED_AGGREGATES.has(aggregate) ||
    !/^\d{1,4}$/.test(limitRaw)
  ) {
    return send(res, 400, { error: 'invalid_params' }, 'no-store');
  }

  const limit = Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    return send(res, 400, { error: 'invalid_limit' }, 'no-store');
  }

  const upstream = new URL(
    `${GECKO_BASE}/networks/${encodeURIComponent(network)}/pools/${encodeURIComponent(
      pool
    )}/ohlcv/${kind}`
  );
  upstream.searchParams.set('aggregate', aggregate);
  upstream.searchParams.set('limit', String(limit));
  upstream.searchParams.set('currency', 'usd');
  if (beforeRaw !== null && beforeRaw !== '') {
    if (!/^\d{1,12}$/.test(beforeRaw)) {
      return send(res, 400, { error: 'invalid_before' }, 'no-store');
    }
    upstream.searchParams.set('before_timestamp', beforeRaw);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const upstreamRes = await fetch(upstream.toString(), {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'MemePineChart/1.0',
      },
    });
    const body = await upstreamRes.text();
    if (!upstreamRes.ok) {
      const status = upstreamRes.status === 404 ? 404 : upstreamRes.status === 429 ? 503 : 502;
      return send(
        res,
        status,
        { error: `gecko_http_${upstreamRes.status}` },
        'no-store'
      );
    }
    // Keep browser caching modest and let Vercel's edge cache shoulder the load.
    return send(
      res,
      200,
      body,
      'public, max-age=30, s-maxage=45, stale-while-revalidate=240'
    );
  } catch {
    return send(res, 504, { error: 'upstream_timeout' }, 'no-store');
  } finally {
    clearTimeout(timer);
  }
}
