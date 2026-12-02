# btc-trading-bot

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/wl0502749-code/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/wl0502749-code/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A trend-following trading bot for Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars, built for the make.fun 24-hour BTC race. It buys the whole cash balance when the close breaks above the highest high of the previous 30 minutes — a new half-hour high — and exits on a trailing stop 2% below the highest close since entry, which doubles as its stop-loss and its profit lock. After a stop-out it only re-enters above the previous trade's peak close, and at most 3 entries per window, so a falling market cannot bleed it through repeated stopped trades. Long only, no leverage, one position at a time, all arithmetic in integers so every run is exactly deterministic. On the published dev window it makes +$36.51 net PnL on a single trade, with a 1.94% maximum drawdown.

## Run it

Requires Node 22 or later (TypeScript runs through Node's type stripping; no install step, no dependencies beyond the vendored SDK in `vendor/`).

```sh
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout: it reads the harness `hello`, then one `batch` per minute bar, and answers each batch with exactly one `reply` carrying its orders. Grade it locally against the dev window with the kit's CLI:

```sh
node cli/makefun.mjs grade-local --kit <kit-dir> --bot . --driver process
```

<sub>Entered on [make.fun](https://make.fun/?ref=4rzbqkgp&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
