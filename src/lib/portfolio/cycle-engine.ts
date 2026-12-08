import type {
  AssetRef,
  CapitalCycleState,
  CostBasisLot,
  CycleMarket,
  CyclePnlReport,
  CyclePortfolioSummary,
  CycleProject,
  EventFee,
  FinancialEvent,
  HeldAssetBalance,
  InvestmentCycle,
  MarketPnlReport,
  MarketStatus,
  PointsSeason,
  PricingStatus,
  ProjectPnlReport,
} from '../../types/cycle';

const QTY_EPS = 1e-10;
const ROUND_QTY = 1e10;
const ROUND_USD = 1e8;

export const roundQty = (n: number): number => (Math.abs(n) < QTY_EPS ? 0 : Math.round(n * ROUND_QTY) / ROUND_QTY);
export const roundUsd = (n: number): number => (Math.abs(n) < 1e-12 ? 0 : Math.round(n * ROUND_USD) / ROUND_USD);

/** Unique asset identifier: symbol + chain + optional contract address (never symbol alone). */
export function assetKey(a: Pick<AssetRef, 'symbol' | 'chain' | 'address'>): string {
  return `${a.symbol.trim().toUpperCase()}::${a.chain.trim().toLowerCase()}::${(a.address ?? '').trim().toLowerCase()}`;
}

export function sameAsset(a: AssetRef, b: AssetRef): boolean {
  return assetKey(a) === assetKey(b);
}

export function sumSeparateFeesUsd(fees: EventFee[]): { total: number; separate: number; hasUnpriced: boolean } {
  let total = 0;
  let separate = 0;
  let hasUnpriced = false;
  for (const f of fees) {
    const gas = f.gasUsd ?? 0;
    if (f.usdValue === null || !Number.isFinite(f.usdValue)) {
      if (f.amount > 0) hasUnpriced = true;
      if (gas > 0) {
        total += gas;
        separate += gas;
      }
      continue;
    }
    const v = f.usdValue + gas;
    total += v;
    if (!f.included) separate += v;
  }
  return { total: roundUsd(total), separate: roundUsd(separate), hasUnpriced };
}

function localDayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function looseAssetKey(a: Pick<AssetRef, 'symbol' | 'chain'>): string {
  return `${a.symbol.trim().toUpperCase()}::${a.chain.trim().toLowerCase()}`;
}

function producedAssetKeys(e: FinancialEvent): Set<string> {
  const keys = new Set<string>();
  if (
    e.toAsset &&
    (e.type === 'external_deposit' ||
      e.type === 'receive_asset' ||
      e.type === 'claim_reward' ||
      e.type === 'sell_position' ||
      e.type === 'settlement' ||
      e.type === 'convert_asset' ||
      e.type === 'sell_asset' ||
      e.type === 'cross_chain_transfer' ||
      e.type === 'internal_transfer')
  ) {
    keys.add(looseAssetKey(e.toAsset));
  }
  return keys;
}

function consumedAssetKeys(e: FinancialEvent): Set<string> {
  const keys = new Set<string>();
  const isConsumer =
    e.type === 'reinvest_market' ||
    e.type === 'convert_asset' ||
    e.type === 'sell_asset' ||
    e.type === 'cross_chain_transfer' ||
    e.type === 'internal_transfer' ||
    e.type === 'external_withdrawal' ||
    ((e.type === 'buy_yt' || e.type === 'rebuy_yt') &&
      Boolean(e.sourceAllocations?.some((a) => a.sourceType === 'lot')));

  if (!isConsumer) return keys;
  if (e.fromAsset) keys.add(looseAssetKey(e.fromAsset));
  if (e.sourceAllocations) {
    for (const alloc of e.sourceAllocations) {
      if (alloc.sourceType === 'lot' || e.type === 'reinvest_market') {
        keys.add(looseAssetKey(alloc.asset));
      }
    }
  }
  return keys;
}

export function sortFinancialEvents(events: FinancialEvent[]): FinancialEvent[] {
  const base = events
    .map((e, i) => ({ e, i, t: new Date(e.at).getTime() }))
    .sort((a, b) => a.t - b.t || a.i - b.i);

  const result: FinancialEvent[] = [];
  let idx = 0;
  while (idx < base.length) {
    const day = localDayKey(base[idx].t);
    let end = idx + 1;
    while (end < base.length && localDayKey(base[end].t) === day) end++;

    if (end - idx === 1) {
      result.push(base[idx].e);
      idx = end;
      continue;
    }

    const group = base.slice(idx, end);
    const n = group.length;
    const prod = group.map((x) => producedAssetKeys(x.e));
    const cons = group.map((x) => consumedAssetKeys(x.e));
    const adj: number[][] = Array.from({ length: n }, () => []);
    const indeg = new Array<number>(n).fill(0);

    for (let u = 0; u < n; u++) {
      if (prod[u].size === 0) continue;
      for (let v = 0; v < n; v++) {
        if (u === v || cons[v].size === 0) continue;
        let overlap = false;
        for (const k of prod[u]) {
          if (cons[v].has(k)) {
            overlap = true;
            break;
          }
        }
        if (!overlap) continue;
        let reverseOverlap = false;
        if (prod[v].size > 0 && cons[u].size > 0) {
          for (const k of prod[v]) {
            if (cons[u].has(k)) {
              reverseOverlap = true;
              break;
            }
          }
        }
        if (reverseOverlap && u > v) continue;
        adj[u].push(v);
        indeg[v]++;
      }
    }

    const used = new Array<boolean>(n).fill(false);
    for (let step = 0; step < n; step++) {
      let pick = -1;
      for (let k = 0; k < n; k++) {
        if (!used[k] && indeg[k] === 0) {
          pick = k;
          break;
        }
      }
      if (pick === -1) {
        for (let k = 0; k < n; k++) {
          if (!used[k]) {
            pick = k;
            break;
          }
        }
      }
      used[pick] = true;
      result.push(group[pick].e);
      for (const nxt of adj[pick]) {
        indeg[nxt] = Math.max(0, indeg[nxt] - 1);
      }
    }
    idx = end;
  }

  return result;
}

/** Effective market status respecting maturity without deleting history or assuming 0 value. */
export function effectiveMarketStatus(m: CycleMarket, hasClaims: boolean, now = Date.now()): { status: MarketStatus; isMatured: boolean } {
  const mat = new Date(m.maturityDate).getTime();
  const isMatured = Number.isFinite(mat) && now >= mat;
  if (m.status === 'closed' || m.status === 'settled') return { status: m.status, isMatured };
  if (m.status === 'claimed' || m.status === 'partially_claimed' || m.status === 'claim_pending') {
    return { status: m.status, isMatured };
  }
  if (isMatured && m.status === 'active') {
    return { status: hasClaims ? 'partially_claimed' : 'expired', isMatured: true };
  }
  return { status: m.status, isMatured };
}

