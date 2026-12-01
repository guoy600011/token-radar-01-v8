// Token launch radar, model v8: fitted, not guessed — tested held-out three
// times, with the evidence printed above the board, a fitted odds model, value
// ranges whose honesty is itself tested, and a farm verdict on every row.
// V8 widens the board from the 198 launches v7 ranked to 614 rows: the same
// 198 pre-token launches, priced by the same fitted formula, plus the 416
// protocols whose token already trades, ranked by that same formula in a
// clearly-marked Issued reference lane (their verdict is SKIP by
// construction — a token that already trades has no future drop to farm —
// and their farm steps are for using the protocol now, not farming a
// launch). The other 144 pre-token protocols stay off the ranked board, but
// they are priced with the same formula and named with their reason in the
// dashboard: ranking them would crown exchanges as launches. Priced by the
// fitted formula, the eight most valuable of them are Bybit ($481M),
// Bitfinex ($450M), Robinhood ($440M), WBTC ($326M), Binance staked ETH
// ($312M), Coinbase bridge ($306M), Bitget ($253M) and Binance Bitcoin
// ($225M) — every one of them a CEX, a bridge or a wrapped receipt, and 28
// of the 39 rows the base farm scenario would call FARM are from that same
// set. Their TVL is not launch value (a CEX's balances, a bridge's tokens in
// transit, a receipt's underlying), so they are priced, not ranked: the
// dashboard shows each one's fitted value beside its reason, and the board's
// launch ranking stays a ranking of launches. Nothing is silently dropped:
// 758 = 198 ranked launches + 416 issued reference + 144 priced, not ranked.
//
// Every term in this pricing model had to earn its place on held-out tests. The
// snapshot carries 128 protocols whose token already trades with a market cap.
// Test 1 is leave-one-out over those 128: price each one from the other 127,
// compare with the cap the market actually gave it, take the median absolute log
// error. Test 2 is split-half: sort the 128 by TVL, fit the constants on one half,
// price the other, then swap — a formula that only memorised its fitting set
// fails this one. Test 3 (new in v5) is walk-forward: sort the peers by listing
// date, fit the constants on the earlier-listed ones, price the later-listed
// ones — the direction time actually runs. All three tables ship in the dossier
// and on the dashboard (validateModel below computes them from the snapshot at
// build time):
//
//   test 1, leave-one-out                       median |log err|
//   global median multiple alone                1.62   (typical miss x5.1)
//   v2: category multiples + growth + maturity  1.64, no better than global
//   fitted: global multiple x size term         1.23   (typical miss x3.4)  KEPT
//   fitted + growth term                        1.27, worse — dropped
//   fitted + category (hard shrinkage)          1.23, no gain — dropped
//
//   test 2, split-half (pooled both directions) median |log err|
//   global median multiple alone                2.04   (typical miss x7.7)
//   fitted: global multiple x size term         1.52   (typical miss x4.6)  KEPT
//
// The size slope (-0.30) comes from test 1 alone; test 2 is a confirmation, never
// a fitting set — tuning to it would make it stop being a test.
//
// What survived is deliberately small:
//
//   peers        = protocols in the snapshot with a market cap (128 on this snapshot)
//   base         = median(mcap_usd / tvl_usd over peers)          = 0.2138
//   size factor  = (tvl_usd / median peer TVL) ^ -0.30
//                  (large books trade at thinner multiples; the one term the
//                  held-out tests kept, worth a 24% cut in median error)
//   implied      = round(tvl_usd * base * size factor)
//
// Category is not a pricing term — on this snapshot its signal is mostly size in
// disguise. It survives in the launch odds. V5 replaces v4's flat odds (the
// plain average of two base rates, which printed the same number on most rows)
// with a blend: half a logistic model fitted on the snapshot's own outcomes
// (outcome: the protocol carries a market cap; terms: log TVL, log age, chain
// count, 7-day TVL change — weights fitted on all 641 complete-feature rows by
// the study scripts and shipped below as constants), half the flat two-rate
// average (the cap-carrying share of the row's category and of its age cohort,
// each shrunk with a +2/+4 prior). Rows missing a feature the logistic needs
// get the flat average alone. The recipe was chosen on a split-half Brier test
// that validateOdds below recomputes at build time: the blend beats the flat
// average and the base rate out of sample. The odds are honest about their
// spread — the median board row sits near 18%, because that is what the
// snapshot supports; they never move a price.
//
// Every row also carries a value range, not just a point: the P25–P75 band of
// the pricing model's own leave-one-out residuals on the live peers, applied
// multiplicatively. The band's honesty is tested the same way it is built —
// rangeStats below measures how many peers' real caps actually land inside
// their leave-one-out band, and the dashboard prints that coverage next to
// the band definition.
//
// And every row carries a farm verdict under one stated scenario (SCENARIO
// below): if the protocol launches, a qualifying small wallet's expected drop
// is worth 0.002% of the row's P25 value, floored at $10 and capped at $400 —
// small-wallet allocations do not scale with protocol size, so the cap does
// most of the work. Expected net = odds x drop − the plan's fees; net per
// hour divides by the plan's minutes. FARM at $7.50/hour or better, MARGINAL
// when the expected net is positive but under the bar, SKIP when it is not
// positive. Change the scenario and the verdicts move; the scenario is
// printed on the dashboard. V6 also prices every row under SCENARIO_HARSH
// (half the drop share, half the cap, a $10/hour bar) and marks the rows
// whose verdict flips as scenario-sensitive.
//
// Every protocol in the snapshot is accounted for: 416 already record a token
// (128 of them carry a usable market cap — the priced comps the model learns
// from; 288 record a token but no usable cap), 198 pre-token protocols are
// ranked on the board as launches, and the other 144 pre-token protocols are
// set aside with a named reason in four buckets (bridge, liquid staking,
// exchange, versioned or wrapped) — the dashboard prices each one with the
// same formula, lists it with its reason, and closes the accounting with a
// verification strip. Nothing is silently dropped.
//
// Farm verdicts are decided on the base scenario alone (SCENARIO below): the
// harsher scenario is kept only as a per-row sensitivity mark, never as a
// second gate — v7's mistake was letting the harsh scenario shrink the FARM
// list to a single row in the telling. A row whose verdict flips between the
// two scenarios is marked scenario-sensitive, and the dashboard prints the
// counts under both. Issued rows are SKIP under both: odds 0, so the expected
// net is just the plan's fees, and there is no launch to farm.
//
// The honest caveat, printed on the dashboard too: even the winning formula
// typically misses a live cap by about x3. Pre-token value is a ranking, not an
// oracle — the board orders protocols by a tested rule and shows its error bars.
//
// No protocol name is ever special-cased. The same code prices every row, and the
// dashboard recomputes each row from the same inputs so the page and board.json agree.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  /** Exponent of the size term: (tvl / median peer tvl) ^ size_slope. Fitted by LOO. */
  size_slope: number;
  /** Shrinkage weight (in phantom protocols) for launch base rates. */
  launch_prior_n: number;
  /** TVL at or above which a non-watchlist row sits in the Early lane. */
  early_lane_tvl: number;
}

export const MODEL: ModelConstants = {
  size_slope: -0.3,
  launch_prior_n: 12,
  early_lane_tvl: 50_000_000,
};

export const MODEL_VERSION = 'radar-8-full';

/** One candidate formula's held-out score, computed at build time by validateModel. */
export interface ValidationRow {
  candidate: string;
  loo_median_log_err: number;
  typical_miss: number;
  within_2x_pct: number;
  within_3x_pct: number;
  verdict: 'kept' | 'dropped';
}

