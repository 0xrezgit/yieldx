/**
 * Comprehensive YT Investment Cycle, Capital Lineage, Asset Conversion,
 * Multi-Project/Market P&L, Ledger & Manual Points domain types.
 *
 * All project names, tokens, chains, and payment assets are 100% user-defined
 * and dynamic — nothing is hardcoded.
 */

export type MarketStatus =
  | 'active'
  | 'expired'
  | 'claim_pending'
  | 'partially_claimed'
  | 'claimed'
  | 'settled'
  | 'closed';

export type PricingStatus = 'priced' | 'unpriced' | 'manual' | 'market' | 'historical';

export type FinancialEventType =
  | 'external_deposit'
  | 'buy_yt'
  | 'rebuy_yt'
  | 'sell_position'
  | 'maturity_reached'
  | 'settlement'
  | 'claim_reward'
  | 'hold_reward'
  | 'convert_asset'
  | 'sell_asset'
  | 'receive_asset'
  | 'internal_transfer'
  | 'cross_chain_transfer'
  | 'pay_fee'
  | 'reinvest_market'
  | 'external_withdrawal'
  | 'reversal_adjustment';

/** Uniquely identifies an asset by symbol + chain + optional contract address. */
export interface AssetRef {
  symbol: string;
  chain: string;
  address?: string | null;
}

