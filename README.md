# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/yangzhid2020-ai/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/yangzhid2020-ai/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar for make.fun's token-radar-01 bounty. It reads the sealed DefiLlama
snapshot (758 protocols as of 2026-11-14), finds the protocols whose record carries no token,
and ranks 200 of them — every protocol on the snapshot's 40-protocol watchlist, plus the 160
strongest pre-token protocols below the watchlist floor — by **expected value: value if
launched x token odds**.

## The model (peer-radar-3), and its held-out evidence

```
value_if_launched = 10^(3.52 + 0.48*log10(TVL) - 0.08*growth - 0.24*ageFrac + categoryAdj)
token_odds        = logistic(size, age, growth, category token rate)
expected value    = value_if_launched x token_odds
```

- **Size curve, not a flat multiple.** A Huber-robust regression of log market cap on log TVL
  over the 119 live-token peers with a usable market cap. The slope is 0.48, not 1: the market
  pays a falling multiple as TVL grows. `categoryAdj` is the category's median curve residual,
  shrunk by peer count (at least 3 peers).
- **Token odds.** A logistic model fitted on all 624 non-CEX, non-versioned protocols (335
  already tokened, 289 pre-token): how often a protocol with this size, age, momentum and
  category record carries a token at all.
- **Every term kept or dropped on held-out tests** — recomputed by the program on every run
  with deterministic 5-fold slug-hash folds, and printed into the dashboard:
  - value curve held-out median |log10 error| **0.551** (29% within 2x), against **0.733**
    (22% within 2x) for the previous version's peer-median multiple on the same folds;
  - odds held-out **AUC 0.681**, Brier **0.223** against a 0.249 base rate.
  - The previous version's hand-set maturity lift failed these tests; the fitted age term is
    negative, and the data sets the sign.
- **Rank ranges** are 200 bootstrap refits of both models (fixed seed).
- **Farm economics are pro-rata**: an assumed 5% airdrop pool of launch value, shared by
  capital over assumed farmer capital (2% of TVL), odds-weighted, less gas and a 4%/yr
  T-bill hurdle on the locked capital, per hour of the plan's own stated time. 65 of 200
  rows clear the hurdle; the board says which, instead of hiding it.

No protocol name is special-cased; one function scores every row, and the dashboard's detail
view shows each row's own factors and the arithmetic behind its number. Protocols whose token
already trades are never ranked — they are the evidence the model is fitted and tested on,
shown on the dashboard's Live anchors tab.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot.json>
```

Node 22.18 or later, standard library only, no network. Validation and bootstrap included,
one run takes about five seconds.

Writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and
`out/dossier.json`. The program is deterministic: two runs write identical bytes.

## What v4 adds (decision layer; model unchanged)

The model, its validation numbers and the ranking are exactly v3's — v4 changes only how the
board is read, because the honest answer the numbers give is easy to misread: the top-ranked
rows mostly carry a **negative** farm net, and a wall of red reads as "nothing here is useful".
That is the wrong conclusion, so v4 leads with the decision instead:

- **Actionable now strip** at the top, computed live from the board rows: how many of the 200
  rows clear the farm hurdle (65), the best farm net and whose it is ($18.91/h, Katana DEX),
  the Top-10 median expected value ($20.1M), and watchlist seats in the Top 20 (17/20).
- **Two inline-SVG charts** (no library, no network): token odds against value if launched on
  a log scale, every row a dot coloured by whether it clears the farm hurdle, Top 5 labelled;
  and the Top 15 expected values as bars. The scatter is the model's whole argument in one
  picture — value and odds are separate axes, and expected value is their product.
- **Farm-positive badge and filter**: rows whose net $/h beats gas plus the hurdle carry a
  green `farm +` tag, and one checkbox reduces the board to just those 65 actionable rows.
- **Sensitivity table in every detail view**: expected value with odds shifted ±10 points and
  launch value halved/doubled, computed from that row's own figures, so a reader can see
  whether a row still deserves attention if both model inputs are wrong against it.

## The dashboard

A static, offline page (`dashboard/index.html`, `app.css`, `app.js`; it reads `data.js`
written beside it). The actionable strip and charts lead, then the held-out evidence; the
board is sortable and filterable by category, chain, watchlist membership, farm-positive
status and text search; every row opens a detail view with the protocol's figures, its model
factors, a sensitivity table, its farm economics and a six-step farm plan with costs and
times. Each farm plan is generated from the protocol's own record (category, first chain,
TVL tier, age).

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard data + dossier out.
- `lib/model.ts` — the expected-value model, its validation, the board builder and the
  farm-plan generator.
- `vendor/makefun-board.ts` — the make.fun dossier library, vendored from the bounty kit.
- `dashboard/` — the static page. `screenshots/` — board, detail and filtered views.

MIT licensed (see `LICENSE`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=zhidao-yang&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
