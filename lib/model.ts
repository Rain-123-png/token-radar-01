// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   multiple   = the category's launch multiple, learned from the snapshot's live protocols:
//                the median mcap/TVL of the category's own traded peers, shrunk toward the global
//                median by n/(n+6) and kept inside [0.02, 2.5] (see calibrate below)
//   base       = tvl_usd x multiple
//   growth     = clamp(change_7d, -40, 60) per cent
//   growthMult = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity   = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The growth and maturity constants are stated in the dashboard and changeable in the model sandbox;
// the multiples are recomputed from the snapshot on every run. No protocol name is ever
// special-cased: the same function scores every row.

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

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.25,
  growth_weight: 0.35,
  growth_floor: -40,
  growth_cap: 60,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How strongly a category's own median is trusted before it shrinks toward the global median. */
export const CALIBRATION_SHRINK_K = 6;

/** The applied multiple never leaves this band, however extreme a category's own peers are. */
export const MULTIPLE_FLOOR = 0.02;
export const MULTIPLE_CAP = 2.5;

export interface CategoryStat {
  category: string;
  peers: number;
  median: number;
  applied: number;
}

export interface Calibration {
  global_median: number;
  live_peers: number;
  by_category: Map<string, CategoryStat>;
  multipleFor: (category: string | null) => number;
}

function medianOf(values: number[]): number {
  const a = [...values].sort((x, y) => x - y);
  return a.length === 0 ? 0 : a[Math.floor(a.length / 2)]!;
}

/**
 * The launch multiple, learned from the snapshot itself: every live protocol with a market cap and a
 * TVL gives one observed mcap/TVL ratio; a category's multiple is the median of its own ratios,
 * shrunk toward the global median by n/(n+K) so a category with two lucky peers cannot run away
 * with the board. Exchange tokens are left out: an exchange's cap is not a protocol launch comp.
 */
export function calibrate(snapshot: Snapshot): Calibration {
  const raw: { category: string; ratio: number }[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0 || p.category === null || p.category === 'CEX') continue;
    const r = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(r) || r <= 0) continue;
    raw.push({ category: p.category, ratio: r });
  }
  // Winsorize at the snapshot's own 90th percentile: a traded peer with a near-zero attributed TVL
  // can post a ratio in the hundreds, and one such print must not mint a category's multiple.
  const sorted = raw.map((x) => x.ratio).sort((a, b) => a - b);
  const cap = sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(0.9 * sorted.length))]!;
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const x of raw) {
    const r = Math.min(x.ratio, cap);
    all.push(r);
    const list = ratios.get(x.category) ?? [];
    list.push(r);
    ratios.set(x.category, list);
  }
  const globalMedian = medianOf(all);
  const byCategory = new Map<string, CategoryStat>();
  for (const [category, list] of ratios) {
    const median = medianOf(list);
    const w = list.length / (list.length + CALIBRATION_SHRINK_K);
    const applied = Math.min(MULTIPLE_CAP, Math.max(MULTIPLE_FLOOR, w * median + (1 - w) * globalMedian));
    byCategory.set(category, { category, peers: list.length, median, applied });
  }
  return {
    global_median: globalMedian,
    live_peers: all.length,
    by_category: byCategory,
    multipleFor: (category) => {
      if (category === null) return globalMedian;
      return byCategory.get(category)?.applied ?? globalMedian;
    },
  };
}

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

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
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  watchlist: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface CategoryStatView {
  category: string;
  peers: number;
  median: number;
  applied: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  calibration: { global_median: number; live_peers: number; categories: CategoryStatView[] };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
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

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants, multiple: number = model.base_multiple): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const base = protocol.tvl_usd * multiple;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const calibration = calibrate(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const multiple = calibration.multipleFor(p.category);
    const { implied, growthPct, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, model, multiple);
    return { p, implied, growthPct, growthMult, maturityMult, age, multiple };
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
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.multiple),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol’s own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The gas token and the default stable asset on a chain, for concrete farm instructions.
 *  A chain this table does not know gets a neutral phrase, never a guessed token. */
