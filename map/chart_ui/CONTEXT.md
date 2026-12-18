# Chart, Studio UI & PWA

## Purpose

Renders the mobile-ready PWA TradingView-style memecoin chart, synchronized oscillator panes, Pine Script drawing overlays, TopBar controls, 10 Confluence Presets, Trade Brief & `$1,000` Backtester drawers/modals, search/history, indicator library, settings modal, and dockable Pine Editor drawer.

## Inputs

- Reference: [../../_shared/decisions.md](../../_shared/decisions.md)
- State root: `src/App.tsx`
- PWA manifest: `public/manifest.json`
- Components: `src/components/TradingChart.tsx`, `src/components/TopBar.tsx`, `src/components/TradeBriefModal.tsx`, `src/components/TradePlannerPopover.tsx`, `src/components/BacktesterModal.tsx`, `src/components/TokenSearchModal.tsx`, `src/components/IndicatorLibraryModal.tsx`, `src/components/IndicatorSettingsModal.tsx`, `src/components/PineEditorDrawer.tsx`

## Key Responsibilities

- **App Orchestration (`src/App.tsx`)**: Owns active `TokenPair`, `Timeframe`, `DisplayMode` (`price` / `mcap`), candle history + infinite scroll-left prepending, fast `1750ms` live tick subscription decoupled from a `7000ms` intra-bar Pine worker throttle (instant on pair/tf/settings/new-bar changes), **10 Confluence Presets** (including `Fib Sniper`, `Camarilla`, `Dip-Buy + Div`, `Dip-Buy + Path`), stale-guarded background `fetchRugCheck(selectedPair)`, `Trade Brief`, `Trade Planner`, non-blocking `computeMtfConfluence`, `Backtester` + `Auto-Tune` modal state, and recently viewed token recording.
- **Chart Canvas (`src/components/TradingChart.tsx`)**:
  - Lightweight Charts v5 candlestick + volume + overlay plots/markers + synchronized lower oscillator panes.
  - `PineDrawingsPrimitive` (`ISeriesPrimitive`) renders `PineBox[]` and `PineLine[]` across `'bottom'` (boxes/lines) and `'top'` (labels) pane views with structural candle comparison (avoiding redundant intra-bar redraws), off-screen endpoint extrapolation, viewport culling, and Left/Right label alignment (`memepine_label_align`, default Left); dynamic `rightOffset` inspects both `boxes` and `lines` (`xloc === 'bar_index'`).
  - On-chart **2-Buy Trade Planner R:R Overlay** (green Reward Box, red Risk Box, and 5 labeled price lines `BUY 1`, `BUY 2`, `STOP`, `TP1`, `TP2` when `activeTradePlan` is open) and bottom-left translucent **`5m · 15m · 1h` MTF Confluence HUD strip** (`data-testid="mtf-strip"`, clickable to switch timeframe, auto-hides when planner is open on mobile).
  - Viewport stability: `fitContent()` runs only on pair/timeframe switch (or Fit All); main↔oscillator range sync uses re-entrancy guard + tolerance; prepending older bars shifts `visibleLogicalRange` by `+prependedCount`; live ticks use incremental `series.update()` guarded by structural history spot-checks (falling back to full `setData()` without resetting viewport if scale/history changed).
- **Mobile + PWA & Controls**:
  - `public/manifest.json`, `h-dvh` safe-area insets, responsive 2-row mobile TopBar (`390×844` zero horizontal overflow), viewport-clamped dropdowns, and `16px` mobile inputs.
  - `TopBar.tsx`: Responsive wrapping desktop TopBar (`md:flex-wrap md:min-h-12`, quick-pick pills removed, `MCAP / LIQ / 24H VOL / LIVE` stats gated to `min-[1720px]:flex`) with clickable RugCheck safety shield pill (`data-testid="safety-pill"`, `SAFE`/`WARN`/`RISK`, opens Brief) so all controls (`Token selector`, `safety-pill`, `1m/5m/15m/30m/1h/4h/1d`, `Price/MCAP`, `Log`, 10 Confluence Presets, `Brief`, `Plan`, `$1K Backtest`, `History`, `Fit All`, `Indicators`, `Import Pine`, `Pine Editor`) stay 100% reachable with zero right-edge clipping across `390px`–`1920px+`.
  - `TradeBriefModal.tsx`: Slide-over drawer / mobile bottom sheet displaying Verdict banner, On-Chain Safety RugCheck card (`data-testid="rugcheck-card"`), Attention Velocity card (`data-testid="attention-card"`), 1-Tap Research Links (`data-testid="research-links"`), Buy Zones, TP Ladder, 5m Engine strip, and Live Flow & Socials check.
  - `TradePlannerPopover.tsx`: Compact floating card / mobile bottom sheet with `50/50 Zone` vs `40/60 Confirm` mode toggle, editable Max Risk & Buy1/Buy2/Stop/TP1/TP2, `Auto-Snap`, and live `Blended R:R`.
  - `BacktesterModal.tsx`: Interactive `$1,000` strategy leaderboard, Walk-Forward **`Auto-Tune (70/30)`** card (`EDGE CONFIRMED` / `WEAK EDGE` / `UNTRADEABLE CHOP — SKIP` + 1-click `Apply Tuned Settings`), configurable capital & DEX fee %, expandable trade-by-trade logs, and 1-click "Load Preset on Chart".
  - `TokenSearchModal.tsx`, `IndicatorLibraryModal.tsx`, `IndicatorSettingsModal.tsx`, `PineEditorDrawer.tsx`: Search/history, 17-script catalog + `.pine` importer, dynamic `PineInputDef` settings, and live code editor.

## Check

Run `npm run build && npm test` (0 TypeScript/Vite errors; verify desktop `1280×800` and mobile `390×844` in browser without stopping port `5173`).
