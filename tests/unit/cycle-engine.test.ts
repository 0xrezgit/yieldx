import { describe, expect, it } from 'vitest';
import type { CapitalCycleState, CycleMarket, CycleProject, FinancialEvent, InvestmentCycle } from '../../src/types/cycle';
import { assetKey, computeCyclePortfolioState } from '../../src/lib/portfolio/cycle-engine';
import { emptyCycleState } from '../../src/lib/portfolio/cycle-storage';
import { parseBackup } from '../../src/lib/portfolio/portfolio';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 0, 1);
const iso = (days: number) => new Date(T0 + days * DAY).toISOString();

const proj = (id: string, name: string, protocol = 'Custom'): CycleProject => ({
  id,
  name,
  protocol,
  description: '',
  createdAt: iso(0),
  updatedAt: iso(0),
});

const mkt = (id: string, projectId: string, name: string, maturityDay: number, chain = 'Ethereum', over: Partial<CycleMarket> = {}): CycleMarket => ({
  id,
  projectId,
  name,
  tokenName: name,
  assetType: 'YT',
  underlyingAsset: 'USDe',
  chain,
  startDate: iso(0),
  maturityDate: iso(maturityDay),
  status: 'active',
  notes: '',
  createdAt: iso(0),
  updatedAt: iso(0),
  ...over,
});

const cyc = (id: string, name: string): InvestmentCycle => ({
  id,
  name,
  description: '',
  status: 'active',
  createdAt: iso(0),
  updatedAt: iso(0),
});

