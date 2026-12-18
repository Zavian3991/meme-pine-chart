# System Map — Catalog

Focused module cards for `/home/zavian/.gemini/antigravity/scratch/meme-pine-chart`. Load only the card matching your task (`< 8,000` tokens per step).

## Cards

| Card | Covers |
|---|---|
| [pine_engine/CONTEXT.md](pine_engine/CONTEXT.md) | Pine v4/v5/v6 lexer, parser, TA library, runtime, Web Worker, 16 built-in indicators |
| [market_data/CONTEXT.md](market_data/CONTEXT.md) | Shared TS types, DexScreener/GeckoTerminal APIs, Trade Brief, `$1K` Backtester, `localStorage` |
| [chart_ui/CONTEXT.md](chart_ui/CONTEXT.md) | `App.tsx`, Lightweight Charts v5, `PineDrawingsPrimitive`, TopBar, modals, 9 presets, PWA |
| [effects/CONTEXT.md](effects/CONTEXT.md) | Cross-cutting dependency & blast-radius matrix for safe edits |

## Refresh Rule

Whenever a module's public exports, types, or architectural invariants change, update its card and check [effects/CONTEXT.md](effects/CONTEXT.md), then run `python3 -I _tools/links.py && python3 -I _tools/walk.py`.
