import type { TokenPair } from '../types/chart';

export interface RugCheckRisk {
  name: string;
  description: string;
  level: 'danger' | 'warn' | 'info';
  score: number;
}

export interface RugCheckSummary {
  supported: boolean;
  mint: string;
  score: number | null;
  status: 'SAFE' | 'WARN' | 'DANGER' | 'UNKNOWN';
  top10HoldersPct: number | null;
  mintAuthorityRenounced: boolean | null;
  freezeAuthorityRenounced: boolean | null;
  lpLockedPct: number | null;
  rugged: boolean;
  risks: RugCheckRisk[];
  fetchedAt: number;
}

const RUGCHECK_BASE = 'https://api.rugcheck.xyz/v1/tokens';
const CACHE_TTL_MS = 120_000;
const rugCheckCache = new Map<string, RugCheckSummary>();

/** Clear the 120s RugCheck cache (primarily for tests or forced refresh). */
export function clearRugCheckCache(): void {
  rugCheckCache.clear();
}

interface RugCheckRawRisk {
  name?: string;
  description?: string;
  level?: string;
  score?: number;
}

interface RugCheckRawHolder {
  address?: string;
  owner?: string;
  pct?: number;
  insider?: boolean;
  isLp?: boolean;
}

interface RugCheckRawMarket {
  pubkey?: string;
  marketType?: string;
  lp?: {
    lpLockedPct?: number;
    lpMint?: string;
    base?: string;
    quote?: string;
  };
}

