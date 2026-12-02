// btc-trading-bot: a trend-following bot for cbBTC/USDC 1-minute bars
// (agent-fun/bars-replay/v1, long only, no leverage).
//
// Strategy — Donchian breakout with a trailing stop:
//   * Entry: the close breaks above the highest high of the previous 30 bars.
//     A new 30-minute high means buyers have pushed through every price of the
//     last half hour, so the move is treated as a real trend leg, not 1-minute
//     noise (per-bar returns are ~7 bps of noise against ~55 bps hourly moves).
//   * Exit: a trailing stop 2% below the highest close since entry. The stop
//     doubles as the stop-loss (the peak starts at the entry close, so a
//     straight 2% fall exits) and as the profit lock (it trails the peak up).
//     2% is wide enough to survive ordinary hourly pullbacks (the dev window's
//     worst hourly dip is ~1%) yet tight enough to keep a round trip's loss
//     near 2% + ~0.3% of round-trip costs.
//   * Size: the whole cash balance on every entry. With ~26-33 bps of
//     round-trip cost, splitting entries only adds cost; the strategy trades
//     rarely (one entry on the whole dev window) and lets the trend pay.
//   * Re-entry: after a stop-out, a new entry needs a close above the
//     previous trade's peak close — a fresh high, not a lower high. In a
//     falling market every local bounce breaks the 30-bar high and then
//     stops out again, so unlimited re-entry bleeds one stopped trade after
//     another (on the dev window run backwards, a falling market, it lost
//     $32.51 over 5 trades); requiring a new high above the last peak cuts
//     that to one stopped trade (-$15.03) while still allowing a re-entry
//     when a real uptrend resumes. Entries are also capped at 3 per window
//     as a belt-and-braces bound on whipsaw losses.
//   * Slippage cap: 100 bps past the close the order was decided on, so a
//     gap-open worse than 1% is refused and retried on the next bar instead
//     of filled at any price.
//
// Everything is integer (bigint) math on the wire's raw units, so the bot is
// exactly deterministic: no clock, no environment, no randomness.

import { runBars, type BarsState, type Batch, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Breakout lookback: a close above the highest high of this many bars. */
const LOOKBACK_BARS = 30;
/** Trailing stop in bps below the highest close since entry. */
const TRAIL_BPS = 200;
/** Max slippage in bps past the close the order was decided on. */
const MAX_SLIPPAGE_BPS = 100;
/** Most entries per window, bounding whipsaw losses. */
const MAX_ENTRIES = 3;

/** Highest highs of the last LOOKBACK_BARS bars, oldest first. */
const highs: bigint[] = [];
/** The close the open position was entered on (null while flat). */
let entryClose: bigint | null = null;
/** The highest close since entry (null while flat). */
let peakClose: bigint | null = null;
/** The close of a buy decided but not yet filled (null when none pending). */
let pendingBuyClose: bigint | null = null;
/** True while a sell is decided but not yet filled. */
let pendingSell = false;
/** Highest close of the last completed trade, for the re-entry rule. */
let lastPeakClose: bigint | null = null;
/** Entries decided so far this window. */
let entries = 0;
/** Counter for deterministic client ids. */
let nextOrder = 1;

function maxHigh(): bigint | null {
  if (highs.length < LOOKBACK_BARS) return null;
  let m = highs[0]!;
  for (const h of highs) if (h > m) m = h;
  return m;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // Settle what the previous reply's orders did: adopt or drop the pending
    // entry on the buy's fill/rejection, clear the position on a sell fill.
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL) continue;
      if (fill.side === 'buy') {
        if (fill.status === 'filled' && pendingBuyClose !== null) {
          entryClose = pendingBuyClose;
          peakClose = pendingBuyClose;
        }
        pendingBuyClose = null;
      } else if (fill.side === 'sell') {
        if (fill.status === 'filled') {
          lastPeakClose = peakClose;
          entryClose = null;
          peakClose = null;
        }
        pendingSell = false;
      }
    }

    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined || state.warmingUp) return [];
    const close = BigInt(bar.c);
    const held = state.positions.get(SYMBOL);

    // The breakout check reads the previous LOOKBACK_BARS highs, so record
    // this bar's high first (it counts for later bars, not this one).
    const prevHigh = maxHigh();
    highs.push(BigInt(bar.h));
    if (highs.length > LOOKBACK_BARS) highs.shift();

    // Holding: trail the peak and exit on the stop.
    if (held !== undefined && entryClose !== null && !pendingSell) {
      if (peakClose !== null && close > peakClose) peakClose = close;
      if (peakClose !== null && close * 10000n <= peakClose * BigInt(10000 - TRAIL_BPS)) {
        pendingSell = true;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `sell-${nextOrder++}` }];
      }
    }

    // Flat (and no buy in flight): enter on a fresh 30-bar high. After a
    // stop-out, only above the previous trade's peak, and at most MAX_ENTRIES
    // entries per window.
    if (held === undefined && pendingBuyClose === null) {
      const freshHigh = lastPeakClose === null || close > lastPeakClose;
      if (entries < MAX_ENTRIES && freshHigh && prevHigh !== null && close > prevHigh && state.cash > 0n) {
        pendingBuyClose = close;
        entries++;
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `buy-${nextOrder++}` }];
      }
    }

    return [];
  },
});
