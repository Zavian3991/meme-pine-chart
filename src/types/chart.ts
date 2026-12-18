/**
 * Core market data and charting types for MemePine.
 */

/** Single OHLCV candlestick bar with Unix timestamp in seconds. */
export interface OHLCVCandle {
  /** Unix timestamp in seconds (UTC). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Supported chart bar timeframes. */
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d';

/** Whether chart Y-axis values represent token price in USD or Market Cap in USD. */
export type DisplayMode = 'price' | 'mcap';

/** Token metadata for a DEX pair's base token. */
export interface TokenInfo {
  address: string;
  name: string;
  symbol: string;
}

/** Token metadata for a DEX pair's quote token. */
export interface QuoteTokenInfo {
  symbol: string;
  address?: string;
  name?: string;
}

/** A memecoin DEX trading pair (compatible with DexScreener & GeckoTerminal). */
export interface TokenPair {
  /** Chain identifier, e.g. 'solana', 'ethereum', 'base', 'bsc', 'arbitrum'. */
  chainId: string;
  /** DEX identifier, e.g. 'raydium', 'uniswap', 'pumpswap', 'orca', 'aerodrome'. */
  dexId: string;
  /** On-chain pool / pair address. */
  pairAddress: string;
  baseToken: TokenInfo;
  quoteToken: QuoteTokenInfo;
  priceUsd: number;
  fdv: number;
  marketCap: number;
  priceChange24h: number;
  liquidityUsd: number;
  volume24h: number;
  logoUrl?: string;
}

/** Result returned when loading OHLCV candles for a pair. */
export interface OHLCVFetchResult {
  candles: OHLCVCandle[];
  /** True when live API failed/rate-limited and realistic simulated candles are served. */
  isSimulated: boolean;
  source: 'geckoterminal' | 'simulated';
  /**
   * Set when the requested pool address was dead/unknown and the candles were
   * instead loaded from this resolved live pool for the same token.
   */
  resolvedPair?: TokenPair;
  /**
   * True when live OHLCV could not be refreshed but recent real candles for
   * this pool were reused instead of falling back to simulated candles.
   */
  isStale?: boolean;
}
