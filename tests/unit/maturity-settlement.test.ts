import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Position } from '../../src/types/position';
import type { CapitalCycleState } from '../../src/types/cycle';
import type { PositionView } from '../../src/hooks/usePortfolioView';
import { emptyCycleState } from '../../src/lib/portfolio/cycle-storage';
import { computeCyclePortfolioState } from '../../src/lib/portfolio/cycle-engine';
import { computeYtPortfolioSummary, projectLegacyPositionsIntoCycle } from '../../src/lib/portfolio/cycle-bridge';
import { maturedSummary } from '../../src/lib/portfolio/matured';
import { positionAlerts, analyzePosition } from '../../src/lib/portfolio/analysis';
import { valuePosition, type MarketQuote } from '../../src/lib/portfolio/valuation';
import { lookupRewardPrice } from '../../src/lib/portfolio/price-lookup';

vi.mock('../../src/lib/data/market-data', () => ({
  fetchMarket: vi.fn(),
  fetchCoinPrices: vi.fn(),
  fetchPrices: vi.fn(),
}));

import { fetchCoinPrices, fetchMarket, fetchPrices } from '../../src/lib/data/market-data';

function makeSusdxYtPosition(overrides: Partial<Position> = {}): Position {
  return {
    id: 'pos-susdx-1',
    protocol: 'pendle',
    platform: 'Ethena',
    marketId: '1-0xsusdx',
    marketName: 'sUSDx',
    assetSymbol: 'sUSDx',
    icon: '',
    chain: 'Ethereum',
    kind: 'yt',
    maturity: '2026-12-03T00:00:00.000Z',
    loop: null,
    note: '',
    createdAt: '2026-09-29T03:11:00.000Z',
    updatedAt: '2026-09-29T03:11:00.000Z',
    events: [
      {
        id: 'ev-buy-1',
        type: 'buy',
        at: '2026-09-29T03:11:00.000Z',
        units: 200,
        cash: { amount: 21.79, token: 'USDe', usdRate: 0.9995, rateSource: 'market' },
        assetUsd: 1,
        assetUsdSource: 'market',
        fees: [{ kind: 'network', amount: 3.45, token: 'USD', usdRate: 1, rateSource: 'manual', included: false }],
        note: '',
      },
    ],
    manual: { tokenPrice: null, assetUsd: null, unclaimedYield: null },
    targets: { takeProfitPct: null, stopLossPct: null, minHealth: null },
    points: { perDay: 0, basis: 'usd', multiplier: 1, valuePerPoint: 0 },
    snapshots: [],
    ...overrides,
  };
}

const MATURED_QUOTE: MarketQuote = {
  ptPrice: 1,
  ytPrice: 0,
  assetUsd: 1,
  impliedAPY: 0,
  baseAPY: 8.5,
  liquidity: 100_000,
  fetchedAt: '2026-12-08T06:00:00.000Z',
  history: null,
};

