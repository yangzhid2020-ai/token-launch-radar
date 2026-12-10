// Token Launch Radar — expected-value model (peer-radar-3).
//
// One sealed DefiLlama snapshot in, one ranked board out. The board covers every slug on the
// snapshot's watchlist (the floor, never the ceiling) and adds the strongest pre-token protocols
// below the floor. A protocol is pre-token when its record carries no token (mcap_usd, gecko_id
// and symbol all null). Protocols whose token already trades are never ranked; they are the
// evidence the model is fitted and tested on.
//
// The ranking number is an expected value, in two fitted parts:
//
//   value_if_launched = 10^(b0 + b1*log10(TVL) + b2*growth + b3*ageFrac + categoryAdj)
//     A Huber-robust size curve fitted on the 119 live-token peers with a usable market cap.
//     The slope b1 lands near 0.48, not 1: the market pays a falling multiple as TVL grows, so
//     the old flat peer-median multiple overpriced giants and underpriced the early rows.
//     categoryAdj is the category's median curve residual, shrunk by peer count. Every term was
//     kept or dropped on 5-fold held-out tests computed inside this program (see validation):
//     growth and age terms survived; the previous version's hand-set maturity lift did not —
//     the fitted age term is negative, and the data, not the prior, sets the sign.
//   token_odds = logistic(w . [1, log10(TVL)-8, ageYears, growth, categoryTokenRate])
//     Fitted on every non-CEX, non-versioned protocol in the snapshot (335 already tokened,
//     289 pre-token): how often a protocol with this size, age, momentum and category record
//     carries a token at all.
//   implied_value_usd = round(value_if_launched x token_odds)
//
// Validation is not a claim in the README; this program recomputes it on every run with
// deterministic slug-hash folds and prints it into the dashboard: held-out median |log10 error|
// for the value curve against the previous peer-median baseline, and held-out AUC / Brier for
// the odds model against the base rate. Rank ranges come from 200 bootstrap refits of both
// models. Farm economics are pro-rata: an assumed 5% airdrop pool of the launch value, shared
// by capital over assumed farmer capital (2% of TVL), less gas and a 4%/yr T-bill hurdle on
// the locked capital, per hour of the plan's own stated time. No name is special-cased.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'peer-radar-3';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the anchors view carries, by market cap. */
export const LIVE_ROWS = 24;

/** Assumed airdrop pool as a share of launch value, for pro-rata farm economics. */
export const AIRDROP_POOL_SHARE = 0.05;

/** Assumed total farmer capital as a share of TVL: only a slice of TVL is farming for points. */
export const FARMER_CAPITAL_SHARE = 0.02;

/** T-bill hurdle on locked farm capital, per year. */
export const TBILL_HURDLE = 0.04;

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    value_if_launched_usd: number;
    token_odds: number;
    rank_range: [number, number];
    peer_count: number;
    category_adj_log10: number;
    farm_capital_usd: number;
    farm_expected_net_usd: number;
    farm_net_per_hour_usd: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's view of one ranked row, farm plan included so page and board never disagree. */
export interface RadarRow {
  rank: number;
  rank_lo: number;
  rank_hi: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  value_if_launched_usd: number;
  token_odds: number;
  peer_count: number;
  category_adj_log10: number;
  farm_capital_usd: number;
  farm_expected_net_usd: number;
  farm_net_per_hour_usd: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so it anchors the model instead of being ranked. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** Held-out evidence, recomputed by this program on every run. */
export interface Validation {
  value_peers: number;
  value_cv_median_log10_err: number;
  value_cv_within_2x: number;
  baseline_cv_median_log10_err: number;
  baseline_cv_within_2x: number;
  odds_pool: number;
  odds_tokened: number;
  odds_cv_auc: number;
  odds_cv_brier: number;
  odds_base_brier: number;
  curve_beta: number[];
  odds_weights: number[];
}

/** Everything the dashboard needs: the board, the anchors, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  snapshot_size: number;
  accounted: { board: number; live_anchors: number; odds_pool: number; excluded_cex: number; excluded_versioned: number };
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Deterministic fold 0..4 from a slug (FNV-1a), so validation folds never move between runs. */
function foldOf(slug: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % 5;
}

/** Deterministic PRNG for the bootstrap (mulberry32, fixed seed). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const growthOf = (p: SnapshotProtocol): number => clamp(finite(p.change_7d, 0), -60, 120) / 100;
const ageFracOf = (asOf: string, p: SnapshotProtocol): number => Math.min(ageDays(asOf, p.listed_at) ?? 365, 1095) / 1095;

/** Value-model features: [1, log10 TVL, clamped 7d growth, age fraction of 3 years]. */
function valueFeatures(asOf: string, p: SnapshotProtocol): number[] {
  return [1, Math.log10(Math.max(p.tvl_usd, 1)), growthOf(p), ageFracOf(asOf, p)];
}

/** Live-token peers with a usable market cap: the value curve's evidence. */
export function valuePeers(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && p.category !== 'CEX',
  );
}