function chainKit(chain: string): { gas: string | null; stable: string } {
  const c = chain.toLowerCase();
  if (c.includes('solana')) return { gas: 'SOL', stable: 'USDC' };
  if (c.includes('bsc') || c.includes('bnb') || c.includes('binance')) return { gas: 'BNB', stable: 'USDT' };
  if (c.includes('tron')) return { gas: 'TRX', stable: 'USDT' };
  if (c.includes('sui')) return { gas: 'SUI', stable: 'USDC' };
  if (c.includes('aptos')) return { gas: 'APT', stable: 'USDC' };
  if (c.includes('near')) return { gas: 'NEAR', stable: 'USDC' };
  if (c.includes('cosmos') || c.includes('osmosis')) return { gas: 'ATOM', stable: 'USDC' };
  if (c.includes('bitcoin')) return { gas: 'BTC', stable: 'USDT' };
  if (c.includes('hyperliquid')) return { gas: 'HYPE', stable: 'USDC' };
  if (c.includes('monad')) return { gas: 'MON', stable: 'USDC' };
  if (c.includes('stellar')) return { gas: 'XLM', stable: 'USDC' };
  if (c.includes('flare')) return { gas: 'FLR', stable: 'USDC' };
  if (c.includes('ripple') || c.includes('xrp')) return { gas: 'XRP', stable: 'USDC' };
  if (c.includes('starknet')) return { gas: 'STRK', stable: 'USDC' };
  if (c.includes('algorand')) return { gas: 'ALGO', stable: 'USDC' };
  if (c.includes('bittensor')) return { gas: 'TAO', stable: 'USDT' };
  if (c.includes('ethereum') || c.includes('base') || c.includes('arbitrum') || c.includes('optimism') || c.includes('ink') || c.includes('linea') || c.includes('scroll') || c.includes('zksync') || c.includes('blast') || c.includes('mode') || c.includes('abstract')) return { gas: 'ETH', stable: 'USDC' };
  if (c.includes('polygon')) return { gas: 'POL', stable: 'USDC' };
  if (c.includes('avalanche')) return { gas: 'AVAX', stable: 'USDC' };
  if (c.includes('fantom')) return { gas: 'FTM', stable: 'USDC' };
  if (c.includes('celo')) return { gas: 'CELO', stable: 'USDC' };
  if (c.includes('injective')) return { gas: 'INJ', stable: 'USDC' };
  if (c.includes('sei')) return { gas: 'SEI', stable: 'USDC' };
  if (c.includes('berachain')) return { gas: 'BERA', stable: 'USDC' };
  return { gas: null, stable: 'USDC' };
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

interface Playbook {
  action: (name: string, chain: string, kit: { gas: string; stable: string }, capital: number) => string;
  second: string;
  risk: string;
}

/** The category's playbook: the main position, a second qualifying action, and its named risk. */
function playbookFor(p: SnapshotProtocol): Playbook {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return {
    action: (n, ch, k, cap) => `Supply $${cap} of ${k.stable} to ${n} on ${ch}, then borrow about 30% of it back and repay within the week so both sides of the market see the wallet.`,
    second: 'Keep the health factor above 2.0 and add collateral rather than repaying if the market drops.',
    risk: 'Liquidation is the risk: a sharp price move against thin collateral closes the position at a penalty.',
  };
  if (c.includes('dex')) return {
    action: (n, ch, k, cap) => `Provide $${cap} split between ${k.stable} and the chain’s main asset in ${n}’s core pool on ${ch}, and make two small swaps through the same interface.`,
    second: 'Rebalance the position once a month instead of chasing pools; a steady position reads as a user, not a mercenary.',
    risk: 'Impermanent loss is the risk: if the pair diverges, the position can be worth less than holding the two assets.',
  };
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option')) return {
    action: (n, ch, k, cap) => `Deposit $${cap} of ${k.stable} as margin on ${n} and open one small hedged pair (long and short of similar size) so the account trades without directional exposure.`,
    second: 'Close and reopen a small position each week; volume over time counts more than one large trade.',
    risk: 'Funding and liquidation are the risks: a hedged pair still pays funding, and leverage can close a leg in a spike.',
  };
  if (c.includes('bridge')) return {
    action: (n, ch, k, cap) => `Bridge $${cap} of ${k.stable} through ${n} to ${ch}, then use the bridged funds in one app on the far side instead of bridging straight back.`,
    second: 'Repeat the crossing in the other direction two weeks later; round trips spread over time read as real usage.',
    risk: 'Bridge contracts are the risk: they are the most-hacked contracts in the sector, so keep the farmed amount small.',
  };
  if (c.includes('staking') || c.includes('restak')) return {
    action: (n, ch, k, cap) => `Stake about $${cap} of the chain’s staking asset through ${n} on ${ch} and keep the receipt token in the same wallet.`,
    second: 'Put the receipt token to work in one lending or liquidity app that accepts it, so the wallet shows two layers of activity.',
    risk: 'Lockup and slashing are the risks: unstaking can take days, and a validator fault can cost part of the stake.',
  };
  if (c.includes('curator') || c.includes('allocator')) return {
    action: (n, ch, k, cap) => `Deposit $${cap} of ${k.stable} into one of ${n}’s vaults on ${ch} and keep the vault shares untouched.`,
    second: 'After a month, move a quarter of the position into a second vault of the same curator so the wallet holds a history with both.',
    risk: 'Curator risk is the risk: the vault lends where the curator chooses, so a bad underlying market reaches your deposit.',
  };
  if (c.includes('prediction')) return {
    action: (n, ch, k, cap) => `Fund $${cap} on ${n} and take small positions in at least five different markets over two weeks rather than one large bet.`,
    second: 'Let some positions settle instead of selling out early; settled history is the activity a rewards program can count.',
    risk: 'The stake itself is the risk: a wrong market loses the amount placed, so size every position as a cost, not an investment.',
  };
  if (c.includes('rwa')) return {
    action: (n, ch, k, cap) => `Complete ${n}’s onboarding on ${ch} and mint about $${cap} of its yield asset, then hold it in the same wallet.`,
    second: 'Check whether the asset pays out on a schedule and leave the first payout untouched so the holding period is provable.',
    risk: 'Access is the risk: real-world-asset products can require identity checks and can restrict redemptions by region.',
  };
  if (c.includes('insurance')) return {
    action: (n, ch, k, cap) => `Buy about $${cap} of cover from ${n} on ${ch} for a position you actually hold, and keep the policy to expiry.`,
    second: 'Renew the cover once when it expires; a second policy period is the cheapest qualifying history there is.',
    risk: 'Payout terms are the risk: cover pays only on the events and evidence the policy names, so read them before relying on it.',
  };
  if (c.includes('stable')) return {
    action: (n, ch, k, cap) => `Mint or deposit about $${cap} of the stable asset through ${n} on ${ch} and hold the minted balance.`,
    second: 'Use the stable asset in one payment or pool inside the same ecosystem so the wallet shows circulation, not just a mint.',
    risk: 'Depeg is the risk: a stable asset that loses its peg takes the position with it, so watch the price during stress.',
  };
  return {
    action: (n, ch, k, cap) => `Deposit $${cap} of ${k.stable} into ${n} on ${ch} and keep the position open.`,
    second: 'Make one qualifying action each week, such as a deposit, a withdrawal of a small part, a swap or a vote.',
    risk: 'Smart-contract risk is the risk: unaudited or freshly upgraded contracts can lose funds, so keep the amount farm-sized.',
  };
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const kit = chainKit(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const book = playbookFor(p);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm. Fund it with ${kit.gas === null ? `a little of ${chain}’s gas token` : `a little ${kit.gas}`} on ${chain} for gas, and keep its seed phrase offline.`,
      cost: 'under $3 of gas to set up',
      time: '5 minutes',
    },
    {
      text: book.action(p.name, chain, kit, capital),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: book.second,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, and keep the weekly action going for the whole window.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: book.risk,
      cost: 'nothing to read, a position if ignored',
      time: '10 minutes to review',
    },
    {
      text: `Before you withdraw, open the protocol’s own points or rewards page and claim only from the link it publishes; then write the wallet, the dates and every transaction in a farm log.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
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
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow, watchlist: boolean = false): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    watchlist,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const calibration = calibrate(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    calibration: {
      global_median: round4(calibration.global_median),
      live_peers: calibration.live_peers,
      categories: [...calibration.by_category.values()]
        .map((c) => ({ category: c.category, peers: c.peers, median: round4(c.median), applied: round4(c.applied) }))
        .sort((a, b) => b.peers - a.peers),
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map((r) => radarRow(r, snapshot.watchlist.includes(r.slug))),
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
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
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
