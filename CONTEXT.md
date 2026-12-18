# MemePine Chart — Workspace Contract

## Purpose

TradingView-grade, mobile-ready PWA memecoin charting studio (deployed statically to Vercel with `$0` backend/API cost) where traders load live DEX pairs (Solana, Ethereum, Base, BSC, Arbitrum), toggle Price ($) vs. Market Cap ($), check Solana RugCheck on-chain safety, run 1-tap `Trade Brief` (with Attention Velocity & 1-tap Terminal/X research links), 2-Buy `Trade Planner` (on-chart R:R overlay), live `5m · 15m · 1h` MTF Confluence, and `$1,000` Backtester + Walk-Forward `Auto-Tune (70/30)`, and execute 17 built-in + custom TradingView Pine Script v4/v5/v6 indicators at 60fps.

## Architecture (Codebase Overlay)

Framework-mandated directories (`src/`, `public/`, `index.html`, `package.json`, `vite.config.ts`) stay at the root untouched. ICM context lives alongside them:

- `AGENTS.md` — concise root router (`< 60` lines).
- `CONTEXT.md` — this workspace contract.
- `_shared/decisions.md` — settled architectural choices and rationale.
- `map/` — four focused system-map cards ([map/CONTEXT.md](map/CONTEXT.md)).
- `_tools/` — stdlib Python validators (`links.py`, `walk.py`).

## Layer Map

1. **Types, Market Data & Analysis Engines** — `src/types/*`, `src/services/marketData.ts`, `src/services/rugCheck.ts`, `src/services/tradeBrief.ts`, `src/services/tradePlanner.ts`, `src/services/mtfConfluence.ts`, `src/services/backtester.ts`, `src/services/storage.ts` → [map/market_data/CONTEXT.md](map/market_data/CONTEXT.md)
2. **Pine Script Engine & 17-Script Catalog** — `src/pine/*`, `src/workers/pineWorker.ts`, `src/data/communityIndicators.ts` → [map/pine_engine/CONTEXT.md](map/pine_engine/CONTEXT.md)
3. **Chart, Studio UI & PWA** — `src/App.tsx`, `src/components/*`, `public/manifest.json` → [map/chart_ui/CONTEXT.md](map/chart_ui/CONTEXT.md)
4. **Impact Matrix** — cross-file blast radius → [map/effects/CONTEXT.md](map/effects/CONTEXT.md)

## Commands

- Dev server: `npm run dev` (or desktop launcher `launch-memepine.sh` on `http://127.0.0.1:5173/`)
- Unit tests: `npm test` (`vitest run`)
- Typecheck + build: `npm run build` (`tsc -b && vite build`)
- ICM checks: `python3 -I _tools/links.py && python3 -I _tools/walk.py`

## Workspace Invariants

- Never move or rename Vite root paths (`src/`, `public/`, `index.html`, `package.json`).
- Every Pine Script execution in the UI runs off the main thread via `src/workers/pineWorker.ts`.
- Chart viewport (`visibleLogicalRange`) only resets on `pairAddress + timeframe` change — never on ticks, indicator recalculations, or Price/MCAP toggles.
- All changes must pass `npm test` and `npm run build` with 0 errors.