describe('Maturity settlement & Claim lifecycle', () => {
  const nowAfterMaturity = new Date('2026-12-08T06:00:00.000Z').getTime();

  it('shows estimated unclaimed yield and unsettled exit before maturity settlement', () => {
    const pos = makeSusdxYtPosition();
    const v = valuePosition(pos, MATURED_QUOTE, nowAfterMaturity);
    const m = maturedSummary(pos, v);

    expect(v.matured).toBe(true);
    expect(v.status).toBe('matured');
    expect(v.unclaimedYield.value).toBeGreaterThan(0);
    expect(m.estimated).toBe(true);
    expect(m.exitedAt).toBeNull();
  });

  it('clears estimated yield, marks position closed/settled, and uses actual claimed reward after settlement', () => {
    const pos = makeSusdxYtPosition({
      events: [
        ...makeSusdxYtPosition().events,
        {
          id: 'ev-claim-1',
          type: 'claim_yield',
          at: '2026-12-04T12:00:00.000Z',
          units: 0,
          cash: { amount: 26.5, token: 'sUSDx', usdRate: 1, rateSource: 'market' },
          assetUsd: 1,
          assetUsdSource: 'market',
          fees: [{ kind: 'network', amount: 0.45, token: 'USD', usdRate: 1, rateSource: 'manual', included: false }],
          note: '[maturity-settlement] Claim پس از سررسید',
        },
      ],
      maturitySettlement: {
        status: 'claimed',
        settledAt: '2026-12-04T12:00:00.000Z',
        rewards: [
          {
            token: 'sUSDx',
            chain: 'Arbitrum',
            address: '0x1234',
            amount: 26.5,
            unitPriceUsd: 1,
            priceSource: 'market',
            priceUpdatedAt: '2026-12-04T12:00:00.000Z',
            totalUsd: 26.5,
          },
        ],
        claimFeeUsd: 0,
        gasUsd: 0.45,
      },
    });

    const v = valuePosition(pos, MATURED_QUOTE, nowAfterMaturity);
    const m = maturedSummary(pos, v);
    const alerts = positionAlerts(pos, v);

    expect(v.matured).toBe(true);
    expect(v.status).toBe('closed');
    expect(v.unclaimedYield.value).toBe(0);
    expect(m.estimated).toBe(false);
    expect(m.exitedAt).toBe('2026-12-04T12:00:00.000Z');
    expect(m.received).toHaveLength(1);
    expect(m.received[0].token).toBe('sUSDx');
    expect(m.received[0].amount).toBeCloseTo(26.5, 4);
    expect(alerts.some((a) => a.text.includes('سررسید گذشته'))).toBe(false);
  });

  it('keeps position matured/estimated when status is claim_pending', () => {
    const pos = makeSusdxYtPosition({
      maturitySettlement: {
        status: 'claim_pending',
        settledAt: '2026-12-04T12:00:00.000Z',
        rewards: [],
        claimFeeUsd: 0,
        gasUsd: 0,
      },
    });
    const v = valuePosition(pos, MATURED_QUOTE, nowAfterMaturity);
    const m = maturedSummary(pos, v);

    expect(v.status).toBe('matured');
    expect(m.estimated).toBe(true);
  });
});

describe('Cycle bridge & Independent YT Portfolio Summary', () => {
  const nowAfterMaturity = new Date('2026-12-08T06:00:00.000Z').getTime();

  it('projects existing Position[] into CapitalCycleState without double-counting', () => {
    const pos1 = makeSusdxYtPosition();
    const pos2 = makeSusdxYtPosition({
      id: 'pos-onyc-1',
      protocol: 'exponent',
      marketName: 'ONyc',
      assetSymbol: 'ONyc',
      chain: 'Solana',
      maturity: '2027-01-10T00:00:00.000Z',
      events: [
        {
          ...makeSusdxYtPosition().events[0],
          id: 'ev-buy-2',
        },
      ],
    });

    const cycle1 = projectLegacyPositionsIntoCycle([pos1, pos2], emptyCycleState(), nowAfterMaturity);
    expect(cycle1.projects.length).toBe(2);
    expect(cycle1.markets.length).toBe(2);
    expect(cycle1.events.length).toBe(2);

    const cycle2 = projectLegacyPositionsIntoCycle([pos1, pos2], cycle1, nowAfterMaturity);
    expect(cycle2.projects.length).toBe(2);
    expect(cycle2.markets.length).toBe(2);
    expect(cycle2.events.length).toBe(2);
  });

  it('computes independent YT portfolio summary and adds claimed rewards to heldAssets without double counting', () => {
    const pos = makeSusdxYtPosition();
    const baseState: CapitalCycleState = projectLegacyPositionsIntoCycle([pos], emptyCycleState(), nowAfterMaturity);
    const stateWithClaim: CapitalCycleState = {
      ...baseState,
      events: [
        ...baseState.events,
        {
          id: 'ev-cycle-claim',
          at: '2026-12-04T12:00:00.000Z',
          type: 'claim_reward',
          projectId: baseState.projects[0].id,
          marketId: baseState.markets[0].id,
          toAsset: { symbol: 'sUSDx', chain: 'Arbitrum', address: '0x1234' },
          toAmount: 25,
          toUnitPriceUsd: 1,
          usdValueAtTime: 25,
          pricingStatus: 'market',
          fees: [{ amount: 0.5, token: 'USD', chain: 'Arbitrum', usdValue: 0.5, gasUsd: 0.25, included: false }],
          note: '',
        },
      ],
    };

    const computed = computeCyclePortfolioState(
      stateWithClaim,
      { 'SUSDX::arbitrum::0x1234': { priceUsd: 1.02, at: '2026-12-08T06:00:00.000Z', source: 'market' } },
      nowAfterMaturity,
    );

    expect(computed.heldAssets).toHaveLength(1);
    expect(computed.heldAssets[0].amount).toBeCloseTo(25, 6);
    expect(computed.heldAssets[0].currentValueUsd).toBeCloseTo(25.5, 4);

    const v = valuePosition(pos, MATURED_QUOTE, nowAfterMaturity);
    const view: PositionView = {
      p: pos,
      v,
      quote: MATURED_QUOTE,
      q: undefined,
      a: analyzePosition(pos, v, MATURED_QUOTE),
      alerts: [],
      airdrops: [],
    };
    const yt = computeYtPortfolioSummary(computed, [view]);

    expect(yt.totalYtPositions).toBe(1);
    expect(yt.totalAllocatedCapitalUsd).toBeGreaterThan(20);
    expect(yt.claimedRewardsAtClaimUsd).toBeCloseTo(24.25, 2);
  });
});

