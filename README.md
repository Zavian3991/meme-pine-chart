# MemePine Chart

Memecoin charting & TradingView Pine Script studio — a mobile-ready PWA for live DEX charts across Solana, Ethereum, Base, BSC, and Arbitrum.

## Features

- Live DEX memecoin charts (Lightweight Charts v5 + GeckoTerminal / DexScreener)
- Price ($) vs. Market Cap ($) toggle
- Community TradingView Pine Script v4/v5/v6 indicator engine (runs in a Web Worker), including `label.new` and `polyline.new` drawings
- On-chain safety checks — Solana RugCheck + EVM (Ethereum/Base/BSC/Arbitrum) via GoPlus
- 1-tap Trade Brief with research + terminal execution links (BasedBot, Padre, Axiom, GMGN)
- Trade Planner, MTF Confluence, and 10-strategy Backtester with liquidity-adjusted slippage + walk-forward auto-tune
- Installable PWA, deployed statically to Vercel

## Tech Stack

Vite · React 19 · TypeScript · Tailwind CSS v4 · Lightweight Charts v5 · Vitest

## Development

```bash
npm install
npm run dev      # http://127.0.0.1:5173/
npm test         # vitest run
npm run build    # tsc -b && vite build
npm run preview
```

On this machine, `launch-memepine.sh` (also available via the desktop **MemePine Chart** icon) starts the dev server and opens the browser.

## Project Docs

- [`CONTEXT.md`](CONTEXT.md) — workspace overview, commands, invariants
- [`AGENTS.md`](AGENTS.md) — codebase router
- [`_shared/decisions.md`](_shared/decisions.md) — architectural decisions
- [`map/CONTEXT.md`](map/CONTEXT.md) — system map catalog