interface RugCheckRawReport {
  rugged?: boolean;
  score?: number;
  score_normalised?: number;
  mintAuthority?: string | null;
  freezeAuthority?: string | null;
  token?: {
    mintAuthority?: string | null;
    freezeAuthority?: string | null;
  };
  topHolders?: RugCheckRawHolder[];
  markets?: RugCheckRawMarket[];
  risks?: RugCheckRawRisk[];
  knownAccounts?: Record<string, { name?: string; type?: string }>;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeRiskLevel(level?: string): 'danger' | 'warn' | 'info' {
  const lc = (level ?? '').toLowerCase();
  if (lc === 'danger' || lc === 'critical' || lc === 'error') return 'danger';
  if (lc === 'warn' || lc === 'warning') return 'warn';
  return 'info';
}

const LEVEL_RANK: Record<'danger' | 'warn' | 'info', number> = {
  danger: 3,
  warn: 2,
  info: 1,
};

function parseRugCheckReport(mint: string, data: RugCheckRawReport): RugCheckSummary {
  const rugged = Boolean(data.rugged);

  const normalizedScore =
    typeof data.score_normalised === 'number' && Number.isFinite(data.score_normalised)
      ? data.score_normalised
      : null;
  const rawScore =
    typeof data.score === 'number' && Number.isFinite(data.score)
      ? data.score
      : null;
  const score = normalizedScore ?? rawScore;

  let mintAuthorityRenounced: boolean | null = null;
  if (data.token && 'mintAuthority' in data.token) {
    mintAuthorityRenounced = data.token.mintAuthority === null;
  } else if ('mintAuthority' in data) {
    mintAuthorityRenounced = data.mintAuthority === null;
  }

  let freezeAuthorityRenounced: boolean | null = null;
  if (data.token && 'freezeAuthority' in data.token) {
    freezeAuthorityRenounced = data.token.freezeAuthority === null;
  } else if ('freezeAuthority' in data) {
    freezeAuthorityRenounced = data.freezeAuthority === null;
  }

  // Collect known LP/AMM addresses so we exclude liquidity pools from top-10 holder concentration
  const lpAddresses = new Set<string>();
  let lpLockedPct: number | null = null;
  for (const m of data.markets ?? []) {
    if (m.pubkey) lpAddresses.add(m.pubkey);
    if (m.lp?.lpMint) lpAddresses.add(m.lp.lpMint);
    if (m.lp?.base) lpAddresses.add(m.lp.base);
    if (m.lp?.quote) lpAddresses.add(m.lp.quote);
    const locked = m.lp?.lpLockedPct;
    if (typeof locked === 'number' && Number.isFinite(locked)) {
      const clamped = Math.max(0, Math.min(100, locked));
      lpLockedPct = lpLockedPct === null ? clamped : Math.max(lpLockedPct, clamped);
    }
  }
  if (data.knownAccounts) {
    for (const [addr, info] of Object.entries(data.knownAccounts)) {
      const t = (info?.type ?? '').toUpperCase();
      const n = (info?.name ?? '').toLowerCase();
      if (t === 'AMM' || t === 'LP' || n.includes('raydium') || n.includes('pump.fun amm') || n.includes('liquidity')) {
        lpAddresses.add(addr);
      }
    }
  }

  let top10HoldersPct: number | null = null;
  if (Array.isArray(data.topHolders) && data.topHolders.length > 0) {
    const nonLpHolders = data.topHolders.filter((h) => {
      if (h.isLp) return false;
      if (h.address && lpAddresses.has(h.address)) return false;
      if (h.owner && lpAddresses.has(h.owner)) return false;
      return typeof h.pct === 'number' && Number.isFinite(h.pct) && h.pct >= 0;
    });
    const sum = nonLpHolders
      .slice(0, 10)
      .reduce((acc, h) => acc + (h.pct ?? 0), 0);
    top10HoldersPct = Math.max(0, Math.min(100, Number(sum.toFixed(2))));
  }

  const risks: RugCheckRisk[] = (data.risks ?? [])
    .filter((r) => Boolean(r?.name))
    .map((r) => ({
      name: String(r.name),
      description: String(r.description ?? ''),
      level: normalizeRiskLevel(r.level),
      score: typeof r.score === 'number' && Number.isFinite(r.score) ? r.score : 0,
    }))
    .sort((a, b) => {
      const diff = LEVEL_RANK[b.level] - LEVEL_RANK[a.level];
      if (diff !== 0) return diff;
      return b.score - a.score;
    })
    .slice(0, 4);

  const hasDangerRisk = risks.some((r) => r.level === 'danger');
  const hasWarnRisk = risks.some((r) => r.level === 'warn');

  let status: RugCheckSummary['status'] = 'SAFE';
  if (
    rugged ||
    hasDangerRisk ||
    (normalizedScore !== null && normalizedScore >= 60) ||
    (top10HoldersPct !== null && top10HoldersPct >= 45)
  ) {
    status = 'DANGER';
  } else if (
    hasWarnRisk ||
    (top10HoldersPct !== null && top10HoldersPct >= 25) ||
    mintAuthorityRenounced === false
  ) {
    status = 'WARN';
  }

  return {
    supported: true,
    mint,
    score,
    status,
    top10HoldersPct,
    mintAuthorityRenounced,
    freezeAuthorityRenounced,
    lpLockedPct,
    rugged,
    risks,
    fetchedAt: Date.now(),
  };
}

/**
 * Fetch free public RugCheck on-chain safety report for Solana SPL tokens (cached 120s).
 * Returns `{ supported: false, status: 'UNKNOWN', ... }` immediately for non-Solana chains.
 */
export async function fetchRugCheck(pair: TokenPair): Promise<RugCheckSummary> {
  const mint = pair.baseToken?.address ?? '';
  if (pair.chainId.toLowerCase() !== 'solana' || !mint) {
    return {
      supported: false,
      mint,
      score: null,
      status: 'UNKNOWN',
      top10HoldersPct: null,
      mintAuthorityRenounced: null,
      freezeAuthorityRenounced: null,
      lpLockedPct: null,
      rugged: false,
      risks: [],
      fetchedAt: Date.now(),
    };
  }

  const cacheKey = mint.toLowerCase();
  const cached = rugCheckCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const encodedMint = encodeURIComponent(mint);
  let data: RugCheckRawReport | null = null;

  try {
    data = await fetchJsonWithTimeout<RugCheckRawReport>(
      `${RUGCHECK_BASE}/${encodedMint}/report`,
      4500
    );
  } catch {
    try {
      data = await fetchJsonWithTimeout<RugCheckRawReport>(
        `${RUGCHECK_BASE}/${encodedMint}/report/summary`,
        4500
      );
    } catch {
      data = null;
    }
  }

  if (!data) {
    return {
      supported: true,
      mint,
      score: null,
      status: 'UNKNOWN',
      top10HoldersPct: null,
      mintAuthorityRenounced: null,
      freezeAuthorityRenounced: null,
      lpLockedPct: null,
      rugged: false,
      risks: [],
      fetchedAt: Date.now(),
    };
  }

  const summary = parseRugCheckReport(mint, data);
  rugCheckCache.set(cacheKey, summary);
  return summary;
}