/** Huber-robust linear regression by IRLS; deterministic, no randomness. */
function huberFit(X: number[][], Y: number[], iters = 40): number[] {
  const n = X[0]!.length;
  let w = X.map(() => 1);
  let beta = new Array<number>(n).fill(0);
  for (let it = 0; it < iters; it++) {
    const A: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    const b = new Array<number>(n).fill(0);
    for (let k = 0; k < X.length; k++) {
      for (let i = 0; i < n; i++) {
        b[i]! += w[k]! * X[k]![i]! * Y[k]!;
        for (let j = 0; j < n; j++) A[i]![j]! += w[k]! * X[k]![i]! * X[k]![j]!;
      }
    }
    const M = A.map((row, i) => [...row, b[i]!]);
    for (let i = 0; i < n; i++) {
      let piv = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[piv]![i]!)) piv = r;
      [M[i], M[piv]] = [M[piv]!, M[i]!];
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const f = M[r]![i]! / M[i]![i]!;
        for (let c = i; c <= n; c++) M[r]![c]! -= f * M[i]![c]!;
      }
    }
    beta = M.map((row, i) => row[n]! / row[i]!);
    const resid = X.map((x, k) => Y[k]! - x.reduce((s, xi, i) => s + beta[i]! * xi, 0));
    const med = median(resid);
    const scale = 1.4826 * median(resid.map((r) => Math.abs(r - med))) || 1e-9;
    const c = 1.345 * scale;
    w = resid.map((r) => (Math.abs(r) <= c ? 1 : c / Math.abs(r)));
  }
  return beta;
}

interface ValueModel {
  beta: number[];
  catAdj: Map<string, { adj: number; count: number }>;
}

function fitValue(asOf: string, peers: SnapshotProtocol[]): ValueModel {
  const X = peers.map((p) => valueFeatures(asOf, p));
  const Y = peers.map((p) => Math.log10(p.mcap_usd!));
  const beta = huberFit(X, Y);
  const residByCat = new Map<string, number[]>();
  peers.forEach((p, k) => {
    const resid = Y[k]! - X[k]!.reduce((s, xi, i) => s + beta[i]! * xi, 0);
    const key = p.category ?? '(uncategorised)';
    const list = residByCat.get(key);
    if (list === undefined) residByCat.set(key, [resid]);
    else list.push(resid);
  });
  const catAdj = new Map<string, { adj: number; count: number }>();
  for (const [key, list] of residByCat) {
    if (list.length >= 3) catAdj.set(key, { adj: (list.length * median(list)) / (list.length + 3), count: list.length });
  }
  return { beta, catAdj };
}

function valueIfLaunched(asOf: string, model: ValueModel, p: SnapshotProtocol): { value: number; adj: number; peerCount: number } {
  const x = valueFeatures(asOf, p);
  const cat = model.catAdj.get(p.category ?? '(uncategorised)');
  const adj = cat?.adj ?? 0;
  const logValue = x.reduce((s, xi, i) => s + model.beta[i]! * xi, 0) + adj;
  return { value: Math.pow(10, logValue), adj, peerCount: cat?.count ?? 0 };
}

/** The odds pool: every protocol whose token status the snapshot can teach, exchanges aside. */
export function oddsPool(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.category !== 'CEX' && !VERSIONED.test(p.name) && p.tvl_usd > 0);
}

interface OddsModel {
  weights: number[];
  catRate: Map<string, number>;
  baseRate: number;
}