/** Live-token protocols shown in the dashboard's Live view, by market cap. */
export const LIVE_ROWS = 24;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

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
  token_status: 'pre-token' | 'issued';
  on_watchlist: boolean;
  lane: 'Watchlist' | 'Early' | 'Long tail' | 'Issued reference';
  age_days: number | null;
  implied_value_usd: number;
  value_p25_usd: number;
  value_p75_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_harsh: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_sensitive: boolean;
  expected_net_usd: number;
  net_per_hour_usd: number;
  model: {
    base_multiple: number;
    size_factor: number;
    effective_multiple: number;
    launch_odds: number;
    odds_logistic: number | null;
    odds_flat: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  on_watchlist: boolean;
  lane: 'Watchlist' | 'Early' | 'Long tail' | 'Issued reference';
  token_status: 'pre-token' | 'issued';
  mcap_usd: number | null;
  symbol: string | null;
  implied_value_usd: number;
  value_p25_usd: number;
  value_p75_usd: number;
  base_multiple: number;
  size_factor: number;
  effective_multiple: number;
  launch_odds: number;
  odds_logistic: number | null;
  odds_flat: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_harsh: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_sensitive: boolean;
  expected_net_usd: number;
  net_per_hour_usd: number;
  farm_cost_usd: number;
  farm_minutes: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface CategoryStat {
  category: string;
  peers: number;
  median_ratio: number;
  multiple: number;
}

/** How launch-prone a category's neighbourhood is: tokenised share, shrunk to the overall rate. */
export interface LaunchStat {
  category: string;
  protocols: number;
  tokenized: number;
  base_rate: number;
}

/** Tokenised share of one age cohort, shrunk to the overall rate the same way. */
export interface AgeStat {
  cohort: string;
  protocols: number;
  tokenized: number;
  base_rate: number;
}

/** A pre-token protocol the board sets aside, with the reason in data form — and its fitted value, priced but not ranked. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  implied_value_usd: number;
  reason: 'bridge' | 'liquid_staking' | 'exchange' | 'versioned_or_wrapped';
}

/** One candidate odds model's held-out Brier score, recomputed at build time. */
export interface OddsValidation {
  folds: number;
  rows: { model: string; brier: number; shipped?: boolean }[];
}

/** Which odds recipe the board ships, and the measured reason, computed at build time. */
export interface OddsShipped {
  variant: 'blend' | 'blend-interaction' | 'blend-catprior';
  label: string;
  terms: string[];
  why: string;
}

/** What removing one logistic term does to its held-out Brier score. */
export interface OddsTermRow {
  term: string;
  brier_without: number;
  brier_full: number;
  verdict: 'kept' | 'no gain';
}

/** The value band's multipliers and its measured leave-one-out coverage. */
export interface RangeStats {
  p25_mult: number;
  p75_mult: number;
  p10_mult: number;
  p90_mult: number;
  coverage_2575_pct: number;
  coverage_1090_pct: number;
  peers: number;
}

/** The stated farm scenario every verdict is computed under. */
export interface Scenario {
  drop_share: number;
  drop_min_usd: number;
  drop_max_usd: number;
  wage_bar_usd: number;
}

export const SCENARIO: Scenario = {
  drop_share: 0.00002,
  drop_min_usd: 10,
  drop_max_usd: 400,
  wage_bar_usd: 7.5,
};

/**
 * The second, harsher scenario every verdict is stress-checked against in v6:
 * the drop is worth half as much of the P25 value, the small-wallet cap is
 * halved, and the wage bar rises. A row whose verdict differs between the two
 * scenarios is marked scenario-sensitive on the board.
 */
export const SCENARIO_HARSH: Scenario = {
  drop_share: 0.00001,
  drop_min_usd: 5,
  drop_max_usd: 200,
  wage_bar_usd: 10,
};

/** Verdict counts under both scenarios, and how many rows flip between them. */
export interface VerdictCounts {
  base: { FARM: number; MARGINAL: number; SKIP: number };
  harsh: { FARM: number; MARGINAL: number; SKIP: number };
  sensitive: number;
  farm_both: number;
}

/** Cap-carrying share of one group (category or age cohort), shrunk with the +2/+4 prior. */
export interface OddsStat {
  group: string;
  protocols: number;
  with_cap: number;
  rate: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_median_ratio: number;
  median_peer_tvl: number;
  peer_count: number;
  overall_launch_rate: number;
  validation: ValidationRow[];
  odds_validation: OddsValidation;
  odds_walk_forward: OddsValidation;
  odds_shipped: OddsShipped;
  odds_terms: OddsTermRow[];
  range_stats: RangeStats;
  scenario: Scenario;
  scenario_harsh: Scenario;
  verdict_counts: VerdictCounts;
  farm_worthy: number;
  odds_stats: { categories: OddsStat[]; cohorts: OddsStat[] };
  launch_stats: LaunchStat[];
  age_stats: AgeStat[];
  set_aside: SetAsideRow[];
  watchlist_size: number;
  snapshot_size: number;
  tokenised_size: number;
  tokenised_split: { priced_comps: number; no_usable_cap: number };
  board_size: number;
  launch_size: number;
  issued_size: number;
  lane_counts: { Watchlist: number; Early: number; 'Long tail': number; 'Issued reference': number };
  early_size: number;
  live_size: number;
  pre_token_size: number;
  excluded: { bridge: number; liquid_staking: number; exchange: number; versioned_or_wrapped: number };
  categories: CategoryStat[];
  rows: RadarRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A protocol records a trading token when the snapshot carries a market cap for it. */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** A protocol records no token at all: no cap, no CoinGecko id, no symbol. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * Categories that are a wrapper over an asset that already trades, not a launch of
 * their own: a bridge's TVL is other protocols' tokens in transit, a liquid staking
 * balance is the staking asset wearing a receipt. The watchlist rule excludes the
 * same families, and the board follows it for the rows it adds itself.
 */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Rankable on the board: pre-token, not a derivative of a traded token, not a versioned pool. Watchlist rows are always kept. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

/** What the market pays per TVL dollar, learned from the snapshot's own live-token peers. */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): { globalMedian: number; stats: CategoryStat[]; byCategory: Map<string, CategoryStat> } {
  const peers = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const globalMedian = median(peers.map((p) => p.mcap_usd! / p.tvl_usd));
  const grouped = new Map<string, number[]>();
  for (const p of peers) {
    const key = p.category ?? 'Uncategorised';
    const list = grouped.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    grouped.set(key, list);
  }
  const stats: CategoryStat[] = [];
  const byCategory = new Map<string, CategoryStat>();
  for (const [category, ratios] of grouped) {
    const med = median(ratios);
    // The v2 formula, kept only so the dashboard can show what was dropped and why:
    // fewer than three priced peers falls back to the global median, the rest is
    // shrunk toward it with the old prior of 20 and clamped to [0.04, 0.9].
    const shrunk = ratios.length < 3 ? globalMedian : (ratios.length * med + 20 * globalMedian) / (ratios.length + 20);
    const stat: CategoryStat = {
      category,
      peers: ratios.length,
      median_ratio: round4(med),
      multiple: round4(Math.min(0.9, Math.max(0.04, shrunk))),
    };
    stats.push(stat);
    byCategory.set(category, stat);
  }
  stats.sort((a, b) => b.peers - a.peers || (a.category < b.category ? -1 : 1));
  return { globalMedian, stats, byCategory };
}

/** The protocols the model learns from: a trading token with a real market cap. */
export function livePeers(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

export interface FittedBase {
  globalMedian: number;
  medianPeerTvl: number;
  peers: number;
}

/** The two fitted constants: what the market pays per TVL dollar, and the typical peer's size. */
export function fittedBase(snapshot: Snapshot): FittedBase {
  const peers = livePeers(snapshot);
  return {
    globalMedian: median(peers.map((p) => p.mcap_usd! / p.tvl_usd)),
    medianPeerTvl: median(peers.map((p) => p.tvl_usd)),
    peers: peers.length,
  };
}

/** Launch base rates per category: tokenised share shrunk toward the overall rate. */
export function launchRates(snapshot: Snapshot, model: ModelConstants = MODEL): { overall: number; stats: LaunchStat[]; byCategory: Map<string, number> } {
  const tokenized = (p: SnapshotProtocol): boolean => hasToken(p) || (p.mcap_usd !== null && p.mcap_usd > 0);
  const overall = snapshot.protocols.filter(tokenized).length / Math.max(1, snapshot.protocols.length);
  const grouped = new Map<string, { n: number; tok: number }>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? 'Uncategorised';
    const g = grouped.get(key) ?? { n: 0, tok: 0 };
    g.n += 1;
    if (tokenized(p)) g.tok += 1;
    grouped.set(key, g);
  }
  const stats: LaunchStat[] = [];
  const byCategory = new Map<string, number>();
  for (const [category, g] of grouped) {
    const rate = (g.tok + overall * model.launch_prior_n) / (g.n + model.launch_prior_n);
    stats.push({ category, protocols: g.n, tokenized: g.tok, base_rate: round4(rate) });
    byCategory.set(category, rate);
  }
  stats.sort((a, b) => b.protocols - a.protocols || (a.category < b.category ? -1 : 1));
  return { overall, stats, byCategory };
}

const AGE_COHORTS: { label: string; lo: number; hi: number }[] = [
  { label: 'Under 6 months', lo: 0, hi: 180 },
  { label: '6–12 months', lo: 180, hi: 365 },
  { label: '1–2 years', lo: 365, hi: 730 },
  { label: '2–3 years', lo: 730, hi: 1095 },
  { label: 'Over 3 years', lo: 1095, hi: Number.POSITIVE_INFINITY },
];

/** Tokenised share per age cohort, each shrunk toward the overall rate with the launch prior. */
export function ageRates(snapshot: Snapshot, model: ModelConstants = MODEL): { stats: AgeStat[]; rateFor: (age: number | null) => number } {
  const tokenized = (p: SnapshotProtocol): boolean => hasToken(p) || (p.mcap_usd !== null && p.mcap_usd > 0);
  const overall = snapshot.protocols.filter(tokenized).length / Math.max(1, snapshot.protocols.length);
  const buckets = AGE_COHORTS.map((c) => ({ ...c, n: 0, tok: 0 }));
  const noDate = { n: 0, tok: 0 };
  for (const p of snapshot.protocols) {
    const a = ageDays(snapshot.as_of, p.listed_at);
    if (a === null) {
      noDate.n += 1;
      if (tokenized(p)) noDate.tok += 1;
      continue;
    }
    const b = buckets.find((x) => a >= x.lo && a < x.hi)!;
    b.n += 1;
    if (tokenized(p)) b.tok += 1;
  }
  const shrink = (n: number, tok: number): number => (tok + overall * model.launch_prior_n) / (n + model.launch_prior_n);
  const stats: AgeStat[] = buckets.map((b) => ({ cohort: b.label, protocols: b.n, tokenized: b.tok, base_rate: round4(shrink(b.n, b.tok)) }));
  if (noDate.n > 0) stats.push({ cohort: 'No listing date', protocols: noDate.n, tokenized: noDate.tok, base_rate: round4(shrink(noDate.n, noDate.tok)) });
  const rateFor = (age: number | null): number => {
    if (age === null) return stats.find((s) => s.cohort === 'No listing date')?.base_rate ?? overall;
    const label = AGE_COHORTS.find((c) => age >= c.lo && age < c.hi)!.label;
    return stats.find((s) => s.cohort === label)!.base_rate;
  };
  return { stats, rateFor };
}

/**
 * The launch odds. The outcome is narrow and checkable: the protocol carries
 * a market cap in the snapshot (144 of 758 do; 288 more record a token — an
 * identifier — but no usable cap, and they count as not carrying one here).
 * V6 keeps the v5 blend as the default recipe and puts it through a second
 * test (walk-forward) plus two richer challengers (validateOdds,
 * validateOddsWalkForward, decideOdds below); a challenger ships only if it
 * beats the blend on both tests.
 *
 * The flat half is v4's two-rate average with the cap outcome: the cap-carrying
 * share of the row's category and of its age cohort, each shrunk with a +2/+4
 * prior toward the group's own mean. The logistic half is a four-term model
 * (log TVL, log age, chain count, 7-day TVL change) whose weights were fitted
 * on all 641 complete-feature rows of this snapshot by the study scripts and
 * ship as constants; validateOdds below re-runs the recipe split-half at build
 * time so the Brier table on the dashboard is measured, not quoted. The blend
 * halves the two; a row missing a feature the logistic needs (no listing date,
 * no 7-day change) gets the flat average alone. The odds never move a price.
 */
export const ODDS_WEIGHTS = [-1.7879, -0.127, 0.716, 0.141, -0.2242];
export const ODDS_MU = [7.6812, 6.2886, 4.9048, 0.985];
export const ODDS_SD = [0.7658, 0.9866, 10.7504, 176.3854];
export const ODDS_TERM_NAMES = ['Log TVL', 'Log age', 'Chain count', '7-day TVL change'];

function carriesCap(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null;
}

const ODDS_COHORT_EDGES = [180, 365, 730, 1095];
const ODDS_COHORT_LABELS = ['Under 6 months', '6–12 months', '1–2 years', '2–3 years', 'Over 3 years or no date'];

function oddsCohortIndex(age: number | null): number {
  if (age === null) return ODDS_COHORT_EDGES.length;
  for (let i = 0; i < ODDS_COHORT_EDGES.length; i++) if (age < ODDS_COHORT_EDGES[i]!) return i;
  return ODDS_COHORT_EDGES.length;
}

export interface FlatRates {
  byCategory: Map<string | null, number>;
  byCohort: Map<number, number>;
  global: number;
}

/** The flat two-rate odds inputs fitted on a set of rows: cap shares, +2/+4 shrunk. */
export function flatRates(rows: SnapshotProtocol[], asOf: string): FlatRates {
  const shrink = (n: number, tok: number): number => (tok + 2) / (n + 4);
  const byCategory = new Map<string | null, number>();
  const cats = new Map<string | null, { n: number; tok: number }>();
  const cohorts = new Map<number, { n: number; tok: number }>();
  for (const p of rows) {
    const c = cats.get(p.category) ?? { n: 0, tok: 0 };
    c.n += 1;
    if (carriesCap(p)) c.tok += 1;
    cats.set(p.category, c);
    const k = oddsCohortIndex(ageDays(asOf, p.listed_at));
    const b = cohorts.get(k) ?? { n: 0, tok: 0 };
    b.n += 1;
    if (carriesCap(p)) b.tok += 1;
    cohorts.set(k, b);
  }
  for (const [cat, g] of cats) byCategory.set(cat, shrink(g.n, g.tok));
  const byCohort = new Map<number, number>();
  for (const [k, g] of cohorts) byCohort.set(k, shrink(g.n, g.tok));
  return { byCategory, byCohort, global: shrink(rows.length, rows.filter(carriesCap).length) };
}

export function flatOdds(p: SnapshotProtocol, asOf: string, rates: FlatRates): number {
  const cat = rates.byCategory.get(p.category) ?? rates.global;
  const coh = rates.byCohort.get(oddsCohortIndex(ageDays(asOf, p.listed_at))) ?? rates.global;
  return (cat + coh) / 2;
}

/** The flat rates fitted on the whole snapshot, with the counts behind them, for the dashboard. */
export function oddsStats(snapshot: Snapshot): { categories: OddsStat[]; cohorts: OddsStat[] } {
  const rates = flatRates(snapshot.protocols, snapshot.as_of);
  const cats = new Map<string, { n: number; tok: number }>();
  for (const p of snapshot.protocols) {
    const key = p.category ?? 'Uncategorised';
    const g = cats.get(key) ?? { n: 0, tok: 0 };
    g.n += 1;
    if (carriesCap(p)) g.tok += 1;
    cats.set(key, g);
  }
  const categories: OddsStat[] = [...cats.entries()].map(([group, g]) => ({
    group,
    protocols: g.n,
    with_cap: g.tok,
    rate: round4(rates.byCategory.get(group === 'Uncategorised' ? null : group) ?? rates.global),
  }));
  categories.sort((a, b) => b.protocols - a.protocols || (a.group < b.group ? -1 : 1));
  const cohorts: OddsStat[] = ODDS_COHORT_LABELS.map((label, k) => {
    const members = snapshot.protocols.filter((p) => oddsCohortIndex(ageDays(snapshot.as_of, p.listed_at)) === k);
    return {
      group: label,
      protocols: members.length,
      with_cap: members.filter(carriesCap).length,
      rate: round4(rates.byCohort.get(k) ?? rates.global),
    };
  });
  return { categories, cohorts };
}

/** The four logistic features, or null when the row cannot feed the model. */
export function oddsFeatures(p: SnapshotProtocol, asOf: string): number[] | null {
  const age = ageDays(asOf, p.listed_at);
  if (age === null || p.change_7d === null || !(p.tvl_usd > 0)) return null;
  return [Math.log10(p.tvl_usd), Math.log1p(age), p.chains.length, p.change_7d];
}

export function logisticOdds(p: SnapshotProtocol, asOf: string): number | null {
  const f = oddsFeatures(p, asOf);
  if (f === null) return null;
  let z = ODDS_WEIGHTS[0]!;
  for (let i = 0; i < 4; i++) z += ODDS_WEIGHTS[i + 1]! * ((f[i]! - ODDS_MU[i]!) / ODDS_SD[i]!);
  return 1 / (1 + Math.exp(-z));
}

/** One row's shipped odds: half logistic, half flat; flat alone when features are missing. */
export function blendedOdds(p: SnapshotProtocol, asOf: string, rates: FlatRates): { odds: number; logistic: number | null; flat: number } {
  const flat = flatOdds(p, asOf, rates);
  const logistic = logisticOdds(p, asOf);
  return {
    odds: round4(logistic === null ? flat : 0.5 * (logistic + flat)),
    logistic: logistic === null ? null : round4(logistic),
    flat: round4(flat),
  };
}

/** Deterministic PRNG (mulberry32) so the odds validation folds are reproducible. */
function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gradient-descent logistic fit on the kept feature columns, L2 = 3, as in the study scripts. */
function fitLogit(trainF: number[][], trainY: number[], cols: number[]): (f: number[]) => number {
  const n = trainF.length;
  const mu = cols.map((c) => trainF.reduce((s, f) => s + f[c]!, 0) / n);
  const sd = cols.map((c, j) => {
    const m = mu[j]!;
    const s = Math.sqrt(trainF.reduce((sum, f) => sum + (f[c]! - m) ** 2, 0) / n);
    return s > 0 ? s : 1;
  });
  const X = trainF.map((f) => [1, ...cols.map((c, j) => (f[c]! - mu[j]!) / sd[j]!)]);
  const w = new Array<number>(cols.length + 1).fill(0);
  for (let iter = 0; iter < 3000; iter++) {
    const grad = new Array<number>(w.length).fill(0);
    for (let i = 0; i < n; i++) {
      let z = 0;
      for (let j = 0; j < w.length; j++) z += w[j]! * X[i]![j]!;
      const d = 1 / (1 + Math.exp(-z)) - trainY[i]!;
      for (let j = 0; j < w.length; j++) grad[j]! += X[i]![j]! * d;
    }
    for (let j = 0; j < w.length; j++) {
      const reg = j === 0 ? 0 : (3 * w[j]!) / n;
      w[j] = w[j]! - 0.1 * (grad[j]! / n + reg);
    }
  }
  return (f: number[]) => {
    let z = w[0]!;
    cols.forEach((c, j) => {
      z += w[j + 1]! * ((f[c]! - mu[j]!) / sd[j]!);
    });
    return 1 / (1 + Math.exp(-z));
  };
}

/** The odds feature vector for one candidate set, or null when the row cannot feed the model. */
function oddsFeaturesVariant(p: SnapshotProtocol, asOf: string, rates: FlatRates, variant: OddsShipped['variant']): number[] | null {
  const f = oddsFeatures(p, asOf);
  if (f === null) return null;
  if (variant === 'blend') return f;
  if (variant === 'blend-interaction') return [...f, f[0]! * f[1]!];
  return [...f, rates.byCategory.get(p.category) ?? rates.global];
}

const ODDS_CANDIDATES: { id: string; name: string }[] = [
  { id: 'base', name: 'Base rate (training-set mean)' },
  { id: 'flat', name: 'Flat two-rate average (v4 odds)' },
  { id: 'logit', name: 'Logistic, four terms' },
  { id: 'blend', name: 'Blend: half logistic, half flat' },
  { id: 'logit-int', name: 'Logistic + interaction (log TVL x log age)' },
  { id: 'blend-int', name: 'Blend + interaction term' },
  { id: 'logit-cat', name: 'Logistic + category prior' },
  { id: 'blend-cat', name: 'Blend + category prior' },
];

interface OddsFoldScore {
  sums: Map<string, number>;
  counts: Map<string, number>;
}

/**
 * Score every odds candidate on one train/test split. Rates, standardisation
 * and weights come from the training rows only. Base rate and flat score every
 * test row; the logistic candidates and their blends score the
 * complete-feature rows, the only ones they can price. When abl is given, the
 * four-term ablation (refit without each term in turn) is accumulated into it:
 * a term whose removal raises the held-out Brier earned its place.
 */
function scoreOddsFold(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  abl: { sums: number[]; count: number } | null,
): OddsFoldScore {
  const sums = new Map<string, number>();
  const counts = new Map<string, number>();
  const add = (id: string, pred: number, y: number): void => {
    sums.set(id, (sums.get(id) ?? 0) + (pred - y) ** 2);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  };
  const yOf = (p: SnapshotProtocol): number => (carriesCap(p) ? 1 : 0);
  const rates = flatRates(train, asOf);
  const baseRate = train.reduce((s, p) => s + yOf(p), 0) / Math.max(1, train.length);
  const trainC = train.filter((p) => oddsFeatures(p, asOf) !== null);
  const trainY = trainC.map(yOf);
  const mk = (variant: OddsShipped['variant']): ((f: number[]) => number) =>
    fitLogit(
      trainC.map((p) => oddsFeaturesVariant(p, asOf, rates, variant)!),
      trainY,
      variant === 'blend' ? [0, 1, 2, 3] : [0, 1, 2, 3, 4],
    );
  const fit4 = mk('blend');
  const fitInt = mk('blend-interaction');
  const fitCat = mk('blend-catprior');
  const ablated =
    abl === null
      ? null
      : [0, 1, 2, 3].map((drop) =>
          fitLogit(
            trainC.map((p) => oddsFeatures(p, asOf)!),
            trainY,
            [0, 1, 2, 3].filter((c) => c !== drop),
          ),
        );
  for (const p of test) {
    const y = yOf(p);
    const flat = flatOdds(p, asOf, rates);
    add('base', baseRate, y);
    add('flat', flat, y);
    const f4 = oddsFeatures(p, asOf);
    if (f4 !== null) {
      const lg = fit4(f4);
      add('logit', lg, y);
      add('blend', 0.5 * (lg + flat), y);
      const lgI = fitInt(oddsFeaturesVariant(p, asOf, rates, 'blend-interaction')!);
      add('logit-int', lgI, y);
      add('blend-int', 0.5 * (lgI + flat), y);
      const lgC = fitCat(oddsFeaturesVariant(p, asOf, rates, 'blend-catprior')!);
      add('logit-cat', lgC, y);
      add('blend-cat', 0.5 * (lgC + flat), y);
      if (abl !== null && ablated !== null) {
        ablated.forEach((pr, j) => {
          abl.sums[j] = abl.sums[j]! + (pr(f4) - y) ** 2;
        });
        abl.count += 1;
      }
    }
  }
  return { sums, counts };
}

function mergeOddsFolds(folds: OddsFoldScore[]): Map<string, number> {
  const sums = new Map<string, number>();
  const counts = new Map<string, number>();
  for (const f of folds) {
    for (const [id, s] of f.sums) sums.set(id, (sums.get(id) ?? 0) + s);
    for (const [id, n] of f.counts) counts.set(id, (counts.get(id) ?? 0) + n);
  }
  const out = new Map<string, number>();
  for (const [id, s] of sums) out.set(id, s / Math.max(1, counts.get(id) ?? 0));
  return out;
}

function oddsCandidateRows(briers: Map<string, number>): OddsValidation['rows'] {
  return ODDS_CANDIDATES.map((c) => ({ model: c.name, brier: round4(briers.get(c.id) ?? 0) }));
}

/**
 * Split-half Brier validation of the odds recipes, recomputed at build time:
 * shuffle the snapshot (three fixed seeds), fit every candidate on one half —
 * rates, standardisation and weights all training-half only — and score the
 * other half, then swap.
 */
export function validateOdds(snapshot: Snapshot): { validation: OddsValidation; terms: OddsTermRow[]; raw: Map<string, number> } {
  const rows = snapshot.protocols;
  const abl = { sums: [0, 0, 0, 0], count: 0 };
  const folds: OddsFoldScore[] = [];
  for (const seed of [11, 23, 37]) {
    const rand = rng32(seed);
    const idx = rows.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = idx[i]!;
      idx[i] = idx[j]!;
      idx[j] = tmp;
    }
    const half = Math.floor(idx.length / 2);
    const halves: [number[], number[]][] = [
      [idx.slice(0, half), idx.slice(half)],
      [idx.slice(half), idx.slice(0, half)],
    ];
    for (const [trainIdx, testIdx] of halves) {
      folds.push(scoreOddsFold(trainIdx.map((i) => rows[i]!), testIdx.map((i) => rows[i]!), snapshot.as_of, abl));
    }
  }
  const raw = mergeOddsFolds(folds);
  const full = raw.get('logit') ?? 0;
  return {
    validation: { folds: folds.length, rows: oddsCandidateRows(raw) },
    terms: ODDS_TERM_NAMES.map((term, j) => {
      const without = abl.count > 0 ? abl.sums[j]! / abl.count : 0;
      return { term, brier_without: round4(without), brier_full: round4(full), verdict: without > full ? ('kept' as const) : ('no gain' as const) };
    }),
    raw,
  };
}

