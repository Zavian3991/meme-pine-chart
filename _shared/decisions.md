# Architectural Decisions

Settled trade-offs for MemePine Chart. Revisit only when a constraint changes, and record the new decision here.

## 1. Non-Invasive Codebase Overlay
- **Decision**: Mount `AGENTS.md`, `CONTEXT.md`, `_shared/`, `map/`, and `_tools/` alongside Vite's `src/` and `public/`.
- **Why**: Vite, TypeScript (`tsconfig.app.json`), and Vitest expect `src/` at the repo root; moving application code would break tooling and imports.

## 2. Lightweight Charts v5 + `ISeriesPrimitive` (Left-Default Labels & Z-Order)
- **Decision**: Render candlesticks, volume, plots, markers, and synchronized oscillator panes with `lightweight-charts` v5, and render Pine `box.*` / `line.*` objects via a custom `ISeriesPrimitive` canvas overlay (`PineDrawingsPrimitive` in `src/components/TradingChart.tsx`) with separate `'bottom'` (boxes/lines behind candles) and `'top'` (crisp labels) pane views, plus user-toggleable Left/Right label alignment (`memepine_label_align`, defaulting to Left).
- **Why**: Keeps zone labels readable and away from the right-edge live candles and price scale while staying locked to time/price coordinates at 60fps with off-screen endpoint extrapolation and viewport culling.

## 3. Web Worker Offloading, Intra-Bar Throttling & Performance Caching
- **Decision**: Execute all active Pine Script indicators off the main thread in `src/workers/pineWorker.ts` via `src/pine/workerClient.ts`, with AST parse caching, fast `na(x)` handling, pre-allocated buffers in Volume Profile / backtester VPVR, a `7000ms` intra-bar Pine recalc throttle in `src/App.tsx` (instant on pair/tf/settings/new-bar changes), and structural candle comparison in `PineDrawingsPrimitive.setDrawings` (`src/components/TradingChart.tsx`).
- **Why**: Eliminated a 99× bottleneck in ChartPrime S/R Re-test Finder (16.5× faster overall) and decoupled fast `1750ms` live price ticks from heavy indicator recomputation + redundant canvas redraws so panning and live price updates stay silky-smooth at ~60fps.

## 4. Deep Market History & Fast Live Price Sync: GeckoTerminal `limit=1000`, `30m` Resampling & `1750ms` Live Poll
- **Decision**:
  - Request `limit=1000` bars on initial `fetchOHLCV` (`cache: 'no-store'`, in-flight dedupe + 15s live-result cache + up to 2 backoff retries on HTTP 429/5xx, `clearOhlcvCache()`, 600-bar simulated fallback only after retries fail).
  - Support infinite scroll-left pagination via `fetchOlderOHLCV(..., beforeTimestamp)` while preserving visible logical range on prepend.
  - Construct live `'30m'` candles by fetching GeckoTerminal `minute?aggregate=15&limit=1000` and aggregating pairs into exact 1800s buckets (`resampleOHLCV`).
  - Poll live ticks against the exact DexScreener pool endpoint `/pairs/{chainId}/{pairAddress}` every **`1750ms`** with `cache: 'no-store'`, a `150ms` fast initial sync on load, `3000ms` timeout, monotonic timestamp clamping, OHLC invariants, zero fabricated live-tick volume, 2-poll confirmation guard for single-tick outliers (>+60% / <-40%), hard outlier rejection (>50×/<0.02×), no-op tick skipping, and structural mixed-scale guard in `TradingChart.tsx` (`update()` vs full `setData()`).

## 5. 17 Built-In Community Indicators & 10 Curated Confluence Presets
- **Decision**: Bundle 17 authentic Pine v5 scripts in `src/data/communityIndicators.ts` (including `vpvr-isolated-peaks`, `tv-default-confluence`, `multi-divergence-overlay`, `liquidity-scenario-path`, `vpvr-fib-vol-sniper`, and `camarilla-vwap-vpvr` for auto-session Camarilla `S4/S3/R3/R4` + Session VWAP + 100-bin VPVR HVN confluence) plus 10 one-click TopBar presets (including `Fib Sniper`, `Camarilla`, `Dip-Buy + Div`, and `Dip-Buy + Path`).
- **Why**: Traders get instant zero-config signal stacks with clean chart readability while still being able to inspect, edit, or import any custom Pine v4/v5/v6 script.

## 6. 100% Client-Side RugCheck Safety, Trade Brief, 2-Buy Trade Planner, MTF Confluence & `$1,000` Backtester + Walk-Forward Auto-Tune
- **Decision**: Run Solana public RugCheck safety (`src/services/rugCheck.ts`, 120s cache), multi-timeframe `Trade Brief` with Attention Velocity & 1-tap Terminal/X research links (`src/services/tradeBrief.ts`), 2-Buy `Trade Planner` (`src/services/tradePlanner.ts`), live `5m · 15m · 1h` `MTF Confluence` (`src/services/mtfConfluence.ts`, 60s per-pair cache, 300-bar slices), and 7-strategy causal `$1,000` backtests + 70/30 Walk-Forward `Auto-Tune` (`src/services/backtester.ts`) directly in the browser using the Web Worker + public DexScreener/GeckoTerminal/RugCheck APIs.
- **Why**: Zero backend infrastructure, `$0` API cost, works identically on desktop and mobile/Vercel deployments. Multi-timeframe callers (`tradeBrief.ts`, `mtfConfluence.ts`) run worker batches sequentially so `workerClient.ts` coalescing never supersedes one timeframe with another.

## 7. Mobile-First PWA & `localStorage` Persistence
- **Decision**: Ship `public/manifest.json`, `h-dvh` safe-area layout, responsive 2-row mobile TopBar, viewport-clamped dropdowns, and `16px` mobile inputs for smooth iOS/Android PWA installation on Vercel; persist user indicators, active indicators, watchlist, recently viewed tokens (capped at 25), and settings under `memepine:v1:*` keys in `src/services/storage.ts`.
- **Why**: Full trading workflow on phones without zoom quirks, layout clipping, or backend accounts.