export interface PortfolioFilters {
  projectId?: string | 'all';
  cycleId?: string | 'all';
  tokenSymbol?: string | 'all';
  chain?: string | 'all';
  marketId?: string | 'all';
  fromDate?: string;
  toDate?: string;
}

export interface ComputedCyclePortfolio {
  summary: CyclePortfolioSummary;
  marketReports: MarketPnlReport[];
  projectReports: ProjectPnlReport[];
  cycleReports: CyclePnlReport[];
  heldAssets: HeldAssetBalance[];
  activeEvents: FinancialEvent[];
  reversedEventIds: Set<string>;
  pointsByProject: Record<string, number>;
  pointsBySeason: Record<string, number>;
  totalPoints: number;
  lots: CostBasisLot[];
}

interface InternalMarketAcc {
  market: CycleMarket;
  boughtUnits: number;
  soldUnits: number;
  totalBuyCostUsd: number;
  totalBuyFeesUsd: number;
  remainingCostBasisUsd: number;
  initialCapitalUsd: number;
  claimedRewardsCount: number;
  claimedRewardsUsd: number;
  hasUnpricedClaim: boolean;
  saleProceedsUsd: number;
  realizedTradePnlUsd: number;
  sideFeesUsd: number;
  hasUnpricedEvent: boolean;
  hasClaims: boolean;
}

interface InternalCycleAcc {
  cycle: InvestmentCycle;
  initialExternalCapitalUsd: number;
  totalInjectedCapitalUsd: number;
  totalRewardsUsd: number;
  hasUnpricedReward: boolean;
  realizedProceedsUsd: number;
  realizedAssetPnlUsd: number;
  withdrawnOutUsd: number;
  totalFeesUsd: number;
  hasUnpricedEvent: boolean;
  timeline: FinancialEvent[];
}

/**
 * Consumes `amount` from matching CostBasisLots (preferring explicit lotId, then matching cycleId, FIFO).
 * Returns consumed cost basis, whether any consumed lot was unpriced, and combined lineage IDs.
 */
function consumeLots(
  lots: CostBasisLot[],
  key: string,
  amount: number,
  preferredLotId?: string,
  preferredCycleId?: string | null,
): { consumedAmount: number; consumedCostUsd: number | null; lineage: string[]; sourceProjectIds: Set<string>; sourceMarketIds: Set<string> } {
  let rem = roundQty(amount);
  let consumedAmount = 0;
  let consumedCostUsd: number | null = 0;
  const lineage = new Set<string>();
  const sourceProjectIds = new Set<string>();
  const sourceMarketIds = new Set<string>();

  const candidates = lots
    .filter((l) => l.assetKey === key && l.remainingAmount > QTY_EPS)
    .sort((a, b) => {
      if (preferredLotId) {
        if (a.id === preferredLotId) return -1;
        if (b.id === preferredLotId) return 1;
      }
      if (preferredCycleId) {
        const ac = a.cycleId === preferredCycleId ? 0 : 1;
        const bc = b.cycleId === preferredCycleId ? 0 : 1;
        if (ac !== bc) return ac - bc;
      }
      return new Date(a.acquiredAt).getTime() - new Date(b.acquiredAt).getTime();
    });

  for (const lot of candidates) {
    if (rem <= QTY_EPS) break;
    const take = roundQty(Math.min(rem, lot.remainingAmount));
    if (take <= QTY_EPS) continue;

    const ratio = lot.remainingAmount > QTY_EPS ? take / lot.remainingAmount : 0;
    if (lot.unpriced || lot.costBasisUsd === null) {
      consumedCostUsd = null;
    } else if (consumedCostUsd !== null) {
      const partCost = roundUsd(lot.costBasisUsd * ratio);
      consumedCostUsd = roundUsd(consumedCostUsd + partCost);
      lot.costBasisUsd = roundUsd(Math.max(0, lot.costBasisUsd - partCost));
    }

    lot.remainingAmount = roundQty(Math.max(0, lot.remainingAmount - take));
    rem = roundQty(rem - take);
    consumedAmount = roundQty(consumedAmount + take);
    for (const id of lot.lineage) lineage.add(id);
    lineage.add(lot.originEventId);
    if (lot.sourceProjectId) sourceProjectIds.add(lot.sourceProjectId);
    if (lot.sourceMarketId) sourceMarketIds.add(lot.sourceMarketId);
  }

  return {
    consumedAmount,
    consumedCostUsd,
    lineage: [...lineage],
    sourceProjectIds,
    sourceMarketIds,
  };
}