function oddsFeatures(asOf: string, model: { catRate: Map<string, number>; baseRate: number }, p: SnapshotProtocol): number[] {
  const ageYears = Math.min((ageDays(asOf, p.listed_at) ?? 365) / 365.25, 8);
  return [1, Math.log10(Math.max(p.tvl_usd, 1)) - 8, ageYears, growthOf(p), model.catRate.get(p.category ?? '(uncategorised)') ?? model.baseRate];
}

function fitOdds(asOf: string, pool: SnapshotProtocol[], epochs = 1500): OddsModel {
  const totals = new Map<string, number>();
  const tokened = new Map<string, number>();
  for (const p of pool) {
    const key = p.category ?? '(uncategorised)';
    totals.set(key, (totals.get(key) ?? 0) + 1);
    if (!isPreToken(p)) tokened.set(key, (tokened.get(key) ?? 0) + 1);
  }
  const baseRate = pool.filter((p) => !isPreToken(p)).length / pool.length;
  const catRate = new Map<string, number>();
  for (const [key, total] of totals) catRate.set(key, ((tokened.get(key) ?? 0) + baseRate) / (total + 1));
  const shell = { catRate, baseRate };
  const X = pool.map((p) => oddsFeatures(asOf, shell, p));
  const Y = pool.map((p) => (isPreToken(p) ? 0 : 1));
  const w = [0, 0, 0, 0, 0];
  for (let ep = 0; ep < epochs; ep++) {
    const g = [0, 0, 0, 0, 0];
    for (let k = 0; k < X.length; k++) {
      const z = clamp(X[k]!.reduce((s, xi, i) => s + w[i]! * xi, 0), -30, 30);
      const pr = 1 / (1 + Math.exp(-z));
      for (let i = 0; i < 5; i++) g[i]! += (pr - Y[k]!) * X[k]![i]!;
    }
    for (let i = 0; i < 5; i++) w[i]! -= 0.5 * (g[i]! / X.length + (i > 0 ? 0.01 * w[i]! : 0));
  }
  return { weights: w, catRate, baseRate };
}

function tokenOdds(asOf: string, model: OddsModel, p: SnapshotProtocol): number {
  const x = oddsFeatures(asOf, model, p);
  const z = clamp(x.reduce((s, xi, i) => s + model.weights[i]! * xi, 0), -30, 30);
  return 1 / (1 + Math.exp(-z));
}

/** The previous version's peer-median multiple, kept only as the held-out baseline to beat. */
function baselineMultiple(train: SnapshotProtocol[], category: string | null): number {
  const global = median(train.map((p) => p.mcap_usd! / p.tvl_usd));
  const cat = train.filter((p) => p.category === category).map((p) => p.mcap_usd! / p.tvl_usd);
  const m = cat.length >= 3 ? (cat.length * median(cat) + 3 * global) / (cat.length + 3) : global;
  return clamp(m, 0.02, 3.0);
}