/**
 * Walk-forward Brier validation of the same candidates, new in v6: sort the
 * complete-feature protocols by listing date (slug breaks ties), fit each
 * candidate on the earlier-listed rows and score the later-listed ones, at
 * two cut points (half and three quarters of the dated rows), pooling the
 * errors. Every candidate is fitted and scored on complete-feature rows
 * only — the rows the logistic can price — so the table compares like with
 * like, in the direction time runs.
 */
export function validateOddsWalkForward(snapshot: Snapshot): { validation: OddsValidation; raw: Map<string, number> } {
  const complete = snapshot.protocols
    .filter((p) => oddsFeatures(p, snapshot.as_of) !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
  const folds: OddsFoldScore[] = [];
  for (const cut of [Math.floor(complete.length / 2), Math.floor((complete.length * 3) / 4)]) {
    folds.push(scoreOddsFold(complete.slice(0, cut), complete.slice(cut), snapshot.as_of, null));
  }
  const raw = mergeOddsFolds(folds);
  return { validation: { folds: folds.length, rows: oddsCandidateRows(raw) }, raw };
}

/**
 * The shipping decision for the odds recipe, from the two Brier tests: a
 * richer blend ships only if it beats the v5 blend on BOTH split-half and
 * walk-forward; if both richer blends qualify, the one with the lower pooled
 * score ships. Otherwise the v5 blend ships and the panel prints why not.
 */
export function decideOdds(split: Map<string, number>, wf: Map<string, number>): OddsShipped {
  const fmt = (n: number): string => n.toFixed(4);
  const blendSplit = split.get('blend') ?? 0;
  const blendWf = wf.get('blend') ?? 0;
  const cands: { variant: OddsShipped['variant']; id: string; label: string; term: string }[] = [
    { variant: 'blend-interaction', id: 'blend-int', label: 'Blend + interaction term', term: 'Log TVL x log age interaction' },
    { variant: 'blend-catprior', id: 'blend-cat', label: 'Blend + category prior', term: 'Category cap-rate prior' },
  ];
  const winners = cands.filter((c) => (split.get(c.id) ?? Number.POSITIVE_INFINITY) < blendSplit && (wf.get(c.id) ?? Number.POSITIVE_INFINITY) < blendWf);
  if (winners.length === 0) {
    const parts = cands.map(
      (c) => `${c.label.toLowerCase()} scores ${fmt(split.get(c.id) ?? 0)} split-half and ${fmt(wf.get(c.id) ?? 0)} walk-forward against the shipped blend's ${fmt(blendSplit)} and ${fmt(blendWf)}`,
    );
    return {
      variant: 'blend',
      label: 'Blend: half logistic, half flat',
      terms: [...ODDS_TERM_NAMES],
      why: `Two richer odds recipes were tried against the shipped blend on both Brier tests and neither won both: ${parts.join('; ')}. The v5 blend ships unchanged.`,
    };
  }
  winners.sort((a, b) => split.get(a.id)! + wf.get(a.id)! - (split.get(b.id)! + wf.get(b.id)!));
  const w = winners[0]!;
  return {
    variant: w.variant,
    label: w.label,
    terms: [...ODDS_TERM_NAMES, w.term],
    why: `${w.label} beat the v5 blend on both Brier tests — split-half ${fmt(split.get(w.id) ?? 0)} against ${fmt(blendSplit)}, walk-forward ${fmt(wf.get(w.id) ?? 0)} against ${fmt(blendWf)} — so it ships: half that logistic, half the flat average, the logistic refitted on all complete-feature rows of the snapshot.`,
  };
}

/**
 * The shipped per-row odds. For the v5 blend this is the shipped-constants
 * recipe (blendedOdds). For a richer blend that won both tests, the logistic
 * half is refitted on all complete-feature rows of the snapshot at build
 * time — fitLogit is a fixed-iteration gradient descent, so the fit is
 * deterministic and the build stays byte-identical across runs.
 */
export function shippedOddsFn(
  snapshot: Snapshot,
  variant: OddsShipped['variant'],
): (p: SnapshotProtocol) => { odds: number; logistic: number | null; flat: number } {
  const asOf = snapshot.as_of;
  const flat = flatRates(snapshot.protocols, asOf);
  if (variant === 'blend') return (p) => blendedOdds(p, asOf, flat);
  const trainC = snapshot.protocols.filter((p) => oddsFeatures(p, asOf) !== null);
  const trainY = trainC.map((p) => (carriesCap(p) ? 1 : 0));
  const predict = fitLogit(
    trainC.map((p) => oddsFeaturesVariant(p, asOf, flat, variant)!),
    trainY,
    [0, 1, 2, 3, 4],
  );
  return (p) => {
    const flatP = flatOdds(p, asOf, flat);
    const f = oddsFeaturesVariant(p, asOf, flat, variant);
    const logistic = f === null ? null : predict(f);
    return {
      odds: round4(logistic === null ? flatP : 0.5 * (logistic + flatP)),
      logistic: logistic === null ? null : round4(logistic),
      flat: round4(flatP),
    };
  };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = q * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, sorted.length - 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

/**
 * The value band: leave-one-out residuals of the fitted pricing formula on the
 * live peers. The shipped multipliers are the residuals' P25/P75 (and P10/P90)
 * quantiles; the coverage figures are measured the honest way — each peer's
 * band is built from the other peers' residuals only, then the peer's real cap
 * is checked against it.
 */
export function rangeStats(snapshot: Snapshot, model: ModelConstants = MODEL): RangeStats {
  const peers = livePeers(snapshot);
  const preds: number[] = [];
  const resids: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const others = peers.filter((_, j) => j !== i);
    const gm = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
    const medTvl = median(others.map((q) => q.tvl_usd));
    const pred = peers[i]!.tvl_usd * gm * Math.pow(peers[i]!.tvl_usd / medTvl, model.size_slope);
    preds.push(pred);
    resids.push(Math.log(peers[i]!.mcap_usd!) - Math.log(pred));
  }
  const sorted = [...resids].sort((a, b) => a - b);
  let in2575 = 0;
  let in1090 = 0;
  for (let i = 0; i < peers.length; i++) {
    const others = resids.filter((_, j) => j !== i).sort((a, b) => a - b);
    const actual = Math.log(peers[i]!.mcap_usd!);
    const mid = Math.log(preds[i]!);
    if (actual >= mid + quantile(others, 0.25) && actual <= mid + quantile(others, 0.75)) in2575 += 1;
    if (actual >= mid + quantile(others, 0.1) && actual <= mid + quantile(others, 0.9)) in1090 += 1;
  }
  return {
    p25_mult: round4(Math.exp(quantile(sorted, 0.25))),
    p75_mult: round4(Math.exp(quantile(sorted, 0.75))),
    p10_mult: round4(Math.exp(quantile(sorted, 0.1))),
    p90_mult: round4(Math.exp(quantile(sorted, 0.9))),
    coverage_2575_pct: Math.round((in2575 / peers.length) * 100),
    coverage_1090_pct: Math.round((in1090 / peers.length) * 100),
    peers: peers.length,
  };
}

/** One row's farm verdict under a stated scenario: expected drop against the plan's own fees and minutes. */
export function verdictFor(
  odds: number,
  valueP25: number,
  costUsd: number,
  minutes: number,
  scenario: Scenario = SCENARIO,
): { verdict: 'FARM' | 'MARGINAL' | 'SKIP'; expectedNet: number; netPerHour: number } {
  const drop = Math.min(scenario.drop_max_usd, Math.max(scenario.drop_min_usd, scenario.drop_share * valueP25));
  const expectedNet = odds * drop - costUsd;
  const netPerHour = expectedNet / (minutes / 60);
  return {
    verdict: netPerHour >= scenario.wage_bar_usd ? 'FARM' : expectedNet > 0 ? 'MARGINAL' : 'SKIP',
    expectedNet: Math.round(expectedNet),
    netPerHour: Math.round(netPerHour * 100) / 100,
  };
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * Leave-one-out validation of every candidate pricing formula over the live peers:
 * each peer is priced from the others and the error against its real cap is logged.
 * This runs at build time on the sealed snapshot, so the numbers on the dashboard
 * are the numbers this code measured, not a claim copied from anywhere.
 */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL): ValidationRow[] {
  const peers = livePeers(snapshot);
  const specs: { name: string; verdict: 'kept' | 'dropped'; price: (p: SnapshotProtocol, others: SnapshotProtocol[]) => number }[] = [
    {
      name: 'Global median multiple alone',
      verdict: 'dropped',
      price: (p, others) => p.tvl_usd * median(others.map((q) => q.mcap_usd! / q.tvl_usd)),
    },
    {
      name: 'Category multiples + growth + maturity + breadth (v2)',
      verdict: 'dropped',
      price: (p, others) => {
        const gm = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
        const cat = others.filter((q) => (q.category ?? 'Uncategorised') === (p.category ?? 'Uncategorised'));
        const catMed = cat.length > 0 ? median(cat.map((q) => q.mcap_usd! / q.tvl_usd)) : gm;
        const mult = cat.length < 3 ? gm : clamp((cat.length * catMed + 20 * gm) / (cat.length + 20), 0.04, 0.9);
        const growth = 1 + (clamp(finite(p.change_7d, 0), -50, 100) / 100) * 0.45;
        const age = ageDays(snapshot.as_of, p.listed_at) ?? 365;
        const maturity = 0.65 + (clamp(age, 0, 1095) / 1095) * 0.35;
        const breadth = 1 + Math.min(Math.max(p.chains.length - 1, 0), 5) * 0.015;
        return p.tvl_usd * mult * growth * maturity * breadth;
      },
    },
    {
      name: 'Fitted: base multiple x size term (this model)',
      verdict: 'kept',
      price: (p, others) => {
        const gm = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
        const medTvl = median(others.map((q) => q.tvl_usd));
        return p.tvl_usd * gm * Math.pow(p.tvl_usd / medTvl, model.size_slope);
      },
    },
    {
      name: 'Fitted + 7-day growth term',
      verdict: 'dropped',
      price: (p, others) => {
        const gm = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
        const medTvl = median(others.map((q) => q.tvl_usd));
        const growth = 1 + 0.3 * clamp(finite(p.change_7d, 0) / 100, -0.5, 1);
        return p.tvl_usd * gm * Math.pow(p.tvl_usd / medTvl, model.size_slope) * growth;
      },
    },
    {
      name: 'Fitted + category tilt (hard shrinkage)',
      verdict: 'dropped',
      price: (p, others) => {
        const gm = median(others.map((q) => q.mcap_usd! / q.tvl_usd));
        const medTvl = median(others.map((q) => q.tvl_usd));
        const cat = others.filter((q) => (q.category ?? 'Uncategorised') === (p.category ?? 'Uncategorised'));
        const tilt = cat.length > 0 ? Math.pow(median(cat.map((q) => q.mcap_usd! / q.tvl_usd)) / gm, cat.length / (cat.length + 60)) : 1;
        return p.tvl_usd * gm * Math.pow(p.tvl_usd / medTvl, model.size_slope) * tilt;
      },
    },
  ];
  const rows: ValidationRow[] = specs.map((spec) => {
    const errs: number[] = [];
    let within2 = 0;
    let within3 = 0;
    for (let i = 0; i < peers.length; i++) {
      const p = peers[i]!;
      const others = peers.filter((_, j) => j !== i);
      const err = Math.abs(Math.log(spec.price(p, others)) - Math.log(p.mcap_usd!));
      errs.push(err);
      if (err <= Math.log(2)) within2 += 1;
      if (err <= Math.log(3)) within3 += 1;
    }
    const med = median(errs);
    return {
      candidate: spec.name,
      loo_median_log_err: round4(med),
      typical_miss: round4(Math.exp(med)),
      within_2x_pct: Math.round((within2 / peers.length) * 100),
      within_3x_pct: Math.round((within3 / peers.length) * 100),
      verdict: spec.verdict,
    };
  });
  // Test 2, split-half: sort the peers by TVL, fit each formula's constants on one
  // half and price the other, then swap and pool the errors. The fitted slope is
  // NOT re-tuned here — it stays at the value test 1 chose, so this stays a test.
  const byTvl = [...peers].sort((a, b) => a.tvl_usd - b.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const half = Math.floor(byTvl.length / 2);
  const halves: [SnapshotProtocol[], SnapshotProtocol[]][] = [
    [byTvl.slice(0, half), byTvl.slice(half)],
    [byTvl.slice(half), byTvl.slice(0, half)],
  ];
  const splitSpecs: { name: string; verdict: 'kept' | 'dropped'; price: (p: SnapshotProtocol, fit: SnapshotProtocol[]) => number }[] = [
    {
      name: 'Split-half: global median multiple alone',
      verdict: 'dropped',
      price: (p, fit) => p.tvl_usd * median(fit.map((q) => q.mcap_usd! / q.tvl_usd)),
    },
    {
      name: 'Split-half: fitted size term (this model)',
      verdict: 'kept',
      price: (p, fit) => {
        const gm = median(fit.map((q) => q.mcap_usd! / q.tvl_usd));
        const medTvl = median(fit.map((q) => q.tvl_usd));
        return p.tvl_usd * gm * Math.pow(p.tvl_usd / medTvl, model.size_slope);
      },
    },
  ];
  for (const spec of splitSpecs) {
    const errs: number[] = [];
    let within2 = 0;
    let within3 = 0;
    for (const [fit, test] of halves) {
      for (const p of test) {
        const err = Math.abs(Math.log(spec.price(p, fit)) - Math.log(p.mcap_usd!));
        errs.push(err);
        if (err <= Math.log(2)) within2 += 1;
        if (err <= Math.log(3)) within3 += 1;
      }
    }
    const med = median(errs);
    rows.push({
      candidate: spec.name,
      loo_median_log_err: round4(med),
      typical_miss: round4(Math.exp(med)),
      within_2x_pct: Math.round((within2 / errs.length) * 100),
      within_3x_pct: Math.round((within3 / errs.length) * 100),
      verdict: spec.verdict,
    });
  }
  // Test 3, walk-forward: sort the peers by listing date and run time forwards —
  // fit each formula's constants on the earlier-listed peers, price the
  // later-listed ones, at two cut points (half and three quarters of the dated
  // peers), pooling the errors. Peers with no listing date cannot be ordered
  // in time and sit this test out. The slope is again never re-tuned.
  const dated = peers
    .filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
  const wfSpecs = splitSpecs.map((s) => ({ ...s, name: s.name.replace('Split-half:', 'Walk-forward:') }));
  for (const spec of wfSpecs) {
    const errs: number[] = [];
    let within2 = 0;
    let within3 = 0;
    for (const cut of [Math.floor(dated.length / 2), Math.floor((dated.length * 3) / 4)]) {
      const fit = dated.slice(0, cut);
      const test = dated.slice(cut);
      for (const p of test) {
        const err = Math.abs(Math.log(spec.price(p, fit)) - Math.log(p.mcap_usd!));
        errs.push(err);
        if (err <= Math.log(2)) within2 += 1;
        if (err <= Math.log(3)) within3 += 1;
      }
    }
    const med = median(errs);
    rows.push({
      candidate: spec.name,
      loo_median_log_err: round4(med),
      typical_miss: round4(Math.exp(med)),
      within_2x_pct: Math.round((within2 / errs.length) * 100),
      within_3x_pct: Math.round((within3 / errs.length) * 100),
      verdict: spec.verdict,
    });
  }
  return rows;
}

export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  base: FittedBase,
  launchRate: number,
  model: ModelConstants = MODEL,
): { implied: number; sizeFactor: number; effectiveMultiple: number; launchRate: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const sizeFactor = Math.pow(protocol.tvl_usd / base.medianPeerTvl, model.size_slope);
  const effectiveMultiple = base.globalMedian * sizeFactor;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * effectiveMultiple));
  return { implied, sizeFactor, effectiveMultiple, launchRate, age };
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

