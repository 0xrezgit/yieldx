import protocols from '../../config/protocols.json';
import type {
  CapitalCycleState,
  CycleMarket,
  CycleProject,
  FinancialEvent,
  MarketStatus,
} from '../../types/cycle';
import type { Position, PositionEvent } from '../../types/position';
import type { ProtocolId } from '../../types/protocol';
import type { PositionView } from '../../hooks/usePortfolioView';
import type { ComputedCyclePortfolio } from './cycle-engine';

export interface YtPortfolioSummary {
  totalYtPositions: number;
  activeYtValueUsd: number | null;
  totalAllocatedCapitalUsd: number;
  realizedPnlUsd: number | null;
  unrealizedPnlUsd: number | null;
  claimedRewardsAtClaimUsd: number | null;
  pendingClaimEstimatedUsd: number;
  netPnlUsd: number | null;
  roiPct: number | null;
  totalFeesUsd: number;
  totalGasFeesUsd: number;
  unallocatedFeesUsd: number;
  expiredMarketsCount: number;
  activeMarketsCount: number;
}

function mapPositionStatusToMarketStatus(p: Position, now: number): MarketStatus {
  const s = p.maturitySettlement?.status;
  if (s === 'settled') return 'settled';
  if (s === 'claimed') return 'claimed';
  if (s === 'claim_pending') return 'claim_pending';
  if (s === 'closed') return 'closed';
  const mat = new Date(p.maturity).getTime();
  if (Number.isFinite(mat) && now >= mat) return 'expired';
  return 'active';
}

function mapPositionEvent(
  p: Position,
  ev: PositionEvent,
  projectId: string,
  marketId: string,
): FinancialEvent | null {
  const usd = ev.cash.usdRate !== null && Number.isFinite(ev.cash.usdRate) ? ev.cash.amount * ev.cash.usdRate : null;
  const fees = ev.fees.map((f) => ({
    amount: f.amount,
    token: f.token,
    chain: p.chain,
    usdValue: f.usdRate !== null && Number.isFinite(f.usdRate) ? f.amount * f.usdRate : null,
    gasUsd: f.kind === 'network' && f.usdRate !== null ? f.amount * f.usdRate : 0,
    included: f.included,
  }));

  if (ev.type === 'buy') {
    return {
      id: `legacy-ev-${ev.id}`,
      legacyEventId: ev.id,
      at: ev.at,
      type: p.kind === 'yt' ? 'buy_yt' : 'reinvest_market',
      projectId,
      marketId,
      marketUnits: ev.units,
      fromAsset: { symbol: ev.cash.token, chain: p.chain },
      fromAmount: ev.cash.amount,
      fromUnitPriceUsd: ev.cash.usdRate,
      usdValueAtTime: usd,
      pricingStatus: usd !== null ? (ev.cash.rateSource === 'manual' ? 'manual' : 'market') : 'unpriced',
      fees,
      investmentGoal: p.investmentGoal,
      sourceAllocations: [
        {
          sourceType: 'external',
          asset: { symbol: ev.cash.token, chain: p.chain },
          amount: ev.cash.amount,
          usdValueAtUse: usd,
        },
      ],
      note: ev.note,
    };
  }

  if (ev.type === 'sell' || ev.type === 'redeem') {
    return {
      id: `legacy-ev-${ev.id}`,
      legacyEventId: ev.id,
      at: ev.at,
      type: ev.type === 'sell' ? 'sell_position' : 'settlement',
      projectId,
      marketId,
      marketUnits: ev.units,
      toAsset: { symbol: ev.cash.token, chain: p.chain },
      toAmount: ev.cash.amount,
      toUnitPriceUsd: ev.cash.usdRate,
      usdValueAtTime: usd,
      pricingStatus: usd !== null ? (ev.cash.rateSource === 'manual' ? 'manual' : 'market') : 'unpriced',
      fees,
      note: ev.note,
    };
  }

  if (ev.type === 'claim_yield' || ev.type === 'claim_reward') {
    return {
      id: `legacy-ev-${ev.id}`,
      legacyEventId: ev.id,
      at: ev.at,
      type: 'claim_reward',
      projectId,
      marketId,
      toAsset: { symbol: ev.cash.token, chain: p.chain },
      toAmount: ev.cash.amount,
      toUnitPriceUsd: ev.cash.usdRate,
      usdValueAtTime: usd,
      pricingStatus: usd !== null ? (ev.cash.rateSource === 'manual' ? 'manual' : 'market') : 'unpriced',
      fees,
      note: ev.note,
    };
  }

  return null;
}

/**
 * Projects existing YieldX Portfolio `Position[]` into `CapitalCycleState` cleanly
 * without duplicating markets or events that are already synced/settled into `cycleData`.
 */
