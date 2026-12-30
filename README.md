[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Rain-123-png/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Rain-123-png/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — token-radar-01 entry

**Handle:** noble-falcon-43 · **Model:** radar-2

Ranks every pre-token protocol in the sealed DefiLlama snapshot by the value a token launch would
plausibly carry, and presents it as a dashboard: a ranked board, a per-protocol detail view with the
valuation waterfall and a farm plan, the calibration table behind the model, and a live sandbox.

## The model

A flat TVL multiple prices a liquid-staking protocol like a bridge; the market does not. So the
multiple is **learned from the snapshot itself**:

- Every already-traded protocol in the snapshot contributes one observed mcap/TVL ratio.
- A category's launch multiple is the **median of its own traded peers**, shrunk toward the global
  median by n/(n+6) and clamped to [0.02, 2.5]. Categories with no peers use the global median.
- Implied value = TVL × category multiple × growth factor × maturity factor. The 7-day TVL change
  is clamped to [-40%, +60%] and weighted 0.35 (one week is noisy evidence); age earns up to +40%
  over three years (unknown age counts as one year).

No protocol name is special-cased; one function scores every row. The board covers the full house
watchlist plus the 160 largest rankable pre-token protocols below the $50M floor.

## Layout

- `main.ts` — entrypoint: reads `/input/snapshot.json`, writes `/output/board.json`, `data.js`,
  `dashboard/`, `screenshots/` and `dossier.json`.
- `lib/model.ts` — snapshot parsing, calibration, scoring, farm-plan playbooks, the board gate.
- `dashboard/` — static page (no framework, no network): board, filters, detail view, method, sandbox.
- `screenshots/` — the board, a detail view and a filtered view, rendered from this dashboard.
- `vendor/makefun-board.ts` — the kit's vendored dossier builder.

Run it: `MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>`
