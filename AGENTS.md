# MemePine Chart — ICM Router

Non-invasive **Codebase Overlay** for the MemePine memecoin charting & TradingView Pine Script studio (`/home/zavian/.gemini/antigravity/scratch/meme-pine-chart`).

## Where am I

A Vite + React 19 + TypeScript + Tailwind v4 webapp running TradingView Pine Script v4/v5/v6 community indicators on live DEX memecoin charts (Lightweight Charts v5 + GeckoTerminal/DexScreener).

## Routing

| If your task touches… | Read first |
|---|---|
| Workspace overview, commands, invariants | [CONTEXT.md](CONTEXT.md) |
| Settled architectural decisions & trade-offs | [_shared/decisions.md](_shared/decisions.md) |
| System map catalog | [map/CONTEXT.md](map/CONTEXT.md) |
| Pine lexer/parser/runtime, Web Worker, 16 built-in scripts | [map/pine_engine/CONTEXT.md](map/pine_engine/CONTEXT.md) |
| DexScreener, GeckoTerminal OHLCV, Trade Brief, Backtester, storage | [map/market_data/CONTEXT.md](map/market_data/CONTEXT.md) |
| Chart rendering, `ISeriesPrimitive`, TopBar, modals, 9 presets, PWA | [map/chart_ui/CONTEXT.md](map/chart_ui/CONTEXT.md) |
| Cross-cutting blast radius ("what does editing X hit?") | [map/effects/CONTEXT.md](map/effects/CONTEXT.md) |

## Validation tools

- Link check: `python3 -I _tools/links.py`
- Walk & token-budget check: `python3 -I _tools/walk.py`
- Unit tests: `npm test`
- Typecheck & production build: `npm run build`