export function projectLegacyPositionsIntoCycle(
  positions: Position[],
  cycleData: CapitalCycleState,
  now = Date.now(),
): CapitalCycleState {
  if (!positions.length) return cycleData;

  const projects = [...cycleData.projects];
  const markets = [...cycleData.markets];
  const events = [...cycleData.events];

  const existingEventIds = new Set<string>();
  for (const e of events) {
    existingEventIds.add(e.id);
    if (e.legacyEventId) existingEventIds.add(e.legacyEventId);
  }
  const marketByLegacyPos = new Map(
    markets.filter((m) => m.legacyPositionId || m.linkedPositionId).map((m) => [(m.legacyPositionId ?? m.linkedPositionId)!, m]),
  );

  for (const p of positions) {
    if (p.id.startsWith('cycle-mkt-')) continue;
    const protoLabel = protocols[p.protocol as ProtocolId]?.name ?? p.protocol;
    const projectLabel = p.platform ? `${protoLabel} · ${p.platform}` : protoLabel;

    let project = projects.find(
      (pr) => pr.id === `legacy-proj-${p.protocol}` || pr.name.toLowerCase() === projectLabel.toLowerCase(),
    );
    if (!project) {
      project = {
        id: `legacy-proj-${p.protocol}`,
        name: protoLabel,
        protocol: p.protocol,
        description: '',
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
      projects.push(project);
    }

    let market = marketByLegacyPos.get(p.id);
    if (!market) {
      market = {
        id: `legacy-mkt-${p.id}`,
        projectId: project.id,
        name: p.marketName,
        tokenName: p.marketName,
        assetType: p.kind === 'loop' ? 'PT' : p.kind.toUpperCase(),
        underlyingAsset: p.assetSymbol,
        chain: p.chain,
        icon: p.icon || null,
        startDate: p.createdAt,
        maturityDate: p.maturity,
        status: mapPositionStatusToMarketStatus(p, now),
        protocol: p.protocol,
        liveMarketId: p.marketId,
        legacyPositionId: p.id,
        linkedPositionId: p.id,
        investmentGoal: p.investmentGoal,
        notes: p.note || '',
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
      markets.push(market);
      marketByLegacyPos.set(p.id, market);
    } else {
      // Sync live status & icon from Position if not explicitly overridden
      const idx = markets.findIndex((m) => m.id === market!.id);
      if (idx >= 0) {
        markets[idx] = {
          ...markets[idx],
          icon: markets[idx].icon || p.icon || null,
          status: p.maturitySettlement?.status
            ? mapPositionStatusToMarketStatus(p, now)
            : markets[idx].status,
        };
      }
    }

    for (const ev of p.events) {
      if (existingEventIds.has(ev.id)) continue;
      const mapped = mapPositionEvent(p, ev, market.projectId, market.id);
      if (mapped) {
        events.push(mapped);
        existingEventIds.add(ev.id);
      }
    }
  }

  return {
    ...cycleData,
    projects,
    markets,
    events,
  };
}

/**
 * Projects Cycle-created markets (those without a legacyPositionId) back into `Position[]`
 * so they appear in the top «پوزیشن‌ها» table, Hero KPIs, and MaturedSection.
 */
export function projectCycleMarketsIntoPositions(
  cycleData: CapitalCycleState,
  existingPositions: Position[],
): Position[] {
  const existingIds = new Set(existingPositions.map((p) => p.id));
  const reversedIds = new Set(
    cycleData.events
      .filter((e) => e.type === 'reversal_adjustment' && e.reversedEventId)
      .map((e) => e.reversedEventId!),
  );
  const validProtocolKeys = new Set(Object.keys(protocols));

  const projected: Position[] = [];

  for (const m of cycleData.markets) {
    if (m.legacyPositionId && existingIds.has(m.legacyPositionId)) continue;
    if (m.linkedPositionId && existingIds.has(m.linkedPositionId)) continue;
    const projectedId = `cycle-mkt-${m.id}`;
    if (existingIds.has(projectedId)) continue;

    const marketEvents = cycleData.events.filter(
      (e) => e.marketId === m.id && e.type !== 'reversal_adjustment' && !reversedIds.has(e.id),
    );
    if (!marketEvents.length) continue;

    const proj = cycleData.projects.find((pr) => pr.id === m.projectId);
    const rawProto = (m.protocol || proj?.protocol || 'pendle').toLowerCase();
    const protocol: ProtocolId = validProtocolKeys.has(rawProto) ? (rawProto as ProtocolId) : 'pendle';
    const kindLower = m.assetType.trim().toLowerCase();
    const kind: Position['kind'] = kindLower === 'pt' ? 'pt' : kindLower === 'loop' ? 'loop' : 'yt';

    const posEvents: PositionEvent[] = [];
    for (const ev of marketEvents) {
      const fees = ev.fees.map((f) => ({
        kind: (f.gasUsd && f.gasUsd > 0 ? 'network' : 'trade') as 'network' | 'trade',
        amount: f.usdValue ?? f.amount,
        token: 'USD',
        usdRate: 1,
        rateSource: 'manual' as const,
        included: f.included,
      }));

      if (ev.type === 'buy_yt' || ev.type === 'reinvest_market') {
        const cashAmt = ev.fromAmount ?? ev.usdValueAtTime ?? 0;
        const cashRate =
          ev.fromUnitPriceUsd ??
          (ev.fromAmount && ev.fromAmount > 0 && ev.usdValueAtTime !== null
            ? ev.usdValueAtTime / ev.fromAmount
            : ev.usdValueAtTime !== null
              ? 1
              : null);
        posEvents.push({
          id: ev.id,
          type: 'buy',
          at: ev.at,
          units: ev.marketUnits ?? 0,
          cash: {
            amount: cashAmt,
            token: ev.fromAsset?.symbol || 'USDC',
            usdRate: cashRate,
            rateSource: 'manual',
          },
          assetUsd: 1,
          assetUsdSource: 'manual',
          fees,
          note: ev.note || '',
        });
      } else if (ev.type === 'claim_reward') {
        const amt = ev.toAmount ?? ev.usdValueAtTime ?? 0;
        const rate = ev.toUnitPriceUsd ?? (ev.toAmount && ev.usdValueAtTime !== null ? ev.usdValueAtTime / ev.toAmount : null);
        posEvents.push({
          id: ev.id,
          type: 'claim_reward',
          at: ev.at,
          units: 0,
          cash: {
            amount: amt,
            token: ev.toAsset?.symbol || 'USD',
            usdRate: rate,
            rateSource: 'manual',
          },
          assetUsd: 1,
          assetUsdSource: 'manual',
          fees,
          note: ev.note || '',
        });
      } else if (ev.type === 'sell_position' || ev.type === 'settlement') {
        const amt = ev.toAmount ?? ev.usdValueAtTime ?? 0;
        const rate = ev.toAmount && ev.usdValueAtTime !== null ? ev.usdValueAtTime / ev.toAmount : 1;
        posEvents.push({
          id: ev.id,
          type: ev.type === 'sell_position' ? 'sell' : 'redeem',
          at: ev.at,
          units: ev.marketUnits ?? 0,
          cash: {
            amount: amt,
            token: ev.toAsset?.symbol || 'USDC',
            usdRate: rate,
            rateSource: 'manual',
          },
          assetUsd: 1,
          assetUsdSource: 'manual',
          fees,
          note: ev.note || '',
        });
      }
    }

    if (!posEvents.length) continue;

    projected.push({
      id: projectedId,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      kind,
      protocol,
      chain: m.chain,
      marketId: m.liveMarketId || m.tokenAddress || m.name,
      marketName: m.name,
      platform: '',
      icon: m.icon || '',
      maturity: m.maturityDate,
      assetSymbol: m.underlyingAsset || m.name,
      events: posEvents,
      loop: null,
      manual: {
        tokenPrice: m.manualPriceUsd != null ? { value: m.manualPriceUsd, at: m.manualPriceAt ?? m.updatedAt } : null,
        assetUsd: null,
        unclaimedYield: null,
      },
      targets: { takeProfitPct: null, stopLossPct: null, minHealth: null },
      points: { perDay: 0, multiplier: 1, basis: 'unit', valuePerPoint: 0 },
      snapshots: [],
      note: m.notes || '',
      investmentGoal: m.investmentGoal,
      maturitySettlement:
        m.status === 'settled' || m.status === 'claimed' || m.status === 'claim_pending' || m.status === 'closed'
          ? { status: m.status, settledAt: m.updatedAt, rewards: [], claimFeeUsd: 0, gasUsd: 0 }
          : undefined,
    });
  }

  return [...existingPositions, ...projected];
}

/**
 * Computes independent aggregate metrics for all YT positions across the portfolio
 * (clearly separated from PT and overall portfolio totals).
 */
export function computeYtPortfolioSummary(
  computed: ComputedCyclePortfolio,
  views: PositionView[],
): YtPortfolioSummary {
  const ytMarketReports = computed.marketReports.filter(
    (mr) => mr.market.assetType.trim().toUpperCase() === 'YT',
  );
  const ytViews = views.filter((x) => x.p.kind === 'yt');
  const viewById = new Map(ytViews.map((x) => [x.p.id, x]));

  let activeYtValueUsd: number | null = 0;
  let totalAllocatedCapitalUsd = 0;
  let realizedPnlUsd: number | null = 0;
  let unrealizedPnlUsd: number | null = 0;
  let claimedRewardsAtClaimUsd: number | null = 0;
  let pendingClaimEstimatedUsd = 0;
  let totalFeesUsd = 0;
  let totalGasFeesUsd = 0;
  let activeMarketsCount = 0;
  let expiredMarketsCount = 0;

  for (const mr of ytMarketReports) {
    const linkedView =
      (mr.market.legacyPositionId ? viewById.get(mr.market.legacyPositionId) : undefined) ??
      viewById.get(`cycle-mkt-${mr.market.id}`);
    totalAllocatedCapitalUsd += mr.totalBuyCostUsd;

    if (mr.effectiveStatus === 'active') activeMarketsCount++;
    if (
      mr.effectiveStatus === 'expired' ||
      mr.effectiveStatus === 'claim_pending' ||
      mr.effectiveStatus === 'partially_claimed'
    ) {
      expiredMarketsCount++;
    }

    // Active position value: use live PositionView mark+unclaimed if linked, else remainingPositionValueUsd
    if (linkedView) {
      if (linkedView.v.status === 'open') {
        const val = linkedView.v.netValueUsd;
        if (!Number.isFinite(val)) activeYtValueUsd = null;
        else if (activeYtValueUsd !== null) activeYtValueUsd += val;
      } else if (linkedView.v.status === 'matured' && Number.isFinite(linkedView.v.unclaimedYield.value)) {
        pendingClaimEstimatedUsd += Math.max(0, linkedView.v.unclaimedYield.value);
      }
      totalFeesUsd += linkedView.v.ledger.fees.total;
      totalGasFeesUsd += linkedView.v.ledger.fees.network;
    } else {
      if (!mr.isMatured && mr.remainingUnits > 0) {
        if (mr.remainingPositionValueUsd === null) activeYtValueUsd = null;
        else if (activeYtValueUsd !== null) activeYtValueUsd += mr.remainingPositionValueUsd;
      }
      totalFeesUsd += mr.totalBuyFeesUsd + mr.sideFeesUsd;
    }

    if (mr.claimedRewardsUsd === null) {
      if (mr.claimedRewardsCount > 0) claimedRewardsAtClaimUsd = null;
    } else if (claimedRewardsAtClaimUsd !== null) {
      claimedRewardsAtClaimUsd += mr.claimedRewardsUsd;
    }

    if (linkedView) {
      if (!Number.isFinite(linkedView.v.realizedUsd)) realizedPnlUsd = null;
      else if (realizedPnlUsd !== null) realizedPnlUsd += linkedView.v.realizedUsd;

      if (!Number.isFinite(linkedView.v.unrealizedUsd)) unrealizedPnlUsd = null;
      else if (unrealizedPnlUsd !== null) unrealizedPnlUsd += linkedView.v.unrealizedUsd;
    } else {
      if (mr.realizedPnlUsd === null) realizedPnlUsd = null;
      else if (realizedPnlUsd !== null) realizedPnlUsd += mr.realizedPnlUsd;

      if (mr.unrealizedPnlUsd === null) unrealizedPnlUsd = null;
      else if (unrealizedPnlUsd !== null) unrealizedPnlUsd += mr.unrealizedPnlUsd;
    }
  }

  // Unallocated fees (events with fees and no marketId)
  let unallocatedFeesUsd = 0;
  for (const ev of computed.activeEvents) {
    if (!ev.marketId && ev.fees.length > 0) {
      for (const f of ev.fees) {
        if (f.usdValue !== null) unallocatedFeesUsd += f.usdValue;
        if (f.gasUsd) {
          unallocatedFeesUsd += f.gasUsd;
          totalGasFeesUsd += f.gasUsd;
        }
      }
    } else if (ev.marketId) {
      const mkt = ytMarketReports.find((r) => r.market.id === ev.marketId);
      if (mkt && !mkt.market.legacyPositionId) {
        for (const f of ev.fees) if (f.gasUsd) totalGasFeesUsd += f.gasUsd;
      }
    }
  }

  const netPnlUsd =
    realizedPnlUsd !== null && unrealizedPnlUsd !== null ? realizedPnlUsd + unrealizedPnlUsd : null;
  const roiPct =
    netPnlUsd !== null && totalAllocatedCapitalUsd > 0 ? (netPnlUsd / totalAllocatedCapitalUsd) * 100 : null;

  return {
    totalYtPositions: ytMarketReports.length,
    activeYtValueUsd,
    totalAllocatedCapitalUsd,
    realizedPnlUsd,
    unrealizedPnlUsd,
    claimedRewardsAtClaimUsd,
    pendingClaimEstimatedUsd,
    netPnlUsd,
    roiPct,
    totalFeesUsd,
    totalGasFeesUsd,
    unallocatedFeesUsd,
    expiredMarketsCount,
    activeMarketsCount,
  };
}