export interface CycleProject {
  id: string;
  name: string;
  protocol: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type InvestmentGoal =
  | 'points'
  | 'yield'
  | 'capital_appreciation'
  | 'points_and_yield'
  | 'hedging'
  | 'other';

export interface CycleMarket {
  id: string;
  projectId: string;
  name: string;
  tokenName: string;
  assetType: string; // e.g. 'YT', 'PT', or any user-entered instrument
  underlyingAsset: string;
  chain: string;
  protocol?: string | null;
  liveMarketId?: string | null;
  tokenAddress?: string | null;
  icon?: string | null;
  startDate: string;
  maturityDate: string;
  status: MarketStatus;
  manualPriceUsd?: number | null;
  manualPriceAt?: string | null;
  linkedPositionId?: string | null;
  legacyPositionId?: string | null;
  investmentGoal?: InvestmentGoal;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentCycle {
  id: string;
  name: string;
  description: string;
  status: 'active' | 'completed' | 'paused';
  createdAt: string;
  updatedAt: string;
}

export interface SourceAllocation {
  /** 'lot' (held balance lot), 'external' (new capital), or 'unallocated' */
  sourceType: 'lot' | 'external' | 'unallocated';
  /** ID of the source CostBasisLot or FinancialEvent when sourceType === 'lot' */
  sourceLotId?: string;
  sourceEventId?: string;
  sourceMarketId?: string;
  sourceProjectId?: string;
  asset: AssetRef;
  amount: number;
  usdValueAtUse: number | null;
}

export interface EventFee {
  amount: number;
  token: string;
  chain: string;
  usdValue: number | null;
  gasUsd?: number | null;
  included: boolean;
}

export interface FinancialEvent {
  id: string;
  at: string;
  type: FinancialEventType;
  cycleId?: string | null;
  projectId?: string | null;
  marketId?: string | null;
  /** Target cycle/project for internal_transfer */
  targetCycleId?: string | null;
  targetProjectId?: string | null;
  /** Units of market token (e.g. YT units bought/sold/settled) */
  marketUnits?: number;
  /** Asset leaving (paid / sold / converted / transferred / withdrawn) */
  fromAsset?: AssetRef | null;
  fromAmount?: number;
  fromUnitPriceUsd?: number | null;
  /** Asset entering (claimed / received / deposited / converted-to) */
  toAsset?: AssetRef | null;
  toAmount?: number;
  toUnitPriceUsd?: number | null;
  /** Total USD value of the primary action at event time; null = unpriced */
  usdValueAtTime: number | null;
  pricingStatus: PricingStatus;
  fees: EventFee[];
  txHash?: string;
  destTxHash?: string;
  platform?: string;
  /** Multi-source funding breakdown for buys/reinvestments */
  sourceAllocations?: SourceAllocation[];
  /** For reversal_adjustment: ID of the event being reversed/corrected */
  reversedEventId?: string | null;
  /** Optional analytical investment goal (never enters financial P&L) */
  investmentGoal?: InvestmentGoal;
  /** Optional legacy PositionEvent ID so synced events are never duplicated */
  legacyEventId?: string | null;
  note: string;
}

export interface CostBasisLot {
  id: string;
  assetKey: string;
  asset: AssetRef;
  originType: 'external_deposit' | 'claim' | 'conversion' | 'transfer' | 'sale' | 'unallocated';
  originEventId: string;
  sourceProjectId?: string | null;
  sourceMarketId?: string | null;
  cycleId?: string | null;
  initialAmount: number;
  remainingAmount: number;
  /** Total USD cost basis of the remainingAmount; null if unpriced */
  costBasisUsd: number | null;
  /** Cost per 1 unit in USD; null if unpriced */
  unitCostUsd: number | null;
  acquiredAt: string;
  /** Ancestor event IDs tracing capital lineage */
  lineage: string[];
  /** Unpriced flag so unknown values never silently become 0 */
  unpriced: boolean;
}

export interface HeldAssetBalance {
  assetKey: string;
  asset: AssetRef;
  amount: number;
  costBasisUsd: number | null;
  currentPriceUsd: number | null;
  priceSource: PricingStatus;
  lastValuedAt: string | null;
  currentValueUsd: number | null;
  unrealizedPnlUsd: number | null;
  unrealizedPnlPct: number | null;
  lots: CostBasisLot[];
  /** Distinct origin descriptions */
  origins: {
    originType: CostBasisLot['originType'];
    projectId?: string | null;
    marketId?: string | null;
    cycleId?: string | null;
    amount: number;
  }[];
  isUnpriced: boolean;
}

export interface ValuationSnapshot {
  id: string;
  at: string;
  assetKey: string;
  priceUsd: number;
  source: PricingStatus;
}

export interface PointsHistoryEntry {
  at: string;
  previousAmount: number;
  newAmount: number;
  note: string;
}

export interface PointsSeason {
  id: string;
  projectId: string;
  platformName: string;
  seasonName: string;
  marketId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  pointsAmount: number;
  createdAt: string;
  updatedAt: string;
  notes: string;
  history: PointsHistoryEntry[];
}

export interface CapitalCycleState {
  projects: CycleProject[];
  markets: CycleMarket[];
  cycles: InvestmentCycle[];
  events: FinancialEvent[];
  pointsSeasons: PointsSeason[];
  /** Manual current prices keyed by assetKey */
  manualAssetPrices: Record<string, { priceUsd: number; at: string; source: PricingStatus }>;
  valuationSnapshots: ValuationSnapshot[];
}

export interface MarketPnlReport {
  market: CycleMarket;
  effectiveStatus: MarketStatus;
  isMatured: boolean;
  totalBoughtUnits: number;
  totalSoldUnits: number;
  remainingUnits: number;
  totalBuyCostUsd: number;
  avgBuyPriceUsd: number;
  totalBuyFeesUsd: number;
  initialCapitalUsd: number;
  claimedRewardsCount: number;
  claimedRewardsUsd: number | null;
  saleAndSettlementProceedsUsd: number;
  remainingPositionValueUsd: number | null;
  sideFeesUsd: number;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  netPnlUsd: number | null;
  roiPct: number | null;
  isIncomplete: boolean;
  incompleteReasons: string[];
}

export interface ProjectPnlReport {
  project: CycleProject;
  marketsCount: number;
  activeMarketsCount: number;
  expiredMarketsCount: number;
  allocatedCapitalUsd: number;
  totalBuyCostUsd: number;
  claimedRewardsUsd: number | null;
  remainingRewardsValueUsd: number | null;
  exitedAssetsUsd: number;
  transferredOutUsd: number;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  netPnlUsd: number | null;
  roiPct: number | null;
  totalPoints: number;
  isIncomplete: boolean;
}

export interface CyclePnlReport {
  cycle: InvestmentCycle;
  initialExternalCapitalUsd: number;
  totalInjectedCapitalUsd: number;
  totalRewardsUsd: number | null;
  realizedProceedsUsd: number;
  currentAssetsValueUsd: number | null;
  withdrawnOutUsd: number;
  totalFeesUsd: number;
  netPnlUsd: number | null;
  roiPct: number | null;
  isIncomplete: boolean;
  timeline: FinancialEvent[];
}

export interface CyclePortfolioSummary {
  totalPortfolioValueUsd: number | null;
  openPositionsValueUsd: number | null;
  heldAssetsValueUsd: number | null;
  unspentClaimedRewardsValueUsd: number | null;
  totalNewCapitalUsd: number;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  totalFeesUsd: number;
  totalWithdrawalsUsd: number;
  netPnlUsd: number | null;
  roiPct: number | null;
  totalPoints: number;
  isIncomplete: boolean;
  unpricedCount: number;
}