export function buildBoard(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  ranges: RangeStats | null = null,
  oddsFn: ((p: SnapshotProtocol) => { odds: number; logistic: number | null; flat: number }) | null = null,
): BoardRow[] {
  const base = fittedBase(snapshot);
  const { overall, byCategory } = launchRates(snapshot, model);
  const flat = flatRates(snapshot.protocols, snapshot.as_of);
  const shippedOdds = oddsFn ?? ((p: SnapshotProtocol) => blendedOdds(p, snapshot.as_of, flat));
  const rs = ranges ?? rangeStats(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The board carries every rankable pre-token protocol in the snapshot, and
  // every protocol whose token already trades, in the Issued reference lane.
  // One fitted formula prices every row, launches and issued alike, so the
  // board's single ranking is one claim, not two. The 144 set-aside
  // pre-token protocols are deliberately NOT here: their TVL is not launch
  // value, and pricing them into this ranking would crown exchanges as
  // launches (see the file header). They are priced, not ranked, in
  // buildRadar's set_aside list.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && (isRankable(p) || !isPreToken(p))) chosen.set(p.slug, p);
  }
  const watch = new Set(snapshot.watchlist);
  const scored = [...chosen.values()].map((p) => {
    const issued = !isPreToken(p);
    const rate = byCategory.get(p.category ?? 'Uncategorised') ?? overall;
    const v = impliedValue(p, snapshot.as_of, base, rate, model);
    // An issued protocol has no future drop to farm: its launch odds are 0,
    // so the expected net is just the plan's fees and the verdict is SKIP
    // under both scenarios. Its farm steps are for using it now, not for
    // farming a launch (issuedFarmSteps below).
    const blend = issued ? { odds: 0, logistic: null, flat: 0 } : shippedOdds(p);
    const p25 = Math.max(1, Math.round(v.implied * rs.p25_mult));
    const p75 = Math.max(1, Math.round(v.implied * rs.p75_mult));
    const totals = farmTotals(p.chains, v.age);
    const verdict = verdictFor(blend.odds, p25, totals.cost_usd, totals.minutes);
    const harsh = verdictFor(blend.odds, p25, totals.cost_usd, totals.minutes, SCENARIO_HARSH);
    return {
      p,
      issued,
      ...v,
      odds: blend.odds,
      oddsLogistic: blend.logistic,
      oddsFlat: blend.flat,
      p25,
      p75,
      ...verdict,
      verdictHarsh: harsh.verdict,
      verdictSensitive: harsh.verdict !== verdict.verdict,
    };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    token_status: s.issued ? 'issued' : 'pre-token',
    on_watchlist: watch.has(s.p.slug),
    lane: s.issued ? 'Issued reference' : watch.has(s.p.slug) ? 'Watchlist' : s.p.tvl_usd >= model.early_lane_tvl ? 'Early' : 'Long tail',
    age_days: s.age,
    implied_value_usd: s.implied,
    value_p25_usd: s.p25,
    value_p75_usd: s.p75,
    verdict: s.verdict,
    verdict_harsh: s.verdictHarsh,
    verdict_sensitive: s.verdictSensitive,
    expected_net_usd: s.expectedNet,
    net_per_hour_usd: s.netPerHour,
    model: {
      base_multiple: round4(base.globalMedian),
      size_factor: round4(s.sizeFactor),
      effective_multiple: round4(s.effectiveMultiple),
      launch_odds: s.odds,
      odds_logistic: s.oddsLogistic,
      odds_flat: s.oddsFlat,
      age_days: s.age,
    },
    farm_steps: (s.issued ? issuedFarmSteps(s.p, s.age) : farmSteps(s.p, s.age)).map(stepText),
  }));
}

