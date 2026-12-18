# Pine Script Engine & Indicator Catalog

## Purpose

Lexes, parses, and executes TradingView Pine Script v4/v5/v6 indicators over OHLCV candle arrays, offloads execution to a Web Worker, and ships 17 built-in community indicators.

## Inputs

- Reference: [../../_shared/decisions.md](../../_shared/decisions.md)
- Types: `src/types/chart.ts`, `src/types/pine.ts`
- Engine: `src/pine/lexer.ts`, `src/pine/parser.ts`, `src/pine/ta.ts`, `src/pine/runtime.ts`, `src/pine/index.ts`
- Worker bridge: `src/workers/pineWorker.ts`, `src/pine/workerClient.ts`
- Catalog: `src/data/communityIndicators.ts`

## Key Responsibilities

- **Lexer & Parser (`lexer.ts`, `parser.ts`)**: Indentation-aware Pine v4/v5/v6 grammar supporting `switch`, `for ... in`, UDTs (`type` + generic `array<T>`), multi-line tuple destructuring, typed declarations, and AST parse caching.
- **TA Library (`ta.ts`)**: `ta.ema`, `ta.sma`, `ta.rma`, `ta.wma`, `ta.atr`, `ta.rsi`, `ta.mfi`, `ta.obv`, `ta.vwap`, `ta.pivothigh`/`pivotlow`, `ta.highest`/`lowest`, `ta.crossover`/`crossunder`, etc.
- **Runtime (`runtime.ts`)**: Per-call-site persistent `var` storage inside functions, `array.*`, `barstate.*`, `box.*`, `line.*`, `plot`, `plotshape`, `hline`, `fill`, `bgcolor`; emits `PineExecutionResult` (`plots`, `markers`, `hlines`, `fills`, `bgColors`, `boxes`, `lines`, `errors`, `warnings`).
- **Worker (`pineWorker.ts`, `workerClient.ts`)**: Executes indicator batches off the main thread so 1,000-bar charts stay at 60fps (coalesces rapid chart updates; multi-TF callers run batches sequentially).
- **17 Built-In Community Indicators (`communityIndicators.ts`)**:
  - `ut-bot-alerts`, `supertrend`, `squeeze-momentum`, `wavetrend-oscillator`, `hull-suite`, `memecoin-ema-ribbon`, `smart-money-bos`, `vwap-std-bands`, `luxalgo-order-blocks`, `luxalgo-volume-profile`, `chartprime-sr-retest`, `vpvr-isolated-peaks`, `tv-default-confluence`, `multi-divergence-overlay` (**Multi-Divergence (RSI + MFI + OBV)** with 3-swing memory, OS/OB filter, `~BULL`/`~BEAR` early warnings, exact `R+M+O` tags, and stop-loss line), `liquidity-scenario-path` (**Liquidity Scenario Path [Live + Past]** v2 with VPVR peak snapping & `(X/Y HIT)` grading), `vpvr-fib-vol-sniper` (**VPVR + Fib Volume Sniper**, 120-bin HVN + Auto-Fib `Z1 (40%)`/`Z2 (60%)` shelves, overhead LVN air-pocket `STOP`/`TP1`/`TP2` ladder, active volume filter `WAIT (LOW VOL)`/`Z1 BUY`/`A+ SNIPER ★`, `< 20ms` on 500 bars), and `camarilla-vwap-vpvr` (**Camarilla + VWAP/VPVR Sniper**, auto-session `Daily`/`4H` Camarilla `S4/S3/R3/R4` clamped `> 0`, 100-bin VPVR HVN `±4%` confluence, Session VWAP plot, and causal `S3 BUY`/`R4 BREAK`/`S4 STOP` signals, `< 20ms` on 500 bars).

## Check

Run `npx tsc -b && npm test` (`src/pine/__tests__/pine.test.ts` must pass with 0 errors, all 17 built-in scripts executing cleanly, and `< 70ms` 1,000-candle benchmarks).
