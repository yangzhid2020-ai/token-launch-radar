# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yangzhid2020-ai/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yangzhid2020-ai/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's token-radar-01 bounty. It reads the sealed DefiLlama
snapshot (758 protocols, TVL at or above $5,000,000, as of 2026-11-14), finds the protocols
whose record carries no token, and ranks 200 of them by an implied launch value: every
protocol on the snapshot's 40-protocol watchlist, plus the 160 strongest pre-token protocols
below the watchlist floor.

## The model (peer-radar-2)

```
implied_value_usd = TVL x peerMultiple(category) x growthMult x maturityMult
```

- **peerMultiple** — the median market-cap / TVL of the protocols in the same category whose
  token already trades (at least 3 peers; otherwise the global median, 0.214x on this
  snapshot), shrunk toward the global median by peer count so a thin category cannot
  dominate on two or three prints, and clamped to [0.02, 3.00]. A launch is priced the way
  the market already prices its category.
- **growthMult** — 1 + clamp(7-day TVL change, -60%, +120%) x 0.5.
- **maturityMult** — 0.70 rising to 1.00 as the protocol's token-free record lengthens to
  1,095 days (unknown listing date counts as 365 days).

No protocol name is special-cased; one function scores every row, and the dashboard's detail
view shows each row's own factors and the arithmetic behind its number. Protocols whose token
already trades are never ranked — they are the peer anchors, shown on the dashboard's
Live anchors tab.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22.18 or later, standard library only, no network.

Writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and
`out/dossier.json`. The program is deterministic: two runs write identical bytes.

## The dashboard

A static, offline page (`dashboard/index.html`, `app.css`, `app.js`; it reads `data.js`
written beside it). The board is sortable and filterable by category, chain, watchlist
membership and text search; every row opens a detail view with the protocol's figures, its
model factors and a six-step farm plan with costs and times. Each farm plan is generated from
the protocol's own record (category, first chain, TVL tier, age).

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard data + dossier out.
- `lib/model.ts` — the peer-anchored model, the board builder and the farm-plan generator.
- `vendor/makefun-board.ts` — the make.fun dossier library, vendored from the bounty kit.
- `dashboard/` — the static page. `screenshots/` — board, detail and filtered views.

MIT licensed (see `LICENSE`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=zhidao-yang&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