/** Why a pre-token protocol is not on the board, in the four accounting buckets. */
export function exclusionReason(p: SnapshotProtocol): 'bridge' | 'liquid_staking' | 'exchange' | 'versioned_or_wrapped' | null {
  if (!isPreToken(p) || isRankable(p)) return null;
  if (p.category === 'CEX' || EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return 'exchange';
  if (p.category === 'Bridge' || p.category === 'Canonical Bridge') return 'bridge';
  if (p.category === 'Liquid Staking' || p.category === 'Liquid Restaking' || p.category === 'Restaked BTC') return 'liquid_staking';
  return 'versioned_or_wrapped';
}

export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** Gas tier of a chain, in plain dollars, for honest farm costs. */
function gasTier(chain: string): { label: string; swap: number; deposit: number } {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return { label: 'Ethereum mainnet gas', swap: 6, deposit: 9 };
  if (c === 'solana' || c === 'sui' || c === 'aptos' || c === 'near') return { label: `${chain} fees`, swap: 1, deposit: 1 };
  if (c === 'bitcoin') return { label: 'Bitcoin fees', swap: 3, deposit: 4 };
  return { label: `${chain} gas`, swap: 2, deposit: 3 };
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 20_000_000) return 75;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it so both sides of the book see your wallet.`;
  if (c.includes('dex') || c.includes('derivative') || c.includes('perpetual')) return `Trade a $${capital} position on ${name} on ${chain}: one swap in, one swap out, then leave a small resting order open.`;
  if (c.includes('bridge') || c.includes('canonical')) return `Bridge $${capital} of USDC to ${chain} through ${name} and spend the bridged funds in one app on the far side.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the liquid receipt token in the same wallet.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into one curated vault of ${name} on ${chain} and keep the vault shares untouched.`;
  if (c.includes('rwa')) return `Mint $${capital} of the real-world-asset token ${name} issues on ${chain} and hold it past the next monthly attestation.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} for one month and keep the policy NFT in the wallet.`;
  if (c.includes('yield') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and leave the LP position open.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold the balance.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and take one position in its most liquid market.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * Six concrete steps per protocol, derived from its own record: category drives the
 * action, its first chain drives the gas cost, its TVL drives the capital, its age
 * drives the hold. The dashboard rebuilds the same plan from the same fields.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasTier(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  return [
    {
      text: `Create a fresh wallet for ${p.name} alone and fund it with $${capital + 20} on ${chain}; keep the seed phrase on paper, never in a screenshot.`,
      cost: `about $${gas.deposit} of ${gas.label} to fund and approve`,
      time: '10 minutes',
    },
    {
      text: actionFor(p, capital, chain),
      cost: `$${capital} of capital plus about $${gas.deposit} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Repeat one small qualifying action every week (a $${Math.max(10, Math.round(capital / 5))} top-up, swap or vote) so the wallet shows a pattern, not a single visit.`,
      cost: `about $${gas.swap} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, across at least two weekly snapshots, before you change its size.`,
      cost: `the $${capital} stays locked in the position for the whole hold`,
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s own points, rewards or governance page every Sunday and claim only through links that page publishes; never pay a third party to claim for you.`,
      cost: 'nothing to check; a claim, if one opens, is one more gas fee',
      time: '5 minutes a week',
    },
    {
      text: `Log the wallet address, every date, amount and transaction hash in a farm diary, and set a calendar reminder for day ${hold} to decide: extend, resize or unwind.`,
      cost: 'nothing but the diary',
      time: '5 minutes',
    },
  ];
}

