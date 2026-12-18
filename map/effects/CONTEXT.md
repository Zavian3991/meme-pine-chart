# Cross-Cutting Effects & Blast Radius

Use this matrix before editing shared contracts or core modules to see every downstream file and test affected.

## Impact Matrix

| If you edit… | Downstream consumers to check | Required verification |
|---|---|---|
| `src/types/chart.ts` (`Timeframe`, `TokenPair`, `OHLCVCandle`) | `src/services/marketData.ts`, `src/services/tradeBrief.ts`, `src/services/backtester.ts`, `src/services/storage.ts`, `src/components/TopBar.tsx`, `src/components/TradingChart.tsx`, `src/App.tsx` | `npm run build && npm test` |
| `src/types/pine.ts` (`PineExecutionResult`, `PineBox`, `PineLine`, `PineInputDef`) | `src/pine/runtime.ts`, `src/pine/index.ts`, `src/workers/pineWorker.ts`, `src/services/tradeBrief.ts`, `src/services/backtester.ts`, `src/components/TradingChart.tsx`, `src/components/IndicatorSettingsModal.tsx` | `npm run build && npm test` |
| `src/pine/lexer.ts`, `parser.ts`, `ta.ts`, `runtime.ts` | `src/pine/index.ts`, `src/workers/pineWorker.ts`, all 17 scripts in `src/data/communityIndicators.ts`, `src/services/tradeBrief.ts`, `src/services/backtester.ts` | `npm test` (0 errors & `< 70ms` benchmarks across all 17 built-ins) |
| `src/data/communityIndicators.ts` | `src/App.tsx` (10 presets & default active IDs), `src/services/tradeBrief.ts` (label/plot extraction), `src/services/backtester.ts` (signal extraction), `src/components/IndicatorLibraryModal.tsx`, `src/pine/__tests__/pine.test.ts` | `npm test && npm run build` |
| `src/services/marketData.ts` | `src/App.tsx`, `src/services/tradeBrief.ts`, `src/services/tradePlanner.ts`, `src/services/mtfConfluence.ts`, `src/services/backtester.ts`, `src/components/TokenSearchModal.tsx`, `src/services/storage.ts` | `npm test && npm run build` |
| `src/services/rugCheck.ts`, `tradeBrief.ts`, `tradePlanner.ts`, `mtfConfluence.ts`, or `backtester.ts` | `src/App.tsx`, `src/components/TopBar.tsx` (`safety-pill`), `src/components/TradeBriefModal.tsx`, `src/components/TradePlannerPopover.tsx`, `src/components/TradingChart.tsx`, `src/components/BacktesterModal.tsx`, `src/services/__tests__/services.test.ts` | `npm test && npm run build` |
| `src/services/storage.ts` | `src/App.tsx`, `src/components/TopBar.tsx`, `src/components/TokenSearchModal.tsx`, `src/components/IndicatorLibraryModal.tsx` | `npm test && npm run build` |
| `src/components/TradingChart.tsx` | `src/App.tsx` (props, `onLoadMoreHistory`, `visibleLogicalRange` stability, `PineDrawingsPrimitive` `'bottom'`/`'top'` views & `memepine_label_align`) | `npm run build` + desktop/mobile browser check (0 console errors) |

## Check

After any cross-cutting edit, run `npm run build && npm test` and `python3 -I _tools/links.py && python3 -I _tools/walk.py`.