describe('Reward & Held Asset Price Lookup priority', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses Pendle underlyingPrice (never ytPrice) when symbol matches', async () => {
    vi.mocked(fetchMarket).mockResolvedValueOnce({
      market: {
        id: '1-0xsusdx',
        name: 'sUSDx',
        protocol: 'pendle',
        chain: 'Ethereum',
        maturity: '2026-12-03T00:00:00.000Z',
        assetSymbol: 'sUSDx',
        ptPrice: 0.99,
        ytPrice: 0.01,
        underlyingPrice: 1.005,
        impliedAPY: 5,
        baseAPY: 5,
        liquidity: 100_000,
        fetchedAt: '2026-12-08T06:00:00.000Z',
      } as never,
      history: [],
    });

    const res = await lookupRewardPrice({
      symbol: 'sUSDx',
      chain: 'Ethereum',
      marketProtocol: 'pendle',
      marketId: '1-0xsusdx',
    });

    expect(res.valid).toBe(true);
    expect(res.priceUsd).toBe(1.005);
    expect(res.source).toBe('market');
  });

  it('falls back to DEX contract address lookup when Pendle API does not match', async () => {
    const addr = '0x1234567890abcdef1234567890abcdef12345678';
    vi.mocked(fetchCoinPrices).mockResolvedValueOnce({
      [`arbitrum:${addr}`]: { usd: 1.012, at: '2026-12-08T06:00:00.000Z' },
    });

    const res = await lookupRewardPrice({
      symbol: 'sUSDx',
      chain: 'Arbitrum',
      address: addr,
      atMs: new Date('2026-12-04T12:00:00.000Z').getTime(),
    });

    expect(res.valid).toBe(true);
    expect(res.priceUsd).toBe(1.012);
    expect(res.source).toBe('historical');
  });

  it('falls back to listed token symbol lookup when no contract address is provided', async () => {
    vi.mocked(fetchPrices).mockResolvedValueOnce({
      USDe: { usd: 0.999, at: '2026-12-08T06:00:00.000Z' },
    });

    const res = await lookupRewardPrice({
      symbol: 'USDe',
      chain: 'Ethereum',
    });

    expect(res.valid).toBe(true);
    expect(res.priceUsd).toBe(0.999);
  });

  it('returns unpriced (null, valid: false) rather than 0 when no valid price source exists', async () => {
    vi.mocked(fetchCoinPrices).mockResolvedValueOnce({});
    vi.mocked(fetchPrices).mockResolvedValueOnce({});

    const res = await lookupRewardPrice({
      symbol: 'UNKNOWN_REWARD',
      chain: 'Arbitrum',
      address: '0x000',
    });

    expect(res.valid).toBe(false);
    expect(res.priceUsd).toBeNull();
    expect(res.source).toBe('unpriced');
  });
});