/**
 * Six concrete steps for an issued protocol: the token already trades, so
 * there is no future drop to farm and the plan is for using the protocol now
 * — hold its token, use its app, vote. Same cost and time structure as
 * farmSteps (same chain gas tier, same capital bands, same hold), so the
 * verdict math treats both plans alike; the verdict itself is SKIP, because
 * the expected drop is zero and the net is just the plan's fees.
 */
export function issuedFarmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasTier(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const token = p.symbol ?? 'its token';
  return [
    {
      text: `Create a fresh wallet for ${p.name} alone and fund it with $${capital + 20} on ${chain}; keep the seed phrase on paper, never in a screenshot.`,
      cost: `about $${gas.deposit} of ${gas.label} to fund and approve`,
      time: '10 minutes',
    },
    {
      text: actionForIssued(p, capital, chain, token),
      cost: `$${capital} of capital plus about $${gas.deposit} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Repeat one small qualifying action every week (a $${Math.max(10, Math.round(capital / 5))} top-up, swap or vote) so the wallet shows a pattern, not a single visit.`,
      cost: `about $${gas.swap} of gas a week`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days, across at least two weekly snapshots, before you change its size.`,
      cost: `the $${capital} stays locked in the position for the whole hold`,
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s own governance or rewards page every Sunday and vote or claim only through links that page publishes; never pay a third party to claim for you.`,
      cost: 'nothing to check; a claim, if one opens, is one more gas fee',
      time: '5 minutes a week',
    },
    {
      text: `Log the wallet address, every date, amount and transaction hash in a farm diary, and set a calendar reminder for day ${hold} to decide: extend, resize or unwind.`,
      cost: 'nothing but the diary',
      time: '5 minutes',
    },
  ];
}