describe('YT Capital Cycle Engine — 13 Mandatory Scenarios', () => {
  it('Scenario 1: Buy & Maturity — updates status to expired without deleting history or silently zeroing value', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha')],
      markets: [mkt('m1', 'p1', 'YT-Alpha-Mar', 30)],
      cycles: [cyc('c1', 'Cycle 1')],
      events: [
        {
          id: 'e1',
          at: iso(1),
          type: 'buy_yt',
          cycleId: 'c1',
          projectId: 'p1',
          marketId: 'm1',
          marketUnits: 1000,
          fromAsset: { symbol: 'USDC', chain: 'Ethereum' },
          fromAmount: 500,
          usdValueAtTime: 500,
          pricingStatus: 'manual',
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 35 * DAY);
    expect(res.marketReports[0].effectiveStatus).toBe('expired');
    expect(res.marketReports[0].isMatured).toBe(true);
    expect(res.marketReports[0].totalBoughtUnits).toBe(1000);
    expect(res.marketReports[0].totalBuyCostUsd).toBe(500);
    // Does NOT silently assume 0 value without settlement/confirmation
    expect(res.marketReports[0].remainingPositionValueUsd).toBeNull();
    expect(res.marketReports[0].isIncomplete).toBe(true);
  });

  it('Scenario 2: Claim & Hold — keeps reward in held balances and tracks live/manual valuation', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha')],
      markets: [mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' })],
      events: [
        {
          id: 'e1',
          at: iso(1),
          type: 'buy_yt',
          projectId: 'p1',
          marketId: 'm1',
          marketUnits: 1000,
          usdValueAtTime: 500,
          pricingStatus: 'manual',
          fees: [],
          note: '',
        },
        {
          id: 'e2',
          at: iso(31),
          type: 'claim_reward',
          projectId: 'p1',
          marketId: 'm1',
          toAsset: { symbol: 'RWD', chain: 'Ethereum' },
          toAmount: 100,
          toUnitPriceUsd: 6,
          usdValueAtTime: 600,
          pricingStatus: 'manual',
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey({ symbol: 'RWD', chain: 'Ethereum' })]: { priceUsd: 7, at: iso(40), source: 'market' } }, T0 + 40 * DAY);
    expect(res.heldAssets).toHaveLength(1);
    expect(res.heldAssets[0].amount).toBe(100);
    expect(res.heldAssets[0].costBasisUsd).toBe(600);
    expect(res.heldAssets[0].currentValueUsd).toBe(700);
    expect(res.heldAssets[0].unrealizedPnlUsd).toBe(100);
    // Market P&L: +600 reward - 500 buy cost = +100; Held asset unrealized: +100 => Total +200
    expect(res.summary.netPnlUsd).toBe(200);
  });

  it('Scenario 3: Claim & Convert — decreases source, increases dest, does NOT count as external deposit', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha')],
      markets: [mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' })],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: { symbol: 'RWD', chain: 'Ethereum' }, toAmount: 1000, usdValueAtTime: 200, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e3', at: iso(32), type: 'convert_asset', fromAsset: { symbol: 'RWD', chain: 'Ethereum' }, fromAmount: 1000, toAsset: { symbol: 'USDT', chain: 'Ethereum' }, toAmount: 210, usdValueAtTime: 210, pricingStatus: 'manual', fees: [], note: '' },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey({ symbol: 'USDT', chain: 'Ethereum' })]: { priceUsd: 1, at: iso(32), source: 'manual' } }, T0 + 33 * DAY);
    expect(res.heldAssets).toHaveLength(1);
    expect(res.heldAssets[0].asset.symbol).toBe('USDT');
    expect(res.heldAssets[0].amount).toBe(210);
    // Only the initial $100 buy is external capital — conversion is NOT new capital
    expect(res.summary.totalNewCapitalUsd).toBe(100);
    // Realized: (200 - 100 market) + (210 - 200 conversion) = +110
    expect(res.summary.netPnlUsd).toBe(110);
  });

  it('Scenario 4: Multi-month Hold & Re-entry — records price change between Claim and new market buy', () => {
    const rwd: { symbol: string; chain: string } = { symbol: 'RWD', chain: 'Ethereum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha'), proj('p2', 'Beta')],
      markets: [
        mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p2', 'YT-Beta', 180, 'Ethereum', { status: 'active', manualPriceUsd: 0.15 }),
      ],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        // Claimed $100 worth of RWD
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: rwd, toAmount: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        // 90 days later, RWD rose to $150 and is used to buy m2 (1000 units @ $0.15)
        {
          id: 'e3',
          at: iso(121),
          type: 'reinvest_market',
          projectId: 'p2',
          marketId: 'm2',
          marketUnits: 1000,
          fromAsset: rwd,
          fromAmount: 100,
          usdValueAtTime: 150,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset: rwd, amount: 100, usdValueAtUse: 150 }],
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 122 * DAY);
    expect(res.heldAssets).toHaveLength(0);
    expect(res.summary.totalNewCapitalUsd).toBe(100);
    // Realized: Market 1 (100 - 100 = 0) + RWD appreciation (150 - 100 = 50) = 50
    expect(res.summary.realizedPnlUsd).toBe(50);
    expect(res.summary.openPositionsValueUsd).toBe(150);
  });

  it('Scenario 5: New Market with Different Asset — uses independent USDC/ETH without forcing prior reward', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha'), proj('p2', 'Gamma')],
      markets: [
        mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p2', 'YT-Gamma', 120, 'Arbitrum', { status: 'active', manualPriceUsd: 0.2 }),
      ],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: { symbol: 'RWD', chain: 'Ethereum' }, toAmount: 50, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e3', at: iso(35), type: 'external_deposit', toAsset: { symbol: 'USDC', chain: 'Arbitrum' }, toAmount: 200, usdValueAtTime: 200, pricingStatus: 'manual', fees: [], note: '' },
        {
          id: 'e4',
          at: iso(36),
          type: 'buy_yt',
          projectId: 'p2',
          marketId: 'm2',
          marketUnits: 1000,
          fromAsset: { symbol: 'USDC', chain: 'Arbitrum' },
          fromAmount: 200,
          usdValueAtTime: 200,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset: { symbol: 'USDC', chain: 'Arbitrum' }, amount: 200, usdValueAtUse: 200 }],
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey({ symbol: 'RWD', chain: 'Ethereum' })]: { priceUsd: 2, at: iso(36), source: 'manual' } }, T0 + 37 * DAY);
    expect(res.heldAssets).toHaveLength(1);
    expect(res.heldAssets[0].asset.symbol).toBe('RWD');
    expect(res.summary.totalNewCapitalUsd).toBe(300); // 100 + 200
    expect(res.summary.totalPortfolioValueUsd).toBe(300); // 100 RWD + 200 m2
  });

  it('Scenario 6: Multi-step Conversion — RWD -> USDT -> ETH -> New Market keeps full lineage & cost basis', () => {
    const rwd = { symbol: 'RWD', chain: 'Ethereum' };
    const usdt = { symbol: 'USDT', chain: 'Ethereum' };
    const eth = { symbol: 'ETH', chain: 'Ethereum' };

    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha'), proj('p2', 'Delta')],
      markets: [
        mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p2', 'YT-Delta', 150, 'Ethereum', { status: 'active', manualPriceUsd: 0.5 }),
      ],
      cycles: [cyc('c1', 'Multi-Step Cycle')],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', cycleId: 'c1', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(31), type: 'claim_reward', cycleId: 'c1', projectId: 'p1', marketId: 'm1', toAsset: rwd, toAmount: 100, usdValueAtTime: 150, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e3', at: iso(32), type: 'convert_asset', cycleId: 'c1', fromAsset: rwd, fromAmount: 100, toAsset: usdt, toAmount: 150, usdValueAtTime: 150, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e4', at: iso(33), type: 'convert_asset', cycleId: 'c1', fromAsset: usdt, fromAmount: 150, toAsset: eth, toAmount: 0.05, usdValueAtTime: 150, pricingStatus: 'manual', fees: [], note: '' },
        {
          id: 'e5',
          at: iso(34),
          type: 'reinvest_market',
          cycleId: 'c1',
          projectId: 'p2',
          marketId: 'm2',
          marketUnits: 300,
          fromAsset: eth,
          fromAmount: 0.05,
          usdValueAtTime: 150,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset: eth, amount: 0.05, usdValueAtUse: 150 }],
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 35 * DAY);
    expect(res.summary.totalNewCapitalUsd).toBe(100);
    expect(res.summary.netPnlUsd).toBe(50);
    expect(res.cycleReports[0].timeline).toHaveLength(5);
  });

  it('Scenario 7: Split Reward — hold part, convert part to USDT, reinvest part without double-counting', () => {
    const rwd = { symbol: 'RWD', chain: 'Ethereum' };
    const usdt = { symbol: 'USDT', chain: 'Ethereum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha'), proj('p2', 'Beta')],
      markets: [
        mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p2', 'YT-Beta', 90, 'Ethereum', { status: 'active', manualPriceUsd: 1 }),
      ],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        // 300 RWD worth $300 ($1 each)
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: rwd, toAmount: 300, usdValueAtTime: 300, pricingStatus: 'manual', fees: [], note: '' },
        // Convert 100 RWD -> 100 USDT
        { id: 'e3', at: iso(32), type: 'convert_asset', fromAsset: rwd, fromAmount: 100, toAsset: usdt, toAmount: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        // Reinvest 100 RWD -> m2 (100 units @ $1)
        {
          id: 'e4',
          at: iso(33),
          type: 'reinvest_market',
          projectId: 'p2',
          marketId: 'm2',
          marketUnits: 100,
          fromAsset: rwd,
          fromAmount: 100,
          usdValueAtTime: 100,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset: rwd, amount: 100, usdValueAtUse: 100 }],
          fees: [],
          note: '',
        },
        // Remaining 100 RWD is held!
      ],
    };

    const res = computeCyclePortfolioState(
      state,
      {
        [assetKey(rwd)]: { priceUsd: 1, at: iso(34), source: 'manual' },
        [assetKey(usdt)]: { priceUsd: 1, at: iso(34), source: 'manual' },
      },
      T0 + 34 * DAY,
    );

    const heldRwd = res.heldAssets.find((h) => h.asset.symbol === 'RWD');
    const heldUsdt = res.heldAssets.find((h) => h.asset.symbol === 'USDT');
    expect(heldRwd?.amount).toBe(100);
    expect(heldUsdt?.amount).toBe(100);
    expect(res.summary.openPositionsValueUsd).toBe(100); // m2
    expect(res.summary.heldAssetsValueUsd).toBe(200); // 100 RWD + 100 USDT
    expect(res.summary.totalPortfolioValueUsd).toBe(300);
    expect(res.summary.netPnlUsd).toBe(200); // 300 total - 100 initial
  });

  it('Scenario 8: Entering a Different Project — preserves source project P&L and tracks transferred capital', () => {
    const rwd = { symbol: 'RWD', chain: 'Ethereum' };
    const usdc = { symbol: 'USDC', chain: 'Ethereum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Project One'), proj('p2', 'Project Two')],
      markets: [
        mkt('m1', 'p1', 'YT-One', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p2', 'YT-Two', 120, 'Ethereum', { status: 'active', manualPriceUsd: 0.5 }),
      ],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: rwd, toAmount: 200, usdValueAtTime: 200, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e3', at: iso(32), type: 'convert_asset', fromAsset: rwd, fromAmount: 200, toAsset: usdc, toAmount: 200, usdValueAtTime: 200, pricingStatus: 'manual', fees: [], note: '' },
        {
          id: 'e4',
          at: iso(33),
          type: 'reinvest_market',
          projectId: 'p2',
          marketId: 'm2',
          marketUnits: 400,
          fromAsset: usdc,
          fromAmount: 200,
          usdValueAtTime: 200,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset: usdc, amount: 200, usdValueAtUse: 200 }],
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 34 * DAY);
    const p1 = res.projectReports.find((p) => p.project.id === 'p1')!;
    const p2 = res.projectReports.find((p) => p.project.id === 'p2')!;
    expect(p1.claimedRewardsUsd).toBe(200);
    expect(p1.netPnlUsd).toBe(100);
    expect(p1.transferredOutUsd).toBe(200);
    expect(p2.allocatedCapitalUsd).toBe(200);
    expect(res.summary.totalNewCapitalUsd).toBe(100);
  });

  it('Scenario 9: Cross-Chain Transfer — not counted as new deposit, carries basis & deducts bridge/gas fees', () => {
    const usdcEth = { symbol: 'USDC', chain: 'Ethereum' };
    const usdcArb = { symbol: 'USDC', chain: 'Arbitrum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      events: [
        { id: 'e1', at: iso(1), type: 'external_deposit', toAsset: usdcEth, toAmount: 1000, usdValueAtTime: 1000, pricingStatus: 'manual', fees: [], note: '' },
        {
          id: 'e2',
          at: iso(2),
          type: 'cross_chain_transfer',
          fromAsset: usdcEth,
          fromAmount: 1000,
          toAsset: usdcArb,
          toAmount: 995,
          usdValueAtTime: 995,
          pricingStatus: 'manual',
          fees: [{ amount: 5, token: 'USDC', chain: 'Ethereum', usdValue: 5, gasUsd: 2, included: false }],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey(usdcArb)]: { priceUsd: 1, at: iso(3), source: 'manual' } }, T0 + 3 * DAY);
    expect(res.summary.totalNewCapitalUsd).toBe(1000);
    expect(res.summary.totalFeesUsd).toBe(7);
    expect(res.heldAssets).toHaveLength(1);
    expect(res.heldAssets[0].asset.chain).toBe('Arbitrum');
    expect(res.heldAssets[0].amount).toBe(995);
  });

  it('Scenario 10: Real External Withdrawal — recorded as external outflow and deducted from balance', () => {
    const usdc = { symbol: 'USDC', chain: 'Ethereum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      events: [
        { id: 'e1', at: iso(1), type: 'external_deposit', toAsset: usdc, toAmount: 1000, usdValueAtTime: 1000, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(5), type: 'external_withdrawal', fromAsset: usdc, fromAmount: 400, usdValueAtTime: 400, pricingStatus: 'manual', fees: [], note: '' },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey(usdc)]: { priceUsd: 1, at: iso(6), source: 'manual' } }, T0 + 6 * DAY);
    expect(res.summary.totalNewCapitalUsd).toBe(1000);
    expect(res.summary.totalWithdrawalsUsd).toBe(400);
    expect(res.heldAssets[0].amount).toBe(600);
    expect(res.summary.heldAssetsValueUsd).toBe(600);
  });

  it('Scenario 11: Multiple Projects & Multiple Maturities — independent market, project, cycle & portfolio reports', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Ethena'), proj('p2', 'EtherFi')],
      markets: [
        mkt('m1', 'p1', 'YT-sUSDe-Mar', 30, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p1', 'YT-sUSDe-Jun', 120, 'Ethereum', { status: 'active', manualPriceUsd: 0.08 }),
        mkt('m3', 'p2', 'YT-weETH-Jun', 120, 'Arbitrum', { status: 'active', manualPriceUsd: 0.12 }),
      ],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 1000, usdValueAtTime: 50, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: { symbol: 'ENA', chain: 'Ethereum' }, toAmount: 100, usdValueAtTime: 80, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e3', at: iso(5), type: 'buy_yt', projectId: 'p1', marketId: 'm2', marketUnits: 1000, usdValueAtTime: 60, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e4', at: iso(6), type: 'buy_yt', projectId: 'p2', marketId: 'm3', marketUnits: 1000, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
      ],
    };

    const res = computeCyclePortfolioState(state, { [assetKey({ symbol: 'ENA', chain: 'Ethereum' })]: { priceUsd: 0.8, at: iso(40), source: 'manual' } }, T0 + 40 * DAY);
    expect(res.projectReports).toHaveLength(2);
    expect(res.marketReports).toHaveLength(3);
    const p1 = res.projectReports.find((p) => p.project.id === 'p1')!;
    expect(p1.marketsCount).toBe(2);
    expect(p1.activeMarketsCount).toBe(1);
    expect(p1.expiredMarketsCount).toBe(1);
    // m1: +80 - 50 = +30; m2: 80 - 60 = +20 => p1 net = +50
    expect(p1.netPnlUsd).toBe(50);
    // m3: 120 - 100 = +20 => total portfolio net = +70
    expect(res.summary.netPnlUsd).toBe(70);
  });

  it('Scenario 12: Manual Points & Seasons — completely independent from Pendle and USD P&L', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Protocol X')],
      pointsSeasons: [
        {
          id: 's1',
          projectId: 'p1',
          platformName: 'Protocol X App',
          seasonName: 'Season 1',
          pointsAmount: 150_000,
          createdAt: iso(1),
          updatedAt: iso(10),
          notes: '',
          history: [
            { at: iso(1), previousAmount: 0, newAmount: 100_000, note: 'init' },
            { at: iso(10), previousAmount: 100_000, newAmount: 150_000, note: 'update' },
          ],
        },
        {
          id: 's2',
          projectId: 'p1',
          platformName: 'Protocol X App',
          seasonName: 'Season 2',
          pointsAmount: 50_000,
          createdAt: iso(11),
          updatedAt: iso(11),
          notes: '',
          history: [{ at: iso(11), previousAmount: 0, newAmount: 50_000, note: 'init' }],
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 12 * DAY);
    expect(res.totalPoints).toBe(200_000);
    expect(res.pointsByProject['p1']).toBe(200_000);
    // Points NEVER enter USD P&L
    expect(res.summary.netPnlUsd).toBe(0);
    expect(res.summary.totalPortfolioValueUsd).toBe(0);
  });

  it('Scenario 13: Accounting Integrity — unpriced rewards stay unpriced (not 0), reversals void cleanly, backup round-trips', () => {
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Alpha')],
      markets: [mkt('m1', 'p1', 'YT-Alpha', 30, 'Ethereum', { status: 'settled' })],
      events: [
        { id: 'e1', at: iso(1), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        // Mistaken duplicate buy that is later reversed
        { id: 'e-mistake', at: iso(2), type: 'buy_yt', projectId: 'p1', marketId: 'm1', marketUnits: 100, usdValueAtTime: 100, pricingStatus: 'manual', fees: [], note: '' },
        { id: 'e-rev', at: iso(3), type: 'reversal_adjustment', reversedEventId: 'e-mistake', usdValueAtTime: null, pricingStatus: 'manual', fees: [], note: 'fix duplicate' },
        // Unpriced reward
        { id: 'e2', at: iso(31), type: 'claim_reward', projectId: 'p1', marketId: 'm1', toAsset: { symbol: 'UNK', chain: 'Ethereum' }, toAmount: 50, usdValueAtTime: null, pricingStatus: 'unpriced', fees: [], note: '' },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, T0 + 32 * DAY);
    // Reversal voided the mistake cleanly
    expect(res.marketReports[0].totalBoughtUnits).toBe(100);
    expect(res.summary.totalNewCapitalUsd).toBe(100);
    // Unpriced reward is NOT assumed 0 -> marked incomplete/unpriced!
    expect(res.heldAssets[0].isUnpriced).toBe(true);
    expect(res.summary.isIncomplete).toBe(true);
    expect(res.summary.netPnlUsd).toBeNull();

    // Backup round-trip v3
    const parsed = parseBackup(JSON.stringify({ version: 3, exportedAt: iso(32), positions: [], history: [], cycleData: state }));
    expect(parsed).not.toBeNull();
    expect(parsed!.cycleData?.events).toHaveLength(4);
  });

  it('Scenario 14: Same-Day Causal Ordering — places Claim before same-day Reinvest even when Reinvest has an earlier clock time', () => {
    const asset = { symbol: 'RWD', chain: 'Ethereum' };
    const state: CapitalCycleState = {
      ...emptyCycleState(),
      projects: [proj('p1', 'Pendle')],
      markets: [
        mkt('m1', 'p1', 'YT-Old', 10, 'Ethereum', { status: 'settled' }),
        mkt('m2', 'p1', 'YT-New', 120, 'Ethereum', { status: 'active', manualPriceUsd: 0.04 }),
      ],
      events: [
        {
          id: 'e1',
          at: '2026-10-01T10:00:00.000Z',
          type: 'buy_yt',
          projectId: 'p1',
          marketId: 'm1',
          marketUnits: 500,
          usdValueAtTime: 20,
          pricingStatus: 'manual',
          fees: [],
          note: '',
        },
        {
          id: 'e3-reinvest',
          at: new Date(2026, 11, 8, 8, 0).toISOString(),
          type: 'reinvest_market',
          projectId: 'p1',
          marketId: 'm2',
          marketUnits: 400,
          fromAsset: asset,
          fromAmount: 16,
          usdValueAtTime: 16,
          pricingStatus: 'manual',
          sourceAllocations: [{ sourceType: 'lot', asset, amount: 16, usdValueAtUse: 16 }],
          fees: [],
          note: '',
        },
        {
          id: 'e2-claim',
          at: new Date(2026, 11, 8, 20, 0).toISOString(),
          type: 'claim_reward',
          projectId: 'p1',
          marketId: 'm1',
          toAsset: asset,
          toAmount: 16,
          usdValueAtTime: 16,
          pricingStatus: 'manual',
          fees: [],
          note: '',
        },
      ],
    };

    const res = computeCyclePortfolioState(state, {}, Date.UTC(2026, 11, 9));
    expect(res.activeEvents.map((e) => e.id)).toEqual(['e1', 'e2-claim', 'e3-reinvest']);
    expect(res.heldAssets).toHaveLength(0);
    expect(res.summary.totalNewCapitalUsd).toBe(20);
  });
});