export function computeCyclePortfolioState(
  state: CapitalCycleState,
  livePricesByKeyOrSymbol: Record<string, { priceUsd: number; at: string; source: PricingStatus }> = {},
  now = Date.now(),
  filters?: PortfolioFilters,
): ComputedCyclePortfolio {
  // 1. Identify reversed events (audit-safe: original + reversal stay in history, voided ones don't affect balances)
  const reversedEventIds = new Set<string>();
  for (const e of state.events) {
    if (e.type === 'reversal_adjustment' && e.reversedEventId) {
      reversedEventIds.add(e.reversedEventId);
    }
  }

  const sortedAll = sortFinancialEvents(state.events);
  const activeEvents = sortedAll.filter((e) => !reversedEventIds.has(e.id) && e.type !== 'reversal_adjustment');

  // Optional date-range / entity filtering for reporting (note: lots always replay from start for accurate cost basis!)
  const inFilter = (e: FinancialEvent): boolean => {
    if (!filters) return true;
    if (filters.projectId && filters.projectId !== 'all' && e.projectId !== filters.projectId) return false;
    if (filters.cycleId && filters.cycleId !== 'all' && e.cycleId !== filters.cycleId) return false;
    if (filters.marketId && filters.marketId !== 'all' && e.marketId !== filters.marketId) return false;
    if (filters.chain && filters.chain !== 'all') {
      const c1 = e.fromAsset?.chain?.toLowerCase();
      const c2 = e.toAsset?.chain?.toLowerCase();
      const fc = filters.chain.toLowerCase();
      if (c1 !== fc && c2 !== fc) return false;
    }
    if (filters.tokenSymbol && filters.tokenSymbol !== 'all') {
      const s1 = e.fromAsset?.symbol?.toLowerCase();
      const s2 = e.toAsset?.symbol?.toLowerCase();
      const fs = filters.tokenSymbol.toLowerCase();
      if (s1 !== fs && s2 !== fs) return false;
    }
    if (filters.fromDate && e.at < filters.fromDate) return false;
    if (filters.toDate && e.at > filters.toDate) return false;
    return true;
  };

  const marketAccs = new Map<string, InternalMarketAcc>();
  for (const m of state.markets) {
    marketAccs.set(m.id, {
      market: m,
      boughtUnits: 0,
      soldUnits: 0,
      totalBuyCostUsd: 0,
      totalBuyFeesUsd: 0,
      remainingCostBasisUsd: 0,
      initialCapitalUsd: 0,
      claimedRewardsCount: 0,
      claimedRewardsUsd: 0,
      hasUnpricedClaim: false,
      saleProceedsUsd: 0,
      realizedTradePnlUsd: 0,
      sideFeesUsd: 0,
      hasUnpricedEvent: false,
      hasClaims: false,
    });
  }

  const cycleAccs = new Map<string, InternalCycleAcc>();
  for (const c of state.cycles) {
    cycleAccs.set(c.id, {
      cycle: c,
      initialExternalCapitalUsd: 0,
      totalInjectedCapitalUsd: 0,
      totalRewardsUsd: 0,
      hasUnpricedReward: false,
      realizedProceedsUsd: 0,
      realizedAssetPnlUsd: 0,
      withdrawnOutUsd: 0,
      totalFeesUsd: 0,
      hasUnpricedEvent: false,
      timeline: [],
    });
  }

  const lots: CostBasisLot[] = [];
  let totalNewCapitalUsd = 0;
  let totalWithdrawalsUsd = 0;
  let totalFeesUsd = 0;
  let assetRealizedPnlUsd = 0;
  let hasUnpricedPortfolioEvent = false;
  const projectTransfersOut = new Map<string, number>();

  for (const e of activeEvents) {
    const feeInfo = sumSeparateFeesUsd(e.fees);
    totalFeesUsd = roundUsd(totalFeesUsd + feeInfo.total);
    if (feeInfo.hasUnpriced) hasUnpricedPortfolioEvent = true;

    const mAcc = e.marketId ? marketAccs.get(e.marketId) : undefined;
    const cAcc = e.cycleId ? cycleAccs.get(e.cycleId) : undefined;
    if (cAcc) {
      cAcc.timeline.push(e);
      cAcc.totalFeesUsd = roundUsd(cAcc.totalFeesUsd + feeInfo.total);
      if (feeInfo.hasUnpriced) cAcc.hasUnpricedEvent = true;
    }

    const val = e.usdValueAtTime;
    const priced = val !== null && Number.isFinite(val);

    switch (e.type) {
      case 'external_deposit': {
        if (priced) {
          totalNewCapitalUsd = roundUsd(totalNewCapitalUsd + val + feeInfo.separate);
          if (cAcc) {
            if (cAcc.initialExternalCapitalUsd === 0) cAcc.initialExternalCapitalUsd = roundUsd(val + feeInfo.separate);
            cAcc.totalInjectedCapitalUsd = roundUsd(cAcc.totalInjectedCapitalUsd + val + feeInfo.separate);
          }
        } else {
          hasUnpricedPortfolioEvent = true;
          if (cAcc) cAcc.hasUnpricedEvent = true;
        }
        if (e.toAsset && (e.toAmount ?? 0) > QTY_EPS) {
          const amt = roundQty(e.toAmount!);
          const cost = priced ? roundUsd(val + feeInfo.separate) : null;
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: 'external_deposit',
            originEventId: e.id,
            sourceProjectId: e.projectId ?? null,
            sourceMarketId: e.marketId ?? null,
            cycleId: e.cycleId ?? null,
            initialAmount: amt,
            remainingAmount: amt,
            costBasisUsd: cost,
            unitCostUsd: cost !== null && amt > QTY_EPS ? cost / amt : null,
            acquiredAt: e.at,
            lineage: [e.id],
            unpriced: cost === null,
          });
        }
        break;
      }

      case 'receive_asset': {
        // E.g. unallocated balance or direct asset receipt
        if (e.toAsset && (e.toAmount ?? 0) > QTY_EPS) {
          const amt = roundQty(e.toAmount!);
          const cost = priced ? roundUsd(val) : null;
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: 'unallocated',
            originEventId: e.id,
            sourceProjectId: e.projectId ?? null,
            sourceMarketId: e.marketId ?? null,
            cycleId: e.cycleId ?? null,
            initialAmount: amt,
            remainingAmount: amt,
            costBasisUsd: cost,
            unitCostUsd: cost !== null && amt > QTY_EPS ? cost / amt : null,
            acquiredAt: e.at,
            lineage: [e.id],
            unpriced: cost === null,
          });
        }
        break;
      }

      case 'buy_yt':
      case 'rebuy_yt':
      case 'reinvest_market': {
        const units = roundQty(e.marketUnits ?? 0);
        const buyBaseUsd = priced ? roundUsd(val) : 0;
        const buyCostUsd = roundUsd(buyBaseUsd + feeInfo.separate);

        if (!priced) {
          hasUnpricedPortfolioEvent = true;
          if (mAcc) mAcc.hasUnpricedEvent = true;
          if (cAcc) cAcc.hasUnpricedEvent = true;
        }

        // Process funding sources (single or multi-source) without double-counting!
        if (e.sourceAllocations && e.sourceAllocations.length > 0) {
          for (const alloc of e.sourceAllocations) {
            if (alloc.sourceType === 'lot') {
              const res = consumeLots(lots, assetKey(alloc.asset), alloc.amount, alloc.sourceLotId, e.cycleId);
              // Track cross-project capital transfer if source project differs
              for (const srcProjId of res.sourceProjectIds) {
                if (e.projectId && srcProjId !== e.projectId && alloc.usdValueAtUse !== null) {
                  projectTransfersOut.set(srcProjId, roundUsd((projectTransfersOut.get(srcProjId) ?? 0) + alloc.usdValueAtUse));
                }
              }
              // Realize any price change between lot acquisition (e.g. claim) and market re-entry!
              if (alloc.usdValueAtUse !== null && res.consumedCostUsd !== null) {
                const diff = roundUsd(alloc.usdValueAtUse - res.consumedCostUsd);
                assetRealizedPnlUsd = roundUsd(assetRealizedPnlUsd + diff);
                if (cAcc) cAcc.realizedAssetPnlUsd = roundUsd(cAcc.realizedAssetPnlUsd + diff);
              } else if (alloc.usdValueAtUse === null || res.consumedCostUsd === null) {
                hasUnpricedPortfolioEvent = true;
                if (cAcc) cAcc.hasUnpricedEvent = true;
              }
            } else if (alloc.sourceType === 'external') {
              if (alloc.usdValueAtUse !== null) {
                totalNewCapitalUsd = roundUsd(totalNewCapitalUsd + alloc.usdValueAtUse);
                if (cAcc) {
                  if (cAcc.initialExternalCapitalUsd === 0) cAcc.initialExternalCapitalUsd = roundUsd(alloc.usdValueAtUse);
                  cAcc.totalInjectedCapitalUsd = roundUsd(cAcc.totalInjectedCapitalUsd + alloc.usdValueAtUse);
                }
              } else {
                hasUnpricedPortfolioEvent = true;
              }
            }
          }
          // Separate fees paid on top of allocations
          if (feeInfo.separate > 0 && e.sourceAllocations.every((a) => a.sourceType === 'external')) {
            totalNewCapitalUsd = roundUsd(totalNewCapitalUsd + feeInfo.separate);
          }
        } else if (e.fromAsset && (e.fromAmount ?? 0) > QTY_EPS) {
          // Auto-consume from held lots if available; otherwise treat shortfall as external capital
          const res = consumeLots(lots, assetKey(e.fromAsset), e.fromAmount!, undefined, e.cycleId);
          if (res.consumedAmount > QTY_EPS) {
            for (const srcProjId of res.sourceProjectIds) {
              if (e.projectId && srcProjId !== e.projectId && priced) {
                const share = res.consumedAmount / e.fromAmount!;
                projectTransfersOut.set(srcProjId, roundUsd((projectTransfersOut.get(srcProjId) ?? 0) + val * share));
              }
            }
            if (priced && res.consumedCostUsd !== null) {
              const shareUsd = roundUsd(val * (res.consumedAmount / e.fromAmount!));
              const diff = roundUsd(shareUsd - res.consumedCostUsd);
              assetRealizedPnlUsd = roundUsd(assetRealizedPnlUsd + diff);
              if (cAcc) cAcc.realizedAssetPnlUsd = roundUsd(cAcc.realizedAssetPnlUsd + diff);
            }
          }
          const externalFraction = e.fromAmount! > QTY_EPS ? Math.max(0, (e.fromAmount! - res.consumedAmount) / e.fromAmount!) : 1;
          if (externalFraction > QTY_EPS && priced) {
            const extUsd = roundUsd(val * externalFraction + feeInfo.separate);
            totalNewCapitalUsd = roundUsd(totalNewCapitalUsd + extUsd);
            if (cAcc) {
              if (cAcc.initialExternalCapitalUsd === 0) cAcc.initialExternalCapitalUsd = extUsd;
              cAcc.totalInjectedCapitalUsd = roundUsd(cAcc.totalInjectedCapitalUsd + extUsd);
            }
          }
        } else if (priced && e.type !== 'reinvest_market') {
          totalNewCapitalUsd = roundUsd(totalNewCapitalUsd + buyCostUsd);
          if (cAcc) {
            if (cAcc.initialExternalCapitalUsd === 0) cAcc.initialExternalCapitalUsd = buyCostUsd;
            cAcc.totalInjectedCapitalUsd = roundUsd(cAcc.totalInjectedCapitalUsd + buyCostUsd);
          }
        }

        if (mAcc) {
          mAcc.boughtUnits = roundQty(mAcc.boughtUnits + units);
          mAcc.totalBuyCostUsd = roundUsd(mAcc.totalBuyCostUsd + buyCostUsd);
          mAcc.totalBuyFeesUsd = roundUsd(mAcc.totalBuyFeesUsd + feeInfo.total);
          mAcc.remainingCostBasisUsd = roundUsd(mAcc.remainingCostBasisUsd + buyCostUsd);
          mAcc.initialCapitalUsd = roundUsd(mAcc.initialCapitalUsd + buyCostUsd);
        }
        break;
      }

      case 'sell_position':
      case 'settlement': {
        const unitsSold = roundQty(e.marketUnits ?? 0);
        const proceeds = priced ? roundUsd(val - feeInfo.separate) : 0;
        if (!priced) {
          hasUnpricedPortfolioEvent = true;
          if (mAcc) mAcc.hasUnpricedEvent = true;
          if (cAcc) cAcc.hasUnpricedEvent = true;
        }
        if (mAcc) {
          const openUnits = roundQty(Math.max(0, mAcc.boughtUnits - mAcc.soldUnits));
          const actualSold = unitsSold > 0 ? Math.min(unitsSold, openUnits) : openUnits;
          const share = openUnits > QTY_EPS ? actualSold / openUnits : 0;
          const removedBasis = roundUsd(mAcc.remainingCostBasisUsd * share);
          mAcc.soldUnits = roundQty(mAcc.soldUnits + actualSold);
          mAcc.remainingCostBasisUsd = roundUsd(Math.max(0, mAcc.remainingCostBasisUsd - removedBasis));
          mAcc.saleProceedsUsd = roundUsd(mAcc.saleProceedsUsd + proceeds);
          mAcc.sideFeesUsd = roundUsd(mAcc.sideFeesUsd + feeInfo.total);
          if (priced) {
            mAcc.realizedTradePnlUsd = roundUsd(mAcc.realizedTradePnlUsd + (proceeds - removedBasis));
          }
        }
        if (cAcc && priced) {
          cAcc.realizedProceedsUsd = roundUsd(cAcc.realizedProceedsUsd + proceeds);
        }
        if (e.toAsset && (e.toAmount ?? 0) > QTY_EPS) {
          const amt = roundQty(e.toAmount!);
          const cost = priced ? roundUsd(val - feeInfo.separate) : null;
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: 'sale',
            originEventId: e.id,
            sourceProjectId: e.projectId ?? null,
            sourceMarketId: e.marketId ?? null,
            cycleId: e.cycleId ?? null,
            initialAmount: amt,
            remainingAmount: amt,
            costBasisUsd: cost,
            unitCostUsd: cost !== null && amt > QTY_EPS ? cost / amt : null,
            acquiredAt: e.at,
            lineage: [e.id],
            unpriced: cost === null,
          });
        }
        break;
      }

      case 'claim_reward': {
        const netRewardUsd = priced ? roundUsd(val - feeInfo.separate) : null;
        if (mAcc) {
          mAcc.hasClaims = true;
          mAcc.claimedRewardsCount += 1;
          mAcc.sideFeesUsd = roundUsd(mAcc.sideFeesUsd + feeInfo.total);
          if (netRewardUsd !== null) {
            mAcc.claimedRewardsUsd = roundUsd(mAcc.claimedRewardsUsd + netRewardUsd);
          } else {
            mAcc.hasUnpricedClaim = true;
          }
        }
        if (cAcc) {
          if (netRewardUsd !== null) {
            cAcc.totalRewardsUsd = roundUsd(cAcc.totalRewardsUsd + netRewardUsd);
            cAcc.realizedProceedsUsd = roundUsd(cAcc.realizedProceedsUsd + netRewardUsd);
          } else {
            cAcc.hasUnpricedReward = true;
          }
        }
        if (netRewardUsd === null) hasUnpricedPortfolioEvent = true;

        if (e.toAsset && (e.toAmount ?? 0) > QTY_EPS) {
          const amt = roundQty(e.toAmount!);
          // Rule 7: Cost basis of claimed reward lot = value at claim time (never double-counted!)
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: 'claim',
            originEventId: e.id,
            sourceProjectId: e.projectId ?? mAcc?.market.projectId ?? null,
            sourceMarketId: e.marketId ?? null,
            cycleId: e.cycleId ?? null,
            initialAmount: amt,
            remainingAmount: amt,
            costBasisUsd: netRewardUsd,
            unitCostUsd: netRewardUsd !== null && amt > QTY_EPS ? netRewardUsd / amt : null,
            acquiredAt: e.at,
            lineage: [e.id],
            unpriced: netRewardUsd === null,
          });
        }
        break;
      }

      case 'convert_asset':
      case 'sell_asset': {
        // Rule 2 & 4: Conversion/Sale of held asset is NOT an external deposit or withdrawal!
        const fromAmt = roundQty(e.fromAmount ?? 0);
        let consumedCost: number | null = null;
        let lineage: string[] = [e.id];
        let srcProj: string | null = e.projectId ?? null;
        let srcMkt: string | null = e.marketId ?? null;

        if (e.fromAsset && fromAmt > QTY_EPS) {
          const res = consumeLots(lots, assetKey(e.fromAsset), fromAmt, e.sourceAllocations?.[0]?.sourceLotId, e.cycleId);
          consumedCost = res.consumedCostUsd;
          lineage = [...res.lineage, e.id];
          if (!srcProj && res.sourceProjectIds.size === 1) srcProj = [...res.sourceProjectIds][0];
          if (!srcMkt && res.sourceMarketIds.size === 1) srcMkt = [...res.sourceMarketIds][0];
        }

        const proceeds = priced ? roundUsd(val - feeInfo.separate) : null;
        if (proceeds !== null && consumedCost !== null) {
          const gain = roundUsd(proceeds - consumedCost);
          assetRealizedPnlUsd = roundUsd(assetRealizedPnlUsd + gain);
          if (cAcc) cAcc.realizedAssetPnlUsd = roundUsd(cAcc.realizedAssetPnlUsd + gain);
        } else {
          hasUnpricedPortfolioEvent = true;
          if (cAcc) cAcc.hasUnpricedEvent = true;
        }

        if (e.toAsset && (e.toAmount ?? 0) > QTY_EPS) {
          const toAmt = roundQty(e.toAmount!);
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: e.type === 'convert_asset' ? 'conversion' : 'sale',
            originEventId: e.id,
            sourceProjectId: srcProj,
            sourceMarketId: srcMkt,
            cycleId: e.cycleId ?? null,
            initialAmount: toAmt,
            remainingAmount: toAmt,
            costBasisUsd: proceeds,
            unitCostUsd: proceeds !== null && toAmt > QTY_EPS ? proceeds / toAmt : null,
            acquiredAt: e.at,
            lineage,
            unpriced: proceeds === null,
          });
        }
        break;
      }

      case 'cross_chain_transfer': {
        // Section 15: Pure cross-chain transfer carries cost basis & lineage; only bridge/gas fees reduce basis/add cost
        const fromAmt = roundQty(e.fromAmount ?? 0);
        const toAmt = roundQty(e.toAmount ?? fromAmt);
        let consumedCost: number | null = null;
        let lineage: string[] = [e.id];
        let srcProj: string | null = e.projectId ?? null;
        let srcMkt: string | null = e.marketId ?? null;

        if (e.fromAsset && fromAmt > QTY_EPS) {
          const res = consumeLots(lots, assetKey(e.fromAsset), fromAmt, e.sourceAllocations?.[0]?.sourceLotId, e.cycleId);
          consumedCost = res.consumedCostUsd;
          lineage = [...res.lineage, e.id];
          if (!srcProj && res.sourceProjectIds.size === 1) srcProj = [...res.sourceProjectIds][0];
          if (!srcMkt && res.sourceMarketIds.size === 1) srcMkt = [...res.sourceMarketIds][0];
        }

        if (e.toAsset && toAmt > QTY_EPS) {
          const carriedBasis = consumedCost !== null ? roundUsd(Math.max(0, consumedCost - feeInfo.separate)) : null;
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.toAsset),
            asset: e.toAsset,
            originType: 'transfer',
            originEventId: e.id,
            sourceProjectId: srcProj,
            sourceMarketId: srcMkt,
            cycleId: e.cycleId ?? null,
            initialAmount: toAmt,
            remainingAmount: toAmt,
            costBasisUsd: carriedBasis,
            unitCostUsd: carriedBasis !== null && toAmt > QTY_EPS ? carriedBasis / toAmt : null,
            acquiredAt: e.at,
            lineage,
            unpriced: carriedBasis === null,
          });
        }
        break;
      }

      case 'internal_transfer': {
        // Rule 5: Internal transfer between cycles/projects moves attribution without creating new deposit or P&L
        const amt = roundQty(e.fromAmount ?? 0);
        if (e.fromAsset && amt > QTY_EPS) {
          const res = consumeLots(lots, assetKey(e.fromAsset), amt, e.sourceAllocations?.[0]?.sourceLotId, e.cycleId);
          if (e.projectId && e.targetProjectId && e.projectId !== e.targetProjectId && priced) {
            projectTransfersOut.set(e.projectId, roundUsd((projectTransfersOut.get(e.projectId) ?? 0) + val));
          }
          lots.push({
            id: `lot-${e.id}`,
            assetKey: assetKey(e.fromAsset),
            asset: e.fromAsset,
            originType: 'transfer',
            originEventId: e.id,
            sourceProjectId: e.targetProjectId ?? e.projectId ?? null,
            sourceMarketId: e.marketId ?? null,
            cycleId: e.targetCycleId ?? e.cycleId ?? null,
            initialAmount: res.consumedAmount > QTY_EPS ? res.consumedAmount : amt,
            remainingAmount: res.consumedAmount > QTY_EPS ? res.consumedAmount : amt,
            costBasisUsd: res.consumedCostUsd,
            unitCostUsd: res.consumedCostUsd !== null && amt > QTY_EPS ? res.consumedCostUsd / amt : null,
            acquiredAt: e.at,
            lineage: [...res.lineage, e.id],
            unpriced: res.consumedCostUsd === null,
          });
        }
        break;
      }

      case 'external_withdrawal': {
        // Rule 4: True external withdrawal out of managed portfolio
        const amt = roundQty(e.fromAmount ?? 0);
        let consumedCost: number | null = null;
        if (e.fromAsset && amt > QTY_EPS) {
          const res = consumeLots(lots, assetKey(e.fromAsset), amt, e.sourceAllocations?.[0]?.sourceLotId, e.cycleId);
          consumedCost = res.consumedCostUsd;
        }
        if (priced) {
          const netOut = roundUsd(val - feeInfo.separate);
          totalWithdrawalsUsd = roundUsd(totalWithdrawalsUsd + netOut);
          if (cAcc) cAcc.withdrawnOutUsd = roundUsd(cAcc.withdrawnOutUsd + netOut);
          if (consumedCost !== null) {
            const gain = roundUsd(netOut - consumedCost);
            assetRealizedPnlUsd = roundUsd(assetRealizedPnlUsd + gain);
            if (cAcc) cAcc.realizedAssetPnlUsd = roundUsd(cAcc.realizedAssetPnlUsd + gain);
          }
        } else {
          hasUnpricedPortfolioEvent = true;
          if (cAcc) cAcc.hasUnpricedEvent = true;
        }
        break;
      }

      case 'pay_fee': {
        if (feeInfo.separate > 0 && cAcc) {
          cAcc.realizedAssetPnlUsd = roundUsd(cAcc.realizedAssetPnlUsd - feeInfo.separate);
        }
        break;
      }

      case 'hold_reward':
      case 'maturity_reached':
      default:
        break;
    }
  }

  // Price lookup helper (manual asset prices override > live prices by assetKey > live prices by symbol)
  const resolveAssetPrice = (a: AssetRef): { priceUsd: number | null; source: PricingStatus; at: string | null } => {
    const key = assetKey(a);
    const manual = state.manualAssetPrices[key];
    if (manual && Number.isFinite(manual.priceUsd) && manual.priceUsd >= 0) {
      return { priceUsd: manual.priceUsd, source: 'manual', at: manual.at };
    }
    const liveByKey = livePricesByKeyOrSymbol[key];
    if (liveByKey && Number.isFinite(liveByKey.priceUsd)) return liveByKey;
    const liveBySym = livePricesByKeyOrSymbol[a.symbol.trim().toUpperCase()];
    if (liveBySym && Number.isFinite(liveBySym.priceUsd)) return liveBySym;
    return { priceUsd: null, source: 'unpriced', at: null };
  };

  // 2. Build Held Asset Balances from remaining lots (zero double-counting!)
  const heldMap = new Map<string, CostBasisLot[]>();
  for (const lot of lots) {
    if (lot.remainingAmount <= QTY_EPS) continue;
    const arr = heldMap.get(lot.assetKey) ?? [];
    arr.push(lot);
    heldMap.set(lot.assetKey, arr);
  }

  const heldAssets: HeldAssetBalance[] = [];
  let heldAssetsValueUsd: number | null = 0;
  let unspentRewardsValueUsd: number | null = 0;
  let heldUnrealizedPnlUsd: number | null = 0;
  let unpricedHeldCount = 0;

  for (const [key, assetLots] of heldMap.entries()) {
    const sample = assetLots[0].asset;
    const amount = roundQty(assetLots.reduce((s, l) => s + l.remainingAmount, 0));
    const anyLotUnpriced = assetLots.some((l) => l.unpriced || l.costBasisUsd === null);
    const costBasisUsd = anyLotUnpriced ? null : roundUsd(assetLots.reduce((s, l) => s + (l.costBasisUsd ?? 0), 0));
    const priceInfo = resolveAssetPrice(sample);
    const currentValueUsd = priceInfo.priceUsd !== null ? roundUsd(amount * priceInfo.priceUsd) : null;
    const unrealizedPnlUsd = currentValueUsd !== null && costBasisUsd !== null ? roundUsd(currentValueUsd - costBasisUsd) : null;
    const unrealizedPnlPct = unrealizedPnlUsd !== null && costBasisUsd !== null && costBasisUsd > QTY_EPS ? (unrealizedPnlUsd / costBasisUsd) * 100 : null;

    if (currentValueUsd === null) {
      unpricedHeldCount++;
      heldAssetsValueUsd = null;
    } else if (heldAssetsValueUsd !== null) {
      heldAssetsValueUsd = roundUsd(heldAssetsValueUsd + currentValueUsd);
    }

    const rewardLots = assetLots.filter((l) => l.originType === 'claim');
    if (rewardLots.length > 0) {
      const rewAmt = roundQty(rewardLots.reduce((s, l) => s + l.remainingAmount, 0));
      if (priceInfo.priceUsd === null) unspentRewardsValueUsd = null;
      else if (unspentRewardsValueUsd !== null) unspentRewardsValueUsd = roundUsd(unspentRewardsValueUsd + rewAmt * priceInfo.priceUsd);
    }

    if (unrealizedPnlUsd !== null && heldUnrealizedPnlUsd !== null) {
      heldUnrealizedPnlUsd = roundUsd(heldUnrealizedPnlUsd + unrealizedPnlUsd);
    } else if (unrealizedPnlUsd === null) {
      heldUnrealizedPnlUsd = null;
    }

    // Group origins
    const originMap = new Map<string, HeldAssetBalance['origins'][number]>();
    for (const l of assetLots) {
      const ok = `${l.originType}::${l.sourceProjectId ?? ''}::${l.sourceMarketId ?? ''}::${l.cycleId ?? ''}`;
      const existing = originMap.get(ok);
      if (existing) existing.amount = roundQty(existing.amount + l.remainingAmount);
      else {
        originMap.set(ok, {
          originType: l.originType,
          projectId: l.sourceProjectId,
          marketId: l.sourceMarketId,
          cycleId: l.cycleId,
          amount: l.remainingAmount,
        });
      }
    }

    heldAssets.push({
      assetKey: key,
      asset: sample,
      amount,
      costBasisUsd,
      currentPriceUsd: priceInfo.priceUsd,
      priceSource: priceInfo.source,
      lastValuedAt: priceInfo.at,
      currentValueUsd,
      unrealizedPnlUsd,
      unrealizedPnlPct,
      lots: assetLots,
      origins: [...originMap.values()],
      isUnpriced: currentValueUsd === null || costBasisUsd === null,
    });
  }

  // 3. Build Independent Market P&L Reports
  const marketReports: MarketPnlReport[] = [];
  let openPositionsValueUsd: number | null = 0;
  let openMarketsUnrealizedPnlUsd: number | null = 0;
  let marketsRealizedPnlUsd = 0;
  let unpricedMarketsCount = 0;

  for (const acc of marketAccs.values()) {
    const m = acc.market;
    const { status: effectiveStatus, isMatured } = effectiveMarketStatus(m, acc.hasClaims, now);
    const remainingUnits = roundQty(Math.max(0, acc.boughtUnits - acc.soldUnits));
    const avgBuyPriceUsd = acc.boughtUnits > QTY_EPS ? acc.totalBuyCostUsd / acc.boughtUnits : 0;

    const reasons: string[] = [];
    if (acc.hasUnpricedClaim) reasons.push('پاداش بدون قیمت زمان Claim');
    if (acc.hasUnpricedEvent) reasons.push('تراکنش بدون نرخ دلاری');

    const liveMktPrice =
      livePricesByKeyOrSymbol[m.id] ??
      (m.liveMarketId ? livePricesByKeyOrSymbol[m.liveMarketId] : undefined) ??
      (m.protocol && m.liveMarketId ? livePricesByKeyOrSymbol[`${m.protocol}:${m.liveMarketId}`] : undefined);

    let remainingPositionValueUsd: number | null = 0;
    if (remainingUnits <= QTY_EPS || effectiveStatus === 'settled' || effectiveStatus === 'closed') {
      remainingPositionValueUsd = 0;
    } else if (liveMktPrice && Number.isFinite(liveMktPrice.priceUsd)) {
      remainingPositionValueUsd = roundUsd(remainingUnits * liveMktPrice.priceUsd);
    } else if (m.manualPriceUsd !== null && m.manualPriceUsd !== undefined && Number.isFinite(m.manualPriceUsd)) {
      remainingPositionValueUsd = roundUsd(remainingUnits * m.manualPriceUsd);
    } else {
      remainingPositionValueUsd = null;
      reasons.push(isMatured ? 'بازار منقضی‌شده در انتظار تسویه یا قیمت‌گذاری' : 'قیمت فعلی توکن بازار ثبت نشده');
    }

    if (remainingPositionValueUsd === null && remainingUnits > QTY_EPS) {
      unpricedMarketsCount++;
      openPositionsValueUsd = null;
    } else if (openPositionsValueUsd !== null && remainingPositionValueUsd !== null) {
      openPositionsValueUsd = roundUsd(openPositionsValueUsd + remainingPositionValueUsd);
    }

    const claimedRewardsUsd = acc.hasUnpricedClaim ? null : acc.claimedRewardsUsd;
    // If market is settled or closed with remaining cost basis unrecovered, realize it
    const closedUnrecoveredBasis = (effectiveStatus === 'settled' || effectiveStatus === 'closed') ? acc.remainingCostBasisUsd : 0;
    const realizedPnlUsd =
      claimedRewardsUsd !== null && !acc.hasUnpricedEvent
        ? roundUsd(acc.realizedTradePnlUsd + claimedRewardsUsd - closedUnrecoveredBasis)
        : null;

    if (realizedPnlUsd !== null) {
      marketsRealizedPnlUsd = roundUsd(marketsRealizedPnlUsd + realizedPnlUsd);
    }

    const unrealizedPnlUsd =
      remainingPositionValueUsd !== null && effectiveStatus !== 'settled' && effectiveStatus !== 'closed'
        ? roundUsd(remainingPositionValueUsd - acc.remainingCostBasisUsd)
        : effectiveStatus === 'settled' || effectiveStatus === 'closed'
          ? 0
          : null;

    if (unrealizedPnlUsd !== null && openMarketsUnrealizedPnlUsd !== null) {
      openMarketsUnrealizedPnlUsd = roundUsd(openMarketsUnrealizedPnlUsd + unrealizedPnlUsd);
    } else if (unrealizedPnlUsd === null) {
      openMarketsUnrealizedPnlUsd = null;
    }

    const netPnlUsd = realizedPnlUsd !== null && unrealizedPnlUsd !== null ? roundUsd(realizedPnlUsd + unrealizedPnlUsd) : null;
    const roiPct = netPnlUsd !== null && acc.initialCapitalUsd > QTY_EPS ? (netPnlUsd / acc.initialCapitalUsd) * 100 : null;

    marketReports.push({
      market: m,
      effectiveStatus,
      isMatured,
      totalBoughtUnits: acc.boughtUnits,
      totalSoldUnits: acc.soldUnits,
      remainingUnits,
      totalBuyCostUsd: acc.totalBuyCostUsd,
      avgBuyPriceUsd,
      totalBuyFeesUsd: acc.totalBuyFeesUsd,
      initialCapitalUsd: acc.initialCapitalUsd,
      claimedRewardsCount: acc.claimedRewardsCount,
      claimedRewardsUsd,
      saleAndSettlementProceedsUsd: acc.saleProceedsUsd,
      remainingPositionValueUsd,
      sideFeesUsd: acc.sideFeesUsd,
      realizedPnlUsd,
      unrealizedPnlUsd,
      netPnlUsd,
      roiPct,
      isIncomplete: reasons.length > 0,
      incompleteReasons: reasons,
    });
  }

  // 4. Points & Seasons (100% independent of Pendle & USD P&L)
  const pointsByProject: Record<string, number> = {};
  const pointsBySeason: Record<string, number> = {};
  let totalPoints = 0;
  for (const s of state.pointsSeasons) {
    pointsBySeason[s.id] = s.pointsAmount;
    pointsByProject[s.projectId] = (pointsByProject[s.projectId] ?? 0) + s.pointsAmount;
    totalPoints += s.pointsAmount;
  }

  // 5. Project Cumulative P&L Reports
  const projectReports: ProjectPnlReport[] = state.projects.map((project: CycleProject) => {
    const pMarkets = marketReports.filter((mr) => mr.market.projectId === project.id);
    const activeMarketsCount = pMarkets.filter((mr) => mr.effectiveStatus === 'active').length;
    const expiredMarketsCount = pMarkets.filter((mr) => mr.isMatured).length;
    const allocatedCapitalUsd = roundUsd(pMarkets.reduce((s, mr) => s + mr.initialCapitalUsd, 0));
    const totalBuyCostUsd = roundUsd(pMarkets.reduce((s, mr) => s + mr.totalBuyCostUsd, 0));
    const anyClaimUnpriced = pMarkets.some((mr) => mr.claimedRewardsUsd === null);
    const claimedRewardsUsd = anyClaimUnpriced ? null : roundUsd(pMarkets.reduce((s, mr) => s + (mr.claimedRewardsUsd ?? 0), 0));
    const exitedAssetsUsd = roundUsd(pMarkets.reduce((s, mr) => s + mr.saleAndSettlementProceedsUsd, 0));

    // Remaining rewards belonging to this project in heldAssets
    let remainingRewardsValueUsd: number | null = 0;
    for (const ha of heldAssets) {
      for (const l of ha.lots) {
        if (l.originType === 'claim' && l.sourceProjectId === project.id) {
          if (ha.currentPriceUsd === null) remainingRewardsValueUsd = null;
          else if (remainingRewardsValueUsd !== null) remainingRewardsValueUsd = roundUsd(remainingRewardsValueUsd + l.remainingAmount * ha.currentPriceUsd);
        }
      }
    }

    const anyRealizedNull = pMarkets.some((mr) => mr.realizedPnlUsd === null);
    const anyUnrealizedNull = pMarkets.some((mr) => mr.unrealizedPnlUsd === null);
    const realizedPnlUsd = anyRealizedNull ? null : roundUsd(pMarkets.reduce((s, mr) => s + (mr.realizedPnlUsd ?? 0), 0));
    const unrealizedPnlUsd = anyUnrealizedNull ? null : roundUsd(pMarkets.reduce((s, mr) => s + (mr.unrealizedPnlUsd ?? 0), 0));
    const netPnlUsd = realizedPnlUsd !== null && unrealizedPnlUsd !== null ? roundUsd(realizedPnlUsd + unrealizedPnlUsd) : null;
    const roiPct = netPnlUsd !== null && allocatedCapitalUsd > QTY_EPS ? (netPnlUsd / allocatedCapitalUsd) * 100 : null;

    return {
      project,
      marketsCount: pMarkets.length,
      activeMarketsCount,
      expiredMarketsCount,
      allocatedCapitalUsd,
      totalBuyCostUsd,
      claimedRewardsUsd,
      remainingRewardsValueUsd,
      exitedAssetsUsd,
      transferredOutUsd: projectTransfersOut.get(project.id) ?? 0,
      realizedPnlUsd,
      unrealizedPnlUsd,
      netPnlUsd,
      roiPct,
      totalPoints: pointsByProject[project.id] ?? 0,
      isIncomplete: pMarkets.some((mr) => mr.isIncomplete),
    };
  });

  // 6. Investment Cycle Cumulative Reports
  const cycleReports: CyclePnlReport[] = [];
  for (const cAcc of cycleAccs.values()) {
    const cid = cAcc.cycle.id;
    // Held lots belonging to this cycle
    let cycleHeldVal: number | null = 0;
    let cycleHeldCost: number | null = 0;
    for (const ha of heldAssets) {
      for (const l of ha.lots) {
        if (l.cycleId === cid) {
          if (ha.currentPriceUsd === null) cycleHeldVal = null;
          else if (cycleHeldVal !== null) cycleHeldVal = roundUsd(cycleHeldVal + l.remainingAmount * ha.currentPriceUsd);
          if (l.costBasisUsd === null) cycleHeldCost = null;
          else if (cycleHeldCost !== null) cycleHeldCost = roundUsd(cycleHeldCost + l.costBasisUsd);
        }
      }
    }
    // Open market positions belonging to this cycle (approximated via events in this cycle)
    const cycleMarketIds = new Set(cAcc.timeline.map((ev) => ev.marketId).filter((x): x is string => !!x));
    let cycleMarketVal: number | null = 0;
    let cycleMarketRealized: number | null = 0;
    let cycleMarketUnrealized: number | null = 0;
    for (const mid of cycleMarketIds) {
      const mr = marketReports.find((x) => x.market.id === mid);
      if (!mr) continue;
      if (mr.remainingPositionValueUsd === null) cycleMarketVal = null;
      else if (cycleMarketVal !== null) cycleMarketVal = roundUsd(cycleMarketVal + mr.remainingPositionValueUsd);
      if (mr.realizedPnlUsd === null) cycleMarketRealized = null;
      else if (cycleMarketRealized !== null) cycleMarketRealized = roundUsd(cycleMarketRealized + mr.realizedPnlUsd);
      if (mr.unrealizedPnlUsd === null) cycleMarketUnrealized = null;
      else if (cycleMarketUnrealized !== null) cycleMarketUnrealized = roundUsd(cycleMarketUnrealized + mr.unrealizedPnlUsd);
    }

    const currentAssetsValueUsd = cycleHeldVal !== null && cycleMarketVal !== null ? roundUsd(cycleHeldVal + cycleMarketVal) : null;
    const heldUnrealized = cycleHeldVal !== null && cycleHeldCost !== null ? roundUsd(cycleHeldVal - cycleHeldCost) : null;
    const netPnlUsd =
      !cAcc.hasUnpricedEvent && !cAcc.hasUnpricedReward && cycleMarketRealized !== null && cycleMarketUnrealized !== null && heldUnrealized !== null
        ? roundUsd(cycleMarketRealized + cycleMarketUnrealized + cAcc.realizedAssetPnlUsd + heldUnrealized)
        : null;
    const roiPct = netPnlUsd !== null && cAcc.totalInjectedCapitalUsd > QTY_EPS ? (netPnlUsd / cAcc.totalInjectedCapitalUsd) * 100 : null;

    cycleReports.push({
      cycle: cAcc.cycle,
      initialExternalCapitalUsd: cAcc.initialExternalCapitalUsd,
      totalInjectedCapitalUsd: cAcc.totalInjectedCapitalUsd,
      totalRewardsUsd: cAcc.hasUnpricedReward ? null : cAcc.totalRewardsUsd,
      realizedProceedsUsd: cAcc.realizedProceedsUsd,
      currentAssetsValueUsd,
      withdrawnOutUsd: cAcc.withdrawnOutUsd,
      totalFeesUsd: cAcc.totalFeesUsd,
      netPnlUsd,
      roiPct,
      isIncomplete: netPnlUsd === null || currentAssetsValueUsd === null,
      timeline: cAcc.timeline,
    });
  }

  // 7. Portfolio Overview Summary (No double-counting!)
  const totalPortfolioValueUsd =
    openPositionsValueUsd !== null && heldAssetsValueUsd !== null ? roundUsd(openPositionsValueUsd + heldAssetsValueUsd) : null;

  const anyMarketRealizedNull = marketReports.some((mr) => mr.realizedPnlUsd === null);
  const realizedPnlUsd = !hasUnpricedPortfolioEvent && !anyMarketRealizedNull ? roundUsd(marketsRealizedPnlUsd + assetRealizedPnlUsd) : null;
  const unrealizedPnlUsd =
    openMarketsUnrealizedPnlUsd !== null && heldUnrealizedPnlUsd !== null ? roundUsd(openMarketsUnrealizedPnlUsd + heldUnrealizedPnlUsd) : null;
  const netPnlUsd = realizedPnlUsd !== null && unrealizedPnlUsd !== null ? roundUsd(realizedPnlUsd + unrealizedPnlUsd) : null;
  const roiPct = netPnlUsd !== null && totalNewCapitalUsd > QTY_EPS ? (netPnlUsd / totalNewCapitalUsd) * 100 : null;
  const unpricedCount = unpricedHeldCount + unpricedMarketsCount;

  // Apply optional filters to returned lists (after full-history lot computation)
  const filteredEvents = filters ? activeEvents.filter(inFilter) : activeEvents;
  const filteredMarkets = filters
    ? marketReports.filter((mr) => {
        if (filters.projectId && filters.projectId !== 'all' && mr.market.projectId !== filters.projectId) return false;
        if (filters.marketId && filters.marketId !== 'all' && mr.market.id !== filters.marketId) return false;
        if (filters.chain && filters.chain !== 'all' && mr.market.chain.toLowerCase() !== filters.chain.toLowerCase()) return false;
        if (filters.tokenSymbol && filters.tokenSymbol !== 'all' && mr.market.tokenName.toLowerCase() !== filters.tokenSymbol.toLowerCase() && mr.market.underlyingAsset.toLowerCase() !== filters.tokenSymbol.toLowerCase()) return false;
        return true;
      })
    : marketReports;

  return {
    summary: {
      totalPortfolioValueUsd,
      openPositionsValueUsd,
      heldAssetsValueUsd,
      unspentClaimedRewardsValueUsd: unspentRewardsValueUsd,
      totalNewCapitalUsd,
      realizedPnlUsd,
      unrealizedPnlUsd,
      totalFeesUsd,
      totalWithdrawalsUsd,
      netPnlUsd,
      roiPct,
      totalPoints,
      isIncomplete: hasUnpricedPortfolioEvent || unpricedCount > 0 || netPnlUsd === null,
      unpricedCount,
    },
    marketReports: filteredMarkets,
    projectReports: filters?.projectId && filters.projectId !== 'all' ? projectReports.filter((p) => p.project.id === filters.projectId) : projectReports,
    cycleReports: filters?.cycleId && filters.cycleId !== 'all' ? cycleReports.filter((c) => c.cycle.id === filters.cycleId) : cycleReports,
    heldAssets: filters?.chain && filters.chain !== 'all' ? heldAssets.filter((h) => h.asset.chain.toLowerCase() === filters.chain!.toLowerCase()) : heldAssets,
    activeEvents: filteredEvents,
    reversedEventIds,
    pointsByProject,
    pointsBySeason,
    totalPoints,
    lots,
  };
}