function actionForIssued(p: SnapshotProtocol, capital: number, chain: string, token: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it so both sides of the book see your wallet.`;
  if (c.includes('dex') || c.includes('derivative') || c.includes('perpetual')) return `Trade a $${capital} position on ${name} on ${chain}: one swap in, one swap out, then leave a small resting order open.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of ${token} through ${name} on ${chain} and keep the staking receipt in the same wallet.`;
  if (c.includes('bridge') || c.includes('canonical')) return `Bridge $${capital} of USDC to ${chain} through ${name} and spend the bridged funds in one app on the far side.`;
  if (c.includes('rwa')) return `Mint $${capital} of the real-world-asset token ${name} issues on ${chain} and hold it past the next monthly attestation.`;
  if (c.includes('yield') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and leave the LP position open.`;
  return `Buy $${capital} of ${token} through ${name} on ${chain} and hold it in the same wallet.`;
}

/**
 * What one row's farm plan costs in fees and minutes, from the same chain, capital
 * and hold the steps themselves use: fund + act + one small action a week + a
 * claim at the end. The capital itself is not a cost — it stays in the position.
 */
export function farmTotals(chains: string[], age: number | null): { cost_usd: number; minutes: number } {
  const gas = gasTier(chains.length > 0 ? chains[0]! : 'its main chain');
  const hold = holdDaysFor(age);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const cost = gas.deposit * 2 + gas.swap * (weeks + 1);
  const minutes = 30 + 15 * weeks;
  return { cost_usd: cost, minutes };
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => hasToken(p) && p.mcap_usd !== null && p.category !== 'CEX')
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
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  const totals = farmTotals(row.chains, row.age_days);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    on_watchlist: row.on_watchlist,
    lane: row.lane,
    token_status: row.token_status,
    mcap_usd: row.mcap_usd,
    symbol: row.symbol,
    implied_value_usd: row.implied_value_usd,
    value_p25_usd: row.value_p25_usd,
    value_p75_usd: row.value_p75_usd,
    base_multiple: row.model.base_multiple,
    size_factor: row.model.size_factor,
    effective_multiple: row.model.effective_multiple,
    launch_odds: row.model.launch_odds,
    odds_logistic: row.model.odds_logistic,
    odds_flat: row.model.odds_flat,
    verdict: row.verdict,
    verdict_harsh: row.verdict_harsh,
    verdict_sensitive: row.verdict_sensitive,
    expected_net_usd: row.expected_net_usd,
    net_per_hour_usd: row.net_per_hour_usd,
    farm_cost_usd: totals.cost_usd,
    farm_minutes: totals.minutes,
  };
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const ranges = rangeStats(snapshot, model);
  const oddsCheck = validateOdds(snapshot);
  const oddsWf = validateOddsWalkForward(snapshot);
  const shipped = decideOdds(oddsCheck.raw, oddsWf.raw);
  const shippedId = shipped.variant === 'blend' ? 'blend' : shipped.variant === 'blend-interaction' ? 'blend-int' : 'blend-cat';
  const markShipped = (v: OddsValidation): OddsValidation => ({
    folds: v.folds,
    rows: v.rows.map((r, i) => (ODDS_CANDIDATES[i]!.id === shippedId ? { ...r, model: `${r.model} (shipped)`, shipped: true } : r)),
  });
  const board = buildBoard(snapshot, model, ranges, shippedOddsFn(snapshot, shipped.variant));
  const verdictCounts: VerdictCounts = {
    base: {
      FARM: board.filter((r) => r.verdict === 'FARM').length,
      MARGINAL: board.filter((r) => r.verdict === 'MARGINAL').length,
      SKIP: board.filter((r) => r.verdict === 'SKIP').length,
    },
    harsh: {
      FARM: board.filter((r) => r.verdict_harsh === 'FARM').length,
      MARGINAL: board.filter((r) => r.verdict_harsh === 'MARGINAL').length,
      SKIP: board.filter((r) => r.verdict_harsh === 'SKIP').length,
    },
    sensitive: board.filter((r) => r.verdict_sensitive).length,
    farm_both: board.filter((r) => r.verdict === 'FARM' && r.verdict_harsh === 'FARM').length,
  };
  const live = liveRows(snapshot);
  const { globalMedian, stats } = categoryMultiples(snapshot, model);
  const base = fittedBase(snapshot);
  const rates = launchRates(snapshot, model);
  const pricedComps = snapshot.protocols.filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length;
  const excluded = { bridge: 0, liquid_staking: 0, exchange: 0, versioned_or_wrapped: 0 };
  const setAside: SetAsideRow[] = [];
  let preToken = 0;
  for (const p of snapshot.protocols) {
    if (!isPreToken(p)) continue;
    preToken += 1;
    const reason = exclusionReason(p);
    if (reason !== null) {
      excluded[reason] += 1;
      // Priced, not ranked: the same fitted formula, so the reader can see
      // what the model would say — and see why it must not say it on the
      // board. Bybit's fitted $481M is the price of a CEX's balances, not
      // of a launch.
      const fitted = Math.max(1, Math.round(p.tvl_usd * base.globalMedian * Math.pow(p.tvl_usd / base.medianPeerTvl, model.size_slope)));
      setAside.push({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, implied_value_usd: fitted, reason });
    }
  }
  setAside.sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_median_ratio: round4(globalMedian),
    median_peer_tvl: Math.round(base.medianPeerTvl),
    peer_count: base.peers,
    overall_launch_rate: round4(rates.overall),
    validation: validateModel(snapshot, model),
    odds_validation: markShipped(oddsCheck.validation),
    odds_walk_forward: markShipped(oddsWf.validation),
    odds_shipped: shipped,
    odds_terms: oddsCheck.terms,
    range_stats: ranges,
    scenario: SCENARIO,
    scenario_harsh: SCENARIO_HARSH,
    verdict_counts: verdictCounts,
    farm_worthy: verdictCounts.base.FARM,
    odds_stats: oddsStats(snapshot),
    launch_stats: rates.stats,
    age_stats: ageRates(snapshot, model).stats,
    set_aside: setAside,
    watchlist_size: snapshot.watchlist.length,
    snapshot_size: snapshot.protocols.length,
    tokenised_size: snapshot.protocols.length - preToken,
    tokenised_split: { priced_comps: pricedComps, no_usable_cap: snapshot.protocols.length - preToken - pricedComps },
    board_size: board.length,
    launch_size: board.filter((r) => r.token_status === 'pre-token').length,
    issued_size: board.filter((r) => r.token_status === 'issued').length,
    lane_counts: {
      Watchlist: board.filter((r) => r.lane === 'Watchlist').length,
      Early: board.filter((r) => r.lane === 'Early').length,
      'Long tail': board.filter((r) => r.lane === 'Long tail').length,
      'Issued reference': board.filter((r) => r.lane === 'Issued reference').length,
    },
    early_size: board.filter((r) => r.token_status === 'pre-token' && !r.on_watchlist).length,
    live_size: live.length,
    pre_token_size: preToken,
    excluded,
    categories: stats,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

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
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `the board holds ${board.length} rows, under the 100-row floor`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `row ${byRank[i]!.slug} outranks ${byRank[i - 1]!.slug} on implied value`;
  if (board.length >= 2 && byRank[0]!.implied_value_usd === byRank[byRank.length - 1]!.implied_value_usd) return 'all rows share one implied value';
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
