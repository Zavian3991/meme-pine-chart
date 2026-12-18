# Market Data, Analysis Engines & Persistence

## Purpose

Defines the shared TypeScript contracts, fetches live DEX memecoin data & order flow with resilient fallbacks, runs client-side `Trade Brief` and `$1,000` strategy backtests, and persists workspace state to `localStorage`.

## Inputs

- Reference: [../../_shared/decisions.md](../../_shared/decisions.md)
- Types: `src/types/chart.ts`, `src/types/pine.ts`
- Services: `src/services/marketData.ts`, `src/services/rugCheck.ts`, `src/services/tradeBrief.ts`, `src/services/tradePlanner.ts`, `src/services/mtfConfluence.ts`, `src/services/backtester.ts`, `src/services/storage.ts`
- Tests: `src/services/__tests__/services.test.ts`

## Key Responsibilities

- **Shared Types (`src/types/chart.ts`, `src/types/pine.ts`)**:
  - `Timeframe`: `'1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d'`.
  - `PineExecutionResult`: `metadata`, `plots`, `markers`, `hlines`, `fills`, `bgColors`, `boxes`, `lines`, `errors`, `warnings`.
- **Market Data (`src/services/marketData.ts`)**:
  - `searchMemecoins(query)` & `getPopularMemecoins()`: DexScreener search/token lookup with curated 9-token fallback (`POPULAR_MEMECOINS`).
  - `fetchOHLCV(pair, timeframe)` & `clearOhlcvCache()`: GeckoTerminal `limit=1000` (`cache: 'no-store'`) with in-flight request deduplication, 15s live-result cache, up to 2 backoff retries on HTTP 429/5xx, and 600-bar seeded simulator fallback (`isSimulated`) only after retries fail.
  - `fetchOlderOHLCV(pair, timeframe, beforeTimestamp)`: GeckoTerminal `before_timestamp` infinite scroll-left pagination returning `{ candles, hasMore }`.
  - `resampleOHLCV(candles, 1800)`: Aggregates GeckoTerminal 15m bars into exact live 30m OHLCV candles.
  - `scaleCandlesToMarketCap(candles, pair)`: Scales OHLC prices by implied supply (`marketCap / priceUsd`) while keeping USD volume intact.
  - `subscribeLiveTick(options)`: Exact-pool DexScreener polling every `1750ms` (`cache: 'no-store'`, `150ms` fast initial sync, `3000ms` timeout, in-flight guard) with monotonic timestamp clamping, OHLC invariants, zero fabricated live-tick volume, 2-poll outlier wick confirmation (>+60% / <-40%), hard >50×/<0.02× outlier rejection, and no-op tick skipping.
  - `fetchTokenSocialsAndFlow(pair)`: Aggregates DexScreener 1h/24h buys/sells, volume, boosts, websites, and socials, classifying `socialsHealth` (`'strong' | 'thin' | 'none'`).
- **On-Chain Safety (`src/services/rugCheck.ts`)**:
  - `fetchRugCheck(pair)`: Free public Solana RugCheck `/report` (with `/report/summary` fallback, 120s per-mint cache) computing `SAFE`/`WARN`/`DANGER`/`UNKNOWN` status, LP-excluded Top-10 holders %, LP locked %, mint/freeze authority renounced checks, and top 4 severity-sorted risks (non-Solana returns `{ supported: false, status: 'UNKNOWN' }` immediately).
- **1-Tap Trade Brief (`src/services/tradeBrief.ts`)**:
  - `generateTradeBrief(pair, displayMode)`: Fetches 15m/5m OHLCV + socials/flow + `fetchRugCheck(pair)` in parallel, runs 15m (`vpvr-isolated-peaks`, `luxalgo-order-blocks`) and 5m (`tv-default-confluence` 4/4 & Runner 3/4) sequentially in the Web Worker, clusters confluent demand zones, builds the TP ladder, computes `computeAttentionVelocity(flow)` (0–100 `SURGING`/`ACTIVE`/`COOLING`/`QUIET`), attaches `getResearchLinks(pair)` (`X Search (CA)`, `Axiom`, `GMGN`, `FOMO`, `DexScreener`, `RugCheck`, `Pump.fun`), and synthesizes `TradeBriefReport`.
- **2-Buy Trade Planner (`src/services/tradePlanner.ts`)**:
  - `recalculateTradePlan(input)`: Pure dollar-weighted `50_50_zone` / `40_60_confirm` scale-in sizing, exact risk-to-stop sizing, 50/50 TP1+TP2 projected profits, and `blendedRR`.
  - `buildAutoTradePlan(candles, pair, displayMode, maxRiskUsd, mode)`: Auto-snaps Buy 1 / Buy 2 / Stop / TP1 / TP2 to live VPVR+Fib & LuxAlgo Order Blocks (with ATR fallback).
- **Live MTF Confluence (`src/services/mtfConfluence.ts`)**:
  - `computeMtfConfluence(pair)`: 60s per-pair cached `5m · 15m · 1h` confluence engine running sequential 300-bar worker batches (`tv-default-confluence`, `luxalgo-order-blocks`, `multi-divergence-overlay`) to emit per-TF bias/badge, alignment count, and higher-TF resistance warnings.
- **In-App `$1,000` Backtester & Walk-Forward Auto-Optimizer (`src/services/backtester.ts`)**:
  - `runTokenBacktest(candles, pair, timeframe, displayMode, config?)`: Runs all 9 required indicators in a single Web Worker batch + strictly causal 250-row VPVR peaks, simulates 7 active strategies + `Buy & Hold` with compounding round-trip fees, and ranks by `endBalance`.
  - `runWalkForwardAutoTune(candles, pair, timeframe, displayMode, config?)`: 70% In-Sample grid-search across 16 parameter variants (`Dip-Buy Stack`, `TV Default A+`, `Safe Retest (R★)`) in 1 worker batch -> blind 30% Out-of-Sample validation (`EDGE_CONFIRMED` / `WEAK_EDGE` / `UNTRADEABLE_CHOP`).
- **Storage (`src/services/storage.ts`)**:
  - `localStorage` (`memepine:v1:*`) for user indicators, active indicators, watchlist, recently viewed tokens (`RecentTokenEntry`, capped at 25), and `UserSettings`, plus `.pine` export/import helpers.

## Check

Run `npx tsc -b && npm test` (`src/services/__tests__/services.test.ts` must pass with 0 errors).