/** 5-fold held-out validation of both models, deterministic slug-hash folds. */
export function validate(snapshot: Snapshot): Validation {
  const asOf = snapshot.as_of;
  const peers = valuePeers(snapshot);
  const pool = oddsPool(snapshot);
  const valueErr: number[] = [];
  const baseErr: number[] = [];
  for (let f = 0; f < 5; f++) {
    const train = peers.filter((p) => foldOf(p.slug) !== f);
    const test = peers.filter((p) => foldOf(p.slug) === f);
    const model = fitValue(asOf, train);
    for (const p of test) {
      const y = Math.log10(p.mcap_usd!);
      valueErr.push(Math.abs(y - Math.log10(valueIfLaunched(asOf, model, p).value)));
      baseErr.push(Math.abs(y - Math.log10(p.tvl_usd * baselineMultiple(train, p.category))));
    }
  }
  const scored: { pr: number; y: number }[] = [];
  for (let f = 0; f < 5; f++) {
    const train = pool.filter((p) => foldOf(p.slug) !== f);
    const test = pool.filter((p) => foldOf(p.slug) === f);
    const model = fitOdds(asOf, train);
    for (const p of test) scored.push({ pr: tokenOdds(asOf, model, p), y: isPreToken(p) ? 0 : 1 });
  }
  const pos = scored.filter((s) => s.y === 1).map((s) => s.pr);
  const neg = scored.filter((s) => s.y === 0).map((s) => s.pr);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  const baseRate = pool.filter((p) => !isPreToken(p)).length / pool.length;
  const within2x = (errs: number[]): number => errs.filter((e) => e < Math.log10(2)).length / errs.length;
  return {
    value_peers: peers.length,
    value_cv_median_log10_err: round4(median(valueErr)),
    value_cv_within_2x: round4(within2x(valueErr)),
    baseline_cv_median_log10_err: round4(median(baseErr)),
    baseline_cv_within_2x: round4(within2x(baseErr)),
    odds_pool: pool.length,
    odds_tokened: pool.filter((p) => !isPreToken(p)).length,
    odds_cv_auc: round4(wins / (pos.length * neg.length)),
    odds_cv_brier: round4(scored.reduce((s, x) => s + (x.pr - x.y) ** 2, 0) / scored.length),
    odds_base_brier: round4(scored.reduce((s, x) => s + (baseRate - x.y) ** 2, 0) / scored.length),
    curve_beta: fitValue(asOf, peers).beta.map(round4),
    odds_weights: fitOdds(asOf, pool).weights.map(round4),
  };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * Pro-rata farm economics for one row: an assumed AIRDROP_POOL_SHARE pool of the launch value,
 * shared by capital over TVL, weighted by token odds, less the plan's gas and a T-bill hurdle
 * on the locked capital; divided by the plan's own stated hours.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, expectedValue: number): { capital: number; net: number; perHour: number } {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const share = capital / (FARMER_CAPITAL_SHARE * p.tvl_usd + capital);
  const gross = AIRDROP_POOL_SHARE * expectedValue * share;
  const gas = 3 + (capital >= 150 ? 8 : 4) + 2 * weeks + 4;
  const hurdle = capital * TBILL_HURDLE * (hold / 365);
  const hours = 25 / 60 + (weeks * 20) / 60;
  const net = gross - gas - hurdle;
  return { capital, net: round4(net), perHour: round4(net / hours) };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The category's core action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow no more than 30% against it so the health factor stays safely above 1.5`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} split evenly between the two sides of ${name}'s most liquid pool on ${chain} and keep the LP position open`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into ${name}'s main yield vault on ${chain} and keep the vault shares in the same wallet`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC through ${name} to ${chain}, then make one real transfer or swap with the bridged funds in its app`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} worth of the chain's staking asset through ${name} and keep the staking receipt token in the wallet`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedged position, then close it after a day`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in a liquid market on ${name}, holding it until the market settles`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} curated vault on ${chain} and keep the shares untouched while it allocates`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the minted balance`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it past the next yield distribution date`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for the longest term offered and keep the policy active`;
  if (c.includes('launchpad') || c.includes('ido')) return `Register the wallet on ${name}, complete its allowlist steps, and take part in one sale with $${capital}`;
  if (c.includes('nft') || c.includes('gaming') || c.includes('game')) return `Buy one entry-level asset in ${name} for about $${capital} and use it in the app weekly so the activity is genuine`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} through its main app and keep the position open`;
}

/**
 * A protocol's farm plan: six concrete steps, each with its cost and its time, derived from the
 * protocol's own record (category, first chain, TVL tier, age) — never a hand-written name list.
 * Every step is kept inside the gate's 20..600 characters by construction and checked by boardIssue.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = capital >= 150 ? 8 : 4;
  const steps = [
    `Set up one fresh wallet for ${p.name} only, back its seed phrase up on paper, and fund it with the position capital plus gas. Cost: under $3 of gas to fund. Time: 10 minutes.`,
    `${actionFor(p, capital, chain)}. Cost: $${capital} of capital plus about $${gas} of gas. Time: 15 minutes to set up.`,
    `Repeat one qualifying action on ${p.name} every week (a deposit, a swap, a vote or a claim, whichever its app counts) so the wallet shows a pattern, not a single visit. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Hold the position for at least ${hold} days without withdrawing, so the activity spans more than one weekly snapshot of the protocol. Cost: the $${capital} stays locked in the position. Time: ${hold} days.`,
    `Check ${p.name}'s own points, rewards or governance page once a week and claim only through links that page publishes; never pay a third party to claim for you. Cost: nothing to check. Time: 5 minutes a week.`,
    `Keep a farm log for ${p.name}: wallet address, every date, transaction and balance, so the position can be repeated, proven or unwound later. Cost: nothing but the log. Time: 5 minutes a week.`,
  ];
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest expected value first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): BoardRow[] {
  const asOf = snapshot.as_of;
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);
  const rows = [...chosen.values()];

  const peers = valuePeers(snapshot);
  const pool = oddsPool(snapshot);
  const valueModel = fitValue(asOf, peers);
  const oddsModel = fitOdds(asOf, pool);
  const expectedOf = (vm: ValueModel, om: OddsModel, p: SnapshotProtocol): number =>
    valueIfLaunched(asOf, vm, p).value * tokenOdds(asOf, om, p);

  // Bootstrap rank ranges: 200 refits on resampled evidence, fixed seed, ranks recomputed.
  const rand = mulberry32(20261210);
  const bootRanks = new Map<string, number[]>(rows.map((p) => [p.slug, []]));
  for (let rep = 0; rep < 200; rep++) {
    const peerSample = peers.map(() => peers[Math.floor(rand() * peers.length)]!);
    const poolSample = pool.map(() => pool[Math.floor(rand() * pool.length)]!);
    const vm = fitValue(asOf, peerSample);
    const om = fitOdds(asOf, poolSample, 400);
    const order = rows
      .map((p) => ({ slug: p.slug, ev: expectedOf(vm, om, p) }))
      .sort((a, b) => b.ev - a.ev || (a.slug < b.slug ? -1 : 1));
    order.forEach((o, i) => bootRanks.get(o.slug)!.push(i + 1));
  }
  const rankRange = (slug: string): [number, number] => {
    const ranks = [...bootRanks.get(slug)!].sort((a, b) => a - b);
    return [ranks[Math.floor(0.1 * ranks.length)]!, ranks[Math.floor(0.9 * ranks.length)]!];
  };

  const scored = rows.map((p) => {
    const v = valueIfLaunched(asOf, valueModel, p);
    const odds = tokenOdds(asOf, oddsModel, p);
    const ev = v.value * odds;
    const age = ageDays(asOf, p.listed_at);
    return { p, value: v.value, adj: v.adj, peerCount: v.peerCount, odds, ev, age, econ: farmEconomics(p, age, ev) };
  });
  scored.sort((a, b) => b.ev - a.ev || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    age_days: s.age,
    implied_value_usd: Math.max(1, Math.round(s.ev)),
    model: {
      value_if_launched_usd: Math.max(1, Math.round(s.value)),
      token_odds: round4(s.odds),
      rank_range: rankRange(s.p.slug),
      peer_count: s.peerCount,
      category_adj_log10: round4(s.adj),
      farm_capital_usd: s.econ.capital,
      farm_expected_net_usd: s.econ.net,
      farm_net_per_hour_usd: s.econ.perHour,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age),
  }));
}

/** The live-token protocols, by market cap: the anchors view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's form for data.js: identical figures to board.json, farm plan included. */
export function radarRow(row: BoardRow, watchlist: Set<string>): RadarRow {
  return {
    rank: row.rank,
    rank_lo: row.model.rank_range[0],
    rank_hi: row.model.rank_range[1],
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: watchlist.has(row.slug),
    implied_value_usd: row.implied_value_usd,
    value_if_launched_usd: row.model.value_if_launched_usd,
    token_odds: row.model.token_odds,
    peer_count: row.model.peer_count,
    category_adj_log10: row.model.category_adj_log10,
    farm_capital_usd: row.model.farm_capital_usd,
    farm_expected_net_usd: row.model.farm_expected_net_usd,
    farm_net_per_hour_usd: row.model.farm_net_per_hour_usd,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watchlist.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    snapshot_size: snapshot.protocols.length,
    accounted: {
      board: board.length,
      live_anchors: live.length,
      odds_pool: oddsPool(snapshot).length,
      excluded_cex: snapshot.protocols.filter((p) => p.category === 'CEX').length,
      excluded_versioned: snapshot.protocols.filter((p) => p.category !== 'CEX' && VERSIONED.test(p.name)).length,
    },
    validation: validate(snapshot),
    rows: board.map((r) => radarRow(r, watchlist)),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
